/* ==========================================================
   Derin Arena — Anonim istatistikler (analytics.js) → window.SeaStats
   Supabase REST'e (kütüphanesiz, fetch ile) yazar. IP adresi toplanmaz.
   Sadece canlı sitede (DERIN_ANALYTICS.liveSites) veya adres ?istatistik=test ile açıldığında
   çalışır; aksi halde tüm metotlar hiçbir şey yapmaz. Hiçbir hata oyunu etkilemez.
   Ayarlar: js/analytics-config.js — Şema: supabase/schema.sql
   ========================================================== */
(function () {
  'use strict';

  var HEARTBEAT_MS = 30000;
  var VID_KEY = 'derinArena.vid';
  var NAME_KEY = 'derinArena.name';

  function noop() {}
  var api = {
    enabled: false,
    start: noop, setName: noop, matchStart: noop, matchEnd: noop, matchCancel: noop,
    // Admin paneliyle ortak puan formülü
    score: score
  };
  window.SeaStats = api;

  function score(s) {
    s = s || {};
    var r = s.result;
    var v = int(s.kills, 0, 999) * 100 + int(s.pearls, 0, 999) * 50 + Math.floor(int(s.damage, 0, 10000000) / 100) -
      int(s.deaths, 0, 999) * 25 + (r === 'win' ? 300 : r === 'draw' ? 100 : 0);
    return Math.max(0, Math.min(1000000, v));
  }

  function int(v, lo, hi) {
    v = Number(v);
    if (!isFinite(v)) v = 0;
    v = Math.round(v);
    return v < lo ? lo : v > hi ? hi : v;
  }

  function str(v, max, fallback) {
    v = v == null ? '' : String(v).replace(/[\u0000-\u001f\u007f]/g, '').trim();
    if (Array.from) v = Array.from(v).slice(0, max).join(''); else v = v.slice(0, max);
    return v || fallback || '';
  }

  var cfg = window.DERIN_ANALYTICS || {};
  var testMode = false, live = false;
  try {
    testMode = /[?&]istatistik=test(?:&|#|$)/.test(location.search);
    var host = String(location.hostname || '').toLowerCase();
    var path = String(location.pathname || '/');
    var pathSlash = path.charAt(path.length - 1) === '/' ? path : path + '/';
    var sites = Array.isArray(cfg.liveSites) ? cfg.liveSites : [];
    for (var i = 0; i < sites.length; i++) {
      var s = sites[i] || {};
      var p = String(s.path || '/');
      if (String(s.host || '').toLowerCase() === host && (path.indexOf(p) === 0 || pathSlash.indexOf(p) === 0)) { live = true; break; }
    }
  } catch (e) { live = false; }

  var baseUrl = typeof cfg.url === 'string' ? cfg.url.trim().replace(/\/+$/, '') : '';
  var key = typeof cfg.anonKey === 'string' ? cfg.anonKey.trim() : '';
  if (!baseUrl || !key || !(live || testMode) || typeof window.fetch !== 'function') return;

  // ---------------- Etkin ----------------
  var REST = baseUrl + '/rest/v1/';
  var headers = { 'apikey': key, 'Content-Type': 'application/json', 'Prefer': 'return=minimal' };
  if (key.indexOf('eyJ') === 0) headers['Authorization'] = 'Bearer ' + key; // eski JWT "anon" anahtarı

  function uuid() {
    try { if (window.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID(); } catch (e) { /* yedek */ }
    var b = new Array(16), j;
    try {
      var a = new Uint8Array(16); crypto.getRandomValues(a);
      for (j = 0; j < 16; j++) b[j] = a[j];
    } catch (e) { for (j = 0; j < 16; j++) b[j] = Math.floor(Math.random() * 256); }
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    var h = b.map(function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function store(k, v) {
    try {
      if (!window.localStorage) return null;
      if (v === undefined) return localStorage.getItem(k);
      localStorage.setItem(k, v); return v;
    } catch (e) { return null; }
  }

  var visitorId = store(VID_KEY);
  if (!visitorId || !UUID_RE.test(visitorId)) { visitorId = uuid(); store(VID_KEY, visitorId); }
  var visitId = uuid();
  var visitOk = false;     // ziyaret satırı yazıldı mı (maçlar ona bağlanır)
  var started = false;
  var hbTimer = null;
  var current = null;      // devam eden maç

  var playerName = defaultName();
  function defaultName() {
    var n = str(store(NAME_KEY), 24, '');
    return n || ('Misafir-' + visitorId.slice(-4));
  }

  function log() {
    if (!testMode || !window.console) return;
    try { console.info.apply(console, ['[SeaStats]'].concat(Array.prototype.slice.call(arguments))); } catch (e) { /* yoksay */ }
  }

  // retry(res) → Promise<bool> | null: başarısız yanıtta isteğe bağlı tek yeniden deneme
  function send(path, body, keepalive, retry) {
    log('POST ' + path, body);
    try {
      return fetch(REST + path, {
        method: 'POST', headers: headers, body: JSON.stringify(body),
        mode: 'cors', credentials: 'omit', cache: 'no-store', keepalive: !!keepalive
      }).then(function (res) {
        if (!res.ok) {
          if (window.console && console.debug) console.debug('[SeaStats] ' + path + ' → HTTP ' + res.status);
          var again = retry ? retry(res) : null;
          return again || false;
        }
        return true;
      }, function (err) {
        if (window.console && console.debug) console.debug('[SeaStats] ' + path + ' gönderilemedi', err && err.message);
        return false;
      });
    } catch (e) { return Promise.resolve(false); }
  }

  function device() {
    var ua = navigator.userAgent || '';
    var touch = (navigator.maxTouchPoints || 0) > 1;
    if (/iPad|Tablet|PlayBook|Silk|Kindle/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) ||
        (/Macintosh/i.test(ua) && touch)) return 'tablet';
    if (/Mobi|iPhone|iPod|Android|IEMobile|Opera Mini/i.test(ua)) return 'mobile';
    return 'desktop';
  }

  function browser() {
    var ua = navigator.userAgent || '';
    if (/SamsungBrowser/i.test(ua)) return 'Samsung';
    if (/Edg(e|A|iOS)?\//.test(ua)) return 'Edge';
    if (/Firefox\/|FxiOS/.test(ua)) return 'Firefox';
    if (/OPR\/|Opera|YaBrowser|Vivaldi/.test(ua)) return 'Other';
    if (/Chrome\/|CriOS|Chromium/.test(ua)) return 'Chrome';
    if (/Safari\//.test(ua)) return 'Safari';
    return 'Other';
  }

  var lastHb = 0;
  function heartbeat(keepalive) {
    if (!started) return;
    var now = Date.now();
    if (now - lastHb < 2000) return; // sayfa kapanırken visibilitychange + pagehide birlikte gelir
    lastHb = now;
    send('rpc/heartbeat', { p_visit: visitId, p_visitor: visitorId, p_name: playerName }, keepalive);
  }

  function startHb() {
    if (hbTimer || document.hidden) return;
    hbTimer = setInterval(function () { heartbeat(false); }, HEARTBEAT_MS);
  }
  function stopHb() { if (hbTimer) { clearInterval(hbTimer); hbTimer = null; } }

  function start() {
    if (started) return;
    started = true;
    send('visits', {
      id: visitId,
      visitor_id: visitorId,
      player_name: playerName,
      device: device(),
      browser: browser(),
      lang: str(navigator.language, 16, '') || null,
      app_version: str(cfg.appVersion, 24, '') || null
    }).then(function (ok) { visitOk = !!ok; });
    startHb();

    document.addEventListener('visibilitychange', function () {
      try {
        if (document.hidden) { stopHb(); heartbeat(true); }
        else { heartbeat(false); startHb(); }
      } catch (e) { /* yoksay */ }
    });
    window.addEventListener('pagehide', function () {
      try {
        stopHb();
        // Çok oyunculu maçın ortasında sayfa kapanırsa: 'left' olarak kaydet
        if (current && current.mode !== 'single') end({ result: 'left' }, true);
        heartbeat(true);
      } catch (e) { /* yoksay */ }
    });
  }

  function setName(name) {
    var n = str(name, 24, '');
    if (n) playerName = n;
  }

  function matchStart(o) {
    o = o || {};
    var mode = o.mode === 'mp-host' || o.mode === 'mp-client' ? o.mode : 'single';
    current = {
      mode: mode,
      charId: str(o.charId, 24, 'unknown'),
      team: o.team === 'red' ? 'red' : o.team === 'blue' ? 'blue' : null,
      humanPlayers: int(o.humanPlayers || 1, 1, 6),
      boosted: o.boosted === true, // gizli hile kodu açıktı (js/cheats.js)
      t0: Date.now()
    };
  }

  function end(o, keepalive) {
    var m = current;
    if (!m) return;          // matchStart olmadan veya ikinci kez: yok say
    current = null;
    o = o || {};
    var result = { win: 1, lose: 1, draw: 1, left: 1 }[o.result] ? o.result : 'left';
    var row = {
      id: uuid(),
      visit_id: visitOk ? visitId : null,
      visitor_id: visitorId,
      player_name: playerName,
      mode: m.mode,
      char_id: m.charId,
      team: m.team,
      result: result,
      kills: int(o.kills, 0, 999),
      deaths: int(o.deaths, 0, 999),
      pearls: int(o.pearls, 0, 999),
      damage: int(o.damage, 0, 10000000),
      duration_sec: int((Date.now() - m.t0) / 1000, 0, 3600),
      human_players: m.humanPlayers,
      blue_score: o.blueScore == null ? null : int(o.blueScore, 0, 999),
      red_score: o.redScore == null ? null : int(o.redScore, 0, 999)
    };
    row.score = score({ result: result, kills: row.kills, deaths: row.deaths, pearls: row.pearls, damage: row.damage });
    row.boosted = !!m.boosted;
    // supabase/cheats.sql henüz çalıştırılmadıysa 'boosted' sütunu yoktur → PostgREST 400 (PGRST204);
    // bu durumda bir kez 'boosted' olmadan tekrar dene (maç yine kaydedilsin).
    send('matches', row, keepalive, function (res) {
      if (res.status !== 400) return null;
      return res.text().then(function (txt) {
        if (!/boosted/i.test(txt || '')) return false;
        var r2 = {}; for (var k in row) if (k !== 'boosted') r2[k] = row[k];
        return send('matches', r2, keepalive);
      }, function () { return false; });
    });
  }

  function safe(fn) {
    return function () { try { return fn.apply(null, arguments); } catch (e) { if (window.console && console.debug) console.debug('[SeaStats]', e); } };
  }

  api.enabled = true;
  api.start = safe(start);
  api.setName = safe(setName);
  api.matchStart = safe(matchStart);
  api.matchEnd = safe(function (o) { end(o, false); });
  api.matchCancel = safe(function () { current = null; });
  log('etkin (' + (live ? 'canlı site' : 'test modu') + ')', { visitor: visitorId, visit: visitId });
})();
