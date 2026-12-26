/* Derin Arena — yönetim paneli (admin.html).
 * Supabase Auth (e-posta + şifre) ile giriş yapar, visits / matches tablolarını PostgREST üzerinden okur
 * ve siler. Yetki veritabanındaki RLS ile sağlanır: sadece e-postası public.admins tablosunda olan
 * kullanıcı veri görebilir/silebilir (bkz. supabase/schema.sql).
 * Güvenlik: oyuncu adları herkesten gelir; DOM'a sadece textContent ile yazılır. Token asla loglanmaz.
 */
(function () {
  'use strict';

  var CFG = window.DERIN_ANALYTICS || {};
  var BASE = String(CFG.url || '').trim().replace(/\/+$/, '');
  var KEY = String(CFG.anonKey || '').trim();
  var SESSION_KEY = 'derin-admin-session';
  var PAGE_FETCH = 1000;      // PostgREST sayfa boyutu (Supabase varsayılan max-rows = 1000)
  var PAGE_SIZE = 50;         // tablo sayfa boyutu
  var DEL_CHUNK = 100;        // id=in.(...) başına kayıt

  var CHAR_NAMES = {
    ahtapot: 'Mürekkep', kopekbaligi: 'Dişli', balon: 'Diken', denizanasi: 'Işıltı',
    kilic: 'Mızrak', yengec: 'Kıskaç', yunus: 'Sonar'
  };
  var MODE_NAMES = { single: 'Tek oyuncu', 'mp-host': 'Çok oyunculu (kurucu)', 'mp-client': 'Çok oyunculu' };
  var RESULT_NAMES = { win: 'Galibiyet', lose: 'Mağlubiyet', draw: 'Beraberlik', left: 'Ayrıldı' };
  var TEAM_NAMES = { blue: 'Mavi', red: 'Kırmızı' };
  var DEVICE_NAMES = { mobile: 'Telefon', tablet: 'Tablet', desktop: 'Bilgisayar' };

  // ------------------------------------------------------------------ yardımcılar
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = String(text);
    return e;
  }
  function svgEl(tag, attrs) {
    var e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) e.setAttribute(k, attrs[k]);
    return e;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  var nf = new Intl.NumberFormat('tr-TR');
  var nf1 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
  function num(n) { return nf.format(Math.round(n || 0)); }
  function num1(n) { return nf1.format(n || 0); }
  function pct(a, b) { return b ? '%' + nf1.format(a * 100 / b) : '–'; }
  var dtf = new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  var df = new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  var dshort = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' });
  function fmtDT(iso) { if (!iso) return '–'; var d = new Date(iso); return isNaN(d) ? '–' : dtf.format(d); }
  function fmtD(d) { return df.format(d); }
  function fmtDur(sec, withSec) {
    sec = Math.max(0, Math.round(sec || 0));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    if (h > 0) return h + ' sa ' + m + ' dk';
    if (m > 0) return withSec === false || !s ? m + ' dk' : m + ' dk ' + s + ' sn';
    return s + ' sn';
  }
  function charName(id) { return CHAR_NAMES[id] || id || '–'; }
  function cmpStr(a, b) { return String(a || '').localeCompare(String(b || ''), 'tr', { sensitivity: 'base' }); }
  function lower(s) { return String(s || '').toLocaleLowerCase('tr'); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function parseYmd(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;   // yerel gece yarısı
  }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function ssGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* gizli mod vb. */ } }
  function ssDel(k) { try { sessionStorage.removeItem(k); } catch (e) { /* yok say */ } }

  function ApiError(status, message, code) {
    this.status = status; this.message = message; this.code = code || '';
  }

  // ------------------------------------------------------------------ oturum
  var session = null;     // {access_token, refresh_token, expires_at (sn), expires_in, email}
  var refreshTimer = 0;
  var refreshing = null;

  function loadSession() {
    var raw = ssGet(SESSION_KEY);
    if (!raw) return null;
    try {
      var s = JSON.parse(raw);
      if (s && s.access_token && s.refresh_token) return s;
    } catch (e) { /* bozuk */ }
    return null;
  }
  function saveSession(s) { session = s; if (s) ssSet(SESSION_KEY, JSON.stringify(s)); else ssDel(SESSION_KEY); scheduleRefresh(); }

  function authErrorText(status, body) {
    var code = (body && (body.error_code || body.error)) || '';
    var msg = (body && (body.msg || body.error_description || body.message)) || '';
    if (code === 'invalid_credentials' || code === 'invalid_grant' || /invalid login/i.test(msg)) return 'E-posta veya şifre hatalı.';
    if (code === 'email_not_confirmed' || /not confirmed/i.test(msg)) return 'E-posta adresi doğrulanmamış. Supabase > Authentication > Users bölümünden kullanıcıyı onayla.';
    if (status === 429 || code === 'over_request_rate_limit') return 'Çok fazla deneme yapıldı. Biraz bekleyip tekrar dene.';
    if (status === 401 || /api key|apikey/i.test(msg)) return 'Supabase anahtarı geçersiz (js/analytics-config.js içindeki anonKey).';
    return 'Giriş yapılamadı (' + (status || 'ağ hatası') + ').';
  }

  function tokenRequest(grant, body) {
    return fetch(BASE + '/auth/v1/token?grant_type=' + grant, {
      method: 'POST',
      headers: { apikey: KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok || !j.access_token) throw new ApiError(r.status, authErrorText(r.status, j), 'auth');
        var exp = j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600);
        return {
          access_token: j.access_token,
          refresh_token: j.refresh_token,
          expires_at: exp,
          expires_in: j.expires_in || Math.max(60, exp - Math.floor(Date.now() / 1000)),
          email: (j.user && j.user.email) || body.email || (session && session.email) || ''
        };
      });
    }, function () { throw new ApiError(0, 'Sunucuya ulaşılamadı. İnternet bağlantını ve Supabase adresini kontrol et.', 'network'); });
  }

  function refreshMargin(s) { return Math.min(60, Math.max(5, (s.expires_in || 3600) / 4)); }

  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    if (!session) return;
    var ms = (session.expires_at - refreshMargin(session)) * 1000 - Date.now();
    refreshTimer = setTimeout(function () {
      doRefresh().catch(function () { /* doRefresh oturumu kapatır */ });
    }, Math.max(1000, ms));
  }

  function doRefresh() {
    if (refreshing) return refreshing;
    if (!session) return Promise.reject(new ApiError(401, 'Oturum yok', 'auth'));
    refreshing = tokenRequest('refresh_token', { refresh_token: session.refresh_token }).then(function (s) {
      if (!s.email && session) s.email = session.email;
      saveSession(s);
      refreshing = null;
      return s;
    }, function (e) {
      refreshing = null;
      if (e.code !== 'network') logout('Oturumun süresi doldu. Lütfen tekrar giriş yap.');
      throw e;
    });
    return refreshing;
  }

  function ensureToken() {
    if (!session) return Promise.reject(new ApiError(401, 'Oturum yok', 'auth'));
    if (session.expires_at - refreshMargin(session) <= Date.now() / 1000) return doRefresh();
    return Promise.resolve(session);
  }

  // ------------------------------------------------------------------ REST
  function rest(method, path, opts, retried) {
    opts = opts || {};
    return ensureToken().then(function (s) {
      var h = { apikey: KEY, Authorization: 'Bearer ' + s.access_token, Accept: 'application/json' };
      if (opts.headers) for (var k in opts.headers) h[k] = opts.headers[k];
      return fetch(BASE + '/rest/v1/' + path, { method: method, headers: h }).catch(function () {
        throw new ApiError(0, 'Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.', 'network');
      });
    }).then(function (r) {
      if (r.status === 401 && !retried) {
        return doRefresh().then(function () { return rest(method, path, opts, true); });
      }
      if (!r.ok) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          var msg = 'Sunucu hatası (' + r.status + ')';
          if (r.status === 401) msg = 'Yetki hatası: oturum geçersiz.';
          else if (r.status === 403 || j.code === '42501') msg = 'Bu işlem için yetkin yok. Hesabın admins tablosunda olmalı.';
          else if (r.status === 404 || j.code === '42P01' || j.code === 'PGRST205') msg = 'Tablo bulunamadı: supabase/schema.sql çalıştırılmış mı?';
          throw new ApiError(r.status, msg, j.code);
        });
      }
      return r;
    });
  }

  function totalFromRange(r) {
    var cr = r.headers.get('Content-Range') || '';
    var m = /\/(\d+)$/.exec(cr);
    return m ? +m[1] : null;
  }

  // Tüm sayfaları çek (Range başlığı + count=exact). Sunucu max-rows'u daha düşükse de doğru çalışır.
  function fetchAll(table, filters, order, onProgress) {
    var rows = [];
    var total = null;
    function next() {
      var from = rows.length;
      var q = table + '?select=*' + (filters ? '&' + filters : '') + '&order=' + order;
      return rest('GET', q, {
        headers: { 'Range-Unit': 'items', Range: from + '-' + (from + PAGE_FETCH - 1), Prefer: 'count=exact' }
      }).then(function (r) {
        if (total == null) total = totalFromRange(r);
        return r.json();
      }).then(function (batch) {
        if (!Array.isArray(batch)) batch = [];
        for (var i = 0; i < batch.length; i++) rows.push(batch[i]);
        if (onProgress) onProgress(rows.length, total);
        var more = batch.length > 0 && (total == null ? batch.length >= PAGE_FETCH : rows.length < total);
        return more ? next() : rows;
      });
    }
    return next();
  }

  function countAll(table) {
    return rest('GET', table + '?select=id&limit=1', { headers: { Prefer: 'count=exact' } }).then(function (r) {
      var t = totalFromRange(r);
      return t == null ? 0 : t;
    });
  }

  function del(table, filter) {
    return rest('DELETE', table + '?' + filter + '&select=id', { headers: { Prefer: 'return=representation' } })
      .then(function (r) { return r.json().catch(function () { return []; }); })
      .then(function (j) { return Array.isArray(j) ? j.length : 0; });
  }

  function delIds(table, ids) {
    var n = 0, i = 0;
    function step() {
      if (i >= ids.length) return Promise.resolve(n);
      var chunk = ids.slice(i, i + DEL_CHUNK); i += DEL_CHUNK;
      var safe = chunk.filter(function (id) { return /^[0-9a-fA-F-]{1,64}$/.test(id); });
      if (!safe.length) return step();
      return del(table, 'id=in.(' + safe.join(',') + ')').then(function (c) { n += c; return step(); });
    }
    return step();
  }

  // ------------------------------------------------------------------ durum
  var state = {
    preset: '30', from: null, to: null,   // from/to: yerel gün (Date), to dahil
    search: '',
    tab: 'overview',
    visits: [], matches: [],
    players: [], playersById: {},
    loading: false, loadSeq: 0,
    totalAny: null
  };

  function rangeBounds() {
    // [start, endExclusive) ISO; null = sınırsız
    return {
      start: state.from ? state.from.toISOString() : null,
      end: state.to ? addDays(state.to, 1).toISOString() : null
    };
  }
  function rangeFilter(col) {
    var b = rangeBounds(), f = [];
    if (b.start) f.push(col + '=gte.' + encodeURIComponent(b.start));
    if (b.end) f.push(col + '=lt.' + encodeURIComponent(b.end));
    return f.join('&');
  }
  function rangeLabel() {
    if (!state.from && !state.to) return 'Tüm zamanlar';
    if (state.from && state.to && +state.from === +state.to) return fmtD(state.from);
    return (state.from ? fmtD(state.from) : 'başlangıç') + ' – ' + (state.to ? fmtD(state.to) : 'bugün');
  }

  function applyPreset(p) {
    var today = startOfDay(new Date());
    state.preset = p;
    if (p === 'today') { state.from = today; state.to = today; }
    else if (p === '7') { state.from = addDays(today, -6); state.to = today; }
    else if (p === '30') { state.from = addDays(today, -29); state.to = today; }
    else { state.from = null; state.to = null; }
    syncFilterUI();
  }
  function syncFilterUI() {
    var btns = document.querySelectorAll('.seg-btn');
    for (var i = 0; i < btns.length; i++) btns[i].setAttribute('aria-pressed', btns[i].getAttribute('data-preset') === state.preset ? 'true' : 'false');
    $('date-from').value = state.from ? ymd(state.from) : '';
    $('date-to').value = state.to ? ymd(state.to) : '';
    $('manage-range').textContent = 'Seçili aralık: ' + rangeLabel();
  }

  // ------------------------------------------------------------------ yükleme
  function setStatus(t) { $('status-line').textContent = t || ''; }

  function loadData() {
    var seq = ++state.loadSeq;
    state.loading = true;
    document.body.classList.add('is-loading');
    setStatus('Yükleniyor…');
    hideNotice();
    var vDone = 0, mDone = 0;
    function prog() { if (seq === state.loadSeq) setStatus('Yükleniyor… ' + num(vDone + mDone) + ' kayıt'); }
    return Promise.all([
      fetchAll('visits', rangeFilter('started_at'), 'started_at.desc,id.desc', function (n) { vDone = n; prog(); }),
      fetchAll('matches', rangeFilter('created_at'), 'created_at.desc,id.desc', function (n) { mDone = n; prog(); })
    ]).then(function (res) {
      if (seq !== state.loadSeq) return;
      state.visits = res[0]; state.matches = res[1];
      selections.matches.clear(); selections.visits.clear();
      aggregate();
      renderAll();
      setStatus(num(state.visits.length) + ' ziyaret · ' + num(state.matches.length) + ' maç · ' +
        new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' }).format(new Date()) + ' itibarıyla');
      if (!state.visits.length && !state.matches.length) {
        return Promise.all([countAll('visits'), countAll('matches')]).then(function (c) {
          if (seq !== state.loadSeq) return;
          if (c[0] + c[1] === 0) {
            showNotice('Hiç veri görünmüyor. Henüz canlı sitede oynanmamış olabilir — ya da bu hesap yönetici listesinde değil (admins tablosu). ' +
              'Supabase SQL Editor\'de: insert into public.admins (email) values (\'' + (session && session.email || 'e-postan') + '\');', 'warn');
          } else {
            showNotice('Seçili tarih aralığında veri yok. Daha geniş bir aralık seç (ör. "Tümü").', 'info');
          }
        }).catch(function () { /* yok say */ });
      }
    }).catch(function (e) {
      if (seq !== state.loadSeq) return;
      setStatus('');
      if (e && e.code === 'auth') return;
      showNotice((e && e.message) || 'Veriler yüklenemedi.', 'error');
    }).then(function () {
      if (seq === state.loadSeq) { state.loading = false; document.body.classList.remove('is-loading'); }
    });
  }

  // ------------------------------------------------------------------ toplama
  function newPlayer(id) {
    return {
      visitor_id: id, name: '', nameAt: '', names: {},
      duration: 0, visitCount: 0, matchCount: 0, wins: 0, losses: 0, draws: 0, left: 0,
      scoreSum: 0, scoreMax: 0, kills: 0, deaths: 0, pearls: 0, damage: 0,
      chars: {}, topChar: '', first: '', last: ''
    };
  }
  function touchPlayer(p, name, at) {
    if (name) {
      p.names[name] = true;
      if (!p.nameAt || at > p.nameAt) { p.name = name; p.nameAt = at; }
    }
    if (at) {
      if (!p.first || at < p.first) p.first = at;
      if (!p.last || at > p.last) p.last = at;
    }
  }
  function aggregate() {
    var by = {}, list = [], i, p;
    function get(id) { if (!by[id]) { by[id] = newPlayer(id); list.push(by[id]); } return by[id]; }
    for (i = 0; i < state.visits.length; i++) {
      var v = state.visits[i]; p = get(v.visitor_id);
      p.visitCount++; p.duration += v.duration_sec || 0;
      touchPlayer(p, v.player_name, v.started_at);
      if (v.last_seen && v.last_seen > p.last) p.last = v.last_seen;
    }
    for (i = 0; i < state.matches.length; i++) {
      var m = state.matches[i]; p = get(m.visitor_id);
      p.matchCount++;
      if (m.result === 'win') p.wins++; else if (m.result === 'lose') p.losses++; else if (m.result === 'draw') p.draws++; else p.left++;
      p.scoreSum += m.score || 0; if ((m.score || 0) > p.scoreMax) p.scoreMax = m.score || 0;
      p.kills += m.kills || 0; p.deaths += m.deaths || 0; p.pearls += m.pearls || 0; p.damage += m.damage || 0;
      p.chars[m.char_id] = (p.chars[m.char_id] || 0) + 1;
      if (m.boosted === true) p.boosted = (p.boosted || 0) + 1;
      touchPlayer(p, m.player_name, m.created_at);
    }
    for (i = 0; i < list.length; i++) {
      p = list[i];
      var best = '', bn = 0;
      for (var c in p.chars) if (p.chars[c] > bn) { bn = p.chars[c]; best = c; }
      p.topChar = best;
      p.scoreAvg = p.matchCount ? p.scoreSum / p.matchCount : 0;
      p.aliases = Object.keys(p.names).filter(function (n) { return n !== p.name; });
      if (!p.name) p.name = 'Misafir';
    }
    state.players = list; state.playersById = by;
  }

  function matchesSearch(name, extra) {
    if (!state.search) return true;
    var q = lower(state.search);
    if (lower(name).indexOf(q) >= 0) return true;
    if (extra) for (var i = 0; i < extra.length; i++) if (lower(extra[i]).indexOf(q) >= 0) return true;
    return false;
  }

  // ------------------------------------------------------------------ özet
  function kpi(container, label, value, sub) {
    var t = el('div', 'kpi');
    t.appendChild(el('div', 'kpi-label', label));
    t.appendChild(el('div', 'kpi-value', value));
    if (sub) { var se = el('div', 'kpi-sub', sub); se.title = sub; t.appendChild(se); }
    container.appendChild(t);
  }

  function filteredVisits() { return state.visits.filter(function (v) { return matchesSearch(v.player_name, (state.playersById[v.visitor_id] || {}).aliases); }); }
  function filteredMatches() { return state.matches.filter(function (m) { return matchesSearch(m.player_name, (state.playersById[m.visitor_id] || {}).aliases); }); }

  function renderOverview() {
    var V = filteredVisits(), M = filteredMatches();
    var ids = {}, nIds = 0, dur = 0, mdur = 0, w = 0, l = 0, d = 0, left = 0, i;
    for (i = 0; i < V.length; i++) { if (!ids[V[i].visitor_id]) { ids[V[i].visitor_id] = 1; nIds++; } dur += V[i].duration_sec || 0; }
    for (i = 0; i < M.length; i++) {
      var m = M[i];
      if (!ids[m.visitor_id]) { ids[m.visitor_id] = 1; nIds++; }
      mdur += m.duration_sec || 0;
      if (m.result === 'win') w++; else if (m.result === 'lose') l++; else if (m.result === 'draw') d++; else left++;
    }
    var k = $('kpis'); clear(k);
    kpi(k, 'Tekil oyuncu', num(nIds), rangeLabel());
    kpi(k, 'Toplam ziyaret', num(V.length), V.length ? 'oyuncu başına ' + num1(V.length / Math.max(1, nIds)) : '');
    kpi(k, 'Toplam oynama süresi', fmtDur(dur, false), V.length ? 'ortalama oturum ' + fmtDur(dur / V.length) : '');
    kpi(k, 'Toplam maç', num(M.length), M.length ? num(w) + ' G · ' + num(l) + ' M · ' + num(d) + ' B · ' + num(left) + ' ayrıldı' : '');
    kpi(k, 'Ortalama maç süresi', M.length ? fmtDur(mdur / M.length) : '–', M.length ? 'toplam ' + fmtDur(mdur, false) : '');
    kpi(k, 'Galibiyet oranı', pct(w, M.length), M.length ? 'tüm maçlar içinde' : '');

    renderDaily(V, M);
    renderCharBars(M);
    renderSplit($('mode-split'), [
      { label: 'Tek oyuncu', n: M.filter(function (x) { return x.mode === 'single'; }).length, cls: 'sw-1' },
      { label: 'Çok oyunculu', n: M.filter(function (x) { return x.mode !== 'single'; }).length, cls: 'sw-2' }
    ], 'maç');
    var dev = { mobile: 0, tablet: 0, desktop: 0, other: 0 };
    V.forEach(function (v) { dev[DEVICE_NAMES[v.device] ? v.device : 'other']++; });
    renderSplit($('device-split'), [
      { label: 'Bilgisayar', n: dev.desktop, cls: 'sw-1' },
      { label: 'Telefon', n: dev.mobile, cls: 'sw-2' },
      { label: 'Tablet', n: dev.tablet, cls: 'sw-3' }
    ].concat(dev.other ? [{ label: 'Bilinmiyor', n: dev.other, cls: 'sw-n' }] : []), 'ziyaret');
  }

  function renderSplit(box, parts, unit) {
    clear(box);
    var total = parts.reduce(function (s, p) { return s + p.n; }, 0);
    if (!total) { box.appendChild(el('p', 'empty', 'Veri yok')); return; }
    var bar = el('div', 'stack');
    parts.forEach(function (p) {
      if (!p.n) return;
      var seg = el('div', 'stack-seg ' + p.cls);
      seg.style.flexGrow = String(p.n);
      seg.setAttribute('aria-hidden', 'true');
      bindTip(seg, function () { return p.label + ': ' + num(p.n) + ' ' + unit + ' (' + pct(p.n, total) + ')'; });
      bar.appendChild(seg);
    });
    box.appendChild(bar);
    var lg = el('div', 'split-legend');
    parts.forEach(function (p) {
      var it = el('div', 'split-item');
      it.appendChild(el('i', 'sw ' + p.cls));
      it.appendChild(el('span', 'split-label', p.label));
      it.appendChild(el('b', 'split-val', num(p.n)));
      it.appendChild(el('span', 'split-pct', pct(p.n, total)));
      lg.appendChild(it);
    });
    box.appendChild(lg);
  }

  function renderCharBars(M) {
    var box = $('char-bars'); clear(box);
    var by = {};
    M.forEach(function (m) {
      var c = by[m.char_id] || (by[m.char_id] = { id: m.char_id, n: 0, w: 0 });
      c.n++; if (m.result === 'win') c.w++;
    });
    var list = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.n - a.n; });
    if (!list.length) { box.appendChild(el('p', 'empty', 'Henüz maç yok')); return; }
    var max = list[0].n;
    list.forEach(function (c) {
      var row = el('div', 'hbar');
      row.appendChild(el('span', 'hbar-label', charName(c.id)));
      var track = el('div', 'hbar-track');
      var fill = el('div', 'hbar-fill');
      fill.style.width = Math.max(2, c.n * 100 / max) + '%';
      track.appendChild(fill);
      row.appendChild(track);
      row.appendChild(el('span', 'hbar-val', num(c.n)));
      row.appendChild(el('span', 'hbar-sub', pct(c.w, c.n)));
      bindTip(row, function () { return charName(c.id) + ': ' + num(c.n) + ' maç, ' + num(c.w) + ' galibiyet (' + pct(c.w, c.n) + ')'; });
      box.appendChild(row);
    });
  }

  function dayKey(iso) { var d = new Date(iso); return isNaN(d) ? null : ymd(d); }

  function renderDaily(V, M) {
    var box = $('daily-chart'); clear(box);
    var start = state.from, end = state.to || startOfDay(new Date());
    if (!start) {
      var min = null;
      V.forEach(function (v) { if (!min || v.started_at < min) min = v.started_at; });
      M.forEach(function (m) { if (!min || m.created_at < min) min = m.created_at; });
      start = min ? startOfDay(new Date(min)) : addDays(end, -6);
    }
    var days = Math.round((end - start) / 86400000) + 1;
    if (days < 1) days = 1;
    var weekly = days > 92;
    var buckets = [], idx = {};
    function bucketStart(d) {
      if (!weekly) return startOfDay(d);
      var s = startOfDay(d), wd = (s.getDay() + 6) % 7;   // pazartesi başlangıç
      return addDays(s, -wd);
    }
    for (var d = bucketStart(start); d <= end; d = addDays(d, weekly ? 7 : 1)) {
      var key = ymd(d);
      idx[key] = buckets.length;
      buckets.push({ date: d, key: key, ids: {}, players: 0, matches: 0 });
    }
    function put(iso, vid, isMatch) {
      var dd = new Date(iso); if (isNaN(dd)) return;
      var b = buckets[idx[ymd(bucketStart(dd))]]; if (!b) return;
      if (!b.ids[vid]) { b.ids[vid] = 1; b.players++; }
      if (isMatch) b.matches++;
    }
    V.forEach(function (v) { put(v.started_at, v.visitor_id, false); });
    M.forEach(function (m) { put(m.created_at, m.visitor_id, true); });
    $('daily-title').textContent = weekly ? 'Haftalık etkinlik' : 'Günlük etkinlik';

    var max = 0;
    buckets.forEach(function (b) { max = Math.max(max, b.players, b.matches); });
    if (!max) { box.appendChild(el('p', 'empty', 'Bu aralıkta etkinlik yok')); return; }
    var nice = niceMax(max), ticks = 4;
    var W = Math.max(280, Math.round(box.clientWidth || 1000)), H = window.innerWidth < 640 ? 200 : 260, padL = 44, padR = 8, padT = 12, padB = 30;
    var pw = W - padL - padR, ph = H - padT - padB;
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart-svg', role: 'img', 'aria-label': 'Günlük tekil oyuncu ve maç sayıları' });
    svg.style.height = H + 'px';
    for (var t = 0; t <= ticks; t++) {
      var val = nice * t / ticks, y = padT + ph - ph * t / ticks;
      svg.appendChild(svgEl('line', { x1: padL, x2: W - padR, y1: y, y2: y, class: t ? 'grid' : 'axis' }));
      var tx = svgEl('text', { x: padL - 8, y: y + 4, class: 'tick', 'text-anchor': 'end' });
      tx.textContent = num(val);
      svg.appendChild(tx);
    }
    var n = buckets.length, slot = pw / n;
    var gap = Math.min(2, slot * 0.06);
    var barW = Math.max(1, Math.min(22, (slot * 0.78 - gap) / 2));
    var labelEvery = Math.ceil(n / Math.max(1, Math.floor(pw / 70)));
    buckets.forEach(function (b, i) {
      var cx = padL + slot * i + slot / 2;
      [['players', 's1', -1], ['matches', 's2', 1]].forEach(function (sr) {
        var v = b[sr[0]]; if (!v) return;
        var h = Math.max(1.5, ph * v / nice);
        var x = sr[2] < 0 ? cx - gap / 2 - barW : cx + gap / 2;
        svg.appendChild(svgEl('path', { d: roundTopRect(x, padT + ph - h, barW, h, Math.min(4, barW / 2)), class: 'bar ' + sr[1] }));
      });
      var hit = svgEl('rect', { x: padL + slot * i, y: padT, width: slot, height: ph, class: 'hit' });
      bindTip(hit, function () {
        var lab = weekly ? dshort.format(b.date) + ' haftası' : new Intl.DateTimeFormat('tr-TR', { weekday: 'short', day: 'numeric', month: 'long' }).format(b.date);
        return lab + '\nTekil oyuncu: ' + num(b.players) + '\nMaç: ' + num(b.matches);
      });
      svg.appendChild(hit);
      if (i % labelEvery === 0) {
        var lt = svgEl('text', { x: cx, y: H - 10, class: 'tick', 'text-anchor': 'middle' });
        lt.textContent = dshort.format(b.date);
        svg.appendChild(lt);
      }
    });
    box.appendChild(svg);
  }
  function niceMax(v) {
    var p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p;
    var n = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
    var r = n * p;
    if (r < 4) r = 4;
    return r;
  }
  function roundTopRect(x, y, w, h, r) {
    r = Math.min(r, h);
    return 'M' + x + ',' + (y + h) + 'V' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y +
      'H' + (x + w - r) + 'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + r) + 'V' + (y + h) + 'Z';
  }

  // ------------------------------------------------------------------ ipucu
  var tipEl = null;
  function bindTip(node, textFn) {
    function show(e) {
      tipEl = tipEl || $('tooltip');
      tipEl.textContent = textFn();
      tipEl.hidden = false;
      move(e);
    }
    function move(e) {
      if (!tipEl || tipEl.hidden) return;
      var pt = e.touches ? e.touches[0] : e;
      var x = pt.clientX + 14, y = pt.clientY + 14;
      var r = tipEl.getBoundingClientRect();
      if (x + r.width > window.innerWidth - 8) x = pt.clientX - r.width - 14;
      if (y + r.height > window.innerHeight - 8) y = pt.clientY - r.height - 14;
      tipEl.style.transform = 'translate(' + Math.max(4, x) + 'px,' + Math.max(4, y) + 'px)';
    }
    function hide() { if (tipEl) tipEl.hidden = true; }
    node.addEventListener('pointerenter', show);
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerleave', hide);
    node.addEventListener('pointerdown', show);
  }

  // ------------------------------------------------------------------ tablolar
  var selections = { matches: new Set(), visits: new Set() };
  var tables = {};

  function resultCell(r) { var s = el('span', 'pill pill-' + (r || 'left'), RESULT_NAMES[r] || r || '–'); return s; }
  // Gizli hile kodu açıkken oynanan maç (supabase/cheats.sql → boosted; sütun yoksa hiç görünmez)
  function cheatBadge() { var b = el('span', 'pill pill-cheat', 'hileli'); b.title = 'Gizli hile kodu açıkken oynandı (can/hasar çarpanı)'; return b; }
  function matchResultCell(m) {
    var r = resultCell(m.result);
    if (m.boosted !== true) return r;
    var w = el('span', 'result-cell'); w.appendChild(r); w.appendChild(cheatBadge()); return w;
  }
  function teamCell(t) { if (!t) return el('span', 'muted', '–'); var s = el('span', 'team team-' + t); s.appendChild(el('i', 'dot')); s.appendChild(document.createTextNode(TEAM_NAMES[t] || t)); return s; }
  function scoreLine(m) {
    if (m.blue_score == null && m.red_score == null) return null;
    return (m.blue_score == null ? '–' : m.blue_score) + ' – ' + (m.red_score == null ? '–' : m.red_score);
  }
  function scoreCell(m) {
    var s = scoreLine(m); if (s == null) return el('span', 'muted', '–');
    var w = el('span', 'score');
    w.appendChild(el('b', 'sc-blue', m.blue_score == null ? '–' : m.blue_score));
    w.appendChild(document.createTextNode(' – '));
    w.appendChild(el('b', 'sc-red', m.red_score == null ? '–' : m.red_score));
    return w;
  }

  var MATCH_COLS = [
    { key: 'created_at', label: 'Tarih', val: function (m) { return m.created_at; }, fmt: function (m) { return fmtDT(m.created_at); }, sticky: true, nowrap: true },
    { key: 'player_name', label: 'Oyuncu', val: function (m) { return m.player_name; }, str: true, cls: 'name-cell' },
    { key: 'mode', label: 'Mod', val: function (m) { return MODE_NAMES[m.mode] || m.mode; }, str: true },
    { key: 'char_id', label: 'Karakter', val: function (m) { return charName(m.char_id); }, str: true },
    { key: 'team', label: 'Takım', val: function (m) { return TEAM_NAMES[m.team] || ''; }, str: true, node: function (m) { return teamCell(m.team); } },
    { key: 'result', label: 'Sonuç', val: function (m) { return RESULT_NAMES[m.result] || m.result; }, str: true, node: matchResultCell },
    { key: 'teamscore', label: 'Skor (M–K)', val: function (m) { return (m.blue_score || 0) - (m.red_score || 0); }, csv: function (m) { return scoreLine(m) || ''; }, node: scoreCell, num: true },
    { key: 'kd', label: 'Ö / Ö', title: 'Öldürme / Ölüm', val: function (m) { return (m.kills || 0) - (m.deaths || 0) * 0.001; }, fmt: function (m) { return (m.kills || 0) + ' / ' + (m.deaths || 0); }, num: true },
    { key: 'pearls', label: 'İnci', val: function (m) { return m.pearls || 0; }, fmt: function (m) { return num(m.pearls); }, num: true },
    { key: 'damage', label: 'Hasar', val: function (m) { return m.damage || 0; }, fmt: function (m) { return num(m.damage); }, num: true },
    { key: 'score', label: 'Puan', val: function (m) { return m.score || 0; }, fmt: function (m) { return num(m.score); }, num: true, strong: true },
    { key: 'duration_sec', label: 'Süre', val: function (m) { return m.duration_sec || 0; }, fmt: function (m) { return fmtDur(m.duration_sec); }, num: true, nowrap: true }
  ];
  var VISIT_COLS = [
    { key: 'started_at', label: 'Başlangıç', val: function (v) { return v.started_at; }, fmt: function (v) { return fmtDT(v.started_at); }, sticky: true, nowrap: true },
    { key: 'player_name', label: 'Oyuncu', val: function (v) { return v.player_name; }, str: true, cls: 'name-cell' },
    { key: 'duration_sec', label: 'Süre', val: function (v) { return v.duration_sec || 0; }, fmt: function (v) { return fmtDur(v.duration_sec); }, num: true, nowrap: true },
    { key: 'device', label: 'Cihaz', val: function (v) { return DEVICE_NAMES[v.device] || v.device || ''; }, str: true },
    { key: 'browser', label: 'Tarayıcı', val: function (v) { return v.browser || ''; }, str: true },
    { key: 'lang', label: 'Dil', val: function (v) { return v.lang || ''; }, str: true },
    { key: 'app_version', label: 'Sürüm', val: function (v) { return v.app_version || ''; }, str: true },
    { key: 'last_seen', label: 'Son sinyal', val: function (v) { return v.last_seen; }, fmt: function (v) { return fmtDT(v.last_seen); }, nowrap: true }
  ];
  var PLAYER_COLS = [
    { key: 'name', label: 'Oyuncu', val: function (p) { return p.name; }, str: true, sticky: true, cls: 'name-cell',
      node: function (p) {
        var w = el('span', 'player-cell');
        w.appendChild(el('span', 'player-name', p.name));
        if (p.aliases.length) w.appendChild(el('span', 'player-alias', '+' + p.aliases.length + ' ad'));
        return w;
      }, csv: function (p) { return p.name; } },
    { key: 'duration', label: 'Toplam süre', val: function (p) { return p.duration; }, fmt: function (p) { return fmtDur(p.duration, false); }, num: true, nowrap: true },
    { key: 'visitCount', label: 'Ziyaret', val: function (p) { return p.visitCount; }, fmt: function (p) { return num(p.visitCount); }, num: true },
    { key: 'matchCount', label: 'Maç', val: function (p) { return p.matchCount; }, fmt: function (p) { return num(p.matchCount); }, num: true },
    { key: 'gmb', label: 'G / M / B', val: function (p) { return p.matchCount ? p.wins / p.matchCount : -1; }, fmt: function (p) { return p.wins + ' / ' + p.losses + ' / ' + p.draws; }, num: true, nowrap: true },
    { key: 'scoreSum', label: 'Toplam puan', val: function (p) { return p.scoreSum; }, fmt: function (p) { return num(p.scoreSum); }, num: true, strong: true },
    { key: 'scoreAvg', label: 'Ort. puan', val: function (p) { return p.scoreAvg; }, fmt: function (p) { return p.matchCount ? num(p.scoreAvg) : '–'; }, num: true },
    { key: 'scoreMax', label: 'En yüksek', val: function (p) { return p.scoreMax; }, fmt: function (p) { return p.matchCount ? num(p.scoreMax) : '–'; }, num: true },
    { key: 'kd', label: 'Öldürme / Ölüm', val: function (p) { return p.deaths ? p.kills / p.deaths : p.kills; }, fmt: function (p) { return num(p.kills) + ' / ' + num(p.deaths); }, num: true, nowrap: true },
    { key: 'topChar', label: 'En çok karakter', val: function (p) { return p.topChar ? charName(p.topChar) : ''; }, fmt: function (p) { return p.topChar ? charName(p.topChar) : '–'; }, str: true },
    { key: 'first', label: 'İlk görülme', val: function (p) { return p.first; }, fmt: function (p) { return fmtDT(p.first); }, nowrap: true },
    { key: 'last', label: 'Son görülme', val: function (p) { return p.last; }, fmt: function (p) { return fmtDT(p.last); }, nowrap: true }
  ];

  function makeTable(name, opts) {
    var t = {
      name: name, cols: opts.cols, wrap: $(opts.wrap), pager: $(opts.pager), rowsFn: opts.rows,
      sortKey: opts.sortKey, sortDir: opts.sortDir || -1, page: 0, selectable: !!opts.selectable,
      onRow: opts.onRow || null, rows: [], filename: opts.filename
    };
    tables[name] = t;
    return t;
  }

  function sortRows(t, rows) {
    var col = null;
    for (var i = 0; i < t.cols.length; i++) if (t.cols[i].key === t.sortKey) col = t.cols[i];
    if (!col) return rows;
    var dir = t.sortDir;
    return rows.slice().sort(function (a, b) {
      var va = col.val(a), vb = col.val(b), r;
      if (col.str) r = cmpStr(va, vb);
      else if (typeof va === 'number' || typeof vb === 'number') r = (va || 0) - (vb || 0);
      else r = String(va || '') < String(vb || '') ? -1 : String(va || '') > String(vb || '') ? 1 : 0;
      return r * dir;
    });
  }

  function renderTable(t) {
    t.rows = sortRows(t, t.rowsFn());
    var pages = Math.max(1, Math.ceil(t.rows.length / PAGE_SIZE));
    if (t.page >= pages) t.page = pages - 1;
    var slice = t.rows.slice(t.page * PAGE_SIZE, (t.page + 1) * PAGE_SIZE);
    var sel = selections[t.name];
    clear(t.wrap);
    if (!t.rows.length) {
      t.wrap.appendChild(el('p', 'empty empty-table', state.search ? 'Aramayla eşleşen kayıt yok.' : 'Bu aralıkta kayıt yok.'));
      clear(t.pager);
      updateSelButtons();
      return;
    }
    var table = el('table', 'data-table' + (t.selectable ? ' has-check' : ''));
    var thead = el('thead'), hr = el('tr');
    if (t.selectable) {
      var thc = el('th', 'check-col sticky-0');
      var all = el('input'); all.type = 'checkbox'; all.setAttribute('aria-label', 'Bu sayfadakilerin hepsini seç');
      var allOn = slice.length > 0 && slice.every(function (r) { return sel.has(r.id); });
      all.checked = allOn;
      all.indeterminate = !allOn && slice.some(function (r) { return sel.has(r.id); });
      all.addEventListener('change', function () {
        slice.forEach(function (r) { if (all.checked) sel.add(r.id); else sel.delete(r.id); });
        renderTable(t);
      });
      thc.appendChild(all); hr.appendChild(thc);
    }
    t.cols.forEach(function (c) {
      var th = el('th', (c.num ? 'num ' : '') + (c.sticky ? (t.selectable ? 'sticky-1' : 'sticky-0') : ''));
      var b = el('button', 'sort-btn', c.label);
      b.type = 'button';
      if (c.title) b.title = c.title;
      var active = t.sortKey === c.key;
      th.setAttribute('aria-sort', active ? (t.sortDir > 0 ? 'ascending' : 'descending') : 'none');
      b.appendChild(el('span', 'sort-ind', active ? (t.sortDir > 0 ? '▲' : '▼') : ''));
      b.addEventListener('click', function () {
        if (t.sortKey === c.key) t.sortDir = -t.sortDir;
        else { t.sortKey = c.key; t.sortDir = c.str ? 1 : -1; }
        t.page = 0;
        renderTable(t);
      });
      th.appendChild(b); hr.appendChild(th);
    });
    thead.appendChild(hr); table.appendChild(thead);
    var tbody = el('tbody');
    slice.forEach(function (r) {
      var tr = el('tr');
      if (t.selectable) {
        var td0 = el('td', 'check-col sticky-0');
        var cb = el('input'); cb.type = 'checkbox'; cb.checked = sel.has(r.id);
        cb.setAttribute('aria-label', 'Satırı seç');
        cb.addEventListener('change', function () {
          if (cb.checked) sel.add(r.id); else sel.delete(r.id);
          tr.classList.toggle('selected', cb.checked);
          renderTableHeadCheck(t, table, slice);
          updateSelButtons();
        });
        cb.addEventListener('click', function (e) { e.stopPropagation(); });
        td0.addEventListener('click', function (e) { if (e.target === td0) cb.click(); });
        td0.appendChild(cb); tr.appendChild(td0);
        if (cb.checked) tr.classList.add('selected');
      }
      t.cols.forEach(function (c) {
        var td = el('td', [c.num ? 'num' : '', c.sticky ? (t.selectable ? 'sticky-1' : 'sticky-0') : '', c.nowrap ? 'nowrap' : '', c.strong ? 'strong' : '', c.cls || ''].join(' ').trim());
        if (c.node) td.appendChild(c.node(r));
        else td.textContent = c.fmt ? c.fmt(r) : (c.val(r) == null || c.val(r) === '' ? '–' : String(c.val(r)));
        tr.appendChild(td);
      });
      if (t.onRow) {
        tr.classList.add('clickable');
        tr.tabIndex = 0;
        tr.addEventListener('click', function () { t.onRow(r); });
        tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t.onRow(r); } });
      }
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    t.wrap.appendChild(table);
    renderPager(t, pages);
    updateSelButtons();
  }

  function renderTableHeadCheck(t, table, slice) {
    var all = table.querySelector('thead input[type=checkbox]');
    if (!all) return;
    var sel = selections[t.name];
    var on = slice.every(function (r) { return sel.has(r.id); });
    all.checked = on;
    all.indeterminate = !on && slice.some(function (r) { return sel.has(r.id); });
  }

  function renderPager(t, pages) {
    clear(t.pager);
    var from = t.page * PAGE_SIZE + 1, to = Math.min(t.rows.length, (t.page + 1) * PAGE_SIZE);
    t.pager.appendChild(el('span', 'pager-info', num(from) + '–' + num(to) + ' / ' + num(t.rows.length)));
    if (pages <= 1) return;
    var prev = el('button', 'btn btn-secondary', 'Önceki'); prev.type = 'button'; prev.disabled = t.page === 0;
    var next = el('button', 'btn btn-secondary', 'Sonraki'); next.type = 'button'; next.disabled = t.page >= pages - 1;
    var pg = el('span', 'pager-page', (t.page + 1) + ' / ' + pages);
    prev.addEventListener('click', function () { t.page--; renderTable(t); t.wrap.scrollIntoView({ block: 'nearest' }); });
    next.addEventListener('click', function () { t.page++; renderTable(t); t.wrap.scrollIntoView({ block: 'nearest' }); });
    t.pager.appendChild(prev); t.pager.appendChild(pg); t.pager.appendChild(next);
  }

  function updateSelButtons() {
    ['matches', 'visits'].forEach(function (n) {
      var b = document.querySelector('[data-del-selected="' + n + '"]');
      if (!b) return;
      var c = selections[n].size;
      b.disabled = c === 0;
      b.textContent = c ? 'Seçilenleri sil (' + num(c) + ')' : 'Seçilenleri sil';
    });
  }

  // ------------------------------------------------------------------ CSV
  function csvCell(v, isText) {
    var s = v == null ? '' : String(v);
    if (isText && /^[=+\-@\t\r]/.test(s)) s = "'" + s;          // CSV/formül enjeksiyonuna karşı
    if (/[";\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function exportCsv(name) {
    var t = tables[name]; if (!t) return;
    var rows = sortRows(t, t.rowsFn());
    var cols = t.cols.slice();
    var lines = [cols.map(function (c) { return csvCell(c.title || c.label); }).join(';')];
    rows.forEach(function (r) {
      lines.push(cols.map(function (c) {
        var v = c.csv ? c.csv(r) : c.fmt ? c.fmt(r) : c.val(r);
        return csvCell(v, true);
      }).join(';'));
    });
    if (name === 'matches' || name === 'player-matches') {
      lines[0] += ';Hileli';
      rows.forEach(function (r, i) { lines[i + 1] += ';' + csvCell(r.boosted === true ? 'Evet' : ''); });
    }
    if (name === 'players') {
      lines[0] += ';Ziyaretçi kimliği;Diğer adlar';
      rows.forEach(function (r, i) { lines[i + 1] += ';' + csvCell(r.visitor_id) + ';' + csvCell(r.aliases.join(', '), true); });
    }
    var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    var url = URL.createObjectURL(blob);
    a.href = url;
    a.download = 'derin-arena-' + (t.filename || name) + '-' + ymd(new Date()) + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
    toast(num(rows.length) + ' satır CSV olarak indirildi.');
  }

  // ------------------------------------------------------------------ oyuncu ayrıntısı
  var drawerPlayer = null;
  function openPlayer(p) {
    drawerPlayer = p;
    $('drawer-title').textContent = p.name;
    var sub = 'Kimlik: ' + p.visitor_id.slice(0, 8) + '…';
    if (p.aliases.length) sub += ' · Diğer adlar: ' + p.aliases.join(', ');
    var ds = $('drawer-sub'); ds.textContent = sub;
    if (p.boosted) { ds.appendChild(document.createTextNode(' ')); var cb = cheatBadge(); cb.textContent = 'hileli · ' + p.boosted + ' maç'; ds.appendChild(cb); }
    var k = $('drawer-kpis'); clear(k);
    kpi(k, 'Toplam süre', fmtDur(p.duration, false), num(p.visitCount) + ' ziyaret');
    kpi(k, 'Maç', num(p.matchCount), p.wins + ' G · ' + p.losses + ' M · ' + p.draws + ' B');
    kpi(k, 'Toplam puan', num(p.scoreSum), p.matchCount ? 'ort. ' + num(p.scoreAvg) + ' · en yüksek ' + num(p.scoreMax) : '');
    kpi(k, 'Öldürme / Ölüm', num(p.kills) + ' / ' + num(p.deaths), p.topChar ? 'favori: ' + charName(p.topChar) : '');
    tables['player-matches'].page = 0;
    renderTable(tables['player-matches']);
    $('drawer').hidden = false;
    document.body.classList.add('no-scroll');
    setTimeout(function () { var b = document.querySelector('#drawer .icon-btn'); if (b) b.focus(); }, 30);
  }
  function closeDrawer() {
    $('drawer').hidden = true;
    document.body.classList.remove('no-scroll');
    drawerPlayer = null;
  }

  // ------------------------------------------------------------------ modal / toast / uyarı
  var modalResolve = null;
  function confirmModal(o) {
    return new Promise(function (resolve) {
      modalResolve = resolve;
      $('modal-title').textContent = o.title;
      $('modal-text').textContent = o.text;
      $('modal-ok').textContent = o.ok || 'Sil';
      var tw = $('modal-type-wrap'), ti = $('modal-type');
      if (o.typeWord) {
        tw.hidden = false;
        $('modal-type-label').textContent = 'Onaylamak için "' + o.typeWord + '" yaz';
        ti.value = '';
        $('modal-ok').disabled = true;
        ti.oninput = function () {
          $('modal-ok').disabled = ti.value.trim().toLocaleUpperCase('tr') !== o.typeWord;
        };
      } else {
        tw.hidden = true; ti.oninput = null;
        $('modal-ok').disabled = false;
      }
      $('modal').hidden = false;
      setTimeout(function () { (o.typeWord ? ti : $('modal-cancel')).focus(); }, 30);
    });
  }
  function closeModal(ok) {
    $('modal').hidden = true;
    var r = modalResolve; modalResolve = null;
    if (r) r(!!ok);
  }

  var toastTimer = 0;
  function toast(msg, kind) {
    var t = $('toast');
    t.textContent = msg;
    t.className = 'toast' + (kind ? ' toast-' + kind : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 4500);
  }
  function showNotice(msg, kind) {
    var n = $('notice');
    n.textContent = msg;
    n.className = 'notice notice-' + (kind || 'info');
    n.hidden = false;
  }
  function hideNotice() { $('notice').hidden = true; }

  // ------------------------------------------------------------------ silme
  var busy = false;
  function runDelete(label, fn) {
    if (busy) return Promise.resolve();
    busy = true;
    document.body.classList.add('is-loading');
    setStatus('Siliniyor…');
    return fn().then(function (c) {
      toast(label + ': ' + num(c.m) + ' maç, ' + num(c.v) + ' ziyaret silindi.', 'ok');
    }).catch(function (e) {
      if (e && e.code === 'auth') return;
      toast('Silinemedi: ' + ((e && e.message) || 'bilinmeyen hata'), 'error');
    }).then(function () {
      busy = false;
      document.body.classList.remove('is-loading');
      return loadData();
    });
  }
  // Önce maçlar, sonra ziyaretler.
  function delBoth(mFilter, vFilter) {
    var out = { m: 0, v: 0 };
    return del('matches', mFilter).then(function (n) { out.m = n; return del('visits', vFilter); })
      .then(function (n) { out.v = n; return out; });
  }

  function onDeleteRange() {
    if (!state.from && !state.to) return onDeleteAll();
    var nm = state.matches.length, nv = state.visits.length;
    confirmModal({
      title: 'Aralıktaki veriler silinsin mi?',
      text: rangeLabel() + ' aralığındaki tüm kayıtlar kalıcı olarak silinecek (yaklaşık ' + num(nm) + ' maç, ' + num(nv) + ' ziyaret). Bu işlem geri alınamaz.',
      ok: 'Aralığı sil'
    }).then(function (ok) {
      if (!ok) return;
      runDelete('Aralık silindi', function () { return delBoth(rangeFilter('created_at'), rangeFilter('started_at')); });
    });
  }
  function onDeleteAll() {
    confirmModal({
      title: 'Tüm veriler silinsin mi?',
      text: 'Veritabanındaki BÜTÜN maç ve ziyaret kayıtları kalıcı olarak silinecek. Bu işlem geri alınamaz.',
      ok: 'Hepsini sil', typeWord: 'SİL'
    }).then(function (ok) {
      if (!ok) return;
      var all = encodeURIComponent('1970-01-01T00:00:00Z');
      runDelete('Tüm veriler silindi', function () { return delBoth('created_at=gte.' + all, 'started_at=gte.' + all); });
    });
  }
  function onDeletePlayer() {
    var p = drawerPlayer; if (!p) return;
    if (!/^[0-9a-fA-F-]{1,64}$/.test(p.visitor_id)) return;
    confirmModal({
      title: '"' + p.name + '" silinsin mi?',
      text: 'Bu oyuncunun TÜM tarihlerdeki maç ve ziyaret kayıtları kalıcı olarak silinecek.',
      ok: 'Oyuncuyu sil'
    }).then(function (ok) {
      if (!ok) return;
      closeDrawer();
      var f = 'visitor_id=eq.' + p.visitor_id;
      runDelete('Oyuncu silindi', function () { return delBoth(f, f); });
    });
  }
  function onDeleteSelected(name) {
    var ids = Array.from(selections[name]);
    if (!ids.length) return;
    var what = name === 'matches' ? 'maç' : 'ziyaret';
    confirmModal({
      title: 'Seçili kayıtlar silinsin mi?',
      text: num(ids.length) + ' ' + what + ' kaydı kalıcı olarak silinecek.' + (name === 'visits' ? ' (Bu ziyaretlere ait maç kayıtları silinmez.)' : ''),
      ok: 'Seçilenleri sil'
    }).then(function (ok) {
      if (!ok) return;
      runDelete('Seçilenler silindi', function () {
        return delIds(name, ids).then(function (n) {
          selections[name].clear();
          return name === 'matches' ? { m: n, v: 0 } : { m: 0, v: n };
        });
      });
    });
  }

  // ------------------------------------------------------------------ görünümler
  function renderCounts() {
    var np = visiblePlayers().length, nm = filteredMatches().length, nv = filteredVisits().length;
    $('cnt-players').textContent = num(np);
    $('cnt-matches').textContent = num(nm);
    $('cnt-visits').textContent = num(nv);
  }
  function visiblePlayers() { return state.players.filter(function (p) { return matchesSearch(p.name, p.aliases); }); }

  function renderAll() {
    renderCounts();
    renderOverview();
    renderTable(tables.players);
    renderTable(tables.matches);
    renderTable(tables.visits);
    syncFilterUI();
  }

  function setTab(name) {
    state.tab = name;
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-tab') === name;
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
      tabs[i].tabIndex = on ? 0 : -1;
      $('tab-' + tabs[i].getAttribute('data-tab')).hidden = !on;
    }
    if (name === 'overview' && !$('view-app').hidden) renderOverview();
  }

  function showView(v) {
    $('view-setup').hidden = v !== 'setup';
    $('view-login').hidden = v !== 'login';
    $('view-app').hidden = v !== 'app';
  }

  function enterApp() {
    showView('app');
    $('user-email').textContent = session.email || '';
    if (!state.from && !state.to && state.preset !== 'all') applyPreset(state.preset);
    syncFilterUI();
    loadData();
  }

  function logout(msg) {
    var s = session;
    saveSession(null);
    if (s && s.access_token) {
      // sunucu tarafında da oturumu kapat (hata önemsiz)
      fetch(BASE + '/auth/v1/logout', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + s.access_token } }).catch(function () {});
    }
    state.visits = []; state.matches = []; state.players = []; state.playersById = {};
    state.loadSeq++;
    selections.matches.clear(); selections.visits.clear();
    closeDrawer();
    closeModal(false);
    showView('login');
    $('login-password').value = '';
    var er = $('login-error');
    if (msg) { er.textContent = msg; er.hidden = false; } else er.hidden = true;
    setTimeout(function () { $('login-email').focus(); }, 30);
  }

  // ------------------------------------------------------------------ olaylar
  function bind() {
    $('login-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var email = $('login-email').value.trim(), pw = $('login-password').value;
      var er = $('login-error');
      if (!email || !pw) { er.textContent = 'E-posta ve şifreyi gir.'; er.hidden = false; return; }
      var btn = $('login-submit');
      btn.disabled = true; btn.textContent = 'Giriş yapılıyor…';
      er.hidden = true;
      tokenRequest('password', { email: email, password: pw }).then(function (s) {
        saveSession(s);
        $('login-password').value = '';
        enterApp();
      }, function (err) {
        er.textContent = err.message; er.hidden = false;
      }).then(function () { btn.disabled = false; btn.textContent = 'Giriş yap'; });
    });
    $('btn-logout').addEventListener('click', function () { logout(); });
    $('btn-refresh').addEventListener('click', function () { loadData(); });

    var segs = document.querySelectorAll('.seg-btn');
    for (var i = 0; i < segs.length; i++) segs[i].addEventListener('click', function () {
      applyPreset(this.getAttribute('data-preset'));
      loadData();
    });
    function onDate() {
      var f = parseYmd($('date-from').value), t = parseYmd($('date-to').value);
      if (f && t && f > t) { var x = f; f = t; t = x; }
      state.from = f; state.to = t; state.preset = 'custom';
      syncFilterUI();
      loadData();
    }
    $('date-from').addEventListener('change', onDate);
    $('date-to').addEventListener('change', onDate);

    var sTimer = 0;
    $('search').addEventListener('input', function () {
      var v = this.value;
      clearTimeout(sTimer);
      sTimer = setTimeout(function () {
        state.search = v.trim();
        Object.keys(tables).forEach(function (k) { tables[k].page = 0; });
        renderCounts(); renderOverview();
        renderTable(tables.players); renderTable(tables.matches); renderTable(tables.visits);
      }, 150);
    });

    var tabs = document.querySelectorAll('.tab');
    for (var j = 0; j < tabs.length; j++) {
      tabs[j].addEventListener('click', function () { setTab(this.getAttribute('data-tab')); });
      tabs[j].addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        var list = Array.prototype.slice.call(document.querySelectorAll('.tab'));
        var k = list.indexOf(this) + (e.key === 'ArrowRight' ? 1 : -1);
        k = (k + list.length) % list.length;
        setTab(list[k].getAttribute('data-tab')); list[k].focus();
      });
    }

    document.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-csv],[data-del-selected],[data-close-drawer]') : null;
      if (!t) return;
      if (t.hasAttribute('data-csv')) exportCsv(t.getAttribute('data-csv'));
      else if (t.hasAttribute('data-del-selected')) onDeleteSelected(t.getAttribute('data-del-selected'));
      else if (t.hasAttribute('data-close-drawer')) closeDrawer();
    });
    $('btn-del-range').addEventListener('click', onDeleteRange);
    $('btn-del-all').addEventListener('click', onDeleteAll);
    $('btn-del-player').addEventListener('click', onDeletePlayer);
    $('modal-cancel').addEventListener('click', function () { closeModal(false); });
    $('modal-ok').addEventListener('click', function () { if (!$('modal-ok').disabled) closeModal(true); });
    $('modal-type').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !$('modal-ok').disabled) closeModal(true); });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!$('modal').hidden) closeModal(false);
      else if (!$('drawer').hidden) closeDrawer();
    });
    var rTimer = 0, lastW = window.innerWidth;
    window.addEventListener('resize', function () {
      clearTimeout(rTimer);
      rTimer = setTimeout(function () {
        if (window.innerWidth === lastW) return;
        lastW = window.innerWidth;
        if (state.tab === 'overview' && !$('view-app').hidden) renderOverview();
      }, 200);
    });
    // sekme tekrar görünür olunca token süresini kontrol et (uyku sonrası)
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && session) ensureToken().then(scheduleRefresh, function () {});
    });
  }

  // ------------------------------------------------------------------ başlat
  function init() {
    makeTable('players', { cols: PLAYER_COLS, wrap: 'tbl-players', pager: 'pg-players', rows: visiblePlayers, sortKey: 'last', sortDir: -1, onRow: openPlayer, filename: 'oyuncular' });
    makeTable('matches', { cols: MATCH_COLS, wrap: 'tbl-matches', pager: 'pg-matches', rows: filteredMatches, sortKey: 'created_at', sortDir: -1, selectable: true, filename: 'maclar' });
    makeTable('visits', { cols: VISIT_COLS, wrap: 'tbl-visits', pager: 'pg-visits', rows: filteredVisits, sortKey: 'started_at', sortDir: -1, selectable: true, filename: 'ziyaretler' });
    makeTable('player-matches', {
      cols: MATCH_COLS.filter(function (c) { return c.key !== 'player_name'; }),
      wrap: 'tbl-player-matches', pager: 'pg-player-matches', sortKey: 'created_at', sortDir: -1, filename: 'oyuncu-maclari',
      rows: function () { return drawerPlayer ? state.matches.filter(function (m) { return m.visitor_id === drawerPlayer.visitor_id; }) : []; }
    });
    bind();
    setTab('overview');
    if (!BASE || !KEY || !/^https?:\/\//i.test(BASE)) { showView('setup'); return; }
    applyPreset('30');
    session = loadSession();
    if (session) {
      ensureToken().then(function () { scheduleRefresh(); enterApp(); }, function () { /* logout gösterildi */ if (!session) return; logout(); });
    } else {
      showView('login');
      setTimeout(function () { $('login-email').focus(); }, 30);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
