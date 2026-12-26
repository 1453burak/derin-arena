/* Derin Arena - karakter verisi ve canlı çizimleri (Oyun Motoru modülü) */
(function () {
  'use strict';
  var SE = window.SeaEngine = window.SeaEngine || {};

  // stats: UI için 1-5 puan. kit: motorun kullandığı gerçek değerler.
  SE.CHARACTERS = [
    {
      id: 'ahtapot', name: 'Mürekkep', species: 'Ahtapot', role: 'Kontrol',
      description: 'Sekiz kollu kurnaz strateji ustası. Rakiplerini mürekkep bulutlarıyla yavaşlatır ve köşeye sıkıştırır.',
      color: '#9b59b6',
      stats: { hp: 3, speed: 3, damage: 4, range: 4, reload: 4 },
      attackName: 'Mürekkep Üçlüsü', attackDesc: 'Yelpaze şeklinde üç mürekkep damlası fırlatır.',
      superName: 'Kara Bulut', superDesc: 'Hedef noktaya bir mürekkep bulutu atar; içindeki rakipleri yavaşlatır ve sürekli hasar verir.',
      kit: { hp: 3800, speed: 230, radius: 30, range: 580, reload: 1.3, cd: 0.4, superCost: 3400, prefDist: 400, superRange: 600 }
    },
    {
      id: 'kopekbaligi', name: 'Dişli', species: 'Köpekbalığı', role: 'Saldırgan',
      description: 'Dalgaların korkusuz avcısı. Yakın mesafede ısırıklarıyla çok tehlikelidir, dayanıklılığı yüksektir.',
      color: '#5b7c99',
      stats: { hp: 4, speed: 4, damage: 5, range: 2, reload: 5 },
      attackName: 'Diş Fırtınası', attackDesc: 'Kısa menzilde üç keskin diş saçar.',
      superName: 'Av Atılışı', superDesc: 'Nişan yönünde hızla atılır, yolundaki rakiplere ağır hasar verip savurur.',
      kit: { hp: 5400, speed: 255, radius: 31, range: 380, reload: 1.05, cd: 0.35, superCost: 3200, prefDist: 150, superRange: 460 }
    },
    {
      id: 'balon', name: 'Diken', species: 'Balon balığı', role: 'Tank',
      description: 'Sevimli ama dikenli! Çok dayanıklıdır; sinirlenince şişip dev bir diken topuna dönüşür.',
      color: '#f4c542',
      stats: { hp: 5, speed: 3, damage: 3, range: 2, reload: 4 },
      attackName: 'Diken Yelpazesi', attackDesc: 'Önündeki geniş alana altı diken fırlatır.',
      superName: 'Şişme Kalkanı', superDesc: 'Şişip büyür: çevresini iter ve hasar verir, kısa süre aldığı hasar çok azalır.',
      kit: { hp: 7000, speed: 230, radius: 33, range: 430, reload: 1.3, cd: 0.4, superCost: 3000, prefDist: 200, superRange: 230 }
    },
    {
      id: 'denizanasi', name: 'Işıltı', species: 'Denizanası', role: 'Destek',
      description: 'Karanlık sularda parlayan elektrikli şifacı. Yıldırımları rakipler arasında sıçrar.',
      color: '#ff6fb5',
      stats: { hp: 3, speed: 3, damage: 4, range: 4, reload: 4 },
      attackName: 'Zincir Şimşek', attackDesc: 'Rakibe elektrik atar; şimşek yakındaki ikinci bir rakibe sıçrar.',
      superName: 'Şifa Dalgası', superDesc: 'Çevresine ışık dalgası yayar: takım arkadaşlarını iyileştirir, rakiplere hasar verip yavaşlatır.',
      kit: { hp: 3700, speed: 230, radius: 29, range: 500, reload: 1.2, cd: 0.4, superCost: 3000, prefDist: 380, superRange: 320 }
    },
    {
      id: 'kilic', name: 'Mızrak', species: 'Kılıç balığı', role: 'Keskin Nişancı',
      description: 'Okyanusun en hızlı nişancısı. Uzun burnuyla hedefini uzaktan deler geçer.',
      color: '#2e6fd8',
      stats: { hp: 2, speed: 3, damage: 4, range: 5, reload: 2 },
      attackName: 'Delici Atış', attackDesc: 'Rakiplerin içinden geçen uzun menzilli bir su mızrağı fırlatır.',
      superName: 'Okyanus Işını', superDesc: 'Duvarların bile içinden geçen dev bir su ışını yollar.',
      kit: { hp: 2600, speed: 225, radius: 28, range: 740, reload: 2.3, cd: 0.6, superCost: 4800, prefDist: 560, superRange: 900 }
    },
    {
      id: 'yengec', name: 'Kıskaç', species: 'Yengeç', role: 'Topçu',
      description: 'Yan yan yürüyen inatçı bombacı. Baloncuk bombalarını duvarların üzerinden aşırtır.',
      color: '#e8553d',
      stats: { hp: 3, speed: 2, damage: 4, range: 4, reload: 3 },
      attackName: 'Baloncuk Bombası', attackDesc: 'Duvarların üzerinden aşan, düştüğü yerde patlayan bir bomba fırlatır.',
      superName: 'Bomba Yağmuru', superDesc: 'Hedef bölgeye art arda yedi baloncuk bombası yağdırır.',
      kit: { hp: 3400, speed: 210, radius: 30, range: 600, reload: 1.65, cd: 0.5, superCost: 4000, prefDist: 470, superRange: 650 }
    },
    {
      id: 'yunus', name: 'Sonar', species: 'Yunus', role: 'Çevik Avcı',
      description: 'Okyanusun en zeki ve en güçlü yüzücüsü! Hızla dolan sonar dalgalarıyla rakipleri delip geçer, dalgaların üstünden atlayarak savaşa dalar.',
      color: '#4fa6dc',
      stats: { hp: 4, speed: 5, damage: 5, range: 4, reload: 4 },
      attackName: 'Sonar Dalgası', attackDesc: 'Giderek genişleyen bir ses dalgası yollar; yolundaki tüm rakiplerin içinden geçip her birine bir kez vurur.',
      superName: 'Dalga Atlayışı', superDesc: 'Hedef noktaya duvarların üzerinden zıplar; havadayken hasar almaz, indiği yerde rakiplere ağır hasar verip onları savurur; inişte kendisi de iyileşir ve bir an korunur.',
      kit: { hp: 4500, speed: 255, radius: 29, range: 560, reload: 1.35, cd: 0.4, superCost: 3000, prefDist: 340, superRange: 580 }
    }
  ];

  var BY_ID = {};
  SE.CHARACTERS.forEach(function (c) { BY_ID[c.id] = c; });
  SE.getCharacter = function (id) { return BY_ID[id] || SE.CHARACTERS[0]; };

  // ---------- yardımcılar ----------
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16);
    var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (amt >= 0) { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
    else { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
    return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
  }

  function eye(ctx, x, y, s, lx, ly) {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(20,20,40,0.85)';
    ctx.lineWidth = Math.max(1, s * 0.18);
    ctx.beginPath(); ctx.arc(x, y, s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    var px = x + lx * s * 0.38, py = y + ly * s * 0.38;
    ctx.fillStyle = '#16162a';
    ctx.beginPath(); ctx.arc(px, py, s * 0.58, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(px - s * 0.2, py - s * 0.22, s * 0.2, 0, Math.PI * 2); ctx.fill();
  }

  function blush(ctx, x, y, s) {
    ctx.fillStyle = 'rgba(255,120,150,0.45)';
    ctx.beginPath(); ctx.ellipse(x, y, s, s * 0.6, 0, 0, Math.PI * 2); ctx.fill();
  }

  // ---------- Ahtapot (üstten, yuvarlak) ----------
  function drawOctopus(ctx, r, t, lx, ly, col) {
    var dark = shade(col, -0.3), light = shade(col, 0.35);
    var i, s;
    for (i = 0; i < 8; i++) {
      var a = i / 8 * Math.PI * 2 + Math.PI / 8;
      var pts = [];
      var x = Math.cos(a) * r * 0.45, y = Math.sin(a) * r * 0.45, ang = a;
      var seg = 7, len = r * 1.25 / seg;
      pts.push([x, y, ang]);
      for (s = 1; s <= seg; s++) {
        ang = a + Math.sin(t * 5 + i * 1.3 - s * 0.7) * 0.32 * (s / seg) + 0.12 * s / seg;
        x += Math.cos(ang) * len; y += Math.sin(ang) * len;
        pts.push([x, y, ang]);
      }
      ctx.fillStyle = dark;
      ctx.beginPath();
      for (s = 0; s < pts.length; s++) {
        var w = r * (0.3 - 0.25 * s / seg);
        var p = pts[s];
        ctx[s === 0 ? 'moveTo' : 'lineTo'](p[0] + Math.cos(p[2] + Math.PI / 2) * w, p[1] + Math.sin(p[2] + Math.PI / 2) * w);
      }
      for (s = pts.length - 1; s >= 0; s--) {
        var w2 = r * (0.3 - 0.25 * s / seg), p2 = pts[s];
        ctx.lineTo(p2[0] + Math.cos(p2[2] - Math.PI / 2) * w2, p2[1] + Math.sin(p2[2] - Math.PI / 2) * w2);
      }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = light;
      for (s = 2; s < pts.length - 1; s += 2) {
        ctx.beginPath(); ctx.arc(pts[s][0], pts[s][1], r * 0.06, 0, Math.PI * 2); ctx.fill();
      }
    }
    var g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 0.9);
    g.addColorStop(0, light); g.addColorStop(0.6, col); g.addColorStop(1, dark);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, -r * 0.05, r * 0.8, r * 0.85, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.arc(-r * 0.35, -r * 0.45, r * 0.12, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(r * 0.4, -r * 0.4, r * 0.08, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(-r * 0.05, -r * 0.62, r * 0.07, 0, Math.PI * 2); ctx.fill();
    var ox = lx * r * 0.18, oy = ly * r * 0.15;
    eye(ctx, ox - r * 0.3, oy - r * 0.05, r * 0.24, lx, ly);
    eye(ctx, ox + r * 0.3, oy - r * 0.05, r * 0.24, lx, ly);
    blush(ctx, ox - r * 0.5, oy + r * 0.25, r * 0.12);
    blush(ctx, ox + r * 0.5, oy + r * 0.25, r * 0.12);
    ctx.strokeStyle = '#2a1033'; ctx.lineWidth = r * 0.07; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(ox, oy + r * 0.22, r * 0.12, 0.2, Math.PI - 0.2); ctx.stroke();
  }

  // ---------- Köpekbalığı (yandan, +x yönüne bakar) ----------
  function drawShark(ctx, r, t, col) {
    var L = r * 1.3, dark = shade(col, -0.3), light = shade(col, 0.25);
    var wag = Math.sin(t * 8) * 0.18;
    // kuyruk
    ctx.save(); ctx.translate(-L * 0.78, 0); ctx.rotate(wag);
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.moveTo(r * 0.1, 0); ctx.lineTo(-r * 0.62, -r * 0.7);
    ctx.quadraticCurveTo(-r * 0.32, 0, -r * 0.58, r * 0.52); ctx.closePath(); ctx.fill();
    ctx.restore();
    // sırt yüzgeci
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.moveTo(-r * 0.3, -r * 0.45);
    ctx.quadraticCurveTo(-r * 0.15, -r * 1.12, r * 0.28, -r * 0.5); ctx.closePath(); ctx.fill();
    // gövde
    ctx.beginPath();
    ctx.moveTo(L, r * 0.05);
    ctx.bezierCurveTo(L, -r * 0.6, -L * 0.3, -r * 0.68, -L * 0.88, -r * 0.08);
    ctx.lineTo(-L * 0.88, r * 0.08);
    ctx.bezierCurveTo(-L * 0.3, r * 0.62, L * 0.92, r * 0.55, L, r * 0.05);
    ctx.closePath();
    var g = ctx.createLinearGradient(0, -r * 0.6, 0, r * 0.6);
    g.addColorStop(0, dark); g.addColorStop(0.45, col); g.addColorStop(1, light);
    ctx.fillStyle = g; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = '#eef3f7';
    ctx.beginPath(); ctx.ellipse(L * 0.15, r * 0.5, L * 0.85, r * 0.34, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // göğüs yüzgeci
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.moveTo(r * 0.15, r * 0.3);
    ctx.quadraticCurveTo(-r * 0.05, r * (0.85 + Math.sin(t * 8) * 0.06), -r * 0.45, r * 0.85);
    ctx.quadraticCurveTo(-r * 0.15, r * 0.45, -r * 0.1, r * 0.3); ctx.closePath(); ctx.fill();
    // solungaçlar
    ctx.strokeStyle = 'rgba(20,30,50,0.5)'; ctx.lineWidth = r * 0.05; ctx.lineCap = 'round';
    for (var i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.arc(L * 0.28 - i * r * 0.13, 0, r * 0.22, -0.9, 0.5); ctx.stroke();
    }
    // ağız + dişler
    ctx.strokeStyle = '#1d2733'; ctx.lineWidth = r * 0.06;
    ctx.beginPath(); ctx.moveTo(L * 0.55, r * 0.22); ctx.quadraticCurveTo(L * 0.78, r * 0.36, L * 0.95, r * 0.18); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    for (i = 0; i < 3; i++) {
      var tx = L * (0.62 + i * 0.1);
      ctx.beginPath(); ctx.moveTo(tx, r * 0.27); ctx.lineTo(tx + r * 0.05, r * 0.38); ctx.lineTo(tx + r * 0.1, r * 0.26); ctx.closePath(); ctx.fill();
    }
    // göz (kararlı kaş)
    eye(ctx, L * 0.58, -r * 0.14, r * 0.2, 1, 0.1);
    ctx.strokeStyle = '#1d2733'; ctx.lineWidth = r * 0.07;
    ctx.beginPath(); ctx.moveTo(L * 0.42, -r * 0.42); ctx.lineTo(L * 0.75, -r * 0.3); ctx.stroke();
  }

  // ---------- Balon balığı (yandan) ----------
  function drawPuffer(ctx, r, t, col) {
    var R = r * 0.85, dark = shade(col, -0.35), light = shade(col, 0.45);
    var i, n = 16;
    // kuyruk
    ctx.save(); ctx.translate(-R * 0.95, 0); ctx.rotate(Math.sin(t * 9) * 0.3);
    ctx.fillStyle = shade(col, -0.15);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-R * 0.5, -R * 0.38);
    ctx.quadraticCurveTo(-R * 0.35, 0, -R * 0.5, R * 0.38); ctx.closePath(); ctx.fill();
    ctx.restore();
    // dikenler
    ctx.fillStyle = dark;
    for (i = 0; i < n; i++) {
      var a = i / n * Math.PI * 2;
      if (Math.cos(a) < -0.85) continue;
      var c = Math.cos(a), s = Math.sin(a), pc = Math.cos(a + 0.16), ps = Math.sin(a + 0.16), mc = Math.cos(a - 0.16), ms = Math.sin(a - 0.16);
      ctx.beginPath();
      ctx.moveTo(mc * R * 0.92, ms * R * 0.92);
      ctx.lineTo(c * R * 1.3, s * R * 1.3);
      ctx.lineTo(pc * R * 0.92, ps * R * 0.92);
      ctx.closePath(); ctx.fill();
    }
    // gövde
    var g = ctx.createRadialGradient(-R * 0.2, -R * 0.35, R * 0.1, 0, 0, R);
    g.addColorStop(0, light); g.addColorStop(0.7, col); g.addColorStop(1, shade(col, -0.2));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = 'rgba(255,250,225,0.85)';
    ctx.beginPath(); ctx.ellipse(R * 0.1, R * 0.75, R * 1.0, R * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // benekler
    ctx.fillStyle = 'rgba(120,80,20,0.45)';
    var sp = [[-0.45, -0.35], [-0.15, -0.6], [-0.55, 0.05], [0.05, -0.3], [-0.3, -0.1]];
    for (i = 0; i < sp.length; i++) { ctx.beginPath(); ctx.arc(sp[i][0] * R, sp[i][1] * R, R * 0.07, 0, Math.PI * 2); ctx.fill(); }
    // yan yüzgeç
    ctx.fillStyle = shade(col, -0.1);
    ctx.beginPath(); ctx.ellipse(-R * 0.1, R * 0.15, R * 0.28, R * 0.14, -0.5 + Math.sin(t * 10) * 0.35, 0, Math.PI * 2); ctx.fill();
    // göz + ağız
    eye(ctx, R * 0.38, -R * 0.25, R * 0.28, 1, 0);
    blush(ctx, R * 0.5, R * 0.12, R * 0.12);
    ctx.fillStyle = '#e0607a'; ctx.strokeStyle = '#7a2a3a'; ctx.lineWidth = R * 0.05;
    ctx.beginPath(); ctx.ellipse(R * 0.93, R * 0.12, R * 0.09, R * 0.12, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  // ---------- Denizanası (önden) ----------
  function drawJelly(ctx, r, t, lx, ly, col) {
    var pulse = 1 + Math.sin(t * 3) * 0.06, bob = Math.sin(t * 3) * r * 0.05;
    var i, k;
    ctx.save(); ctx.translate(0, bob - r * 0.15);
    // ışıma
    var gl = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, r * 1.5);
    gl.addColorStop(0, 'rgba(255,170,220,0.35)'); gl.addColorStop(1, 'rgba(255,170,220,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, 0, r * 1.5, 0, Math.PI * 2); ctx.fill();
    // dokunaçlar
    ctx.lineCap = 'round';
    for (i = 0; i < 6; i++) {
      var bx = (-0.62 + i * 0.25) * r;
      ctx.strokeStyle = i % 2 ? 'rgba(255,190,230,0.85)' : 'rgba(180,230,255,0.85)';
      ctx.lineWidth = r * 0.07;
      ctx.beginPath(); ctx.moveTo(bx, r * 0.25);
      for (k = 1; k <= 6; k++) {
        var yy = r * 0.25 + k * r * 0.2;
        ctx.lineTo(bx + Math.sin(t * 4 + i * 1.7 + k * 0.8) * r * 0.12 * (k / 6 + 0.3), yy);
      }
      ctx.stroke();
    }
    // ağız kolları
    ctx.fillStyle = 'rgba(255,140,200,0.6)';
    for (i = -1; i <= 1; i += 2) {
      ctx.beginPath(); ctx.moveTo(i * r * 0.12, r * 0.2);
      ctx.quadraticCurveTo(i * r * 0.35 + Math.sin(t * 3 + i) * r * 0.1, r * 0.7, i * r * 0.1, r * 1.05);
      ctx.quadraticCurveTo(i * r * 0.05, r * 0.6, 0, r * 0.2); ctx.closePath(); ctx.fill();
    }
    // çan
    var bw = r * 0.95 * pulse, bh = r * 0.85 / pulse;
    ctx.beginPath();
    ctx.moveTo(-bw, r * 0.25);
    ctx.bezierCurveTo(-bw, -bh * 1.25, bw, -bh * 1.25, bw, r * 0.25);
    for (i = 0; i < 5; i++) {
      var x1 = bw - (i + 1) * (2 * bw / 5), xm = bw - (i + 0.5) * (2 * bw / 5);
      ctx.quadraticCurveTo(xm, r * 0.45, x1, r * 0.25);
    }
    ctx.closePath();
    var g = ctx.createRadialGradient(-r * 0.25, -r * 0.45, r * 0.1, 0, -r * 0.1, r * 1.1);
    g.addColorStop(0, 'rgba(255,240,250,0.98)'); g.addColorStop(0.5, shade(col, 0.25)); g.addColorStop(1, shade(col, -0.15));
    ctx.fillStyle = g; ctx.globalAlpha *= 0.95; ctx.fill(); ctx.globalAlpha /= 0.95;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = r * 0.05; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath(); ctx.ellipse(-r * 0.4, -r * 0.45, r * 0.18, r * 0.1, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    for (i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc((-0.45 + i * 0.3) * r, r * 0.12, r * 0.06, 0, Math.PI * 2); ctx.fill(); }
    var ox = lx * r * 0.15, oy = ly * r * 0.1;
    eye(ctx, ox - r * 0.28, oy - r * 0.2, r * 0.2, lx, ly);
    eye(ctx, ox + r * 0.28, oy - r * 0.2, r * 0.2, lx, ly);
    blush(ctx, ox - r * 0.5, oy + r * 0.02, r * 0.11); blush(ctx, ox + r * 0.5, oy + r * 0.02, r * 0.11);
    ctx.strokeStyle = '#6a1a44'; ctx.lineWidth = r * 0.06;
    ctx.beginPath(); ctx.arc(ox, oy + r * 0.0, r * 0.1, 0.2, Math.PI - 0.2); ctx.stroke();
    ctx.restore();
  }

  // ---------- Kılıç balığı (yandan) ----------
  function drawSwordfish(ctx, r, t, col) {
    var L = r * 1.25, dark = shade(col, -0.35), light = shade(col, 0.3);
    var wag = Math.sin(t * 9) * 0.2;
    // kılıç
    ctx.fillStyle = '#d9e2ea'; ctx.strokeStyle = '#8796a5'; ctx.lineWidth = r * 0.03;
    ctx.beginPath(); ctx.moveTo(L * 0.8, -r * 0.1); ctx.lineTo(L * 1.95, -r * 0.01); ctx.lineTo(L * 0.8, r * 0.07); ctx.closePath();
    ctx.fill(); ctx.stroke();
    // kuyruk (hilal)
    ctx.save(); ctx.translate(-L * 0.85, 0); ctx.rotate(wag);
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.moveTo(r * 0.1, 0);
    ctx.quadraticCurveTo(-r * 0.2, -r * 0.3, -r * 0.5, -r * 0.8);
    ctx.quadraticCurveTo(-r * 0.25, 0, -r * 0.5, r * 0.8);
    ctx.quadraticCurveTo(-r * 0.2, r * 0.3, r * 0.1, 0); ctx.fill();
    ctx.restore();
    // yelken yüzgeç
    ctx.fillStyle = shade(col, -0.15);
    ctx.beginPath(); ctx.moveTo(-L * 0.45, -r * 0.3);
    ctx.quadraticCurveTo(-L * 0.1, -r * 1.25, L * 0.25, -r * 1.0);
    ctx.quadraticCurveTo(L * 0.3, -r * 0.6, L * 0.45, -r * 0.3); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = r * 0.04;
    for (var i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(-L * 0.3 + i * L * 0.18, -r * 0.35); ctx.lineTo(-L * 0.15 + i * L * 0.12, -r * 0.95); ctx.stroke();
    }
    // gövde
    ctx.beginPath();
    ctx.moveTo(L * 0.95, 0);
    ctx.bezierCurveTo(L * 0.8, -r * 0.48, -L * 0.4, -r * 0.45, -L * 0.88, -r * 0.06);
    ctx.lineTo(-L * 0.88, r * 0.06);
    ctx.bezierCurveTo(-L * 0.4, r * 0.45, L * 0.8, r * 0.45, L * 0.95, 0);
    ctx.closePath();
    var g = ctx.createLinearGradient(0, -r * 0.45, 0, r * 0.45);
    g.addColorStop(0, dark); g.addColorStop(0.45, col); g.addColorStop(0.6, '#cfdde8'); g.addColorStop(1, '#ffffff');
    ctx.fillStyle = g; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    for (i = 0; i < 4; i++) { ctx.fillRect(-L * 0.5 + i * L * 0.28, -r * 0.5, r * 0.08, r * 1); }
    ctx.restore();
    // göğüs yüzgeci
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.moveTo(L * 0.3, r * 0.2);
    ctx.quadraticCurveTo(L * 0.05, r * (0.7 + Math.sin(t * 9) * 0.05), -L * 0.15, r * 0.72);
    ctx.quadraticCurveTo(L * 0.05, r * 0.35, L * 0.1, r * 0.2); ctx.closePath(); ctx.fill();
    eye(ctx, L * 0.6, -r * 0.1, r * 0.18, 1, 0);
    ctx.strokeStyle = '#0f2340'; ctx.lineWidth = r * 0.06; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(L * 0.45, -r * 0.33); ctx.lineTo(L * 0.76, -r * 0.27); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(L * 0.7, r * 0.17); ctx.quadraticCurveTo(L * 0.8, r * 0.22, L * 0.88, r * 0.12); ctx.stroke();
  }

  // ---------- Yengeç (üstten, kıskaçlar +x yönünde) ----------
  function drawCrab(ctx, r, t, col) {
    var dark = shade(col, -0.35), light = shade(col, 0.35);
    var i, sgn;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // bacaklar
    ctx.strokeStyle = dark; ctx.lineWidth = r * 0.13;
    for (sgn = -1; sgn <= 1; sgn += 2) {
      for (i = 0; i < 3; i++) {
        var bx = -r * 0.4 + i * r * 0.28, by = sgn * r * 0.7;
        var w = Math.sin(t * 12 + i * 2 + sgn) * r * 0.1;
        ctx.beginPath(); ctx.moveTo(bx, by);
        ctx.lineTo(bx - r * 0.12 + w, by + sgn * r * 0.4);
        ctx.lineTo(bx - r * 0.3 + w, by + sgn * r * 0.62);
        ctx.stroke();
      }
    }
    // kollar + kıskaçlar
    var snap = (Math.sin(t * 6) + 1) * 0.18;
    for (sgn = -1; sgn <= 1; sgn += 2) {
      ctx.strokeStyle = col; ctx.lineWidth = r * 0.18;
      ctx.beginPath(); ctx.moveTo(r * 0.3, sgn * r * 0.5); ctx.lineTo(r * 0.72, sgn * r * 0.78); ctx.stroke();
      ctx.save(); ctx.translate(r * 0.95, sgn * r * 0.72);
      ctx.fillStyle = col; ctx.strokeStyle = dark; ctx.lineWidth = r * 0.05;
      // alt çene
      ctx.save(); ctx.rotate(sgn * (0.25 + snap));
      ctx.beginPath(); ctx.ellipse(r * 0.12, -sgn * r * 0.06, r * 0.3, r * 0.13, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
      // üst çene
      ctx.save(); ctx.rotate(-sgn * (0.25 + snap));
      ctx.beginPath(); ctx.ellipse(r * 0.12, sgn * r * 0.08, r * 0.32, r * 0.17, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.beginPath(); ctx.arc(-r * 0.08, 0, r * 0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    // kabuk
    var g = ctx.createRadialGradient(-r * 0.2, -r * 0.3, r * 0.1, 0, 0, r);
    g.addColorStop(0, light); g.addColorStop(0.65, col); g.addColorStop(1, dark);
    ctx.fillStyle = g; ctx.strokeStyle = dark; ctx.lineWidth = r * 0.05;
    ctx.beginPath(); ctx.ellipse(0, 0, r * 0.72, r * 0.92, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,230,200,0.35)';
    var sp = [[-0.3, -0.4], [-0.1, 0.45], [-0.4, 0.15], [0.1, -0.15], [-0.25, -0.05]];
    for (i = 0; i < sp.length; i++) { ctx.beginPath(); ctx.arc(sp[i][0] * r, sp[i][1] * r, r * 0.07, 0, Math.PI * 2); ctx.fill(); }
    // göz sapları
    for (sgn = -1; sgn <= 1; sgn += 2) {
      ctx.strokeStyle = dark; ctx.lineWidth = r * 0.08;
      ctx.beginPath(); ctx.moveTo(r * 0.5, sgn * r * 0.2); ctx.lineTo(r * 0.82, sgn * r * 0.26); ctx.stroke();
      eye(ctx, r * 0.86, sgn * r * 0.27, r * 0.16, 1, 0);
    }
    ctx.strokeStyle = '#4a1208'; ctx.lineWidth = r * 0.06;
    ctx.beginPath(); ctx.arc(r * 0.35, 0, r * 0.14, -1.2, 1.2); ctx.stroke();
  }

  // ---------- Yunus (yandan, +x yönüne bakar) ----------
  function drawDolphin(ctx, r, t, col) {
    var L = r * 1.25, dark = shade(col, -0.32), light = shade(col, 0.3);
    var wag = Math.sin(t * 7) * 0.22;
    // kuyruk sapı + yüzgeçler (flukes)
    ctx.save(); ctx.translate(-L * 0.8, r * 0.02); ctx.rotate(wag);
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(r * 0.12, -r * 0.1);
    ctx.lineTo(-r * 0.22, -r * 0.05);
    ctx.quadraticCurveTo(-r * 0.4, -r * 0.55, -r * 0.72, -r * 0.62);
    ctx.quadraticCurveTo(-r * 0.5, -r * 0.2, -r * 0.42, 0);
    ctx.quadraticCurveTo(-r * 0.5, r * 0.2, -r * 0.72, r * 0.62);
    ctx.quadraticCurveTo(-r * 0.4, r * 0.55, -r * 0.22, r * 0.05);
    ctx.lineTo(r * 0.12, r * 0.1);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    // sırt yüzgeci (geriye kıvrık)
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.moveTo(-r * 0.35, -r * 0.42);
    ctx.quadraticCurveTo(-r * 0.2, -r * 0.75, -r * 0.5, -r * 1.02);
    ctx.quadraticCurveTo(r * 0.12, -r * 0.82, r * 0.22, -r * 0.46);
    ctx.closePath(); ctx.fill();
    // gagası (rostrum)
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(L * 0.72, -r * 0.08);
    ctx.quadraticCurveTo(L * 1.1, -r * 0.1, L * 1.3, r * 0.04);
    ctx.quadraticCurveTo(L * 1.32, r * 0.13, L * 1.22, r * 0.16);
    ctx.quadraticCurveTo(L * 1.0, r * 0.24, L * 0.7, r * 0.22);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#eef6fb';
    ctx.beginPath();
    ctx.moveTo(L * 0.75, r * 0.12); ctx.quadraticCurveTo(L * 1.05, r * 0.12, L * 1.24, r * 0.12);
    ctx.quadraticCurveTo(L * 1.0, r * 0.25, L * 0.72, r * 0.24); ctx.closePath(); ctx.fill();
    // gövde (yuvarlak alın / melon)
    ctx.beginPath();
    ctx.moveTo(L * 0.8, r * 0.18);
    ctx.bezierCurveTo(L * 1.02, -r * 0.3, L * 0.8, -r * 0.74, L * 0.3, -r * 0.68);
    ctx.bezierCurveTo(-L * 0.25, -r * 0.62, -L * 0.6, -r * 0.3, -L * 0.88, -r * 0.08);
    ctx.lineTo(-L * 0.88, r * 0.1);
    ctx.bezierCurveTo(-L * 0.5, r * 0.45, L * 0.3, r * 0.6, L * 0.8, r * 0.18);
    ctx.closePath();
    var g = ctx.createLinearGradient(0, -r * 0.6, 0, r * 0.55);
    g.addColorStop(0, dark); g.addColorStop(0.45, col); g.addColorStop(1, light);
    ctx.fillStyle = g; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = '#eef6fb';
    ctx.beginPath(); ctx.ellipse(L * 0.2, r * 0.52, L * 0.9, r * 0.3, -0.06, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath(); ctx.ellipse(L * 0.35, -r * 0.38, L * 0.32, r * 0.1, -0.15, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // hava deliği
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.ellipse(L * 0.22, -r * 0.63, r * 0.07, r * 0.035, 0, 0, Math.PI * 2); ctx.fill();
    // göğüs yüzgeci
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.moveTo(L * 0.25, r * 0.26);
    ctx.quadraticCurveTo(L * 0.05, r * (0.72 + Math.sin(t * 7) * 0.06), -L * 0.22, r * 0.78);
    ctx.quadraticCurveTo(-L * 0.02, r * 0.42, L * 0.02, r * 0.28); ctx.closePath(); ctx.fill();
    // gülümseme
    ctx.strokeStyle = 'rgba(25,45,70,0.8)'; ctx.lineWidth = r * 0.05; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(L * 0.66, r * 0.16); ctx.quadraticCurveTo(L * 0.95, r * 0.22, L * 1.2, r * 0.12); ctx.stroke();
    ctx.beginPath(); ctx.arc(L * 0.64, r * 0.11, r * 0.06, 0.2, 2.2); ctx.stroke();
    // dost canlısı göz
    eye(ctx, L * 0.52, -r * 0.2, r * 0.23, 1, 0.1);
    blush(ctx, L * 0.66, r * 0.04, r * 0.1);
    // parıltı
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.arc(L * 0.72, -r * 0.48, r * 0.06, 0, Math.PI * 2); ctx.fill();
  }

  // ---------- Tema kancaları (genel süsleme altyapısı) ----------
  // Temalar SADECE görseldir: oynanışa, çarpışmaya, ağ protokolüne dokunmaz. Hiç tema kayıtlı değilse
  // hiçbir kanca çağrılmaz (tek bir uzunluk kontrolü) ve oyun aynen eskisi gibi çizilir.
  // Ayrıntılar: CONTRACT.md -> "Tema kancaları".
  var THEMES = SE.themes = [];
  SE.registerTheme = function (theme) {
    if (!theme || typeof theme !== 'object') return;
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i] === theme || (theme.id && THEMES[i].id === theme.id)) return;
    theme._off = {};
    THEMES.push(theme);
    if (theme.id && typeof document !== 'undefined') {
      var cls = 'theme-' + String(theme.id).replace(/[^a-z0-9_-]/gi, '');
      var addCls = function () { if (document.body) document.body.classList.add(cls); };
      if (document.body) addCls();
      else document.addEventListener('DOMContentLoaded', addCls);
    }
  };
  SE.hasThemes = function () { return THEMES.length > 0; };
  // Kancayı tüm temalarda çağırır. Her çağrı ctx.save/restore + try/catch ile sarılır: bir tema hatası
  // oyunu bozamaz; hata veren kanca o tema için kapatılır (konsola bir kez uyarı yazılır).
  SE.callThemeHook = function (name, ctx, a, b, c, d, e, f) {
    for (var i = 0; i < THEMES.length; i++) {
      var th = THEMES[i], fn = th[name];
      if (typeof fn !== 'function' || th._off[name]) continue;
      if (ctx) ctx.save();
      try { fn.call(th, ctx, a, b, c, d, e, f); }
      catch (err) {
        th._off[name] = true;
        if (window.console) console.warn('[Tema] "' + (th.id || '?') + '" ' + name + ' kapatıldı:', err);
      }
      if (ctx) ctx.restore();
    }
  };
  // decorateCreature'a verilen çizim çerçevesi (her çağrıda yeniden kullanılır, kare başı nesne üretilmez)
  var FRAME = { view: 'front', lx: 0, ly: 0, flipped: false };
  function decorate(ctx, id, r, angle, t, opts, view, lx, ly, flipped) {
    FRAME.view = view; FRAME.lx = lx; FRAME.ly = ly; FRAME.flipped = flipped;
    SE.callThemeHook('decorateCreature', ctx, id, r, angle, t, opts, FRAME);
  }

  var SIDE_VIEW = { kopekbaligi: drawShark, balon: drawPuffer, kilic: drawSwordfish, yunus: drawDolphin };

  /**
   * Ortak canlı çizimi. (x,y) merkez, r gövde yarıçapı, angle bakış yönü (radyan), t animasyon zamanı (sn).
   * opts: { flash: 0..1 (vuruş parlaması), alpha, portrait: bool }
   */
  SE.drawCreature = function (ctx, id, x, y, r, angle, t, opts) {
    opts = opts || {};
    var c = SE.getCharacter(id);
    ctx.save();
    ctx.translate(x, y);
    if (opts.alpha != null) ctx.globalAlpha *= opts.alpha;
    var lx = Math.cos(angle), ly = Math.sin(angle);
    if (opts.portrait) { lx = 0; ly = 0.35; }
    var themed = THEMES.length > 0;
    if (SIDE_VIEW[id]) {
      ctx.save();
      ctx.rotate(angle);
      var flip = Math.cos(angle) < 0;
      if (flip) ctx.scale(1, -1);
      SIDE_VIEW[id](ctx, r, t, c.color);
      if (themed) decorate(ctx, id, r, angle, t, opts, 'side', lx, ly, flip);
      ctx.restore();
    } else if (id === 'yengec') {
      ctx.save(); ctx.rotate(angle); drawCrab(ctx, r, t, c.color);
      if (themed) decorate(ctx, id, r, angle, t, opts, 'top', lx, ly, false);
      ctx.restore();
    } else if (id === 'denizanasi') {
      drawJelly(ctx, r, t, lx, ly, c.color);
      if (themed) decorate(ctx, id, r, angle, t, opts, 'front', lx, ly, false);
    } else {
      drawOctopus(ctx, r, t, lx, ly, c.color);
      if (themed) decorate(ctx, 'ahtapot', r, angle, t, opts, 'front', lx, ly, false);
    }
    if (opts.flash > 0) {
      ctx.globalAlpha *= clamp(opts.flash, 0, 1) * 0.55;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  };

  var PORTRAIT = {
    ahtapot: { s: 0.3, dx: 0, dy: -0.02, a: 0 },
    kopekbaligi: { s: 0.3, dx: 0, dy: 0.04, a: 0 },
    balon: { s: 0.33, dx: 0.02, dy: 0, a: 0 },
    denizanasi: { s: 0.32, dx: 0, dy: -0.08, a: 0 },
    kilic: { s: 0.22, dx: -0.12, dy: 0.06, a: 0 },
    yengec: { s: 0.3, dx: 0, dy: 0.04, a: -Math.PI / 2 },
    yunus: { s: 0.26, dx: 0.01, dy: 0.06, a: 0 }
  };

  /** Seçim ekranı portresi: ctx üzerinde (x,y) merkezli, size kutusuna sığacak şekilde çizer. */
  SE.drawCharacterPortrait = function (ctx, charId, x, y, size) {
    var p = PORTRAIT[charId] || PORTRAIT.ahtapot;
    var t = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    var round = charId === 'ahtapot' || charId === 'denizanasi';
    SE.drawCreature(ctx, charId, x + p.dx * size, y + p.dy * size, size * p.s, p.a, t, { portrait: round });
  };
})();
