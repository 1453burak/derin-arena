/* ==========================================================
   Derin Arena — Arayüz modülü (window.SeaUI)
   Sözleşme: CONTRACT.md → "Arayüz API".
   SeaEngine yükleme anında olmayabilir; her zaman fonksiyon içinde tembel okunur.
   ========================================================== */
(function () {
  'use strict';

  var STORAGE_KEY = 'derinArena.lastChar';
  var RING_LEN = 2 * Math.PI * 42; // SVG halka çevresi (r=42)
  var KILLFEED_MAX = 5;
  var KILLFEED_LIFE = 4000;

  var cb = {};
  var initialized = false;
  var currentScreen = null;
  var selectedId = null;
  var gridBuilt = false;
  var isTouch = false;
  var superWasReady = false;
  var toastTimer = null;

  // HUD önbelleği: yalnızca değişince DOM'a yaz
  var hudCache = {};

  var els = {};

  // ---------------- Yardımcılar ----------------
  function $(id) { return document.getElementById(id); }

  function engine() { return window.SeaEngine || null; }

  function characters() {
    var e = engine();
    return (e && Array.isArray(e.CHARACTERS)) ? e.CHARACTERS : [];
  }

  function findChar(id) {
    var list = characters();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function call(name) {
    var fn = cb[name];
    if (typeof fn === 'function') {
      try { return fn.apply(null, Array.prototype.slice.call(arguments, 1)); }
      catch (err) { if (window.console) console.error('[SeaUI] ' + name + ' hatası:', err); }
    }
  }

  // ---------------- Ses (SeaAudio isteğe bağlı) ----------------
  function audio() { return window.SeaAudio || null; }

  function sfx(name) {
    var A = audio();
    if (A && typeof A.play === 'function') {
      try { A.play(name); } catch (e) { /* yoksay */ }
    }
  }

  function refreshMute() {
    var btn = $('btn-mute');
    var A = audio();
    if (!btn) return;
    if (!A || typeof A.isMuted !== 'function') { btn.classList.add('hidden'); return; }
    var m = !!A.isMuted();
    btn.innerHTML = m ? '&#128263;' : '&#128266;';
    btn.classList.toggle('muted', m);
    btn.setAttribute('aria-label', m ? 'Sesi aç' : 'Sesi kapat');
    btn.setAttribute('aria-pressed', m ? 'true' : 'false');
  }

  function toggleMute() {
    var A = audio();
    if (!A || typeof A.setMuted !== 'function') return;
    try {
      A.setMuted(!A.isMuted());
      if (!A.isMuted()) sfx('uiClick');
    } catch (e) { /* yoksay */ }
    refreshMute();
  }

  function setupMute() {
    var btn = $('btn-mute');
    if (btn) {
      // Odak almasın: oyunda Space (süper) butonu tetiklemesin
      btn.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
      btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        toggleMute();
        btn.blur();
      });
    }
    window.addEventListener('keydown', function (ev) {
      if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey || isTypingTarget(ev.target)) return;
      if (ev.code === 'KeyM' || ev.key === 'm' || ev.key === 'M') toggleMute();
    });
    refreshMute();
  }

  function isTypingTarget(t) {
    if (!t || !t.tagName) return false;
    var tag = t.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!t.isContentEditable;
  }

  function setText(key, el, value) {
    var v = String(value);
    if (hudCache[key] !== v) { hudCache[key] = v; el.textContent = v; }
  }

  function setStyle(key, el, prop, value) {
    if (hudCache[key] !== value) { hudCache[key] = value; el.style[prop] = value; }
  }

  function toggleClass(key, el, cls, on) {
    on = !!on;
    if (hudCache[key] !== on) { hudCache[key] = on; el.classList.toggle(cls, on); }
  }

  function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }

  function fmtTime(sec) {
    sec = Math.max(0, Math.ceil(num(sec, 0)));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function bump(el) {
    el.classList.remove('bump');
    void el.offsetWidth; // animasyonu yeniden başlat
    el.classList.add('bump');
  }

  function storageGet() {
    try { return window.localStorage ? localStorage.getItem(STORAGE_KEY) : null; } catch (e) { return null; }
  }
  function storageSet(v) {
    try { if (window.localStorage) localStorage.setItem(STORAGE_KEY, v); } catch (e) { /* file:// kısıtı */ }
  }

  // ---------------- Menü süslemeleri ----------------
  function buildLogo() {
    fillLetters(document.querySelector('#logo .logo-top'), 'DERİN', 0);
    fillLetters(document.querySelector('#logo .logo-bottom'), 'ARENA', 5);
  }

  function fillLetters(container, text, offset) {
    if (!container) return;
    container.innerHTML = '';
    for (var i = 0; i < text.length; i++) {
      var s = document.createElement('span');
      s.className = 'ch' + (text[i] === ' ' ? ' space' : '');
      s.textContent = text[i];
      s.style.animationDelay = (-(i + offset) * 0.16) + 's';
      container.appendChild(s);
    }
  }

  function buildBubbles() {
    var box = $('bubbles');
    if (!box || box.childNodes.length) return;
    var count = window.innerWidth < 700 ? 16 : 28;
    for (var i = 0; i < count; i++) {
      var b = document.createElement('span');
      b.className = 'bubble';
      var size = 6 + Math.random() * 26;
      b.style.width = size + 'px';
      b.style.height = size + 'px';
      b.style.left = (Math.random() * 100) + '%';
      b.style.animationDuration = (7 + Math.random() * 9) + 's';
      b.style.animationDelay = (-Math.random() * 16) + 's';
      box.appendChild(b);
    }
  }

  // ---------------- Karakter seçimi ----------------
  function drawPortrait(canvas, ch, cssSize) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var px = Math.round(cssSize * dpr);
    if (canvas.width !== px) { canvas.width = px; canvas.height = px; }
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, px, px);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var c = cssSize / 2;
    var e = engine();
    var drawn = false;
    if (e && typeof e.drawCharacterPortrait === 'function') {
      try {
        ctx.save();
        e.drawCharacterPortrait(ctx, ch.id, c, c, cssSize * 0.9);
        ctx.restore();
        drawn = true;
      } catch (err) {
        try { ctx.restore(); } catch (e2) { /* yoksay */ }
        if (window.console) console.warn('[SeaUI] drawCharacterPortrait hatası:', err);
      }
    }
    if (!drawn) {
      // Yedek çizim: renkli daire + baş harf
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.beginPath();
      ctx.arc(c, c, cssSize * 0.34, 0, Math.PI * 2);
      ctx.fillStyle = ch.color || '#2f8cff';
      ctx.fill();
      ctx.lineWidth = Math.max(3, cssSize * 0.04);
      ctx.strokeStyle = '#031427';
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold ' + Math.round(cssSize * 0.3) + 'px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((ch.name || ch.id || '?').charAt(0).toUpperCase(), c, c + 1);
    }
  }

  function buildGrid() {
    var grid = els.grid;
    var list = characters();
    grid.innerHTML = '';
    if (!list.length) {
      var msg = document.createElement('div');
      msg.className = 'panel';
      msg.textContent = 'Karakterler yüklenemedi.';
      grid.appendChild(msg);
      gridBuilt = false;
      return;
    }
    list.forEach(function (ch, i) {
      var card = document.createElement('div');
      card.className = 'char-card';
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.setAttribute('data-id', ch.id);
      card.style.setProperty('--c', ch.color || '#2f8cff');
      card.style.animationDelay = (i * 0.05) + 's';

      var cv = document.createElement('canvas');
      card.appendChild(cv);

      var name = document.createElement('div');
      name.className = 'card-name';
      name.textContent = ch.name || ch.id;
      card.appendChild(name);

      var sp = document.createElement('div');
      sp.className = 'card-species';
      sp.textContent = ch.species || '';
      card.appendChild(sp);

      var role = document.createElement('span');
      role.className = 'role-tag';
      role.textContent = ch.role || '';
      card.appendChild(role);

      card.addEventListener('click', function () { sfx('uiSelect'); selectChar(ch.id); });
      card.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); sfx('uiSelect'); selectChar(ch.id); }
      });
      grid.appendChild(card);
      drawPortrait(cv, ch, 120);
    });
    gridBuilt = true;
  }

  function selectChar(id) {
    var ch = findChar(id);
    if (!ch) {
      var list = characters();
      if (!list.length) { els.startBtn.disabled = true; return; }
      ch = list[0];
    }
    selectedId = ch.id;
    els.startBtn.disabled = false;
    storageSet(ch.id);

    var cards = els.grid.querySelectorAll('.char-card');
    for (var i = 0; i < cards.length; i++) {
      cards[i].classList.toggle('selected', cards[i].getAttribute('data-id') === ch.id);
    }

    $('detail-name').textContent = ch.name || ch.id;
    $('detail-species').textContent = ch.species || '';
    $('detail-role').textContent = ch.role || '';
    $('detail-desc').textContent = ch.description || '';
    $('detail-attack-name').textContent = ch.attackName || '';
    $('detail-attack-desc').textContent = ch.attackDesc || '';
    $('detail-super-name').textContent = ch.superName || '';
    $('detail-super-desc').textContent = ch.superDesc || '';
    els.detail.style.borderColor = '';
    drawPortrait($('detail-portrait'), ch, 96);

    var st = ch.stats || {};
    var rows = [
      ['Can', st.hp], ['Hız', st.speed], ['Hasar', st.damage],
      ['Menzil', st.range], ['Doldurma', st.reload]
    ];
    var box = $('detail-stats');
    box.innerHTML = '';
    rows.forEach(function (r) {
      var val = Math.max(0, Math.min(5, Math.round(num(r[1], 0))));
      var row = document.createElement('div');
      row.className = 'stat-row';
      var label = document.createElement('span');
      label.textContent = r[0];
      var pips = document.createElement('div');
      pips.className = 'stat-pips';
      for (var k = 0; k < 5; k++) {
        var p = document.createElement('i');
        p.className = 'stat-pip' + (k < val ? ' on' : '');
        pips.appendChild(p);
      }
      row.appendChild(label);
      row.appendChild(pips);
      box.appendChild(row);
    });
  }

  // Seçim ekranı açıkken portreleri canlandır (~30 fps); başka ekranda durur.
  var portraitRaf = 0, portraitLast = 0;
  function portraitLoop(now) {
    portraitRaf = 0;
    if (currentScreen !== 'select') return;
    portraitRaf = requestAnimationFrame(portraitLoop);
    if (now - portraitLast < 33) return;
    portraitLast = now;
    var cards = els.grid.querySelectorAll('.char-card');
    for (var i = 0; i < cards.length; i++) {
      var ch = findChar(cards[i].getAttribute('data-id'));
      var cv = cards[i].querySelector('canvas');
      if (ch && cv) drawPortrait(cv, ch, 120);
    }
    var sel = selectedId && findChar(selectedId);
    if (sel) drawPortrait($('detail-portrait'), sel, 96);
  }
  function startPortraitAnim() {
    if (portraitRaf || !window.requestAnimationFrame) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    portraitRaf = requestAnimationFrame(portraitLoop);
  }

  function enterSelect() {
    if (!gridBuilt || els.grid.childNodes.length !== characters().length) buildGrid();
    var want = selectedId || storageGet();
    selectChar(want);
    var sel = els.grid.querySelector('.char-card.selected');
    if (sel && sel.scrollIntoView) { try { sel.scrollIntoView({ block: 'nearest' }); } catch (e) { /* eski tarayıcı */ } }
  }

  // ---------------- Ekranlar ----------------
  function showScreen(name) {
    if (!initialized) cacheEls();
    var prev = currentScreen;
    currentScreen = name;

    var visible = {
      menu: name === 'menu',
      select: name === 'select',
      online: name === 'online',
      lobby: name === 'lobby',
      game: name === 'game' || name === 'pause',
      pause: name === 'pause',
      gameover: name === 'gameover'
    };
    els.screens.menu.classList.toggle('active', visible.menu);
    els.screens.select.classList.toggle('active', visible.select);
    if (els.screens.online) els.screens.online.classList.toggle('active', visible.online);
    if (els.screens.lobby) els.screens.lobby.classList.toggle('active', visible.lobby);
    els.screens.game.classList.toggle('active', visible.game);
    els.screens.pause.classList.toggle('active', visible.pause);
    els.screens.gameover.classList.toggle('active', visible.gameover);

    document.body.classList.toggle('bg-on', name === 'menu' || name === 'select' || name === 'online' || name === 'lobby');
    document.body.setAttribute('data-screen', name);

    if (name === 'select') { enterSelect(); startPortraitAnim(); }
    if (name === 'online') enterOnline();
    if (name !== 'online' && document.activeElement && document.activeElement.tagName === 'INPUT') {
      try { document.activeElement.blur(); } catch (e) { /* yoksay */ }
    }

    // Yeni maç: pause dışındaki bir ekrandan oyuna geçiliyorsa HUD'u sıfırla
    if (name === 'game' && prev !== 'pause' && prev !== 'game') resetHud();

    if (name !== 'game') resetTouch(true);

  }

  function resetHud() {
    hudCache = {};
    superWasReady = false;
    els.killfeed.innerHTML = '';
    els.countdown.classList.add('hidden');
    els.respawn.classList.add('hidden');
    els.toast.classList.add('hidden');
    els.superMeter.classList.remove('ready');
    els.superTouch.classList.remove('ready');
    els.superTouch.style.setProperty('--charge', '0');
    els.ringFg.style.strokeDashoffset = RING_LEN;
  }

  // ---------------- HUD ----------------
  function updateHud(d) {
    if (!d || !initialized) return;

    // Skor
    var blue = Math.floor(num(d.blueScore, 0));
    var red = Math.floor(num(d.redScore, 0));
    if (hudCache.blueN !== undefined && blue !== hudCache.blueN) bump(els.scoreBlue.parentNode);
    if (hudCache.redN !== undefined && red !== hudCache.redN) bump(els.scoreRed.parentNode);
    hudCache.blueN = blue; hudCache.redN = red;
    setText('blue', els.scoreBlue, blue);
    setText('red', els.scoreRed, red);

    // Süre
    var tl = num(d.timeLeft, 0);
    setText('timer', els.timer, fmtTime(tl));
    toggleClass('timerLow', els.timer, 'low', tl <= 10 && tl > 0);

    // Geri sayım banner'ı
    var cd = d.countdown;
    if (cd === null || cd === undefined || !d.countdownTeam) {
      toggleClass('cdHidden', els.countdown, 'hidden', true);
    } else {
      toggleClass('cdHidden', els.countdown, 'hidden', false);
      var team = d.countdownTeam === 'red' ? 'red' : 'blue';
      toggleClass('cdBlue', els.countdown, 'blue', team === 'blue');
      toggleClass('cdRed', els.countdown, 'red', team === 'red');
      var cdKey = team + ':' + Math.max(0, Math.ceil(num(cd, 0)));
      if (hudCache.cdText !== cdKey) {
        hudCache.cdText = cdKey;
        els.countdown.innerHTML = '';
        els.countdown.appendChild(document.createTextNode(
          (team === 'blue' ? 'Mavi' : 'Kırmızı') + ' takım kazanıyor!'));
        var b = document.createElement('b');
        b.textContent = String(Math.max(0, Math.ceil(num(cd, 0))));
        els.countdown.appendChild(b);
      }
    }

    // Can
    var maxHp = Math.max(1, num(d.maxHp, 1));
    var hp = Math.max(0, Math.min(maxHp, num(d.hp, 0)));
    var ratio = hp / maxHp;
    setText('hp', els.hpText, Math.ceil(hp));
    setStyle('hpW', els.hpFill, 'width', (Math.round(ratio * 1000) / 10) + '%');
    toggleClass('hpLow', els.hpFill, 'low', ratio <= 0.3);
    toggleClass('hpMid', els.hpFill, 'mid', ratio > 0.3 && ratio <= 0.6);

    // Cephane (3 segment; maxAmmo farklıysa orantılanır)
    var maxAmmo = Math.max(1, num(d.maxAmmo, 3));
    var ammo = Math.max(0, Math.min(maxAmmo, num(d.ammo, 0)));
    var per = maxAmmo / 3;
    for (var i = 0; i < 3; i++) {
      var f = Math.max(0, Math.min(1, (ammo - i * per) / per));
      setStyle('ammoW' + i, els.ammoFill[i], 'width', Math.round(f * 100) + '%');
      toggleClass('ammoF' + i, els.ammoSeg[i], 'full', f >= 0.999);
    }

    // Süper
    var sc = Math.max(0, Math.min(1, num(d.superCharge, 0)));
    setStyle('ring', els.ringFg, 'strokeDashoffset', String(Math.round(RING_LEN * (1 - sc) * 10) / 10));
    var ready = sc >= 0.999;
    toggleClass('supReady', els.superMeter, 'ready', ready);
    toggleClass('supTReady', els.superTouch, 'ready', ready);
    if (isTouch) {
      var chg = String(Math.round(sc * 50) / 50);
      if (hudCache.charge !== chg) { hudCache.charge = chg; els.superTouch.style.setProperty('--charge', chg); }
    }
    superWasReady = ready;

    // Benim incilerim
    var mp = Math.floor(num(d.myPearls, 0));
    if (hudCache.mpN !== undefined && mp > hudCache.mpN) bump(els.myPearls.parentNode);
    hudCache.mpN = mp;
    setText('myPearls', els.myPearls, mp);

    // Yeniden doğma
    var rs = d.respawnIn;
    if (rs === null || rs === undefined) {
      toggleClass('rsHidden', els.respawn, 'hidden', true);
    } else {
      toggleClass('rsHidden', els.respawn, 'hidden', false);
      setText('rs', els.respawnNum, Math.max(0, Math.ceil(num(rs, 0))));
    }
  }

  function addKillFeed(d) {
    if (!d || !initialized) return;
    var entry = document.createElement('div');
    entry.className = 'kf-entry';

    var k = document.createElement('span');
    k.className = d.killerTeam === 'red' ? 'red' : 'blue';
    k.textContent = d.killerName || '?';

    var icon = document.createElement('span');
    icon.className = 'kf-icon';
    icon.textContent = '\u2620'; // ☠

    var v = document.createElement('span');
    v.className = d.victimTeam === 'red' ? 'red' : 'blue';
    v.textContent = d.victimName || '?';

    entry.appendChild(k);
    entry.appendChild(icon);
    entry.appendChild(v);
    els.killfeed.appendChild(entry);

    while (els.killfeed.childNodes.length > KILLFEED_MAX) {
      els.killfeed.removeChild(els.killfeed.firstChild);
    }

    setTimeout(function () {
      entry.classList.add('out');
      setTimeout(function () {
        if (entry.parentNode) entry.parentNode.removeChild(entry);
      }, 650);
    }, KILLFEED_LIFE);
  }

  function showSuperReady() {
    if (!initialized) return;
    var t = els.toast;
    t.classList.remove('hidden');
    t.style.animation = 'none';
    void t.offsetWidth;
    t.style.animation = '';
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.add('hidden'); toastTimer = null; }, 1650);
    els.superMeter.classList.add('ready');
    els.superTouch.classList.add('ready');
  }

  function showGameOver(d) {
    if (!initialized) cacheEls();
    d = d || {};
    var titles = { win: 'ZAFER!', lose: 'YENİLGİ', draw: 'BERABERE' };
    var res = titles[d.result] ? d.result : 'draw';
    var title = $('go-title');
    title.textContent = titles[res];
    title.className = 'go-title ' + res;
    // başlık animasyonunu yeniden tetikle
    title.style.animation = 'none';
    void title.offsetWidth;
    title.style.animation = '';

    $('go-blue').textContent = Math.floor(num(d.blueScore, 0));
    $('go-red').textContent = Math.floor(num(d.redScore, 0));
    var s = d.stats || {};
    $('go-kills').textContent = Math.floor(num(s.kills, 0));
    $('go-deaths').textContent = Math.floor(num(s.deaths, 0));
    $('go-pearls').textContent = Math.floor(num(s.pearlsCollected, 0));
    $('go-damage').textContent = Math.round(num(s.damageDealt, 0));
    showScreen('gameover');
  }

  // ---------------- Dokunmatik kontroller ----------------
  var input = { moveX: 0, moveY: 0, aimX: 0, aimY: 0, attack: false, super: false };
  var lastSent = '';
  var moveTouch = null; // { id }
  var aimTouch = null;  // { id, dragged }
  var superTouchId = null;
  var attackTimer = null;
  var superTimer = null;
  var superDownAt = 0;
  var PULSE_MS = 110;
  var DEADZONE = 0.22;

  function emit(force) {
    var snap = {
      moveX: input.moveX, moveY: input.moveY,
      aimX: input.aimX, aimY: input.aimY,
      attack: input.attack, super: input.super
    };
    var key = snap.moveX.toFixed(3) + ',' + snap.moveY.toFixed(3) + ',' + snap.aimX.toFixed(3) + ',' +
      snap.aimY.toFixed(3) + ',' + snap.attack + ',' + snap.super;
    if (!force && key === lastSent) return;
    lastSent = key;
    call('onVirtualInput', snap);
  }

  function findTouch(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i];
    return null;
  }

  function clampN(v, a, b) { return v < a ? a : (v > b ? b : v); }

  // Yüzen joystick: halkayı başparmağın değdiği noktaya taşır (ekran dışına taşmadan).
  function floatStick(el, touch) {
    var size = el.offsetWidth || 120;
    var rad = size / 2;
    var W = window.innerWidth || document.documentElement.clientWidth;
    var H = window.innerHeight || document.documentElement.clientHeight;
    var cx = clampN(touch.clientX, rad + 4, Math.max(rad + 4, W - rad - 4));
    var cy = clampN(touch.clientY, rad + 4, Math.max(rad + 4, H - rad - 4));
    el.style.left = (cx - rad) + 'px';
    el.style.top = (cy - rad) + 'px';
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    el.classList.add('floating', 'active');
    return { cx: cx, cy: cy, rad: rad };
  }

  function unfloatStick(el) {
    el.style.left = el.style.top = el.style.right = el.style.bottom = '';
    el.classList.remove('floating', 'active');
    placeKnob(el, null);
  }

  function stickVector(st, touch) {
    var dx = (touch.clientX - st.cx) / st.rad, dy = (touch.clientY - st.cy) / st.rad;
    var m = Math.sqrt(dx * dx + dy * dy);
    if (m > 1) { dx /= m; dy /= m; m = 1; }
    return { x: dx, y: dy, m: m, rad: st.rad };
  }

  function placeKnob(el, v) {
    var knob = el.firstElementChild;
    if (!knob) return;
    var maxOff = v ? v.rad * 0.62 : 0;
    knob.style.transform = v ? 'translate(' + (v.x * maxOff).toFixed(1) + 'px,' + (v.y * maxOff).toFixed(1) + 'px)' : '';
  }

  // Joystick başlatmaması gereken öğeler (duraklat/ses butonları, yan çevir uyarısı vb.)
  function isUiTarget(target) {
    if (!target || target.nodeType !== 1) return false;
    if (target.closest) return !!target.closest('button, a, input, .rotate-overlay');
    return target.tagName === 'BUTTON';
  }

  function onTouchStart(ev) {
    if (currentScreen !== 'game' || document.body.classList.contains('rotate-on')) return;
    var t = ev.changedTouches;
    var handled = false, blockDefault = false;
    var half = (window.innerWidth || 800) / 2;
    for (var i = 0; i < t.length; i++) {
      var touch = t[i];
      var target = touch.target;
      if (superTouchId === null && els.superTouch.contains(target)) {
        superTouchId = touch.identifier;
        els.superTouch.classList.add('pressed');
        if (superTimer) { clearTimeout(superTimer); superTimer = null; }
        superDownAt = Date.now();
        input.super = true;
        handled = true;
        continue;
      }
      if (isUiTarget(target)) continue; // butonlar kendi click olaylarını alır
      blockDefault = true; // oyun alanına dokunuş: sahte fare olaylarını / kaydırmayı engelle
      var leftSide = els.joyMove.contains(target) || (!els.joyAim.contains(target) && touch.clientX < half);
      if (leftSide && !moveTouch) {
        moveTouch = floatStick(els.joyMove, touch);
        moveTouch.id = touch.identifier;
        updateMove(touch);
        handled = true;
      } else if (!leftSide && !aimTouch) {
        aimTouch = floatStick(els.joyAim, touch);
        aimTouch.id = touch.identifier;
        aimTouch.dragged = false;
        updateAim(touch);
        handled = true;
      }
    }
    if ((handled || blockDefault) && ev.cancelable) ev.preventDefault();
    if (handled) emit();
  }

  function updateMove(touch) {
    var v = stickVector(moveTouch, touch);
    if (v.m < 0.12) { input.moveX = 0; input.moveY = 0; }
    else { input.moveX = v.x; input.moveY = v.y; }
    placeKnob(els.joyMove, v);
  }

  function updateAim(touch) {
    var v = stickVector(aimTouch, touch);
    if (v.m >= DEADZONE) {
      aimTouch.dragged = true;
      var m = Math.sqrt(v.x * v.x + v.y * v.y) || 1;
      input.aimX = v.x / m; input.aimY = v.y / m; // yön: birim vektör
    } else if (!aimTouch.dragged) {
      input.aimX = 0; input.aimY = 0;
    }
    placeKnob(els.joyAim, v);
  }

  function onTouchMove(ev) {
    if (currentScreen === 'game' && ev.cancelable) ev.preventDefault(); // oyunda sayfa asla kaymasın
    if (!moveTouch && !aimTouch) return;
    var t = ev.changedTouches;
    var handled = false;
    var tm = moveTouch && findTouch(t, moveTouch.id);
    if (tm) { updateMove(tm); handled = true; }
    var ta = aimTouch && findTouch(t, aimTouch.id);
    if (ta) { updateAim(ta); handled = true; }
    if (handled) emit();
  }

  function onTouchEnd(ev) {
    var t = ev.changedTouches;
    var handled = false;
    if (moveTouch && findTouch(t, moveTouch.id)) {
      moveTouch = null;
      input.moveX = 0; input.moveY = 0;
      unfloatStick(els.joyMove);
      handled = true;
    }
    if (aimTouch && findTouch(t, aimTouch.id)) {
      aimTouch = null;
      unfloatStick(els.joyAim);
      // Bırakınca tek atış: sürüklendiyse son yöne, kısa dokunuşta aim (0,0) → motor karar verir
      if (ev.type !== 'touchcancel') {
        input.attack = true;
        if (attackTimer) clearTimeout(attackTimer);
        attackTimer = setTimeout(function () {
          attackTimer = null;
          input.attack = false;
          if (!aimTouch) { input.aimX = 0; input.aimY = 0; }
          emit();
        }, PULSE_MS);
      } else {
        input.aimX = 0; input.aimY = 0;
      }
      handled = true;
    }
    if (superTouchId !== null && findTouch(t, superTouchId)) {
      superTouchId = null;
      els.superTouch.classList.remove('pressed');
      var held = Date.now() - superDownAt;
      if (held >= PULSE_MS) input.super = false;
      else {
        // çok kısa dokunuşta motorun en az bir karede görmesini sağla
        superTimer = setTimeout(function () { superTimer = null; input.super = false; emit(); }, PULSE_MS - held);
      }
      handled = true;
    }
    if (handled) { if (ev.cancelable) ev.preventDefault(); emit(); }
  }

  function resetTouch(sendZero) {
    if (!initialized || !isTouch) return;
    moveTouch = null; aimTouch = null; superTouchId = null;
    if (attackTimer) { clearTimeout(attackTimer); attackTimer = null; }
    if (superTimer) { clearTimeout(superTimer); superTimer = null; }
    unfloatStick(els.joyMove);
    unfloatStick(els.joyAim);
    els.superTouch.classList.remove('pressed');
    var wasActive = input.moveX || input.moveY || input.aimX || input.aimY || input.attack || input.super;
    input.moveX = input.moveY = input.aimX = input.aimY = 0;
    input.attack = false; input.super = false;
    if (sendZero && wasActive) emit(true);
  }

  function setupTouch() {
    isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0 && window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    if (!isTouch) return;
    document.body.classList.add('touch');
    $('touch-controls').classList.remove('hidden');
    var opts = { passive: false };
    window.addEventListener('touchstart', onTouchStart, opts);
    window.addEventListener('touchmove', onTouchMove, opts);
    window.addEventListener('touchend', onTouchEnd, opts);
    window.addEventListener('touchcancel', onTouchEnd, opts);
    // iOS pinch-zoom engelle
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); }, opts);
    document.addEventListener('gesturechange', function (e) { e.preventDefault(); }, opts);
    window.addEventListener('blur', function () { resetTouch(true); });
    // Uzun basışta çıkan menü / büyüteç olmasın
    document.addEventListener('contextmenu', function (e) { if ((currentScreen === 'game' || isTouch) && !isTypingTarget(e.target)) e.preventDefault(); });
    // Ekran döndü / boyut değişti: aktif joystick merkezleri geçersiz kalır
    window.addEventListener('orientationchange', function () { resetTouch(true); });
  }

  // ---------------- Tam ekran ----------------
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }

  function fsSupported() {
    var d = document.documentElement;
    try {
      return !!((document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
        (d.requestFullscreen || d.webkitRequestFullscreen));
    } catch (e) { return false; }
  }

  function lockLandscape() {
    try {
      var o = window.screen && screen.orientation;
      if (o && typeof o.lock === 'function') {
        var p = o.lock('landscape');
        if (p && typeof p.catch === 'function') p.catch(function () { /* desteklenmiyor */ });
      }
    } catch (e) { /* yoksay */ }
  }

  // Yalnızca kullanıcı hareketi (tıklama/dokunma) içinden çağrılır; reddedilirse sessizce geçer.
  function requestFullscreen() {
    if (!fsSupported() || fsElement()) return;
    try {
      var d = document.documentElement;
      var p = d.requestFullscreen ? d.requestFullscreen({ navigationUI: 'hide' }) : d.webkitRequestFullscreen();
      if (p && typeof p.then === 'function') p.then(lockLandscape, function () { /* reddedildi */ });
      else lockLandscape();
    } catch (e) { /* yoksay */ }
  }

  function exitFullscreen() {
    try {
      var p = document.exitFullscreen ? document.exitFullscreen() :
        (document.webkitExitFullscreen ? document.webkitExitFullscreen() : null);
      if (p && typeof p.catch === 'function') p.catch(function () { /* yoksay */ });
    } catch (e) { /* yoksay */ }
  }

  function refreshFsButton() {
    var btn = $('btn-fullscreen');
    if (!btn) return;
    if (!fsSupported()) { btn.classList.add('hidden'); return; }
    btn.classList.remove('hidden');
    var on = !!fsElement();
    btn.classList.toggle('is-fs', on);
    var label = btn.querySelector('.fs-label');
    if (label) label.textContent = on ? 'Pencere' : 'Tam Ekran';
    btn.setAttribute('aria-label', on ? 'Tam ekrandan çık' : 'Tam ekran');
  }

  function setupFullscreen() {
    var btn = $('btn-fullscreen');
    if (btn) {
      btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        sfx('uiClick');
        if (fsElement()) exitFullscreen(); else requestFullscreen();
      });
    }
    document.addEventListener('fullscreenchange', refreshFsButton);
    document.addEventListener('webkitfullscreenchange', refreshFsButton);
    refreshFsButton();
  }

  // ---------------- Genel bildirim (toast) ----------------
  var genToastTimer = null;
  function showToast(text) {
    var t = $('toast');
    if (!t) return;
    t.textContent = String(text == null ? '' : text);
    t.classList.remove('hidden', 'out');
    t.style.animation = 'none';
    void t.offsetWidth;
    t.style.animation = '';
    if (genToastTimer) clearTimeout(genToastTimer);
    genToastTimer = setTimeout(function () {
      t.classList.add('out');
      genToastTimer = setTimeout(function () { t.classList.add('hidden'); genToastTimer = null; }, 300);
    }, 1900);
  }

  // ---------------- Çok oyunculu: oda kur / katıl ----------------
  var NAME_KEY = 'derinArena.name';
  var CODE_ALPHABET = '0123456789'; // oda kodu sadece rakamlardan oluşur
  var CODE_LEN = 6;
  var onlineBusy = false;

  function net() { return window.SeaNet || null; }

  function netAvailable() {
    var N = net();
    if (!N || typeof N.isAvailable !== 'function') return false;
    try { return !!N.isAvailable(); } catch (e) { return false; }
  }

  function lsGet(key) {
    try { return window.localStorage ? localStorage.getItem(key) : null; } catch (e) { return null; }
  }
  function lsSet(key, v) {
    try { if (window.localStorage) localStorage.setItem(key, v); } catch (e) { /* yoksay */ }
  }

  function cleanName(v) {
    // kontrol karakterlerini at, boşlukları sadeleştir, 12 karakter
    v = String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
    return v.slice(0, 12);
  }

  function defaultName() {
    return 'Balıkçı' + (100 + Math.floor(Math.random() * 900));
  }

  function currentName() {
    var inp = $('online-name');
    var n = cleanName(inp ? inp.value : '');
    if (!n) {
      n = cleanName(lsGet(NAME_KEY)) || defaultName();
      if (inp) inp.value = n;
    }
    lsSet(NAME_KEY, n);
    return n;
  }

  function cleanCode(v) {
    v = String(v == null ? '' : v).toUpperCase();
    var out = '';
    for (var i = 0; i < v.length && out.length < CODE_LEN; i++) {
      if (CODE_ALPHABET.indexOf(v[i]) !== -1) out += v[i];
    }
    return out;
  }

  function setOnlineButtons() {
    var avail = netAvailable();
    var info = $('online-unavailable');
    if (info) info.classList.toggle('hidden', avail);
    var dis = !avail || onlineBusy;
    ['btn-create-room', 'btn-join-room'].forEach(function (id) { var b = $(id); if (b) b.disabled = dis; });
    var code = $('online-code');
    if (code) code.disabled = !avail;
  }

  function showOnlineStatus(text, isError) {
    var box = $('online-status');
    var tx = $('online-status-text');
    if (!box || !tx) return;
    text = text == null ? '' : String(text);
    var busy = !isError && /…|\.\.\.$/.test(text);
    tx.textContent = text;
    box.classList.toggle('show', !!text);
    box.classList.toggle('error', !!isError && !!text);
    box.classList.toggle('busy', busy);
    onlineBusy = busy;
    setOnlineButtons();
  }

  function enterOnline() {
    var inp = $('online-name');
    if (inp && !inp.value) inp.value = cleanName(lsGet(NAME_KEY)) || defaultName();
    // Önceki "bağlanıyor" durumu kaldıysa temizle (hata mesajları kalır)
    if (onlineBusy) showOnlineStatus('', false);
    setOnlineButtons();
  }

  function doCreateRoom() {
    if (!netAvailable()) { setOnlineButtons(); return; }
    if (onlineBusy) return;
    var name = currentName();
    if (typeof cb.onCreateRoom === 'function') showOnlineStatus('Bağlanıyor…', false);
    call('onCreateRoom', name);
  }

  function doJoinRoom() {
    if (!netAvailable()) { setOnlineButtons(); return; }
    if (onlineBusy) return;
    var ci = $('online-code');
    var code = cleanCode(ci ? ci.value : '');
    if (ci) ci.value = code;
    if (code.length !== CODE_LEN) {
      showOnlineStatus('Oda kodu 6 haneli bir sayı olmalı', true);
      if (ci) { try { ci.focus(); } catch (e) { /* yoksay */ } }
      return;
    }
    var name = currentName();
    if (ci) { try { ci.blur(); } catch (e) { /* yoksay */ } }
    if (typeof cb.onJoinRoom === 'function') showOnlineStatus('Bağlanıyor…', false);
    call('onJoinRoom', code, name);
  }

  function setupOnline() {
    var ni = $('online-name');
    if (ni) {
      ni.addEventListener('change', function () {
        var n = cleanName(ni.value);
        if (n) { ni.value = n; lsSet(NAME_KEY, n); }
      });
      ni.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); try { ni.blur(); } catch (e) { /* yoksay */ } }
      });
    }
    var ci = $('online-code');
    if (ci) {
      ci.addEventListener('input', function () {
        var c = cleanCode(ci.value);
        if (c !== ci.value) ci.value = c;
        if ($('online-status').classList.contains('error')) showOnlineStatus('', false);
      });
      ci.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); sfx('uiClick'); doJoinRoom(); }
      });
    }
    bindClick('btn-online', function () {
      showOnlineStatus('', false);
      call('onOnlineMenu');
    });
    bindClick('btn-online-back', function () { showScreen('menu'); }, 'uiBack');
    bindClick('btn-create-room', doCreateRoom);
    bindClick('btn-join-room', doJoinRoom);
  }

  // ---------------- Çok oyunculu: lobi ----------------
  var lobby = { state: null, myId: null, me: null, stripBuilt: false, pendingChar: null };

  function buildCharStrip() {
    var strip = $('lobby-char-strip');
    var list = characters();
    if (!strip) return;
    strip.innerHTML = '';
    if (!list.length) { lobby.stripBuilt = false; return; }
    list.forEach(function (ch) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'strip-card';
      b.setAttribute('data-id', ch.id);
      b.setAttribute('role', 'option');
      b.style.setProperty('--c', ch.color || '#2f8cff');
      var cv = document.createElement('canvas');
      b.appendChild(cv);
      var nm = document.createElement('span');
      nm.className = 'strip-name';
      nm.textContent = ch.name || ch.id;
      b.appendChild(nm);
      b.addEventListener('click', function (ev) {
        ev.preventDefault();
        if (b.disabled) return;
        sfx('uiSelect');
        lobby.pendingChar = ch.id;
        storageSet(ch.id);
        markStrip(ch.id);
        call('onLobbyChange', { charId: ch.id });
      });
      strip.appendChild(b);
      drawPortrait(cv, ch, 52);
    });
    lobby.stripBuilt = true;
  }

  function markStrip(charId) {
    var strip = $('lobby-char-strip');
    if (!strip) return;
    var cards = strip.querySelectorAll('.strip-card');
    var selEl = null;
    for (var i = 0; i < cards.length; i++) {
      var on = cards[i].getAttribute('data-id') === charId;
      cards[i].classList.toggle('selected', on);
      cards[i].setAttribute('aria-selected', on ? 'true' : 'false');
      if (on) selEl = cards[i];
    }
    var ch = findChar(charId);
    $('lobby-char-name').textContent = ch ? (ch.name || ch.id) : '—';
    var role = $('lobby-char-role');
    role.textContent = ch ? (ch.species ? ch.species + ' · ' : '') + (ch.role || '') : '';
    role.classList.toggle('hidden', !ch);
    if (selEl && lobby.lastScrolled !== charId) {
      lobby.lastScrolled = charId;
      // yalnızca yatay şeridi kaydır (sayfayı değil)
      var sl = selEl.offsetLeft - (strip.clientWidth - selEl.offsetWidth) / 2;
      try { strip.scrollTo({ left: Math.max(0, sl), behavior: 'smooth' }); } catch (e) { strip.scrollLeft = Math.max(0, sl); }
    }
  }

  function pingClass(p) { return p < 90 ? 'good' : (p < 200 ? 'mid' : 'bad'); }

  function buildSlot(p, myId) {
    var li = document.createElement('li');
    li.className = 'slot';
    if (!p) {
      li.classList.add('empty');
      var ph = document.createElement('span');
      ph.className = 'slot-portrait slot-bot';
      ph.textContent = '\u2699'; // ⚙
      var bn = document.createElement('span');
      bn.className = 'slot-name';
      bn.textContent = 'Bot';
      li.appendChild(ph);
      li.appendChild(bn);
      return li;
    }
    if (p.id === myId) li.classList.add('me');
    if (p.ready) li.classList.add('ready');

    var cv = document.createElement('canvas');
    cv.className = 'slot-portrait';
    li.appendChild(cv);
    var ch = findChar(p.charId) || { id: p.charId || '?', name: '?', color: '#2f8cff' };
    drawPortrait(cv, ch, 40);

    var info = document.createElement('div');
    info.className = 'slot-info';
    var nameRow = document.createElement('div');
    nameRow.className = 'slot-name-row';
    if (p.isHost) {
      var host = document.createElement('span');
      host.className = 'slot-host';
      host.title = 'Oda kurucusu';
      host.textContent = '\u2605'; // ★
      nameRow.appendChild(host);
    }
    var nm = document.createElement('span');
    nm.className = 'slot-name';
    nm.textContent = String(p.name == null ? '?' : p.name);
    nameRow.appendChild(nm);
    info.appendChild(nameRow);

    var meta = document.createElement('div');
    meta.className = 'slot-meta';
    if (p.id === myId) {
      var you = document.createElement('span');
      you.className = 'slot-you';
      you.textContent = 'Sen';
      meta.appendChild(you);
    }
    var chName = document.createElement('span');
    chName.className = 'slot-char';
    chName.textContent = findChar(p.charId) ? ch.name : '';
    meta.appendChild(chName);
    if (typeof p.ping === 'number' && isFinite(p.ping) && !p.isHost && p.id !== myId) {
      var pg = document.createElement('span');
      pg.className = 'slot-ping ' + pingClass(p.ping);
      pg.textContent = Math.round(p.ping) + ' ms';
      meta.appendChild(pg);
    }
    info.appendChild(meta);
    li.appendChild(info);

    var rd = document.createElement('span');
    rd.className = 'slot-ready';
    rd.setAttribute('aria-label', p.ready ? 'Hazır' : 'Hazır değil');
    rd.textContent = p.ready ? '\u2713' : '';
    li.appendChild(rd);
    return li;
  }

  function fillTeam(ul, players, myId) {
    if (!ul) return;
    var frag = document.createDocumentFragment();
    for (var i = 0; i < 3; i++) frag.appendChild(buildSlot(players[i] || null, myId));
    // 3'ten fazlası gelirse (olmamalı) yine de göster
    for (var k = 3; k < players.length; k++) frag.appendChild(buildSlot(players[k], myId));
    ul.innerHTML = '';
    ul.appendChild(frag);
  }

  function showLobby(st, myId) {
    if (!initialized) cacheEls();
    st = st || {};
    var players = Array.isArray(st.players) ? st.players : [];
    lobby.state = st;
    lobby.myId = myId;
    if (!lobby.stripBuilt || $('lobby-char-strip').childNodes.length !== characters().length) buildCharStrip();

    var codeEl = $('lobby-code');
    var code = String(st.code || '------');
    if (codeEl.textContent !== code) codeEl.textContent = code;

    var blue = [], red = [], me = null;
    players.forEach(function (p) {
      if (!p) return;
      if (p.id === myId) me = p;
      (p.team === 'red' ? red : blue).push(p);
    });
    lobby.me = me;
    fillTeam($('lobby-team-blue'), blue, myId);
    fillTeam($('lobby-team-red'), red, myId);

    var state = st.state || 'lobby';
    var ready = !!(me && me.ready);
    var locked = ready || state === 'playing';

    // Karakter şeridi
    if (me && me.charId && lobby.pendingChar === me.charId) lobby.pendingChar = null;
    var charId = lobby.pendingChar || (me && me.charId) || storageGet();
    if (!findChar(charId) && characters().length) charId = characters()[0].id;
    markStrip(charId);
    var strip = $('lobby-char-strip');
    strip.classList.toggle('locked', locked);
    var cards = strip.querySelectorAll('.strip-card');
    for (var i = 0; i < cards.length; i++) cards[i].disabled = locked;

    // Takım değiştir
    var teamBtn = $('btn-switch-team');
    var myTeam = me && me.team === 'red' ? 'red' : 'blue';
    var otherCount = myTeam === 'blue' ? red.length : blue.length;
    teamBtn.disabled = !me || locked || otherCount >= 3;
    teamBtn.textContent = otherCount >= 3 ? 'Diğer Takım Dolu' : (myTeam === 'blue' ? 'Kırmızıya Geç' : 'Maviye Geç');
    teamBtn.classList.toggle('to-red', myTeam === 'blue');

    // Hazır
    var rb = $('btn-ready');
    rb.disabled = !me || state === 'playing';
    rb.textContent = ready ? 'Hazır Değil' : 'Hazır';
    rb.classList.toggle('is-ready', ready);
    rb.setAttribute('aria-pressed', ready ? 'true' : 'false');

    // Geri sayım / durum
    var cdEl = $('lobby-countdown');
    var status = $('lobby-status');
    if (state === 'countdown') {
      var n = Math.max(0, Math.ceil(num(st.countdown, 3)));
      cdEl.textContent = 'Maç ' + n + ' sn içinde başlıyor!';
      cdEl.classList.remove('hidden');
      status.textContent = ready ? 'Vazgeçmek için "Hazır Değil"e bas' : 'Maç başlıyor…';
    } else {
      cdEl.classList.add('hidden');
      var readyN = players.filter(function (p) { return p && p.ready; }).length;
      if (state === 'playing') status.textContent = 'Maç sürüyor…';
      else if (players.length < 2) status.textContent = 'Oyuncular bekleniyor… (en az 2 oyuncu)';
      else status.textContent = 'Herkes hazır olunca maç başlar (en az 2 oyuncu) · ' + readyN + '/' + players.length + ' hazır';
    }
    document.body.classList.toggle('lobby-countdown-on', state === 'countdown');
  }

  function copyCode() {
    var codeEl = $('lobby-code');
    var code = (lobby.state && lobby.state.code) || (codeEl ? codeEl.textContent : '');
    if (!code || code === '------') return;
    function fallback() {
      var ok = false;
      try {
        var ta = document.createElement('textarea');
        ta.value = code;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, code.length);
        ok = document.execCommand && document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (e) { ok = false; }
      if (ok) { showToast('Kod kopyalandı'); return; }
      // son çare: kodu seçili göster
      try {
        var r = document.createRange();
        r.selectNodeContents(codeEl);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
      } catch (e2) { /* yoksay */ }
      showToast('Kodu seçip kopyala: ' + code);
    }
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(code).then(function () { showToast('Kod kopyalandı'); }, fallback);
        return;
      }
    } catch (e) { /* yoksay */ }
    fallback();
  }

  function setupLobby() {
    bindClick('btn-leave-room', function () { call('onLeaveRoom'); }, 'uiBack');
    bindClick('btn-copy-code', copyCode);
    bindClick('btn-switch-team', function () {
      var me = lobby.me;
      if (!me) return;
      call('onLobbyChange', { team: me.team === 'red' ? 'blue' : 'red' });
    });
    var rb = $('btn-ready');
    if (rb) rb.addEventListener('click', function (ev) {
      ev.preventDefault();
      var cur = !!(lobby.me && lobby.me.ready);
      sfx(cur ? 'uiBack' : 'uiSelect');
      call('onLobbyChange', { ready: !cur });
    });
  }

  // ---------------- Çok oyunculu maç modu ----------------
  var multiplayer = false;
  function setMultiplayer(on) {
    multiplayer = !!on;
    document.body.classList.toggle('mp', multiplayer);
    var pm = $('btn-pause-menu');
    if (pm) pm.textContent = multiplayer ? 'Odadan Ayrıl' : 'Ana Menü';
    var ps = $('pause-sub');
    if (ps) ps.classList.toggle('hidden', !multiplayer);
    var gm = $('btn-go-menu');
    if (gm) gm.textContent = multiplayer ? 'Odadan Ayrıl' : 'Ana Menü';
    var gl = $('btn-go-lobby');
    if (gl) gl.classList.toggle('hidden', !multiplayer);
    var rs = $('btn-restart');
    if (rs) rs.classList.toggle('hidden', multiplayer);
    var note = $('go-mp-note');
    if (note) note.classList.toggle('hidden', !multiplayer);
  }

  // ---------------- Başlatma ----------------
  function cacheEls() {
    els.screens = {
      menu: $('screen-menu'),
      select: $('screen-select'),
      online: $('screen-online'),
      lobby: $('screen-lobby'),
      game: $('screen-hud'),
      pause: $('screen-pause'),
      gameover: $('screen-gameover')
    };
    els.playBtn = $('btn-play');
    els.grid = $('char-grid');
    els.detail = $('char-detail');
    els.startBtn = $('btn-start');
    els.scoreBlue = $('score-blue');
    els.scoreRed = $('score-red');
    els.timer = $('timer');
    els.countdown = $('countdown-banner');
    els.killfeed = $('killfeed');
    els.respawn = $('respawn-overlay');
    els.respawnNum = $('respawn-num');
    els.toast = $('super-toast');
    els.myPearls = $('my-pearls');
    els.hpFill = $('hp-fill');
    els.hpText = $('hp-text');
    els.ammoSeg = Array.prototype.slice.call(document.querySelectorAll('#ammo-bar .ammo-seg'));
    els.ammoFill = els.ammoSeg.map(function (s) { return s.firstElementChild; });
    els.superMeter = $('super-meter');
    els.ringFg = $('super-ring-fg');
    els.joyMove = $('joy-move');
    els.joyAim = $('joy-aim');
    els.superTouch = $('btn-super-touch');
    els.ringFg.style.strokeDasharray = RING_LEN;
    els.ringFg.style.strokeDashoffset = RING_LEN;
    initialized = true;
  }

  function bindClick(id, fn, sound) {
    var el = $(id);
    if (el) el.addEventListener('click', function (ev) { ev.preventDefault(); sfx(sound || 'uiClick'); fn(); });
  }

  function init(callbacks) {
    cb = callbacks || {};
    if (!initialized) cacheEls();
    if (init._done) return; // olay dinleyicilerini iki kez bağlama
    init._done = true;

    buildLogo();
    buildBubbles();
    setupTouch();

    bindClick('btn-play', function () { showScreen('select'); });
    bindClick('btn-back', function () { showScreen('menu'); }, 'uiBack');
    bindClick('btn-start', function () {
      if (!selectedId) return;
      storageSet(selectedId);
      // Telefonda maça girerken tam ekran + yatay kilit dene (izin yoksa sessizce geçer)
      if (isTouch) requestFullscreen();
      call('onPlay', selectedId);
    });
    bindClick('btn-pause', function () { call('onPauseToggle'); });
    bindClick('btn-resume', function () { call('onPauseToggle'); });
    bindClick('btn-pause-menu', function () { call(multiplayer ? 'onLeaveRoom' : 'onMenu'); }, 'uiBack');
    bindClick('btn-restart', function () { call('onRestart'); });
    bindClick('btn-go-menu', function () { call(multiplayer ? 'onLeaveRoom' : 'onMenu'); }, 'uiBack');
    bindClick('btn-go-lobby', function () { call('onBackToLobby'); });
    setupOnline();
    setupLobby();
    setupMute();
    setupFullscreen();

    // Menü/seçim için klavye kısayolları (ESC main.js'e aittir)
    window.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' || ev.repeat) return;
      var tag = ev.target && ev.target.tagName;
      if (tag === 'BUTTON' || isTypingTarget(ev.target) || (ev.target && ev.target.classList && ev.target.classList.contains('char-card'))) return;
      if (currentScreen === 'menu') { ev.preventDefault(); sfx('uiClick'); showScreen('select'); }
      else if (currentScreen === 'select' && selectedId) { ev.preventDefault(); sfx('uiClick'); call('onPlay', selectedId); }
    });

    // Çift dokunuşla yakınlaştırmayı engelle
    var lastTouchEnd = 0;
    document.addEventListener('touchend', function (e) {
      var now = Date.now();
      if (now - lastTouchEnd < 300 && e.cancelable && currentScreen === 'game') e.preventDefault();
      lastTouchEnd = now;
    }, { passive: false });

    if (!currentScreen) showScreen('menu');
  }

  window.SeaUI = {
    init: init,
    showScreen: showScreen,
    updateHud: updateHud,
    addKillFeed: addKillFeed,
    showSuperReady: showSuperReady,
    showGameOver: showGameOver,
    resetTouch: function () { resetTouch(true); },
    // Çok oyunculu (Sözleşme v2)
    showLobby: showLobby,
    showOnlineStatus: showOnlineStatus,
    showToast: showToast,
    setMultiplayer: setMultiplayer,
    isMultiplayer: function () { return multiplayer; }
  };
})();
