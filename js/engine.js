/* Derin Arena - oyun motoru (Oyun Motoru modülü) */
(function () {
  'use strict';
  var SE = window.SeaEngine = window.SeaEngine || {};

  // ================= sabitler =================
  var TILE = 100, COLS = 24, ROWS = 30;
  var MAP_W = COLS * TILE, MAP_H = ROWS * TILE;
  var EMPTY = 0, WALL = 1, BUSH = 2;
  var STEP = 1 / 60;
  var MATCH_TIME = 150, WIN_PEARLS = 10, COUNTDOWN_TIME = 15, RESPAWN_TIME = 3;
  var PEARL_INTERVAL = 7, REGEN_DELAY = 3, REGEN_RATE = 0.12, MAX_AMMO = 3;
  var CLAM = { x: MAP_W / 2, y: MAP_H / 2 };
  var TEAM_COLOR = { blue: '#3fa9ff', red: '#ff5a5a' };
  var TEAM_DARK = { blue: '#0b3a66', red: '#6a1010' };
  var REVEAL_DIST = 190;
  // Yunus kiti: sonar dalgası (genişleyen, delici) ve dalga atlayışı inişi
  var SONAR = { speed: 950, dmg: 670, r0: 16, r1: 58 };
  var LEAP = { radius: 185, dmg: 1300, knock: 800, heal: 1000 };
  // Saldırı denge değerleri (hasar / mermi hızı)
  var ATK = {
    ahtapot: { dmg: 500, speed: 900 },
    kopekbaligi: { dmg: 520, speed: 1050 },
    balon: { dmg: 500, speed: 900 },
    denizanasi: { dmg: 950, speed: 1100 },
    kilic: { dmg: 760, speed: 1500 },
    yengec: { dmg: 880, splash: 85, superDmg: 650 }
  };
  var PI2 = Math.PI * 2;

  // Üst yarı (kırmızı taraf). Alt yarı 180° döndürülerek üretilir -> iki takım için tam simetrik.
  // '#' mercan resifi (duvar), '~' deniz yosunu (çalı), '.' boş
  var MAP_TOP = [
    '........................',
    '........................',
    '..~~~..............~~~..',
    '..~~~....######....~~~..',
    '........................',
    '.##......~~..~~......##.',
    '.##......~~..~~......##.',
    '........................',
    '~~...###........###...~~',
    '~~...#............#...~~',
    '........~~....~~........',
    '...##...~~....~~...##...',
    '...##..............##...',
    '........................',
    '.~~~.....#....#.....~~~.'
  ];

  // ================= yardımcılar =================
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function dist2(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
  function dist(ax, ay, bx, by) { return Math.sqrt(dist2(ax, ay, bx, by)); }
  function angDiff(a, b) { var d = b - a; while (d > Math.PI) d -= PI2; while (d < -Math.PI) d += PI2; return d; }
  function mulberry(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    return c;
  }
  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  }

  // ================= harita =================
  var GRID = new Uint8Array(COLS * ROWS);
  (function buildGrid() {
    for (var r = 0; r < MAP_TOP.length; r++) {
      var row = MAP_TOP[r];
      for (var c = 0; c < COLS; c++) {
        var ch = row.charAt(c);
        var v = ch === '#' ? WALL : ch === '~' ? BUSH : EMPTY;
        GRID[r * COLS + c] = v;
        GRID[(ROWS - 1 - r) * COLS + (COLS - 1 - c)] = v;
      }
    }
  })();
  function tileAt(c, r) {
    if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return WALL;
    return GRID[r * COLS + c];
  }
  function tileAtWorld(x, y) { return tileAt(Math.floor(x / TILE), Math.floor(y / TILE)); }
  function isWall(x, y) { return tileAtWorld(x, y) === WALL; }

  function segClear(x1, y1, x2, y2, pad) {
    var dx = x2 - x1, dy = y2 - y1, len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1) return !isWall(x1, y1);
    var n = Math.ceil(len / 20), px = 0, py = 0;
    if (pad) { px = -dy / len * pad; py = dx / len * pad; }
    for (var i = 0; i <= n; i++) {
      var x = x1 + dx * i / n, y = y1 + dy * i / n;
      if (isWall(x, y)) return false;
      if (pad && (isWall(x + px, y + py) || isWall(x - px, y - py))) return false;
    }
    return true;
  }

  function resolveWalls(o, r) {
    for (var it = 0; it < 2; it++) {
      var c0 = Math.floor((o.x - r) / TILE), c1 = Math.floor((o.x + r) / TILE);
      var r0 = Math.floor((o.y - r) / TILE), r1 = Math.floor((o.y + r) / TILE);
      for (var rr = r0; rr <= r1; rr++) {
        for (var c = c0; c <= c1; c++) {
          if (c < 0 || rr < 0 || c >= COLS || rr >= ROWS) continue;
          if (GRID[rr * COLS + c] !== WALL) continue;
          var bx = c * TILE, by = rr * TILE;
          var cx = clamp(o.x, bx, bx + TILE), cy = clamp(o.y, by, by + TILE);
          var dx = o.x - cx, dy = o.y - cy, d2 = dx * dx + dy * dy;
          if (d2 < r * r) {
            if (d2 > 0.0001) {
              var d = Math.sqrt(d2);
              o.x += dx / d * (r - d); o.y += dy / d * (r - d);
            } else {
              // merkez kutunun içinde: en kısa eksenden dışarı it
              var l = o.x - bx, rt = bx + TILE - o.x, t = o.y - by, b = by + TILE - o.y;
              var m = Math.min(l, rt, t, b);
              if (m === l) o.x = bx - r; else if (m === rt) o.x = bx + TILE + r;
              else if (m === t) o.y = by - r; else o.y = by + TILE + r;
            }
          }
        }
      }
    }
    o.x = clamp(o.x, r, MAP_W - r); o.y = clamp(o.y, r, MAP_H - r);
  }

  // ---- A* yol bulma (8 yön, köşe kesme yok) ----
  var NN = COLS * ROWS;
  var gS = new Float32Array(NN), came = new Int32Array(NN), stamp = new Uint32Array(NN), closedS = new Uint32Array(NN);
  var gen = 0;
  var NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  function nearestFree(c, r) {
    c = clamp(c, 0, COLS - 1); r = clamp(r, 0, ROWS - 1);
    if (tileAt(c, r) !== WALL) return r * COLS + c;
    for (var rad = 1; rad < 4; rad++) {
      for (var dy = -rad; dy <= rad; dy++) for (var dx = -rad; dx <= rad; dx++) {
        if (tileAt(c + dx, r + dy) !== WALL) return (r + dy) * COLS + (c + dx);
      }
    }
    return -1;
  }
  function findPath(sx, sy, tx, ty) {
    var s = nearestFree(Math.floor(sx / TILE), Math.floor(sy / TILE));
    var g = nearestFree(Math.floor(tx / TILE), Math.floor(ty / TILE));
    if (s < 0 || g < 0) return null;
    gen++;
    var gc = g % COLS, gr = (g / COLS) | 0;
    var heapI = [], heapF = [];
    function push(i, f) {
      heapI.push(i); heapF.push(f);
      var k = heapI.length - 1;
      while (k > 0) {
        var p = (k - 1) >> 1;
        if (heapF[p] <= heapF[k]) break;
        var ti = heapI[p]; heapI[p] = heapI[k]; heapI[k] = ti;
        var tf = heapF[p]; heapF[p] = heapF[k]; heapF[k] = tf;
        k = p;
      }
    }
    function pop() {
      var top = heapI[0], li = heapI.pop(), lf = heapF.pop();
      if (heapI.length) {
        heapI[0] = li; heapF[0] = lf;
        var k = 0, n = heapI.length;
        for (;;) {
          var a = 2 * k + 1, b = a + 1, m = k;
          if (a < n && heapF[a] < heapF[m]) m = a;
          if (b < n && heapF[b] < heapF[m]) m = b;
          if (m === k) break;
          var ti = heapI[m]; heapI[m] = heapI[k]; heapI[k] = ti;
          var tf = heapF[m]; heapF[m] = heapF[k]; heapF[k] = tf;
          k = m;
        }
      }
      return top;
    }
    function h(i) {
      var dx = Math.abs(i % COLS - gc), dy = Math.abs(((i / COLS) | 0) - gr);
      return Math.max(dx, dy) + 0.414 * Math.min(dx, dy);
    }
    stamp[s] = gen; gS[s] = 0; came[s] = -1;
    push(s, h(s));
    var found = false, guard = 0;
    while (heapI.length && guard++ < 4000) {
      var cur = pop();
      if (closedS[cur] === gen) continue;
      closedS[cur] = gen;
      if (cur === g) { found = true; break; }
      var cc = cur % COLS, cr = (cur / COLS) | 0;
      for (var k = 0; k < 8; k++) {
        var nc = cc + NB[k][0], nr = cr + NB[k][1];
        if (tileAt(nc, nr) === WALL) continue;
        if (NB[k][0] && NB[k][1] && (tileAt(cc + NB[k][0], cr) === WALL || tileAt(cc, cr + NB[k][1]) === WALL)) continue;
        var ni = nr * COLS + nc;
        if (closedS[ni] === gen) continue;
        var ng = gS[cur] + NB[k][2];
        if (stamp[ni] !== gen || ng < gS[ni]) {
          stamp[ni] = gen; gS[ni] = ng; came[ni] = cur;
          push(ni, ng + h(ni));
        }
      }
    }
    if (!found) return null;
    var path = [], i = g;
    while (i !== -1 && i !== s) {
      path.push({ x: (i % COLS) * TILE + TILE / 2, y: ((i / COLS) | 0) * TILE + TILE / 2 });
      i = came[i];
    }
    path.reverse();
    if (path.length && !isWall(tx, ty)) path[path.length - 1] = { x: tx, y: ty };
    if (!path.length) path.push({ x: tx, y: ty });
    return path;
  }

  // ================= statik görseller (bir kez üretilir) =================
  var CORALS = null, BUSHES = null, FLOOR = null, CAUSTIC = null;
  var CORAL_COLORS = ['#ff6f91', '#ff9a5c', '#c77dff', '#ffd166', '#ff5e78', '#f78fb3', '#7ae0c3'];

  function buildDecor() {
    if (CORALS) return;
    var rnd = mulberry(1337);
    CORALS = []; BUSHES = [];
    for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
      var v = GRID[r * COLS + c];
      var x = c * TILE, y = r * TILE;
      if (v === WALL) {
        var items = [], n = 3 + Math.floor(rnd() * 3);
        for (var i = 0; i < n; i++) {
          var kind = Math.floor(rnd() * 4);
          items.push({
            kind: kind, x: x + 18 + rnd() * 64, y: y + 18 + rnd() * 64,
            s: 14 + rnd() * 16, a: rnd() * PI2,
            col: CORAL_COLORS[Math.floor(rnd() * CORAL_COLORS.length)]
          });
        }
        var dots = [];
        for (i = 0; i < 6; i++) dots.push([x + 8 + rnd() * 84, y + 8 + rnd() * 84, 2 + rnd() * 3]);
        CORALS.push({ c: c, r: r, x: x, y: y, items: items, dots: dots,
          right: tileAt(c + 1, r) === WALL, down: tileAt(c, r + 1) === WALL });
      } else if (v === BUSH) {
        var fr = [];
        for (i = 0; i < 7; i++) {
          fr.push({ x: x + 10 + rnd() * 80, y: y + 25 + rnd() * 70, h: 55 + rnd() * 45, w: 7 + rnd() * 6,
            ph: rnd() * PI2, col: ['#2e9e5b', '#3cb56b', '#23804a', '#58c47a'][Math.floor(rnd() * 4)] });
        }
        fr.sort(function (a, b) { return a.y - b.y; });
        BUSHES.push({ c: c, r: r, x: x, y: y, fronds: fr });
      }
    }
  }

  function buildFloor() {
    if (FLOOR) return FLOOR;
    var sc = 0.5;
    var cv = makeCanvas(MAP_W * sc, MAP_H * sc), g = cv.getContext('2d');
    g.scale(sc, sc);
    var rnd = mulberry(42), i;
    var lg = g.createLinearGradient(0, 0, 0, MAP_H);
    lg.addColorStop(0, '#2f8f98'); lg.addColorStop(0.5, '#4fb0a8'); lg.addColorStop(1, '#2f8f98');
    g.fillStyle = lg; g.fillRect(0, 0, MAP_W, MAP_H);
    // kum lekeleri
    for (i = 0; i < 900; i++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(255,240,200,0.07)' : 'rgba(10,60,70,0.07)';
      g.beginPath(); g.ellipse(rnd() * MAP_W, rnd() * MAP_H, 20 + rnd() * 70, 10 + rnd() * 30, rnd() * 3, 0, PI2); g.fill();
    }
    // kum dalgacıkları
    g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = 4;
    for (i = 0; i < 160; i++) {
      var sx = rnd() * MAP_W, sy = rnd() * MAP_H, w = 80 + rnd() * 160;
      g.beginPath(); g.moveTo(sx, sy);
      g.bezierCurveTo(sx + w * 0.3, sy - 12, sx + w * 0.6, sy + 12, sx + w, sy);
      g.stroke();
    }
    // takım bölgeleri
    var tg = g.createLinearGradient(0, 0, 0, 600);
    tg.addColorStop(0, 'rgba(255,80,80,0.22)'); tg.addColorStop(1, 'rgba(255,80,80,0)');
    g.fillStyle = tg; g.fillRect(0, 0, MAP_W, 600);
    var bg = g.createLinearGradient(0, MAP_H, 0, MAP_H - 600);
    bg.addColorStop(0, 'rgba(70,160,255,0.25)'); bg.addColorStop(1, 'rgba(70,160,255,0)');
    g.fillStyle = bg; g.fillRect(0, MAP_H - 600, MAP_W, 600);
    // doğma halkaları
    [['red', 200], ['blue', MAP_H - 200]].forEach(function (s) {
      g.strokeStyle = s[0] === 'red' ? 'rgba(255,110,110,0.45)' : 'rgba(110,190,255,0.5)';
      g.lineWidth = 8; g.setLineDash([30, 20]);
      g.beginPath(); g.ellipse(MAP_W / 2, s[1], 330, 130, 0, 0, PI2); g.stroke();
      g.setLineDash([]);
    });
    // orta alan halkası
    g.fillStyle = 'rgba(255,245,215,0.12)';
    g.beginPath(); g.arc(CLAM.x, CLAM.y, 260, 0, PI2); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 6;
    g.beginPath(); g.arc(CLAM.x, CLAM.y, 260, 0, PI2); g.stroke();
    // çakıllar, kabuklar, deniz yıldızları
    for (i = 0; i < 260; i++) {
      var px = rnd() * MAP_W, py = rnd() * MAP_H;
      if (isWall(px, py)) continue;
      var k = rnd();
      if (k < 0.75) {
        g.fillStyle = ['#9fb7b0', '#c9c2a8', '#7f9a98', '#e0d6b8'][Math.floor(rnd() * 4)];
        g.beginPath(); g.ellipse(px, py, 4 + rnd() * 8, 3 + rnd() * 6, rnd() * 3, 0, PI2); g.fill();
      } else if (k < 0.9) {
        g.save(); g.translate(px, py); g.rotate(rnd() * PI2);
        g.fillStyle = '#f3d9c4'; g.strokeStyle = '#c9a58a'; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(0, 8); g.arc(0, 0, 10, Math.PI * 0.85, Math.PI * 2.15); g.closePath(); g.fill(); g.stroke();
        for (var j = -2; j <= 2; j++) { g.beginPath(); g.moveTo(0, 8); g.lineTo(j * 4, -8); g.stroke(); }
        g.restore();
      } else {
        g.save(); g.translate(px, py); g.rotate(rnd() * PI2);
        g.fillStyle = ['#ff8c5a', '#ff6f91', '#ffb347'][Math.floor(rnd() * 3)];
        var sr = 10 + rnd() * 6;
        g.beginPath();
        for (j = 0; j < 10; j++) {
          var rr = j % 2 ? sr * 0.42 : sr, a = j / 10 * PI2;
          g[j ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr);
        }
        g.closePath(); g.fill();
        g.restore();
      }
    }
    FLOOR = cv;
    return cv;
  }

  function buildCaustic() {
    if (CAUSTIC) return CAUSTIC;
    var S = 128, cv = makeCanvas(S, S), g = cv.getContext('2d');
    var rnd = mulberry(7), pts = [], i;
    for (i = 0; i < 10; i++) pts.push([rnd() * S, rnd() * S]);
    var img = g.createImageData(S, S), d = img.data;
    for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
      var f1 = 1e9, f2 = 1e9;
      for (i = 0; i < pts.length; i++) {
        for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) {
          var dx = x - pts[i][0] - ox * S, dy = y - pts[i][1] - oy * S;
          var dd = dx * dx + dy * dy;
          if (dd < f1) { f2 = f1; f1 = dd; } else if (dd < f2) f2 = dd;
        }
      }
      var e = Math.sqrt(f2) - Math.sqrt(f1);
      var v = clamp(1 - e / 7, 0, 1); v = v * v;
      var o = (y * S + x) * 4;
      d[o] = 200; d[o + 1] = 255; d[o + 2] = 255; d[o + 3] = Math.round(v * 255);
    }
    g.putImageData(img, 0, 0);
    CAUSTIC = cv;
    return cv;
  }

  // ================= oyun =================
  SE.createGame = function (canvas, options) {
    options = options || {};
    var ctx = canvas.getContext('2d');
    var onEvent = typeof options.onEvent === 'function' ? options.onEvent : function () {};
    function emit(type, data) { try { onEvent(type, data); } catch (err) { if (window.console) console.error(err); } }

    buildDecor();
    var floorCanvas = buildFloor();
    var causticCanvas = buildCaustic();
    var causticPattern = null;

    var dpr = 1, cssW = 800, cssH = 600, zoom = 1, vignette = null;
    var cam = { x: CLAM.x, y: MAP_H - 400 };
    var raf = 0, running = false, paused = false, destroyed = false, last = 0, acc = 0, hudT = 0;
    var time = 0;
    var keys = {};
    var mouse = { x: 0, y: 0, active: false, down: false };
    var superQueued = false;
    var vin = { moveX: 0, moveY: 0, aimX: 0, aimY: 0, attack: false, super: false, active: false };
    var prevVSuper = false, attackQueued = false, attackQueueT = 0, lastTouchMs = -1e9;
    var aimInfo = { show: false, ang: 0, tx: 0, ty: 0 };
    // Uyarlanır kalite: 2 = tam, 1 = orta (dpr<=1.5, daha az parçacık), 0 = düşük (dpr 1, süs efektleri kapalı)
    var QUALITY = [
      { dpr: 1, particles: 0.3, maxParticles: 200, bubbles: 0, caustics: 0, beams: 0 },
      { dpr: 1.5, particles: 0.6, maxParticles: 400, bubbles: 22, caustics: 1, beams: 2 },
      { dpr: 2, particles: 1, maxParticles: 700, bubbles: 45, caustics: 2, beams: 4 }
    ];
    var qLevel = 2, Q = QUALITY[2], perf = { ema: 1 / 60, slowT: 0, fastT: 0, ups: 0 };
    function setQuality(lv) {
      lv = clamp(lv, 0, 2);
      if (lv === qLevel) return;
      qLevel = lv; Q = QUALITY[lv];
      if (particles.length > Q.maxParticles) particles.splice(0, particles.length - Q.maxParticles);
      if (bubbles.length > Q.bubbles) bubbles.length = Q.bubbles;
      resize();
    }
    function trackPerf(rawDt) {
      // sekme arka plandayken vb. uç değerleri yoksay
      if (!(rawDt > 0.004 && rawDt < 0.25)) return;
      perf.ema += (rawDt - perf.ema) * 0.05;
      if (perf.ema > 1 / 45) { perf.slowT += rawDt; perf.fastT = 0; }
      else { perf.slowT = Math.max(0, perf.slowT - rawDt * 0.5); perf.fastT = perf.ema < 1 / 57 ? perf.fastT + rawDt : 0; }
      if (perf.slowT > 2 && qLevel > 0) { perf.slowT = 0; perf.ema = 1 / 50; setQuality(qLevel - 1); }
      else if (perf.fastT > 10 && qLevel < 2 && perf.ups < 1) { perf.fastT = 0; perf.ups++; setQuality(qLevel + 1); }
    }

    // ---- çok oyunculu mod ----
    // 'single' (varsayılan, eski davranış), 'host' (simülasyon + snapshot), 'client' (yalnızca çizim + girdi)
    var MODE = options.mode === 'host' || options.mode === 'client' ? options.mode : 'single';
    var IS_HOST = MODE === 'host', IS_CLIENT = MODE === 'client', IS_MP = MODE !== 'single';
    var localPlayerId = options.localPlayerId != null ? String(options.localPlayerId) : null;
    var onLocalInput = typeof options.onLocalInput === 'function' ? options.onLocalInput : null;
    // host: snapshot'a eklenecek efekt/ses kaydı (getSnapshot boşaltır)
    var fxRec = [], recMute = 0, FX_REC_MAX = 400, fxNameCount = {};
    function rec(o) {
      if (!IS_HOST || recMute > 0) return;
      if (fxRec.length >= FX_REC_MAX) fxRec.shift();
      fxRec.push(o);
    }
    function r1(v) { return Math.round(v * 10) / 10; }
    function r2(v) { return Math.round(v * 100) / 100; }

    // ---- ses olayları ('sfx') ----
    // x,y verilmezse (global ses) tam ses, ortada. isPlayer: oyuncunun kendi sesi -> tam ses.
    var sfxCount = {}, SFX_PER_FRAME = 3;
    function sfx(name, x, y, opts) {
      opts = opts || {};
      if (IS_HOST && x != null && recMute <= 0) {
        // konumlu sesler istemcilere iletilir (istemci kendi kamerasına göre ses/pan hesaplar)
        fxNameCount[name] = (fxNameCount[name] || 0) + 1;
        if (fxNameCount[name] <= 6) {
          var so = { k: 's', n: name, x: Math.round(x), y: Math.round(y) };
          if (opts.who) {
            var ids = [];
            for (var wi = 0; wi < opts.who.length; wi++) if (opts.who[wi]) ids.push(opts.who[wi].id);
            if (ids.length) so.u = ids;
          }
          if (opts.charId) so.c = opts.charId;
          if (opts.vol != null) so.v = opts.vol;
          rec(so);
        }
      }
      if (sfxCount[name] >= SFX_PER_FRAME) return;
      var isP = !!opts.isPlayer, vol = 1, pan = 0;
      if (x != null) {
        var vw = cssW / zoom, dx = x - cam.x, dy = y - cam.y;
        var d = Math.sqrt(dx * dx + dy * dy);
        pan = clamp(dx / (vw / 2), -1, 1);
        if (!isP) vol = clamp(1 - (d - vw * 0.5) / vw, 0, 1);
      }
      if (opts.vol != null) vol *= opts.vol;
      if (vol < 0.05) return;
      sfxCount[name] = (sfxCount[name] || 0) + 1;
      var data = { name: name, volume: Math.round(vol * 100) / 100, pan: Math.round(pan * 100) / 100, isPlayer: isP };
      if (opts.charId) data.charId = opts.charId;
      emit('sfx', data);
    }
    function usfx(name, u, extra) {
      var o = { isPlayer: !!u.isPlayer, who: [u] };
      if (extra) for (var key in extra) o[key] = extra[key];
      sfx(name, u.x, u.y, o);
    }

    var units = [], bullets = [], lobs = [], zones = [], pearls = [], particles = [], effects = [], texts = [], bubbles = [];
    var nextId = 1, nextObjId = 1;
    var match = { timeLeft: MATCH_TIME, countdown: null, countdownTeam: null, over: false, clamT: PEARL_INTERVAL, clamOpen: 0, blue: 0, red: 0, winner: null };
    function newStats() { return { kills: 0, deaths: 0, pearlsCollected: 0, damageDealt: 0 }; }
    // ekranda gösterilen ad: yerel oyuncu her zaman "Sen"
    function labelName(u) { return u.isPlayer ? 'Sen' : u.name; }

    // ---- birimler ----
    function spawnPoint(team, idx) {
      var x = MAP_W / 2 + (idx - 1) * 230;
      var y = team === 'blue' ? MAP_H - 200 : 200;
      return { x: x + rand(-20, 20), y: y + rand(-20, 20) };
    }
    function makeUnit(charId, team, isPlayer, idx, isBot) {
      var ch = SE.getCharacter(charId), k = ch.kit;
      var sp = spawnPoint(team, idx);
      var u = {
        id: nextId++, charId: ch.id, ch: ch, k: k, team: team, isPlayer: isPlayer,
        name: isPlayer ? 'Sen' : ch.name, idx: idx,
        x: sp.x, y: sp.y, r: k.radius, hp: k.hp, maxHp: k.hp, ammo: MAX_AMMO, superCharge: 0,
        angle: team === 'blue' ? -Math.PI / 2 : Math.PI / 2, aimHold: 0,
        mx: 0, my: 0, kx: 0, ky: 0, vx: 0, vy: 0,
        dead: false, respawnT: 0, pearls: 0, lastHurt: -99, lastAttack: -99, cd: 0,
        slowUntil: 0, slowF: 1, inflateUntil: 0, inflateTick: 0, dash: null, leap: null,
        revealUntil: 0, inBush: false, shieldUntil: 0, flash: 0, walk: rand(0, 10), moving: false,
        st: newStats(), pid: null, remote: null, bDmg: 1, bSup: 1, bSpd: 1
      };
      if (isBot) u.bot = makeBotState(u);
      units.push(u);
      return u;
    }
    function makeBotState(u) {
      return {
        thinkT: rand(0, 0.3), mode: 'roam', target: null, gx: u.x, gy: u.y, path: null, pathT: 0, pathGoal: -1,
        react: 0, stuckT: 0.8, lx: u.x, ly: u.y, nudgeT: 0, nx: 0, ny: 0, strafe: Math.random() < 0.5 ? -1 : 1,
        strafeT: rand(0.8, 1.8), aggr: rand(0.85, 1.15), roleX: (u.idx - 1) * 260 + rand(-60, 60), aimErr: 0
      };
    }
    // Gizli hile çarpanları (SeaCheats): {hp, dmg, sup, spd}; 1 = yok. Sınırlar sabit, botlara asla uygulanmaz.
    var BOOST_MAX = { hp: 2, dmg: 1.5, sup: 2, spd: 1.1 };
    function cleanBoost(b) {
      var o = { hp: 1, dmg: 1, sup: 1, spd: 1 };
      if (!b || typeof b !== 'object') return o;
      for (var key in BOOST_MAX) {
        var v = Number(b[key]);
        if (isFinite(v)) o[key] = Math.round(clamp(v, 1, BOOST_MAX[key]) * 1000) / 1000;
      }
      return o;
    }
    function applyBoost(u, b) {
      b = cleanBoost(b);
      u.bDmg = b.dmg; u.bSup = b.sup; u.bSpd = b.spd;
      u.maxHp = Math.round(u.k.hp * b.hp); u.hp = u.maxHp;
    }
    function clearBoost(u) {
      if (u.bDmg === 1 && u.bSup === 1 && u.bSpd === 1 && u.maxHp === u.k.hp) return;
      u.bDmg = u.bSup = u.bSpd = 1;
      u.hp = Math.min(u.hp, u.k.hp); u.maxHp = u.k.hp;
      metaDirty = true;
    }
    function newRemoteInput() {
      return { mx: 0, my: 0, ax: 0, ay: 0, attack: false, touch: false, taps: 0, supers: 0, tapQ: false, tapT: 0, superQ: false };
    }

    var allIds = SE.CHARACTERS.map(function (c) { return c.id; });
    var playerCharId = allIds.indexOf(options.playerCharId) >= 0 ? options.playerCharId : allIds[0];
    function shuffled(arr) {
      var a = arr.slice();
      for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
      return a;
    }
    function cleanName(n, fallback) {
      n = typeof n === 'string' ? n.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 12) : '';
      return n || fallback;
    }
    var player = null;
    if (MODE === 'single') {
      var blueOthers = shuffled(allIds.filter(function (id) { return id !== playerCharId; }));
      var redPicks = shuffled(allIds);
      player = makeUnit(playerCharId, 'blue', true, 1, !!options.demo);
      if (!options.demo && options.playerBoost) applyBoost(player, options.playerBoost);
      makeUnit(blueOthers[0], 'blue', false, 0, true);
      makeUnit(blueOthers[1], 'blue', false, 2, true);
      makeUnit(redPicks[0], 'red', false, 0, true);
      makeUnit(redPicks[1], 'red', false, 1, true);
      makeUnit(redPicks[2], 'red', false, 2, true);
    } else if (IS_HOST) {
      // insan oyuncular takımlarına, boş slotlara botlar
      var plist = [], seenPid = {};
      (Array.isArray(options.players) ? options.players : []).forEach(function (p) {
        if (!p || p.id == null || seenPid[String(p.id)]) return;
        seenPid[String(p.id)] = true;
        plist.push({ id: String(p.id), name: cleanName(p.name, 'Oyuncu'), charId: allIds.indexOf(p.charId) >= 0 ? p.charId : allIds[0], team: p.team === 'red' ? 'red' : 'blue', boost: cleanBoost(p.boost) });
      });
      if (localPlayerId == null || !seenPid[localPlayerId]) {
        var nb = plist.filter(function (p) { return p.team === 'blue'; }).length;
        if (localPlayerId == null) localPlayerId = 'host';
        plist.unshift({ id: localPlayerId, name: 'Host', charId: playerCharId, team: nb > plist.length - nb ? 'red' : 'blue', boost: cleanBoost(options.playerBoost) });
      }
      var SLOT_ORDER = [1, 0, 2];
      ['blue', 'red'].forEach(function (team) {
        var humans = plist.filter(function (p) { return p.team === team; });
        var used = {}, usedChars = {};
        humans.forEach(function (h, i) {
          var idx = SLOT_ORDER[i % 3];
          used[idx] = true; usedChars[h.charId] = true;
          var isLocal = h.id === localPlayerId;
          var u = makeUnit(h.charId, team, isLocal, idx, false);
          u.pid = h.id; u.name = h.name;
          applyBoost(u, h.boost);
          if (isLocal) player = u; else u.remote = newRemoteInput();
        });
        var picks = shuffled(allIds.filter(function (id) { return !usedChars[id]; })).concat(shuffled(allIds));
        for (var s = 0; s < 3; s++) if (!used[SLOT_ORDER[s]]) makeUnit(picks.shift(), team, false, SLOT_ORDER[s], true);
      });
    }
    var stats = player ? player.st : newStats();
    // istemci: ilk snapshot gelene kadar yer tutucu "oyuncu" (çizim kodu player bekler)
    var localTeam = 'blue';
    if (IS_CLIENT) {
      (Array.isArray(options.players) ? options.players : []).forEach(function (p) {
        if (p && String(p.id) === localPlayerId && p.team === 'red') localTeam = 'red';
      });
      player = { id: -1, x: CLAM.x, y: localTeam === 'blue' ? MAP_H - 200 : 200, r: 30, team: localTeam, dead: false, inBush: false,
        hp: 1, maxHp: 1, ammo: 0, superCharge: 0, pearls: 0, respawnT: 0, isPlayer: true, placeholder: true, k: SE.getCharacter(playerCharId).kit, charId: playerCharId };
    }
    cam.x = player.x; cam.y = player.y;

    function teamScore(team) {
      var s = 0;
      for (var i = 0; i < units.length; i++) if (units[i].team === team) s += units[i].pearls;
      return s;
    }
    function isHidden(u, viewerTeam) {
      if (u.team === viewerTeam) return false;
      if (u.leap) return true; // havada: hedef alınamaz
      if (!u.inBush || time < u.revealUntil) return false;
      for (var i = 0; i < units.length; i++) {
        var v = units[i];
        if (v.team === viewerTeam && !v.dead && dist2(u.x, u.y, v.x, v.y) < REVEAL_DIST * REVEAL_DIST) return false;
      }
      return true;
    }
    function isInflated(u) { return time < u.inflateUntil; }
    function leapHeight(u) { return u.leap ? Math.sin(clamp(u.leap.t / u.leap.dur, 0, 1) * Math.PI) * u.leap.h : 0; }
    function bodyR(u) { return u.r * (isInflated(u) ? 1.45 : 1); }

    // ---- efektler ----
    function addParticle(x, y, vx, vy, life, size, color, kind) {
      if (Q.particles < 1 && Math.random() > Q.particles) return; // düşük kalitede süs parçacıklarını seyrelt
      if (particles.length >= Q.maxParticles) particles.shift();
      particles.push({ x: x, y: y, vx: vx, vy: vy, life: life, max: life, size: size, color: color, kind: kind || 'dot' });
    }
    function burst(x, y, n, color, speed, size, kind) {
      if (IS_HOST && recMute <= 0) {
        var bo = { k: 'b', x: Math.round(x), y: Math.round(y), n: n, c: color, s: speed, z: size };
        if (kind) bo.d = kind;
        rec(bo);
      }
      for (var i = 0; i < n; i++) {
        var a = rand(0, PI2), s = rand(speed * 0.3, speed);
        addParticle(x, y, Math.cos(a) * s, Math.sin(a) * s, rand(0.3, 0.7), rand(size * 0.5, size), color, kind);
      }
    }
    function addText(x, y, txt, color) {
      texts.push({ x: x + rand(-10, 10), y: y, txt: String(txt), color: color, life: 0.9 });
      if (texts.length > 40) texts.shift();
    }
    function addRing(x, y, r0, r1, dur, color, width) {
      rec({ k: 'r', x: Math.round(x), y: Math.round(y), a: r0, b: Math.round(r1), d: dur, c: color, w: width || 8 });
      effects.push({ type: 'ring', x: x, y: y, r0: r0, r1: r1, t: 0, dur: dur, color: color, width: width || 8 });
    }
    // çizgi efektleri (ışın / şimşek): istemciye de iletilir
    function addLineFx(type, x1, y1, x2, y2, dur, width) {
      rec({ k: 'e', ty: type, x: Math.round(x1), y: Math.round(y1), x2: Math.round(x2), y2: Math.round(y2), d: dur, w: width || 0 });
      var e = { type: type, x1: x1, y1: y1, x2: x2, y2: y2, t: 0, dur: dur };
      if (width) e.width = width;
      effects.push(e);
      if (type === 'beam') {
        var dx = x2 - x1, dy = y2 - y1, len = Math.sqrt(dx * dx + dy * dy) || 1;
        for (var i = 0; i < 30; i++) {
          var f = Math.random() * len;
          addParticle(x1 + dx / len * f, y1 + dy / len * f, rand(-60, 60), rand(-60, 60), rand(0.3, 0.6), rand(4, 9), 'rgba(200,240,255,0.9)', 'bubble');
        }
      }
    }

    // ---- hasar ----
    function addSuper(u, amt) {
      if (!u || u.dead) return;
      var before = u.superCharge;
      u.superCharge = Math.min(1, u.superCharge + amt * (u.bSup || 1));
      if (u.isPlayer && before < 1 && u.superCharge >= 1) { emit('superReady', {}); sfx('superReady', null, null, { isPlayer: true }); }
    }
    function hurt(t, amount, src) {
      if (!t || t.dead || match.over) return;
      if (time < t.shieldUntil || t.leap) return;
      var dmgMul = src && src !== t && src.bDmg > 1 ? src.bDmg : 1;
      amount *= dmgMul;
      if (isInflated(t)) amount *= 0.4;
      amount = Math.round(amount);
      if (amount <= 0) return;
      t.hp -= amount; t.lastHurt = time; t.revealUntil = time + 1.0; t.flash = 1;
      if (src && src !== t) {
        addSuper(src, amount / dmgMul / src.k.superCost); // süper dolumu hile hasarından değil, temel hasardan
        src.st.damageDealt += amount;
      }
      rec({ k: 'h', t: t.id, s: src ? src.id : 0, a: amount });
      recMute++; // istemci 'h' olayından kendisi üretir
      if ((src && src.isPlayer) || t.isPlayer) addText(t.x, t.y - t.r - 12, amount, t.isPlayer ? '#ff7070' : '#ffffff');
      burst(t.x, t.y, 6, t.ch.color, 160, 6);
      recMute--;
      if (t.isPlayer) sfx('playerHurt', null, null, { isPlayer: true });
      if (t.hp <= 0) kill(t, src);
    }
    function heal(t, amount, src) {
      if (!t || t.dead) return;
      var h = Math.min(amount, t.maxHp - t.hp);
      if (h <= 0) return;
      t.hp += h;
      if (src && src !== t) addSuper(src, h / src.k.superCost * 0.5);
      rec({ k: 'hl', t: t.id, s: src ? src.id : 0, a: Math.round(h) });
      recMute++;
      if (t.isPlayer || (src && src.isPlayer)) addText(t.x, t.y - t.r - 12, '+' + Math.round(h), '#7dffa8');
      burst(t.x, t.y, 6, '#7dffa8', 100, 5, 'bubble');
      recMute--;
      usfx('heal', t);
    }
    function knock(t, fromX, fromY, power) {
      if (t.leap) return;
      var dx = t.x - fromX, dy = t.y - fromY, d = Math.sqrt(dx * dx + dy * dy) || 1;
      t.kx += dx / d * power; t.ky += dy / d * power;
    }
    function spawnPearl(x, y, ang, spd) {
      var id = nextObjId++;
      pearls.push({ id: id, x: x, y: y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, age: 0, ph: IS_HOST ? (id * 1.7) % PI2 : rand(0, PI2) });
    }
    function killFx(x, y, color) {
      burst(x, y, 22, color, 260, 9);
      burst(x, y, 14, 'rgba(255,255,255,0.8)', 120, 8, 'bubble');
      addRing(x, y, 10, 90, 0.4, 'rgba(255,255,255,0.7)', 6);
    }
    function kill(t, src) {
      t.dead = true; t.hp = 0; t.respawnT = RESPAWN_TIME; t.dash = null; t.leap = null; t.inflateUntil = 0;
      t.mx = t.my = 0; t.kx = t.ky = 0;
      usfx('death', t);
      if (t.pearls > 0) usfx('pearlDrop', t);
      for (var i = 0; i < t.pearls; i++) spawnPearl(t.x, t.y, rand(0, PI2), rand(120, 280));
      t.pearls = 0;
      t.st.deaths++;
      if (src && src !== t) src.st.kills++;
      rec({ k: 'k', a: src ? src.id : 0, v: t.id, x: Math.round(t.x), y: Math.round(t.y) });
      recMute++;
      killFx(t.x, t.y, t.ch.color);
      recMute--;
      if (t.bot) { t.bot.path = null; t.bot.target = null; }
      emit('kill', {
        killerName: src ? labelName(src) : 'Okyanus', killerTeam: src ? src.team : null,
        victimName: labelName(t), victimTeam: t.team
      });
      botChatOnKill(t, src);
    }
    function respawn(u) {
      var sp = spawnPoint(u.team, u.idx);
      u.x = sp.x; u.y = sp.y; u.dead = false; u.hp = u.maxHp; u.ammo = MAX_AMMO;
      u.shieldUntil = time + 1.5; u.lastHurt = -99; u.cd = 0; u.slowUntil = 0;
      u.angle = u.team === 'blue' ? -Math.PI / 2 : Math.PI / 2;
      if (u.bot) { u.bot.path = null; u.bot.thinkT = 0; }
      addRing(u.x, u.y, 10, 70, 0.5, TEAM_COLOR[u.team], 6);
      usfx('respawn', u);
    }

    // ---- saldırılar ----
    function addBullet(u, ang, speed, range, dmg, rad, style, extra) {
      var b = {
        owner: u, team: u.team, x: u.x + Math.cos(ang) * u.r * 0.7, y: u.y + Math.sin(ang) * u.r * 0.7,
        vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, ang: ang, dist: 0, maxDist: range, dmg: dmg, r: rad,
        style: style, pierce: false, chain: false, hit: null, age: 0, id: nextObjId++
      };
      if (extra) for (var key in extra) b[key] = extra[key];
      if (b.pierce) b.hit = {};
      bullets.push(b);
    }
    function addLob(u, tx, ty, dur, dmg, splash, style, delay) {
      lobs.push({ id: nextObjId++, owner: u, team: u.team, sx: u.x, sy: u.y, tx: tx, ty: ty, t: -(delay || 0), dur: dur, dmg: dmg, splash: splash, style: style, h: 140 + dist(u.x, u.y, tx, ty) * 0.15 });
    }
    function clampTarget(u, tx, ty, minR, maxR) {
      var dx = tx - u.x, dy = ty - u.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d < 0.001) { dx = Math.cos(u.angle); dy = Math.sin(u.angle); d = 1; tx = u.x + dx * minR; ty = u.y + dy * minR; }
      var nd = clamp(d, minR, maxR);
      return { x: clamp(u.x + dx / d * nd, 20, MAP_W - 20), y: clamp(u.y + dy / d * nd, 20, MAP_H - 20) };
    }
    function doAttack(u, ang, tx, ty) {
      if (u.dead || u.dash || u.leap || u.ammo < 1 || u.cd > 0 || match.over) return false;
      var k = u.k, i;
      u.ammo -= 1; u.cd = k.cd; u.lastAttack = time; u.revealUntil = time + 0.9; u.angle = ang; u.aimHold = 0.45;
      usfx('attack', u, { charId: u.charId });
      switch (u.charId) {
        case 'yunus':
          addBullet(u, ang, SONAR.speed, k.range, SONAR.dmg, SONAR.r0, 'sonar', { pierce: true, r0: SONAR.r0, grow: SONAR.r1 - SONAR.r0 });
          break;
        case 'ahtapot':
          for (i = -1; i <= 1; i++) addBullet(u, ang + i * 0.16, ATK.ahtapot.speed, k.range, ATK.ahtapot.dmg, 13, 'ink');
          break;
        case 'kopekbaligi':
          for (i = -1; i <= 1; i++) addBullet(u, ang + i * 0.2, ATK.kopekbaligi.speed, k.range, ATK.kopekbaligi.dmg, 12, 'tooth');
          break;
        case 'balon':
          for (i = 0; i < 6; i++) addBullet(u, ang + (i - 2.5) * 0.2, ATK.balon.speed, k.range, ATK.balon.dmg, 11, 'spike');
          break;
        case 'denizanasi':
          addBullet(u, ang, ATK.denizanasi.speed, k.range, ATK.denizanasi.dmg, 14, 'zap', { chain: true });
          break;
        case 'kilic':
          addBullet(u, ang, ATK.kilic.speed, k.range, ATK.kilic.dmg, 12, 'needle', { pierce: true });
          break;
        case 'yengec':
          var p = clampTarget(u, tx, ty, 110, k.range);
          addLob(u, p.x, p.y, 0.65, ATK.yengec.dmg, ATK.yengec.splash, 'bubble');
          break;
      }
      return true;
    }
    function doSuper(u, ang, tx, ty) {
      if (u.dead || u.superCharge < 1 || match.over || u.dash || u.leap) return false;
      var k = u.k, i, e, p;
      u.superCharge = 0; u.revealUntil = time + 1; u.angle = ang; u.aimHold = 0.5; u.lastAttack = time;
      usfx('super', u, { charId: u.charId });
      switch (u.charId) {
        case 'yunus':
          p = clampTarget(u, tx, ty, 140, k.superRange);
          p = landingSpot(u, p.x, p.y);
          var ld = dist(u.x, u.y, p.x, p.y);
          u.leap = { sx: u.x, sy: u.y, tx: p.x, ty: p.y, t: 0, dur: 0.5 + ld / 1500, h: 110 + ld * 0.22 };
          u.angle = Math.atan2(p.y - u.y, p.x - u.x);
          u.kx = u.ky = 0; u.inBush = false;
          burst(u.x, u.y, 14, 'rgba(230,250,255,0.9)', 200, 8, 'bubble');
          addRing(u.x, u.y, 10, 70, 0.35, 'rgba(220,245,255,0.8)', 6);
          break;
        case 'ahtapot':
          p = clampTarget(u, tx, ty, 100, k.superRange);
          addLob(u, p.x, p.y, 0.7, 0, 170, 'inkbomb');
          break;
        case 'kopekbaligi':
          u.dash = { dx: Math.cos(ang), dy: Math.sin(ang), t: 0.3, speed: 1600, hit: {} };
          break;
        case 'balon':
          u.inflateUntil = time + 4.5; u.inflateTick = 0.5;
          addRing(u.x, u.y, 20, 240, 0.45, 'rgba(255,220,90,0.9)', 12);
          for (i = 0; i < units.length; i++) {
            e = units[i];
            if (e.team === u.team || e.dead) continue;
            if (dist2(u.x, u.y, e.x, e.y) < Math.pow(230 + e.r, 2)) { hurt(e, 1100, u); knock(e, u.x, u.y, 900); }
          }
          break;
        case 'denizanasi':
          addRing(u.x, u.y, 20, 320, 0.6, 'rgba(140,255,200,0.9)', 14);
          addRing(u.x, u.y, 10, 300, 0.8, 'rgba(255,140,210,0.7)', 6);
          for (i = 0; i < units.length; i++) {
            e = units[i];
            if (e.dead || dist2(u.x, u.y, e.x, e.y) > Math.pow(320 + e.r, 2)) continue;
            if (e.team === u.team) heal(e, 1600, u);
            else { hurt(e, 1000, u); e.slowUntil = time + 1.5; e.slowF = 0.5; }
          }
          break;
        case 'kilic':
          var len = k.superRange, ex = u.x + Math.cos(ang) * len, ey = u.y + Math.sin(ang) * len;
          addLineFx('beam', u.x, u.y, ex, ey, 0.5, 46);
          for (i = 0; i < units.length; i++) {
            e = units[i];
            if (e.team === u.team || e.dead) continue;
            var rx = e.x - u.x, ry = e.y - u.y;
            var along = rx * Math.cos(ang) + ry * Math.sin(ang);
            var perp = Math.abs(-rx * Math.sin(ang) + ry * Math.cos(ang));
            if (along > -e.r && along < len + e.r && perp < 40 + e.r) { hurt(e, 1900, u); knock(e, e.x - Math.cos(ang), e.y - Math.sin(ang), 300); }
          }
          break;
        case 'yengec':
          p = clampTarget(u, tx, ty, 120, k.superRange);
          addLob(u, p.x, p.y, 0.7, ATK.yengec.superDmg, 100, 'bubble', 0);
          for (i = 1; i < 7; i++) {
            var a = rand(0, PI2), rr = rand(60, 160);
            addLob(u, clamp(p.x + Math.cos(a) * rr, 20, MAP_W - 20), clamp(p.y + Math.sin(a) * rr, 20, MAP_H - 20), 0.7, ATK.yengec.superDmg, 100, 'bubble', i * 0.11);
          }
          break;
      }
      return true;
    }
    // yunus: iniş noktası duvarın içindeyse başlangıca doğru geri çekilir
    function spotFree(x, y, r) {
      return !isWall(x, y) && !isWall(x - r, y - r) && !isWall(x + r, y - r) && !isWall(x - r, y + r) && !isWall(x + r, y + r);
    }
    function landingSpot(u, tx, ty) {
      var dx = u.x - tx, dy = u.y - ty, d = Math.sqrt(dx * dx + dy * dy);
      if (d < 1) return { x: u.x, y: u.y };
      var n = Math.ceil(d / 15);
      for (var i = 0; i <= n; i++) {
        var x = tx + dx * i / n, y = ty + dy * i / n;
        if (spotFree(x, y, u.r * 0.9)) return { x: x, y: y };
      }
      return { x: u.x, y: u.y };
    }
    function leapLand(u) {
      var L = u.leap;
      u.leap = null;
      u.x = L.tx; u.y = L.ty;
      resolveWalls(u, u.r);
      addRing(u.x, u.y, 15, LEAP.radius, 0.45, 'rgba(225,248,255,0.95)', 12);
      addRing(u.x, u.y, 10, LEAP.radius * 0.7, 0.6, 'rgba(120,200,255,0.7)', 6);
      burst(u.x, u.y, 24, 'rgba(235,250,255,0.9)', 300, 10, 'bubble');
      burst(u.x, u.y, 10, u.ch.color, 220, 7);
      usfx('explosion', u);
      heal(u, LEAP.heal, null); u.shieldUntil = Math.max(u.shieldUntil, time + 0.5); // iniş dalgası yunusu biraz iyileştirir
      for (var i = 0; i < units.length; i++) {
        var e = units[i];
        if (e.team === u.team || e.dead) continue;
        if (dist2(u.x, u.y, e.x, e.y) < Math.pow(LEAP.radius + e.r * 0.6, 2)) {
          hurt(e, LEAP.dmg, u); knock(e, u.x, u.y, LEAP.knock);
          usfx('hit', e);
        }
      }
    }
    function explode(x, y, radius, dmg, owner, team) {
      sfx('explosion', x, y, { isPlayer: !!(owner && owner.isPlayer), who: [owner] });
      addRing(x, y, 10, radius, 0.35, 'rgba(220,250,255,0.9)', 8);
      burst(x, y, 14, 'rgba(230,250,255,0.9)', 220, 9, 'bubble');
      burst(x, y, 8, '#8fe3ff', 180, 6);
      if (!dmg) return;
      for (var i = 0; i < units.length; i++) {
        var e = units[i];
        if (e.team === team || e.dead) continue;
        if (dist2(x, y, e.x, e.y) < Math.pow(radius + e.r * 0.6, 2)) hurt(e, dmg, owner);
      }
    }

    // ---- oyuncu girdisi ----
    function screenToWorld(sx, sy) {
      return { x: cam.x + (sx - cssW / 2) / zoom, y: cam.y + (sy - cssH / 2) / zoom };
    }
    function nearestVisibleEnemy(u, maxD) {
      var best = null, bd = maxD * maxD;
      for (var i = 0; i < units.length; i++) {
        var e = units[i];
        if (e.team === u.team || e.dead || isHidden(e, u.team)) continue;
        var d = dist2(u.x, u.y, e.x, e.y);
        if (d < bd) { bd = d; best = e; }
      }
      return best;
    }
    // ortak nişan yardımcıları (yerel oyuncu ve uzak oyuncular): aim = { ang, tx, ty } yerinde değişir
    function autoAimFor(p, range, aim) {
      var e = nearestVisibleEnemy(p, range);
      if (e) { aim.ang = Math.atan2(e.y - p.y, e.x - p.x); aim.tx = e.x; aim.ty = e.y; }
    }
    // dokunmatik nişan yardımı: joystick yönüne küçük bir açı içinde olan görünür rakibe hafifçe kay
    function aimAssistFor(p, aim) {
      var best = null, bestA = 0, bestScore = 1e9, maxD = p.k.range * 1.05;
      for (var i = 0; i < units.length; i++) {
        var e = units[i];
        if (e.team === p.team || e.dead || isHidden(e, p.team)) continue;
        var dx = e.x - p.x, dy = e.y - p.y, d = Math.sqrt(dx * dx + dy * dy);
        if (d > maxD + e.r || d < 1) continue;
        var da = angDiff(aim.ang, Math.atan2(dy, dx));
        var lim = 0.2 + Math.atan2(e.r, d);
        if (Math.abs(da) > lim) continue;
        var score = Math.abs(da) / lim + d / maxD * 0.5;
        if (score < bestScore) { bestScore = score; best = e; bestA = da; }
      }
      if (!best) return;
      aim.ang += bestA * 0.8;
      if (p.charId === 'yengec') { aim.tx = best.x; aim.ty = best.y; }
      else { var rr = dist(p.x, p.y, aim.tx, aim.ty); aim.tx = p.x + Math.cos(aim.ang) * rr; aim.ty = p.y + Math.sin(aim.ang) * rr; }
    }
    // host: uzak oyuncunun NetInput'unu uygula (dünya eksenli hareket/nişan)
    function updateRemote(u) {
      var inp = u.remote, k = u.k;
      u.mx = inp.mx; u.my = inp.my;
      var alen = Math.sqrt(inp.ax * inp.ax + inp.ay * inp.ay), manual = alen >= 0.2;
      var aim = { ang: u.angle, tx: u.x + Math.cos(u.angle) * k.range, ty: u.y + Math.sin(u.angle) * k.range };
      if (manual) {
        aim.ang = Math.atan2(inp.ay, inp.ax);
        var rr = k.range * clamp(alen, 0.25, 1);
        aim.tx = u.x + Math.cos(aim.ang) * rr; aim.ty = u.y + Math.sin(aim.ang) * rr;
      }
      if (u.dead) { inp.tapQ = false; inp.superQ = false; return; }
      if (manual && u.aimHold <= 0 && !u.moving) u.angle = aim.ang;
      if (inp.attack || inp.tapQ) {
        if (!manual) autoAimFor(u, k.range * 1.1, aim);
        else if (inp.touch) aimAssistFor(u, aim);
        if (doAttack(u, aim.ang, aim.tx, aim.ty)) inp.tapQ = false;
      }
      if (inp.tapQ) { inp.tapT += STEP; if (inp.tapT > 0.3) inp.tapQ = false; }
      if (!inp.tapQ) inp.tapT = 0;
      if (inp.superQ) {
        inp.superQ = false;
        if (u.superCharge >= 1) {
          if (!manual) autoAimFor(u, k.superRange * 1.05, aim);
          else { var sr = k.superRange * clamp(alen, 0.25, 1); aim.tx = u.x + Math.cos(aim.ang) * sr; aim.ty = u.y + Math.sin(aim.ang) * sr; }
          doSuper(u, aim.ang, aim.tx, aim.ty);
        }
      }
    }
    function num(v, a, b) { v = +v; return isFinite(v) ? clamp(v, a, b) : 0; }
    function setRemoteInput(pid, ni) {
      if (!IS_HOST || pid == null || !ni || typeof ni !== 'object') return;
      pid = String(pid);
      var u = null;
      for (var i = 0; i < units.length; i++) if (units[i].pid === pid && units[i].remote) { u = units[i]; break; }
      if (!u) return;
      var inp = u.remote;
      var mx = num(ni.moveX, -1, 1), my = num(ni.moveY, -1, 1), ml = Math.sqrt(mx * mx + my * my);
      if (ml > 1) { mx /= ml; my /= ml; }
      var ax = num(ni.aimX, -1, 1), ay = num(ni.aimY, -1, 1), al = Math.sqrt(ax * ax + ay * ay);
      if (al > 1) { ax /= al; ay /= al; }
      inp.mx = mx; inp.my = my; inp.ax = ax; inp.ay = ay;
      inp.attack = !!ni.attack; inp.touch = !!ni.touch;
      var taps = Math.floor(num(ni.attackTaps, 0, 1e9)), sup = Math.floor(num(ni.superPresses, 0, 1e9));
      // kümülatif sayaçlar (istemcide 0dan başlar): artış görülünce bir kez uygula, azalırsa yeni temel
      if (taps > inp.taps) { inp.tapQ = true; inp.tapT = 0; }
      inp.taps = taps;
      if (sup > inp.supers) inp.superQ = true;
      inp.supers = sup;
    }
    function updatePlayer() {
      var p = player;
      if (inputBlocked) { p.mx = p.my = 0; aimInfo.show = false; superQueued = false; attackQueued = false; return; }
      var vActive = vin.active;
      var mx = 0, my = 0;
      if (keys.KeyW || keys.ArrowUp) my -= 1;
      if (keys.KeyS || keys.ArrowDown) my += 1;
      if (keys.KeyA || keys.ArrowLeft) mx -= 1;
      if (keys.KeyD || keys.ArrowRight) mx += 1;
      if (vActive) { mx += vin.moveX || 0; my += vin.moveY || 0; }
      var ml = Math.sqrt(mx * mx + my * my);
      if (ml > 1) { mx /= ml; my /= ml; }
      p.mx = mx; p.my = my;

      var ang = p.angle, tx = p.x + Math.cos(ang) * p.k.range, ty = p.y + Math.sin(ang) * p.k.range, show = false, manual = false;
      var vax = vActive ? (vin.aimX || 0) : 0, vay = vActive ? (vin.aimY || 0) : 0, vmag = Math.sqrt(vax * vax + vay * vay);
      if (vmag > 0.2) {
        ang = Math.atan2(vay, vax);
        var rr = p.k.range * clamp(vmag, 0.25, 1);
        tx = p.x + Math.cos(ang) * rr; ty = p.y + Math.sin(ang) * rr; show = true; manual = true;
      } else if (mouse.active && !vActive) {
        var w = screenToWorld(mouse.x, mouse.y);
        ang = Math.atan2(w.y - p.y, w.x - p.x); tx = w.x; ty = w.y; show = true; manual = true;
      }
      aimInfo.show = show && !p.dead; aimInfo.ang = ang; aimInfo.tx = tx; aimInfo.ty = ty;
      if (p.dead) { superQueued = false; attackQueued = false; return; }
      if (show && p.aimHold <= 0 && !p.moving) p.angle = ang;

      var aimS = { ang: 0, tx: 0, ty: 0 };
      function autoAim(range) {
        aimS.ang = ang; aimS.tx = tx; aimS.ty = ty;
        autoAimFor(p, range, aimS);
        ang = aimS.ang; tx = aimS.tx; ty = aimS.ty;
      }
      function aimAssist() {
        aimS.ang = ang; aimS.tx = tx; aimS.ty = ty;
        aimAssistFor(p, aimS);
        ang = aimS.ang; tx = aimS.tx; ty = aimS.ty;
      }
      var queued = vActive && attackQueued;
      var wantAttack = mouse.down || (vActive && vin.attack) || queued;
      if (wantAttack) {
        if (!manual) autoAim(p.k.range * 1.1);
        else if (vActive && vmag > 0.2) aimAssist();
        if (doAttack(p, ang, tx, ty)) attackQueued = false;
      }
      // sıradaki kısa dokunuş, saldırı yapılamıyorsa (bekleme süresi vb.) en fazla ~0.3 sn bekler
      if (attackQueued) { attackQueueT += STEP; if (attackQueueT > 0.3 || !vActive) { attackQueued = false; } }
      if (!attackQueued) attackQueueT = 0;
      var vs = vActive && !!vin.super;
      if (vs && !prevVSuper) superQueued = true;
      prevVSuper = vs;
      if (superQueued) {
        superQueued = false;
        if (p.superCharge >= 1) {
          if (!manual) autoAim(p.k.superRange * 1.05);
          else if (vmag > 0.2) { var sr = p.k.superRange * clamp(vmag, 0.25, 1); tx = p.x + Math.cos(ang) * sr; ty = p.y + Math.sin(ang) * sr; }
          doSuper(p, ang, tx, ty);
        }
      }
    }

    // ---- bot yapay zekâsı ----
    function setGoal(b, x, y) {
      b.gx = clamp(x, 40, MAP_W - 40); b.gy = clamp(y, 40, MAP_H - 40);
    }
    function botThink(u) {
      var b = u.bot, k = u.k;
      var hpF = u.hp / u.maxHp;
      var target = null, best = 1e9, nearestD = 1e9, nearest = null, i, e, d;
      for (i = 0; i < units.length; i++) {
        e = units[i];
        if (e.team === u.team || e.dead || isHidden(e, u.team)) continue;
        d = dist(u.x, u.y, e.x, e.y);
        if (d < nearestD) { nearestD = d; nearest = e; }
        if (d > k.range + 380) continue;
        var score = d + (e.hp / e.maxHp) * 220 - e.pearls * 40;
        if (score < best) { best = score; target = e; }
      }
      if (target !== b.target) { b.react = rand(0.2, 0.45); }
      b.target = target;

      // en yakın inci (rakipten önce ulaşabileceğim)
      var pearl = null, pd = 1e9;
      for (i = 0; i < pearls.length; i++) {
        var pr = pearls[i];
        d = dist(u.x, u.y, pr.x, pr.y);
        if (d < pd) { pd = d; pearl = pr; }
      }
      var ownY = u.team === 'blue' ? MAP_H - 250 : 250;
      var dirY = u.team === 'blue' ? -1 : 1;
      var td = target ? dist(u.x, u.y, target.x, target.y) : 1e9;
      var retreat = (hpF < 0.35 && (u.pearls > 0 || td < k.range + 150)) ||
                    (hpF < 0.55 && u.pearls >= 3 && td < k.range + 250);
      var guard = match.countdownTeam === u.team && u.pearls > 0;
      var myScore = teamScore(u.team), oppScore = teamScore(u.team === 'blue' ? 'red' : 'blue');

      if (retreat) {
        b.mode = 'retreat';
        var awayX = target ? u.x - (target.x - u.x) : u.x;
        setGoal(b, clamp((awayX + MAP_W / 2 + b.roleX) / 2, 200, MAP_W - 200), ownY);
      } else if (target && (td < k.range + 220 || !pearl || pd > td + 150)) {
        b.mode = 'fight';
        b.strafeT -= 0.2;
        if (b.strafeT <= 0) { b.strafe = -b.strafe; b.strafeT = rand(0.8, 2.0); }
        var dx = (target.x - u.x) / (td || 1), dy = (target.y - u.y) / (td || 1);
        var px = -dy * b.strafe, py = dx * b.strafe;
        var pref = k.prefDist * b.aggr;
        if (guard || (myScore > oppScore + 2 && u.pearls >= 3)) pref = Math.max(pref, k.range * 0.85);
        var los = segClear(u.x, u.y, target.x, target.y, 6);
        var gx, gy;
        if (!los && u.charId !== 'yengec') { gx = target.x; gy = target.y; }
        else if (td > pref + 60) { gx = target.x - dx * pref + px * 60; gy = target.y - dy * pref + py * 60; }
        else if (td < pref - 80) { gx = u.x - dx * 170 + px * 70; gy = u.y - dy * 170 + py * 70; }
        else { gx = u.x + px * 150; gy = u.y + py * 150; }
        if (!segClear(u.x, u.y, gx, gy, u.r * 0.8) && td <= pref + 60) {
          b.strafe = -b.strafe;
          gx = u.x - px * 150; gy = u.y - py * 150;
        }
        setGoal(b, gx, gy);
      } else if (guard && u.pearls >= 2) {
        b.mode = 'guard';
        setGoal(b, MAP_W / 2 + b.roleX, u.team === 'blue' ? MAP_H - 800 : 800);
      } else if (pearl) {
        b.mode = 'pearl';
        setGoal(b, pearl.x, pearl.y);
      } else {
        b.mode = 'roam';
        var off = (u.team === 'blue' ? 1 : -1) * (260 + Math.sin(time * 0.3 + u.id) * 80);
        setGoal(b, CLAM.x + b.roleX * 0.9 + Math.sin(time * 0.5 + u.id * 2) * 60, CLAM.y + off);
      }
      void dirY;
    }

    function botMove(u, dt) {
      var b = u.bot;
      b.pathT -= dt;
      var gx = b.gx, gy = b.gy;
      var dgx = gx - u.x, dgy = gy - u.y, dgl = Math.sqrt(dgx * dgx + dgy * dgy);
      var mx = 0, my = 0;
      if (dgl > 18) {
        var wx = gx, wy = gy;
        if (!segClear(u.x, u.y, gx, gy, u.r * 0.85)) {
          var goalTile = Math.floor(gy / TILE) * COLS + Math.floor(gx / TILE);
          if (!b.path || b.pathT <= 0 || goalTile !== b.pathGoal || !b.path.length) {
            b.path = findPath(u.x, u.y, gx, gy); b.pathT = 0.8; b.pathGoal = goalTile;
          }
          var path = b.path;
          if (path && path.length) {
            while (path.length > 1 && segClear(u.x, u.y, path[1].x, path[1].y, u.r * 0.85)) path.shift();
            if (path.length > 1 && dist2(u.x, u.y, path[0].x, path[0].y) < 30 * 30) path.shift();
            wx = path[0].x; wy = path[0].y;
          }
        } else {
          b.path = null;
        }
        var dx = wx - u.x, dy = wy - u.y, l = Math.sqrt(dx * dx + dy * dy) || 1;
        mx = dx / l; my = dy / l;
        if (dgl < 60) { mx *= dgl / 60; my *= dgl / 60; }
      }
      // takım arkadaşlarından ayrış
      for (var i = 0; i < units.length; i++) {
        var o = units[i];
        if (o === u || o.dead || o.team !== u.team) continue;
        var d2 = dist2(u.x, u.y, o.x, o.y);
        if (d2 < 80 * 80 && d2 > 0.01) {
          var d = Math.sqrt(d2), f = (80 - d) / 80 * 0.8;
          mx += (u.x - o.x) / d * f; my += (u.y - o.y) / d * f;
        }
      }
      // takılma kontrolü
      b.stuckT -= dt;
      if (b.stuckT <= 0) {
        var moved = dist(u.x, u.y, b.lx, b.ly);
        if (moved < 22 && dgl > 50) {
          var a = Math.atan2(my, mx) + (Math.random() < 0.5 ? 1 : -1) * rand(1.2, 2.0);
          b.nudgeT = 0.45; b.nx = Math.cos(a); b.ny = Math.sin(a); b.path = null; b.strafe = -b.strafe;
        }
        b.lx = u.x; b.ly = u.y; b.stuckT = 0.7;
      }
      if (b.nudgeT > 0) { b.nudgeT -= dt; mx = b.nx; my = b.ny; }
      var ml = Math.sqrt(mx * mx + my * my);
      if (ml > 1) { mx /= ml; my /= ml; }
      u.mx = mx; u.my = my;
    }

    var PROJ_SPEED = { ahtapot: ATK.ahtapot.speed, kopekbaligi: ATK.kopekbaligi.speed, balon: ATK.balon.speed, denizanasi: ATK.denizanasi.speed, kilic: ATK.kilic.speed, yengec: 0, yunus: SONAR.speed };
    function botCombat(u, dt) {
      var b = u.bot, k = u.k, t = b.target;
      b.react -= dt;
      if (!t || t.dead || isHidden(t, u.team)) {
        // süper: denizanası müttefikleri iyileştirebilir
        if (u.charId === 'denizanasi' && u.superCharge >= 1) jellySuperCheck(u);
        return;
      }
      var d = dist(u.x, u.y, t.x, t.y);
      var sp = PROJ_SPEED[u.charId];
      var lead = sp ? clamp(d / sp, 0, 1) * 0.75 : 0.6;
      var ax = t.x + t.vx * lead, ay = t.y + t.vy * lead;
      var ang = Math.atan2(ay - u.y, ax - u.x);
      if (d < k.range + 120) { u.angle = ang; u.aimHold = Math.max(u.aimHold, 0.1); }
      var lob = u.charId === 'yengec';
      var los = lob || segClear(u.x, u.y, t.x, t.y, 4);
      if (b.react <= 0 && los && d <= k.range * 0.93 + t.r * 0.5) {
        // cephaneyi biraz idareli kullan
        var urgent = d < k.range * 0.6 || u.hp < u.maxHp * 0.5 || t.hp < t.maxHp * 0.4;
        if (u.ammo >= 2 || urgent || u.ammo >= 1 && Math.random() < 0.04) {
          if (doAttack(u, ang + b.aimErr, ax, ay)) b.aimErr = rand(-0.08, 0.08);
        }
      }
      if (u.superCharge >= 1) {
        var sr = k.superRange;
        switch (u.charId) {
          case 'ahtapot': if (d < sr) doSuper(u, ang, ax, ay); break;
          case 'kopekbaligi': if (d < sr * 0.9 && segClear(u.x, u.y, t.x, t.y, u.r * 0.6)) doSuper(u, ang, ax, ay); break;
          case 'balon': if (d < sr - 10) doSuper(u, ang, ax, ay); break;
          case 'denizanasi': jellySuperCheck(u); break;
          case 'kilic': if (d < sr * 0.95) doSuper(u, ang + b.aimErr * 0.5, ax, ay); break;
          case 'yengec': if (d < sr) doSuper(u, ang, ax, ay); break;
          case 'yunus': dolphinSuperCheck(u, t, d, ang, ax, ay); break;
        }
      }
    }
    function dolphinSuperCheck(u, t, d, ang, ax, ay) {
      var sr = u.k.superRange, hpF = u.hp / u.maxHp;
      if (hpF < 0.3 && d < u.k.range + 100) {
        // kaçış atlayışı: rakipten uzağa, kendi tarafına doğru
        var ownY = u.team === 'blue' ? MAP_H - 250 : 250;
        var ex = u.x - (t.x - u.x) / (d || 1) * sr * 0.6, ey = u.y + (ownY > u.y ? 1 : -1) * sr * 0.8;
        doSuper(u, Math.atan2(ey - u.y, ex - u.x), ex, ey);
        return;
      }
      if (d > 120 && d < sr * 0.95 && (t.hp < t.maxHp * 0.65 || hpF > 0.55)) {
        // atlayıp hedefin ve yakınındaki rakiplerin ortasına in
        var cx = ax, cy = ay, n = 1;
        for (var i = 0; i < units.length; i++) {
          var e = units[i];
          if (e === t || e.team === u.team || e.dead || isHidden(e, u.team)) continue;
          if (dist2(e.x, e.y, t.x, t.y) < 200 * 200) { cx += e.x; cy += e.y; n++; }
        }
        doSuper(u, ang, cx / n, cy / n);
      }
    }
    function jellySuperCheck(u) {
      var R = u.k.superRange, enemies = 0, needy = 0;
      for (var i = 0; i < units.length; i++) {
        var e = units[i];
        if (e.dead || dist2(u.x, u.y, e.x, e.y) > R * R * 0.85) continue;
        if (e.team !== u.team) enemies++;
        else if (e.hp < e.maxHp * 0.55) needy++;
      }
      if (enemies >= 1 || needy >= 1) doSuper(u, u.angle, u.x, u.y);
    }

    // ---- güncelleme ----
    function updateUnit(u, dt) {
      if (u.dead) {
        u.respawnT -= dt;
        if (u.respawnT <= 0) respawn(u);
        return;
      }
      var k = u.k;
      u.cd = Math.max(0, u.cd - dt);
      if (u.ammo < MAX_AMMO) {
        var ammoBefore = Math.floor(u.ammo);
        u.ammo = Math.min(MAX_AMMO, u.ammo + dt / k.reload);
        if (u.isPlayer && Math.floor(u.ammo) > ammoBefore) sfx('reload', null, null, { isPlayer: true });
      }
      if (u.leap) {
        var L = u.leap;
        L.t += dt;
        var lp = clamp(L.t / L.dur, 0, 1);
        u.x = L.sx + (L.tx - L.sx) * lp; u.y = L.sy + (L.ty - L.sy) * lp;
        u.vx = (L.tx - L.sx) / L.dur; u.vy = (L.ty - L.sy) / L.dur;
        u.moving = true; u.walk += dt; u.inBush = false; u.flash = Math.max(0, u.flash - dt * 6);
        if (Math.random() < dt * 20) addParticle(u.x + rand(-12, 12), u.y - leapHeight(u) + rand(-8, 8), rand(-20, 20), rand(10, 40), 0.5, rand(3, 6), 'rgba(230,250,255,0.85)', 'bubble');
        if (lp >= 1) leapLand(u);
        return;
      }
      if (time - u.lastHurt > REGEN_DELAY && time - u.lastAttack > 1.5 && u.hp < u.maxHp) {
        u.hp = Math.min(u.maxHp, u.hp + u.maxHp * REGEN_RATE * dt);
      }
      u.flash = Math.max(0, u.flash - dt * 6);
      u.aimHold = Math.max(0, u.aimHold - dt);
      var px = u.x, py = u.y;
      var spd = k.speed * (u.bSpd || 1);
      if (time < u.slowUntil) spd *= u.slowF;
      if (isInflated(u)) spd *= 0.85;
      var r = bodyR(u);
      if (u.dash) {
        var steps = 3;
        for (var s = 0; s < steps; s++) {
          u.x += u.dash.dx * u.dash.speed * dt / steps;
          u.y += u.dash.dy * u.dash.speed * dt / steps;
          resolveWalls(u, r);
          for (var i = 0; i < units.length; i++) {
            var e = units[i];
            if (e.team === u.team || e.dead || u.dash.hit[e.id]) continue;
            if (dist2(u.x, u.y, e.x, e.y) < Math.pow(u.r + e.r + 12, 2)) {
              u.dash.hit[e.id] = true;
              usfx('hit', e, { isPlayer: !!(u.isPlayer || e.isPlayer), who: [u, e] });
              hurt(e, 1400, u); knock(e, u.x, u.y, 700);
            }
          }
        }
        addParticle(u.x + rand(-10, 10), u.y + rand(-10, 10), 0, 0, 0.4, rand(5, 10), 'rgba(220,245,255,0.8)', 'bubble');
        u.dash.t -= dt;
        if (u.dash.t <= 0) u.dash = null;
        u.moving = true;
      } else {
        u.x += u.mx * spd * dt; u.y += u.my * spd * dt;
        u.moving = Math.abs(u.mx) + Math.abs(u.my) > 0.1;
      }
      u.x += u.kx * dt; u.y += u.ky * dt;
      var damp = Math.exp(-7 * dt); u.kx *= damp; u.ky *= damp;
      resolveWalls(u, r);
      u.vx = (u.x - px) / dt; u.vy = (u.y - py) / dt;
      if (u.moving) {
        u.walk += dt;
        if (u.aimHold <= 0 && !u.dash) {
          var ta = Math.atan2(u.my, u.mx);
          u.angle += angDiff(u.angle, ta) * Math.min(1, dt * 12);
        }
        if (Math.random() < dt * 3) addParticle(u.x - u.mx * u.r, u.y - u.my * u.r, rand(-10, 10), rand(-30, -10), 0.8, rand(2, 4), 'rgba(255,255,255,0.6)', 'bubble');
      }
      u.inBush = tileAtWorld(u.x, u.y) === BUSH;
      if (isInflated(u)) {
        u.inflateTick -= dt;
        if (u.inflateTick <= 0) {
          u.inflateTick = 0.5;
          for (i = 0; i < units.length; i++) {
            e = units[i];
            if (e.team === u.team || e.dead) continue;
            if (dist2(u.x, u.y, e.x, e.y) < Math.pow(r * 1.1 + e.r + 8, 2)) { hurt(e, 320, u); knock(e, u.x, u.y, 450); }
          }
        }
      }
    }

    function updateBullets(dt) {
      for (var i = bullets.length - 1; i >= 0; i--) {
        var b = bullets[i];
        b.age += dt;
        var sx = b.vx * dt, sy = b.vy * dt;
        b.x += sx; b.y += sy; b.dist += Math.sqrt(sx * sx + sy * sy);
        if (b.grow) b.r = b.r0 + b.grow * clamp(b.dist / b.maxDist, 0, 1);
        var dead = false;
        if (isWall(b.x, b.y)) {
          dead = true;
          burst(b.x, b.y, 5, b.style === 'ink' ? '#5b2a6e' : 'rgba(255,255,255,0.8)', 120, 5);
          sfx('wallHit', b.x, b.y, { isPlayer: !!b.owner.isPlayer, vol: 0.8, who: [b.owner] });
        } else if (b.dist >= b.maxDist) {
          dead = true;
          burst(b.x, b.y, 3, 'rgba(255,255,255,0.6)', 60, 4, 'bubble');
        } else {
          for (var j = 0; j < units.length; j++) {
            var e = units[j];
            if (e.team === b.team || e.dead || e.leap) continue;
            if (b.hit && b.hit[e.id]) continue;
            var rr = bodyR(e) + b.r;
            if (dist2(b.x, b.y, e.x, e.y) < rr * rr) {
              sfx('hit', e.x, e.y, { isPlayer: !!(b.owner.isPlayer || e.isPlayer), who: [b.owner, e] });
              hurt(e, b.dmg, b.owner);
              if (b.chain) chainZap(b, e);
              if (b.pierce) { b.hit[e.id] = true; }
              else { dead = true; break; }
            }
          }
        }
        if (dead) bullets.splice(i, 1);
      }
    }
    function chainZap(b, first) {
      var best = null, bd = 240 * 240;
      for (var i = 0; i < units.length; i++) {
        var e = units[i];
        if (e === first || e.team === b.team || e.dead) continue;
        var d = dist2(first.x, first.y, e.x, e.y);
        if (d < bd && segClear(first.x, first.y, e.x, e.y, 0)) { bd = d; best = e; }
      }
      addLineFx('zap', b.owner.x, b.owner.y, first.x, first.y, 0.18);
      if (best) {
        addLineFx('zap', first.x, first.y, best.x, best.y, 0.25);
        sfx('hit', best.x, best.y, { isPlayer: !!(b.owner.isPlayer || best.isPlayer), who: [b.owner, best] });
        hurt(best, b.dmg * 0.5, b.owner);
      }
    }
    function updateLobs(dt) {
      for (var i = lobs.length - 1; i >= 0; i--) {
        var l = lobs[i];
        l.t += dt;
        if (l.t < 0) continue;
        if (l.t >= l.dur) {
          lobs.splice(i, 1);
          if (l.style === 'inkbomb') {
            zones.push({ id: nextObjId++, x: l.tx, y: l.ty, r: l.splash, until: time + 4.5, team: l.team, owner: l.owner, tick: 0, born: time });
            burst(l.tx, l.ty, 20, '#3a1747', 200, 14);
            sfx('explosion', l.tx, l.ty, { isPlayer: !!l.owner.isPlayer, vol: 0.7, who: [l.owner] });
            addRing(l.tx, l.ty, 10, l.splash, 0.4, 'rgba(90,40,110,0.8)', 10);
          } else {
            explode(l.tx, l.ty, l.splash, l.dmg, l.owner, l.team);
          }
        }
      }
    }
    function updateZones(dt) {
      for (var i = zones.length - 1; i >= 0; i--) {
        var z = zones[i];
        if (time > z.until) { zones.splice(i, 1); continue; }
        z.tick -= dt;
        var doTick = z.tick <= 0;
        if (doTick) z.tick = 0.5;
        for (var j = 0; j < units.length; j++) {
          var e = units[j];
          if (e.team === z.team || e.dead) continue;
          if (dist2(z.x, z.y, e.x, e.y) < Math.pow(z.r + e.r * 0.5, 2)) {
            e.slowUntil = time + 0.25; e.slowF = 0.55;
            e.revealUntil = time + 0.5;
            if (doTick) hurt(e, 340, z.owner);
          }
        }
        if (Math.random() < dt * 12) addParticle(z.x + rand(-z.r, z.r) * 0.7, z.y + rand(-z.r, z.r) * 0.7, rand(-20, 20), rand(-20, 20), 1.0, rand(12, 24), 'rgba(50,20,70,0.5)', 'ink');
      }
    }
    function updatePearls(dt) {
      match.clamT -= dt;
      match.clamOpen = Math.max(0, match.clamOpen - dt);
      if (match.clamT <= 0) {
        match.clamT = PEARL_INTERVAL; match.clamOpen = 0.9;
        spawnPearl(CLAM.x, CLAM.y, rand(0, PI2), rand(150, 230));
        burst(CLAM.x, CLAM.y, 12, 'rgba(255,255,255,0.9)', 160, 6, 'bubble');
        sfx('pearlSpawn', CLAM.x, CLAM.y);
      }
      for (var i = pearls.length - 1; i >= 0; i--) {
        var p = pearls[i];
        p.age += dt;
        var nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
        if (isWall(nx, p.y) || nx < 15 || nx > MAP_W - 15) { p.vx = -p.vx * 0.4; nx = p.x; }
        if (isWall(nx, ny) || ny < 15 || ny > MAP_H - 15) { p.vy = -p.vy * 0.4; ny = p.y; }
        p.x = nx; p.y = ny;
        var f = Math.exp(-3 * dt); p.vx *= f; p.vy *= f;
        if (p.age < 0.4) continue;
        for (var j = 0; j < units.length; j++) {
          var u = units[j];
          if (u.dead || u.leap) continue;
          if (dist2(u.x, u.y, p.x, p.y) < Math.pow(bodyR(u) + 16, 2)) {
            u.pearls++;
            u.st.pearlsCollected++;
            burst(p.x, p.y, 8, '#fff6e0', 120, 5);
            usfx('pearlPickup', u);
            pearls.splice(i, 1);
            break;
          }
        }
      }
    }
    function updateMatch(dt) {
      var blue = teamScore('blue'), red = teamScore('red');
      match.blue = blue; match.red = red;
      var sc = { blue: blue, red: red };
      var prevCT = match.countdownTeam;
      if (match.countdownTeam) {
        var ct = match.countdownTeam, ot = ct === 'blue' ? 'red' : 'blue';
        if (sc[ct] < WIN_PEARLS) { match.countdownTeam = null; match.countdown = null; }
        else if (sc[ot] >= WIN_PEARLS && sc[ot] > sc[ct]) { match.countdownTeam = ot; match.countdown = COUNTDOWN_TIME; }
      } else {
        if (blue >= WIN_PEARLS && blue > red) { match.countdownTeam = 'blue'; match.countdown = COUNTDOWN_TIME; }
        else if (red >= WIN_PEARLS && red > blue) { match.countdownTeam = 'red'; match.countdown = COUNTDOWN_TIME; }
      }
      if (!match.countdownTeam) match.tickS = null;
      if (match.countdownTeam && match.countdownTeam !== prevCT) botChatOnCountdown(match.countdownTeam);
      if (match.countdownTeam) {
        match.countdown = Math.max(0, match.countdown - dt);
        var tickS = Math.ceil(match.countdown);
        if (tickS !== match.tickS && tickS > 0) { match.tickS = tickS; sfx('countdownTick'); }
        var c2 = match.countdownTeam, o2 = c2 === 'blue' ? 'red' : 'blue';
        if (match.countdown <= 0 && sc[c2] > sc[o2]) { endMatch(c2); return; }
      }
      match.timeLeft -= dt;
      if (match.timeLeft <= 0) {
        match.timeLeft = 0;
        endMatch(blue > red ? 'blue' : red > blue ? 'red' : null);
      }
    }
    function endMatch(winner) {
      if (match.over) return;
      match.over = true; match.winner = winner || null;
      match.blue = teamScore('blue'); match.red = teamScore('red');
      emitHud();
      var result = !winner ? 'draw' : winner === player.team ? 'win' : 'lose';
      botChatOnEnd(winner);
      sfx(result);
      emit('gameOver', {
        result: result,
        blueScore: match.blue, redScore: match.red,
        stats: statsOut(stats)
      });
    }
    function statsOut(s) {
      return { kills: s.kills, deaths: s.deaths, pearlsCollected: s.pearlsCollected, damageDealt: Math.round(s.damageDealt) };
    }
    function updateFx(dt) {
      var i;
      for (i = particles.length - 1; i >= 0; i--) {
        var p = particles[i];
        p.life -= dt;
        if (p.life <= 0) { particles.splice(i, 1); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        var f = Math.exp(-3 * dt); p.vx *= f; p.vy *= f;
        if (p.kind === 'bubble') p.vy -= 40 * dt;
      }
      for (i = effects.length - 1; i >= 0; i--) { effects[i].t += dt; if (effects[i].t >= effects[i].dur) effects.splice(i, 1); }
      for (i = texts.length - 1; i >= 0; i--) { texts[i].life -= dt; texts[i].y -= 40 * dt; if (texts[i].life <= 0) texts.splice(i, 1); }
      // ortam kabarcıkları (kamera çevresinde)
      var vw = cssW / zoom, vh = cssH / zoom;
      if (bubbles.length < Q.bubbles && Math.random() < dt * 8) {
        bubbles.push({ x: cam.x + rand(-vw / 2, vw / 2), y: cam.y + rand(-vh / 2, vh / 2 + 100), r: rand(2, 7), vy: rand(-45, -20), ph: rand(0, PI2), life: rand(4, 9) });
      }
      for (i = bubbles.length - 1; i >= 0; i--) {
        var bb = bubbles[i];
        bb.life -= dt; bb.y += bb.vy * dt; bb.x += Math.sin(time * 2 + bb.ph) * 12 * dt;
        if (bb.life <= 0 || Math.abs(bb.x - cam.x) > vw || Math.abs(bb.y - cam.y) > vh) bubbles.splice(i, 1);
      }
    }

    function update(dt) {
      time += dt;
      if (botChatQ.length) updateBotChat();
      if (match.over) { updateFx(dt); return; }
      updatePlayer();
      var i, u;
      for (i = 0; i < units.length; i++) {
        u = units[i];
        if (u.remote) { updateRemote(u); continue; }
        if (!u.bot || u.dead) continue;
        u.bot.thinkT -= dt;
        if (u.bot.thinkT <= 0) { u.bot.thinkT = rand(0.18, 0.28); botThink(u); }
        botMove(u, dt);
        botCombat(u, dt);
      }
      for (i = 0; i < units.length; i++) updateUnit(units[i], dt);
      updateBullets(dt);
      updateLobs(dt);
      updateZones(dt);
      updatePearls(dt);
      updateMatch(dt);
      updateFx(dt);
      updateCamera(dt);
    }
    function updateCamera(dt) {
      var f = Math.min(1, dt * 7);
      var vw2 = cssW / zoom / 2, vh2 = cssH / zoom / 2, m = 150;
      // kısa (yatay telefon) ekranlarda kamera rakip tarafa (yukarı) biraz önden bakar
      var look = player.dead ? 0 : clamp((600 - vh2) * 0.5, 0, 110) * (player.team === 'blue' ? -1 : 1);
      cam.x += (player.x - cam.x) * f; cam.y += (player.y + look - cam.y) * f;
      cam.x = vw2 * 2 > MAP_W + 2 * m ? MAP_W / 2 : clamp(cam.x, vw2 - m, MAP_W - vw2 + m);
      cam.y = vh2 * 2 > MAP_H + 2 * m ? MAP_H / 2 : clamp(cam.y, vh2 - m, MAP_H - vh2 + m);
    }

    function emitHud() {
      var p = IS_CLIENT ? ownHud : player;
      emit('hud', {
        hp: Math.max(0, Math.round(p.hp)), maxHp: p.maxHp,
        ammo: Math.round(p.ammo * 100) / 100, maxAmmo: MAX_AMMO,
        superCharge: p.superCharge, myPearls: p.pearls,
        blueScore: match.blue, redScore: match.red,
        timeLeft: Math.max(0, Math.ceil(match.timeLeft)),
        countdown: match.countdownTeam ? Math.ceil(match.countdown) : null,
        countdownTeam: match.countdownTeam || null,
        respawnIn: p.dead ? Math.max(0, Math.ceil(p.respawnT)) : null
      });
    }

    // ================= hızlı mesajlar (konuşma balonları) =================
    // Metin tablosu js/quickchat.js'te (window.SeaChat); motor yalnızca sayısal id taşır.
    var chatBubbles = [];              // [{u, text, emoji, born (ms), dur (ms)}] — birim başına en fazla 1
    var CHAT_DUR = 3000, CHAT_POP = 150, CHAT_FADE = 500, chatClock = 0; // chatClock: çizim karelerinden biriken ms
    var botChatQ = [], botChatNext = 6;  // bot tepkileri (yalnızca single/host); botChatNext: sim zamanı
    function chatMsg(id) {
      var C = window.SeaChat;
      return C && typeof C.get === 'function' ? C.get(id) : null;
    }
    function findChatUnit(who) {
      if (who == null || who === 'local') return player && !player.placeholder ? player : null;
      var i;
      if (typeof who === 'number') { for (i = 0; i < units.length; i++) if (units[i].id === who) return units[i]; return null; }
      var s = String(who);
      for (i = 0; i < units.length; i++) if (units[i].pid != null && units[i].pid === s) return units[i];
      return null;
    }
    function addChatBubble(u, m) {
      for (var i = chatBubbles.length - 1; i >= 0; i--) if (chatBubbles[i].u === u) chatBubbles.splice(i, 1);
      chatBubbles.push({ u: u, text: m.text, emoji: !!m.emoji, born: chatClock, dur: CHAT_DUR, w: 0 });
      if (chatBubbles.length > 12) chatBubbles.shift();
    }
    // Genel API: oyuncunun/birimin üstünde balon göster. who: playerId (string), birim id (number) veya 'local'.
    // Görünürlük (takım mesajı) kontrolünü çağıran yapar (ağda host süzer). Kayıt satırını da çağıran yazar.
    function showChat(who, msgId) {
      if (destroyed || options.demo) return false;
      var m = chatMsg(msgId), u = findChatUnit(who);
      if (!m || !u) return false;
      addChatBubble(u, m);
      if (!IS_CLIENT && !u.bot) maybeBotReply(u, msgId);
      return true;
    }
    // Bot konuşması (single/host): yerelde göster (takım kuralına göre), host ise istemcilere fx ile ilet.
    function botSay(u, msgId) {
      var m = chatMsg(msgId);
      if (!m || !u || !u.bot || options.demo) return;
      rec({ k: 'c', u: u.id, m: msgId });
      if (m.team && player && u.team !== player.team) return;
      addChatBubble(u, m);
      emit('chat', { name: labelName(u), team: u.team, msgId: msgId, bot: true });
    }
    function queueBotChat(u, msgId, delay, force) {
      if (!u || !u.bot || options.demo || !window.SeaChat) return false;
      if (!force && time < botChatNext) return false;
      for (var i = 0; i < botChatQ.length; i++) if (botChatQ[i].u === u) return false;
      if (!force) botChatNext = time + rand(7, 12);
      botChatQ.push({ u: u, m: msgId, at: time + delay });
      return true;
    }
    function updateBotChat() {
      for (var i = botChatQ.length - 1; i >= 0; i--) {
        var q = botChatQ[i];
        if (time < q.at) continue;
        botChatQ.splice(i, 1);
        if (units.indexOf(q.u) >= 0 && q.u.bot && (!q.u.dead || match.over)) botSay(q.u, q.m);
      }
    }
    function randomBot(team, alive) {
      var list = [];
      for (var i = 0; i < units.length; i++) { var u = units[i]; if (u.bot && u.team === team && (!alive || !u.dead)) list.push(u); }
      return list.length ? list[Math.floor(Math.random() * list.length)] : null;
    }
    var CID = { COME: 0, ATTACK: 1, HELP: 4, DEFEND: 5, THANKS: 6, GG: 7, THUMBS: 10, LOL: 11, PARTY: 15 };
    function maybeBotReply(u, msgId) {
      if (options.demo || match.over) return;
      // takım arkadaşı "Bana gel / Saldır / Yardım et / Savun" derse bir bot bazen 👍 ile yanıtlar
      if ((msgId === CID.COME || msgId === CID.ATTACK || msgId === CID.HELP || msgId === CID.DEFEND) && Math.random() < 0.35) {
        queueBotChat(randomBot(u.team, true), CID.THUMBS, rand(0.6, 1.3), true);
      }
    }
    function botChatOnKill(t, src) {
      if (!src || !src.bot || src === t || options.demo) return;
      if (!(t.isPlayer || (t.pid && !t.bot))) return;
      if (Math.random() < 0.12) queueBotChat(src, CID.LOL, rand(0.3, 0.8));
    }
    function botChatOnCountdown(team) {
      if (options.demo) return;
      var other = team === 'blue' ? 'red' : 'blue';
      if (Math.random() < 0.5) queueBotChat(randomBot(team, true), CID.DEFEND, rand(0.4, 1.2));
      else if (Math.random() < 0.6) queueBotChat(randomBot(other, true), CID.ATTACK, rand(0.4, 1.2));
    }
    function botChatOnEnd(winner) {
      if (options.demo) return;
      var bots = units.filter(function (u) { return u.bot; });
      bots = shuffled(bots).slice(0, 3);
      var n = 0;
      for (var i = 0; i < bots.length && n < 2; i++) {
        if (Math.random() > 0.45) continue;
        var won = winner && bots[i].team === winner;
        queueBotChat(bots[i], won && Math.random() < 0.4 ? CID.PARTY : CID.GG, rand(0.8, 2.8), true);
        n++;
      }
    }
    function drawChatBubbles(list) {
      if (!chatBubbles.length) return;
      var nowT = chatClock;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (var i = chatBubbles.length - 1; i >= 0; i--) {
        var b = chatBubbles[i], age = nowT - b.born;
        if (age >= b.dur || units.indexOf(b.u) < 0) { chatBubbles.splice(i, 1); continue; }
        var u = b.u;
        if (list.indexOf(u) < 0) continue; // görünmüyor (öldü / çalıda / ekran dışı)
        var r = u.r * (isInflated(u) ? 1.6 : 1);
        var sx = (u.x - cam.x) * zoom + cssW / 2, sy = (u.y - leapHeight(u) - cam.y) * zoom + cssH / 2;
        var top = sy - r * zoom - 16;              // can barının merkezi (drawLabels ile aynı)
        var bottom = top - (u.pearls > 0 ? 46 : 26); // isim (ve inci) etiketinin üstü
        var font = b.emoji ? '26px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif' : 'bold 14px "Trebuchet MS", Arial, sans-serif';
        ctx.font = font;
        if (!b.w) b.w = ctx.measureText(b.text).width;
        var bw = Math.max(b.emoji ? 40 : 44, b.w + (b.emoji ? 14 : 20)), bh = b.emoji ? 38 : 28, tail = 7;
        var pop = clamp(age / CHAT_POP, 0, 1), sc = 0.6 + 0.4 * pop;
        var alpha = clamp((b.dur - age) / CHAT_FADE, 0, 1) * (0.4 + 0.6 * pop);
        // Normalde etiketin üstünde (kuyruk aşağı). Ekranın üst kenarına (skor tablosu bölgesi) taşacaksa
        // birimin yanına alınır (kuyruk birime doğru, sola/sağa).
        var x0, y0, by, cx, side = 0, rad = Math.min(12, bh / 2);
        by = bottom - tail;
        if (by - bh < 56) {
          side = sx + 44 + bw <= cssW - 4 ? 1 : -1;
          x0 = side > 0 ? sx + 44 : sx - 44 - bw;
          y0 = clamp(top - 6 - bh / 2, 4, cssH - bh - 4); by = y0 + bh;
        } else {
          x0 = clamp(sx, bw / 2 + 4, cssW - bw / 2 - 4) - bw / 2; y0 = by - bh;
        }
        cx = x0 + bw / 2;
        var ox = side > 0 ? x0 : side < 0 ? x0 + bw : cx, oy = side ? y0 + bh / 2 : by; // büyüme merkezi
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(ox, oy); ctx.scale(sc, sc); ctx.translate(-ox, -oy);
        var tx = clamp(sx, x0 + rad + 4, x0 + bw - rad - 4), ty = y0 + bh / 2, x1 = x0 + bw;
        ctx.beginPath();
        ctx.moveTo(x0 + rad, y0);
        ctx.lineTo(x1 - rad, y0); ctx.quadraticCurveTo(x1, y0, x1, y0 + rad);
        if (side < 0) { ctx.lineTo(x1, ty - 6); ctx.lineTo(x1 + tail, ty); ctx.lineTo(x1, ty + 6); }
        ctx.lineTo(x1, by - rad); ctx.quadraticCurveTo(x1, by, x1 - rad, by);
        if (!side) { ctx.lineTo(tx + 6, by); ctx.lineTo(tx, by + tail); ctx.lineTo(tx - 6, by); }
        ctx.lineTo(x0 + rad, by); ctx.quadraticCurveTo(x0, by, x0, by - rad);
        if (side > 0) { ctx.lineTo(x0, ty + 6); ctx.lineTo(x0 - tail, ty); ctx.lineTo(x0, ty - 6); }
        ctx.lineTo(x0, y0 + rad); ctx.quadraticCurveTo(x0, y0, x0 + rad, y0);
        ctx.closePath();
        ctx.fillStyle = 'rgba(0,15,30,0.35)';
        ctx.save(); ctx.translate(0, 3); ctx.fill(); ctx.restore();
        ctx.fillStyle = '#f6fcff'; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = u.isPlayer ? '#2fd27a' : TEAM_COLOR[u.team]; ctx.stroke();
        ctx.fillStyle = '#082640';
        ctx.fillText(b.text, cx, y0 + bh / 2 + 1);
        ctx.restore();
      }
    }

    // ================= çok oyunculu: host snapshot =================
    var STYLES =['ink', 'tooth', 'spike', 'zap', 'needle', 'sonar'];
    var STYLE_SPEED = { ink: ATK.ahtapot.speed, tooth: ATK.kopekbaligi.speed, spike: ATK.balon.speed, zap: ATK.denizanasi.speed, needle: ATK.kilic.speed, sonar: SONAR.speed };
    var snapSeq = 0, metaDirty = true;
    function unitFlags(u) {
      return (u.inBush ? 1 : 0) | (time < u.shieldUntil ? 2 : 0) | (time < u.slowUntil ? 4 : 0) | (isInflated(u) ? 8 : 0) |
        (u.moving ? 16 : 0) | (time < u.revealUntil ? 32 : 0) | (u.dash ? 64 : 0);
    }
    function getSnapshot() {
      if (!IS_HOST) return null;
      snapSeq++;
      var i, s = {
        t: Math.round(time * 1000) / 1000, q: snapSeq,
        timeLeft: r1(Math.max(0, match.timeLeft)), blue: match.blue, red: match.red,
        countdown: match.countdownTeam ? r1(match.countdown) : null, countdownTeam: match.countdownTeam || null,
        ck: r1(match.clamT), co: r2(match.clamOpen), over: null,
        units: [], projs: [], lobs: [], zones: [], pearls: [], fx: fxRec
      };
      fxRec = []; fxNameCount = {};
      if (metaDirty || snapSeq <= 3 || snapSeq % 10 === 0) {
        metaDirty = false;
        s.meta = units.map(function (u) {
          var m = { i: u.id, n: u.name, c: u.charId, t: u.team, mh: u.maxHp };
          if (u.pid) m.pid = u.pid;
          if (u.pid && !u.bot) m.hu = 1;
          return m;
        });
      }
      for (i = 0; i < units.length; i++) {
        var u = units[i];
        var e = { i: u.id, x: Math.round(u.x), y: Math.round(u.y), a: r2(u.angle), h: Math.max(0, Math.round(u.hp)), am: r1(u.ammo), s: r2(u.superCharge), p: u.pearls, f: unitFlags(u) };
        if (u.dead) e.d = r1(Math.max(0, u.respawnT));
        if (u.leap) { var L = u.leap; e.L = [Math.round(L.sx), Math.round(L.sy), Math.round(L.tx), Math.round(L.ty), r2(L.t), r2(L.dur), Math.round(L.h)]; }
        s.units.push(e);
      }
      for (i = 0; i < bullets.length; i++) {
        var b = bullets[i];
        s.projs.push([b.id, Math.round(b.x), Math.round(b.y), Math.round(b.ang * 100), STYLES.indexOf(b.style), Math.round(b.r), Math.round(b.age * 100)]);
      }
      for (i = 0; i < lobs.length; i++) {
        var l = lobs[i];
        s.lobs.push([l.id, Math.round(l.sx), Math.round(l.sy), Math.round(l.tx), Math.round(l.ty), Math.round(l.t * 100), Math.round(l.dur * 100), Math.round(l.h), l.style === 'inkbomb' ? 1 : 0, l.team === 'red' ? 1 : 0, Math.round(l.splash)]);
      }
      for (i = 0; i < zones.length; i++) {
        var z = zones[i];
        s.zones.push([z.id, Math.round(z.x), Math.round(z.y), Math.round(z.r), r2(z.until), r2(z.born), z.team === 'red' ? 1 : 0]);
      }
      for (i = 0; i < pearls.length; i++) s.pearls.push([pearls[i].id, Math.round(pearls[i].x), Math.round(pearls[i].y)]);
      if (match.over) {
        var st = {};
        for (i = 0; i < units.length; i++) if (units[i].pid) st[units[i].pid] = statsOut(units[i].st);
        s.over = { winner: match.winner, blue: match.blue, red: match.red, stats: st };
      }
      return s;
    }
    function removePlayer(pid) {
      if (!IS_HOST || pid == null) return false;
      pid = String(pid);
      for (var i = 0; i < units.length; i++) {
        var u = units[i];
        if (u.pid !== pid || !u.remote) continue;
        u.remote = null; u.mx = u.my = 0;
        u.bot = makeBotState(u);
        clearBoost(u);
        if (u.name.indexOf(' (bot)') < 0) u.name = u.name + ' (bot)';
        metaDirty = true;
        return true;
      }
      return false;
    }

    // ================= çok oyunculu: istemci =================
    var CL_DELAY = 0.11, CL_EXTRAP = 0.25;
    var snaps = [], clockOff = null, fxQueue = [], cUnits = {}, metaById = {}, me = null, pendingOver = null;
    var ownHud = { hp: 0, maxHp: 1, ammo: 0, superCharge: 0, pearls: 0, dead: false, respawnT: 0 };
    var clientSpd = IS_CLIENT ? cleanBoost(options.playerBoost).spd : 1; // kendi hareket tahmini için (hız hilesi)
    var lastNewest = null, prevOwnSc = null, prevOwnAmmo = null, inputBlocked = false;
    var pred = null;
    var netIn = { moveX: 0, moveY: 0, aimX: 0, aimY: 0, attack: false, attackTaps: 0, superPresses: 0, touch: false };
    var inputSendT = 0, inputKeepT = 0, inputDirty = true, lastSentKey = '';
    var pRecv = 0, pApplied = 0;

    function applyMeta(m) {
      if (!m || !isFinite(m.i)) return;
      var id = m.i | 0, charId = allIds.indexOf(m.c) >= 0 ? m.c : allIds[0];
      var u = cUnits[id];
      var team = m.t === 'red' ? 'red' : 'blue';
      var pid = m.pid != null ? String(m.pid) : null;
      if (!u) {
        var ch = SE.getCharacter(charId);
        u = cUnits[id] = {
          id: id, charId: charId, ch: ch, k: ch.kit, team: team, r: ch.kit.radius, name: '', pid: pid,
          x: 0, y: 0, angle: team === 'blue' ? -Math.PI / 2 : Math.PI / 2, hp: ch.kit.hp, maxHp: ch.kit.hp, ammo: MAX_AMMO, superCharge: 0,
          pearls: 0, dead: false, respawnT: 0, leap: null, walk: rand(0, 10), moving: false, flash: 0, isPlayer: false,
          shieldUntil: 0, slowUntil: 0, slowF: 0.5, inflateUntil: 0, revealUntil: 0, inBush: false, dash: null, mx: 0, my: 0, vx: 0, vy: 0, seen: false
        };
        units.push(u);
      }
      u.team = team; u.pid = pid;
      u.name = cleanName(m.n, u.ch.name);
      if (isFinite(m.mh) && m.mh > 0) u.maxHp = +m.mh;
      u.isPlayer = pid != null && pid === localPlayerId;
      if (u.isPlayer && me !== u) { me = u; player = u; localTeam = u.team; stats = newStats(); }
      metaById[id] = m;
    }
    function indexSnap(s) {
      var i, m = {};
      if (Array.isArray(s.units)) for (i = 0; i < s.units.length; i++) { var e = s.units[i]; if (e && isFinite(e.i) && isFinite(e.x) && isFinite(e.y)) m[e.i] = e; }
      s._u = m;
      function byId(arr) { var o = {}; if (Array.isArray(arr)) for (var j = 0; j < arr.length; j++) { var a = arr[j]; if (Array.isArray(a) && isFinite(a[0])) o[a[0]] = a; } return o; }
      s._b = byId(s.projs); s._l = byId(s.lobs); s._p = byId(s.pearls);
    }
    function applySnapshot(s) {
      if (!IS_CLIENT || destroyed || !s || typeof s !== 'object' || !isFinite(s.t)) return;
      pRecv++;
      if (Array.isArray(s.meta)) s.meta.forEach(applyMeta);
      var nowS = nowMs() / 1000, sample = s.t - nowS;
      if (clockOff == null || Math.abs(sample - clockOff) > 1) clockOff = sample;
      else if (sample > clockOff) clockOff += (sample - clockOff) * 0.25;
      else clockOff += (sample - clockOff) * 0.02;
      var newest = snaps.length ? snaps[snaps.length - 1] : null;
      if (newest && Math.abs(s.t - newest.t) < 1e-6) return; // kopya
      if (Array.isArray(s.fx) && s.fx.length) fxQueue.push({ t: s.t, list: s.fx });
      if (s.over && typeof s.over === 'object' && !pendingOver) pendingOver = { t: s.t, over: s.over };
      indexSnap(s);
      pApplied++;
      if (!newest || s.t > newest.t) snaps.push(s);
      else {
        // sırasız gelen: doğru yere yerleştir (çok eskiyse durumu yok say)
        if (s.t < snaps[0].t) return;
        for (var i = snaps.length - 1; i >= 0; i--) if (snaps[i].t < s.t) { snaps.splice(i + 1, 0, s); break; }
      }
      var nt = snaps[snaps.length - 1].t;
      while (snaps.length > 2 && snaps[1].t < nt - 1.5) snaps.shift();
    }
    function lerp(a, b, f) { return a + (b - a) * f; }
    function clientInterpolate(rt) {
      var n = snaps.length, s0, s1, i;
      if (!n) return;
      if (n === 1 || rt <= snaps[0].t) { s0 = s1 = snaps[0]; }
      else if (rt >= snaps[n - 1].t) { s0 = snaps[n - 2]; s1 = snaps[n - 1]; }
      else { for (i = n - 1; i > 0; i--) if (snaps[i - 1].t <= rt) { s0 = snaps[i - 1]; s1 = snaps[i]; break; } }
      var span = s1.t - s0.t;
      var rtc = Math.min(rt, s1.t + CL_EXTRAP);
      var a = span > 1e-6 ? (rtc - s0.t) / span : 1;
      a = clamp(a, 0, 1 + CL_EXTRAP / Math.max(span, 0.02));
      var since1 = rtc - s1.t; // s1'e göre zaman (geçmişte negatif)
      // birimler
      for (var id in s1._u) {
        var u = cUnits[id];
        if (!u) continue;
        var e1 = s1._u[id], e0 = s0._u[id] || e1;
        var big = Math.abs(e1.x - e0.x) + Math.abs(e1.y - e0.y) > 300 || (!!e0.d) !== (!!e1.d);
        var ua = big ? 1 : a;
        u.seen = true;
        if (e1.L && Array.isArray(e1.L) && e1.L.length === 7) {
          var L = e1.L, lt = clamp(L[4] + since1, 0, L[5]);
          u.leap = { sx: L[0], sy: L[1], tx: L[2], ty: L[3], t: lt, dur: Math.max(0.05, L[5]), h: L[6] };
          var lp = clamp(lt / u.leap.dur, 0, 1);
          u.x = lerp(L[0], L[2], lp); u.y = lerp(L[1], L[3], lp);
        } else {
          u.leap = null;
          var nx = lerp(e0.x, e1.x, ua), ny = lerp(e0.y, e1.y, ua);
          u.vx = span > 1e-6 && !big ? (e1.x - e0.x) / span : 0; u.vy = span > 1e-6 && !big ? (e1.y - e0.y) / span : 0;
          u.x = clamp(nx, 0, MAP_W); u.y = clamp(ny, 0, MAP_H);
        }
        var a0 = isFinite(e0.a) ? e0.a : 0, a1 = isFinite(e1.a) ? e1.a : a0;
        u.angle = big ? a1 : a0 + angDiff(a0, a1) * clamp(ua, 0, 1);
        var f = e1.f | 0;
        u.inBush = !!(f & 1); u.moving = !!(f & 16);
        u.shieldUntil = f & 2 ? time + 1 : 0; u.slowUntil = f & 4 ? time + 1 : 0; u.inflateUntil = f & 8 ? time + 1 : 0;
        u.revealUntil = f & 32 ? time + 0.3 : 0; u.dash = f & 64 ? {} : null;
        if (!u.isPlayer) {
          u.hp = +e1.h || 0; u.ammo = +e1.am || 0; u.superCharge = +e1.s || 0; u.pearls = e1.p | 0;
          u.dead = e1.d != null; u.respawnT = +e1.d || 0;
        }
      }
      // mermiler: iki snapshot arasında id ile; yeni doğanlar geriye, kaybolanlar ileriye doğru tahmin
      bullets.length = 0;
      var bid, b0, b1;
      for (bid in s1._b) {
        b1 = s1._b[bid]; b0 = s0._b[bid];
        var st = STYLES[b1[4]] || 'ink', ang = (b1[3] || 0) / 100, bx, by;
        if (b0 && s0 !== s1) { bx = lerp(b0[1], b1[1], a); by = lerp(b0[2], b1[2], a); }
        else {
          if (since1 < -(b1[6] || 0) / 100) continue; // henüz atılmadı
          bx = b1[1] + Math.cos(ang) * STYLE_SPEED[st] * since1; by = b1[2] + Math.sin(ang) * STYLE_SPEED[st] * since1;
        }
        if (isWall(bx, by)) continue;
        bullets.push({ x: bx, y: by, ang: ang, style: st, r: Math.max(1, b1[5] || 10) });
      }
      if (s0 !== s1) for (bid in s0._b) {
        if (s1._b[bid]) continue;
        b0 = s0._b[bid];
        var st0 = STYLES[b0[4]] || 'ink', ang0 = (b0[3] || 0) / 100, dt0 = rtc - s0.t;
        if (dt0 > span * 0.6) continue;
        var x0 = b0[1] + Math.cos(ang0) * STYLE_SPEED[st0] * dt0, y0 = b0[2] + Math.sin(ang0) * STYLE_SPEED[st0] * dt0;
        if (!isWall(x0, y0)) bullets.push({ x: x0, y: y0, ang: ang0, style: st0, r: Math.max(1, b0[5] || 10) });
      }
      // lob'lar
      lobs.length = 0;
      function pushLob(l, snapT) {
        var t = l[5] / 100 + (rtc - snapT), dur = Math.max(0.05, l[6] / 100);
        if (t >= dur) return;
        lobs.push({ sx: l[1], sy: l[2], tx: l[3], ty: l[4], t: t, dur: dur, h: l[7], style: l[8] ? 'inkbomb' : 'bubble', team: l[9] ? 'red' : 'blue', splash: Math.max(1, l[10]) });
      }
      for (bid in s1._l) pushLob(s1._l[bid], s1.t);
      if (s0 !== s1) for (bid in s0._l) if (!s1._l[bid]) pushLob(s0._l[bid], s0.t);
      // mürekkep bulutları
      zones.length = 0;
      if (Array.isArray(s1.zones)) for (i = 0; i < s1.zones.length; i++) {
        var z = s1.zones[i];
        if (!Array.isArray(z) || !(z[4] > time)) continue;
        zones.push({ id: z[0], x: z[1], y: z[2], r: Math.max(1, z[3]), until: z[4], born: Math.min(z[5], time), team: z[6] ? 'red' : 'blue' });
      }
      // inciler
      pearls.length = 0;
      for (bid in s1._p) {
        var p1 = s1._p[bid], p0 = s0._p[bid] || p1;
        pearls.push({ id: p1[0], x: lerp(p0[1], p1[1], clamp(a, 0, 1)), y: lerp(p0[2], p1[2], clamp(a, 0, 1)), ph: (p1[0] * 1.7) % PI2 });
      }
      if (s0 !== s1) for (bid in s0._p) if (!s1._p[bid] && a < 0.5) { var pp = s0._p[bid]; pearls.push({ id: pp[0], x: pp[1], y: pp[2], ph: (pp[0] * 1.7) % PI2 }); }
      match.clamT = clamp((+s1.ck || 0) - since1, 0, PEARL_INTERVAL);
      match.clamOpen = Math.max(0, (+s1.co || 0) - Math.max(0, since1));
    }
    function clientFxUnit(id) { return id ? cUnits[id] || null : null; }
    function str(v, max) { return typeof v === 'string' && v.length <= max ? v : null; }
    function runFx(o) {
      if (!o || typeof o !== 'object') return;
      var x = +o.x, y = +o.y;
      switch (o.k) {
        case 's': {
          if (!isFinite(x) || !isFinite(y) || !str(o.n, 20)) return;
          var mine = false;
          if (me && Array.isArray(o.u)) for (var i = 0; i < o.u.length; i++) if (o.u[i] === me.id) mine = true;
          var so = { isPlayer: mine };
          if (str(o.c, 20)) so.charId = o.c;
          if (isFinite(o.v)) so.vol = clamp(+o.v, 0, 1);
          sfx(o.n, x, y, so);
          break;
        }
        case 'b':
          if (!isFinite(x) || !isFinite(y) || !str(o.c, 40)) return;
          burst(x, y, clamp(o.n | 0, 0, 40), o.c, num(o.s, 0, 2000), num(o.z, 0.5, 40), o.d === 'bubble' || o.d === 'ink' ? o.d : undefined);
          break;
        case 'r':
          if (!isFinite(x) || !isFinite(y) || !str(o.c, 40)) return;
          addRing(x, y, num(o.a, 0, 2000), num(o.b, 0, 2000), num(o.d, 0.05, 3), o.c, num(o.w, 1, 40));
          break;
        case 'e':
          if ((o.ty !== 'beam' && o.ty !== 'zap') || !isFinite(x) || !isFinite(y) || !isFinite(o.x2) || !isFinite(o.y2)) return;
          addLineFx(o.ty, x, y, +o.x2, +o.y2, num(o.d, 0.05, 3), num(o.w, 0, 100));
          break;
        case 'h': case 'hl': {
          var tu = clientFxUnit(o.t), su = clientFxUnit(o.s), amt = Math.round(num(o.a, 0, 1e6));
          if (!tu) return;
          if (o.k === 'h') {
            tu.flash = 1;
            if (tu === me || (su && su === me)) addText(tu.x, tu.y - tu.r - 12, amt, tu === me ? '#ff7070' : '#ffffff');
            burst(tu.x, tu.y, 6, tu.ch.color, 160, 6);
            if (tu === me) sfx('playerHurt', null, null, { isPlayer: true });
            if (su === me) stats.damageDealt += amt;
          } else {
            if (tu === me || (su && su === me)) addText(tu.x, tu.y - tu.r - 12, '+' + amt, '#7dffa8');
            burst(tu.x, tu.y, 6, '#7dffa8', 100, 5, 'bubble');
          }
          break;
        }
        case 'k': {
          var ku = clientFxUnit(o.a), vu = clientFxUnit(o.v);
          if (!vu) return;
          killFx(isFinite(x) ? x : vu.x, isFinite(y) ? y : vu.y, vu.ch.color);
          emit('kill', { killerName: ku ? labelName(ku) : 'Okyanus', killerTeam: ku ? ku.team : null, victimName: labelName(vu), victimTeam: vu.team });
          break;
        }
        case 'c': { // bot hızlı mesajı (insan oyuncuların mesajları ayrı ağ mesajıyla gelir)
          var cu = clientFxUnit(o.u), cm = chatMsg(o.m);
          if (!cu || !cm || options.demo) return;
          if (cm.team && cu.team !== localTeam) return; // rakip takımın taktik mesajı
          addChatBubble(cu, cm);
          emit('chat', { name: labelName(cu), team: cu.team, msgId: cm.id, bot: true });
          break;
        }
      }
    }
    function readLocalMove() {
      var mx = 0, my = 0;
      if (inputBlocked) return { x: 0, y: 0 };
      if (keys.KeyW || keys.ArrowUp) my -= 1;
      if (keys.KeyS || keys.ArrowDown) my += 1;
      if (keys.KeyA || keys.ArrowLeft) mx -= 1;
      if (keys.KeyD || keys.ArrowRight) mx += 1;
      if (vin.active) { mx += vin.moveX || 0; my += vin.moveY || 0; }
      var ml = Math.sqrt(mx * mx + my * my);
      if (ml > 1) { mx /= ml; my /= ml; }
      return { x: mx, y: my };
    }
    // istemci: yerel girdiyi NetInput'a çevir ve gönder (~30 Hz, dokunuş/süperde hemen)
    function clientInput(dt, mv) {
      var p = player, vActive = vin.active && !inputBlocked;
      var range = p.k ? p.k.range : 500;
      var ax = 0, ay = 0, show = false, ang = p.angle || 0, tx = p.x, ty = p.y;
      var vax = vActive ? (vin.aimX || 0) : 0, vay = vActive ? (vin.aimY || 0) : 0, vmag = Math.sqrt(vax * vax + vay * vay);
      if (vmag > 0.2) {
        ax = vax; ay = vay; show = true; ang = Math.atan2(vay, vax);
        var rr = range * clamp(vmag, 0.25, 1); tx = p.x + Math.cos(ang) * rr; ty = p.y + Math.sin(ang) * rr;
      } else if (mouse.active && !vin.active && !inputBlocked) {
        var w = screenToWorld(mouse.x, mouse.y), dx = w.x - p.x, dy = w.y - p.y, d = Math.sqrt(dx * dx + dy * dy);
        if (d > 1) {
          var pw = clamp(d / range, 0.21, 1); // fare her zaman elle nişan (otomatik nişan eşiğinin üstünde)
          ax = dx / d * pw; ay = dy / d * pw; show = true; ang = Math.atan2(dy, dx); tx = w.x; ty = w.y;
        }
      }
      aimInfo.show = show && !p.dead && !p.placeholder && !match.over; aimInfo.ang = ang; aimInfo.tx = tx; aimInfo.ty = ty;
      if (inputBlocked) { attackQueued = false; superQueued = false; }
      var vs = vActive && !!vin.super;
      if (vs && !prevVSuper) superQueued = true;
      prevVSuper = vs;
      if (superQueued) { superQueued = false; netIn.superPresses++; inputDirty = true; }
      if (attackQueued) { attackQueued = false; netIn.attackTaps++; inputDirty = true; }
      netIn.moveX = r2(mv.x); netIn.moveY = r2(mv.y); netIn.aimX = r2(ax); netIn.aimY = r2(ay);
      netIn.attack = !inputBlocked && (mouse.down || (vActive && !!vin.attack));
      netIn.touch = !!vin.active;
      var key = netIn.moveX + ',' + netIn.moveY + ',' + netIn.aimX + ',' + netIn.aimY + ',' + netIn.attack;
      inputSendT -= dt; inputKeepT -= dt;
      if (!onLocalInput || match.over) return;
      if (inputDirty || (key !== lastSentKey && inputSendT <= 0) || inputKeepT <= 0) {
        inputDirty = false; lastSentKey = key; inputSendT = 1 / 30; inputKeepT = 0.25;
        var out = { moveX: netIn.moveX, moveY: netIn.moveY, aimX: netIn.aimX, aimY: netIn.aimY, attack: netIn.attack,
          attackTaps: netIn.attackTaps, superPresses: netIn.superPresses, touch: netIn.touch };
        try { onLocalInput(out); } catch (err) { if (window.console) console.error(err); }
      }
    }
    function clientUpdate(dt) {
      var nowS = nowMs() / 1000;
      if (snaps.length && clockOff != null) {
        var rt = nowS + clockOff - CL_DELAY;
        if (rt > time) time = rt;
      } else time += dt;
      // en yeni snapshot: HUD ve yerel olaylar
      var newest = snaps.length ? snaps[snaps.length - 1] : null;
      if (newest && newest !== lastNewest) {
        lastNewest = newest;
        match.timeLeft = +newest.timeLeft || 0; match.blue = newest.blue | 0; match.red = newest.red | 0;
        match.countdownTeam = newest.countdownTeam === 'blue' || newest.countdownTeam === 'red' ? newest.countdownTeam : null;
        match.countdown = match.countdownTeam ? +newest.countdown || 0 : null;
        if (match.countdownTeam && !match.over) {
          var tickS = Math.ceil(match.countdown);
          if (tickS !== match.tickS && tickS > 0) { match.tickS = tickS; sfx('countdownTick'); }
        } else match.tickS = null;
        var oe = me && newest._u[me.id];
        if (oe) {
          ownHud.hp = +oe.h || 0; ownHud.maxHp = me.maxHp; ownHud.ammo = +oe.am || 0; ownHud.superCharge = +oe.s || 0;
          ownHud.pearls = oe.p | 0; ownHud.dead = oe.d != null; ownHud.respawnT = +oe.d || 0;
          me.hp = ownHud.hp; me.ammo = ownHud.ammo; me.superCharge = ownHud.superCharge; me.pearls = ownHud.pearls;
          me.dead = ownHud.dead; me.respawnT = ownHud.respawnT;
          if (!match.over) {
            if (prevOwnSc != null && prevOwnSc < 1 && ownHud.superCharge >= 1 && !ownHud.dead) { emit('superReady', {}); sfx('superReady', null, null, { isPlayer: true }); }
            if (prevOwnAmmo != null && !ownHud.dead && Math.floor(ownHud.ammo) > Math.floor(prevOwnAmmo) && ownHud.ammo > prevOwnAmmo) sfx('reload', null, null, { isPlayer: true });
          }
          prevOwnSc = ownHud.superCharge; prevOwnAmmo = ownHud.ammo;
        }
      }
      clientInterpolate(time);
      // zamanı gelen efekt/ses olayları
      while (fxQueue.length && (fxQueue[0].t <= time + 0.001 || fxQueue.length > 30)) {
        var batch = fxQueue.shift();
        for (var fi = 0; fi < batch.list.length && fi < 200; fi++) runFx(batch.list[fi]);
      }
      // maç sonu
      if (pendingOver && !match.over && pendingOver.t <= time + 0.001) {
        var ov = pendingOver.over;
        match.over = true;
        match.blue = isFinite(ov.blue) ? ov.blue | 0 : match.blue; match.red = isFinite(ov.red) ? ov.red | 0 : match.red;
        match.winner = ov.winner === 'blue' || ov.winner === 'red' ? ov.winner : null;
        emitHud();
        var result = !match.winner ? 'draw' : match.winner === localTeam ? 'win' : 'lose';
        sfx(result);
        var ms = ov.stats && localPlayerId != null && ov.stats[localPlayerId];
        var so = ms && typeof ms === 'object' ? { kills: num(ms.kills, 0, 1e6) | 0, deaths: num(ms.deaths, 0, 1e6) | 0, pearlsCollected: num(ms.pearlsCollected, 0, 1e6) | 0, damageDealt: Math.round(num(ms.damageDealt, 0, 1e9)) } : statsOut(stats);
        emit('gameOver', { result: result, blueScore: match.blue, redScore: match.red, stats: so });
      }
      // kendi birimi: hafif hareket tahmini
      var mv = readLocalMove();
      if (me && me.seen) {
        var srv = newest && newest._u[me.id];
        if (options.predict !== false && srv && !me.dead && !me.leap && !me.dash && !match.over) {
          var spd = me.k.speed * clientSpd * (time < me.slowUntil ? 0.55 : 1) * (isInflated(me) ? 0.85 : 1), rb = bodyR(me);
          if (!pred) pred = { x: me.x, y: me.y };
          pred.x += mv.x * spd * dt; pred.y += mv.y * spd * dt;
          resolveWalls(pred, rb);
          var lag = clamp(0.08 + (nowS + clockOff - newest.t), 0.05, 0.3);
          var tgt = { x: srv.x + mv.x * spd * lag, y: srv.y + mv.y * spd * lag };
          resolveWalls(tgt, rb);
          var ex = tgt.x - pred.x, ey = tgt.y - pred.y;
          if (ex * ex + ey * ey > 160 * 160) { pred.x = tgt.x; pred.y = tgt.y; }
          else { var kf = 1 - Math.exp(-8 * dt); pred.x += ex * kf; pred.y += ey * kf; }
          me.x = pred.x; me.y = pred.y;
          me.inBush = tileAtWorld(me.x, me.y) === BUSH;
          if (Math.abs(mv.x) + Math.abs(mv.y) > 0.1) { me.moving = true; me.mx = mv.x; me.my = mv.y; }
        } else pred = null;
        if (aimInfo.show && !me.dead) me.angle = aimInfo.ang;
      }
      // süs parçacıkları (hareket kabarcıkları, atlayış/atılma izi, mürekkep bulutu)
      for (var i = 0; i < units.length; i++) {
        var u = units[i];
        if (!u.seen || u.dead) continue;
        u.flash = Math.max(0, u.flash - dt * 6);
        if (u.moving) u.walk += dt;
        if (u.leap) { if (Math.random() < dt * 20) addParticle(u.x + rand(-12, 12), u.y - leapHeight(u) + rand(-8, 8), rand(-20, 20), rand(10, 40), 0.5, rand(3, 6), 'rgba(230,250,255,0.85)', 'bubble'); }
        else if (u.dash) addParticle(u.x + rand(-10, 10), u.y + rand(-10, 10), 0, 0, 0.4, rand(5, 10), 'rgba(220,245,255,0.8)', 'bubble');
        else if (u.moving && Math.random() < dt * 3) {
          var ca = Math.cos(u.angle), sa = Math.sin(u.angle);
          addParticle(u.x - ca * u.r, u.y - sa * u.r, rand(-10, 10), rand(-30, -10), 0.8, rand(2, 4), 'rgba(255,255,255,0.6)', 'bubble');
        }
      }
      for (i = 0; i < zones.length; i++) {
        var z = zones[i];
        if (Math.random() < dt * 12) addParticle(z.x + rand(-z.r, z.r) * 0.7, z.y + rand(-z.r, z.r) * 0.7, rand(-20, 20), rand(-20, 20), 1.0, rand(12, 24), 'rgba(50,20,70,0.5)', 'ink');
      }
      updateFx(dt);
      clientInput(dt, mv);
      updateCamera(dt);
    }

    // ================= çizim =================
    // Tema kancalarına verilen salt-okunur görünüm bilgisi (oyun başına bir nesne; kare başı yeniden doldurulur)
    var themeView = {
      x0: 0, y0: 0, x1: 0, y1: 0, zoom: 1, dpr: 1, cssW: 0, cssH: 0, quality: 2, time: 0, demo: !!options.demo,
      mapW: MAP_W, mapH: MAP_H, tile: TILE, walls: CORALS,
      clam: { x: CLAM.x, y: CLAM.y, lift: 14 },
      spawns: { blue: { x: MAP_W / 2, y: MAP_H - 200 }, red: { x: MAP_W / 2, y: 200 } }
    };
    function drawCorals(x0, y0, x1, y1) {
      var i, cr, c0 = Math.floor(x0 / TILE) - 1, c1 = Math.floor(x1 / TILE) + 1, r0 = Math.floor(y0 / TILE) - 1, r1 = Math.floor(y1 / TILE) + 1;
      var vis = [];
      for (i = 0; i < CORALS.length; i++) {
        cr = CORALS[i];
        if (cr.c >= c0 && cr.c <= c1 && cr.r >= r0 && cr.r <= r1) vis.push(cr);
      }
      if (!vis.length) return;
      function basePath(off, inset) {
        ctx.beginPath();
        for (var j = 0; j < vis.length; j++) {
          var t = vis[j];
          roundRectPath(ctx, t.x + inset, t.y + inset + off, TILE - inset * 2, TILE - inset * 2, 28);
          if (t.right) ctx.rect(t.x + TILE / 2, t.y + inset + off, TILE, TILE - inset * 2);
          if (t.down) ctx.rect(t.x + inset, t.y + TILE / 2 + off, TILE - inset * 2, TILE);
        }
      }
      basePath(14, 4); ctx.fillStyle = 'rgba(0,30,40,0.35)'; ctx.fill();
      basePath(0, 4); ctx.fillStyle = '#7a4a63'; ctx.fill();
      basePath(-6, 10); ctx.fillStyle = '#a15c7c'; ctx.fill();
      for (i = 0; i < vis.length; i++) {
        cr = vis[i];
        ctx.fillStyle = 'rgba(255,220,235,0.35)';
        for (var d = 0; d < cr.dots.length; d++) { ctx.beginPath(); ctx.arc(cr.dots[d][0], cr.dots[d][1] - 6, cr.dots[d][2], 0, PI2); ctx.fill(); }
        for (var j = 0; j < cr.items.length; j++) drawCoralItem(cr.items[j]);
      }
    }
    function drawCoralItem(it) {
      var x = it.x, y = it.y - 8, s = it.s, k;
      ctx.save();
      if (it.kind === 0) { // beyin mercanı
        ctx.fillStyle = it.col; ctx.beginPath(); ctx.arc(x, y, s, 0, PI2); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 2.5;
        for (k = -1; k <= 1; k++) {
          ctx.beginPath(); ctx.moveTo(x - s * 0.7, y + k * s * 0.4);
          ctx.quadraticCurveTo(x, y + k * s * 0.4 + (k === 0 ? 6 : -5), x + s * 0.7, y + k * s * 0.4); ctx.stroke();
        }
        ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.arc(x - s * 0.35, y - s * 0.4, s * 0.25, 0, PI2); ctx.fill();
      } else if (it.kind === 1) { // dallı mercan
        ctx.strokeStyle = it.col; ctx.lineCap = 'round'; ctx.lineWidth = 6;
        for (k = 0; k < 5; k++) {
          var a = it.a + k * 1.25, l = s * 1.2;
          var ex = x + Math.cos(a) * l, ey = y + Math.sin(a) * l;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * l * 0.55, y + Math.sin(a) * l * 0.55);
          ctx.lineTo(ex + Math.cos(a + 0.8) * l * 0.4, ey + Math.sin(a + 0.8) * l * 0.4); ctx.stroke();
          ctx.fillStyle = '#fff3f6'; ctx.beginPath(); ctx.arc(ex, ey, 3.5, 0, PI2); ctx.fill();
        }
      } else if (it.kind === 2) { // tüp süngerler
        for (k = 0; k < 3; k++) {
          var tx = x + Math.cos(it.a + k * 2.1) * s * 0.6, ty = y + Math.sin(it.a + k * 2.1) * s * 0.6;
          ctx.fillStyle = it.col; ctx.beginPath(); ctx.arc(tx, ty, s * 0.45, 0, PI2); ctx.fill();
          ctx.fillStyle = 'rgba(40,10,30,0.5)'; ctx.beginPath(); ctx.arc(tx, ty, s * 0.25, 0, PI2); ctx.fill();
        }
      } else { // deniz şakayığı
        var sway = Math.sin(time * 2 + it.a) * 0.25;
        ctx.strokeStyle = it.col; ctx.lineCap = 'round'; ctx.lineWidth = 4;
        for (k = 0; k < 9; k++) {
          var aa = k / 9 * PI2 + sway;
          ctx.beginPath(); ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + Math.cos(aa + 0.4) * s * 0.7, y + Math.sin(aa + 0.4) * s * 0.7, x + Math.cos(aa) * s, y + Math.sin(aa) * s);
          ctx.stroke();
        }
        ctx.fillStyle = '#fff0a8'; ctx.beginPath(); ctx.arc(x, y, s * 0.28, 0, PI2); ctx.fill();
      }
      ctx.restore();
    }
    function visibleBushes(x0, y0, x1, y1) {
      var out = [];
      for (var i = 0; i < BUSHES.length; i++) {
        var b = BUSHES[i];
        if (b.x + TILE > x0 - 60 && b.x < x1 + 60 && b.y + TILE > y0 - 60 && b.y < y1 + 120) out.push(b);
      }
      return out;
    }
    function drawBushBase(list) {
      ctx.fillStyle = 'rgba(20,90,50,0.45)';
      for (var i = 0; i < list.length; i++) {
        var b = list[i];
        ctx.beginPath(); ctx.ellipse(b.x + TILE / 2, b.y + TILE / 2, TILE * 0.62, TILE * 0.58, 0, 0, PI2); ctx.fill();
      }
    }
    function drawBushFronds(list, playerInside) {
      for (var i = 0; i < list.length; i++) {
        var b = list[i];
        var near = playerInside && Math.abs(b.x + 50 - player.x) < 160 && Math.abs(b.y + 50 - player.y) < 160;
        ctx.globalAlpha = near ? 0.5 : 0.95;
        for (var j = 0; j < b.fronds.length; j++) {
          var f = b.fronds[j];
          var sw = Math.sin(time * 1.6 + f.ph) * 14;
          var tipX = f.x + sw, tipY = f.y - f.h;
          ctx.fillStyle = f.col;
          ctx.beginPath();
          ctx.moveTo(f.x - f.w, f.y);
          ctx.quadraticCurveTo(f.x - f.w * 1.2 + sw * 0.4, f.y - f.h * 0.55, tipX, tipY);
          ctx.quadraticCurveTo(f.x + f.w * 1.2 + sw * 0.4, f.y - f.h * 0.5, f.x + f.w, f.y);
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(200,255,200,0.25)'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.quadraticCurveTo(f.x + sw * 0.4, f.y - f.h * 0.5, tipX, tipY); ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }
    function drawClam() {
      var x = CLAM.x, y = CLAM.y;
      var open = match.clamOpen > 0 ? Math.sin(match.clamOpen / 0.9 * Math.PI) : 0;
      var soon = match.clamT < 1.5 ? (1.5 - match.clamT) / 1.5 : 0;
      ctx.save();
      ctx.fillStyle = 'rgba(0,30,40,0.3)';
      ctx.beginPath(); ctx.ellipse(x, y + 18, 92, 46, 0, 0, PI2); ctx.fill();
      // alt kabuk
      ctx.fillStyle = '#6f5aa8';
      ctx.beginPath(); ctx.ellipse(x, y + 8, 86, 50, 0, 0, PI2); ctx.fill();
      // iç kısım
      ctx.fillStyle = '#ffb3c8';
      ctx.beginPath(); ctx.ellipse(x, y + 6, 70, 34 * (0.4 + open * 0.6 + soon * 0.2), 0, 0, PI2); ctx.fill();
      // inci parıltısı
      if (soon > 0 || open > 0) {
        var gr = ctx.createRadialGradient(x, y + 6, 2, x, y + 6, 40);
        gr.addColorStop(0, 'rgba(255,255,255,' + (0.9 * Math.max(soon, open)) + ')'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y + 6, 40, 0, PI2); ctx.fill();
      }
      // üst kabuk (açılınca yukarı kalkar)
      var lift = 14 + open * 26 + soon * 6;
      themeView.clam.lift = lift;
      ctx.translate(0, -lift);
      var sg = ctx.createLinearGradient(x, y - 50, x, y + 30);
      sg.addColorStop(0, '#b9a6ff'); sg.addColorStop(1, '#7d67c4');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.moveTo(x - 88, y + 6);
      for (var i = 0; i <= 8; i++) {
        var a = Math.PI + i / 8 * Math.PI;
        var rr = 88 + (i % 2 ? 6 : 0);
        ctx.lineTo(x + Math.cos(a) * rr, y + 6 + Math.sin(a) * rr * 0.62);
      }
      ctx.quadraticCurveTo(x, y + 26, x - 88, y + 6);
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,30,120,0.45)'; ctx.lineWidth = 3;
      for (i = 1; i < 8; i++) {
        var a2 = Math.PI + i / 8 * Math.PI;
        ctx.beginPath(); ctx.moveTo(x, y + 16); ctx.lineTo(x + Math.cos(a2) * 82, y + 6 + Math.sin(a2) * 50); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.ellipse(x - 30, y - 28, 22, 8, -0.3, 0, PI2); ctx.fill();
      ctx.restore();
      // sonraki inci zamanlayıcısı
      ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(x, y, 112, 0, PI2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,248,220,0.75)';
      ctx.beginPath(); ctx.arc(x, y, 112, -Math.PI / 2, -Math.PI / 2 + PI2 * (1 - match.clamT / PEARL_INTERVAL)); ctx.stroke();
    }
    function drawPearl(x, y, r, ph) {
      var bob = Math.sin(time * 4 + ph) * 3;
      y += bob;
      var gl = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 2.4);
      gl.addColorStop(0, 'rgba(255,250,230,0.55)'); gl.addColorStop(1, 'rgba(255,250,230,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(x, y, r * 2.4, 0, PI2); ctx.fill();
      var g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#f4ecff'); g.addColorStop(1, '#c9b8e8');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.38, r * 0.22, 0, PI2); ctx.fill();
    }
    function drawZone(z) {
      var life = (z.until - time), a = clamp(life / 0.6, 0, 1) * clamp((time - z.born) / 0.3, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      for (var i = 0; i < 7; i++) {
        var an = i / 7 * PI2 + time * 0.4;
        var rx = z.x + Math.cos(an) * z.r * 0.45, ry = z.y + Math.sin(an) * z.r * 0.45;
        ctx.fillStyle = 'rgba(45,15,65,0.32)';
        ctx.beginPath(); ctx.arc(rx, ry, z.r * (0.5 + Math.sin(time * 2 + i) * 0.05), 0, PI2); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(160,90,200,0.5)'; ctx.lineWidth = 4; ctx.setLineDash([16, 12]);
      ctx.beginPath(); ctx.arc(z.x, z.y, z.r, time, time + PI2); ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
    }
    function drawBullet(b) {
      ctx.save();
      ctx.translate(b.x, b.y); ctx.rotate(b.ang);
      switch (b.style) {
        case 'ink':
          ctx.fillStyle = 'rgba(60,20,80,0.45)';
          ctx.beginPath(); ctx.arc(-14, 0, 8, 0, PI2); ctx.fill();
          ctx.fillStyle = '#4a1d5e';
          ctx.beginPath(); ctx.arc(0, 0, b.r, 0, PI2); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(-3, -4, 4, 0, PI2); ctx.fill();
          break;
        case 'tooth':
          ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#9fb3c4'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-8, -9); ctx.lineTo(-4, 0); ctx.lineTo(-8, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
          break;
        case 'spike':
          ctx.fillStyle = '#8a5a12';
          ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-8, -5); ctx.lineTo(-8, 5); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#f4c542'; ctx.beginPath(); ctx.arc(-8, 0, 4, 0, PI2); ctx.fill();
          break;
        case 'zap':
          var g = ctx.createRadialGradient(0, 0, 2, 0, 0, b.r * 1.8);
          g.addColorStop(0, '#ffffff'); g.addColorStop(0.4, 'rgba(255,140,220,0.9)'); g.addColorStop(1, 'rgba(120,220,255,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, b.r * 1.8, 0, PI2); ctx.fill();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(-20, 0); ctx.lineTo(-12, -6); ctx.lineTo(-6, 4); ctx.lineTo(0, 0); ctx.stroke();
          break;
        case 'sonar':
          ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(10,70,120,0.45)'; ctx.lineWidth = 10;
          ctx.beginPath(); ctx.arc(-b.r * 0.9, 0, b.r * 1.35, -0.85, 0.85); ctx.stroke();
          ctx.fillStyle = 'rgba(160,230,255,0.18)';
          ctx.beginPath(); ctx.arc(-b.r * 0.9, 0, b.r * 1.35, -0.85, 0.85); ctx.lineTo(-b.r * 0.9 - 22, 0); ctx.closePath(); ctx.fill();
          for (var si = 0; si < 3; si++) {
            var sr = b.r * (1 - si * 0.18), sxo = -si * 11;
            ctx.strokeStyle = si === 0 ? 'rgba(235,252,255,0.95)' : 'rgba(150,225,255,' + (0.7 - si * 0.2) + ')';
            ctx.lineWidth = si === 0 ? 5 : 3.5;
            ctx.beginPath(); ctx.arc(sxo - sr * 0.9, 0, sr * 1.35, -0.85, 0.85); ctx.stroke();
          }
          break;
        case 'needle':
          var tg = ctx.createLinearGradient(-60, 0, 18, 0);
          tg.addColorStop(0, 'rgba(160,220,255,0)'); tg.addColorStop(1, 'rgba(220,245,255,0.95)');
          ctx.fillStyle = tg;
          ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(-60, -6); ctx.lineTo(-60, 6); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(22, 0); ctx.lineTo(0, -4); ctx.lineTo(0, 4); ctx.closePath(); ctx.fill();
          break;
      }
      ctx.restore();
    }
    function drawLob(l) {
      if (l.t < 0) return;
      var p = clamp(l.t / l.dur, 0, 1);
      var x = l.sx + (l.tx - l.sx) * p, y = l.sy + (l.ty - l.sy) * p;
      var h = Math.sin(p * Math.PI) * l.h;
      // hedef işareti
      ctx.strokeStyle = l.team === 'blue' ? 'rgba(120,200,255,0.5)' : 'rgba(255,120,120,0.5)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(l.tx, l.ty, l.splash * (0.4 + 0.6 * p), 0, PI2); ctx.stroke();
      ctx.fillStyle = 'rgba(0,30,40,0.3)';
      ctx.beginPath(); ctx.ellipse(x, y, 14 - h * 0.03, 8 - h * 0.015, 0, 0, PI2); ctx.fill();
      var sz = (l.style === 'inkbomb' ? 18 : 15) * (1 + h / 300);
      if (l.style === 'inkbomb') {
        ctx.fillStyle = '#3a1747'; ctx.beginPath(); ctx.arc(x, y - h, sz, 0, PI2); ctx.fill();
        ctx.fillStyle = 'rgba(200,150,255,0.5)'; ctx.beginPath(); ctx.arc(x - sz * 0.3, y - h - sz * 0.3, sz * 0.3, 0, PI2); ctx.fill();
      } else {
        var g = ctx.createRadialGradient(x - sz * 0.3, y - h - sz * 0.3, 1, x, y - h, sz);
        g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.7, 'rgba(150,220,255,0.6)'); g.addColorStop(1, 'rgba(90,170,230,0.9)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y - h, sz, 0, PI2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = '#e8553d'; ctx.beginPath(); ctx.arc(x, y - h, sz * 0.3, 0, PI2); ctx.fill();
      }
    }
    function drawEffect(e) {
      var p = e.t / e.dur;
      if (e.type === 'ring') {
        ctx.strokeStyle = e.color; ctx.globalAlpha = 1 - p; ctx.lineWidth = e.width * (1 - p * 0.5);
        ctx.beginPath(); ctx.arc(e.x, e.y, e.r0 + (e.r1 - e.r0) * Math.sqrt(p), 0, PI2); ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (e.type === 'beam') {
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(80,170,255,0.5)'; ctx.lineWidth = e.width * (1.2 - p * 0.5);
        ctx.beginPath(); ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2); ctx.stroke();
        ctx.strokeStyle = 'rgba(230,250,255,0.95)'; ctx.lineWidth = e.width * 0.35 * (1 - p);
        ctx.beginPath(); ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2); ctx.stroke();
        ctx.restore();
      } else if (e.type === 'zap') {
        ctx.save();
        ctx.globalAlpha = 1 - p;
        var n = 7, dx = e.x2 - e.x1, dy = e.y2 - e.y1, l = Math.sqrt(dx * dx + dy * dy) || 1;
        var nx = -dy / l, ny = dx / l;
        for (var pass = 0; pass < 2; pass++) {
          ctx.strokeStyle = pass ? '#ffffff' : 'rgba(255,120,220,0.8)';
          ctx.lineWidth = pass ? 2 : 7;
          ctx.beginPath(); ctx.moveTo(e.x1, e.y1);
          for (var i = 1; i < n; i++) {
            var off = (Math.sin(i * 12.9 + time * 60) * 16);
            ctx.lineTo(e.x1 + dx * i / n + nx * off, e.y1 + dy * i / n + ny * off);
          }
          ctx.lineTo(e.x2, e.y2); ctx.stroke();
        }
        ctx.restore();
      }
    }
    function drawParticle(p) {
      var a = clamp(p.life / p.max, 0, 1);
      ctx.globalAlpha = a;
      if (p.kind === 'bubble') {
        ctx.strokeStyle = p.color; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.2 - a * 0.4), 0, PI2); ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (p.kind === 'ink' ? (1.5 - a * 0.5) : a), 0, PI2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    function drawAim() {
      var p = player;
      if (!aimInfo.show || p.dead) return;
      var k = p.k, ang = aimInfo.ang, ca = Math.cos(ang), sa = Math.sin(ang);
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2;
      var spread = { ahtapot: 0.16, kopekbaligi: 0.2, balon: 0.55 }[p.charId];
      if (p.charId === 'yunus') {
        var w0 = SONAR.r0, w1 = SONAR.r1, R = k.range;
        ctx.beginPath();
        ctx.moveTo(p.x - sa * w0, p.y + ca * w0);
        ctx.lineTo(p.x + ca * R - sa * w1, p.y + sa * R + ca * w1);
        ctx.lineTo(p.x + ca * R + sa * w1, p.y + sa * R - ca * w1);
        ctx.lineTo(p.x + sa * w0, p.y - ca * w0);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      } else if (p.charId === 'yengec') {
        var t = clampTarget(p, aimInfo.tx, aimInfo.ty, 110, k.range);
        ctx.setLineDash([10, 10]);
        ctx.beginPath(); ctx.moveTo(p.x, p.y);
        var mxp = (p.x + t.x) / 2, myp = (p.y + t.y) / 2 - 80;
        ctx.quadraticCurveTo(mxp, myp, t.x, t.y); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(t.x, t.y, 95, 0, PI2); ctx.fill(); ctx.stroke();
      } else if (spread) {
        ctx.beginPath(); ctx.moveTo(p.x, p.y);
        ctx.arc(p.x, p.y, k.range, ang - spread - 0.04, ang + spread + 0.04); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else {
        var w = p.charId === 'kilic' ? 9 : 14;
        ctx.beginPath();
        ctx.moveTo(p.x - sa * w, p.y + ca * w);
        ctx.lineTo(p.x + ca * k.range - sa * w, p.y + sa * k.range + ca * w);
        ctx.lineTo(p.x + ca * k.range + sa * w, p.y + sa * k.range - ca * w);
        ctx.lineTo(p.x + sa * w, p.y - ca * w);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }
    function drawUnit(u, alpha) {
      var r = u.r * (isInflated(u) ? 1.6 : 1);
      var col = TEAM_COLOR[u.team];
      ctx.save();
      ctx.globalAlpha = alpha;
      // gölge + takım halkası
      ctx.fillStyle = 'rgba(0,30,40,0.3)';
      var shS = u.leap ? 1 - leapHeight(u) / (u.leap.h * 2.2) : 1;
      ctx.beginPath(); ctx.ellipse(u.x, u.y + r * 0.75, r * 0.95 * shS, r * 0.4 * shS, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = u.isPlayer ? 5 : 3.5;
      ctx.globalAlpha = alpha * 0.85;
      ctx.beginPath(); ctx.ellipse(u.x, u.y + r * 0.35, r * 1.15, r * 0.75, 0, 0, PI2); ctx.stroke();
      if (u.isPlayer && u.superCharge >= 1) {
        ctx.strokeStyle = 'rgba(255,215,80,' + (0.5 + 0.4 * Math.sin(time * 8)) + ')'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(u.x, u.y + r * 0.35, r * 1.35, r * 0.9, 0, 0, PI2); ctx.stroke();
      }
      ctx.globalAlpha = alpha;
      var bob = Math.sin(u.walk * 9) * (u.moving ? 2.5 : 1);
      if (u.leap) {
        // havada: yerde gölge + hedef halkası, canlı yukarıda ve biraz büyük
        var lh = leapHeight(u), L = u.leap;
        ctx.strokeStyle = u.team === 'blue' ? 'rgba(120,200,255,0.55)' : 'rgba(255,120,120,0.55)'; ctx.lineWidth = 3;
        ctx.setLineDash([12, 10]);
        ctx.beginPath(); ctx.arc(L.tx, L.ty, LEAP.radius, 0, PI2); ctx.stroke(); ctx.setLineDash([]);
        var pitch = -Math.cos(clamp(L.t / L.dur, 0, 1) * Math.PI) * 0.5 * (Math.cos(u.angle) >= 0 ? 1 : -1);
        SE.drawCreature(ctx, u.charId, u.x, u.y - lh, r * (1 + lh / 500), u.angle + pitch, time + u.id * 1.7, { flash: u.flash });
        ctx.restore();
        return;
      }
      SE.drawCreature(ctx, u.charId, u.x, u.y + bob, r, u.angle, time + u.id * 1.7, { flash: u.flash });
      if (time < u.shieldUntil) {
        ctx.strokeStyle = 'rgba(180,240,255,0.8)'; ctx.lineWidth = 3;
        ctx.fillStyle = 'rgba(180,240,255,0.12)';
        ctx.beginPath(); ctx.arc(u.x, u.y, r * 1.5, 0, PI2); ctx.fill(); ctx.stroke();
      }
      if (time < u.slowUntil) {
        ctx.fillStyle = 'rgba(80,30,100,0.5)';
        for (var i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(u.x + Math.cos(time * 3 + i * 2) * r, u.y - r * 0.2 + Math.sin(time * 3 + i * 2) * r * 0.4, 5, 0, PI2); ctx.fill(); }
      }
      ctx.restore();
    }
    function drawLabels(list) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (var i = 0; i < list.length; i++) {
        var u = list[i];
        var r = u.r * (isInflated(u) ? 1.6 : 1);
        var sx = (u.x - cam.x) * zoom + cssW / 2, sy = (u.y - leapHeight(u) - cam.y) * zoom + cssH / 2;
        var top = sy - r * zoom - 16;
        var bw = 58, bh = 8;
        var col = u.isPlayer ? '#4dff9a' : TEAM_COLOR[u.team];
        // can barı
        ctx.fillStyle = 'rgba(0,15,30,0.75)';
        ctx.fillRect(sx - bw / 2 - 2, top - bh / 2 - 2, bw + 4, bh + 4);
        ctx.fillStyle = TEAM_DARK[u.team];
        ctx.fillRect(sx - bw / 2, top - bh / 2, bw, bh);
        ctx.fillStyle = col;
        ctx.fillRect(sx - bw / 2, top - bh / 2, bw * clamp(u.hp / u.maxHp, 0, 1), bh);
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.fillRect(sx - bw / 2, top - bh / 2, bw * clamp(u.hp / u.maxHp, 0, 1), bh / 3);
        // isim
        ctx.font = 'bold 12px "Trebuchet MS", Arial, sans-serif';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,15,30,0.85)';
        ctx.strokeText(labelName(u), sx, top - 13);
        ctx.fillStyle = u.isPlayer ? '#ffffff' : TEAM_COLOR[u.team];
        ctx.fillText(labelName(u), sx, top - 13);
        // inci sayısı
        if (u.pearls > 0) {
          var py = top - 32;
          ctx.fillStyle = 'rgba(0,15,30,0.7)';
          ctx.beginPath(); ctx.ellipse(sx, py, 22, 11, 0, 0, PI2); ctx.fill();
          ctx.fillStyle = '#fff8ec'; ctx.beginPath(); ctx.arc(sx - 9, py, 6, 0, PI2); ctx.fill();
          ctx.fillStyle = 'rgba(200,180,240,0.9)'; ctx.beginPath(); ctx.arc(sx - 8, py + 1.5, 3, 0, PI2); ctx.fill();
          ctx.font = 'bold 13px "Trebuchet MS", Arial, sans-serif';
          ctx.fillStyle = '#fff3c4'; ctx.fillText(String(u.pearls), sx + 7, py + 1);
        }
        // cephane (yalnızca oyuncu)
        if (u.isPlayer) {
          var ay = sy + r * zoom + 14, sw = 18, gap = 3, tw = sw * MAX_AMMO + gap * (MAX_AMMO - 1);
          for (var a = 0; a < MAX_AMMO; a++) {
            var ax = sx - tw / 2 + a * (sw + gap);
            ctx.fillStyle = 'rgba(0,15,30,0.75)'; ctx.fillRect(ax - 1, ay - 1, sw + 2, 7);
            var fill = clamp(u.ammo - a, 0, 1);
            ctx.fillStyle = fill >= 1 ? '#ffb02e' : 'rgba(255,176,46,0.45)';
            ctx.fillRect(ax, ay, sw * fill, 5);
          }
        }
      }
    }

    function render() {
      var W = canvas.width, H = canvas.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#0a2a3d'; ctx.fillRect(0, 0, W, H);
      var s = dpr * zoom;
      ctx.setTransform(s, 0, 0, s, W / 2 - cam.x * s, H / 2 - cam.y * s);
      var vw = cssW / zoom, vh = cssH / zoom;
      var x0 = cam.x - vw / 2, y0 = cam.y - vh / 2, x1 = x0 + vw, y1 = y0 + vh;

      // dış kayalık sınır
      ctx.fillStyle = '#0d3446';
      ctx.fillRect(-400, -400, MAP_W + 800, MAP_H + 800);
      ctx.drawImage(floorCanvas, 0, 0, MAP_W, MAP_H);
      ctx.strokeStyle = '#3d6b7a'; ctx.lineWidth = 24;
      ctx.strokeRect(-12, -12, MAP_W + 24, MAP_H + 24);
      ctx.strokeStyle = '#21495a'; ctx.lineWidth = 10;
      ctx.strokeRect(-26, -26, MAP_W + 52, MAP_H + 52);

      // ışık desenleri (caustics)
      if (!causticPattern) { try { causticPattern = ctx.createPattern(causticCanvas, 'repeat'); } catch (e) { causticPattern = null; } }
      if (causticPattern && Q.caustics > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        var cx0 = Math.max(0, x0), cy0 = Math.max(0, y0), cx1 = Math.min(MAP_W, x1), cy1 = Math.min(MAP_H, y1);
        for (var L = 0; L < Q.caustics; L++) {
          var sc = L ? 4.2 : 3, ox = L ? -time * 14 : time * 18, oy = L ? time * 9 : time * 11;
          ctx.save();
          ctx.globalAlpha = L ? 0.09 : 0.12;
          ctx.translate(ox, oy); ctx.scale(sc, sc);
          ctx.fillStyle = causticPattern;
          ctx.fillRect((cx0 - ox) / sc, (cy0 - oy) / sc, (cx1 - cx0) / sc, (cy1 - cy0) / sc);
          ctx.restore();
        }
        ctx.restore();
      }

      var themed = SE.hasThemes && SE.hasThemes();
      if (themed) {
        var tv = themeView;
        tv.x0 = x0; tv.y0 = y0; tv.x1 = x1; tv.y1 = y1; tv.zoom = zoom; tv.dpr = dpr;
        tv.cssW = cssW; tv.cssH = cssH; tv.quality = qLevel; tv.time = time;
      }
      var bushes = visibleBushes(x0, y0, x1, y1);
      drawBushBase(bushes);
      drawClam();
      for (var i = 0; i < zones.length; i++) drawZone(zones[i]);
      if (themed) SE.callThemeHook('drawWorldGround', ctx, themeView, time);
      for (i = 0; i < pearls.length; i++) {
        var pr = pearls[i];
        if (pr.x > x0 - 40 && pr.x < x1 + 40 && pr.y > y0 - 40 && pr.y < y1 + 40) drawPearl(pr.x, pr.y, 11, pr.ph);
      }
      drawAim();

      // birimler (y'ye göre sırala)
      var vis = [];
      for (i = 0; i < units.length; i++) {
        var u = units[i];
        if (u.dead || u.seen === false || (isHidden(u, player.team) && !u.leap)) continue;
        if (u.x < x0 - 120 || u.x > x1 + 120 || u.y < y0 - 120 || u.y > y1 + 120) continue;
        vis.push(u);
      }
      vis.sort(function (a, b) { return a.y - b.y; });
      for (i = 0; i < vis.length; i++) if (!vis[i].leap) drawUnit(vis[i], vis[i].inBush ? 0.6 : 1);
      for (i = 0; i < bullets.length; i++) {
        var b = bullets[i];
        if (b.x > x0 - 60 && b.x < x1 + 60 && b.y > y0 - 60 && b.y < y1 + 60) drawBullet(b);
      }
      drawCorals(x0, y0, x1, y1);
      if (themed) SE.callThemeHook('drawWorldTop', ctx, themeView, time);
      drawBushFronds(bushes, player.inBush && !player.dead);
      for (i = 0; i < vis.length; i++) if (vis[i].leap) drawUnit(vis[i], 1);
      for (i = 0; i < lobs.length; i++) drawLob(lobs[i]);
      for (i = 0; i < particles.length; i++) drawParticle(particles[i]);
      for (i = 0; i < effects.length; i++) drawEffect(effects[i]);
      ctx.strokeStyle = 'rgba(220,245,255,0.45)'; ctx.lineWidth = 1.5;
      for (i = 0; i < bubbles.length; i++) {
        var bb = bubbles[i];
        ctx.globalAlpha = clamp(bb.life, 0, 1);
        ctx.beginPath(); ctx.arc(bb.x, bb.y, bb.r, 0, PI2); ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // ekran uzayı
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // ışık huzmeleri
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (i = 0; i < Q.beams; i++) {
        var bx = ((i * 0.31 + Math.sin(time * 0.1 + i) * 0.08) % 1) * cssW * 1.4 - cssW * 0.2;
        var grd = ctx.createLinearGradient(bx, 0, bx + 200, cssH);
        grd.addColorStop(0, 'rgba(180,240,255,0.06)'); grd.addColorStop(1, 'rgba(180,240,255,0)');
        ctx.fillStyle = grd;
        ctx.beginPath(); ctx.moveTo(bx, 0); ctx.lineTo(bx + 90, 0); ctx.lineTo(bx + 340, cssH); ctx.lineTo(bx + 160, cssH); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      if (themed) SE.callThemeHook('drawScreen', ctx, cssW, cssH, time, themeView);
      drawLabels(vis);
      drawChatBubbles(vis);
      // hasar yazıları
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = 'bold 16px "Trebuchet MS", Arial, sans-serif';
      for (i = 0; i < texts.length; i++) {
        var t = texts[i];
        var tsx = (t.x - cam.x) * zoom + cssW / 2, tsy = (t.y - cam.y) * zoom + cssH / 2;
        ctx.globalAlpha = clamp(t.life / 0.5, 0, 1);
        ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(0,15,30,0.9)'; ctx.strokeText(t.txt, tsx, tsy);
        ctx.fillStyle = t.color; ctx.fillText(t.txt, tsx, tsy);
      }
      ctx.globalAlpha = 1;
      if (vignette) { ctx.fillStyle = vignette; ctx.fillRect(0, 0, cssW, cssH); }
      if (player.dead) { ctx.fillStyle = 'rgba(0,10,30,0.35)'; ctx.fillRect(0, 0, cssW, cssH); }
    }

    // ================= döngü =================
    function frame(now) {
      if (!running || paused || destroyed) return;
      raf = requestAnimationFrame(frame);
      var dt = (now - last) / 1000; last = now;
      trackPerf(dt);
      sfxCount = {};
      if (!(dt > 0)) dt = 0;
      if (dt > 0.25) dt = 0.25;
      chatClock += dt * 1000;
      if (IS_CLIENT) {
        try { clientUpdate(dt); } catch (err) { if (window.console) console.error(err); }
      } else stepSim(dt, 8);
      try { render(); } catch (err) { if (window.console) console.error(err); }
      hudT -= dt;
      if (hudT <= 0 && !match.over) { hudT = 0.1; emitHud(); }
    }
    function stepSim(dt, maxSteps) {
      acc += dt;
      var n = 0;
      while (acc >= STEP && n < maxSteps) { update(STEP); acc -= STEP; n++; }
      if (n >= maxSteps) acc = 0;
    }
    // host: sekme arka plandayken requestAnimationFrame durur; simülasyon zamanlayıcıyla sürer
    var bgTimer = 0;
    function hostBgTick() {
      if (!running || destroyed || paused) return;
      var now = nowMs();
      if (now - last < 300) return;
      var dt = Math.min(1, (now - last) / 1000); last = now;
      sfxCount = {};
      stepSim(dt, 60);
    }
    function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

    function resize() {
      // dpr sınırı: telefonlarda 3x çözünürlük gereksiz pahalı; kalite seviyesine göre 2 / 1.5 / 1
      dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, Q.dpr));
      cssW = Math.max(1, Math.round(window.innerWidth || canvas.clientWidth || 800));
      cssH = Math.max(1, Math.round(window.innerHeight || canvas.clientHeight || 600));
      var bw = Math.round(cssW * dpr), bh = Math.round(cssH * dpr);
      if (canvas.width !== bw) canvas.width = bw;
      if (canvas.height !== bh) canvas.height = bh;
      canvas.style.width = cssW + 'px'; canvas.style.height = cssH + 'px';
      // Yakınlaştırma: kısa kenara göre (yatay telefonda ~760, dikeyde ~900 dünya birimi görünür);
      // uzun kenar da aşırı alan göstermesin diye sınırlanır. Masaüstünde en fazla 1.2.
      var shortSide = Math.min(cssW, cssH), longSide = Math.max(cssW, cssH), portrait = cssH > cssW;
      zoom = clamp(Math.min(shortSide / (portrait ? 900 : 760), longSide / (portrait ? 1700 : 1500)), 0.38, 1.2);
      vignette = ctx.createRadialGradient(cssW / 2, cssH / 2, Math.min(cssW, cssH) * 0.35, cssW / 2, cssH / 2, Math.max(cssW, cssH) * 0.75);
      vignette.addColorStop(0, 'rgba(0,20,40,0)'); vignette.addColorStop(1, 'rgba(0,20,45,0.55)');
      if (running && !destroyed) { try { render(); } catch (e) { /* yoksay */ } }
    }

    // ================= girdi =================
    var GAME_KEYS = { KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Space: 1, KeyE: 1 };
    function keyCode(e) {
      if (e.code) return e.code;
      var map = { w: 'KeyW', a: 'KeyA', s: 'KeyS', d: 'KeyD', e: 'KeyE', ' ': 'Space', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight' };
      return map[(e.key || '').length === 1 ? e.key.toLowerCase() : e.key] || e.key;
    }
    function onKeyDown(e) {
      var c = keyCode(e);
      if (!GAME_KEYS[c] || paused || !running || options.demo || inputBlocked) return;
      keys[c] = true;
      if ((c === 'Space' || c === 'KeyE') && !e.repeat) superQueued = true;
      if (c === 'Space' || c.indexOf('Arrow') === 0) e.preventDefault();
    }
    function onKeyUp(e) { keys[keyCode(e)] = false; }
    function onBlur() { keys = {}; mouse.down = false; }
    // Dokunmatik ekranda tarayıcının dokunuştan sonra ürettiği sahte fare olaylarını yoksay
    // (yoksa sanal joystick girdisi devre dışı kalır). Dinleyici pasif: preventDefault YOK.
    function onTouchAny() { lastTouchMs = nowMs(); }
    function fakeMouse(e) {
      return !!(e && e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) || nowMs() - lastTouchMs < 900;
    }
    function setMouse(e) {
      var rect = canvas.getBoundingClientRect();
      mouse.x = e.clientX - rect.left; mouse.y = e.clientY - rect.top; mouse.active = true;
      vin.active = false; // fare kullanılıyor: sanal girdiyi bırak
    }
    function onMouseMove(e) { if (!fakeMouse(e)) setMouse(e); }
    function onMouseDown(e) {
      if (fakeMouse(e)) return;
      setMouse(e);
      if (inputBlocked) return;
      if (e.button === 0) { mouse.down = true; if (IS_CLIENT) attackQueued = true; }
      else if (e.button === 2) superQueued = true;
    }
    function onMouseUp(e) { if (e.button === 0) mouse.down = false; }
    function onContext(e) { e.preventDefault(); }
    var resizeTimers = [];
    function clearResizeTimers() {
      if (window.clearTimeout) for (var i = 0; i < resizeTimers.length; i++) window.clearTimeout(resizeTimers[i]);
      resizeTimers = [];
    }
    function onResize() {
      if (destroyed) return;
      resize();
      // yön değişiminde bazı tarayıcılar boyutu gecikmeli günceller: kısa süre sonra tekrar ölç
      if (window.setTimeout) {
        clearResizeTimers();
        resizeTimers = [window.setTimeout(onLateResize, 150), window.setTimeout(onLateResize, 450)];
      }
    }
    function onLateResize() { if (!destroyed) resize(); }
    var vv = window.visualViewport || null;
    var passiveOpt = { passive: true };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    if (vv && vv.addEventListener) vv.addEventListener('resize', onResize);
    window.addEventListener('touchstart', onTouchAny, passiveOpt);
    window.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('mousedown', onMouseDown);
    canvas.addEventListener('contextmenu', onContext);

    resize();

    return {
      start: function () {
        if (running || destroyed) return;
        running = true; paused = false;
        resize();
        last = nowMs(); acc = 0;
        emitHud();
        sfx('matchStart');
        raf = requestAnimationFrame(frame);
        if (IS_HOST && window.setInterval && !bgTimer) bgTimer = window.setInterval(hostBgTick, 100);
      },
      pause: function () {
        if (IS_MP) {
          // çok oyunculu: oyun durmaz, yalnızca yerel girdi kapanır
          inputBlocked = true; keys = {}; mouse.down = false; superQueued = false; attackQueued = false;
          vin.attack = false; vin.super = false; vin.moveX = vin.moveY = vin.aimX = vin.aimY = 0;
          return;
        }
        if (!running || paused) return;
        paused = true; cancelAnimationFrame(raf);
        keys = {}; mouse.down = false; superQueued = false; attackQueued = false;
      },
      resume: function () {
        if (IS_MP) { inputBlocked = false; return; }
        if (!running || !paused || destroyed) return;
        paused = false; last = nowMs(); acc = 0;
        raf = requestAnimationFrame(frame);
      },
      destroy: function () {
        destroyed = true; running = false;
        if (bgTimer && window.clearInterval) window.clearInterval(bgTimer);
        bgTimer = 0;
        cancelAnimationFrame(raf);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
        window.removeEventListener('resize', onResize);
        window.removeEventListener('orientationchange', onResize);
        if (vv && vv.removeEventListener) vv.removeEventListener('resize', onResize);
        window.removeEventListener('touchstart', onTouchAny, passiveOpt);
        clearResizeTimers();
        window.removeEventListener('mouseup', onMouseUp);
        canvas.removeEventListener('mousemove', onMouseMove);
        canvas.removeEventListener('mousedown', onMouseDown);
        canvas.removeEventListener('contextmenu', onContext);
        units.length = bullets.length = lobs.length = zones.length = pearls.length = particles.length = 0;
      },
      setVirtualInput: function (inp) {
        if (!inp) return;
        vin.moveX = clamp(+inp.moveX || 0, -1, 1); vin.moveY = clamp(+inp.moveY || 0, -1, 1);
        vin.aimX = clamp(+inp.aimX || 0, -1, 1); vin.aimY = clamp(+inp.aimY || 0, -1, 1);
        // çok kısa bir saldırı darbesi iki kare arasında kaybolmasın: yükselen kenarı sakla
        if (inp.attack && !vin.attack) attackQueued = true;
        vin.attack = !!inp.attack; vin.super = !!inp.super;
        vin.active = true;
        mouse.active = false;
      },
      resize: resize,
      // hızlı mesaj balonu (tüm modlar): who = playerId | birim id | 'local'
      showChat: showChat,
      // hata ayıklama / test için (sözleşme dışı, isteğe bağlı)
      // çok oyunculu (host)
      setRemoteInput: setRemoteInput,
      getSnapshot: getSnapshot,
      removePlayer: removePlayer,
      // çok oyunculu (istemci)
      applySnapshot: applySnapshot,
      mode: MODE,
      _debug: function () { return { time: time, units: units, pearls: pearls, match: match, stats: stats, mode: MODE, player: player, bullets: bullets, snaps: snaps.length, clockOff: clockOff, recv: pRecv, applied: pApplied, ownHud: ownHud, chat: chatBubbles.map(function (b) { return { id: b.u.id, pid: b.u.pid || null, text: b.text }; }) }; }
    };
  };
})();
