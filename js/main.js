/* ==========================================================
   Derin Arena — Koordinatör (main.js)
   SeaUI (arayüz) ile SeaEngine (oyun motoru) arasındaki köprü.
   Yeni global tanımlamaz.
   ========================================================== */
(function () {
  'use strict';

  var UI = window.SeaUI;
  var SE = window.SeaEngine;
  var canvas = document.getElementById('game-canvas');

  if (!UI || !SE || typeof SE.createGame !== 'function' || !canvas) {
    if (window.console) console.error('[Derin Arena] Modüller yüklenemedi (SeaUI / SeaEngine / #game-canvas).');
    return;
  }

  var game = null;          // gerçek maç
  var demo = null;          // menü arkasındaki canlı demo maç
  var demoTimer = null;
  var charId = null;        // son seçilen karakter
  var state = 'menu';       // 'menu' | 'online' | 'lobby' | 'game' | 'pause' | 'over'
  var matchToken = 0;       // eski maçlardan gelen olayları ayıklamak için

  // Çok oyunculu durum (SeaNet isteğe bağlı; yoksa tek oyunculu aynen çalışır)
  var NET = window.SeaNet || null;
  var mp = {
    inRoom: false,          // bir odadayız (lobi veya maç)
    mode: null,             // null (tek oyunculu) | 'host' | 'client' — aktif maçın modu
    snapTimer: null,        // host: snapshot yayını
    endTimer: null,         // host: maç sonu → lobiye dönüş
    connectToken: 0,        // oda kur/katıl isteği iptal edildiyse sonucu yoksaymak için
    hiddenAt: 0             // host: sekmenin arka plana alındığı an
  };
  var SNAP_MS = 50;         // ~20 Hz
  var MP_END_DELAY = 6500;  // maç sonu ekranından sonra otomatik lobiye dönüş

  // ---------------- Ses (SeaAudio isteğe bağlı) ----------------
  var AU = window.SeaAudio || null;

  function audioCall(fn) {
    if (!AU || typeof AU[fn] !== 'function') return;
    try { return AU[fn].apply(AU, Array.prototype.slice.call(arguments, 1)); }
    catch (e) { /* ses hatası oyunu durdurmasın */ }
  }

  // Tarayıcı autoplay kuralı: kullanıcı etkileşiminde sesi aç + müziği başlat.
  // Mobilde touchstart/pointerdown "kullanıcı etkinleştirmesi" sayılmaz (Chrome/Android,
  // iOS Safari): ses ancak touchend/pointerup/click ile açılır. Bu yüzden ses bağlamı
  // gerçekten çalışana kadar her etkileşimde tekrar denenir, sonra dinleyiciler kaldırılır.
  var musicStarted = false;
  var UNLOCK_EVENTS = ['touchend', 'pointerup', 'click', 'keydown', 'mousedown', 'pointerdown', 'touchstart'];
  function audioRunning() { return !!(AU && typeof AU.isRunning === 'function' && AU.isRunning()); }
  function unlockAudio() {
    audioCall('unlock');
    if (!musicStarted) { musicStarted = true; audioCall('startMusic'); }
    if (audioRunning()) {
      UNLOCK_EVENTS.forEach(function (n) { window.removeEventListener(n, unlockAudio, true); });
    }
  }
  if (AU) UNLOCK_EVENTS.forEach(function (n) { window.addEventListener(n, unlockAudio, { capture: true, passive: true }); });

  // ---------------- Demo arka plan ----------------
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function startDemo() {
    if (reduceMotion || demo || game) return;
    try {
      var list = SE.CHARACTERS || [];
      var pick = list.length ? list[Math.floor(Math.random() * list.length)].id : undefined;
      demo = SE.createGame(canvas, { playerCharId: pick, demo: true, onEvent: onDemoEvent });
      demo.start();
      document.body.classList.add('demo-bg');
    } catch (err) {
      demo = null;
      document.body.classList.remove('demo-bg');
      if (window.console) console.warn('[Derin Arena] Demo başlatılamadı:', err);
    }
  }

  function stopDemo() {
    if (demoTimer) { clearTimeout(demoTimer); demoTimer = null; }
    if (demo) { try { demo.destroy(); } catch (e) { /* yoksay */ } demo = null; }
    document.body.classList.remove('demo-bg');
  }

  // Demo olayları HUD'a gitmez; sadece maç bitince yeni demo başlatılır.
  function onDemoEvent(type) {
    if (type !== 'gameOver') return;
    if (demoTimer) clearTimeout(demoTimer);
    demoTimer = setTimeout(function () {
      demoTimer = null;
      if (game) return;
      stopDemo();
      startDemo();
    }, 2500);
  }

  // ---------------- Maç yönetimi ----------------
  // [İstatistik] SeaStats (js/analytics.js) isteğe bağlı; yoksa / kapalıysa hiçbir şey olmaz.
  function stats(fn, arg) {
    if (!window.SeaStats || typeof window.SeaStats[fn] !== 'function') return;
    try { window.SeaStats[fn](arg); } catch (e) { /* istatistik hatası oyunu etkilemesin */ }
  }

  // [Gizli hile] SeaCheats (js/cheats.js) isteğe bağlı; yoksa çarpan yok
  function cheatBoost() {
    try { if (window.SeaCheats && typeof SeaCheats.getBoost === 'function') return SeaCheats.getBoost(); } catch (e) { /* yoksay */ }
    return null;
  }
  function cheatActive() {
    try { return !!(window.SeaCheats && SeaCheats.isActive()); } catch (e) { return false; }
  }

  function destroyGame() {
    stats('matchCancel'); // [İstatistik] bitmeden kapanan maç kaydedilmez (MP'de ayrılma exitRoom'da kaydedilir)
    matchToken++;
    if (mp.snapTimer) { clearInterval(mp.snapTimer); mp.snapTimer = null; }
    if (mp.endTimer) { clearTimeout(mp.endTimer); mp.endTimer = null; }
    mp.mode = null;
    if (game) { try { game.destroy(); } catch (e) { /* yoksay */ } game = null; }
  }

  function startMatch(id) {
    stopDemo();
    destroyGame();
    charId = id || charId;
    var token = matchToken;
    game = SE.createGame(canvas, {
      playerCharId: charId,
      playerBoost: cheatBoost(),
      onEvent: function (type, data) {
        if (token !== matchToken) return; // eski maç
        onGameEvent(type, data);
      }
    });
    state = 'game';
    rotateSkipped = false;
    clearRotate();
    if (CHAT) CHAT.clear();
    UI.showScreen('game');
    game.start();
    stats('matchStart', { mode: 'single', charId: charId, team: 'blue', humanPlayers: 1, boosted: cheatActive() }); // [İstatistik]
    checkOrientation();
  }

  function onGameEvent(type, data) {
    switch (type) {
      case 'hud': UI.updateHud(data); break;
      case 'kill': UI.addKillFeed(data); break;
      case 'superReady': UI.showSuperReady(data); break;
      case 'chat': chatLog(data); break; // bot hızlı mesajı (motor balonu kendisi çizer)
      // Ses olayları sadece gerçek maçtan çalınır (demo olayları onDemoEvent'te yok sayılır)
      case 'sfx':
        if (data && data.name) { audioCall('play', data.name, data); haptic(data); }
        break;
      case 'gameOver':
        state = 'over';
        clearRotate();
        audioCall('duckMusic', 1);
        UI.showGameOver(data);
        // [İstatistik] maç sonucu (demo maçlar buraya hiç gelmez)
        if (data) {
          var st = data.stats || {};
          stats('matchEnd', { result: data.result, kills: st.kills, deaths: st.deaths, pearls: st.pearlsCollected,
            damage: st.damageDealt, blueScore: data.blueScore, redScore: data.redScore });
        }
        // Çok oyunculu: host birkaç saniye sonra herkesi lobiye döndürür
        if (mp.mode === 'host' && !mp.endTimer) {
          mp.endTimer = setTimeout(function () {
            mp.endTimer = null;
            if (mp.inRoom && NET) NET.endMatch();
          }, MP_END_DELAY);
        }
        break;
    }
  }

  // ---------------- Titreşim (telefonlarda kısa, hafif) ----------------
  var canVibrate = !!(navigator && typeof navigator.vibrate === 'function');
  var lastBuzz = 0;
  function buzz(pattern, minGap) {
    if (!canVibrate) return;
    var now = Date.now();
    if (now - lastBuzz < (minGap || 0)) return;
    lastBuzz = now;
    try { navigator.vibrate(pattern); } catch (e) { canVibrate = false; }
  }
  function haptic(d) {
    if (!canVibrate) return;
    switch (d.name) {
      case 'playerHurt': buzz(18, 160); break;
      case 'death': if (d.isPlayer) buzz([60, 50, 90], 0); break;
      case 'superReady': buzz([20, 40, 20], 0); break;
      case 'super': if (d.isPlayer) buzz(35, 0); break;
      case 'win': buzz([40, 60, 40, 60, 80], 0); break;
    }
  }

  // ---------------- Telefon dikey: "yan çevir" uyarısı ----------------
  // Yalnızca oyun ekranında, dokunmatik telefonda dikey tutulunca gösterilir; açıkken maç bekler.
  var rotPaused = false;       // uyarı yüzünden duraklatıldı mı
  var rotateSkipped = false;   // bu maç için "Dikey devam et" seçildi
  var portraitMQ = window.matchMedia ? window.matchMedia('(orientation: portrait) and (max-width: 900px)') : null;
  var coarse = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);

  function isPhonePortrait() {
    if (!coarse) return false;
    if (portraitMQ) return portraitMQ.matches;
    return window.innerHeight > window.innerWidth && window.innerWidth <= 900;
  }

  var rotateText = document.querySelector('#rotate-overlay .rotate-text');
  var rotateTextSingle = rotateText ? rotateText.textContent : '';
  function setRotateOverlay(on) {
    // Çok oyunculuda maç beklemez (yalnızca yerel girdi kapanır): metni ona göre ayarla
    if (on && rotateText) {
      rotateText.textContent = mp.mode
        ? 'Derin Arena yatay ekranda çok daha rahat oynanır. Maç devam ediyor!'
        : rotateTextSingle;
    }
    document.body.classList.toggle('rotate-on', !!on);
  }

  function checkOrientation() {
    var need = state === 'game' && !!game && !rotateSkipped && isPhonePortrait();
    if (need && !rotPaused) {
      rotPaused = true;
      try { game.pause(); } catch (e) { /* yoksay */ }
      if (UI.resetTouch) UI.resetTouch();
      setRotateOverlay(true);
      audioCall('duckMusic', 0.45);
    } else if (!need && rotPaused) {
      rotPaused = false;
      setRotateOverlay(false);
      if (state === 'game' && game) {
        audioCall('duckMusic', 1);
        try { game.resume(); } catch (e) { /* yoksay */ }
      }
    }
  }

  function clearRotate() {
    rotPaused = false;
    setRotateOverlay(false);
  }

  var skipBtn = document.getElementById('btn-rotate-skip');
  if (skipBtn) {
    skipBtn.addEventListener('click', function (ev) {
      ev.preventDefault();
      rotateSkipped = true;
      audioCall('play', 'uiClick');
      checkOrientation();
    });
  }

  function onViewportChange() {
    if (game) { try { game.resize(); } catch (e) { /* yoksay */ } }
    checkOrientation();
  }
  if (portraitMQ) {
    if (portraitMQ.addEventListener) portraitMQ.addEventListener('change', onViewportChange);
    else if (portraitMQ.addListener) portraitMQ.addListener(onViewportChange);
  }
  window.addEventListener('orientationchange', function () {
    // bazı telefonlarda boyutlar dönüşten biraz sonra güncellenir
    setTimeout(onViewportChange, 60);
    setTimeout(onViewportChange, 350);
  });
  window.addEventListener('resize', checkOrientation);

  function goMenu() {
    audioCall('duckMusic', 1);
    clearRotate();
    destroyGame();
    state = 'menu';
    UI.showScreen('menu');
    startDemo();
  }

  function pauseGame() {
    if (state !== 'game' || !game) return;
    clearRotate();
    game.pause();
    state = 'pause';
    UI.showScreen('pause');
    audioCall('duckMusic', 0.45);
  }

  function resumeGame() {
    if (state !== 'pause' || !game) return;
    audioCall('duckMusic', 1);
    state = 'game';
    UI.showScreen('game');
    game.resume();
    checkOrientation();
  }

  function togglePause() {
    if (state === 'game') pauseGame();
    else if (state === 'pause') resumeGame();
  }

  // ---------------- Çok oyunculu ----------------
  function lastChar() {
    var id = charId;
    if (!id) { try { id = window.localStorage ? localStorage.getItem('derinArena.lastChar') : null; } catch (e) { id = null; } }
    var list = SE.CHARACTERS || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return id;
    return list.length ? list[0].id : undefined;
  }

  function refreshLobby() {
    if (!NET || !mp.inRoom) return;
    try { UI.showLobby(NET.getLobby(), NET.myId()); } catch (e) { /* yoksay */ }
  }

  function showLobbyScreen() {
    destroyGame();
    clearRotate();
    audioCall('duckMusic', 1);
    state = 'lobby';
    refreshLobby();
    UI.showScreen('lobby');
    startDemo();
  }

  function enterRoom() {
    mp.inRoom = true;
    if (CHAT) CHAT.clear();
    UI.setMultiplayer(true);
    UI.showOnlineStatus('', false);
    var b = cheatBoost();
    if (NET && b) { try { NET.setLocal({ boost: b }); } catch (e) { /* yoksay */ } }
    showLobbyScreen();
  }

  // Odadan çıkış (kendi isteğimizle veya bağlantı koptuğunda): online ekranına dön
  function exitRoom(errorText) {
    mp.connectToken++;
    mp.inRoom = false;
    // [İstatistik] çok oyunculu maç sürerken ayrılma / bağlantı kopması
    if (game && mp.mode && (state === 'game' || state === 'pause')) stats('matchEnd', { result: 'left' });
    if (NET) { try { NET.leave(); } catch (e) { /* yoksay */ } }
    destroyGame();
    clearRotate();
    audioCall('duckMusic', 1);
    UI.setMultiplayer(false);
    state = 'online';
    UI.showScreen('online');
    UI.showOnlineStatus(errorText || '', !!errorText);
    startDemo();
  }

  function connectRoom(promiseFn) {
    if (!NET) { UI.showOnlineStatus('Çok oyunculu mod kullanılamıyor.', true); return; }
    var token = ++mp.connectToken;
    var p;
    try { p = promiseFn(); } catch (e) { p = Promise.reject(e); }
    p.then(function () {
      if (token !== mp.connectToken || state !== 'online') { try { NET.leave(); } catch (e) { /* yoksay */ } return; }
      enterRoom();
    }, function (err) {
      if (token !== mp.connectToken) return;
      UI.showOnlineStatus((err && err.message) || 'Bağlantı hatası. Tekrar dene.', true);
    });
  }

  function startMpMatch(info) {
    if (!NET || !mp.inRoom || !info || !info.players) return;
    stopDemo();
    destroyGame();
    var isHost = NET.isHost();
    var token = matchToken;
    var opts = {
      mode: isHost ? 'host' : 'client',
      players: info.players,
      localPlayerId: info.localPlayerId,
      playerBoost: cheatBoost(), // host: kendi birimi (asıl çarpanlar players[].boost'ta); istemci: hareket tahmini
      onEvent: function (type, data) {
        if (token !== matchToken) return;
        onGameEvent(type, data);
      }
    };
    if (!isHost) opts.onLocalInput = function (inp) { if (token === matchToken) NET.sendInput(inp); };
    try {
      game = SE.createGame(canvas, opts);
    } catch (err) {
      game = null;
      if (window.console) console.error('[Derin Arena] Çok oyunculu maç başlatılamadı:', err);
      exitRoom('Maç başlatılamadı.');
      return;
    }
    mp.mode = opts.mode;
    state = 'game';
    rotateSkipped = false;
    clearRotate();
    audioCall('duckMusic', 1);
    UI.showScreen('game');
    game.start();
    // [İstatistik]
    var me = null;
    for (var pi = 0; pi < info.players.length; pi++) if (String(info.players[pi].id) === String(info.localPlayerId)) me = info.players[pi];
    stats('matchStart', { mode: isHost ? 'mp-host' : 'mp-client', charId: me ? me.charId : lastChar(),
      team: me ? me.team : null, humanPlayers: info.players.length, boosted: cheatActive() });
    if (isHost) {
      mp.snapTimer = setInterval(function () {
        if (!game || token !== matchToken) return;
        try { NET.broadcastSnapshot(game.getSnapshot()); } catch (e) { /* yoksay */ }
      }, SNAP_MS);
    }
    checkOrientation();
  }

  // Maç sonu ekranındaki "Lobiye Dön"
  function backToLobby() {
    if (!mp.inRoom || !NET) return;
    if (NET.isHost()) {
      if (mp.endTimer) { clearTimeout(mp.endTimer); mp.endTimer = null; }
      NET.endMatch(); // 'end' olayı herkesi (bizi de) lobiye götürür
      return;
    }
    // İstemci: lobiyi yerelde göster; host 'end' gönderince lobi zaten güncellenir
    showLobbyScreen();
    var lob = NET.getLobby();
    if (lob && lob.state === 'playing') UI.showToast('Oda sahibi maçı kapatınca hazır olabilirsin');
  }

  if (NET && typeof NET.on === 'function') {
    NET.on('lobby', function () { refreshLobby(); });
    NET.on('start', function (info) { startMpMatch(info); });
    NET.on('input', function (d) {
      if (game && mp.mode === 'host' && d) { try { game.setRemoteInput(d.playerId, d.input); } catch (e) { /* yoksay */ } }
    });
    NET.on('snapshot', function (snap) {
      if (game && mp.mode === 'client') { try { game.applySnapshot(snap); } catch (e) { if (window.console) console.error(e); } }
    });
    NET.on('end', function () {
      if (!mp.inRoom) return;
      showLobbyScreen();
    });
    NET.on('playerLeft', function (d) {
      if (!mp.inRoom || !d) return;
      if (game && mp.mode === 'host') { try { game.removePlayer(d.playerId); } catch (e) { /* yoksay */ } }
      UI.showToast((d.name || 'Bir oyuncu') + ' ayrıldı' + (game ? ' — yerine bot geçti' : ''));
    });
    NET.on('disconnected', function (d) {
      if (!mp.inRoom) return;
      exitRoom((d && d.reason) || 'Bağlantı koptu.');
    });
    NET.on('error', function (d) {
      if (mp.inRoom && d && d.message) UI.showToast(d.message);
    });
  }

  // Online ekranındaki "Geri": bekleyen bağlantı isteğini iptal et
  var onlineBack = document.getElementById('btn-online-back');
  if (onlineBack) onlineBack.addEventListener('click', function () {
    mp.connectToken++;
    if (NET && !mp.inRoom) { try { NET.leave(); } catch (e) { /* yoksay */ } }
    state = 'menu';
  });

  // ---------------- Hızlı mesajlar (SeaChat isteğe bağlı) ----------------
  var CHAT = window.SeaChat || null;
  var lastChatSound = 0;
  function chatLog(d) {
    if (!CHAT || !d) return;
    CHAT.log({ name: d.name, team: d.team, msgId: d.msgId, mine: !!d.mine });
    var t = Date.now();
    if (t - lastChatSound > 250) { lastChatSound = t; audioCall('play', 'uiSelect'); }
  }
  function localTeam() {
    if (mp.inRoom && NET) {
      var lob = NET.getLobby(), id = NET.myId();
      if (lob && lob.players) for (var i = 0; i < lob.players.length; i++) if (lob.players[i].id === id) return lob.players[i].team;
    }
    return 'blue';
  }
  if (CHAT) {
    CHAT.init({
      // true: gönderildi (yerel bekleme süresi başlar)
      onSend: function (msgId) {
        if (mp.inRoom && NET) return NET.sendChat(msgId); // görüntü host onayıyla ('chat' olayı) gelir
        if (!game || (state !== 'game' && state !== 'over' && state !== 'pause')) return false;
        game.showChat('local', msgId);
        chatLog({ name: 'Sen', team: localTeam(), msgId: msgId, mine: true });
        return true;
      },
      onOpen: function () { audioCall('play', 'uiClick'); }
    });
    if (NET && typeof NET.on === 'function') {
      NET.on('chat', function (d) {
        if (!mp.inRoom || !d) return;
        var mine = d.playerId === NET.myId();
        if (game) { try { game.showChat(d.playerId, d.msgId); } catch (e) { /* yoksay */ } }
        chatLog({ name: mine ? 'Sen' : d.name, team: d.team, msgId: d.msgId, mine: mine });
      });
    }
  }

  // ---------------- Arayüz bağlantısı ----------------
  UI.init({
    onPlay: function (id) { startMatch(id); },
    onRestart: function () { startMatch(charId); },
    onMenu: goMenu,
    onPauseToggle: togglePause,
    onVirtualInput: function (input) { if (game && state === 'game') game.setVirtualInput(input); },
    // Çok oyunculu
    onOnlineMenu: function () { state = 'online'; UI.showScreen('online'); },
    onCreateRoom: function (name) {
      stats('setName', name); // [İstatistik]
      connectRoom(function () { return NET.createRoom({ name: name, charId: lastChar(), boost: cheatBoost() || undefined }); });
    },
    onJoinRoom: function (code, name) {
      stats('setName', name); // [İstatistik]
      connectRoom(function () { return NET.joinRoom(code, { name: name, charId: lastChar(), boost: cheatBoost() || undefined }); });
    },
    onLobbyChange: function (change) { if (NET && mp.inRoom && change) NET.setLocal(change); },
    onLeaveRoom: function () { exitRoom(); },
    onBackToLobby: backToLobby
  });

  // [Gizli hile] lobideyken hile açılır/kapanırsa host'a sessizce bildir (lobide kimseye gösterilmez)
  if (window.SeaCheats && typeof SeaCheats.onChange === 'function') {
    SeaCheats.onChange(function (b) {
      if (NET && mp.inRoom) { try { NET.setLocal({ boost: b }); } catch (e) { /* yoksay */ } }
    });
  }

  // Test kancası: yalnızca adres ?debug ile açıldığında (sözleşme dışı; normal kullanımda global yok)
  if (/[?&]debug\b/.test(location.search)) {
    try {
      Object.defineProperty(window, '__derinDebug', { value: { game: function () { return game; }, state: function () { return state; }, mp: mp } });
    } catch (e) { /* yoksay */ }
  }

  // ESC / P: duraklat / devam
  window.addEventListener('keydown', function (ev) {
    if (ev.repeat) return;
    var tg = ev.target, tag = tg && tg.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || (tg && tg.isContentEditable)) return;
    if (ev.key === 'Escape' || ev.key === 'Esc' || ev.code === 'KeyP') {
      if (state === 'game' || state === 'pause') { ev.preventDefault(); togglePause(); }
    }
  });

  // Sekme / pencere odağı kaybolunca otomatik duraklat (çok oyunculuda maç durmaz)
  function autoPause() { if (!mp.mode) pauseGame(); }
  window.addEventListener('blur', autoPause);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      autoPause();
      if (mp.mode === 'host' && game) mp.hiddenAt = Date.now();
      if (demo) { try { demo.pause(); } catch (e) { /* yoksay */ } }
    } else {
      if (demo && !game) { try { demo.resume(); } catch (e) { /* yoksay */ } }
      if (mp.hiddenAt) {
        var away = Date.now() - mp.hiddenAt;
        mp.hiddenAt = 0;
        if (away > 1500 && mp.mode === 'host' && game && (state === 'game' || state === 'pause')) {
          UI.showToast('Oda sahibi sensin: sekmeyi açık tut, yoksa oyun herkes için yavaşlar');
        }
      }
    }
  });

  // Web uygulaması bildirimi: yalnızca http(s) altında eklenir (file:// üzerinde CORS hatası vermesin)
  try {
    if (/^https?:$/.test(location.protocol) && !document.querySelector('link[rel="manifest"]')) {
      var mf = document.createElement('link');
      mf.rel = 'manifest';
      mf.href = 'manifest.webmanifest';
      document.head.appendChild(mf);
    }
  } catch (e) { /* yoksay */ }

  stats('start'); // [İstatistik] ziyaret kaydı + süre takibi (yalnızca canlı sitede etkin)
  startDemo();

  // [Davet linki] adres ?oda=123456 ile açıldıysa çok oyunculu ekranı kod dolu açılır
  if (window.SeaInvite && typeof SeaInvite.boot === 'function') {
    try { if (SeaInvite.boot()) state = 'online'; } catch (e) { /* yoksay */ }
  }
})();
