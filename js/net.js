/* Derin Arena — Ağ katmanı (window.SeaNet)
 * Sözleşme v2 "ÇOK OYUNCULU" bölümüne göre. PeerJS 1.5.4 (global `Peer`) üzerinde,
 * host-otoriter WebRTC veri kanalı. Sunucu yok; sinyalleşme PeerJS bulut sunucusu.
 *
 * NAT notu: Bağlantı doğrudan P2P'dir. STUN ile çoğu ev ağı/Wi-Fi çalışır; ancak simetrik NAT /
 * bazı mobil operatörlerin CGNAT'ı / kurumsal güvenlik duvarları arkasında doğrudan bağlantı
 * kurulamayabilir. Bunun için bir TURN (aktarma) sunucusu gerekir: ICE_SERVERS listesine
 * { urls: 'turn:host:3478', username: '...', credential: '...' } eklemek yeterli.
 * (PeerJS'in kendi ücretsiz TURN'ü varsayılan olarak listede; garanti edilmez.)
 *
 * Taşıma: DataConnection serialization 'raw' + kendi JSON.stringify/parse'ımız. Sebep: PeerJS'in
 * 'json' modu 16300 baytı aşan mesajı reddedip bağlantıya hata atıyor; 'raw' ile büyük snapshot'lar
 * da gider (çok büyükse kendi parçalama mekanizmamızla) ve bozuk JSON güvenle yakalanır.
 * Kanal reliable:true (sıralı, güvenilir) — lobi/start mesajları kaybolmamalı; snapshot'lar küçük tutulur.
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------- yapılandırma
  var ICE_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    // PeerJS'in herkese açık TURN sunucuları (PeerJS varsayılanı; ücretsiz, garanti yok):
    { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }
    // Kendi TURN sunucunuzu buraya ekleyin.
  ];
  // Kanal: oyunun yayınlandığı site (alan adı + ilk yol parçası). Canlı site, test sitesi ve
  // yerel kopya farklı kanallarda olur; böylece bir sitedeki oda kodu diğerinde bulunamaz.
  //   1453burak.github.io/derin-arena/       -> canlı kanal
  //   1453burak.github.io/derin-arena-test/  -> test kanalı
  function siteChannel() {
    var key = '';
    try {
      var seg = (location.pathname || '/').split('/').filter(Boolean)[0] || '';
      if (/\.html?$/i.test(seg)) seg = '';
      key = (location.hostname || 'local') + '/' + seg;
    } catch (e) { key = 'local/'; }
    var h = 2166136261; // FNV-1a 32 bit
    for (var i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return ('000000' + h.toString(36)).slice(-6);
  }
  var SITE_CHANNEL = siteChannel();
  var PEER_PREFIX = 'derinarena-v1-' + SITE_CHANNEL + '-';
  var CODE_ALPHABET = '0123456789'; // oda kodu sadece rakamlardan oluşur
  var CODE_LEN = 6;
  var PROTOCOL_VERSION = 2;       // 2: hızlı mesajlar ({t:'chat'}); isteğe bağlı 'boost' alanı sürümü değiştirmez (eski uçlar yok sayar)
  var MAX_PLAYERS = 6;
  var MAX_PER_TEAM = 3;
  var NAME_MAX = 12;
  var COUNTDOWN_SECS = 3;
  var PING_INTERVAL = 1000;
  var DROP_AFTER = 6000;          // ms sessizlik → düşmüş say
  var CONNECT_TIMEOUT = 10000;
  var HELLO_TIMEOUT = 6000;       // host: açılan bağlantı bu sürede hello göndermezse kapat
  var INPUT_INTERVAL = 1000 / 30; // ~30 Hz
  var SNAP_BUFFER_LIMIT = 256 * 1024;
  var CHUNK_SIZE = 48000;         // karakter; bunu aşan mesajlar parçalanır
  var MAX_CHUNKS = 32;
  var RATE_PER_SEC = 120, RATE_BURST = 240; // host: istemci başına mesaj limiti

  var ERR_MSG = {
    'not-found': 'Oda bulunamadı. Kodu kontrol et.',
    'full': 'Oda dolu (en fazla 6 oyuncu).',
    'in-game': 'Bu odada maç devam ediyor. Maç bitince tekrar dene.',
    'network': 'Bağlantı hatası. İnternetini kontrol edip tekrar dene.',
    'timeout': 'Bağlantı zaman aşımına uğradı. Ağın P2P bağlantıyı engelliyor olabilir.',
    'version': 'Oyun sürümleri farklı. Sayfayı yenileyip tekrar dene.',
    'unavailable': 'Çok oyunculu mod kullanılamıyor (PeerJS yüklenemedi).'
  };

  // ---------------------------------------------------------------- yardımcılar
  function now() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }
  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function num(v, lo, hi, def) {
    v = +v;
    if (typeof v !== 'number' || !isFinite(v)) return def;
    return v < lo ? lo : (v > hi ? hi : v);
  }
  function mkErr(code, message) {
    // Sözleşmedeki kodlar: not-found|full|in-game|network|timeout. Diğerlerini 'network'e indir.
    var c = (code === 'not-found' || code === 'full' || code === 'in-game' || code === 'timeout') ? code : 'network';
    return { code: c, message: message || ERR_MSG[code] || ERR_MSG.network };
  }
  function randomCode() {
    var s = '', arr = null;
    try { arr = new Uint32Array(CODE_LEN); (window.crypto || window.msCrypto).getRandomValues(arr); } catch (e) { arr = null; }
    for (var i = 0; i < CODE_LEN; i++) {
      var r = arr ? arr[i] : Math.floor(Math.random() * 4294967296);
      s += CODE_ALPHABET.charAt(r % CODE_ALPHABET.length);
    }
    return s;
  }
  function normalizeCode(code) {
    var s = String(code == null ? '' : code).toUpperCase(), out = '';
    for (var i = 0; i < s.length; i++) if (CODE_ALPHABET.indexOf(s.charAt(i)) >= 0) out += s.charAt(i);
    return out;
  }
  function charIds() {
    var SE = window.SeaEngine, list = SE && SE.CHARACTERS;
    if (!list || !list.length) return null;
    var ids = [];
    for (var i = 0; i < list.length; i++) if (list[i] && typeof list[i].id === 'string') ids.push(list[i].id);
    return ids.length ? ids : null;
  }
  function sanitizeCharId(v, fallback) {
    var ids = charIds();
    if (typeof v === 'string' && v.length <= 24 && /^[a-z0-9_-]+$/i.test(v)) {
      if (!ids || ids.indexOf(v) >= 0) return v;
    }
    if (fallback !== undefined) return fallback;
    return ids ? ids[0] : 'ahtapot';
  }
  function sanitizeName(v) {
    var s = typeof v === 'string' ? v : '';
    s = s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
         .replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
    var chars = Array.from(s).slice(0, NAME_MAX);
    s = chars.join('').trim();
    return s || 'Oyuncu';
  }
  // Gizli hile çarpanları (js/cheats.js): sayı değilse 1, sınırlara kırpılır. Lobi görüntüsünde/başkalarına ASLA gönderilmez.
  var BOOST_MAX = { hp: 2, dmg: 1.5, sup: 2, spd: 1.1 };
  function sanitizeBoost(b) {
    var o = { hp: 1, dmg: 1, sup: 1, spd: 1 };
    if (!isObj(b)) return o;
    for (var k in BOOST_MAX) if (BOOST_MAX.hasOwnProperty(k)) o[k] = Math.round(num(b[k], 1, BOOST_MAX[k], 1) * 1000) / 1000;
    return o;
  }
  function sanitizeTeam(v) { return v === 'red' ? 'red' : (v === 'blue' ? 'blue' : null); }
  function sanitizeId(v) { return (typeof v === 'string' && v.length > 0 && v.length <= 16 && /^[a-z0-9]+$/i.test(v)) ? v : null; }
  function sanitizeInput(i) {
    if (!isObj(i)) return null;
    var ax = num(i.aimX, -1, 1, 0), ay = num(i.aimY, -1, 1, 0);
    var len = Math.sqrt(ax * ax + ay * ay);
    if (len > 1) { ax /= len; ay /= len; }
    var mx = num(i.moveX, -1, 1, 0), my = num(i.moveY, -1, 1, 0);
    var ml = Math.sqrt(mx * mx + my * my);
    if (ml > 1) { mx /= ml; my /= ml; }
    return {
      moveX: mx, moveY: my, aimX: ax, aimY: ay,
      attack: i.attack === true,
      attackTaps: Math.floor(num(i.attackTaps, 0, 1e9, 0)),
      superPresses: Math.floor(num(i.superPresses, 0, 1e9, 0))
    };
  }

  // ---------------------------------------------------------------- olay yayıcı
  var handlers = {};
  function on(ev, fn) { if (typeof fn !== 'function') return; (handlers[ev] = handlers[ev] || []).push(fn); }
  function off(ev, fn) {
    var l = handlers[ev]; if (!l) return;
    if (!fn) { handlers[ev] = []; return; }
    var i = l.indexOf(fn); if (i >= 0) l.splice(i, 1);
  }
  function emit(ev, data) {
    var l = (handlers[ev] || []).slice();
    for (var i = 0; i < l.length; i++) {
      try { l[i](data); } catch (e) { try { console.error('[SeaNet] "' + ev + '" dinleyicisi hata verdi:', e); } catch (e2) {} }
    }
  }

  // ---------------------------------------------------------------- durum
  var S = freshState();
  function freshState() {
    return {
      role: null,            // null | 'host' | 'client'
      peer: null,
      code: null,
      myId: null,
      // host
      players: [],           // [{id,name,charId,team,ready,isHost,ping}]
      peers: {},             // playerId -> {conn, lastSeen, bucket, bucketT, pid}
      pending: [],           // açıldı ama hello gelmedi: [{conn, t}]
      nextId: 1,
      lobbyState: 'lobby',
      countdown: null,
      countdownTimer: null,
      // client
      hostConn: null,
      lobby: null,           // istemcinin son aldığı lobi
      lastHostMsg: 0,
      lastInputSent: 0,
      lastInput: null,
      inputTimer: null,
      chunks: {},            // parça birleştirme
      chunkSeq: 1,
      // ortak
      tickTimer: null,
      stats: { sent: 0, recv: 0, dropped: 0, snapSkipped: 0, snapsSent: 0, snapsRecv: 0, inputsSent: 0, inputsRecv: 0, chatSent: 0, chatRecv: 0, chatDropped: 0 },
      chatTimes: {}          // host: playerId -> [ms] (hızlı mesaj hız sınırı)
    };
  }

  // ---------------------------------------------------------------- taşıma
  function rawSend(conn, str) {
    try {
      if (!conn || !conn.open) return false;
      conn.send(str);
      S.stats.sent++;
      return true;
    } catch (e) { return false; }
  }
  function send(conn, msg) {
    var str;
    try { str = JSON.stringify(msg); } catch (e) { return false; }
    if (str.length <= CHUNK_SIZE) return rawSend(conn, str);
    var n = Math.ceil(str.length / CHUNK_SIZE);
    if (n > MAX_CHUNKS) { try { console.warn('[SeaNet] mesaj çok büyük, atlandı:', str.length); } catch (e) {} return false; }
    var id = S.chunkSeq++;
    for (var i = 0; i < n; i++) {
      if (!rawSend(conn, JSON.stringify({ t: 'ck', id: id, i: i, n: n, d: str.substr(i * CHUNK_SIZE, CHUNK_SIZE) }))) return false;
    }
    return true;
  }
  // Ham veriyi ayrıştır; parça ise birleştir. Geçersizse null.
  function decode(raw, store) {
    if (typeof raw !== 'string' || raw.length > CHUNK_SIZE * 2 + 512) return null;
    var m;
    try { m = JSON.parse(raw); } catch (e) { return null; }
    if (!isObj(m) || typeof m.t !== 'string') return null;
    if (m.t !== 'ck') return m;
    var id = m.id, i = m.i, n = m.n;
    if (typeof m.d !== 'string' || !(n >= 1 && n <= MAX_CHUNKS) || !(i >= 0 && i < n) || (i | 0) !== i || (n | 0) !== n || typeof id !== 'number') return null;
    var keys = Object.keys(store);
    if (keys.length > 4) for (var k = 0; k < keys.length; k++) if (now() - store[keys[k]].t > 5000) delete store[keys[k]];
    var e = store[id];
    if (!e) { if (Object.keys(store).length > 8) return null; e = store[id] = { n: n, parts: [], got: 0, t: now() }; }
    if (e.n !== n || e.parts[i] !== undefined) return null;
    e.parts[i] = m.d; e.got++;
    if (e.got < n) return null;
    delete store[id];
    try { m = JSON.parse(e.parts.join('')); } catch (err) { return null; }
    return (isObj(m) && typeof m.t === 'string' && m.t !== 'ck') ? m : null;
  }
  function makePeer(id) {
    var opts = { debug: 0, config: { iceServers: ICE_SERVERS.slice(), sdpSemantics: 'unified-plan' } };
    return id ? new window.Peer(id, opts) : new window.Peer(opts);
  }
  function mapPeerError(err) {
    var type = err && err.type;
    if (type === 'peer-unavailable') return mkErr('not-found');
    if (type === 'browser-incompatible') return mkErr('network', 'Tarayıcın WebRTC desteklemiyor.');
    return mkErr('network');
  }

  // ---------------------------------------------------------------- lobi (host)
  function lobbySnapshot() {
    if (S.role === 'host') {
      return {
        code: S.code, state: S.lobbyState, countdown: S.countdown,
        players: S.players.map(function (p) {
          return { id: p.id, name: p.name, charId: p.charId, team: p.team, ready: p.ready, isHost: p.isHost, ping: p.ping };
        })
      };
    }
    if (S.role === 'client' && S.lobby) return JSON.parse(JSON.stringify(S.lobby));
    return null;
  }
  function findPlayer(id) { for (var i = 0; i < S.players.length; i++) if (S.players[i].id === id) return S.players[i]; return null; }
  function teamCount(team, exceptId) {
    var c = 0; for (var i = 0; i < S.players.length; i++) if (S.players[i].team === team && S.players[i].id !== exceptId) c++; return c;
  }
  function uniqueName(name, exceptId) {
    function taken(n) {
      for (var i = 0; i < S.players.length; i++) if (S.players[i].id !== exceptId && S.players[i].name.toLowerCase() === n.toLowerCase()) return true;
      return false;
    }
    if (!taken(name)) return name;
    for (var k = 2; k < 20; k++) {
      var suf = ' (' + k + ')';
      var base = Array.from(name).slice(0, NAME_MAX - suf.length).join('').trim();
      if (!taken(base + suf)) return base + suf;
    }
    return name;
  }
  function broadcast(msg, exceptId) {
    for (var pid in S.peers) if (S.peers.hasOwnProperty(pid) && pid !== exceptId) send(S.peers[pid].conn, msg);
  }
  function lobbyChanged() {
    var lob = lobbySnapshot();
    broadcast({ t: 'lobby', lobby: lob });
    emit('lobby', lob);
  }
  function cancelCountdown() {
    if (S.countdownTimer) { clearInterval(S.countdownTimer); S.countdownTimer = null; }
    if (S.lobbyState === 'countdown') { S.lobbyState = 'lobby'; S.countdown = null; }
  }
  function checkAllReady() {
    if (S.role !== 'host' || S.lobbyState !== 'lobby') return;
    if (S.players.length < 2) return;
    for (var i = 0; i < S.players.length; i++) if (!S.players[i].ready) return;
    S.lobbyState = 'countdown';
    S.countdown = COUNTDOWN_SECS;
    S.countdownTimer = setInterval(function () {
      if (S.role !== 'host' || S.lobbyState !== 'countdown') { clearInterval(S.countdownTimer); S.countdownTimer = null; return; }
      S.countdown--;
      if (S.countdown > 0) { lobbyChanged(); return; }
      clearInterval(S.countdownTimer); S.countdownTimer = null;
      startMatch();
    }, 1000);
  }
  function startMatch() {
    S.lobbyState = 'playing';
    S.countdown = null;
    var players = S.players.map(function (p) { return { id: p.id, name: p.name, charId: p.charId, team: p.team }; });
    var enginePlayers = S.players.map(function (p) { return { id: p.id, name: p.name, charId: p.charId, team: p.team, boost: sanitizeBoost(p.boost) }; });
    lobbyChanged();
    for (var pid in S.peers) if (S.peers.hasOwnProperty(pid)) {
      send(S.peers[pid].conn, { t: 'start', players: players, localPlayerId: pid });
    }
    emit('start', { players: enginePlayers, localPlayerId: S.myId }); // yalnızca host motoru çarpanları görür
  }
  // Host: oyuncunun isteğini doğrula ve uygula. Değişiklik olduysa true.
  function applySet(p, req) {
    if (!p || !isObj(req)) return false;
    var changed = false, inLobby = S.lobbyState !== 'playing';
    if (!inLobby) return false;
    if (req.name !== undefined) {
      var nm = uniqueName(sanitizeName(req.name), p.id);
      if (nm !== p.name) { p.name = nm; changed = true; }
    }
    if (req.charId !== undefined) {
      var c = sanitizeCharId(req.charId, p.charId);
      if (c !== p.charId) { p.charId = c; changed = true; }
    }
    if (req.boost !== undefined) p.boost = sanitizeBoost(req.boost); // sessizce: lobi yayını yok, kimse görmez
    if (req.team !== undefined) {
      var tm = sanitizeTeam(req.team);
      if (tm && tm !== p.team && teamCount(tm, p.id) < MAX_PER_TEAM) { p.team = tm; changed = true; }
    }
    if (req.ready !== undefined) {
      var r = req.ready === true;
      if (r !== p.ready) {
        p.ready = r; changed = true;
        if (!r) cancelCountdown();
      }
    }
    if (changed) { checkAllReady(); lobbyChanged(); }
    return changed;
  }
  function addPlayer(name, charId, isHost, boost) {
    var id = isHost ? 'h' : ('p' + (S.nextId++));
    var team = teamCount('blue') <= teamCount('red') ? 'blue' : 'red';
    var p = { id: id, name: uniqueName(sanitizeName(name), null), charId: sanitizeCharId(charId), team: team, ready: false, isHost: !!isHost, ping: 0, boost: sanitizeBoost(boost) };
    S.players.push(p);
    return p;
  }
  function removePlayer(pid, notify) {
    var p = findPlayer(pid);
    var e = S.peers[pid];
    if (e) {
      delete S.peers[pid];
      try { e.conn.close(); } catch (err) {}
    }
    if (!p) return;
    S.players.splice(S.players.indexOf(p), 1);
    cancelCountdown();
    if (notify !== false) {
      var info = { playerId: p.id, name: p.name };
      broadcast({ t: 'left', playerId: p.id, name: p.name });
      emit('playerLeft', info);
    }
    lobbyChanged();
  }

  // Host: yeni gelen bağlantı
  function onHostConnection(conn) {
    if (S.role !== 'host') { try { conn.close(); } catch (e) {} return; }
    var rec = { conn: conn, t: now(), pid: null };
    S.pending.push(rec);
    var store = {};
    var bucket = RATE_BURST, bucketT = now();
    function dropPending() { var i = S.pending.indexOf(rec); if (i >= 0) S.pending.splice(i, 1); }
    function reject(code) {
      send(conn, { t: 'reject', code: code });
      dropPending();
      setTimeout(function () { try { conn.close(); } catch (e) {} }, 400);
    }
    conn.on('data', function (raw) {
      if (S.role !== 'host') return;
      S.stats.recv++;
      // hız limiti
      var tn = now();
      bucket = Math.min(RATE_BURST, bucket + (tn - bucketT) * RATE_PER_SEC / 1000); bucketT = tn;
      if (bucket < 1) { S.stats.dropped++; return; }
      bucket -= 1;
      var m = decode(raw, store);
      if (!m) { S.stats.dropped++; return; }
      if (!rec.pid) {
        if (m.t !== 'hello') return;
        if (m.v !== PROTOCOL_VERSION) return reject('version');
        if (S.lobbyState === 'playing') return reject('in-game');
        if (S.players.length >= MAX_PLAYERS) return reject('full');
        var p = addPlayer(m.name, m.charId, false, m.boost);
        rec.pid = p.id;
        dropPending();
        S.peers[p.id] = { conn: conn, lastSeen: now() };
        cancelCountdown(); // yeni oyuncu hazır değil
        send(conn, { t: 'welcome', id: p.id, v: PROTOCOL_VERSION, lobby: lobbySnapshot() });
        lobbyChanged();
        return;
      }
      var e = S.peers[rec.pid];
      if (!e || e.conn !== conn) return;
      e.lastSeen = now();
      switch (m.t) {
        case 'pong': {
          var ts = num(m.ts, 0, 1e12, null), pl = findPlayer(rec.pid);
          if (ts !== null && pl) { var d = now() - ts; if (d >= 0 && d < 60000) pl.ping = Math.round(d); }
          break;
        }
        case 'ping': send(conn, { t: 'pong', ts: num(m.ts, 0, 1e12, 0) }); break;
        case 'set': applySet(findPlayer(rec.pid), m); break;
        case 'input': {
          if (S.lobbyState !== 'playing') break;
          var inp = sanitizeInput(m.i);
          if (inp) { S.stats.inputsRecv++; emit('input', { playerId: rec.pid, input: inp }); }
          break;
        }
        case 'chat': hostChat(rec.pid, m.m); break;
        case 'leave': removePlayer(rec.pid); break;
        default: break;
      }
    });
    function closed() {
      dropPending();
      if (rec.pid && S.peers[rec.pid] && S.peers[rec.pid].conn === conn) removePlayer(rec.pid);
    }
    conn.on('close', closed);
    conn.on('error', function (err) {
      // 'message-too-big' vb. ölümcül değil; bağlantı gerçekten kapandıysa 'close' gelir.
      if (!conn.open) closed();
    });
  }

  // ---------------------------------------------------------------- tick (heartbeat)
  function startTick() {
    stopTick();
    S.tickTimer = setInterval(tick, PING_INTERVAL);
  }
  function stopTick() { if (S.tickTimer) { clearInterval(S.tickTimer); S.tickTimer = null; } }
  function tick() {
    var t = now();
    if (S.role === 'host') {
      var dropped = [];
      for (var pid in S.peers) if (S.peers.hasOwnProperty(pid)) {
        var e = S.peers[pid];
        if (t - e.lastSeen > DROP_AFTER || (e.conn && e.conn.open === false && t - e.lastSeen > 2000)) dropped.push(pid);
        else send(e.conn, { t: 'ping', ts: t });
      }
      for (var i = 0; i < dropped.length; i++) removePlayer(dropped[i]);
      for (var j = S.pending.length - 1; j >= 0; j--) {
        if (t - S.pending[j].t > HELLO_TIMEOUT + CONNECT_TIMEOUT) { try { S.pending[j].conn.close(); } catch (e2) {} S.pending.splice(j, 1); }
      }
      // ping değerlerini lobide göster (maç sırasında gereksiz trafik yok)
      if (!dropped.length && S.lobbyState === 'lobby' && S.players.length > 1) lobbyChanged();
    } else if (S.role === 'client') {
      if (S.hostConn && S.lobby && t - S.lastHostMsg > DROP_AFTER) {
        disconnectClient('Oda sahibiyle bağlantı koptu.');
      }
    }
  }

  // ---------------------------------------------------------------- istemci
  function disconnectClient(reason) {
    if (S.role !== 'client') return;
    teardown();
    emit('disconnected', { reason: reason });
  }
  function onClientMessage(m) {
    S.lastHostMsg = now();
    switch (m.t) {
      case 'ping': send(S.hostConn, { t: 'pong', ts: num(m.ts, 0, 1e12, 0) }); break;
      case 'lobby': {
        var lob = sanitizeLobby(m.lobby);
        if (lob) { S.lobby = lob; emit('lobby', lobbySnapshot()); }
        break;
      }
      case 'start': {
        var pl = sanitizePlayers(m.players, false);
        var lid = sanitizeId(m.localPlayerId);
        if (!pl || !lid) break;
        if (S.lobby) { S.lobby.state = 'playing'; S.lobby.countdown = null; }
        emit('start', { players: pl, localPlayerId: lid });
        break;
      }
      case 'snap':
        if (isObj(m.s)) { S.stats.snapsRecv++; emit('snapshot', m.s); }
        break;
      case 'end':
        if (S.lobby) { S.lobby.state = 'lobby'; S.lobby.countdown = null; }
        emit('end');
        break;
      case 'left': {
        var id = sanitizeId(m.playerId);
        if (id && id !== S.myId) emit('playerLeft', { playerId: id, name: sanitizeName(m.name) });
        break;
      }
      case 'bye': disconnectClient('Oda sahibi ayrıldı.'); break;
      case 'kick': disconnectClient(typeof m.reason === 'string' ? sanitizeName(m.reason) : 'Odadan çıkarıldın.'); break;
      case 'chat': {
        var from = sanitizeId(m.from), cid = m.m, cteam = sanitizeTeam(m.team);
        if (!from || !chatValid(cid) || !cteam) { S.stats.chatDropped++; break; }
        // savunma: takım mesajı yalnızca kendi takımımızdansa (host zaten süzer)
        if (chatTeamOnly(cid) && cteam !== myTeam()) { S.stats.chatDropped++; break; }
        S.stats.chatRecv++;
        emit('chat', { playerId: from, msgId: cid, team: cteam, name: playerName(from) });
        break;
      }
      default: break;
    }
  }

  // ---------------------------------------------------------------- hızlı mesajlar
  // Metin tablosu js/quickchat.js'te (window.SeaChat); ağda yalnızca sayısal id gider.
  var CHAT_MIN_GAP = 1200;          // ms (istemci 1500 uygular; ağ titremesi payı)
  var CHAT_WINDOW = 9500, CHAT_WINDOW_MAX = 5;
  function chatValid(id) {
    var C = window.SeaChat;
    return typeof id === 'number' && isFinite(id) && Math.floor(id) === id && id >= 0 &&
      !!C && typeof C.isValid === 'function' && C.isValid(id);
  }
  function chatTeamOnly(id) { var C = window.SeaChat; return !!(C && C.isTeamOnly && C.isTeamOnly(id)); }
  function myTeam() {
    if (S.role === 'host') { var p = findPlayer(S.myId); return p ? p.team : null; }
    if (S.lobby) for (var i = 0; i < S.lobby.players.length; i++) if (S.lobby.players[i].id === S.myId) return S.lobby.players[i].team;
    return null;
  }
  function playerName(id) {
    var list = S.role === 'host' ? S.players : (S.lobby ? S.lobby.players : []);
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].name;
    return 'Oyuncu';
  }
  // Host: bir oyuncunun mesajını doğrula, hız sınırla ve ilgili oyunculara dağıt. Kabul edildiyse true.
  function hostChat(pid, id) {
    if (S.role !== 'host') return false;
    var p = findPlayer(pid);
    if (!p || !chatValid(id)) { S.stats.chatDropped++; return false; }
    var teamOnly = chatTeamOnly(id);
    // lobide taktik mesajların anlamı yok: yalnızca maç sırasında
    if (teamOnly && S.lobbyState !== 'playing') { S.stats.chatDropped++; return false; }
    var t = now(), list = S.chatTimes[pid] || (S.chatTimes[pid] = []);
    while (list.length && t - list[0] >= CHAT_WINDOW) list.shift();
    if ((list.length && t - list[list.length - 1] < CHAT_MIN_GAP) || list.length >= CHAT_WINDOW_MAX) { S.stats.chatDropped++; return false; }
    list.push(t);
    var msg = { t: 'chat', from: pid, m: id, team: p.team };
    for (var q in S.peers) if (S.peers.hasOwnProperty(q)) {
      if (teamOnly) { var qp = findPlayer(q); if (!qp || qp.team !== p.team) continue; }
      send(S.peers[q].conn, msg);
    }
    var me = findPlayer(S.myId);
    if (!teamOnly || (me && me.team === p.team)) emit('chat', { playerId: pid, msgId: id, team: p.team, name: p.name });
    return true;
  }
  // Genel: kendi hızlı mesajını gönder. Gösterim, host onayıyla gelen 'chat' olayıyla yapılır.
  function sendChat(id) {
    if (!chatValid(id)) return false;
    if (S.role === 'host') return hostChat(S.myId, id);
    if (S.role === 'client' && S.hostConn && S.myId) {
      S.stats.chatSent++;
      return send(S.hostConn, { t: 'chat', m: id });
    }
    return false;
  }
  function sanitizePlayers(arr, withLobbyFields) {
    if (!Array.isArray(arr) || arr.length > MAX_PLAYERS) return null;
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var p = arr[i]; if (!isObj(p)) return null;
      var id = sanitizeId(p.id), team = sanitizeTeam(p.team);
      if (!id || !team) return null;
      var o = { id: id, name: sanitizeName(p.name), charId: sanitizeCharId(p.charId), team: team };
      if (withLobbyFields) { o.ready = p.ready === true; o.isHost = p.isHost === true; o.ping = Math.round(num(p.ping, 0, 99999, 0)); }
      out.push(o);
    }
    return out;
  }
  function sanitizeLobby(l) {
    if (!isObj(l)) return null;
    var players = sanitizePlayers(l.players, true);
    if (!players) return null;
    var st = (l.state === 'countdown' || l.state === 'playing') ? l.state : 'lobby';
    var cd = (st === 'countdown') ? Math.round(num(l.countdown, 0, 10, 0)) : null;
    return { code: S.code, state: st, countdown: cd, players: players };
  }

  function joinRoom(code, info) {
    info = isObj(info) ? info : {};
    return new Promise(function (resolve, reject) {
      if (!isAvailable()) { reject(mkErr('network', ERR_MSG.unavailable)); return; }
      var c = normalizeCode(code);
      if (c.length !== CODE_LEN) { reject(mkErr('not-found', 'Geçersiz oda kodu (6 haneli sayı olmalı).')); return; }
      if (S.role) leave();
      S.role = 'client';
      S.code = c;
      var done = false, peer, conn, store = {};
      function fail(err) {
        if (done) return; done = true;
        clearTimeout(timer);
        teardown();
        reject(err);
      }
      var timer = setTimeout(function () { fail(mkErr('timeout')); }, CONNECT_TIMEOUT);
      try { peer = makePeer(null); } catch (e) { fail(mkErr('network')); return; }
      S.peer = peer;
      peer.on('error', function (err) {
        if (S.peer !== peer) return;
        if (!done) { fail(mapPeerError(err)); return; }
        // bağlandıktan sonra sinyal sunucusu hataları önemsiz (P2P kanal sürüyor)
      });
      peer.on('disconnected', function () { /* sinyal sunucusundan koptu; P2P kanal etkilenmez */ });
      peer.on('open', function () {
        if (S.peer !== peer || done) return;
        try { conn = peer.connect(PEER_PREFIX + c, { reliable: true, serialization: 'raw', metadata: { v: PROTOCOL_VERSION } }); }
        catch (e) { fail(mkErr('network')); return; }
        if (!conn) { fail(mkErr('network')); return; }
        S.hostConn = conn;
        conn.on('open', function () {
          if (S.hostConn !== conn) return;
          var hello = { t: 'hello', v: PROTOCOL_VERSION, name: sanitizeName(info.name), charId: sanitizeCharId(info.charId) };
          if (info.boost !== undefined) hello.boost = sanitizeBoost(info.boost);
          send(conn, hello);
        });
        conn.on('data', function (raw) {
          if (S.hostConn !== conn) return;
          S.stats.recv++;
          var m = decode(raw, store);
          if (!m) { S.stats.dropped++; return; }
          if (!done) {
            if (m.t === 'reject') {
              var rc = (m.code === 'full' || m.code === 'in-game' || m.code === 'version') ? m.code : 'network';
              fail(mkErr(rc, ERR_MSG[rc]));
              return;
            }
            if (m.t !== 'welcome') return;
            var id = sanitizeId(m.id), lob = sanitizeLobby(m.lobby);
            if (!id || !lob) { fail(mkErr('network')); return; }
            done = true; clearTimeout(timer);
            S.myId = id; S.lobby = lob; S.lastHostMsg = now();
            startTick();
            resolve();
            emit('lobby', lobbySnapshot());
            return;
          }
          onClientMessage(m);
        });
        conn.on('close', function () {
          if (S.hostConn !== conn) return;
          if (!done) fail(mkErr('network', 'Oda sahibi bağlantıyı kapattı.'));
          else disconnectClient('Oda sahibi ayrıldı.');
        });
        conn.on('error', function () {
          if (S.hostConn !== conn) return;
          if (!conn.open) {
            if (!done) fail(mkErr('network'));
            else disconnectClient('Bağlantı hatası.');
          }
        });
      });
    });
  }

  // ---------------------------------------------------------------- host
  function createRoom(info) {
    info = isObj(info) ? info : {};
    return new Promise(function (resolve, reject) {
      if (!isAvailable()) { reject(mkErr('network', ERR_MSG.unavailable)); return; }
      if (S.role) leave();
      var attempts = 0;
      function attempt() {
        attempts++;
        var code = randomCode(), peer, settled = false;
        S.role = 'host';
        S.code = code;
        try { peer = makePeer(PEER_PREFIX + code); } catch (e) { teardown(); reject(mkErr('network')); return; }
        S.peer = peer;
        var timer = setTimeout(function () {
          if (settled) return; settled = true;
          teardown(); reject(mkErr('timeout', 'Sunucuya bağlanılamadı (zaman aşımı).'));
        }, CONNECT_TIMEOUT);
        peer.on('open', function () {
          if (settled || S.peer !== peer) return;
          settled = true; clearTimeout(timer);
          S.players = []; S.peers = {}; S.pending = []; S.nextId = 1;
          S.lobbyState = 'lobby'; S.countdown = null;
          var me = addPlayer(info.name, info.charId, true, info.boost);
          S.myId = me.id;
          startTick();
          resolve({ code: code });
          emit('lobby', lobbySnapshot());
        });
        peer.on('connection', function (conn) {
          if (S.peer !== peer) { try { conn.close(); } catch (e) {} return; }
          onHostConnection(conn);
        });
        peer.on('disconnected', function () {
          // Sinyal sunucusu bağlantısı koptu: mevcut oyuncular etkilenmez, yeni katılım için yeniden bağlan.
          if (S.peer === peer && settled) setTimeout(function () {
            try { if (S.peer === peer && !peer.destroyed && peer.disconnected) peer.reconnect(); } catch (e) {}
          }, 1500);
        });
        peer.on('error', function (err) {
          if (S.peer !== peer) return;
          var type = err && err.type;
          if (!settled) {
            settled = true; clearTimeout(timer);
            if (type === 'unavailable-id' && attempts < 5) {
              try { peer.destroy(); } catch (e) {}
              S.peer = null;
              attempt();
              return;
            }
            teardown();
            reject(type === 'unavailable-id' ? mkErr('network', 'Oda kodu üretilemedi, tekrar dene.') : mapPeerError(err));
            return;
          }
          // Oda kurulduktan sonra: bağlantı başına hatalar (ör. peer-unavailable) önemsiz.
          if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed') {
            emit('error', mkErr('network', 'Sunucu bağlantısı koptu; yeni oyuncular katılamayabilir.'));
          }
        });
      }
      attempt();
    });
  }

  // ---------------------------------------------------------------- genel API
  function isAvailable() { return typeof window.Peer === 'function' && typeof window.RTCPeerConnection !== 'undefined'; }

  function teardown() {
    stopTick();
    if (S.countdownTimer) clearInterval(S.countdownTimer);
    if (S.inputTimer) clearTimeout(S.inputTimer);
    var peer = S.peer, conns = [];
    for (var pid in S.peers) if (S.peers.hasOwnProperty(pid)) conns.push(S.peers[pid].conn);
    for (var i = 0; i < S.pending.length; i++) conns.push(S.pending[i].conn);
    if (S.hostConn) conns.push(S.hostConn);
    var stats = S.stats;
    S = freshState();
    S.stats = stats;
    // Kısa gecikme: son mesajların (bye/leave) gitmesine izin ver.
    setTimeout(function () {
      for (var j = 0; j < conns.length; j++) { try { conns[j].close(); } catch (e) {} }
      try { if (peer && !peer.destroyed) peer.destroy(); } catch (e) {}
    }, 150);
  }

  function leave() {
    if (!S.role) return;
    if (S.role === 'host') broadcast({ t: 'bye' });
    else if (S.hostConn) send(S.hostConn, { t: 'leave' });
    teardown();
  }

  function setLocal(req) {
    if (!isObj(req)) return;
    var clean = {};
    if (req.name !== undefined) clean.name = sanitizeName(req.name);
    if (req.charId !== undefined) clean.charId = sanitizeCharId(req.charId, undefined);
    if (req.team !== undefined) { var t = sanitizeTeam(req.team); if (t) clean.team = t; }
    if (req.ready !== undefined) clean.ready = req.ready === true;
    if (req.boost !== undefined) clean.boost = sanitizeBoost(req.boost);
    if (S.role === 'host') applySet(findPlayer(S.myId), clean);
    else if (S.role === 'client' && S.hostConn) { clean.t = 'set'; send(S.hostConn, clean); }
  }

  function flushInput() {
    S.inputTimer = null;
    if (S.role !== 'client' || !S.hostConn || !S.lastInput) return;
    S.lastInputSent = now();
    S.stats.inputsSent++;
    send(S.hostConn, { t: 'input', i: S.lastInput });
  }
  function sendInput(input) {
    if (S.role !== 'client' || !S.hostConn) return;
    var inp = sanitizeInput(input);
    if (!inp) return;
    var prev = S.lastInput;
    S.lastInput = inp;
    var urgent = !prev || prev.attackTaps !== inp.attackTaps || prev.superPresses !== inp.superPresses;
    var since = now() - S.lastInputSent;
    if (urgent || since >= INPUT_INTERVAL) {
      if (S.inputTimer) { clearTimeout(S.inputTimer); S.inputTimer = null; }
      flushInput();
    } else if (!S.inputTimer) {
      S.inputTimer = setTimeout(flushInput, Math.max(0, INPUT_INTERVAL - since));
    }
  }

  function broadcastSnapshot(snap) {
    if (S.role !== 'host' || !isObj(snap)) return;
    var str;
    try { str = JSON.stringify({ t: 'snap', s: snap }); } catch (e) { return; }
    var msg = null;
    for (var pid in S.peers) if (S.peers.hasOwnProperty(pid)) {
      var conn = S.peers[pid].conn;
      if (!conn || !conn.open) continue;
      var dc = conn.dataChannel;
      if ((dc && dc.bufferedAmount > SNAP_BUFFER_LIMIT) || (conn.bufferSize > 0)) { S.stats.snapSkipped++; continue; }
      if (str.length <= CHUNK_SIZE) rawSend(conn, str);
      else { msg = msg || { t: 'snap', s: snap }; send(conn, msg); }
      S.stats.snapsSent++;
    }
  }

  function endMatch() {
    if (S.role !== 'host') return;
    cancelCountdown();
    S.lobbyState = 'lobby';
    S.countdown = null;
    for (var i = 0; i < S.players.length; i++) S.players[i].ready = false;
    broadcast({ t: 'end' });
    emit('end');
    lobbyChanged();
  }

  function debug() {
    var conns = {};
    for (var pid in S.peers) if (S.peers.hasOwnProperty(pid)) {
      var e = S.peers[pid];
      conns[pid] = { open: !!(e.conn && e.conn.open), silentMs: Math.round(now() - e.lastSeen), buffered: e.conn && e.conn.dataChannel ? e.conn.dataChannel.bufferedAmount : null };
    }
    return {
      role: S.role, code: S.code, myId: S.myId, peerId: S.peer ? S.peer.id : null,
      peerOpen: !!(S.peer && S.peer.open), lobby: lobbySnapshot(), conns: conns, pending: S.pending.length,
      hostConnOpen: !!(S.hostConn && S.hostConn.open), lastHostMsgAgoMs: S.lastHostMsg ? Math.round(now() - S.lastHostMsg) : null,
      stats: JSON.parse(JSON.stringify(S.stats))
    };
  }

  function onPageExit() { try { leave(); } catch (e) {} }
  window.addEventListener('pagehide', onPageExit);
  window.addEventListener('beforeunload', onPageExit);

  window.SeaNet = {
    PROTOCOL_VERSION: PROTOCOL_VERSION,
    SITE_CHANNEL: SITE_CHANNEL,
    MAX_PLAYERS: MAX_PLAYERS,
    isAvailable: isAvailable,
    createRoom: createRoom,
    joinRoom: joinRoom,
    leave: leave,
    setLocal: setLocal,
    isHost: function () { return S.role === 'host'; },
    isConnected: function () { return !!S.role && !!S.myId; },
    myId: function () { return S.myId; },
    getLobby: lobbySnapshot,
    on: on,
    off: off,
    sendInput: sendInput,
    broadcastSnapshot: broadcastSnapshot,
    endMatch: endMatch,
    sendChat: sendChat,
    normalizeCode: normalizeCode,
    _debug: debug
  };
})();
