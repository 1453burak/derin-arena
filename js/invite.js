/* Derin Arena — Davet linki (window.SeaInvite)
 * - Lobide "Davet Linki" (paylaş / kopyala) ve "WhatsApp" düğmeleri.
 * - Sayfa ?oda=123456 ile açılırsa: parametre adres çubuğundan silinir, çok oyunculu
 *   ekranı kod dolu ve "Arkadaşın seni ... odaya davet etti" bilgisiyle açılır;
 *   "Odaya Katıl" mevcut katılma akışını (Katıl düğmesi) çalıştırır.
 * Oda kanalı siteye özeldir: test sitesinin linki yalnızca test sitesinde çalışır.
 */
(function () {
  'use strict';

  var PARAM = 'oda';
  var CODE_RE = /^[0-9]{6}$/;
  var NAME_KEY = 'derinArena.name';

  function $(id) { return document.getElementById(id); }

  function toast(text) {
    try { if (window.SeaUI && SeaUI.showToast) SeaUI.showToast(text); } catch (e) { /* yoksay */ }
  }

  function netAvailable() {
    var N = window.SeaNet;
    try { return !!(N && typeof N.isAvailable === 'function' && N.isAvailable()); } catch (e) { return false; }
  }

  // Sayfanın sorgu/çapa içermeyen adresi
  function baseUrl() {
    var href = String(location.href || '');
    return href.split('#')[0].split('?')[0];
  }

  function linkFor(code) {
    code = String(code == null ? '' : code).replace(/\D/g, '');
    if (!CODE_RE.test(code)) return '';
    return baseUrl() + '?' + PARAM + '=' + code;
  }

  function shareText(code) {
    return "Derin Arena'da odama gel! Kod: " + code;
  }

  function whatsappUrl(code) {
    return 'https://wa.me/?text=' + encodeURIComponent(shareText(code) + ' ' + linkFor(code));
  }

  // ---------------- Gelen davet ----------------
  var pendingCode = null;

  function readParam() {
    var raw = null;
    try {
      if (typeof URLSearchParams === 'function') raw = new URLSearchParams(location.search).get(PARAM);
      else {
        var m = /[?&]oda=([^&#]*)/.exec(location.search);
        raw = m ? decodeURIComponent(m[1]) : null;
      }
    } catch (e) { raw = null; }
    if (raw == null) return { present: false, code: null };
    raw = String(raw).trim();
    return { present: true, code: CODE_RE.test(raw) ? raw : null };
  }

  // ?oda=... parametresini adres çubuğundan sil (diğer parametreler kalır)
  function stripParam() {
    try {
      if (!window.history || typeof history.replaceState !== 'function') return;
      var search = '';
      if (typeof URLSearchParams === 'function') {
        var p = new URLSearchParams(location.search);
        p.delete(PARAM);
        search = p.toString();
      } else {
        search = location.search.replace(/^\?/, '').split('&').filter(function (kv) {
          return kv && kv.split('=')[0] !== PARAM;
        }).join('&');
      }
      var url = location.pathname + (search ? '?' + search : '') + (location.hash || '');
      history.replaceState(history.state, document.title, url);
    } catch (e) { /* yoksay (ör. file:// kısıtları) */ }
  }

  var banner = null, bannerBtn = null, bannerCode = null;

  function buildBanner() {
    if (banner) return banner;
    var panel = document.querySelector('#screen-online .online-panel');
    if (!panel) return null;
    banner = document.createElement('div');
    banner.id = 'invite-banner';
    banner.className = 'invite-banner hidden';
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-label', 'Oda daveti');
    var txt = document.createElement('div');
    txt.className = 'invite-banner-text';
    txt.appendChild(document.createTextNode('Arkadaşın seni '));
    bannerCode = document.createElement('b');
    bannerCode.id = 'invite-banner-code';
    bannerCode.className = 'invite-banner-code';
    txt.appendChild(bannerCode);
    txt.appendChild(document.createTextNode(' numaralı odaya davet etti'));
    var sub = document.createElement('div');
    sub.className = 'invite-banner-sub';
    sub.textContent = 'Takma adını kontrol et ve odaya katıl.';
    bannerBtn = document.createElement('button');
    bannerBtn.id = 'btn-invite-join';
    bannerBtn.type = 'button';
    bannerBtn.className = 'btn btn-big btn-green invite-join-btn';
    bannerBtn.textContent = 'Odaya Katıl';
    bannerBtn.addEventListener('click', function (ev) {
      ev.preventDefault();
      joinInvited();
    });
    var texts = document.createElement('div');
    texts.className = 'invite-banner-texts';
    texts.appendChild(txt);
    texts.appendChild(sub);
    banner.appendChild(texts);
    banner.appendChild(bannerBtn);
    // takma ad satırının hemen üstüne
    panel.insertBefore(banner, panel.firstChild);

    // Katıl düğmesi devre dışıysa (bağlanıyor / çok oyunculu yok) bizimki de öyle olsun
    var jb = $('btn-join-room');
    function syncDisabled() { if (bannerBtn && jb) bannerBtn.disabled = !!jb.disabled; }
    if (jb && typeof MutationObserver === 'function') {
      new MutationObserver(syncDisabled).observe(jb, { attributes: true, attributeFilter: ['disabled'] });
    }
    syncDisabled();
    // Geri ile çıkınca davet bilgisi kaybolsun
    var back = $('btn-online-back');
    if (back) back.addEventListener('click', hideBanner);
    return banner;
  }

  function hideBanner() {
    pendingCode = null;
    if (banner) banner.classList.add('hidden');
    document.body.classList.remove('invite-on');
  }

  function joinInvited() {
    if (!pendingCode) return;
    var ci = $('online-code'), jb = $('btn-join-room');
    if (!ci || !jb || jb.disabled) return;
    ci.value = pendingCode;
    jb.click(); // mevcut katılma akışı (ad kaydı, "Bağlanıyor…", hata mesajları)
  }

  // main.js açılışta çağırır. Geçerli davet varsa çok oyunculu ekranını açar ve true döner.
  function boot() {
    var p = readParam();
    if (!p.present) return false;
    stripParam();
    if (!p.code) return false; // geçersiz kod: sessizce yoksay
    if (!window.SeaUI || typeof SeaUI.showScreen !== 'function') return false;
    pendingCode = p.code;
    try { SeaUI.showOnlineStatus('', false); } catch (e) { /* yoksay */ }
    SeaUI.showScreen('online');
    var ci = $('online-code');
    if (ci) ci.value = p.code;
    var ni = $('online-name');
    if (ni && !ni.value) {
      var saved = null;
      try { saved = window.localStorage ? localStorage.getItem(NAME_KEY) : null; } catch (e) { saved = null; }
      if (saved) ni.value = saved;
    }
    if (buildBanner()) {
      bannerCode.textContent = p.code;
      banner.classList.remove('hidden');
      document.body.classList.add('invite-on');
    }
    if (ni && netAvailable()) {
      try { ni.focus({ preventScroll: true }); } catch (e) { try { ni.focus(); } catch (e2) { /* yoksay */ } }
    }
    return true;
  }

  // ---------------- Lobiden davet etme ----------------
  var shareRow = null, linkBox = null, waLink = null;

  function currentRoomCode() {
    var el = $('lobby-code');
    var c = el ? String(el.textContent || '').replace(/\D/g, '') : '';
    return CODE_RE.test(c) ? c : '';
  }

  function showLinkBox(link) {
    if (!linkBox) return;
    linkBox.value = link;
    linkBox.classList.remove('hidden');
    try { linkBox.focus(); linkBox.select(); linkBox.setSelectionRange(0, link.length); } catch (e) { /* yoksay */ }
  }

  function copyFallback(link) {
    var ok = false;
    try {
      var ta = document.createElement('textarea');
      ta.value = link;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, link.length);
      ok = !!(document.execCommand && document.execCommand('copy'));
      document.body.removeChild(ta);
    } catch (e) { ok = false; }
    if (ok) { toast('Davet linki kopyalandı'); return; }
    showLinkBox(link);
    toast('Linki seçip kopyala');
  }

  function shareInvite() {
    var code = currentRoomCode();
    var link = linkFor(code);
    if (!link) return;
    if (linkBox) linkBox.value = link;
    var data = { title: 'Derin Arena', text: shareText(code), url: link };
    var canShare = typeof navigator.share === 'function' &&
      (typeof navigator.canShare !== 'function' || navigator.canShare(data));
    // Yerel paylaşım menüsü genelde dokunmatik cihazlarda; masaüstünde kopyalamak daha pratik
    var touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (canShare && touch) {
      try {
        navigator.share(data).catch(function (err) {
          if (err && err.name === 'AbortError') return; // kullanıcı vazgeçti
          copyLink(link);
        });
        return;
      } catch (e) { /* kopyalamaya düş */ }
    }
    copyLink(link);
  }

  function copyLink(link) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(link).then(function () {
          toast('Davet linki kopyalandı');
        }, function () { copyFallback(link); });
        return;
      }
    } catch (e) { /* yoksay */ }
    copyFallback(link);
  }

  function refreshShare() {
    if (!shareRow) return;
    var code = currentRoomCode();
    var link = linkFor(code);
    shareRow.setAttribute('data-link', link);
    if (waLink) {
      if (code) waLink.href = whatsappUrl(code);
      else waLink.removeAttribute('href');
    }
    if (linkBox && linkBox.value && linkBox.value !== link) {
      linkBox.value = '';
      linkBox.classList.add('hidden');
    }
  }

  function buildShare() {
    var hint = document.querySelector('#screen-lobby .lobby-hint');
    if (!hint || shareRow) return;
    shareRow = document.createElement('div');
    shareRow.id = 'invite-share';
    shareRow.className = 'invite-share';

    var label = document.createElement('span');
    label.className = 'invite-share-label';
    label.textContent = 'Arkadaşlarını davet et:';

    var btn = document.createElement('button');
    btn.id = 'btn-invite-link';
    btn.type = 'button';
    btn.className = 'btn btn-small btn-blue invite-btn';
    btn.innerHTML = '<span class="invite-ico" aria-hidden="true"></span>Davet Linki';
    btn.addEventListener('click', function (ev) {
      ev.preventDefault();
      try { if (window.SeaAudio && SeaAudio.play) SeaAudio.play('uiClick'); } catch (e) { /* yoksay */ }
      shareInvite();
    });

    waLink = document.createElement('a');
    waLink.id = 'btn-invite-wa';
    waLink.className = 'btn btn-small btn-green invite-btn invite-wa';
    waLink.target = '_blank';
    waLink.rel = 'noopener noreferrer';
    waLink.innerHTML = '<span class="wa-ico" aria-hidden="true"></span>WhatsApp';
    waLink.setAttribute('aria-label', 'WhatsApp ile davet et');

    linkBox = document.createElement('input');
    linkBox.id = 'invite-link-box';
    linkBox.className = 'text-input invite-link-box hidden';
    linkBox.type = 'text';
    linkBox.readOnly = true;
    linkBox.setAttribute('aria-label', 'Davet linki');
    linkBox.addEventListener('focus', function () { try { linkBox.select(); } catch (e) { /* yoksay */ } });

    shareRow.appendChild(label);
    shareRow.appendChild(btn);
    shareRow.appendChild(waLink);
    shareRow.appendChild(linkBox);
    hint.parentNode.insertBefore(shareRow, hint.nextSibling);
    hint.classList.add('invite-hint-hidden');

    var codeEl = $('lobby-code');
    if (codeEl && typeof MutationObserver === 'function') {
      new MutationObserver(refreshShare).observe(codeEl, { childList: true, characterData: true, subtree: true });
    }
    refreshShare();
  }

  function watchLobby() {
    var scr = $('screen-lobby');
    if (!scr || typeof MutationObserver !== 'function') return;
    new MutationObserver(function () {
      if (scr.classList.contains('active')) { hideBanner(); refreshShare(); }
    }).observe(scr, { attributes: true, attributeFilter: ['class'] });
  }

  function init() {
    buildShare();
    watchLobby();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.SeaInvite = {
    boot: boot,
    linkFor: linkFor,
    whatsappUrl: whatsappUrl,
    pendingCode: function () { return pendingCode; }
  };
})();
