/* ==========================================================
   Derin Arena — Liderlik tablosu (leaderboard.js) → window.SeaBoard
   Supabase'deki public.leaderboard(...) fonksiyonunu (supabase/leaderboard.sql) salt okunur çağırır.
   Ayarlar js/analytics-config.js'ten okunur; url/anonKey doluysa HER sitede çalışır
   (test sitesi de canlı verileri gösterir, ama veri sadece canlı siteden toplanır).
   Ana menüye "Liderlik" ve oyun sonu ekranına "Liderlik Tablosu" butonu ekler; tablo bir
   katman (overlay) olarak açılır, böylece çok oyunculu odadan çıkılmaz.
   Takma adlar herkese açık girdidir: yalnızca textContent ile yazılır.
   ========================================================== */
(function () {
  'use strict';

  var CACHE_MS = 30000;
  var TIMEOUT_MS = 10000;
  var LIMIT = 20;
  var VID_KEY = 'derinArena.vid';
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function noop() {}
  var api = { available: false, open: noop, close: noop, isOpen: function () { return false; } };
  window.SeaBoard = api;

  var cfg = window.DERIN_ANALYTICS || {};
  var baseUrl = typeof cfg.url === 'string' ? cfg.url.trim().replace(/\/+$/, '') : '';
  var key = typeof cfg.anonKey === 'string' ? cfg.anonKey.trim() : '';
  if (!baseUrl || !key || typeof window.fetch !== 'function' || !document.body) return;

  var RPC = baseUrl + '/rest/v1/rpc/leaderboard';
  var headers = { 'apikey': key, 'Content-Type': 'application/json', 'Accept': 'application/json' };
  if (key.indexOf('eyJ') === 0) headers['Authorization'] = 'Bearer ' + key; // eski JWT "anon" anahtarı

  var PERIODS = [
    { id: 'week', label: 'Bu Hafta', empty: 'Bu hafta henüz sıralamaya giren maç yok. İlk sen ol!' },
    { id: 'all', label: 'Tüm Zamanlar', empty: 'Henüz sıralamaya giren maç yok. İlk sen ol!' }
  ];

  var cache = {};          // period → { t, rows }
  var period = 'week';
  var isOpen = false;
  var reqSeq = 0;
  var opener = null;       // kapanınca odak geri verilecek eleman
  var openedOn = null;     // açıldığı ekran (değişirse kapanır)
  var ui = null;

  // ---------------- Yardımcılar ----------------
  function sfx(name) {
    var A = window.SeaAudio;
    if (A && typeof A.play === 'function') { try { A.play(name); } catch (e) { /* yoksay */ } }
  }

  function visitorId() {
    try {
      var v = window.localStorage && localStorage.getItem(VID_KEY);
      return v && UUID_RE.test(v) ? v.toLowerCase() : null;
    } catch (e) { return null; }
  }

  function int(v) {
    v = Number(v);
    return isFinite(v) ? Math.max(0, Math.round(v)) : 0;
  }

  var nf = null;
  try { nf = new Intl.NumberFormat('tr-TR'); } catch (e) { nf = null; }
  function fmt(n) { return nf ? nf.format(n) : String(n); }

  function make(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = String(text);
    return e;
  }

  function cleanName(v) {
    v = v == null ? '' : String(v).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
    if (Array.from) v = Array.from(v).slice(0, 24).join(''); else v = v.slice(0, 24);
    return v || 'Misafir';
  }

  function normalize(data) {
    if (!Array.isArray(data)) throw new Error('bad response');
    return data.filter(function (r) { return r && typeof r === 'object'; }).map(function (r) {
      return {
        rank: int(r.rank) || 0,
        name: cleanName(r.player_name),
        total: int(r.total_score),
        matches: int(r.matches),
        wins: int(r.wins),
        best: int(r.best_score),
        me: r.is_me === true
      };
    });
  }

  // ---------------- Veri ----------------
  function load(p, force) {
    var c = cache[p];
    if (!force && c && Date.now() - c.t < CACHE_MS) return Promise.resolve(c.rows);
    var vid = visitorId();
    var body = { p_period: p, p_limit: LIMIT };
    if (vid) body.p_visitor = vid;
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, TIMEOUT_MS);
    return fetch(RPC, {
      method: 'POST', headers: headers, body: JSON.stringify(body),
      mode: 'cors', credentials: 'omit', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }).then(function (data) {
      clearTimeout(timer);
      var rows = normalize(data);
      cache[p] = { t: Date.now(), rows: rows };
      return rows;
    }, function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  // ---------------- Arayüz ----------------
  function build() {
    var ov = make('div', 'lb-overlay');
    ov.id = 'lb-overlay';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-labelledby', 'lb-title');
    ov.hidden = true;

    var panel = make('div', 'panel lb-panel');
    ov.appendChild(panel);

    var head = make('header', 'lb-head');
    var back = make('button', 'btn btn-small btn-blue lb-back', '\u2190 Geri');
    back.type = 'button';
    var title = make('h2', 'lb-title');
    title.id = 'lb-title';
    title.appendChild(make('span', 'lb-trophy', '\uD83C\uDFC6')).setAttribute('aria-hidden', 'true');
    title.appendChild(document.createTextNode(' Liderlik'));
    head.appendChild(back);
    head.appendChild(title);
    head.appendChild(make('span', 'lb-spacer'));
    panel.appendChild(head);

    var tabs = make('div', 'lb-tabs');
    tabs.setAttribute('role', 'tablist');
    var tabEls = {};
    PERIODS.forEach(function (p) {
      var t = make('button', 'lb-tab', p.label);
      t.type = 'button';
      t.setAttribute('role', 'tab');
      t.setAttribute('aria-controls', 'lb-body');
      t.addEventListener('click', function (ev) {
        ev.preventDefault();
        if (period === p.id) return;
        sfx('uiSelect');
        period = p.id;
        refresh(false);
      });
      tabs.appendChild(t);
      tabEls[p.id] = t;
    });
    tabs.addEventListener('keydown', function (ev) {
      if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
      ev.preventDefault();
      var i = period === 'week' ? 1 : 0;
      period = PERIODS[i].id;
      refresh(false);
      tabEls[period].focus();
    });
    panel.appendChild(tabs);

    var bodyEl = make('div', 'lb-body');
    bodyEl.id = 'lb-body';
    bodyEl.setAttribute('role', 'tabpanel');

    var cols = make('div', 'lb-row lb-cols');
    cols.setAttribute('aria-hidden', 'true');
    [['lb-c-rank', '#'], ['lb-c-name', 'Oyuncu'], ['lb-c-total', 'Puan'], ['lb-c-num', 'Maç'],
      ['lb-c-num', 'Galibiyet'], ['lb-c-best', 'En iyi']].forEach(function (c) {
      var s = make('span', c[0], c[1]);
      if (c[1] === 'Galibiyet') { s.textContent = ''; s.appendChild(make('span', 'lb-long', 'Galibiyet')); s.appendChild(make('span', 'lb-short', 'G')); }
      cols.appendChild(s);
    });
    bodyEl.appendChild(cols);

    var list = make('ol', 'lb-list');
    bodyEl.appendChild(list);

    var state = make('div', 'lb-state');
    state.setAttribute('role', 'status');
    state.setAttribute('aria-live', 'polite');
    bodyEl.appendChild(state);
    panel.appendChild(bodyEl);

    var notes = make('div', 'lb-notes');
    notes.appendChild(make('p', 'lb-note', 'Puan = öldürme\u00d7100 + inci\u00d750 + hasar/100 \u2212 ölüm\u00d725 + galibiyet 300 / beraberlik 100'));
    notes.appendChild(make('p', 'lb-note lb-note-live', 'Sadece canlı sitede oynanan maçlar sayılır. Bu hafta: Pazartesi 00:00\u2019dan beri.'));
    panel.appendChild(notes);

    back.addEventListener('click', function (ev) { ev.preventDefault(); sfx('uiBack'); close(); });
    ov.addEventListener('click', function (ev) { if (ev.target === ov) { sfx('uiBack'); close(); } });
    // Odak katman içinde kalsın (Tab)
    ov.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Tab') return;
      var f = Array.prototype.filter.call(ov.querySelectorAll('button'), function (b) { return !b.disabled && b.offsetParent !== null; });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    });

    document.body.appendChild(ov);
    return { ov: ov, panel: panel, tabs: tabEls, list: list, state: state, cols: cols, back: back, body: bodyEl };
  }

  function setTabs() {
    PERIODS.forEach(function (p) {
      var on = p.id === period;
      ui.tabs[p.id].classList.toggle('active', on);
      ui.tabs[p.id].setAttribute('aria-selected', on ? 'true' : 'false');
      ui.tabs[p.id].tabIndex = on ? 0 : -1;
    });
  }

  function showLoading() {
    ui.list.textContent = '';
    ui.cols.hidden = true;
    ui.state.className = 'lb-state loading';
    ui.state.textContent = '';
    ui.state.appendChild(make('span', 'lb-spinner')).setAttribute('aria-hidden', 'true');
    ui.state.appendChild(make('span', null, 'Yükleniyor\u2026'));
  }

  function showError() {
    ui.list.textContent = '';
    ui.cols.hidden = true;
    ui.state.className = 'lb-state error';
    ui.state.textContent = '';
    ui.state.appendChild(make('p', 'lb-err-text', 'Liderlik tablosu yüklenemedi'));
    ui.state.appendChild(make('p', 'lb-err-sub', 'İnternet bağlantını kontrol edip tekrar dene.'));
    var retry = make('button', 'btn btn-small btn-yellow lb-retry', 'Tekrar Dene');
    retry.type = 'button';
    retry.addEventListener('click', function (ev) { ev.preventDefault(); sfx('uiClick'); refresh(true); });
    ui.state.appendChild(retry);
  }

  function rowEl(r) {
    var li = make('li', 'lb-row lb-entry');
    if (r.rank >= 1 && r.rank <= 3) li.classList.add('lb-top', 'lb-r' + r.rank);
    if (r.me) li.classList.add('lb-me');
    var rk = make('span', 'lb-c-rank');
    rk.appendChild(make('span', 'lb-medal', r.rank || '\u2013'));
    li.appendChild(rk);
    var nm = make('span', 'lb-c-name');
    nm.appendChild(make('span', 'lb-name', r.name));
    if (r.me) nm.appendChild(make('span', 'lb-you', 'Sen'));
    li.appendChild(nm);
    li.appendChild(make('span', 'lb-c-total', fmt(r.total)));
    li.appendChild(make('span', 'lb-c-num', fmt(r.matches)));
    li.appendChild(make('span', 'lb-c-num', fmt(r.wins)));
    li.appendChild(make('span', 'lb-c-best', fmt(r.best)));
    li.title = r.name + ' \u2014 ' + fmt(r.total) + ' puan, ' + r.matches + ' maç, ' + r.wins + ' galibiyet, en iyi ' + fmt(r.best);
    return li;
  }

  function render(rows) {
    ui.list.textContent = '';
    ui.state.textContent = '';
    if (!rows.length) {
      ui.cols.hidden = true;
      ui.state.className = 'lb-state empty';
      var p = PERIODS[period === 'week' ? 0 : 1];
      ui.state.appendChild(make('p', null, p.empty));
      return;
    }
    ui.cols.hidden = false;
    ui.state.className = 'lb-state';
    var frag = document.createDocumentFragment();
    rows.forEach(function (r, i) {
      // İlk N'nin dışındaki "Sen" satırı: arada boşluk işareti
      if (i > 0 && i >= LIMIT && r.me && r.rank > rows[i - 1].rank + 1) {
        var gap = make('li', 'lb-gap', '\u22EF');
        gap.setAttribute('aria-hidden', 'true');
        frag.appendChild(gap);
      }
      frag.appendChild(rowEl(r));
    });
    ui.list.appendChild(frag);
    ui.list.scrollTop = 0;
    ui.body.scrollTop = 0;
  }

  function refresh(force) {
    if (!ui) return;
    setTabs();
    var p = period;
    var seq = ++reqSeq;
    var c = cache[p];
    if (!force && c && Date.now() - c.t < CACHE_MS) { render(c.rows); return; }
    showLoading();
    load(p, force).then(function (rows) {
      if (seq !== reqSeq || !isOpen) return;
      render(rows);
    }, function (err) {
      if (seq !== reqSeq || !isOpen) return;
      if (window.console && console.debug) console.debug('[SeaBoard] yüklenemedi', err && err.message);
      showError();
    });
  }

  function open(fromEl) {
    if (!ui) ui = build();
    opener = fromEl || document.activeElement || null;
    openedOn = document.body.getAttribute('data-screen');
    isOpen = true;
    ui.ov.hidden = false;
    document.body.classList.add('lb-open');
    refresh(false);
    try { ui.tabs[period].focus({ preventScroll: true }); } catch (e) { /* yoksay */ }
  }

  function close() {
    if (!isOpen || !ui) return;
    isOpen = false;
    reqSeq++;
    ui.ov.hidden = true;
    document.body.classList.remove('lb-open');
    var o = opener;
    opener = null;
    if (o && typeof o.focus === 'function' && document.contains(o) && o.offsetParent !== null) {
      try { o.focus({ preventScroll: true }); } catch (e) { /* yoksay */ }
    }
  }

  // Ekran değişirse (ör. çok oyunculuda otomatik lobiye dönüş) katmanı kapat
  try {
    new MutationObserver(function () {
      if (isOpen && document.body.getAttribute('data-screen') !== openedOn) close();
    }).observe(document.body, { attributes: true, attributeFilter: ['data-screen'] });
  } catch (e) { /* eski tarayıcı */ }

  // Klavye: açıkken ESC kapatır; Enter menüdeki "oyuna başla" kısayolunu tetiklemesin.
  // Yakalama aşamasında (capture) window'a bağlanır → ui.js/main.js dinleyicilerinden önce çalışır.
  window.addEventListener('keydown', function (ev) {
    if (!isOpen) return;
    if (ev.key === 'Escape' || ev.key === 'Esc') {
      ev.preventDefault(); ev.stopImmediatePropagation();
      sfx('uiBack'); close();
    } else if (ev.key === 'Enter' && !(ui && ui.ov.contains(ev.target))) {
      ev.preventDefault(); ev.stopImmediatePropagation();
    }
  }, true);

  // ---------------- Butonlar ----------------
  function button(id, cls, label) {
    var b = make('button', cls);
    b.id = id;
    b.type = 'button';
    b.appendChild(make('span', 'lb-trophy', '\uD83C\uDFC6')).setAttribute('aria-hidden', 'true');
    b.appendChild(make('span', 'lb-btn-label', label));
    b.addEventListener('click', function (ev) { ev.preventDefault(); sfx('uiClick'); open(b); });
    return b;
  }

  function addButtons() {
    if (!document.getElementById('btn-leaderboard')) {
      var online = document.getElementById('btn-online');
      var actions = online && online.parentNode;
      if (actions) {
        var mb = button('btn-leaderboard', 'btn btn-lb menu-lb-btn', 'Liderlik');
        mb.setAttribute('aria-label', 'Liderlik tablosu');
        actions.insertBefore(mb, online.nextSibling);
      }
    }
    if (!document.getElementById('btn-go-leaderboard')) {
      var goBtns = document.querySelector('#screen-gameover .go-buttons');
      if (goBtns) {
        var gb = button('btn-go-leaderboard', 'btn btn-small btn-lb lb-go-btn', 'Liderlik Tablosu');
        goBtns.parentNode.insertBefore(gb, goBtns.nextSibling);
      }
    }
  }
  addButtons();

  api.available = true;
  api.open = function () { open(null); };
  api.close = close;
  api.isOpen = function () { return isOpen; };
})();
