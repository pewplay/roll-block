// ================================================================
//  ROLL THE BLOCK — PewPlay
//  @bg #8fc3e8
//  @accent #e0743a
//  @files art.js levels.js
//  Un parallelepipedo 1×1×2 rotola su piastrelle di pietra sospese
//  nel cielo: va portato in piedi sulla buca d'arrivo. Le piastrelle
//  arancioni sono fragili e cedono sotto il blocco in piedi.
//  40 livelli generati e risolti al computer, con il numero minimo
//  di mosse come obiettivo. Rendering isometrico con vera rotazione 3D.
// ================================================================
(function () {
  'use strict';
  const { clamp, sfx, store, lerp } = PP;
  const A = PP.art;
  const GAME_ID = 'roll-block';
  const LEVELS = window.ROLL_LEVELS;

  let frozen = false;
  let G = null, geo = {};

  function load(i) {
    const L = LEVELS[i], tiles = new Map(); let start = null, goal = null;
    L.map.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '.') return; tiles.set(`${x},${y}`, ch === 'o' ? 'o' : ch === 'G' ? 'G' : '#'); if (ch === 'S') start = [x, y]; if (ch === 'G') goal = [x, y]; }));
    G = { idx: i, tiles, w: L.map[0].length, h: L.map.length, s: [start[0], start[1], 0], goal, moves: 0, anim: null, fall: null, won: false, hist: [], intro: 1, broke: null };
  }
  function prep() { load(store.get('cur', 0)); }
  function start() { prep(); store.set('played', store.get('played', 0) + 1); }

  const cells = ([x, y, o]) => (o === 0 ? [[x, y]] : o === 1 ? [[x, y], [x + 1, y]] : [[x, y], [x, y + 1]]);
  function next([x, y, o], d) {
    if (o === 0) return { L: [x - 2, y, 1], R: [x + 1, y, 1], U: [x, y - 2, 2], D: [x, y + 1, 2] }[d];
    if (o === 1) return { L: [x - 1, y, 0], R: [x + 2, y, 0], U: [x, y - 1, 1], D: [x, y + 1, 1] }[d];
    return { L: [x - 1, y, 2], R: [x + 1, y, 2], U: [x, y - 1, 0], D: [x, y + 2, 0] }[d];
  }
  function tryMove(d) {
    if (!G || G.anim || G.fall || G.won || frozen) return;
    const to = next(G.s, d);
    G.hist.push(G.s.slice()); G.anim = { from: G.s, to, d, t: 0 }; G.moves++;
    sfx.noise(0.08, 0.06, 500);
  }
  function settle() {
    const s = G.s, cs = cells(s);
    const missing = cs.filter(([x, y]) => !G.tiles.has(`${x},${y}`));
    if (missing.length) { G.fall = { t: 0, tilt: missing.length === 1 && cs.length === 2 ? (missing[0] === cs[0] ? -1 : 1) : 0 }; sfx.tone(300, 0.6, 'sine', 0.08, 80); return; }
    sfx.noise(0.05, 0.12, 300); sfx.tone(110, 0.08, 'sine', 0.12);
    if (s[2] === 0 && G.tiles.get(`${s[0]},${s[1]}`) === 'o') { G.broke = `${s[0]},${s[1]}`; G.tiles.delete(G.broke); G.fall = { t: 0, tilt: 0, crack: true }; sfx.noise(0.4, 0.15, 900); return; }
    if (s[2] === 0 && s[0] === G.goal[0] && s[1] === G.goal[1]) { G.won = true; G.winT = 0; sfx.tone(520, 0.1, 'triangle', 0.1); sfx.tone(780, 0.2, 'triangle', 0.1); }
  }
  function win() {
    const L = LEVELS[G.idx], best = store.get('best', {}), prev = best[G.idx], rec = prev === undefined || G.moves < prev;
    if (rec) best[G.idx] = G.moves; store.set('best', best);
    store.set('max', Math.max(store.get('max', 0), G.idx + 1));
    const nxt = Math.min(LEVELS.length - 1, G.idx + 1); store.set('cur', nxt);
    sfx.win();
    PP.result({ title: G.moves <= L.par ? 'Perfect roll!' : `Level ${G.idx + 1} complete`, score: G.moves, label: 'moves', record: false,
      stats: [{ label: 'Best possible', value: L.par }, { label: 'Your best', value: Math.min(prev ?? G.moves, G.moves) }, { label: 'Stars', value: '★'.repeat(stars(G.moves, L.par)) + '☆'.repeat(3 - stars(G.moves, L.par)) }],
      buttons: G.idx < LEVELS.length - 1 ? [{ label: 'Next level', onClick: () => { PP.hideMenu(); PP.state = 'playing'; load(G.idx + 1); } }] : [] });
  }
  const stars = (m, par) => (m <= par ? 3 : m <= par * 1.5 ? 2 : 1);
  function undo() { if (!G.hist.length || G.anim || G.won) return; G.s = G.hist.pop(); G.fall = null; G.moves++; if (G.broke) { G.tiles.set(G.broke, 'o'); G.broke = null; } }
  function restart() { load(G.idx); }

  function update(dt) {
    if (!G) return;
    G.intro = Math.max(0, G.intro - dt * 1.5);
    if (frozen) return;
    if (G.anim) { G.anim.t += dt / 0.18; if (G.anim.t >= 1) { G.s = G.anim.to; G.anim = null; settle(); } }
    if (G.fall) { G.fall.t += dt; if (G.fall.t > 1.1) { G.fall = null; if (G.broke) { G.tiles.set(G.broke, 'o'); G.broke = null; } G.s = G.hist.length ? G.hist[G.hist.length - 1] : G.s; G.hist.pop(); sfx.tone(200, 0.1, 'square', 0.04); } }
    if (G.won) { G.winT += dt; if (G.winT > 0.9 && !G.reported) { G.reported = true; win(); } }
  }

  // ── PROIEZIONE ISOMETRICA ───────────────────────
  function layout() {
    const W = PP.W, H = PP.H, n = G.w + G.h;
    const s = Math.min((W - 30) / n, (H - 150) / (n * 0.5 + 2.4)) * 1.0;
    const cx = W / 2 - (G.w - G.h) * s / 2, cy = (H - (n * 0.5) * s) / 2 + s * 1.4 + 20;
    geo = { W, H, s: Math.min(s, 70), cx, cy };
  }
  const P = (x, y, z) => ({ x: geo.cx + (x - y) * geo.s, y: geo.cy + (x + y) * geo.s * 0.5 - z * geo.s * 0.95 });
  function poly(ctx, pts, fill) { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); }
  function tile(ctx, x, y, kind, drop) {
    const z = -drop, t = 0.28;
    const a = P(x, y, z), b = P(x + 1, y, z), c = P(x + 1, y + 1, z), d = P(x, y + 1, z);
    const a2 = P(x + 1, y, z - t), b2 = P(x + 1, y + 1, z - t), c2 = P(x, y + 1, z - t);
    const base = kind === 'o' ? '#e0843a' : '#a8a49a';
    poly(ctx, [b, c, b2, a2], A.shade(base, -0.28));
    poly(ctx, [c, d, c2, b2], A.shade(base, -0.42));
    poly(ctx, [a, b, c, d], base);
    ctx.save(); ctx.beginPath(); [a, b, c, d].forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.clip();
    ctx.fillStyle = A.pat(ctx, kind === 'o' ? 'sand' : 'stone', { color: base, scale: 0.4 }); ctx.globalAlpha = 0.7; ctx.fill(); ctx.globalAlpha = 1;
    const g = ctx.createLinearGradient(a.x, a.y, c.x, c.y); g.addColorStop(0, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(0,0,0,.12)'); ctx.fillStyle = g; ctx.fill();
    if (kind === 'o') { ctx.strokeStyle = 'rgba(90,30,0,.55)'; ctx.lineWidth = 1.2; const m = P(x + 0.5, y + 0.5, z); ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(m.x - geo.s * 0.3, m.y - geo.s * 0.06); ctx.moveTo(m.x, m.y); ctx.lineTo(m.x + geo.s * 0.2, m.y + geo.s * 0.15); ctx.lineTo(m.x + geo.s * 0.35, m.y + geo.s * 0.1); ctx.stroke(); }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.lineTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    if (kind === 'G') {
      const m = 0.18, h1 = P(x + m, y + m, z), h2 = P(x + 1 - m, y + m, z), h3 = P(x + 1 - m, y + 1 - m, z), h4 = P(x + m, y + 1 - m, z);
      poly(ctx, [h1, h2, h3, h4], '#1a1410');
      poly(ctx, [h1, h2, P(x + 1 - m, y + m + 0.25, z), P(x + m, y + m + 0.25, z)], '#3a2e24');
      const cc = P(x + 0.5, y + 0.5, z); A.glow(ctx, cc.x, cc.y, geo.s * 0.9, '#ffd060', 0.18 + Math.sin(PP.time * 3) * 0.08);
    }
  }
  // blocco: 8 vertici ruotati attorno allo spigolo di rotolamento, facce con back-face culling
  function blockVerts(s, rot) {
    const cs = cells(s), x0 = Math.min(...cs.map(c => c[0])), y0 = Math.min(...cs.map(c => c[1])), x1 = Math.max(...cs.map(c => c[0])) + 1, y1 = Math.max(...cs.map(c => c[1])) + 1, z1 = s[2] === 0 ? 2 : 1;
    let V = [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    if (rot) {
      const { d, t } = rot, th = t * Math.PI / 2, c = Math.cos(th), sn = Math.sin(th);
      V = V.map(([x, y, z]) => {
        if (d === 'R') { const rx = x - x1; return [x1 + rx * c + z * sn, y, -rx * sn + z * c]; }
        if (d === 'L') { const rx = x - x0; return [x0 + rx * c - z * sn, y, rx * sn + z * c]; }
        if (d === 'D') { const ry = y - y1; return [x, y1 + ry * c + z * sn, -ry * sn + z * c]; }
        const ry = y - y0; return [x, y0 + ry * c - z * sn, ry * sn + z * c];
      });
    }
    return V;
  }
  const FACES = [[4, 5, 6, 7], [0, 3, 2, 1], [1, 2, 6, 5], [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4]];
  function drawBlock(ctx, V, dz = 0, alpha = 1) {
    V = V.map(([x, y, z]) => [x, y, z + dz]);
    const fs = FACES.map(f => {
      const [a, b, c] = f.map(i => V[i]), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], L = Math.hypot(...n);
      return { f, n: n.map(k => k / L) };
    }).filter(F => F.n[0] + F.n[1] + F.n[2] * 1.6 > 0.01);
    ctx.globalAlpha = alpha;
    for (const F of fs) {
      const light = clamp(0.62 + F.n[2] * 0.38 - F.n[1] * 0.12 + F.n[0] * 0.02, 0.45, 1);
      const pts = F.f.map(i => P(...V[i]));
      const col = `rgb(${Math.round(225 * light + 20)},${Math.round(140 * light + 15)},${Math.round(80 * light + 10)})`;
      poly(ctx, pts, col);
      ctx.save(); ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.clip();
      ctx.fillStyle = A.pat(ctx, 'wood', { color: '#d89a5a', scale: 0.35, rings: 0.1, warp: 0.3 }); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = alpha * 0.35; ctx.fill(); ctx.globalAlpha = alpha;
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,220,180,.35)'; ctx.lineWidth = 1.2; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  function sky(ctx) {
    const { W, H } = geo;
    A.drawSprite(ctx, 'rollsky', 0, 0, W, H, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#5a9ad8'); g.addColorStop(0.7, '#a8d4f0'); g.addColorStop(1, '#e8f4fa'); c.fillStyle = g; c.fillRect(0, 0, w, h);
      const r = A.rng(5);
      for (let i = 0; i < 9; i++) { const x = r() * w, y = h * (0.15 + r() * 0.8), s = 30 + r() * 60; c.fillStyle = 'rgba(255,255,255,.55)'; for (let k = 0; k < 7; k++) { c.beginPath(); c.ellipse(x + (k - 3) * s * 0.45, y + Math.sin(k * 1.7) * s * 0.15, s * 0.5, s * 0.28, 0, 0, 7); c.fill(); } }
    });
  }
  function draw(ctx, W, H) {
    if (!G) prep();
    layout(); sky(ctx);
    const keys = [...G.tiles.keys()].map(k => k.split(',').map(Number)).sort((a, b) => a[0] + a[1] - b[0] - b[1]);
    const intro = PP.easeOut(1 - G.intro);
    // ombra del blocco
    for (const [x, y] of keys) tile(ctx, x, y, G.tiles.get(`${x},${y}`), (1 - intro) * (6 + ((x * 7 + y * 3) % 5)));
    if (G.broke && G.fall) { const [x, y] = G.broke.split(',').map(Number); tile(ctx, x, y, 'o', G.fall.t * G.fall.t * 12); }
    let V = blockVerts(G.anim ? G.anim.from : G.s, G.anim ? { d: G.anim.d, t: PP.easeInOut(G.anim.t) } : null), dz = (1 - intro) * 8;
    if (G.fall) dz -= G.fall.t * G.fall.t * 14;
    if (G.won) dz -= Math.min(2.2, G.winT * G.winT * 5);
    if (!G.fall && !G.won) { const cs = cells(G.anim ? G.anim.to : G.s); for (const [x, y] of cs) { const c = P(x + 0.5, y + 0.5, 0); A.shadow(ctx, c.x, c.y, geo.s * 0.7, geo.s * 0.32, 0.18); } }
    ctx.save();
    if (G.won) { const gx = G.goal[0], gy = G.goal[1], a = P(gx, gy, 0), b = P(gx + 1, gy, 0), c = P(gx + 1, gy + 1, 0), d = P(gx, gy + 1, 0); ctx.beginPath(); ctx.rect(0, 0, W, Math.max(a.y, b.y, c.y, d.y) - geo.s * 0.05); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.closePath(); ctx.clip('evenodd'); }
    drawBlock(ctx, V, dz, G.fall ? clamp(1.4 - G.fall.t, 0, 1) : 1);
    ctx.restore();
    // HUD
    const L = LEVELS[G.idx];
    A.panel(ctx, 12, 10, 170, 50, 12, '#24384e', { depth: 3 });
    PP.text(`Level ${G.idx + 1}`, 26, 28, 15, '#fff', 'left', 900); PP.text(`Moves ${G.moves} · best ${L.par}`, 26, 46, 11, 'rgba(255,255,255,.7)', 'left', 750);
    const bx = W < 520 ? 12 : W - 230, by0 = W < 520 ? 68 : 14, by1 = W < 520 ? 68 : 60, bx1 = W < 520 ? 120 : W - 230;
    G.btns = [{ ...A.button(ctx, bx, by0, 100, 38, '↶ Undo', { size: 13, disabled: !G.hist.length }), a: 'undo' }, { ...A.button(ctx, bx1, by1, 100, 38, '⟲ Restart', { size: 13 }), a: 'restart' }];
    if (G.idx === 0 && G.moves === 0 && !frozen) PP.text('Swipe or use the arrow keys to roll · stand the block upright in the hole', W / 2, H - 18, 13, '#1a3550', 'center', 850);
  }

  // ── INPUT ───────────────────────────────────────
  let sw = null;
  function dirFrom(dx, dy) { const gx = (dx / geo.s + 2 * dy / geo.s) / 2, gy = (2 * dy / geo.s - dx / geo.s) / 2; return Math.abs(gx) > Math.abs(gy) ? (gx > 0 ? 'R' : 'L') : (gy > 0 ? 'D' : 'U'); }
  function pointerDown(p) {
    if (!G || frozen) return;
    for (const b of G.btns || []) if (A.hit(p, b)) return b.a === 'undo' ? undo() : restart();
    sw = { x: p.x, y: p.y };
  }
  function pointerUp(p) {
    if (!sw) return;
    const dx = p.x - sw.x, dy = p.y - sw.y; sw = null;
    if (Math.hypot(dx, dy) > 18) return tryMove(dirFrom(dx, dy));
    // tocco: direzione verso il punto toccato rispetto al blocco
    const cs = cells(G.s), cx = cs.reduce((s, c) => s + c[0] + 0.5, 0) / cs.length, cy = cs.reduce((s, c) => s + c[1] + 0.5, 0) / cs.length, c = P(cx, cy, 0.5);
    tryMove(dirFrom(p.x - c.x, p.y - c.y));
  }
  function keyDown(code) {
    const d = { ArrowLeft: 'L', ArrowRight: 'R', ArrowUp: 'U', ArrowDown: 'D', KeyA: 'L', KeyD: 'R', KeyW: 'U', KeyS: 'D' }[code];
    if (d) tryMove(d); if (code === 'KeyZ' || code === 'Backspace') undo(); if (code === 'KeyR') restart();
  }

  function demo(n) {
    start(); frozen = true; load([0, 2, 17, 33][n]);
    G.intro = 0;
    if (n === 2) { G.anim = { from: G.s, to: next(G.s, 'R'), d: 'R', t: 0.45 }; }
    if (n === 3) { G.moves = 7; }
  }
  function icon(c, S) {
    const g2 = geo; c.fillStyle = '#8fc3e8'; c.fillRect(0, 0, S, S);
    geo = { s: S * 0.2, cx: S * 0.5, cy: S * 0.42 };
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1], [2, 1], [1, 2]]) tile(c, x - 0.5, y - 0.5, x === 1 && y === 1 ? 'G' : '#', 0);
    drawBlock(c, blockVerts([0, 0, 0], { d: 'R', t: 0.35 }).map(([x, y, z]) => [x - 0.5, y - 0.5, z]));
    geo = g2;
  }

  PP.run({
    id: GAME_ID,
    title: 'Roll the Block',
    intro: 'Roll the wooden block across the floating tiles and drop it upright into the hole.\nDon’t fall off the edge, and don’t stand on the orange tiles: they crack.',
    stats: () => [{ label: 'Levels', value: `${store.get('max', 0)}/${LEVELS.length}`, hi: true }, { label: 'Three stars', value: Object.entries(store.get('best', {})).filter(([i, m]) => m <= LEVELS[i].par).length }],
    menuButtons: () => (store.get('max', 0) > 0 ? [{ label: 'Choose level', onClick: () => PP.menu({ kind: 'main', title: 'Choose level', choices: [], buttons: LEVELS.slice(0, Math.min(LEVELS.length, store.get('max', 0) + 1)).map((_, i) => ({ label: `${i + 1}${store.get('best', {})[i] <= LEVELS[i].par ? ' ★' : ''}`, onClick: () => { store.set('cur', i); PP.start(); } })).concat([{ label: 'Back', onClick: PP.showMain }]) }) }] : []),
    playLabel: 'Play',
    pauseText: () => `Level ${G.idx + 1} · ${G.moves} moves`,
    start() { frozen = false; start(); },
    update, draw, pointerDown, pointerUp, keyDown, demo, icon,
  });
})();
