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
  var state = 'menu';       // 'menu' | 'game' | 'pause' | 'over'
  var matchToken = 0;       // eski maçlardan gelen olayları ayıklamak için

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
      if (state !== 'menu') return;
      stopDemo();
      startDemo();
    }, 2500);
  }

  // ---------------- Maç yönetimi ----------------
  function destroyGame() {
    matchToken++;
    if (game) { try { game.destroy(); } catch (e) { /* yoksay */ } game = null; }
  }

  function startMatch(id) {
    stopDemo();
    destroyGame();
    charId = id || charId;
    var token = matchToken;
    game = SE.createGame(canvas, {
      playerCharId: charId,
      onEvent: function (type, data) {
        if (token !== matchToken) return; // eski maç
        onGameEvent(type, data);
      }
    });
    state = 'game';
    rotateSkipped = false;
    clearRotate();
    UI.showScreen('game');
    game.start();
    checkOrientation();
  }

  function onGameEvent(type, data) {
    switch (type) {
      case 'hud': UI.updateHud(data); break;
      case 'kill': UI.addKillFeed(data); break;
      case 'superReady': UI.showSuperReady(data); break;
      // Ses olayları sadece gerçek maçtan çalınır (demo olayları onDemoEvent'te yok sayılır)
      case 'sfx':
        if (data && data.name) { audioCall('play', data.name, data); haptic(data); }
        break;
      case 'gameOver':
        state = 'over';
        clearRotate();
        UI.showGameOver(data);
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

  function setRotateOverlay(on) {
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

  // ---------------- Arayüz bağlantısı ----------------
  UI.init({
    onPlay: function (id) { startMatch(id); },
    onRestart: function () { startMatch(charId); },
    onMenu: goMenu,
    onPauseToggle: togglePause,
    onVirtualInput: function (input) { if (game && state === 'game') game.setVirtualInput(input); }
  });

  // ESC / P: duraklat / devam
  window.addEventListener('keydown', function (ev) {
    if (ev.repeat) return;
    if (ev.key === 'Escape' || ev.key === 'Esc' || ev.code === 'KeyP') {
      if (state === 'game' || state === 'pause') { ev.preventDefault(); togglePause(); }
    }
  });

  // Sekme / pencere odağı kaybolunca otomatik duraklat
  window.addEventListener('blur', pauseGame);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      pauseGame();
      if (demo) { try { demo.pause(); } catch (e) { /* yoksay */ } }
    } else if (demo && state === 'menu') {
      try { demo.resume(); } catch (e) { /* yoksay */ }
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

  startDemo();
})();
