/* Derin Arena - Yılbaşı teması (tamamen kozmetik).
   Bu dosya ve css/themes/newyear.css silinirse (veya index.html'deki iki satır kaldırılırsa) oyun temasız çalışır.
   Sadece SeaEngine.registerTheme kancalarını kullanır; oynanışa / ağa / snapshot'a dokunmaz. */
(function () {
  'use strict';

  // ---- Aktif tarih aralığı (yerel tarih, iki uç dahil; yıl sınırını aşabilir) ----
  // Tarihleri değiştirmek için sadece bu sabiti düzenleyin. { ay: 1-12, gun: 1-31 }
  var SEASON = { start: { ay: 12, gun: 15 }, end: { ay: 1, gun: 6 } };

  var SE = window.SeaEngine;
  if (!SE || typeof SE.registerTheme !== 'function') return;

  function urlOverride() {
    try {
      var m = /[?&]tema=([^&#]*)/i.exec(window.location.search || '');
      if (!m) return null;
      var v = decodeURIComponent(m[1].replace(/\+/g, ' ')).toLowerCase();
      if (v === 'yilbasi' || v === 'yılbaşı' || v === 'newyear') return true;
      if (v === 'kapali' || v === 'kapalı' || v === 'yok' || v === 'off') return false;
    } catch (e) { /* yoksay */ }
    return null;
  }
  function inSeason(d) {
    var md = (d.getMonth() + 1) * 100 + d.getDate();
    var s = SEASON.start.ay * 100 + SEASON.start.gun, e = SEASON.end.ay * 100 + SEASON.end.gun;
    return s <= e ? (md >= s && md <= e) : (md >= s || md <= e);
  }
  var forced = urlOverride();
  var active = forced !== null ? forced : inSeason(new Date());
  if (!active) return;

  var PI2 = Math.PI * 2;
  var RED = '#d8263a', RED_D = '#9e1426', FUR = '#fbfcff', FUR_S = 'rgba(150,165,190,0.7)';
  var GOLD = '#f6c945', GOLD_D = '#b98a16';
  var BULBS = ['#ff4d5e', '#ffd23f', '#3ddc84', '#4db2ff', '#ff7bd5'];
  var BULBS_DIM = ['#7a2a33', '#7a6a2a', '#2a6a45', '#2a5578', '#7a3a68'];
  var WIRE = 'rgba(20,70,40,0.9)';
  var reduceMotion = false;
  try { reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { /* yoksay */ }

  // ---------------- küçük çizim yardımcıları ----------------
  function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, PI2); ctx.fill(); }

  function bulb(ctx, x, y, s, ci, lit, glow) {
    var ga = ctx.globalAlpha, k = ci % BULBS.length;
    if (lit && glow) { ctx.globalAlpha = ga * 0.35; ctx.fillStyle = BULBS[k]; circle(ctx, x, y, s * 2.1); }
    ctx.globalAlpha = ga;
    ctx.fillStyle = lit ? BULBS[k] : BULBS_DIM[k]; circle(ctx, x, y, s);
    if (lit) { ctx.globalAlpha = ga * 0.85; ctx.fillStyle = '#ffffff'; circle(ctx, x - s * 0.3, y - s * 0.3, s * 0.35); }
    ctx.globalAlpha = ga;
  }
  function twinkle(t, i) { return Math.sin(t * 4.2 + i * 2.3) > -0.25; }

  function star(ctx, x, y, R, rot) {
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = rot - Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? R * 0.45 : R;
      ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
  }
  function goldStar(ctx, x, y, R, t) {
    var ga = ctx.globalAlpha;
    ctx.globalAlpha = ga * (0.3 + 0.12 * Math.sin(t * 3));
    ctx.fillStyle = '#fff2a0'; circle(ctx, x, y, R * 1.7);
    ctx.globalAlpha = ga;
    star(ctx, x, y, R, Math.sin(t * 1.5) * 0.15);
    ctx.fillStyle = GOLD; ctx.fill();
    ctx.strokeStyle = GOLD_D; ctx.lineWidth = Math.max(0.8, R * 0.14); ctx.lineJoin = 'round'; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.7)'; circle(ctx, x - R * 0.2, y - R * 0.25, R * 0.18);
  }

  /** Noel Baba şapkası. (x,y) kürk bandının merkezi, w genişlik, tilt dönüş, flop ucun düştüğü yön (+1 / -1). */
  function santaHat(ctx, x, y, w, tilt, flop, t) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(tilt); ctx.scale(flop, 1);
    var sway = Math.sin(t * 2.6) * 0.05 * w;
    var tx = 0.6 * w + sway, ty = -0.66 * w;
    ctx.beginPath();
    ctx.moveTo(-0.46 * w, 0);
    ctx.bezierCurveTo(-0.42 * w, -0.72 * w, 0.05 * w, -1.0 * w, tx, ty);
    ctx.quadraticCurveTo(0.26 * w, -0.5 * w, 0.46 * w, 0);
    ctx.closePath();
    ctx.fillStyle = RED; ctx.fill();
    ctx.strokeStyle = 'rgba(70,8,20,0.6)'; ctx.lineWidth = Math.max(0.8, w * 0.045); ctx.lineJoin = 'round'; ctx.stroke();
    // gölge kıvrımı + parıltı
    ctx.fillStyle = RED_D;
    ctx.beginPath(); ctx.moveTo(0.46 * w, 0); ctx.quadraticCurveTo(0.26 * w, -0.5 * w, tx, ty);
    ctx.quadraticCurveTo(0.12 * w, -0.42 * w, 0.18 * w, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = w * 0.06; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-0.3 * w, -0.12 * w); ctx.quadraticCurveTo(-0.28 * w, -0.55 * w, -0.05 * w, -0.72 * w); ctx.stroke();
    // kürk bandı
    ctx.fillStyle = FUR; ctx.strokeStyle = FUR_S; ctx.lineWidth = Math.max(0.6, w * 0.03);
    ctx.beginPath();
    var bw = 0.56 * w, bh = 0.15 * w;
    ctx.moveTo(-bw + bh, -bh); ctx.lineTo(bw - bh, -bh); ctx.arc(bw - bh, 0, bh, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(-bw + bh, bh); ctx.arc(-bw + bh, 0, bh, Math.PI / 2, Math.PI * 1.5); ctx.closePath();
    ctx.fill(); ctx.stroke();
    // ponpon
    ctx.beginPath(); ctx.arc(tx, ty, 0.15 * w, 0, PI2); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  /** Yandan görünüm atkısı: x boynun merkezi, top/bot bant uçları, bw bant genişliği. */
  function scarf(ctx, x, top, bot, bw, r, t, c1, c2, pom) {
    var wave = Math.sin(t * 6) * r * 0.07, i;
    // arkaya savrulan uç
    ctx.beginPath();
    ctx.moveTo(x - bw * 0.3, bot - r * 0.12);
    ctx.quadraticCurveTo(x - r * 0.25, bot + r * 0.1 + wave * 0.5, x - r * 0.55 + wave, bot + r * 0.3);
    ctx.lineTo(x - r * 0.42 + wave, bot + r * 0.44);
    ctx.quadraticCurveTo(x - r * 0.12, bot + r * 0.24 + wave * 0.5, x + bw * 0.5, bot - r * 0.02);
    ctx.closePath();
    ctx.fillStyle = c1; ctx.fill();
    ctx.strokeStyle = c2; ctx.lineWidth = r * 0.06; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - r * 0.3 + wave * 0.6, bot + r * 0.24); ctx.lineTo(x - r * 0.2 + wave * 0.5, bot + r * 0.35); ctx.stroke();
    if (pom) { ctx.fillStyle = FUR; circle(ctx, x - r * 0.5 + wave, bot + r * 0.4, r * 0.11); }
    else {
      ctx.strokeStyle = c1; ctx.lineWidth = r * 0.03;
      for (i = 0; i < 3; i++) {
        ctx.beginPath(); ctx.moveTo(x - r * (0.55 - i * 0.05) + wave, bot + r * (0.3 + i * 0.05));
        ctx.lineTo(x - r * (0.66 - i * 0.05) + wave, bot + r * (0.36 + i * 0.05)); ctx.stroke();
      }
    }
    // boyun bandı (çizgili)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x - bw / 2, top); ctx.quadraticCurveTo(x, top - r * 0.04, x + bw / 2, top);
    ctx.quadraticCurveTo(x + bw * 0.85, (top + bot) / 2, x + bw / 2, bot);
    ctx.quadraticCurveTo(x, bot + r * 0.04, x - bw / 2, bot);
    ctx.quadraticCurveTo(x - bw * 0.15, (top + bot) / 2, x - bw / 2, top);
    ctx.closePath();
    ctx.fillStyle = c1; ctx.fill();
    ctx.clip();
    ctx.fillStyle = c2;
    var n = 6, h = (bot - top) / n;
    for (i = 1; i < n; i += 2) ctx.fillRect(x - bw, top + i * h, bw * 2, h * 0.7);
    ctx.restore();
    ctx.strokeStyle = 'rgba(40,10,20,0.35)'; ctx.lineWidth = r * 0.03;
    ctx.beginPath(); ctx.moveTo(x - bw / 2, top); ctx.quadraticCurveTo(x - bw * 0.15, (top + bot) / 2, x - bw / 2, bot); ctx.stroke();
  }

  // ---------------- canlı süsleri ----------------
  // Ahtapot: dokunaçlar characters.js ile aynı formülle izlenir (ışık dizisi dokunaçların üstünde durur).
  var OCT = new Float32Array(8 * 8 * 2);
  function decoOctopus(ctx, r, t, f) {
    var i, s, seg = 7, len = r * 1.25 / seg;
    for (i = 0; i < 8; i++) {
      var a = i / 8 * PI2 + Math.PI / 8, x = Math.cos(a) * r * 0.45, y = Math.sin(a) * r * 0.45;
      OCT[i * 16] = x; OCT[i * 16 + 1] = y;
      for (s = 1; s <= seg; s++) {
        var ang = a + Math.sin(t * 5 + i * 1.3 - s * 0.7) * 0.32 * (s / seg) + 0.12 * s / seg;
        x += Math.cos(ang) * len; y += Math.sin(ang) * len;
        OCT[i * 16 + s * 2] = x; OCT[i * 16 + s * 2 + 1] = y;
      }
    }
    ctx.strokeStyle = WIRE; ctx.lineWidth = Math.max(0.7, r * 0.035); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    for (i = 0; i < 8; i++) {
      for (s = 1; s <= 6; s++) {
        var px = OCT[i * 16 + s * 2], py = OCT[i * 16 + s * 2 + 1];
        // tel dokunaca sarılı gibi hafif zikzak
        var zz = (s % 2 ? 1 : -1) * r * 0.06;
        ctx[s === 1 ? 'moveTo' : 'lineTo'](px + zz, py - zz);
      }
    }
    ctx.stroke();
    for (i = 0; i < 8; i++) {
      for (s = 2; s <= 6; s += 2) {
        var k = i * 3 + s / 2;
        bulb(ctx, OCT[i * 16 + s * 2], OCT[i * 16 + s * 2 + 1], r * 0.075, k, twinkle(t, k), true);
      }
    }
    var flop = f.lx < -0.2 ? -1 : 1;
    santaHat(ctx, f.lx * r * 0.1, -r * 0.72, r * 0.9, -0.12 * flop, flop, t);
  }

  function decoShark(ctx, r, t) {
    scarf(ctx, r * 0.2, -r * 0.6, r * 0.54, r * 0.26, r, t, RED, FUR, false);
    santaHat(ctx, r * 0.66, -r * 0.5, r * 0.62, 0.22, 1, t);
  }

  function decoPuffer(ctx, r, t) {
    var R = r * 0.85, i, n = 16;
    // dikenlerin ucunda kar
    ctx.fillStyle = FUR;
    for (i = 0; i < n; i++) {
      var a = i / n * PI2, c = Math.cos(a), s = Math.sin(a);
      if (c < -0.85 || s > -0.2 || i === 12) continue;
      circle(ctx, c * R * 1.25, s * R * 1.25, R * 0.085);
    }
    // süs topu parıltısı
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = R * 0.09; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.8, Math.PI * 1.08, Math.PI * 1.38); ctx.stroke();
    // altın süs bandı (gövdenin ortasından geçen zikzak)
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, R, 0, PI2); ctx.clip();
    ctx.strokeStyle = GOLD; ctx.lineWidth = R * 0.07; ctx.lineJoin = 'round';
    ctx.beginPath();
    for (i = 0; i <= 10; i++) { var zx = -R + i * R * 0.2, zy = R * 0.3 + (i % 2 ? -R * 0.09 : R * 0.03); ctx[i ? 'lineTo' : 'moveTo'](zx, zy); }
    ctx.stroke();
    ctx.restore();
    // süs topu kapağı + halka + yıldız
    ctx.strokeStyle = GOLD_D; ctx.lineWidth = R * 0.07;
    ctx.beginPath(); ctx.arc(0, -R * 1.3, R * 0.1, 0, PI2); ctx.stroke();
    ctx.fillStyle = GOLD; ctx.strokeStyle = GOLD_D; ctx.lineWidth = R * 0.04;
    ctx.beginPath(); ctx.rect(-R * 0.2, -R * 1.2, R * 0.4, R * 0.24); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(120,80,10,0.6)';
    for (i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(i * R * 0.1, -R * 1.18); ctx.lineTo(i * R * 0.1, -R * 0.98); ctx.stroke(); }
    goldStar(ctx, 0, -R * 1.56, R * 0.2, t);
    // parıldayan küçük yıldızcık
    var tw = 0.5 + 0.5 * Math.sin(t * 3.3);
    ctx.fillStyle = 'rgba(255,255,255,' + (0.4 + tw * 0.5).toFixed(2) + ')';
    star(ctx, -R * 0.42, -R * 0.52, R * (0.08 + tw * 0.05), 0); ctx.fill();
  }

  function decoJelly(ctx, r, t) {
    var oy = Math.sin(t * 3) * r * 0.05 - r * 0.15, pulse = 1 + Math.sin(t * 3) * 0.06;
    var i, k, bh = r * 0.85 / pulse;
    ctx.translate(0, oy);
    function tx(i2, k2) { return (-0.62 + i2 * 0.25) * r + Math.sin(t * 4 + i2 * 1.7 + k2 * 0.8) * r * 0.12 * (k2 / 6 + 0.3); }
    // tel: dokunaçlar arasında sarkan girland (k=2) + uç ışıkları
    ctx.strokeStyle = WIRE; ctx.lineWidth = Math.max(0.7, r * 0.035);
    var gy = r * 0.25 + 2 * r * 0.2;
    ctx.beginPath();
    for (i = 0; i < 6; i++) {
      var x = tx(i, 2);
      if (!i) ctx.moveTo(x, gy);
      else { var xp = tx(i - 1, 2); ctx.quadraticCurveTo((x + xp) / 2, gy + r * 0.16, x, gy); }
    }
    ctx.stroke();
    for (i = 0; i < 6; i++) {
      bulb(ctx, tx(i, 2), gy + r * 0.02, r * 0.075, i, twinkle(t, i), true);
      k = 6; bulb(ctx, tx(i, k), r * 0.25 + k * r * 0.2, r * 0.06, i + 2, twinkle(t, i + 7), true);
    }
    goldStar(ctx, 0, r * 0.0625 - 0.9375 * bh - r * 0.1, r * 0.2, t);
  }

  function decoSwordfish(ctx, r, t) {
    var L = r * 1.25, i;
    ctx.save();
    ctx.beginPath(); ctx.moveTo(L * 0.8, -r * 0.1); ctx.lineTo(L * 1.95, -r * 0.01); ctx.lineTo(L * 0.8, r * 0.07); ctx.closePath();
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.clip();
    ctx.fillStyle = '#e0283c';
    for (i = 0; i < 9; i++) {
      var x = L * 0.82 + i * r * 0.17;
      ctx.beginPath(); ctx.moveTo(x, -r * 0.12); ctx.lineTo(x + r * 0.07, -r * 0.12); ctx.lineTo(x + r * 0.15, r * 0.1); ctx.lineTo(x + r * 0.08, r * 0.1); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    santaHat(ctx, r * 0.86, -r * 0.42, r * 0.5, 0.3, 1, t);
  }

  function decoCrab(ctx, r, t) {
    var sgn;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (sgn = -1; sgn <= 1; sgn += 2) {
      for (var pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = pass ? '#b07a42' : '#5a3a1a';
        ctx.lineWidth = r * (pass ? 0.07 : 0.12);
        ctx.beginPath();
        ctx.moveTo(r * 0.98, sgn * r * 0.3);
        ctx.quadraticCurveTo(r * 1.18, sgn * r * 0.44, r * 1.5, sgn * r * 0.36);
        ctx.moveTo(r * 1.14, sgn * r * 0.39); ctx.lineTo(r * 1.27, sgn * r * 0.2);
        ctx.moveTo(r * 1.3, sgn * r * 0.41); ctx.lineTo(r * 1.48, sgn * r * 0.54);
        ctx.moveTo(r * 1.38, sgn * r * 0.39); ctx.lineTo(r * 1.48, sgn * r * 0.22);
        ctx.stroke();
      }
    }
    // kırmızı burun (parlıyor)
    var ga = ctx.globalAlpha;
    ctx.globalAlpha = ga * (0.3 + 0.2 * Math.sin(t * 4));
    ctx.fillStyle = '#ff3b3b'; circle(ctx, r * 0.6, 0, r * 0.2);
    ctx.globalAlpha = ga;
    ctx.fillStyle = '#e8182c'; ctx.strokeStyle = '#7a0a14'; ctx.lineWidth = r * 0.03;
    ctx.beginPath(); ctx.arc(r * 0.6, 0, r * 0.11, 0, PI2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.8)'; circle(ctx, r * 0.57, -r * 0.04, r * 0.035);
  }

  function decoDolphin(ctx, r, t) {
    scarf(ctx, r * 0.1, -r * 0.64, r * 0.5, r * 0.24, r, t, '#1f9d55', FUR, true);
    santaHat(ctx, r * 0.66, -r * 0.6, r * 0.6, -0.08, -1, t);
  }

  var CREATURE = {
    ahtapot: decoOctopus, kopekbaligi: decoShark, balon: decoPuffer, denizanasi: decoJelly,
    kilic: decoSwordfish, yengec: decoCrab, yunus: decoDolphin
  };

  // ---------------- dünya süsleri ----------------
  var wallSet = null, wallSrc = null;
  function exposedTop(w) {
    return !wallSet[(w.r - 1) * 1000 + w.c];
  }
  function drawGarlands(ctx, v, t) {
    var walls = v.walls;
    if (!walls) return;
    if (wallSrc !== walls) {
      wallSrc = walls; wallSet = {};
      for (var j = 0; j < walls.length; j++) wallSet[walls[j].r * 1000 + walls[j].c] = 1;
    }
    var glow = v.quality > 0, T = v.tile || 100;
    ctx.strokeStyle = WIRE; ctx.lineWidth = 2; ctx.lineCap = 'round';
    for (var i = 0; i < walls.length; i++) {
      var w = walls[i];
      if (w.x + T < v.x0 - 20 || w.x > v.x1 + 20 || w.y + T < v.y0 - 30 || w.y > v.y1 + 30) continue;
      if (!exposedTop(w)) continue;
      var x = w.x, y = w.y;
      ctx.beginPath(); ctx.moveTo(x + 6, y + 8); ctx.quadraticCurveTo(x + 50, y + 32, x + 94, y + 8); ctx.stroke();
      // ikinci derece eğri üzerindeki noktalar: t=0.2, 0.5, 0.8
      for (var k = 0; k < 3; k++) {
        var u = k === 0 ? 0.2 : k === 1 ? 0.5 : 0.8, m = 1 - u;
        var bx = m * m * (x + 6) + 2 * m * u * (x + 50) + u * u * (x + 94);
        var by = m * m * (y + 8) + 2 * m * u * (y + 32) + u * u * (y + 8);
        var ci = (w.c * 3 + w.r * 5 + k) % 5;
        bulb(ctx, bx, by + 3, 4.2, ci, twinkle(t, w.c * 7 + w.r * 3 + k), glow);
      }
      // her birkaç karoda bir sarkan süs topu
      if ((w.c * 7 + w.r * 3) % 4 === 0) {
        ctx.beginPath(); ctx.moveTo(x + 50, y + 20); ctx.lineTo(x + 50, y + 34); ctx.stroke();
        var col = (w.c + w.r) % 2 ? RED : GOLD;
        ctx.fillStyle = col; circle(ctx, x + 50, y + 44, 9);
        ctx.fillStyle = 'rgba(255,255,255,0.6)'; circle(ctx, x + 47, y + 41, 2.6);
        ctx.fillStyle = GOLD_D; ctx.fillRect(x + 46.5, y + 33, 7, 4);
        ctx.strokeStyle = WIRE;
      }
    }
  }

  function drawClamBow(ctx, v, t) {
    var x = v.clam.x, y = v.clam.y - v.clam.lift;
    if (x < v.x0 - 150 || x > v.x1 + 150 || y < v.y0 - 150 || y > v.y1 + 150) return;
    // kapağın şekline kırpılmış kurdele
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x - 88, y + 6);
    for (var i = 0; i <= 8; i++) {
      var a = Math.PI + i / 8 * Math.PI, rr = 88 + (i % 2 ? 6 : 0);
      ctx.lineTo(x + Math.cos(a) * rr, y + 6 + Math.sin(a) * rr * 0.62);
    }
    ctx.quadraticCurveTo(x, y + 26, x - 88, y + 6);
    ctx.clip();
    ctx.fillStyle = RED; ctx.fillRect(x - 10, y - 70, 20, 100);
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(x - 6, y - 70, 3, 100);
    ctx.restore();
    // fiyonk
    var by = y - 50, wob = Math.sin(t * 2) * 0.06;
    ctx.fillStyle = RED; ctx.strokeStyle = RED_D; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(x - 3, by + 4); ctx.lineTo(x - 16, by + 30); ctx.lineTo(x - 7, by + 27); ctx.lineTo(x - 2, by + 34); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 3, by + 4); ctx.lineTo(x + 16, by + 30); ctx.lineTo(x + 7, by + 27); ctx.lineTo(x + 2, by + 34); ctx.closePath(); ctx.fill(); ctx.stroke();
    for (var s = -1; s <= 1; s += 2) {
      ctx.beginPath(); ctx.ellipse(x + s * 17, by - 2, 18, 10, s * (0.35 + wob), 0, PI2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = RED_D; ctx.beginPath(); ctx.ellipse(x + s * 15, by - 1, 7, 4, s * 0.35, 0, PI2); ctx.fill();
      ctx.fillStyle = RED;
    }
    circle(ctx, x, by, 7.5); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.45)'; circle(ctx, x - 2, by - 2.5, 2.4);
  }

  function drawTree(ctx, x, y, t, glow, seed) {
    ctx.translate(x, y); ctx.scale(1.25, 1.25); x = 0; y = 0;
    ctx.fillStyle = 'rgba(0,30,40,0.3)';
    ctx.beginPath(); ctx.ellipse(x, y + 8, 46, 16, 0, 0, PI2); ctx.fill();
    ctx.fillStyle = '#7a4a2a'; ctx.fillRect(x - 7, y - 10, 14, 18);
    var tiers = [[0, 44, 36], [-28, 36, 32], [-54, 26, 28]], i;
    for (i = 0; i < 3; i++) {
      var ty = y - 6 + tiers[i][0], hw = tiers[i][1], h = tiers[i][2];
      ctx.fillStyle = i % 2 ? '#2fae63' : '#23934f';
      ctx.beginPath();
      ctx.moveTo(x, ty - h - 12);
      ctx.quadraticCurveTo(x - hw * 0.4, ty - h * 0.4, x - hw, ty);
      ctx.quadraticCurveTo(x, ty + 10, x + hw, ty);
      ctx.quadraticCurveTo(x + hw * 0.4, ty - h * 0.4, x, ty - h - 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(200,255,210,0.35)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x - hw + 6, ty - 2); ctx.quadraticCurveTo(x, ty + 7, x + hw - 6, ty - 2); ctx.stroke();
    }
    // girland ışıkları
    var n = 0;
    for (i = 0; i < 3; i++) {
      var gy = y - 10 + tiers[i][0], gw = tiers[i][1] * 0.8;
      for (var k = 0; k < 4 - i; k++) {
        var f = (k + 0.5) / (4 - i);
        bulb(ctx, x - gw + f * gw * 2, gy - Math.sin(f * Math.PI) * -4, 3.6, n + seed, twinkle(t, n + seed * 3), glow);
        n++;
      }
    }
    goldStar(ctx, x, y - 6 - 54 - 26 - 14, 9, t);
    // hediye kutuları
    ctx.fillStyle = RED; ctx.fillRect(x + 22, y - 4, 18, 15);
    ctx.fillStyle = GOLD; ctx.fillRect(x + 29, y - 4, 4, 15); ctx.fillRect(x + 22, y + 2, 18, 3);
    ctx.fillStyle = '#4db2ff'; ctx.fillRect(x - 40, y - 1, 15, 12);
    ctx.fillStyle = FUR; ctx.fillRect(x - 34, y - 1, 3, 12); ctx.fillRect(x - 40, y + 4, 15, 2.5);
  }
  function drawTrees(ctx, v, t) {
    var glow = v.quality > 0, sp = [v.spawns.blue, v.spawns.red];
    for (var i = 0; i < 2; i++) {
      var s = sp[i], top = s.y < v.mapH / 2;
      var y = top ? 175 : v.mapH - 155;
      for (var j = -1; j <= 1; j += 2) {
        var x = s.x + j * 500;
        if (x < v.x0 - 80 || x > v.x1 + 80 || y < v.y0 - 40 || y > v.y1 + 140) continue;
        ctx.save(); drawTree(ctx, x, y, t, glow, i * 2 + (j > 0 ? 1 : 0)); ctx.restore();
      }
    }
  }

  // ---------------- ekran uzayı: deniz karı ----------------
  var SNOW_N = 80;
  var snow = new Float32Array(SNOW_N * 5);
  (function () {
    var seed = 20261225;
    function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    for (var i = 0; i < SNOW_N; i++) {
      snow[i * 5] = rnd(); snow[i * 5 + 1] = rnd();
      snow[i * 5 + 2] = 1.4 + rnd() * 2;       // boyut
      snow[i * 5 + 3] = 14 + rnd() * 22;       // düşüş hızı px/sn
      snow[i * 5 + 4] = rnd() * PI2;           // salınım fazı
    }
  })();
  function drawSnow(ctx, w, h, t, v) {
    if (reduceMotion || v.demo) return;
    var n = v.quality >= 2 ? SNOW_N : v.quality === 1 ? 48 : 24;
    var px = v.x0 * v.zoom * 0.3, py = v.y0 * v.zoom * 0.3;
    for (var pass = 0; pass < 2; pass++) {
      ctx.fillStyle = pass ? 'rgba(248,253,255,0.85)' : 'rgba(230,247,255,0.6)';
      ctx.beginPath();
      for (var i = 0; i < n; i++) {
        var o = i * 5, sz = snow[o + 2];
        if ((sz > 2.4) !== (pass === 1)) continue;
        var x = snow[o] * (w + 20) + Math.sin(t * 0.7 + snow[o + 4]) * 12 - px * (sz / 2.8);
        var y = snow[o + 1] * (h + 20) + t * snow[o + 3] - py * (sz / 2.8);
        x = ((x % (w + 20)) + (w + 20)) % (w + 20) - 10;
        y = ((y % (h + 20)) + (h + 20)) % (h + 20) - 10;
        ctx.moveTo(x + sz, y); ctx.arc(x, y, sz, 0, PI2);
      }
      ctx.fill();
    }
  }

  SE.registerTheme({
    id: 'newyear',
    decorateCreature: function (ctx, charId, r, angle, t, opts, frame) {
      var fn = CREATURE[charId];
      if (fn) fn(ctx, r, t, frame);
    },
    drawWorldGround: function (ctx, view, t) {
      drawClamBow(ctx, view, t);
      drawTrees(ctx, view, t);
    },
    drawWorldTop: function (ctx, view, t) { drawGarlands(ctx, view, t); },
    drawScreen: function (ctx, w, h, t, view) { drawSnow(ctx, w, h, t, view); }
  });
})();
