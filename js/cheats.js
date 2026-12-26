/* ==========================================================
   Derin Arena — Gizli hile kodları (cheats.js) → window.SeaCheats
   Oyunun sahibinin bazı oyunculara verdiği gizli kodlar: can / hasar / süper / hız çarpanı.
   - Kodlar depoda AÇIK METİN OLARAK YOKTUR: yalnızca normalleştirilmiş halinin (büyük harf, boşluk ve
     tire atılmış) SHA-256 özeti tutulur. Yeni kod eklemek için özeti hesaplayıp CODES'a ekleyin.
   - Etkin kodların özetleri localStorage 'derinArena.boost' içinde saklanır.
   - Gizli kutu: ana menüdeki LOGO'ya 3 sn içinde 5 kez dokun / tıkla.
   - İstemci tarafındadır: teknik bilgisi olan biri atlatabilir (bkz. README).
   ========================================================== */
(function () {
  'use strict';

  var STORE_KEY = 'derinArena.boost';
  var LIMITS = { hp: 2, dmg: 1.5, sup: 2, spd: 1.1 };
  // SHA-256(normalleştirilmiş kod) → etkiler
  var CODES = {
    '36232daec55dbf983d35aa36f90c7d5e9e15b4dfb2b76b6ede51005594e76486': { hp: 1.75 },
    '53be08c8ab5d8e7570db0dc1a354536505992f4869b152cc6106553dd2b239bc': { dmg: 1.5 },
    '2d7ea143b4d0131625533113c5a22d77d93531dda459f3e4320691051639cb05': { hp: 2, dmg: 1.5, sup: 2, spd: 1.1 }
  };
  var LABELS = { hp: 'Can', dmg: 'Hasar', sup: 'Süper dolumu', spd: 'Hız' };
  var ORDER = ['hp', 'dmg', 'sup', 'spd'];

  // ---------------- SHA-256 ----------------
  function normalize(code) {
    return String(code == null ? '' : code).trim().toLocaleUpperCase('tr-TR')
      .replace(/İ/g, 'I').replace(/[\s\-_–—]+/g, '');
  }
  function utf8(str) {
    try { if (window.TextEncoder) return new TextEncoder().encode(str); } catch (e) { /* yedek */ }
    var s = unescape(encodeURIComponent(str)), a = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return a;
  }
  function hex(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    return out;
  }
  // Küçük saf JS SHA-256 (crypto.subtle yoksa: güvensiz bağlam, file:// bazı tarayıcılar vb.)
  var K256 = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  function sha256Sync(msg) {
    var len = msg.length, bitLen = len * 8;
    var total = ((len + 9 + 63) >> 6) << 6;
    var m = new Uint8Array(total);
    m.set(msg); m[len] = 0x80;
    var dv = new DataView(m.buffer);
    dv.setUint32(total - 8, Math.floor(bitLen / 0x100000000));
    dv.setUint32(total - 4, bitLen >>> 0);
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Array(64);
    function ror(x, n) { return (x >>> n) | (x << (32 - n)); }
    for (var off = 0; off < total; off += 64) {
      var i;
      for (i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
      for (i = 16; i < 64; i++) {
        var s0 = ror(w[i - 15], 7) ^ ror(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = ror(w[i - 2], 17) ^ ror(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (i = 0; i < 64; i++) {
        var S1 = ror(e, 6) ^ ror(e, 11) ^ ror(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (hh + S1 + ch + K256[i] + w[i]) | 0;
        var S0 = ror(a, 2) ^ ror(a, 13) ^ ror(a, 22);
        var mj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + mj) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
      h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    }
    var out = new Uint8Array(32);
    for (var j = 0; j < 8; j++) { out[j * 4] = h[j] >>> 24; out[j * 4 + 1] = (h[j] >>> 16) & 255; out[j * 4 + 2] = (h[j] >>> 8) & 255; out[j * 4 + 3] = h[j] & 255; }
    return hex(out);
  }
  function sha256(str) {
    var bytes = utf8(str);
    try {
      var subtle = window.crypto && window.crypto.subtle;
      if (subtle && typeof subtle.digest === 'function') {
        return subtle.digest('SHA-256', bytes).then(function (buf) { return hex(new Uint8Array(buf)); },
          function () { return sha256Sync(bytes); });
      }
    } catch (e) { /* yedek */ }
    return Promise.resolve(sha256Sync(bytes));
  }

  // ---------------- durum ----------------
  var active = load();
  var listeners = [];

  function load() {
    var out = [];
    try {
      var raw = window.localStorage && localStorage.getItem(STORE_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      if (Array.isArray(arr)) arr.forEach(function (h) { if (typeof h === 'string' && CODES[h] && out.indexOf(h) < 0) out.push(h); });
    } catch (e) { /* yoksay */ }
    return out;
  }
  function save() {
    try {
      if (!window.localStorage) return;
      if (active.length) localStorage.setItem(STORE_KEY, JSON.stringify(active));
      else localStorage.removeItem(STORE_KEY);
    } catch (e) { /* yoksay */ }
  }
  function getBoost() {
    var b = { hp: 1, dmg: 1, sup: 1, spd: 1 };
    active.forEach(function (h) {
      var fx = CODES[h]; if (!fx) return;
      ORDER.forEach(function (k) { if (fx[k] > b[k]) b[k] = fx[k]; }); // birleşim: stat başına en yüksek
    });
    ORDER.forEach(function (k) { b[k] = Math.min(LIMITS[k], Math.max(1, b[k])); });
    return b;
  }
  function isActive() {
    var b = getBoost();
    return b.hp > 1 || b.dmg > 1 || b.sup > 1 || b.spd > 1;
  }
  function changed() {
    save();
    refreshIndicator();
    var b = getBoost();
    listeners.slice().forEach(function (fn) { try { fn(b); } catch (e) { /* yoksay */ } });
  }
  function clear() {
    if (!active.length) return;
    active = [];
    changed();
  }
  // Promise<{ ok, boost, already }>
  function apply(code) {
    var n = normalize(code);
    if (!n || n.length > 40) return Promise.resolve({ ok: false });
    return sha256(n).then(function (h) {
      if (!CODES[h]) return { ok: false };
      var already = active.indexOf(h) >= 0;
      if (!already) { active.push(h); changed(); }
      return { ok: true, already: already, boost: getBoost() };
    });
  }
  function fmtMul(v) { return '×' + String(Math.round(v * 100) / 100).replace('.', ','); }
  function describe(b) {
    b = b || getBoost();
    var parts = [];
    ORDER.forEach(function (k) { if (b[k] > 1) parts.push(LABELS[k] + ' ' + fmtMul(b[k])); });
    return parts;
  }
  function onChange(fn) { if (typeof fn === 'function') listeners.push(fn); }

  // ---------------- gizli kutu ----------------
  var ui = null, lastFocus = null;
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function sfx(name) { try { if (window.SeaAudio) window.SeaAudio.play(name); } catch (e) { /* yoksay */ } }
  function build() {
    if (ui) return ui;
    var ov = el('div', 'cheat-overlay');
    ov.hidden = true;
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-labelledby', 'cheat-title');
    var panel = el('div', 'panel cheat-panel');
    var head = el('div', 'cheat-head');
    var title = el('h2', 'cheat-title', 'Gizli Kod');
    title.id = 'cheat-title';
    var x = el('button', 'btn btn-small btn-blue cheat-x', '✕');
    x.type = 'button'; x.setAttribute('aria-label', 'Kapat');
    head.appendChild(title); head.appendChild(x);
    var form = el('form', 'cheat-form');
    form.setAttribute('autocomplete', 'off');
    var input = el('input', 'text-input cheat-input');
    input.type = 'text'; input.maxLength = 24; input.placeholder = 'KOD-0000';
    input.setAttribute('autocomplete', 'off'); input.setAttribute('autocorrect', 'off');
    input.setAttribute('autocapitalize', 'characters'); input.setAttribute('spellcheck', 'false');
    input.setAttribute('enterkeyhint', 'done'); input.setAttribute('aria-label', 'Gizli kod');
    var go = el('button', 'btn btn-yellow cheat-apply', 'Uygula');
    go.type = 'submit';
    form.appendChild(input); form.appendChild(go);
    var status = el('div', 'cheat-status');
    status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    var listWrap = el('div', 'cheat-active');
    var listTitle = el('div', 'cheat-active-title', 'Açık hileler');
    var list = el('ul', 'cheat-list');
    var off = el('button', 'btn btn-red cheat-off', 'Hileleri Kapat');
    off.type = 'button';
    listWrap.appendChild(listTitle); listWrap.appendChild(list); listWrap.appendChild(off);
    panel.appendChild(head); panel.appendChild(form); panel.appendChild(status); panel.appendChild(listWrap);
    ov.appendChild(panel);
    document.body.appendChild(ov);

    var busy = false;
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (busy) return;
      var v = input.value;
      if (!normalize(v)) { setStatus('Kodu yaz', true); input.focus(); return; }
      busy = true;
      apply(v).then(function (r) {
        busy = false;
        if (!r.ok) { setStatus('Kod geçersiz', true); sfx('uiBack'); input.select(); return; }
        input.value = '';
        setStatus((r.already ? 'Bu kod zaten açık: ' : 'Hile açıldı: ') + describe(r.boost).join(', '), false);
        sfx('uiSelect');
        renderList();
      }, function () { busy = false; setStatus('Kod kontrol edilemedi', true); });
    });
    off.addEventListener('click', function () {
      clear(); renderList(); setStatus('Hileler kapatıldı', false); sfx('uiBack'); input.focus();
    });
    x.addEventListener('click', function () { close(); });
    ov.addEventListener('pointerdown', function (ev) { if (ev.target === ov) { ev.preventDefault(); close(); } });
    ui = { ov: ov, input: input, status: status, list: list, listWrap: listWrap };
    return ui;
  }
  function setStatus(text, isErr) {
    if (!ui) return;
    ui.status.textContent = text || '';
    ui.status.classList.toggle('err', !!isErr);
    ui.status.classList.toggle('ok', !!text && !isErr);
  }
  function renderList() {
    if (!ui) return;
    while (ui.list.firstChild) ui.list.removeChild(ui.list.firstChild);
    var parts = describe();
    parts.forEach(function (p) { ui.list.appendChild(el('li', null, p)); });
    ui.listWrap.hidden = !parts.length;
  }
  function isOpen() { return !!(ui && !ui.ov.hidden); }
  function open() {
    build();
    if (isOpen()) return;
    lastFocus = document.activeElement;
    ui.input.value = '';
    setStatus('', false);
    renderList();
    ui.ov.hidden = false;
    sfx('uiClick');
    setTimeout(function () { try { ui.input.focus(); } catch (e) { /* yoksay */ } }, 30);
  }
  function close() {
    if (!isOpen()) return;
    ui.ov.hidden = true;
    try { ui.input.blur(); } catch (e) { /* yoksay */ }
    try { if (lastFocus && lastFocus.focus && lastFocus !== document.body) lastFocus.focus(); } catch (e) { /* yoksay */ }
    lastFocus = null;
  }

  // Kutu açıkken klavye: Enter yalnızca kodu gönderir (menü kısayolu tetiklenmez), Esc kapatır,
  // diğer kısayollar (M, T, 1-8…) oyuna ulaşmaz. Yakalama aşamasında, pencerenin kendi dinleyicilerinden önce.
  window.addEventListener('keydown', function (ev) {
    if (!isOpen()) return;
    var inPanel = ui.ov.contains(ev.target);
    if (ev.key === 'Escape' || ev.key === 'Esc') {
      ev.preventDefault(); ev.stopPropagation(); close(); return;
    }
    if (ev.key === 'Enter') {
      // input içinde: form submit varsayılan davranışla gelir; yalnızca yayılmayı kes
      if (ev.target === ui.input) { ev.stopPropagation(); return; }
      if (inPanel && ev.target.tagName === 'BUTTON') { ev.stopPropagation(); return; }
      ev.preventDefault(); ev.stopPropagation(); return;
    }
    if (!inPanel) { ev.stopPropagation(); return; }
    if (ev.key === 'Tab') {
      var f = Array.prototype.filter.call(ui.ov.querySelectorAll('input,button'), function (b) { return !b.disabled && b.offsetParent !== null; });
      if (f.length) {
        var first = f[0], last = f[f.length - 1];
        if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
        else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
      }
    }
    // input/düğme içindeki diğer tuşlar: hedefe ulaşmalı (yazma); oyun kısayolları zaten input'u yok sayar
  }, true);

  // Logo ×5 (3 sn içinde)
  var taps = [];
  function onLogoTap() {
    var t = Date.now();
    taps.push(t);
    while (taps.length && t - taps[0] > 3000) taps.shift();
    if (taps.length >= 5) { taps = []; open(); }
  }
  function bindLogo() {
    var logo = document.getElementById('logo');
    if (!logo) return;
    logo.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      onLogoTap();
    });
  }

  // Çok küçük gösterge (yalnızca hileyi açan kişide): HUD can barının yanında ⚡
  function refreshIndicator() {
    try { document.body.classList.toggle('cheat-on', isActive()); } catch (e) { /* yoksay */ }
  }

  function init() { bindLogo(); refreshIndicator(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.SeaCheats = {
    getBoost: getBoost,
    isActive: isActive,
    clear: clear,
    apply: apply,
    describe: describe,
    onChange: onChange,
    open: open,
    close: close,
    isOpen: isOpen,
    LIMITS: LIMITS,
    _sha256: sha256,
    _sha256Sync: function (s) { return sha256Sync(utf8(s)); }
  };
})();
