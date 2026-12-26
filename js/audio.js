/* ==========================================================
   Derin Arena — Ses modülü (window.SeaAudio)
   Sözleşme: CONTRACT.md → "Ses — js/audio.js".
   Harici dosya yok: tüm sesler Web Audio API ile sentezlenir
   (osilatörler, filtrelenmiş gürültü, zarflar). Sualtı hissi için
   ana çıkış alçak geçiren filtreden geçer ("boğuk" ses).
   AudioContext yoksa her fonksiyon sessizce hiçbir şey yapmaz.
   ========================================================== */
(function () {
  'use strict';

  var MUTE_KEY = 'derinArena.muted';
  var MAX_VOICES = 24;
  var THROTTLE_MS = 30;
  var MUSIC_LEVEL = 0.2;

  var AC = window.AudioContext || window.webkitAudioContext || null;

  var ctx = null;
  var master = null;     // kullanıcı ses seviyesi + sessiz
  var sfxBus = null;
  var musicBus = null;   // müzik seviyesi (duck için ayrı)
  var noiseBuf = null;
  var voices = [];       // { gain, end, vol, start }
  var lastPlay = {};     // throttle: anahtar → ms
  var muted = readMuted();
  var volume = 1;
  var duck = 1;
  var music = null;      // aktif müzik oturumu
  var wantMusic = false;

  function readMuted() {
    try { return !!(window.localStorage && localStorage.getItem(MUTE_KEY) === '1'); } catch (e) { return false; }
  }
  function writeMuted(v) {
    try { if (window.localStorage) localStorage.setItem(MUTE_KEY, v ? '1' : '0'); } catch (e) { /* file:// kısıtı */ }
  }

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  // ---------------- Bağlam ----------------
  function ensureCtx() {
    if (ctx || !AC) return ctx;
    try {
      ctx = new AC();
    } catch (e) { ctx = null; AC = null; return null; }

    master = ctx.createGain();
    master.gain.value = muted ? 0 : volume;

    // Sualtı: boğuk alçak geçiren + yumuşak kompresör
    var muffle = ctx.createBiquadFilter();
    muffle.type = 'lowpass';
    muffle.frequency.value = 3200;
    muffle.Q.value = 0.5;

    var comp = null;
    try {
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 12;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.2;
    } catch (e) { comp = null; }

    sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.85;
    musicBus = ctx.createGain();
    musicBus.gain.value = MUSIC_LEVEL * duck;

    sfxBus.connect(muffle);
    musicBus.connect(muffle);
    muffle.connect(master);
    if (comp) { master.connect(comp); comp.connect(ctx.destination); }
    else master.connect(ctx.destination);

    // Paylaşılan beyaz gürültü tamponu (2 sn)
    var len = Math.floor(ctx.sampleRate * 2);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    return ctx;
  }

  function running() { return !!(ctx && ctx.state === 'running'); }

  // iOS: zil/sessiz anahtarı kapalıyken Web Audio susturulur. iOS 17+ audioSession API'si ile
  // "playback" oturumu istenir; eski sürümler için sessiz bir <audio> öğesi çalmak da
  // oturumu medya kategorisine geçirir.
  var silentEl = null;
  function iosPlaybackSession() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* yoksay */ }
    try {
      if (!silentEl) {
        // 0.1 sn sessiz 8 kHz mono WAV
        var n = 800, buf = new Uint8Array(44 + n), dv = new DataView(buf.buffer);
        var w = function (o, s) { for (var i = 0; i < s.length; i++) buf[o + i] = s.charCodeAt(i); };
        w(0, 'RIFF'); dv.setUint32(4, 36 + n, true); w(8, 'WAVEfmt ');
        dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
        dv.setUint32(24, 8000, true); dv.setUint32(28, 8000, true); dv.setUint16(32, 1, true);
        dv.setUint16(34, 8, true); w(36, 'data'); dv.setUint32(40, n, true);
        for (var j = 0; j < n; j++) buf[44 + j] = 128;
        var bin = ''; for (var k = 0; k < buf.length; k++) bin += String.fromCharCode(buf[k]);
        silentEl = document.createElement('audio');
        silentEl.setAttribute('playsinline', '');
        silentEl.setAttribute('x-webkit-airplay', 'deny');
        silentEl.preload = 'auto';
        silentEl.loop = true;
        silentEl.src = 'data:audio/wav;base64,' + btoa(bin);
      }
      var pp = silentEl.play();
      if (pp && pp.catch) pp.catch(function () {});
    } catch (e) { /* yoksay */ }
  }

  function unlock() {
    if (!ensureCtx()) return;
    iosPlaybackSession();
    try {
      if (ctx.state !== 'running' && ctx.resume) {
        var p = ctx.resume();
        if (p && p.then) p.then(function () { if (wantMusic) startMusic(); }, function () {});
      }
      // iOS: sessiz bir tampon çal (etkileşim içinde)
      var b = ctx.createBufferSource();
      b.buffer = ctx.createBuffer(1, 1, 22050);
      b.connect(ctx.destination);
      b.start(0);
    } catch (e) { /* yoksay */ }
  }

  // Bağlam sonradan askıya alınır/kesilirse (sekme değişimi, telefon araması, iOS 'interrupted')
  // bir sonraki dokunuşta yeniden aç. Mobilde resume ancak touchend/click içinde çalışır.
  function resumeOnGesture() {
    if (!ctx || document.hidden) return;
    if (ctx.state !== 'running') unlock();
  }
  ['touchend', 'click', 'keydown', 'pointerup'].forEach(function (n) {
    window.addEventListener(n, resumeOnGesture, { capture: true, passive: true });
  });

  // Sekme gizlenince bağlamı askıya al
  document.addEventListener('visibilitychange', function () {
    if (!ctx) return;
    try {
      if (document.hidden) {
        if (ctx.state === 'running') ctx.suspend();
        if (silentEl) silentEl.pause();
      } else if (ctx.state !== 'running') {
        ctx.resume();
      }
    } catch (e) { /* yoksay */ }
  });

  // ---------------- Yapı taşları ----------------
  // Zarf: t anında 0'dan peak'e a sn'de çık, d sn'de söndür.
  function env(param, t, a, peak, d) {
    param.cancelScheduledValues(t);
    param.setValueAtTime(0.0001, t);
    param.linearRampToValueAtTime(Math.max(0.0002, peak), t + Math.max(0.002, a));
    param.exponentialRampToValueAtTime(0.0001, t + Math.max(0.002, a) + Math.max(0.01, d));
  }

  // Osilatör tonu. o: { type, f, f1, t, a, d, v, slide, detune }
  function tone(out, o) {
    var t = o.t, a = num(o.a, 0.005), d = num(o.d, 0.15);
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f1) {
      var st = num(o.slide, a + d);
      if (o.lin) osc.frequency.linearRampToValueAtTime(o.f1, t + st);
      else osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t + st);
    }
    if (o.detune) osc.detune.value = o.detune;
    env(g.gain, t, a, num(o.v, 0.3), d);
    osc.connect(g);
    if (o.filter) {
      var f = ctx.createBiquadFilter();
      f.type = o.filter;
      f.frequency.value = o.ff || 1200;
      f.Q.value = num(o.fq, 1);
      g.connect(f); f.connect(out);
    } else g.connect(out);
    osc.start(t);
    osc.stop(t + a + d + 0.05);
    return osc;
  }

  // Filtrelenmiş gürültü. o: { t, a, d, v, ft, f, f1, q }
  function noise(out, o) {
    var t = o.t, a = num(o.a, 0.003), d = num(o.d, 0.15);
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    var f = ctx.createBiquadFilter();
    f.type = o.ft || 'lowpass';
    f.frequency.setValueAtTime(o.f || 1000, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + a + d);
    f.Q.value = num(o.q, 1);
    var g = ctx.createGain();
    env(g.gain, t, a, num(o.v, 0.3), d);
    src.connect(f); f.connect(g); g.connect(out);
    var off = Math.random() * 1.5;
    src.start(t, off);
    src.stop(t + a + d + 0.05);
    return src;
  }

  // Kabarcık: yukarı süzülen kısa sinüs ("blup")
  function bubble(out, t, f, v, d) {
    d = d || 0.08;
    tone(out, { type: 'sine', f: f, f1: f * 2.4, t: t, a: 0.004, d: d, v: v, slide: d * 0.9 });
  }

  function bubbles(out, t, n, fLo, fHi, v, spread) {
    for (var i = 0; i < n; i++) bubble(out, t + Math.random() * spread, rand(fLo, fHi), v * rand(0.5, 1), rand(0.04, 0.09));
  }

  // ---------------- Karakter saldırıları ----------------
  var ATTACK = {
    ahtapot: function (o, t) { // yapışkan mürekkep şapırtısı
      noise(o, { t: t, a: 0.005, d: 0.18, v: 0.45, ft: 'lowpass', f: 2200, f1: 260, q: 4 });
      tone(o, { type: 'sine', f: 340, f1: 110, t: t, a: 0.006, d: 0.16, v: 0.4 });
      bubble(o, t + 0.06, 380, 0.18);
      return 0.3;
    },
    kopekbaligi: function (o, t) { // çene kapanışı (çift ısırık)
      for (var i = 0; i < 2; i++) {
        var tt = t + i * 0.075;
        noise(o, { t: tt, a: 0.002, d: 0.05, v: 0.5, ft: 'bandpass', f: 1800, f1: 700, q: 2 });
        tone(o, { type: 'square', f: 190, f1: 60, t: tt, a: 0.002, d: 0.07, v: 0.22, filter: 'lowpass', ff: 900 });
      }
      return 0.25;
    },
    balon: function (o, t) { // diken patlamaları
      for (var i = 0; i < 4; i++) {
        var tt = t + i * 0.028 + Math.random() * 0.01;
        tone(o, { type: 'triangle', f: rand(1300, 1900), f1: 300, t: tt, a: 0.001, d: 0.04, v: 0.28 });
        noise(o, { t: tt, a: 0.001, d: 0.025, v: 0.2, ft: 'highpass', f: 3000, q: 1 });
      }
      return 0.2;
    },
    denizanasi: function (o, t) { // elektrik çarpması
      var osc = tone(o, { type: 'sawtooth', f: 520, f1: 900, t: t, a: 0.004, d: 0.22, v: 0.16, filter: 'bandpass', ff: 1600, fq: 2 });
      var lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = 38; lg.gain.value = 260;
      lfo.connect(lg); lg.connect(osc.frequency);
      lfo.start(t); lfo.stop(t + 0.3);
      noise(o, { t: t, a: 0.002, d: 0.2, v: 0.22, ft: 'highpass', f: 2600, q: 0.7 });
      return 0.32;
    },
    kilic: function (o, t) { // keskin vınlama / lazer
      noise(o, { t: t, a: 0.02, d: 0.16, v: 0.35, ft: 'bandpass', f: 600, f1: 4200, q: 3 });
      tone(o, { type: 'sine', f: 1500, f1: 3200, t: t, a: 0.003, d: 0.14, v: 0.16 });
      tone(o, { type: 'square', f: 2600, f1: 900, t: t + 0.01, a: 0.002, d: 0.08, v: 0.05, filter: 'lowpass', ff: 3000 });
      return 0.25;
    },
    yengec: function (o, t) { // havan atışı: "plop"
      tone(o, { type: 'sine', f: 520, f1: 170, t: t, a: 0.003, d: 0.14, v: 0.45 });
      noise(o, { t: t, a: 0.002, d: 0.06, v: 0.25, ft: 'lowpass', f: 900, q: 1 });
      bubble(o, t + 0.05, 300, 0.15, 0.1);
      return 0.26;
    },
    yunus: function (o, t) { // sonar ping + tıklamalar
      for (var i = 0; i < 3; i++) {
        noise(o, { t: t + i * 0.022, a: 0.001, d: 0.012, v: 0.3, ft: 'bandpass', f: 4200, q: 6 });
      }
      tone(o, { type: 'sine', f: 2100, f1: 1900, t: t + 0.06, a: 0.003, d: 0.25, v: 0.22 });
      tone(o, { type: 'sine', f: 4200, t: t + 0.06, a: 0.003, d: 0.08, v: 0.05 });
      return 0.38;
    },
    _generic: function (o, t) { // kabarcık atışı
      tone(o, { type: 'sine', f: 420, f1: 200, t: t, a: 0.003, d: 0.1, v: 0.35 });
      bubbles(o, t, 2, 400, 800, 0.15, 0.06);
      return 0.2;
    }
  };

  // ---------------- Karakter süperleri ----------------
  var SUPER = {
    ahtapot: function (o, t) { // dev mürekkep bulutu
      noise(o, { t: t, a: 0.02, d: 0.6, v: 0.5, ft: 'lowpass', f: 1800, f1: 150, q: 3 });
      tone(o, { type: 'sine', f: 220, f1: 60, t: t, a: 0.01, d: 0.5, v: 0.45 });
      bubbles(o, t + 0.05, 9, 250, 700, 0.2, 0.5);
      return 0.75;
    },
    kopekbaligi: function (o, t) { // hücum + kükreme
      tone(o, { type: 'sawtooth', f: 70, f1: 170, t: t, a: 0.05, d: 0.35, v: 0.25, filter: 'lowpass', ff: 600, fq: 3 });
      noise(o, { t: t, a: 0.08, d: 0.3, v: 0.3, ft: 'bandpass', f: 400, f1: 1800, q: 1.5 });
      ATTACK.kopekbaligi(o, t + 0.3);
      return 0.65;
    },
    balon: function (o, t) { // şişme + diken yağmuru
      tone(o, { type: 'sine', f: 180, f1: 640, t: t, a: 0.25, d: 0.05, v: 0.3, slide: 0.3 });
      for (var i = 0; i < 10; i++) {
        var tt = t + 0.3 + i * 0.02;
        tone(o, { type: 'triangle', f: rand(1000, 2200), f1: 250, t: tt, a: 0.001, d: 0.05, v: 0.22 });
      }
      noise(o, { t: t + 0.3, a: 0.003, d: 0.25, v: 0.35, ft: 'lowpass', f: 2400, f1: 300, q: 1 });
      return 0.7;
    },
    denizanasi: function (o, t) { // büyük elektrik dalgası
      [440, 660, 880].forEach(function (f, i) {
        var osc = tone(o, { type: 'sawtooth', f: f, f1: f * 1.5, t: t + i * 0.03, a: 0.01, d: 0.55, v: 0.08, filter: 'bandpass', ff: 1800, fq: 1.5 });
        var lfo = ctx.createOscillator(), lg = ctx.createGain();
        lfo.frequency.value = 22 + i * 9; lg.gain.value = 180;
        lfo.connect(lg); lg.connect(osc.frequency);
        lfo.start(t); lfo.stop(t + 0.7);
      });
      for (var k = 0; k < 6; k++) {
        noise(o, { t: t + k * 0.08 + Math.random() * 0.04, a: 0.002, d: 0.06, v: 0.25, ft: 'highpass', f: 3000, q: 1 });
      }
      return 0.75;
    },
    kilic: function (o, t) { // şarjlı atılış
      tone(o, { type: 'sine', f: 400, f1: 2400, t: t, a: 0.2, d: 0.08, v: 0.2, slide: 0.25 });
      noise(o, { t: t + 0.2, a: 0.02, d: 0.3, v: 0.45, ft: 'bandpass', f: 500, f1: 5000, q: 2.5 });
      tone(o, { type: 'square', f: 3000, f1: 700, t: t + 0.22, a: 0.002, d: 0.2, v: 0.06, filter: 'lowpass', ff: 3500 });
      return 0.6;
    },
    yengec: function (o, t) { // dev bomba fırlatma + ıslık
      tone(o, { type: 'sine', f: 140, f1: 45, t: t, a: 0.003, d: 0.22, v: 0.55 });
      noise(o, { t: t, a: 0.003, d: 0.15, v: 0.35, ft: 'lowpass', f: 1200, f1: 200, q: 1 });
      tone(o, { type: 'sine', f: 1800, f1: 700, t: t + 0.12, a: 0.05, d: 0.5, v: 0.08, slide: 0.55 });
      return 0.75;
    },
    yunus: function (o, t) { // sonar taraması + yankı
      tone(o, { type: 'sine', f: 800, f1: 3200, t: t, a: 0.01, d: 0.25, v: 0.2, slide: 0.25 });
      for (var i = 0; i < 4; i++) {
        var tt = t + 0.22 + i * 0.16;
        var v = 0.24 * Math.pow(0.55, i);
        tone(o, { type: 'sine', f: 2000, f1: 1850, t: tt, a: 0.003, d: 0.2, v: v });
        noise(o, { t: tt, a: 0.001, d: 0.012, v: v, ft: 'bandpass', f: 4500, q: 6 });
      }
      return 1.0;
    },
    _generic: function (o, t) {
      tone(o, { type: 'triangle', f: 300, f1: 900, t: t, a: 0.02, d: 0.3, v: 0.3 });
      bubbles(o, t, 8, 300, 900, 0.2, 0.4);
      noise(o, { t: t, a: 0.01, d: 0.35, v: 0.3, ft: 'lowpass', f: 2000, f1: 200, q: 1 });
      return 0.6;
    }
  };

  // ---------------- Genel sesler ----------------
  function notes(o, t, list, step, opt) {
    opt = opt || {};
    for (var i = 0; i < list.length; i++) {
      tone(o, { type: opt.type || 'triangle', f: list[i], t: t + i * step, a: opt.a || 0.006, d: opt.d || 0.25, v: opt.v || 0.22 });
      if (opt.oct) tone(o, { type: 'sine', f: list[i] * 2, t: t + i * step, a: 0.004, d: (opt.d || 0.25) * 0.6, v: (opt.v || 0.22) * 0.3 });
    }
    return list.length * step + (opt.d || 0.25);
  }

  var SOUNDS = {
    uiClick: function (o, t) {
      bubble(o, t, 520, 0.3, 0.06);
      tone(o, { type: 'triangle', f: 900, t: t, a: 0.002, d: 0.04, v: 0.08 });
      return 0.12;
    },
    uiSelect: function (o, t) {
      bubble(o, t, 440, 0.25, 0.06);
      bubble(o, t + 0.05, 660, 0.25, 0.06);
      tone(o, { type: 'sine', f: 1320, t: t + 0.08, a: 0.004, d: 0.22, v: 0.12 });
      return 0.35;
    },
    uiBack: function (o, t) {
      tone(o, { type: 'sine', f: 760, f1: 330, t: t, a: 0.003, d: 0.1, v: 0.3 });
      return 0.15;
    },
    attack: function (o, t, opts) { return (ATTACK[opts.charId] || ATTACK._generic)(o, t); },
    super: function (o, t, opts) { return (SUPER[opts.charId] || SUPER._generic)(o, t); },
    hit: function (o, t) {
      tone(o, { type: 'sine', f: 240, f1: 90, t: t, a: 0.002, d: 0.08, v: 0.4 });
      noise(o, { t: t, a: 0.002, d: 0.05, v: 0.2, ft: 'bandpass', f: 1400, q: 1.5 });
      bubble(o, t + 0.03, 600, 0.1);
      return 0.15;
    },
    playerHurt: function (o, t) {
      tone(o, { type: 'sine', f: 180, f1: 55, t: t, a: 0.003, d: 0.2, v: 0.55 });
      tone(o, { type: 'square', f: 300, f1: 210, t: t, a: 0.003, d: 0.12, v: 0.08, filter: 'lowpass', ff: 900 });
      tone(o, { type: 'square', f: 318, f1: 200, t: t, a: 0.003, d: 0.12, v: 0.06, filter: 'lowpass', ff: 900 });
      noise(o, { t: t, a: 0.002, d: 0.1, v: 0.25, ft: 'lowpass', f: 700, q: 1 });
      return 0.28;
    },
    death: function (o, t) {
      var osc = tone(o, { type: 'triangle', f: 520, f1: 90, t: t, a: 0.01, d: 0.6, v: 0.3, slide: 0.6 });
      var lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = 9; lg.gain.value = 30;
      lfo.connect(lg); lg.connect(osc.frequency);
      lfo.start(t); lfo.stop(t + 0.7);
      bubbles(o, t + 0.1, 8, 250, 800, 0.2, 0.6);
      return 0.8;
    },
    wallHit: function (o, t) {
      noise(o, { t: t, a: 0.001, d: 0.05, v: 0.3, ft: 'bandpass', f: 1200, q: 2 });
      tone(o, { type: 'sine', f: 300, f1: 160, t: t, a: 0.001, d: 0.05, v: 0.18 });
      return 0.1;
    },
    explosion: function (o, t) {
      noise(o, { t: t, a: 0.004, d: 0.9, v: 0.7, ft: 'lowpass', f: 1600, f1: 90, q: 1.2 });
      tone(o, { type: 'sine', f: 95, f1: 32, t: t, a: 0.004, d: 0.6, v: 0.7 });
      bubbles(o, t + 0.12, 10, 180, 600, 0.18, 0.8);
      return 1.05;
    },
    heal: function (o, t) {
      notes(o, t, [523.25, 659.25, 783.99, 1046.5], 0.06, { type: 'sine', d: 0.25, v: 0.15, oct: true });
      return 0.5;
    },
    pearlSpawn: function (o, t) {
      tone(o, { type: 'sine', f: 1568, t: t, a: 0.003, d: 0.6, v: 0.14 });
      tone(o, { type: 'sine', f: 2349, t: t + 0.07, a: 0.003, d: 0.5, v: 0.09 });
      tone(o, { type: 'sine', f: 3136, t: t + 0.14, a: 0.003, d: 0.4, v: 0.05 });
      bubbles(o, t, 4, 500, 1000, 0.12, 0.3);
      return 0.75;
    },
    pearlPickup: function (o, t) {
      tone(o, { type: 'triangle', f: 1046.5, t: t, a: 0.003, d: 0.1, v: 0.22 });
      tone(o, { type: 'triangle', f: 1568, t: t + 0.07, a: 0.003, d: 0.22, v: 0.22 });
      tone(o, { type: 'sine', f: 3136, t: t + 0.07, a: 0.003, d: 0.15, v: 0.05 });
      return 0.32;
    },
    pearlDrop: function (o, t) {
      var f = [1568, 1318.5, 1046.5, 880, 784];
      for (var i = 0; i < f.length; i++) {
        tone(o, { type: 'sine', f: f[i] * rand(0.98, 1.02), t: t + i * 0.05 + Math.random() * 0.02, a: 0.002, d: 0.1, v: 0.16 });
      }
      return 0.4;
    },
    respawn: function (o, t) {
      noise(o, { t: t, a: 0.15, d: 0.2, v: 0.2, ft: 'bandpass', f: 300, f1: 2000, q: 1.5 });
      notes(o, t + 0.1, [392, 523.25, 659.25], 0.07, { type: 'sine', d: 0.25, v: 0.15 });
      bubbles(o, t, 5, 400, 900, 0.15, 0.3);
      return 0.55;
    },
    countdownTick: function (o, t) {
      tone(o, { type: 'triangle', f: 1100, t: t, a: 0.001, d: 0.06, v: 0.3 });
      tone(o, { type: 'sine', f: 550, t: t, a: 0.001, d: 0.08, v: 0.2 });
      return 0.12;
    },
    matchStart: function (o, t) {
      notes(o, t, [392, 523.25], 0.14, { type: 'sawtooth', d: 0.12, v: 0.06 });
      tone(o, { type: 'sawtooth', f: 659.25, t: t + 0.3, a: 0.02, d: 0.5, v: 0.08, filter: 'lowpass', ff: 1800 });
      tone(o, { type: 'triangle', f: 659.25, t: t + 0.3, a: 0.02, d: 0.5, v: 0.18 });
      tone(o, { type: 'triangle', f: 523.25, t: t + 0.3, a: 0.02, d: 0.5, v: 0.12 });
      bubbles(o, t, 6, 300, 900, 0.14, 0.5);
      return 0.9;
    },
    win: function (o, t) {
      notes(o, t, [523.25, 659.25, 783.99, 1046.5], 0.12, { type: 'triangle', d: 0.3, v: 0.22, oct: true });
      tone(o, { type: 'triangle', f: 1318.5, t: t + 0.5, a: 0.01, d: 0.8, v: 0.2 });
      tone(o, { type: 'sine', f: 783.99, t: t + 0.5, a: 0.01, d: 0.8, v: 0.15 });
      bubbles(o, t + 0.4, 10, 400, 1200, 0.14, 0.8);
      return 1.4;
    },
    lose: function (o, t) {
      notes(o, t, [440, 392, 349.23], 0.22, { type: 'triangle', d: 0.3, v: 0.22 });
      tone(o, { type: 'triangle', f: 293.66, f1: 270, t: t + 0.66, a: 0.02, d: 0.9, v: 0.22 });
      bubbles(o, t + 0.7, 4, 200, 400, 0.12, 0.6);
      return 1.6;
    },
    draw: function (o, t) {
      notes(o, t, [523.25, 523.25], 0.2, { type: 'triangle', d: 0.2, v: 0.2 });
      tone(o, { type: 'triangle', f: 587.33, t: t + 0.4, a: 0.01, d: 0.5, v: 0.18 });
      return 0.95;
    },
    superReady: function (o, t) {
      tone(o, { type: 'sine', f: 880, f1: 1760, t: t, a: 0.01, d: 0.15, v: 0.15 });
      tone(o, { type: 'triangle', f: 1760, t: t + 0.12, a: 0.003, d: 0.3, v: 0.16 });
      tone(o, { type: 'sine', f: 2637, t: t + 0.18, a: 0.003, d: 0.3, v: 0.08 });
      bubbles(o, t, 3, 700, 1200, 0.1, 0.2);
      return 0.5;
    },
    reload: function (o, t) {
      bubble(o, t, 700, 0.12, 0.045);
      tone(o, { type: 'triangle', f: 1400, t: t + 0.02, a: 0.001, d: 0.03, v: 0.05 });
      return 0.08;
    }
  };

  // ---------------- Ses (voice) yönetimi ----------------
  function cleanupVoices(now) {
    for (var i = voices.length - 1; i >= 0; i--) {
      if (voices[i].end <= now) voices.splice(i, 1);
    }
  }

  function killVoice(v) {
    try {
      var t = ctx.currentTime;
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setValueAtTime(v.gain.gain.value, t);
      v.gain.gain.linearRampToValueAtTime(0, t + 0.03);
      setTimeout(function () { try { v.gain.disconnect(); } catch (e) { /* yoksay */ } }, 80);
    } catch (e) { /* yoksay */ }
  }

  function makeRoom(now) {
    while (voices.length >= MAX_VOICES) {
      // En az "değerli" sesi bul: sessiz ve eski olan önce gider
      var worst = 0, worstScore = Infinity;
      for (var i = 0; i < voices.length; i++) {
        var score = voices[i].vol * (1 + (voices[i].start - now) * 2); // eskiler cezalandırılır
        if (score < worstScore) { worstScore = score; worst = i; }
      }
      killVoice(voices[worst]);
      voices.splice(worst, 1);
    }
  }

  function play(name, opts) {
    if (muted || !SOUNDS[name]) return;
    if (!ensureCtx() || !running()) return;
    opts = opts || {};
    var vol = clamp(num(opts.volume, 1), 0, 1);
    if (vol < 0.01) return;

    var key = name + '|' + (opts.charId || '');
    var ms = nowMs();
    if (lastPlay[key] && ms - lastPlay[key] < THROTTLE_MS) return;
    lastPlay[key] = ms;

    var now = ctx.currentTime;
    cleanupVoices(now);
    makeRoom(now);

    try {
      var vg = ctx.createGain();
      vg.gain.value = vol;
      var dest = vg;
      var pan = clamp(num(opts.pan, 0), -1, 1);
      if (pan && ctx.createStereoPanner) {
        var p = ctx.createStereoPanner();
        p.pan.value = pan;
        vg.connect(p);
        p.connect(sfxBus);
      } else {
        vg.connect(sfxBus);
      }
      var t = now + 0.005;
      var dur = SOUNDS[name](dest, t, opts) || 0.5;
      var voice = { gain: vg, end: t + dur + 0.1, vol: vol, start: now };
      voices.push(voice);
      setTimeout(function () {
        try { vg.disconnect(); } catch (e) { /* yoksay */ }
      }, (dur + 0.4) * 1000);
    } catch (err) {
      if (window.console) console.warn('[SeaAudio] ' + name + ' çalınamadı:', err);
    }
  }

  // ---------------- Müzik / ambiyans ----------------
  // D dorian civarı sakin akorlar (Hz)
  var CHORDS = [
    [146.83, 220.00, 261.63, 329.63],   // Dm9 (D A C E)
    [116.54, 233.08, 293.66, 349.23],   // Bbmaj (Bb Bb D F)
    [130.81, 196.00, 261.63, 329.63],   // C (C G C E)
    [110.00, 220.00, 261.63, 329.63]    // Am7 (A A C E)
  ];
  var GLINT = [587.33, 659.25, 783.99, 880.00, 1046.5, 1174.7];
  var CHORD_LEN = 8;

  function startMusic() {
    wantMusic = true;
    if (!ensureCtx() || music) return;
    if (!running()) return; // unlock sonrası yeniden denenir

    var bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, ctx.currentTime);
    bus.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 3);
    var filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 700;
    filt.Q.value = 0.8;
    var lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 0.07; lg.gain.value = 280;
    lfo.connect(lg); lg.connect(filt.frequency);
    lfo.start();
    filt.connect(bus);
    bus.connect(musicBus);

    music = {
      bus: bus, filt: filt, lfo: lfo,
      next: ctx.currentTime + 0.1, idx: 0,
      nextBubble: ctx.currentTime + rand(1, 3),
      nextGlint: ctx.currentTime + rand(3, 6),
      timer: null
    };
    music.timer = setInterval(musicTick, 400);
    musicTick();
  }

  function padChord(m, t, chord) {
    var dur = CHORD_LEN + 2.5;
    for (var i = 0; i < chord.length; i++) {
      for (var k = 0; k < 2; k++) {
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = k ? 'sine' : 'triangle';
        osc.frequency.value = chord[i];
        osc.detune.value = k ? rand(-9, -4) : rand(4, 9);
        var peak = (i === 0 ? 0.12 : 0.07) * (k ? 0.8 : 1);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(peak, t + 2.5);
        g.gain.setValueAtTime(peak, t + CHORD_LEN - 0.5);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(g); g.connect(m.filt);
        osc.start(t); osc.stop(t + dur + 0.1);
      }
    }
    // alt bas
    var b = ctx.createOscillator(), bg = ctx.createGain();
    b.type = 'sine'; b.frequency.value = chord[0] / 2;
    bg.gain.setValueAtTime(0.0001, t);
    bg.gain.linearRampToValueAtTime(0.14, t + 2);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    b.connect(bg); bg.connect(m.bus);
    b.start(t); b.stop(t + dur + 0.1);
  }

  function musicTick() {
    var m = music;
    if (!m || !ctx) return;
    var now = ctx.currentTime;
    if (ctx.state !== 'running') return;
    // Uzun süre askıda kaldıysa zamanlamayı yakala
    if (m.next < now - 1) m.next = now + 0.1;
    while (m.next < now + 1.2) {
      if (!muted) padChord(m, m.next, CHORDS[m.idx % CHORDS.length]);
      m.idx++;
      m.next += CHORD_LEN;
    }
    if (now >= m.nextBubble) {
      if (!muted) bubbles(m.bus, now + 0.05, Math.floor(rand(1, 5)), 300, 900, 0.07, 0.6);
      m.nextBubble = now + rand(1.5, 5);
    }
    if (now >= m.nextGlint) {
      if (!muted) {
        var f = GLINT[Math.floor(Math.random() * GLINT.length)];
        tone(m.bus, { type: 'sine', f: f, t: now + 0.05, a: 0.02, d: 2.2, v: 0.04 });
        tone(m.bus, { type: 'sine', f: f * 2, t: now + 0.05, a: 0.02, d: 1.2, v: 0.012 });
      }
      m.nextGlint = now + rand(4, 9);
    }
  }

  function stopMusic() {
    wantMusic = false;
    var m = music;
    music = null;
    if (!m) return;
    clearInterval(m.timer);
    try {
      var t = ctx.currentTime;
      m.bus.gain.cancelScheduledValues(t);
      m.bus.gain.setValueAtTime(Math.max(0.0001, m.bus.gain.value), t);
      m.bus.gain.exponentialRampToValueAtTime(0.0001, t + 1);
      setTimeout(function () {
        try { m.lfo.stop(); } catch (e) { /* yoksay */ }
        try { m.bus.disconnect(); } catch (e) { /* yoksay */ }
      }, 1200);
    } catch (e) { /* yoksay */ }
  }

  // Müziği kıs (0..1 çarpanı); duraklatma vb. için.
  function duckMusic(level) {
    duck = clamp(num(level, 1), 0, 1);
    if (!ctx || !musicBus) return;
    var t = ctx.currentTime;
    musicBus.gain.cancelScheduledValues(t);
    musicBus.gain.setValueAtTime(musicBus.gain.value, t);
    musicBus.gain.linearRampToValueAtTime(MUSIC_LEVEL * duck, t + 0.4);
  }

  // ---------------- Ayarlar ----------------
  function applyMaster() {
    if (!ctx || !master) return;
    var t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(master.gain.value, t);
    master.gain.linearRampToValueAtTime(muted ? 0 : volume, t + 0.08);
  }

  function setMuted(v) {
    muted = !!v;
    writeMuted(muted);
    applyMaster();
  }

  function isMuted() { return muted; }

  function setVolume(v) {
    volume = clamp(num(v, 1), 0, 1);
    applyMaster();
  }

  window.SeaAudio = {
    unlock: unlock,
    isRunning: running,
    play: play,
    setMuted: setMuted,
    isMuted: isMuted,
    setVolume: setVolume,
    startMusic: startMusic,
    stopMusic: stopMusic,
    duckMusic: duckMusic,
    supported: !!AC,
    names: Object.keys(SOUNDS)
  };
})();
