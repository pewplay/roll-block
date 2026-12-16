/* Roll the Block — PewPlay original, revised shell.
 * Core kept from the original game: a 1x1x2 wooden block rolls on
 * floating stone tiles (isometric, true 3D tip-over rotation) and
 * must stand upright in the goal hole; orange tiles are fragile and
 * crack under a standing block; 40 levels from levels.js, generated
 * and solved by computer, par = fewest moves (re-verified by BFS
 * for this revision: 40/40 pars exact), stars at par / 1.5x par,
 * undo and falls count as moves as before, old saves kept
 * (cur / played / best / max / muted, JSON as the old kit wrote).
 * Revision: common pp-start/pp-panel shell, light sky / dark night,
 * level grid with stars and locks, Continue autosave of the level
 * in progress, Hint from a BFS solver (arrow on the board, +1 move,
 * repeating the same hint is free), a roll pressed mid-animation is
 * queued instead of dropped, falls and blocked actions explained
 * (message + aria-live), real Undo/Hint/Restart buttons and an
 * isometric arrow pad, fragile tiles cracked with an ✕ so nothing
 * is colour alone, true pause. Everything (art, sound) is code.
 * Rifacimento profondo: zero-bar HUD (mode top-left, big moves
 * scoreboard top-centre with par rule and live stars, red
 * fullscreen top-right also in menu, Esc exits fullscreen without
 * pausing), touch pad touch-only and translucent, sky/wood/cream
 * menu cards. Gameplay, levels and saves unchanged.
 * Endless ∞ (15/12/2026, Alessandro's infinite-mode rule): fresh
 * generated boards forever from the menu, growing size / fragile
 * count / par band, each accepted only if the BFS solver finds a
 * true par in band; cumulative score, separate best and autosave
 * keys, campaign saves untouched. */
(function () {
  'use strict';

  var GAME_ID = 'roll-block';
  var LEVELS = window.ROLL_LEVELS || [];

  var store = {
    get: function (k, d) {
      try {
        var v = localStorage.getItem(GAME_ID + ':' + k);
        if (v === null) return d;
        try { return JSON.parse(v); } catch (e) { return v; }
      } catch (e) { return d; }
    },
    set: function (k, v) {
      try { localStorage.setItem(GAME_ID + ':' + k, JSON.stringify(v)); } catch (e) { /* ignore */ }
    },
    del: function (k) {
      try { localStorage.removeItem(GAME_ID + ':' + k); } catch (e) { /* ignore */ }
    }
  };

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var $ = function (id) { return document.getElementById(id); };
  var ui = {
    hudMode: $('hud-mode'), modeName: $('mode-name'), modeSub: $('mode-sub'),
    scoreboard: $('scoreboard'), sbMoves: $('sb-moves'), sbPar: $('sb-par'),
    sbStars: $('sb-stars'), sbFill: $('sb-fill'),
    msg: $('msg'), keysHint: $('keys-hint'), corner: $('corner'),
    btnFs: $('btn-fullscreen'), btnPause: $('btn-pause'), btnSound: $('btn-sound'),
    tools: $('tools'), btnUndo: $('btn-undo'), btnHint: $('btn-hint'), btnRestart: $('btn-restart'),
    pad: $('pad'), sr: $('sr-status'), start: $('start'), record: $('record'),
    btnContinue: $('btn-continue'), btnPlay: $('btn-play'), btnLevels: $('btn-levels'),
    btnEndless: $('btn-endless'), btnEndlessNew: $('btn-endless-new'), endlessText: $('endless-text'),
    playTitle: $('play-title'), playText: $('play-text'), levelGrid: $('level-grid'),
    overlay: $('overlay'), ovTitle: $('ov-title'), ovName: $('ov-name'),
    ovText: $('ov-text'), ovStats: $('ov-stats'),
    ovPrimary: $('ov-primary'), ovSecondary: $('ov-secondary'), ovTertiary: $('ov-tertiary')
  };
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function isDark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }
  function announce(m) { if (ui.sr) ui.sr.textContent = m; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function shade(hex, f) {
    var n = parseInt(hex.slice(1), 16);
    var r = clamp(Math.round(((n >> 16) & 255) * (1 + f)), 0, 255);
    var g = clamp(Math.round(((n >> 8) & 255) * (1 + f)), 0, 255);
    var b = clamp(Math.round((n & 255) * (1 + f)), 0, 255);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  /* Sound: tiny Web Audio synth (roll, thud, crack, fall, win) */
  var Snd = {
    ac: null, muted: store.get('muted', false) === true,
    init: function () {
      if (!this.ac) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (AC) { try { this.ac = new AC(); } catch (e) { this.ac = null; } }
      }
      if (this.ac && this.ac.state === 'suspended') this.ac.resume();
    },
    setMuted: function (m) { this.muted = m; store.set('muted', m); },
    ok: function () { return this.ac && this.ac.state === 'running' && !this.muted; },
    tone: function (f0, f1, dur, type, vol, delay) {
      if (!this.ok()) return;
      var t = this.ac.currentTime + (delay || 0);
      var o = this.ac.createOscillator(), g = this.ac.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
      g.gain.setValueAtTime(vol || 0.08, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.ac.destination);
      o.start(t); o.stop(t + dur + 0.02);
    },
    noise: function (dur, vol, freq, delay) {
      if (!this.ok()) return;
      var t = this.ac.currentTime + (delay || 0);
      var n = Math.floor(this.ac.sampleRate * dur);
      var buf = this.ac.createBuffer(1, n, this.ac.sampleRate);
      var ch = buf.getChannelData(0);
      for (var i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / n);
      var src = this.ac.createBufferSource(); src.buffer = buf;
      var f = this.ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq || 800;
      var g = this.ac.createGain(); g.gain.value = vol || 0.06;
      src.connect(f); f.connect(g); g.connect(this.ac.destination);
      src.start(t);
    },
    roll: function () { this.noise(0.08, 0.05, 500); },
    thud: function () { this.noise(0.05, 0.11, 300); this.tone(110, 80, 0.08, 'sine', 0.11); },
    crack: function () { this.noise(0.4, 0.14, 900); this.tone(300, 80, 0.6, 'sine', 0.07); },
    fall: function () { this.tone(300, 70, 0.6, 'sine', 0.08); },
    back: function () { this.tone(200, 200, 0.1, 'square', 0.035); },
    bump: function () { this.tone(160, 120, 0.05, 'square', 0.035); },
    hint: function () { this.tone(880, 880, 0.08, 'triangle', 0.06); },
    win: function () {
      var notes = [523, 659, 784, 1047];
      for (var i = 0; i < notes.length; i++) this.tone(notes[i], notes[i], 0.16, 'triangle', 0.09, i * 0.11);
    }
  };
  function syncSoundBtn() {
    ui.btnSound.setAttribute('aria-pressed', Snd.muted ? 'false' : 'true');
    ui.btnSound.setAttribute('aria-label', Snd.muted ? 'Sound off' : 'Sound on');
  }

  /* State */
  var state = 'menu'; // menu | playing | paused | over
  var G = null;
  var geo = { W: 0, H: 0, s: 40, cx: 0, cy: 0 };
  var time = 0, msgT = 0, queued = null, hintDir = null, hintFor = '';
  var DIR_ARROW = { L: '↖', U: '↗', D: '↙', R: '↘' };
  var DIR_NAME = { L: 'up-left', U: 'up-right', D: 'down-left', R: 'down-right' };

  function bestMap() { var b = store.get('best', {}); return (b && typeof b === 'object') ? b : {}; }
  function starsFor(m, par) { return m <= par ? 3 : m <= par * 1.5 ? 2 : 1; }
  function totalStars() {
    var b = bestMap(), n = 0;
    for (var i = 0; i < LEVELS.length; i++) if (b[i] !== undefined) n += starsFor(b[i], LEVELS[i].par);
    return n;
  }
  function unlocked() { return clamp((+store.get('max', 0) || 0) + 1, 1, LEVELS.length); }

  function load(i) {
    i = clamp(i | 0, 0, LEVELS.length - 1);
    var L = LEVELS[i], tiles = {}, start = null, goal = null;
    L.map.forEach(function (row, y) {
      row.split('').forEach(function (ch, x) {
        if (ch === '.') return;
        tiles[x + ',' + y] = ch === 'o' ? 'o' : ch === 'G' ? 'G' : '#';
        if (ch === 'S') start = [x, y];
        if (ch === 'G') goal = [x, y];
      });
    });
    G = {
      idx: i, endless: false, par: L.par, tiles: tiles, w: L.map[0].length, h: L.map.length,
      start: start, s: [start[0], start[1], 0], goal: goal,
      moves: 0, anim: null, fall: null, won: false, winT: 0, reported: false,
      hist: [], intro: reduced ? 0 : 1, broke: null
    };
    queued = null; hintDir = null; hintFor = '';
    syncHud();
  }

  /* Endless ∞: generated boards, solver-checked with a true par. */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function endlessSpec(n) {
    if (n <= 1) return { w: 5, h: 6, lo: 6, hi: 9, frag: 0, dens: 0.78 };
    if (n === 2) return { w: 6, h: 6, lo: 7, hi: 10, frag: 1, dens: 0.76 };
    if (n <= 4) return { w: 6, h: 7, lo: 8, hi: 12, frag: 2, dens: 0.74 };
    if (n <= 7) return { w: 7, h: 7, lo: 10, hi: 14, frag: 3, dens: 0.72 };
    if (n <= 11) return { w: 8, h: 7, lo: 12, hi: 17, frag: 5, dens: 0.70 };
    if (n <= 16) return { w: 9, h: 7, lo: 14, hi: 20, frag: 6, dens: 0.68 };
    return { w: 10, h: 7, lo: 15, hi: 22, frag: 7, dens: 0.66 };
  }
  function solveParTiles(tiles, start, goal) {
    var gk = goal[0] + ',' + goal[1] + ',0';
    var seen = {}; seen[start[0] + ',' + start[1] + ',0'] = 0;
    var q = [[start[0], start[1], 0]];
    while (q.length) {
      var s = q.shift(), d = seen[s.join(',')];
      var dirs = ['L', 'R', 'U', 'D'];
      for (var i = 0; i < 4; i++) {
        var tt = next(s, dirs[i]), tk = tt.join(',');
        if (seen[tk] !== undefined) continue;
        var cs = cells(tt), ok = true;
        for (var j = 0; j < cs.length; j++) if (!tiles[cs[j][0] + ',' + cs[j][1]]) ok = false;
        if (tt[2] === 0 && tiles[tt[0] + ',' + tt[1]] === 'o') ok = false;
        if (!ok) continue;
        if (tk === gk) return d + 1;
        seen[tk] = d + 1; q.push(tt);
      }
    }
    return null;
  }
  function genEndless(n, seed) {
    var sp = endlessSpec(n), rnd = mulberry32(seed), best = null;
    for (var att = 0; att < 400; att++) {
      var tiles = {}, x, y;
      for (y = 0; y < sp.h; y++) for (x = 0; x < sp.w; x++)
        if (rnd() < sp.dens) tiles[x + ',' + y] = '#';
      var keys = Object.keys(tiles);
      if (keys.length < 10) continue;
      var s = keys[Math.floor(rnd() * keys.length)].split(',').map(Number);
      var g = keys[Math.floor(rnd() * keys.length)].split(',').map(Number);
      if (s[0] === g[0] && s[1] === g[1]) continue;
      if (Math.abs(s[0] - g[0]) + Math.abs(s[1] - g[1]) < 4) continue;
      tiles[g[0] + ',' + g[1]] = 'G';
      var cand = keys.filter(function (k) { return tiles[k] === '#' && k !== s.join(','); });
      for (var i = 0; i < sp.frag && cand.length; i++)
        tiles[cand.splice(Math.floor(rnd() * cand.length), 1)[0]] = 'o';
      var par = solveParTiles(tiles, s, g);
      if (par === null) continue;
      if (!best || par > best.par) best = { tiles: tiles, start: s, goal: g, par: par };
      if (par >= sp.lo && par <= sp.hi)
        return { tiles: tiles, w: sp.w, h: sp.h, start: s, goal: g, par: par, fallback: false };
    }
    if (best) { best.w = sp.w; best.h = sp.h; best.fallback = true; }
    return best;
  }
  function endlessBest() {
    var b = store.get('endlessBest', null);
    return (b && typeof b === 'object' && b.score > 0) ? b : { score: 0, boards: 0 };
  }
  function readEndlessSave() {
    var sv = store.get('endlessSave', null);
    if (!sv || typeof sv !== 'object' || !(sv.board >= 1) || typeof sv.runSeed !== 'number') return null;
    return sv;
  }
  function loadEndless(board, runSeed, score) {
    var seed = (runSeed ^ Math.imul(board, 2654435761)) >>> 0;
    var gen = genEndless(board, seed);
    G = {
      idx: -1, endless: true, board: board, runSeed: runSeed, score: score || 0,
      par: gen.par, tiles: gen.tiles, w: gen.w, h: gen.h,
      start: gen.start, s: [gen.start[0], gen.start[1], 0], goal: gen.goal,
      moves: 0, anim: null, fall: null, won: false, winT: 0, reported: false,
      hist: [], intro: reduced ? 0 : 1, broke: null
    };
    queued = null; hintDir = null; hintFor = '';
    syncHud();
  }

  function cells(s) {
    return s[2] === 0 ? [[s[0], s[1]]] : s[2] === 1 ? [[s[0], s[1]], [s[0] + 1, s[1]]] : [[s[0], s[1]], [s[0], s[1] + 1]];
  }
  function next(s, d) {
    var x = s[0], y = s[1], o = s[2];
    if (o === 0) return { L: [x - 2, y, 1], R: [x + 1, y, 1], U: [x, y - 2, 2], D: [x, y + 1, 2] }[d];
    if (o === 1) return { L: [x - 1, y, 0], R: [x + 2, y, 0], U: [x, y - 1, 1], D: [x, y + 1, 1] }[d];
    return { L: [x - 1, y, 2], R: [x + 1, y, 2], U: [x, y - 1, 0], D: [x, y + 2, 0] }[d];
  }
  function legal(t) {
    var cs = cells(t);
    for (var i = 0; i < cs.length; i++) if (!G.tiles[cs[i][0] + ',' + cs[i][1]]) return false;
    if (t[2] === 0 && G.tiles[t[0] + ',' + t[1]] === 'o') return false;
    return true;
  }
  /* BFS solver: shortest safe route from the current position. */
  function solve() {
    if (!G) return null;
    var goalKey = G.goal[0] + ',' + G.goal[1] + ',0';
    var startKey = G.s.join(',');
    if (startKey === goalKey) return [];
    var prev = {}; prev[startKey] = null;
    var q = [G.s.slice()];
    while (q.length) {
      var s = q.shift(), sk = s.join(',');
      var dirs = ['L', 'R', 'U', 'D'];
      for (var i = 0; i < 4; i++) {
        var t = next(s, dirs[i]), tk = t.join(',');
        if (prev[tk] !== undefined || !legal(t)) continue;
        prev[tk] = { from: sk, dir: dirs[i] };
        if (tk === goalKey) {
          var path = [], k = tk;
          while (prev[k]) { path.unshift(prev[k].dir); k = prev[k].from; }
          return path;
        }
        q.push(t);
      }
    }
    return null;
  }

  function showMsg(m, secs) {
    ui.msg.textContent = m;
    ui.msg.classList.remove('hidden');
    msgT = secs || 2.2;
    announce(m);
  }
  function syncHud() {
    if (!G) return;
    if (G.endless) {
      ui.modeName.textContent = 'Endless ∞';
      ui.modeSub.textContent = 'Board ' + G.board + ' · Score ' + G.score;
      ui.sbPar.textContent = '★ Par ' + G.par + ' · ' + G.score + ' pts';
    } else {
      ui.modeName.textContent = 'Level ' + (G.idx + 1) + ' / ' + LEVELS.length;
      ui.modeSub.textContent = 'Campaign · stand upright in the hole';
      ui.sbPar.textContent = '★ Best possible ' + G.par;
    }
    ui.sbMoves.textContent = G.moves;
    var st = starsFor(G.moves, G.par);
    ui.sbStars.textContent = '★'.repeat(st) + '☆'.repeat(3 - st);
    ui.sbFill.style.width = Math.min(100, G.par ? G.moves / G.par * 100 : 0) + '%';
    ui.btnUndo.disabled = !G.hist.length || !!G.anim || !!G.fall || G.won;
  }
  function saveProgress() {
    if (!G || G.won) return;
    if (G.endless) {
      store.set('endlessSave', { runSeed: G.runSeed, board: G.board, score: G.score,
        s: G.s, moves: G.moves, hist: G.hist });
      return;
    }
    if (G.moves === 0 && !G.hist.length) { store.del('save'); return; }
    store.set('save', { idx: G.idx, s: G.s, moves: G.moves, hist: G.hist });
  }
  function readSave() {
    var sv = store.get('save', null);
    if (!sv || typeof sv !== 'object') return null;
    if (!(sv.idx >= 0 && sv.idx < LEVELS.length) || !Array.isArray(sv.s) || sv.s.length !== 3) return null;
    return sv;
  }

  function tryMove(d) {
    if (state !== 'playing' || !G || G.won) return;
    if (G.anim || G.fall) { queued = d; return; } // queued, not dropped
    hintDir = null;
    var to = next(G.s, d);
    G.hist.push(G.s.slice());
    G.anim = { from: G.s.slice(), to: to, d: d, t: 0 };
    G.moves++;
    Snd.roll();
    syncHud();
  }
  function settle() {
    var s = G.s, cs = cells(s);
    var missing = cs.filter(function (c) { return !G.tiles[c[0] + ',' + c[1]]; });
    if (missing.length) {
      G.fall = { t: 0, crack: false };
      Snd.fall();
      showMsg('Off the edge! The block tumbles back one move.');
      queued = null;
      return;
    }
    Snd.thud();
    if (s[2] === 0 && G.tiles[s[0] + ',' + s[1]] === 'o') {
      G.broke = s[0] + ',' + s[1];
      delete G.tiles[G.broke];
      G.fall = { t: 0, crack: true };
      Snd.crack();
      showMsg('✕ Cracked! Orange tiles break under a standing block.');
      queued = null;
      return;
    }
    if (s[2] === 0 && s[0] === G.goal[0] && s[1] === G.goal[1]) {
      G.won = true; G.winT = 0;
      queued = null;
      announce(G.endless ? 'Endless board ' + G.board + ' complete in ' + G.moves + ' moves.'
        : 'Level ' + (G.idx + 1) + ' complete in ' + G.moves + ' moves.');
      return;
    }
    saveProgress();
    if (queued) { var d = queued; queued = null; tryMove(d); }
  }
  function undo() {
    if (state !== 'playing' || !G || G.won) return;
    if (G.anim || G.fall) { showMsg('Wait for the block to settle.'); Snd.bump(); return; }
    if (!G.hist.length) { showMsg('Nothing to undo yet.'); Snd.bump(); return; }
    G.s = G.hist.pop();
    G.moves++; // as in the original, undo counts as a move
    hintDir = null; queued = null;
    Snd.back();
    showMsg('Undone — back one move (undo counts as a move).', 1.6);
    saveProgress(); syncHud();
  }
  function restart() {
    if (state !== 'playing' || !G) return;
    if (G.endless) {
      var board = G.board, runSeed = G.runSeed, score = G.score;
      loadEndless(board, runSeed, score);
      saveProgress();
      Snd.back();
      showMsg('Endless board ' + board + ' restarted.', 1.4);
      syncHud();
      return;
    }
    var idx = G.idx;
    load(idx);
    store.del('save');
    Snd.back();
    showMsg('Level ' + (idx + 1) + ' restarted.', 1.4);
    syncHud();
  }
  function hint() {
    if (state !== 'playing' || !G || G.won) return;
    if (G.anim || G.fall) { showMsg('Wait for the block to settle.'); Snd.bump(); return; }
    var key = (G.endless ? 'e' + G.board + ':' + G.runSeed : G.idx) + ':' + G.s.join(',');
    if (hintDir && hintFor === key) {
      showMsg('Hint: roll ' + DIR_ARROW[hintDir] + ' (' + DIR_NAME[hintDir] + ').', 2.4);
      return;
    }
    var path = solve();
    if (!path || !path.length) { showMsg('No safe route from here — try Undo.'); Snd.bump(); return; }
    hintDir = path[0]; hintFor = key;
    G.moves++; // a fresh hint costs one move, like undo
    Snd.hint();
    showMsg('Hint: roll ' + DIR_ARROW[hintDir] + ' (' + DIR_NAME[hintDir] + ') · ' +
      path.length + ' rolls to the hole · +1 move', 3);
    saveProgress(); syncHud();
  }
  function winEndless() {
    var earned = Math.max(100, 500 + G.par * 25 - 20 * Math.max(0, G.moves - G.par));
    var total = G.score + earned;
    var eb = endlessBest();
    if (total > eb.score) store.set('endlessBest', { score: total, boards: G.board });
    /* the run now continues at the next board, even via the menu */
    store.set('endlessSave', { runSeed: G.runSeed, board: G.board + 1, score: total, s: null, moves: 0, hist: [] });
    Snd.win();
    state = 'over';
    var st = starsFor(G.moves, G.par);
    var board = G.board, runSeed = G.runSeed, score = G.score;
    showPanel({
      eyebrow: 'ENDLESS ∞ · BOARD ' + board + ' COMPLETE',
      name: G.moves <= G.par ? 'Perfect roll!' : 'Board complete',
      text: '★'.repeat(st) + '☆'.repeat(3 - st) + '  +' + earned + ' points' +
        (G.moves <= G.par ? ' — fewest possible moves.' : ' — ' + (G.moves - G.par) + ' over par.') +
        ' Boards keep coming, bigger and trickier.',
      stats: [
        { b: G.moves, s: 'Moves' },
        { b: G.par, s: 'Par' },
        { b: total, s: 'Score' }
      ],
      primary: 'Next board ∞',
      secondary: 'Replay board',
      tertiary: 'Main menu'
    });
    ui.ovPrimary.onclick = function () { hidePanel(); startEndlessBoard(board + 1, runSeed, total, null); };
    ui.ovSecondary.onclick = function () { hidePanel(); startEndlessBoard(board, runSeed, score, null); };
    ui.ovTertiary.onclick = function () { hidePanel(); toMenu(); };
  }
  function win() {
    if (G.endless) { winEndless(); return; }
    var L = LEVELS[G.idx], best = bestMap(), prev = best[G.idx];
    var rec = prev === undefined || G.moves < prev;
    if (rec) { best[G.idx] = G.moves; store.set('best', best); }
    store.set('max', Math.max(+store.get('max', 0) || 0, G.idx + 1));
    store.set('cur', Math.min(LEVELS.length - 1, G.idx + 1));
    store.del('save');
    Snd.win();
    state = 'over';
    var st = starsFor(G.moves, L.par);
    var last = G.idx >= LEVELS.length - 1;
    showPanel({
      eyebrow: last ? 'ALL 40 LEVELS' : 'LEVEL ' + (G.idx + 1) + ' COMPLETE',
      name: G.moves <= L.par ? 'Perfect roll!' : last ? 'You finished Roll the Block!' : 'Level complete',
      text: '★'.repeat(st) + '☆'.repeat(3 - st) +
        (last ? '  Total stars: ' + totalStars() + ' / ' + LEVELS.length * 3 + '. Replay any level to chase the rest.'
              : G.moves <= L.par ? '  Fewest possible moves — three stars.'
              : '  ' + (G.moves - L.par) + ' over the best possible.'),
      stats: [
        { b: G.moves, s: 'Moves' },
        { b: L.par, s: 'Best possible' },
        { b: Math.min(prev === undefined ? G.moves : prev, G.moves), s: 'Your best' }
      ],
      primary: last ? 'Replay level 40' : 'Next level',
      secondary: 'Replay level',
      tertiary: 'Main menu'
    });
    ui.ovPrimary.onclick = function () { hidePanel(); startLevel(last ? G.idx : G.idx + 1, false); };
    ui.ovSecondary.onclick = function () { hidePanel(); startLevel(G.idx, false); };
    ui.ovTertiary.onclick = function () { hidePanel(); toMenu(); };
  }

  function update(dt) {
    if (!G || state === 'paused' || state === 'menu') return;
    if (G.intro > 0) G.intro = Math.max(0, G.intro - dt * 1.5);
    if (G.anim) {
      G.anim.t += dt / (reduced ? 0.08 : 0.18);
      if (G.anim.t >= 1) { G.s = G.anim.to; G.anim = null; settle(); syncHud(); }
    }
    if (G.fall) {
      G.fall.t += dt;
      if (G.fall.t > 1.1) {
        G.fall = null;
        if (G.broke) { G.tiles[G.broke] = 'o'; G.broke = null; }
        G.s = G.hist.length ? G.hist[G.hist.length - 1] : G.s;
        G.hist.pop();
        Snd.back();
        saveProgress(); syncHud();
      }
    }
    if (G.won && !G.reported) {
      G.winT += dt;
      if (G.winT > 0.9) { G.reported = true; win(); }
    }
  }

  /* Isometric projection (original geometry) */
  function layout() {
    var W = canvas.clientWidth, H = canvas.clientHeight;
    if (!G) { geo = { W: W, H: H, s: 40, cx: W / 2, cy: H / 2 }; return; }
    /* reserve room for the zero-bar HUD: scoreboard top, tools/pad bottom */
    var top = W <= 640 ? 168 : (H <= 520 ? 88 : 118);
    var bottom = H <= 520 ? 84 : 104;
    var n = G.w + G.h;
    var s = Math.min((W - 36) / n, (H - top - bottom) / (n * 0.5 + 2.6));
    s = clamp(s, 12, 84);
    var cx = W / 2 - (G.w - G.h) * s / 2;
    var cy = top + (H - top - bottom - n * 0.5 * s) / 2 + s * 1.15;
    geo = { W: W, H: H, s: s, cx: cx, cy: cy };
  }
  function P(x, y, z) {
    return { x: geo.cx + (x - y) * geo.s, y: geo.cy + (x + y) * geo.s * 0.5 - z * geo.s * 0.95 };
  }
  function poly(pts, fill) {
    ctx.beginPath();
    pts.forEach(function (p, i) { if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); });
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  }
  function tile(x, y, kind, drop) {
    var dark = isDark(), z = -drop, t = 0.28;
    var a = P(x, y, z), b = P(x + 1, y, z), c = P(x + 1, y + 1, z), d = P(x, y + 1, z);
    var a2 = P(x + 1, y, z - t), b2 = P(x + 1, y + 1, z - t), c2 = P(x, y + 1, z - t);
    var base = kind === 'o' ? (dark ? '#c96a28' : '#e0843a') : (dark ? '#7d7a72' : '#a8a49a');
    poly([b, c, b2, a2], shade(base, -0.28));
    poly([c, d, c2, b2], shade(base, -0.42));
    poly([a, b, c, d], base);
    ctx.save();
    ctx.beginPath();
    [a, b, c, d].forEach(function (p, i) { if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); });
    ctx.closePath(); ctx.clip();
    /* stone speckle / sand dots, deterministic per tile */
    ctx.fillStyle = dark ? 'rgba(255,255,255,.10)' : 'rgba(60,50,35,.14)';
    for (var i = 0; i < 6; i++) {
      var fx = ((x * 37 + y * 17 + i * 29) % 80) / 100 + 0.1;
      var fy = ((x * 13 + y * 41 + i * 23) % 80) / 100 + 0.1;
      var sp = P(x + fx, y + fy, z);
      ctx.beginPath(); ctx.ellipse(sp.x, sp.y, geo.s * 0.045, geo.s * 0.025, 0, 0, 7); ctx.fill();
    }
    var g = ctx.createLinearGradient(a.x, a.y, c.x, c.y);
    g.addColorStop(0, 'rgba(255,255,255,.20)'); g.addColorStop(1, 'rgba(0,0,0,.12)');
    ctx.fillStyle = g; ctx.fillRect(Math.min(a.x, d.x) - 2, a.y - 2, geo.s * 2 + 4, geo.s + 4);
    if (kind === 'o') {
      var m = P(x + 0.5, y + 0.5, z);
      ctx.strokeStyle = 'rgba(80,26,0,.75)'; ctx.lineWidth = Math.max(1.2, geo.s * 0.035);
      ctx.lineCap = 'round';
      var r = geo.s * 0.17;
      ctx.beginPath();
      ctx.moveTo(m.x - r, m.y - r * 0.55); ctx.lineTo(m.x + r, m.y + r * 0.55);
      ctx.moveTo(m.x + r, m.y - r * 0.55); ctx.lineTo(m.x - r, m.y + r * 0.55);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(80,26,0,.45)'; ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(m.x, m.y); ctx.lineTo(m.x - geo.s * 0.34, m.y - geo.s * 0.05);
      ctx.moveTo(m.x, m.y); ctx.lineTo(m.x + geo.s * 0.22, m.y + geo.s * 0.16);
      ctx.lineTo(m.x + geo.s * 0.38, m.y + geo.s * 0.10);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = dark ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.3)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.lineTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    if (G && G.start && x === G.start[0] && y === G.start[1] && kind !== 'G') {
      var sc = P(x + 0.5, y + 0.5, z);
      ctx.strokeStyle = dark ? 'rgba(255,233,176,.55)' : 'rgba(36,80,110,.45)';
      ctx.lineWidth = Math.max(1.2, geo.s * 0.04);
      ctx.beginPath(); ctx.ellipse(sc.x, sc.y, geo.s * 0.3, geo.s * 0.16, 0, 0, 7); ctx.stroke();
    }
    if (kind === 'G') {
      var mgn = 0.18;
      var h1 = P(x + mgn, y + mgn, z), h2 = P(x + 1 - mgn, y + mgn, z);
      var h3 = P(x + 1 - mgn, y + 1 - mgn, z), h4 = P(x + mgn, y + 1 - mgn, z);
      poly([h1, h2, h3, h4], '#17100b');
      poly([h1, h2, P(x + 1 - mgn, y + mgn + 0.25, z), P(x + mgn, y + mgn + 0.25, z)], '#3a2e24');
      var cc = P(x + 0.5, y + 0.5, z);
      var pulse = reduced ? 0.16 : 0.16 + Math.sin(time * 3) * 0.07;
      var rg = ctx.createRadialGradient(cc.x, cc.y, 2, cc.x, cc.y, geo.s * 0.95);
      rg.addColorStop(0, 'rgba(255,208,96,' + pulse + ')');
      rg.addColorStop(1, 'rgba(255,208,96,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.ellipse(cc.x, cc.y, geo.s * 0.95, geo.s * 0.55, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,208,96,.85)';
      ctx.lineWidth = Math.max(1.4, geo.s * 0.045);
      ctx.beginPath(); ctx.ellipse(cc.x, cc.y, geo.s * 0.42, geo.s * 0.23, 0, 0, 7); ctx.stroke();
    }
  }
  function blockVerts(s, rot) {
    var cs = cells(s);
    var x0 = Math.min.apply(null, cs.map(function (c) { return c[0]; }));
    var y0 = Math.min.apply(null, cs.map(function (c) { return c[1]; }));
    var x1 = Math.max.apply(null, cs.map(function (c) { return c[0]; })) + 1;
    var y1 = Math.max.apply(null, cs.map(function (c) { return c[1]; })) + 1;
    var z1 = s[2] === 0 ? 2 : 1;
    var V = [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0],
             [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    if (rot) {
      var th = rot.t * Math.PI / 2, co = Math.cos(th), sn = Math.sin(th);
      V = V.map(function (v) {
        var x = v[0], y = v[1], z = v[2];
        if (rot.d === 'R') { var rx = x - x1; return [x1 + rx * co + z * sn, y, -rx * sn + z * co]; }
        if (rot.d === 'L') { var lx = x - x0; return [x0 + lx * co - z * sn, y, lx * sn + z * co]; }
        if (rot.d === 'D') { var ry = y - y1; return [x, y1 + ry * co + z * sn, -ry * sn + z * co]; }
        var uy = y - y0; return [x, y0 + uy * co - z * sn, uy * sn + z * co];
      });
    }
    return V;
  }
  var FACES = [[4, 5, 6, 7], [0, 3, 2, 1], [1, 2, 6, 5], [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4]];
  function drawBlock(V, dz, alpha) {
    V = V.map(function (v) { return [v[0], v[1], v[2] + dz]; });
    var fs = FACES.map(function (f) {
      var a = V[f[0]], b = V[f[1]], c = V[f[2]];
      var u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      var v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      var n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      var L = Math.hypot(n[0], n[1], n[2]) || 1;
      return { f: f, n: [n[0] / L, n[1] / L, n[2] / L] };
    }).filter(function (F) { return F.n[0] + F.n[1] + F.n[2] * 1.6 > 0.01; });
    ctx.save();
    ctx.globalAlpha = alpha;
    fs.forEach(function (F) {
      var light = clamp(0.62 + F.n[2] * 0.38 - F.n[1] * 0.12 + F.n[0] * 0.02, 0.45, 1);
      var pts = F.f.map(function (i) { return P(V[i][0], V[i][1], V[i][2]); });
      var col = 'rgb(' + Math.round(225 * light + 20) + ',' + Math.round(140 * light + 15) + ',' + Math.round(80 * light + 10) + ')';
      poly(pts, col);
      /* wood grain: lines along the face's long direction */
      ctx.save();
      ctx.beginPath();
      pts.forEach(function (p, i) { if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); });
      ctx.closePath(); ctx.clip();
      ctx.strokeStyle = 'rgba(120,70,25,.35)';
      ctx.lineWidth = Math.max(1, geo.s * 0.03);
      for (var k = 1; k < 4; k++) {
        var t = k / 4;
        var p0 = { x: pts[0].x + (pts[3].x - pts[0].x) * t, y: pts[0].y + (pts[3].y - pts[0].y) * t };
        var p1 = { x: pts[1].x + (pts[2].x - pts[1].x) * t, y: pts[1].y + (pts[2].y - pts[1].y) * t };
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
      }
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,220,180,.4)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      pts.forEach(function (p, i) { if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); });
      ctx.closePath(); ctx.stroke();
    });
    ctx.restore();
  }
  function sky() {
    var W = geo.W, H = geo.H, dark = isDark();
    var g = ctx.createLinearGradient(0, 0, 0, H);
    if (dark) { g.addColorStop(0, '#101f38'); g.addColorStop(0.7, '#1d3557'); g.addColorStop(1, '#2c4a6e'); }
    else { g.addColorStop(0, '#5a9ad8'); g.addColorStop(0.7, '#a8d4f0'); g.addColorStop(1, '#e8f4fa'); }
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (dark) {
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      for (var i = 0; i < 70; i++) {
        var sx = ((i * 137.5) % 1 + ((i * 73) % 97) / 97) / 2 * W;
        var sy = ((i * 53) % 89) / 89 * H * 0.75;
        ctx.globalAlpha = 0.35 + ((i * 29) % 10) / 16;
        ctx.fillRect(sx, sy, 2, 2);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#f4ecd2';
      ctx.beginPath(); ctx.arc(W - 92, Math.max(150, H * 0.24), 22, 0, 7); ctx.fill();
      ctx.fillStyle = '#16263e';
      ctx.beginPath(); ctx.arc(W - 82, Math.max(150, H * 0.24) - 8, 19, 0, 7); ctx.fill();
    } else {
      var sunY = Math.max(150, H * 0.24);
      var sg = ctx.createRadialGradient(W - 92, sunY, 4, W - 92, sunY, 90);
      sg.addColorStop(0, 'rgba(255,236,160,.95)'); sg.addColorStop(1, 'rgba(255,236,160,0)');
      ctx.fillStyle = sg; ctx.fillRect(W - 192, sunY - 100, 200, 200);
      ctx.fillStyle = '#ffe98a';
      ctx.beginPath(); ctx.arc(W - 92, sunY, 24, 0, 7); ctx.fill();
    }
    /* clouds, deterministic */
    ctx.fillStyle = dark ? 'rgba(190,210,235,.15)' : 'rgba(255,255,255,.62)';
    var blobs = [[-1.15, 0.10, 0.62], [-0.55, -0.12, 0.85], [0.05, -0.22, 1.0],
                 [0.62, -0.10, 0.82], [1.12, 0.10, 0.58], [0.0, 0.14, 0.9]];
    for (var c = 0; c < 9; c++) {
      var cx = ((c * 0.618) % 1) * W, cy = H * (0.12 + ((c * 0.37) % 0.8));
      var s = 30 + (c % 4) * 15;
      for (var k = 0; k < blobs.length; k++) {
        ctx.beginPath();
        ctx.ellipse(cx + blobs[k][0] * s, cy + blobs[k][1] * s,
          blobs[k][2] * s * 0.62, blobs[k][2] * s * 0.38, 0, 0, 7);
        ctx.fill();
      }
    }
    /* distant floating islets, deterministic, behind the board */
    var islets = [[0.07, 0.34, 34], [0.93, 0.56, 42], [0.11, 0.76, 28], [0.06, 0.58, 22]];
    islets.forEach(function (it) {
      var ix = it[0] * W, iy = it[1] * H, iw = it[2];
      ctx.fillStyle = dark ? 'rgba(125,140,160,.28)' : 'rgba(150,145,132,.38)';
      ctx.beginPath();
      ctx.moveTo(ix - iw, iy); ctx.lineTo(ix, iy - iw * 0.42);
      ctx.lineTo(ix + iw, iy); ctx.lineTo(ix, iy + iw * 0.42);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = dark ? 'rgba(90,105,125,.28)' : 'rgba(110,104,92,.38)';
      ctx.beginPath();
      ctx.moveTo(ix - iw, iy); ctx.lineTo(ix, iy + iw * 0.42);
      ctx.lineTo(ix + iw, iy); ctx.lineTo(ix, iy + iw * 0.95);
      ctx.closePath(); ctx.fill();
    });
  }
  function draw() {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var W = canvas.clientWidth, H = canvas.clientHeight;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    layout();
    sky();
    if (!G) return;
    var keys = Object.keys(G.tiles).map(function (k) { return k.split(',').map(Number); })
      .sort(function (a, b) { return a[0] + a[1] - b[0] - b[1]; });
    var intro = 1 - G.intro;
    intro = intro * intro * (3 - 2 * intro);
    keys.forEach(function (xy) {
      tile(xy[0], xy[1], G.tiles[xy[0] + ',' + xy[1]], (1 - intro) * (6 + ((xy[0] * 7 + xy[1] * 3) % 5)));
    });
    if (G.broke && G.fall) {
      var bp = G.broke.split(',').map(Number);
      tile(bp[0], bp[1], 'o', G.fall.t * G.fall.t * 12);
    }
    var ease = G.anim ? (function (t) { return t * t * (3 - 2 * t); })(clamp(G.anim.t, 0, 1)) : 0;
    var V = blockVerts(G.anim ? G.anim.from : G.s, G.anim ? { d: G.anim.d, t: ease } : null);
    var dz = (1 - intro) * 8;
    if (G.fall) dz -= G.fall.t * G.fall.t * 14;
    if (G.won) dz -= Math.min(2.2, G.winT * G.winT * 5);
    if (!G.fall && !G.won) {
      cells(G.anim ? G.anim.to : G.s).forEach(function (c) {
        var cc = P(c[0] + 0.5, c[1] + 0.5, 0);
        ctx.fillStyle = 'rgba(20,30,45,.20)';
        ctx.beginPath(); ctx.ellipse(cc.x, cc.y, geo.s * 0.62, geo.s * 0.3, 0, 0, 7); ctx.fill();
      });
    }
    ctx.save();
    if (G.won) {
      var gx = G.goal[0], gy = G.goal[1];
      var a = P(gx, gy, 0), b = P(gx + 1, gy, 0), c2 = P(gx + 1, gy + 1, 0), d = P(gx, gy + 1, 0);
      ctx.beginPath();
      ctx.rect(0, 0, W, Math.max(a.y, b.y, c2.y, d.y) - geo.s * 0.05);
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c2.x, c2.y); ctx.lineTo(d.x, d.y);
      ctx.closePath(); ctx.clip('evenodd');
    }
    drawBlock(V, dz, G.fall ? clamp(1.4 - G.fall.t, 0, 1) : 1);
    ctx.restore();
    if (hintDir && state === 'playing' && !G.anim && !G.fall && !G.won) {
      var cs = cells(G.s);
      var mx = cs.reduce(function (a2, c) { return a2 + c[0] + 0.5; }, 0) / cs.length;
      var my = cs.reduce(function (a2, c) { return a2 + c[1] + 0.5; }, 0) / cs.length;
      var from = P(mx, my, G.s[2] === 0 ? 2.25 : 1.25);
      var vec = { L: [-1, -0.5], U: [1, -0.5], D: [-1, 0.5], R: [1, 0.5] }[hintDir];
      var to = { x: from.x + vec[0] * geo.s * 1.15, y: from.y + vec[1] * geo.s * 1.15 };
      ctx.strokeStyle = '#ffd060'; ctx.fillStyle = '#ffd060';
      ctx.lineWidth = Math.max(3, geo.s * 0.09); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
      var ang = Math.atan2(to.y - from.y, to.x - from.x), ah = geo.s * 0.34;
      ctx.beginPath();
      ctx.moveTo(to.x, to.y);
      ctx.lineTo(to.x - ah * Math.cos(ang - 0.45), to.y - ah * Math.sin(ang - 0.45));
      ctx.lineTo(to.x - ah * Math.cos(ang + 0.45), to.y - ah * Math.sin(ang + 0.45));
      ctx.closePath(); ctx.fill();
    }
  }

  /* Screens */
  function showPanel(o) {
    ui.ovTitle.textContent = o.eyebrow;
    ui.ovName.textContent = o.name;
    ui.ovText.textContent = o.text;
    ui.ovStats.innerHTML = (o.stats || []).map(function (s) {
      return '<div class="ov-stat"><b>' + s.b + '</b><span>' + s.s + '</span></div>';
    }).join('');
    ui.ovPrimary.textContent = o.primary;
    ui.ovSecondary.textContent = o.secondary || '';
    ui.ovSecondary.classList.toggle('hidden', !o.secondary);
    ui.ovTertiary.textContent = o.tertiary || '';
    ui.ovTertiary.classList.toggle('hidden', !o.tertiary);
    ui.overlay.classList.remove('hidden');
    ui.ovPrimary.focus();
  }
  function hidePanel() { ui.overlay.classList.add('hidden'); }
  function setPlayingUI(on) {
    [ui.hudMode, ui.scoreboard, ui.tools, ui.pad, ui.keysHint,
     ui.btnPause, ui.btnSound].forEach(function (el) {
      el.classList.toggle('hidden', !on);
    });
  }
  function refreshMenu() {
    var cur = clamp(+store.get('cur', 0) || 0, 0, LEVELS.length - 1);
    var sv = readSave();
    ui.btnContinue.classList.toggle('hidden', !sv);
    if (sv) ui.btnContinue.textContent = 'Continue level ' + (sv.idx + 1) + ' · ' + sv.moves + ' moves';
    ui.playTitle.textContent = 'Play level ' + (cur + 1);
    ui.btnPlay.textContent = 'Play level ' + (cur + 1);
    var done = Object.keys(bestMap()).length;
    var eb = endlessBest(), esv = readEndlessSave();
    ui.btnEndless.textContent = esv
      ? 'Continue Endless · Board ' + esv.board + ' · ' + (esv.score || 0) + ' pts'
      : 'Endless ∞';
    ui.btnEndlessNew.classList.toggle('hidden', !esv);
    ui.endlessText.textContent = 'Fresh generated boards forever, bigger and trickier as you go. ' +
      'Every board is computer-checked with a true par.' +
      (eb.score ? ' Best run: ' + eb.score + ' pts · board ' + eb.boards + '.' : '');
    ui.record.textContent = 'Levels reached ' + Math.min(unlocked(), LEVELS.length) + ' / ' + LEVELS.length +
      ' · completed ' + done + ' · ★ ' + totalStars() + ' / ' + LEVELS.length * 3 +
      (eb.score ? ' · ∞ best ' + eb.score : '');
    buildGrid(cur);
  }
  function buildGrid(cur) {
    var b = bestMap(), un = unlocked();
    ui.levelGrid.innerHTML = '';
    for (var i = 0; i < LEVELS.length; i++) {
      (function (i) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lvl-btn' + (i === cur ? ' current' : '');
        var locked = i >= un;
        btn.disabled = locked;
        var st = b[i] === undefined ? '' : '★'.repeat(starsFor(b[i], LEVELS[i].par)) + '☆'.repeat(3 - starsFor(b[i], LEVELS[i].par));
        btn.innerHTML = locked ? '🔒<small>locked</small>' : (i + 1) + '<small>' + (st || 'par ' + LEVELS[i].par) + '</small>';
        btn.setAttribute('aria-label', locked ? 'Level ' + (i + 1) + ' locked'
          : 'Play level ' + (i + 1) + (b[i] === undefined ? ', best possible ' + LEVELS[i].par + ' moves'
            : ', your best ' + b[i] + ' moves, ' + starsFor(b[i], LEVELS[i].par) + ' stars'));
        btn.addEventListener('click', function () { Snd.init(); startLevel(i, true); });
        ui.levelGrid.appendChild(btn);
      })(i);
    }
  }
  function toMenu() {
    state = 'menu';
    saveProgress();
    setPlayingUI(false);
    ui.msg.classList.add('hidden');
    refreshMenu();
    ui.start.classList.remove('hidden');
    load(clamp(+store.get('cur', 0) || 0, 0, LEVELS.length - 1));
    if (G) G.intro = 0;
  }
  function startLevel(i, countPlayed) {
    Snd.init();
    load(i);
    store.set('cur', G.idx);
    if (countPlayed) store.set('played', (+store.get('played', 0) || 0) + 1);
    state = 'playing';
    ui.start.classList.add('hidden');
    hidePanel();
    setPlayingUI(true);
    syncHud();
    announce('Level ' + (G.idx + 1) + '. Best possible ' + G.par + ' moves. Roll the block upright into the hole.');
    if (G.idx === 0 && G.moves === 0) showMsg('Roll the block upright into the hole · avoid standing on ✕ tiles', 3.2);
  }
  function continueGame() {
    var sv = readSave();
    if (!sv) return;
    startLevel(sv.idx, true);
    G.s = sv.s.slice();
    G.moves = sv.moves | 0;
    G.hist = Array.isArray(sv.hist) ? sv.hist.filter(function (h) { return Array.isArray(h) && h.length === 3; }) : [];
    G.intro = 0;
    syncHud();
    showMsg('Continued level ' + (G.idx + 1) + ' at ' + G.moves + ' moves.', 2);
  }
  function startEndlessBoard(board, runSeed, score, restore) {
    Snd.init();
    loadEndless(board, runSeed, score);
    if (restore && Array.isArray(restore.s) && restore.s.length === 3) {
      G.s = restore.s.slice();
      G.moves = restore.moves | 0;
      G.hist = Array.isArray(restore.hist)
        ? restore.hist.filter(function (h) { return Array.isArray(h) && h.length === 3; }) : [];
      G.intro = 0;
    }
    state = 'playing';
    ui.start.classList.add('hidden');
    hidePanel();
    setPlayingUI(true);
    saveProgress();
    syncHud();
    announce('Endless board ' + board + '. Par ' + G.par + ' moves. Score ' + G.score +
      '. Roll the block upright into the hole.');
    if (board === 1 && G.moves === 0)
      showMsg('Endless ∞ · fresh boards forever · par ' + G.par, 3);
  }
  function startEndless(fresh) {
    var sv = fresh ? null : readEndlessSave();
    if (sv) { startEndlessBoard(sv.board, sv.runSeed, sv.score || 0, sv); return; }
    var runSeed = (Date.now() ^ Math.floor(Math.random() * 4294967296)) >>> 0;
    startEndlessBoard(1, runSeed, 0, null);
  }
  function pause() {
    if (state !== 'playing') return;
    state = 'paused';
    saveProgress();
    if (G.endless) {
      var eb = endlessBest();
      showPanel({
        eyebrow: 'PAUSED · ENDLESS ∞',
        name: 'Board ' + G.board,
        text: G.moves + ' moves so far · par ' + G.par + ' · score ' + G.score +
          (eb.score ? ' · best run ' + eb.score : '') +
          '. Orange ✕ tiles crack under a standing block — cross them lying down.',
        stats: [
          { b: G.moves, s: 'Moves' },
          { b: G.par, s: 'Par' },
          { b: G.score, s: 'Score' }
        ],
        primary: 'Resume', secondary: 'Restart board', tertiary: 'Main menu'
      });
    } else {
      showPanel({
        eyebrow: 'PAUSED',
        name: 'Level ' + (G.idx + 1),
        text: G.moves + ' moves so far · best possible ' + G.par +
          '. Orange ✕ tiles crack under a standing block — cross them lying down.',
        stats: [
          { b: G.moves, s: 'Moves' },
          { b: G.par, s: 'Best possible' },
          { b: '★ ' + totalStars(), s: 'Total stars' }
        ],
        primary: 'Resume', secondary: 'Restart level', tertiary: 'Main menu'
      });
    }
    ui.ovPrimary.onclick = function () { hidePanel(); state = 'playing'; };
    ui.ovSecondary.onclick = function () { hidePanel(); state = 'playing'; restart(); };
    ui.ovTertiary.onclick = function () { hidePanel(); toMenu(); };
  }

  /* Input */
  function dirFrom(dx, dy) {
    var gx = (dx / geo.s + 2 * dy / geo.s) / 2;
    var gy = (2 * dy / geo.s - dx / geo.s) / 2;
    return Math.abs(gx) > Math.abs(gy) ? (gx > 0 ? 'R' : 'L') : (gy > 0 ? 'D' : 'U');
  }
  var swipe = null;
  canvas.addEventListener('pointerdown', function (e) {
    Snd.init();
    if (state !== 'playing') return;
    swipe = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointerup', function (e) {
    if (!swipe || state !== 'playing' || !G) { swipe = null; return; }
    var dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    swipe = null;
    if (Math.hypot(dx, dy) > 18) { tryMove(dirFrom(dx, dy)); return; }
    var cs = cells(G.s);
    var mx = cs.reduce(function (a, c) { return a + c[0] + 0.5; }, 0) / cs.length;
    var my = cs.reduce(function (a, c) { return a + c[1] + 0.5; }, 0) / cs.length;
    var c = P(mx, my, 0.5);
    var tx = e.clientX - c.x, ty = e.clientY - c.y;
    if (Math.hypot(tx, ty) < geo.s * 0.35) { showMsg('Tap beside the block, or swipe to roll.', 1.6); Snd.bump(); return; }
    tryMove(dirFrom(tx, ty));
  });
  canvas.addEventListener('pointercancel', function () { swipe = null; });
  [['pad-l', 'L'], ['pad-u', 'U'], ['pad-d', 'D'], ['pad-r', 'R']].forEach(function (pair) {
    var el = $(pair[0]);
    el.addEventListener('pointerdown', function (e) { e.preventDefault(); Snd.init(); tryMove(pair[1]); });
    el.addEventListener('click', function (e) { e.preventDefault(); });
  });
  document.addEventListener('keydown', function (e) {
    if (e.repeat && !/Arrow|Key[WASD]/.test(e.code)) return;
    var d = { ArrowLeft: 'L', ArrowRight: 'R', ArrowUp: 'U', ArrowDown: 'D',
              KeyA: 'L', KeyD: 'R', KeyW: 'U', KeyS: 'D' }[e.code];
    if (d && state === 'playing') { e.preventDefault(); Snd.init(); tryMove(d); return; }
    if (e.code === 'KeyZ' || e.code === 'Backspace') { if (state === 'playing') { e.preventDefault(); undo(); } }
    else if (e.code === 'KeyH') { if (state === 'playing') hint(); }
    else if (e.code === 'KeyR') { if (state === 'playing') restart(); }
    else if (e.code === 'Escape' || e.code === 'KeyP') {
      if (e.code === 'Escape' && fsElement()) return; /* Esc exits fullscreen, no pause */
      if (state === 'playing') pause();
      else if (state === 'paused') { hidePanel(); state = 'playing'; }
    }
  });
  /* fullscreen: red button inside the game, also in menu.
     iPhone Safari has no element fullscreen: hidden there.
     If the request is refused (iframe) it hides itself. */
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    var el = document.documentElement;
    return !!((document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
              (el.requestFullscreen || el.webkitRequestFullscreen));
  }
  function syncFs() { ui.btnFs.setAttribute('aria-label', fsElement() ? 'Exit fullscreen' : 'Enter fullscreen'); }
  if (!fsSupported()) ui.btnFs.classList.add('hidden');
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('webkitfullscreenchange', syncFs);
  ui.btnFs.addEventListener('click', function (e) {
    e.currentTarget.blur(); Snd.init();
    try {
      var pr;
      if (fsElement()) pr = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen();
      else {
        var el = document.documentElement;
        pr = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen();
      }
      if (pr && pr.catch) pr.catch(function () { ui.btnFs.classList.add('hidden'); });
    } catch (err) { ui.btnFs.classList.add('hidden'); }
  });
  ui.btnPause.addEventListener('click', pause);
  ui.btnSound.addEventListener('click', function () {
    Snd.init(); Snd.setMuted(!Snd.muted); syncSoundBtn();
    showMsg(Snd.muted ? 'Sound off' : 'Sound on', 1.2);
  });
  ui.btnUndo.addEventListener('click', function () { Snd.init(); undo(); });
  ui.btnHint.addEventListener('click', function () { Snd.init(); hint(); });
  ui.btnRestart.addEventListener('click', function () { Snd.init(); restart(); });
  ui.btnPlay.addEventListener('click', function () {
    startLevel(clamp(+store.get('cur', 0) || 0, 0, LEVELS.length - 1), true);
  });
  ui.btnContinue.addEventListener('click', continueGame);
  ui.btnEndless.addEventListener('click', function () { startEndless(false); });
  ui.btnEndlessNew.addEventListener('click', function () { startEndless(true); });
  ui.btnLevels.addEventListener('click', function () {
    var open = ui.levelGrid.classList.toggle('hidden') === false;
    ui.btnLevels.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) refreshMenu();
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && state === 'playing') pause();
  });
  window.addEventListener('blur', function () { if (state === 'playing') pause(); });
  window.addEventListener('resize', function () { syncHud(); draw(); });

  /* Screenshot/test arrangements: deterministic solver-prefix scenes. */
  function arrange(n) {
    var scenes = [
      { idx: 10, steps: 4 },   // fragile tiles, light
      { idx: 16, steps: 7 },   // taller board, dark
      { idx: 35, steps: 12 }   // biggest board, dark
    ];
    var sc = scenes[n] || scenes[0];
    startLevel(sc.idx, false);
    G.intro = 0;
    for (var i = 0; i < sc.steps; i++) {
      var path = solve();
      if (!path || !path.length) break;
      G.hist.push(G.s.slice());
      G.s = next(G.s, path[0]);
      G.moves++;
    }
    ui.msg.classList.add('hidden'); msgT = 0;
    saveProgress(); syncHud(); draw();
  }

  var last = 0;
  function frame(ts) {
    var dt = Math.min(0.05, last ? (ts - last) / 1000 : 0.016);
    last = ts;
    if (state !== 'paused') time += dt;
    if (msgT > 0) { msgT -= dt; if (msgT <= 0) ui.msg.classList.add('hidden'); }
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  syncSoundBtn();
  toMenu();
  requestAnimationFrame(frame);

  window.__rollBlock = {
    state: function () {
      return {
        state: state,
        idx: G ? G.idx : -1, endless: !!(G && G.endless),
        board: G && G.endless ? G.board : 0, score: G && G.endless ? G.score : 0,
        s: G ? G.s.slice() : null,
        moves: G ? G.moves : 0, hist: G ? G.hist.length : 0,
        anim: !!(G && G.anim), fall: !!(G && G.fall), won: !!(G && G.won),
        hint: hintDir, queued: queued,
        par: G ? G.par : 0,
        endlessBest: endlessBest(), endlessSave: readEndlessSave(),
        best: bestMap(), max: +store.get('max', 0) || 0,
        cur: +store.get('cur', 0) || 0, played: +store.get('played', 0) || 0,
        stars: totalStars(), save: readSave()
      };
    },
    startLevel: startLevel,
    startEndless: startEndless,
    genEndless: genEndless,
    arrange: arrange,
    solve: solve,
    tryMove: tryMove,
    undo: undo,
    hint: hint,
    restart: restart,
    pause: pause,
    levels: LEVELS.length
  };
})();
