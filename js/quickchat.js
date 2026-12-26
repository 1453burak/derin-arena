/* ==========================================================
   Derin Arena — Hızlı mesajlar (window.SeaChat)
   Serbest metin YOK: yalnızca aşağıdaki tablodaki hazır mesajlar.
   Ağ ve motor yalnızca sayısal mesaj kimliğini (id) taşır; metin burada.
   - Oyun içi: HUD'da sohbet butonu + mesaj paneli (T tuşu aç/kapa, 1-8 doğrudan gönder),
     kısa süreli sohbet kaydı (sol tarafta, solarak kaybolur).
   - Lobi ve maç sonu: yalnızca "herkese" mesajları + son mesajların listesi.
   - Yerel hız sınırı: 1,5 sn'de en fazla 1, 10 sn'de en fazla 5 mesaj (host da aynısını uygular).
   ========================================================== */
(function () {
  'use strict';

  // ---------------- Mesaj tablosu (id = dizi sırası; DEĞİŞTİRME — ağ protokolü bu sırayı kullanır) ----------------
  // team: true → yalnızca gönderenin takımı görür (taktik). emoji: balonda büyük çizilir.
  var MESSAGES = [
    { text: 'Bana gel!', team: true },     // 0  (1 tuşu)
    { text: 'Saldır!', team: true },       // 1  (2)
    { text: 'Geri çekil!', team: true },   // 2  (3)
    { text: 'İnci bende!', team: true },   // 3  (4)
    { text: 'Yardım et!', team: true },    // 4  (5)
    { text: 'Savun!', team: true },        // 5  (6)
    { text: 'Teşekkürler!' },              // 6  (7)
    { text: 'İyi oyun!' },                 // 7  (8)
    { text: 'Merhaba!' },                  // 8
    { text: 'Bravo!' },                    // 9
    { text: '\uD83D\uDC4D', emoji: true }, // 10 👍
    { text: '\uD83D\uDE02', emoji: true }, // 11 😂
    { text: '\uD83D\uDE2E', emoji: true }, // 12 😮
    { text: '\uD83D\uDE21', emoji: true }, // 13 😡
    { text: '\uD83D\uDC2C', emoji: true }, // 14 🐬
    { text: '\uD83C\uDF89', emoji: true }  // 15 🎉
  ];
  MESSAGES.forEach(function (m, i) { m.id = i; m.team = !!m.team; m.emoji = !!m.emoji; });
  var ID = { COME: 0, ATTACK: 1, RETREAT: 2, PEARL: 3, HELP: 4, DEFEND: 5, THANKS: 6, GG: 7, HELLO: 8, BRAVO: 9,
    THUMBS: 10, LOL: 11, WOW: 12, ANGRY: 13, DOLPHIN: 14, PARTY: 15 };

  var MIN_GAP_MS = 1500, WINDOW_MS = 10000, WINDOW_MAX = 5;
  var HUD_LOG_MAX = 4, HUD_LOG_LIFE = 5000, HISTORY_MAX = 30, BOX_LINES = 4;

  function isValid(id) { return typeof id === 'number' && isFinite(id) && Math.floor(id) === id && id >= 0 && id < MESSAGES.length; }
  function get(id) { return isValid(id) ? MESSAGES[id] : null; }
  function isTeamOnly(id) { return isValid(id) && MESSAGES[id].team; }

  // ---------------- Yerel hız sınırı ----------------
  var sentTimes = [];
  function nowMs() { return Date.now(); }
  function prune(t) { while (sentTimes.length && t - sentTimes[0] >= WINDOW_MS) sentTimes.shift(); }
  // Bir sonraki mesaja kadar kalan süre (ms); 0 = şimdi gönderilebilir
  function cooldownLeft() {
    var t = nowMs(); prune(t);
    var wait = 0;
    if (sentTimes.length) wait = Math.max(wait, MIN_GAP_MS - (t - sentTimes[sentTimes.length - 1]));
    if (sentTimes.length >= WINDOW_MAX) wait = Math.max(wait, WINDOW_MS - (t - sentTimes[0]));
    return Math.max(0, wait);
  }

  // ---------------- Durum ----------------
  var opts = { onSend: null, onOpen: null };
  var inited = false;
  var els = {};
  var history = [];          // [{name, team, msgId, mine}]
  var panelOpen = false;
  var coolTimer = null;
  var screenAt = 0;          // son ekran değişimi (ms)

  function screenName() { return document.body.getAttribute('data-screen') || ''; }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // Mesaj çipi (buton)
  function chip(m, keyHint) {
    var b = el('button', 'qc-chip' + (m.emoji ? ' qc-emoji' : '') + (m.team ? ' qc-team' : ''));
    b.type = 'button';
    b.setAttribute('data-qc', String(m.id));
    b.setAttribute('aria-label', m.emoji ? 'Tepki ' + m.text : m.text);
    var tx = el('span', 'qc-chip-text', m.text);
    b.appendChild(tx);
    if (keyHint) b.appendChild(el('span', 'qc-key', keyHint));
    return b;
  }
  function onChipClick(ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest('[data-qc]') : null;
    if (!b) return;
    ev.preventDefault();
    // Ekran (maç sonu / lobi) yeni açıldıysa kısa süre yoksay: oyunda hızlı dokunurken yanlışlıkla gönderilmesin
    if (!els.panel || !els.panel.contains(b)) { if (Date.now() - screenAt < 700) return; }
    var id = +b.getAttribute('data-qc');
    if (send(id)) closePanel();
    else shake(b);
  }
  function shake(b) {
    b.classList.remove('qc-shake'); void b.offsetWidth; b.classList.add('qc-shake');
  }
  // Dokunuş panelin/kutunun içindeyse oyunun joystick dinleyicisine (window) ulaşmasın
  function swallowTouch(node) {
    ['touchstart', 'touchmove', 'touchend'].forEach(function (n) {
      node.addEventListener(n, function (e) { e.stopPropagation(); }, { passive: true });
    });
  }

  // ---------------- DOM kurulumu ----------------
  function build() {
    var hud = document.getElementById('screen-hud');
    if (hud) {
      // sohbet butonu
      var btn = el('button', 'btn btn-icon btn-blue hud-btn qc-btn');
      btn.type = 'button';
      btn.id = 'btn-chat';
      btn.title = 'Hızlı mesaj (T)';
      btn.setAttribute('aria-label', 'Hızlı mesaj');
      btn.setAttribute('aria-expanded', 'false');
      btn.innerHTML = '<span class="qc-ico" aria-hidden="true"></span>';
      btn.addEventListener('click', function (e) { e.preventDefault(); togglePanel(); });
      hud.appendChild(btn);
      els.btn = btn;

      // panel
      var panel = el('div', 'qc-panel hidden');
      panel.id = 'qc-panel';
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-label', 'Hızlı mesajlar');
      var secT = el('div', 'qc-sec-label', 'Takıma');
      var gridT = el('div', 'qc-grid');
      var secA = el('div', 'qc-sec-label', 'Herkese');
      var gridA = el('div', 'qc-grid qc-grid-all');
      var gridE = el('div', 'qc-grid qc-grid-emoji');
      MESSAGES.forEach(function (m) {
        var hint = m.id < 8 ? String(m.id + 1) : null;
        if (m.emoji) gridE.appendChild(chip(m));
        else if (m.team) gridT.appendChild(chip(m, hint));
        else gridA.appendChild(chip(m, hint));
      });
      panel.appendChild(secT); panel.appendChild(gridT);
      panel.appendChild(secA); panel.appendChild(gridA); panel.appendChild(gridE);
      panel.addEventListener('click', onChipClick);
      swallowTouch(panel);
      hud.appendChild(panel);
      els.panel = panel;

      // kısa süreli sohbet kaydı
      var log = el('div', 'qc-log');
      log.setAttribute('aria-live', 'polite');
      hud.appendChild(log);
      els.log = log;
    }

    // Lobi: takım sütunlarının altında (iki sütunu kaplar)
    var teams = document.querySelector('#screen-lobby .lobby-teams');
    if (teams) { els.lobbyBox = makeBox('qc-box qc-box-lobby', function (m) { return !m.team; }); teams.appendChild(els.lobbyBox.root); }
    // Maç sonu: ana butonların hemen altında, kompakt (ana butonların yeri değişmesin)
    var goBtns = document.querySelector('#screen-gameover .go-buttons');
    if (goBtns && goBtns.parentNode) {
      els.overBox = makeBox('qc-box qc-box-over', function (m) { return !m.team && m.id !== ID.HELLO; });
      goBtns.parentNode.insertBefore(els.overBox.root, goBtns.nextSibling);
    }

    // Panel dışına dokununca/tıklayınca kapat
    document.addEventListener('pointerdown', function (e) {
      if (!panelOpen) return;
      var t = e.target;
      if (els.panel.contains(t) || els.btn.contains(t)) return;
      closePanel();
    }, true);

    window.addEventListener('keydown', onKey, true);

    // Ekran değişince paneli kapat
    if (window.MutationObserver) {
      new MutationObserver(function () { screenAt = Date.now(); if (screenName() !== 'game') closePanel(); })
        .observe(document.body, { attributes: true, attributeFilter: ['data-screen'] });
    }
  }

  function makeBox(cls, filter) {
    var root = el('div', cls);
    var lines = el('div', 'qc-box-lines');
    lines.setAttribute('aria-live', 'polite');
    var chips = el('div', 'qc-box-chips');
    chips.setAttribute('role', 'group');
    chips.setAttribute('aria-label', 'Hızlı mesajlar');
    MESSAGES.forEach(function (m) { if (filter(m)) chips.appendChild(chip(m)); });
    chips.addEventListener('click', onChipClick);
    root.appendChild(lines);
    root.appendChild(chips);
    swallowTouch(root);
    var empty = el('div', 'qc-box-empty', 'Hızlı mesajlarla selam ver!');
    lines.appendChild(empty);
    return { root: root, lines: lines, chips: chips };
  }

  // ---------------- Panel ----------------
  function openPanel() {
    if (!els.panel || panelOpen) return;
    if (screenName() !== 'game') return;
    panelOpen = true;
    els.panel.classList.remove('hidden');
    els.btn.classList.add('open');
    els.btn.setAttribute('aria-expanded', 'true');
    refreshCool();
    if (typeof opts.onOpen === 'function') { try { opts.onOpen(); } catch (e) { /* yoksay */ } }
  }
  function closePanel() {
    if (!els.panel || !panelOpen) return;
    panelOpen = false;
    els.panel.classList.add('hidden');
    els.btn.classList.remove('open');
    els.btn.setAttribute('aria-expanded', 'false');
  }
  function togglePanel() { if (panelOpen) closePanel(); else openPanel(); }

  function isTyping(t) {
    var tag = t && t.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!(t && t.isContentEditable);
  }
  function onKey(ev) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || isTyping(ev.target)) return;
    if (screenName() !== 'game') return;
    var code = ev.code || '';
    if (code === 'KeyT' || (!code && (ev.key === 't' || ev.key === 'T'))) {
      if (!ev.repeat) togglePanel();
      ev.preventDefault();
      return;
    }
    if ((ev.key === 'Escape' || ev.key === 'Esc') && panelOpen) {
      // Esc paneli kapatır; oyunu duraklatmaz
      closePanel();
      ev.preventDefault();
      ev.stopImmediatePropagation();
      return;
    }
    var m = /^(?:Digit|Numpad)([1-8])$/.exec(code);
    var n = m ? +m[1] : (!code && /^[1-8]$/.test(ev.key) ? +ev.key : 0);
    if (n && !ev.repeat) {
      ev.preventDefault();
      if (send(n - 1)) closePanel();
      else if (els.btn) shake(els.btn);
    }
  }

  // ---------------- Gönderme + bekleme ----------------
  function send(id) {
    if (!isValid(id)) return false;
    if (cooldownLeft() > 0) { refreshCool(); return false; }
    var ok = true;
    if (typeof opts.onSend === 'function') {
      try { ok = opts.onSend(id) !== false; } catch (e) { ok = false; }
    }
    if (!ok) return false;
    sentTimes.push(nowMs());
    refreshCool();
    return true;
  }
  function setCoolState(on, ms) {
    var nodes = [els.btn, els.panel, els.lobbyBox && els.lobbyBox.root, els.overBox && els.overBox.root];
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i]; if (!n) continue;
      if (on) {
        n.style.setProperty('--qc-cd', Math.max(50, ms) + 'ms');
        n.classList.remove('qc-cool'); void n.offsetWidth; n.classList.add('qc-cool');
      } else n.classList.remove('qc-cool');
    }
  }
  function refreshCool() {
    var left = cooldownLeft();
    if (coolTimer) { clearTimeout(coolTimer); coolTimer = null; }
    if (left <= 0) { setCoolState(false); return; }
    setCoolState(true, left);
    coolTimer = setTimeout(function () { coolTimer = null; refreshCool(); }, left + 20);
  }

  // ---------------- Kayıt ----------------
  function lineNode(entry, tagTeam) {
    var m = get(entry.msgId);
    var line = el('div', 'qc-line' + (m.emoji ? ' qc-line-emoji' : ''));
    var nm = el('span', 'qc-name ' + (entry.team === 'red' ? 'red' : 'blue') + (entry.mine ? ' mine' : ''), (entry.name || '?') + ':');
    line.appendChild(nm);
    if (m.team && tagTeam) line.appendChild(el('span', 'qc-tag', 'Takım'));
    line.appendChild(el('span', 'qc-msg', m.text));
    return line;
  }
  function renderBox(box) {
    if (!box) return;
    var lines = box.lines;
    while (lines.firstChild) lines.removeChild(lines.firstChild);
    var shown = 0;
    for (var i = history.length - 1; i >= 0 && shown < BOX_LINES; i--) {
      lines.insertBefore(lineNode(history[i], true), lines.firstChild);
      shown++;
    }
    if (!shown) lines.appendChild(el('div', 'qc-box-empty', 'Hızlı mesajlarla selam ver!'));
  }
  // entry: { name, team: 'blue'|'red', msgId, mine?, bot? }
  function log(entry) {
    if (!inited || !entry || !isValid(entry.msgId)) return;
    var e = { name: String(entry.name || '?').slice(0, 20), team: entry.team === 'red' ? 'red' : 'blue', msgId: entry.msgId, mine: !!entry.mine };
    history.push(e);
    if (history.length > HISTORY_MAX) history.shift();
    renderBox(els.lobbyBox);
    renderBox(els.overBox);
    if (els.log) {
      var node = lineNode(e, true);
      els.log.appendChild(node);
      while (els.log.childNodes.length > HUD_LOG_MAX) els.log.removeChild(els.log.firstChild);
      setTimeout(function () {
        node.classList.add('out');
        setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 600);
      }, HUD_LOG_LIFE);
    }
  }
  function clear() {
    history = [];
    renderBox(els.lobbyBox);
    renderBox(els.overBox);
    if (els.log) while (els.log.firstChild) els.log.removeChild(els.log.firstChild);
    closePanel();
  }

  function init(o) {
    o = o || {};
    opts.onSend = typeof o.onSend === 'function' ? o.onSend : null;
    opts.onOpen = typeof o.onOpen === 'function' ? o.onOpen : null;
    if (inited) return;
    inited = true;
    build();
  }

  window.SeaChat = {
    MESSAGES: MESSAGES,
    ID: ID,
    count: MESSAGES.length,
    MIN_GAP_MS: MIN_GAP_MS, WINDOW_MS: WINDOW_MS, WINDOW_MAX: WINDOW_MAX,
    get: get,
    isValid: isValid,
    isTeamOnly: isTeamOnly,
    init: init,
    send: send,
    cooldownLeft: cooldownLeft,
    log: log,
    clear: clear,
    openPanel: openPanel,
    closePanel: closePanel,
    isOpen: function () { return panelOpen; }
  };
})();
