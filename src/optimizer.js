/* ---------- Guillotine cutting optimizer ---------- */
const EPS = 1e-6;

function packSheet(items, SW, SH, k, rot, fit, split) {
  let free = [{ x: 0, y: 0, w: SW, h: SH }];
  const placed = [], rest = [];
  let cuts = 0, cutLen = 0;
  for (const it of items) {
    let best = null, b1 = Infinity, b2 = Infinity;
    for (let i = 0; i < free.length; i++) {
      const f = free[i];
      const nO = rot && Math.abs(it.w - it.h) > EPS ? 2 : 1;
      for (let o = 0; o < nO; o++) {
        const w = o ? it.h : it.w, h = o ? it.w : it.h;
        if (w > f.w + EPS || h > f.h + EPS) continue;
        const dw = f.w - w, dh = f.h - h;
        let s1, s2;
        if (fit === 0) { s1 = f.w * f.h - w * h; s2 = Math.min(dw, dh); }
        else if (fit === 1) { s1 = Math.min(dw, dh); s2 = Math.max(dw, dh); }
        else if (fit === 2) { s1 = Math.max(dw, dh); s2 = Math.min(dw, dh); }
        else { s1 = f.y; s2 = f.x; }
        if (s1 < b1 - EPS || (Math.abs(s1 - b1) <= EPS && s2 < b2 - EPS)) { b1 = s1; b2 = s2; best = { i, w, h, o }; }
      }
    }
    if (!best) { rest.push(it); continue; }
    const f = free[best.i], w = best.w, h = best.h;
    placed.push({ t: it.t, x: f.x, y: f.y, w, h, r: best.o });
    const dw = f.w - w, dh = f.h - h;
    let horiz;
    switch (split) {
      case 0: horiz = dw <= dh; break;                 // shorter leftover axis
      case 1: horiz = dw > dh; break;                  // longer leftover axis
      case 2: horiz = w * dh > dw * h; break;          // minimize area
      case 3: horiz = w * dh <= dw * h; break;         // maximize area
      case 4: horiz = f.w <= f.h; break;               // shorter axis
      default: horiz = f.w > f.h;                      // longer axis
    }
    let bottom, right;
    if (horiz) {
      bottom = { x: f.x, y: f.y + h + k, w: f.w, h: dh - k };
      right = { x: f.x + w + k, y: f.y, w: dw - k, h: h };
      if (dh > EPS) { cuts++; cutLen += f.w; }
      if (dw > EPS) { cuts++; cutLen += h; }
    } else {
      right = { x: f.x + w + k, y: f.y, w: dw - k, h: f.h };
      bottom = { x: f.x, y: f.y + h + k, w: w, h: dh - k };
      if (dw > EPS) { cuts++; cutLen += f.h; }
      if (dh > EPS) { cuts++; cutLen += w; }
    }
    free.splice(best.i, 1);
    if (bottom.w > EPS && bottom.h > EPS) free.push(bottom);
    if (right.w > EPS && right.h > EPS) free.push(right);
  }
  return { placed, rest, free, cuts, cutLen };
}

function solveOnce(items, stocks, opt, fit, split) {
  let rem = items;
  const left = stocks.map(s => s.qty);
  const sheets = [];
  while (rem.length) {
    let best = null;
    for (let si = 0; si < stocks.length; si++) {
      if (left[si] <= 0) continue;
      const s = stocks[si];
      const r = packSheet(rem, s.uw, s.uh, opt.kerf, opt.rot, fit, split);
      if (!r.placed.length) continue;
      let used = 0; for (const p of r.placed) used += p.w * p.h;
      const u = used / (s.SW * s.SH), pri = s.pri || 0;
      if (!best || pri < best.pri || (pri === best.pri && u > best.u + 1e-9)) best = Object.assign(r, { si, u, used, pri });
    }
    if (!best) break;
    sheets.push(best); left[best.si]--; rem = best.rest;
  }
  return Object.assign(metrics(sheets, stocks), { sheets, unplaced: rem, fit, split });
}

function metrics(sheets, stocks) {
  let area = 0, newArea = 0, conc = 0, cuts = 0, bigOff = 0;
  for (const sh of sheets) {
    const s = stocks[sh.si], a = s.SW * s.SH;
    area += a; if ((s.pri || 0) >= 1) newArea += a;
    conc += sh.u * sh.u; cuts += sh.cuts;
    for (const f of sh.free) if (f.w * f.h > bigOff) bigOff = f.w * f.h;
  }
  return { area, newArea, conc, cuts, bigOff };
}
let CMP_MODE = 'waste';
function isBetter(a, b) {
  if (!b) return true;
  if (a.unplaced.length !== b.unplaced.length) return a.unplaced.length < b.unplaced.length;
  if (Math.abs(a.newArea - b.newArea) > 1e-6) return a.newArea < b.newArea;
  if (Math.abs(a.area - b.area) > 1e-6) return a.area < b.area;
  if (CMP_MODE === 'cuts') { if (a.cuts !== b.cuts) return a.cuts < b.cuts; return a.conc > b.conc + 1e-9; }
  if (CMP_MODE === 'offcut') { if (Math.abs(a.bigOff - b.bigOff) > 1e-6) return a.bigOff > b.bigOff; return a.conc > b.conc + 1e-9; }
  if (Math.abs(a.conc - b.conc) > 1e-9) return a.conc > b.conc;
  return a.cuts < b.cuts;
}

const SORTS = [
  (a, b) => b.w * b.h - a.w * a.h || Math.max(b.w, b.h) - Math.max(a.w, a.h),
  (a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || Math.min(b.w, b.h) - Math.min(a.w, a.h),
  (a, b) => Math.min(b.w, b.h) - Math.min(a.w, a.h) || Math.max(b.w, b.h) - Math.max(a.w, a.h),
  (a, b) => (b.w + b.h) - (a.w + a.h) || b.w * b.h - a.w * a.h,
  (a, b) => b.w - a.w || b.h - a.h,
  (a, b) => b.h - a.h || b.w - a.w,
];

function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }

/* items: [{t,w,h}], stocks: [{si, SW, SH, uw, uh, qty}] */
function optimize(items, stocks, opt, iters) {
  let best = null, bestOrder = null;
  for (const sf of SORTS) {
    const order = items.slice().sort((a, b) => sf(a, b) || a.t - b.t);
    for (let fit = 0; fit < 4; fit++) for (let split = 0; split < 6; split++) {
      const r = solveOnce(order, stocks, opt, fit, split);
      if (isBetter(r, best)) { best = r; bestOrder = order; }
    }
  }
  // local search: swap items of different types in best order
  const rand = rng(12345 + items.length * 7);
  let cur = bestOrder;
  for (let n = 0; n < (iters || 0) && items.length > 1; n++) {
    const o = cur.slice();
    const swaps = 1 + Math.floor(rand() * 3);
    for (let s = 0; s < swaps; s++) {
      const i = Math.floor(rand() * o.length), j = Math.floor(rand() * o.length);
      const tmp = o[i]; o[i] = o[j]; o[j] = tmp;
    }
    const fit = rand() < 0.5 ? best.fit : Math.floor(rand() * 4);
    const split = rand() < 0.5 ? best.split : Math.floor(rand() * 6);
    const r = solveOnce(o, stocks, opt, fit, split);
    if (isBetter(r, best)) { best = r; cur = o; }
  }
  return best;
}

if (typeof module !== 'undefined') module.exports = { optimize, packSheet, solveOnce };

/* ---------- Strip (shelf) packer with knapsack per strip — produces glass-friendly rows ---------- */
function stripPack(cnt, types, W, H, k, rot, sc) {
  const T = types.length;
  const cells = Math.floor((W + k) * sc + 1e-6);
  function bestStrip(h, c) {
    const opts = [];
    for (let t = 0; t < T; t++) {
      if (!c[t]) continue;
      const tw = types[t].w, th = types[t].h, area = tw * th;
      const ors = rot && Math.abs(tw - th) > EPS ? [0, 1] : [0];
      for (const o of ors) {
        const wi = o ? th : tw, hi = o ? tw : th;
        if (hi > h + EPS || wi > W + EPS) continue;
        const n = Math.max(1, Math.floor((h + k) / (hi + k) + 1e-9));
        const colW = Math.max(1, Math.ceil((wi + k) * sc - 1e-6));
        const maxCols = Math.floor(cells / colW);
        const maxJ = Math.min(c[t], maxCols * n);
        for (let j = 1; j <= maxJ; j++) opts.push({ t, j, c: Math.ceil(j / n) * colW, o, n, wi, hi, v: j * area });
      }
    }
    if (!opts.length) return null;
    // multiple-choice knapsack: one option per type
    const byT = [];
    for (const op of opts) (byT[op.t] = byT[op.t] || []).push(op);
    const groups = byT.filter(Boolean);
    let dp = new Float64Array(cells + 1);
    const chs = [];
    for (const g of groups) {
      const nd = dp.slice(), ch = new Int32Array(cells + 1);
      for (let q = 0; q < g.length; q++) {
        const op = g[q];
        for (let x = op.c; x <= cells; x++) {
          const v = dp[x - op.c] + op.v;
          if (v > nd[x] + 1e-9) { nd[x] = v; ch[x] = q + 1; }
        }
      }
      dp = nd; chs.push(ch);
    }
    let x = cells; const picks = [];
    for (let gi = groups.length - 1; gi >= 0; gi--) {
      const q = chs[gi][x];
      if (q) { const op = groups[gi][q - 1]; picks.push(op); x -= op.c; }
    }
    if (!picks.length) return null;
    picks.reverse();
    return { value: dp[cells], picks, h };
  }
  function heights(c, remH) {
    const s = new Set();
    for (let t = 0; t < T; t++) {
      if (!c[t]) continue;
      if (types[t].h <= remH + EPS && types[t].w <= W + EPS) s.add(types[t].h);
      if (rot && types[t].w <= remH + EPS && types[t].h <= W + EPS) s.add(types[t].w);
    }
    return [...s];
  }
  function use(c, st) { const n = c.slice(); for (const p of st.picks) n[p.t] -= p.j; return n; }
  function greedy(c, y) { // returns {strips,value}
    const strips = []; let value = 0;
    while (true) {
      const remH = H - y; if (remH <= EPS) break;
      let best = null, br = -1;
      for (const h of heights(c, remH)) {
        const s = bestStrip(h, c); if (!s) continue;
        const r = s.value / (h * W);
        if (r > br + 1e-9 || (Math.abs(r - br) <= 1e-9 && s.value > best.value)) { br = r; best = s; }
      }
      if (!best) break;
      strips.push(best); value += best.value; c = use(c, best); y += best.h + k;
    }
    return { strips, value };
  }
  // look-ahead on first strip
  let bestPlan = greedy(cnt.slice(), 0);
  for (const h of heights(cnt, H)) {
    const s = bestStrip(h, cnt); if (!s) continue;
    const rest = greedy(use(cnt, s), h + k);
    const v = s.value + rest.value;
    if (v > bestPlan.value + 1e-9) bestPlan = { strips: [s].concat(rest.strips), value: v };
  }
  // build placements
  const placed = [], free = []; let cuts = 0, cutLen = 0, y = 0;
  const used = cnt.map(() => 0);
  bestPlan.strips.forEach((s) => {
    const h = s.h;
    if (y + h < H - EPS) { cuts++; cutLen += W; }
    let x = 0;
    for (const p of s.picks) {
      let left = p.j;
      const cols = Math.ceil(p.j / p.n);
      for (let ci = 0; ci < cols; ci++) {
        const m = Math.min(p.n, left); left -= m;
        if (x + p.wi < W - EPS) { cuts++; cutLen += h; }
        for (let i = 0; i < m; i++) {
          const yy = y + i * (p.hi + k);
          placed.push({ t: p.t, x, y: yy, w: p.wi, h: p.hi, r: p.o });
          if (yy + p.hi < y + h - EPS) { cuts++; cutLen += p.wi; }
        }
        const y0 = y + m * (p.hi + k);
        if (y + h - y0 > EPS) free.push({ x, y: y0, w: p.wi, h: y + h - y0 });
        used[p.t] += m;
        x += p.wi + k;
      }
    }
    if (W - x > EPS) free.push({ x, y, w: W - x, h });
    y += h + k;
  });
  if (H - y > EPS) free.push({ x: 0, y, w: W, h: H - y });
  return { placed, free, cuts, cutLen, used };
}

function transposeRes(r) {
  const tr = (q) => Object.assign({}, q, { x: q.y, y: q.x, w: q.h, h: q.w });
  return Object.assign({}, r, { placed: r.placed.map(p => Object.assign(tr(p), { r: p.r ? 0 : 1 })), free: r.free.map(tr) });
}

function scaleFor(vals) {
  for (const f of [1, 2, 4, 5, 10, 20]) if (vals.every(v => Math.abs(v * f - Math.round(v * f)) < 1e-6)) return f;
  return 10;
}

/* Greedy sheet-by-sheet: each new sheet gets the fullest layout any method can find */
function solveGreedy(types, counts, stocks, opt) {
  let cnt = counts.slice();
  const left = stocks.map(s => s.qty);
  const sheets = [];
  const vals = [opt.kerf]; types.forEach(t => vals.push(t.w, t.h)); stocks.forEach(s => vals.push(s.uw, s.uh));
  const sc = scaleFor(vals);
  const total = () => cnt.reduce((a, b) => a + b, 0);
  while (total() > 0) {
    let best = null;
    for (let si = 0; si < stocks.length; si++) {
      if (left[si] <= 0) continue;
      const s = stocks[si];
      const cands = [];
      const scA = Math.min(sc, 2500 / (s.uw + opt.kerf)), scB = Math.min(sc, 2500 / (s.uh + opt.kerf));
      cands.push(stripPack(cnt, types, s.uw, s.uh, opt.kerf, opt.rot, scA));
      const tt = types.map(t => ({ w: t.h, h: t.w }));
      cands.push(transposeRes(stripPack(cnt, tt, s.uh, s.uw, opt.kerf, opt.rot, scB)));
      // guillotine heuristics
      const items = []; cnt.forEach((n, t) => { for (let i = 0; i < n; i++) items.push({ t, w: types[t].w, h: types[t].h }); });
      const light = (s.pri || 0) < 1;
      for (const sf of (light ? SORTS.slice(0, 2) : SORTS)) {
        const order = items.slice().sort((a, b) => sf(a, b) || a.t - b.t);
        for (let fit = 0; fit < 4; fit++) for (let split = 0; split < 6; split += (light ? 3 : 1)) {
          const r = packSheet(order, s.uw, s.uh, opt.kerf, opt.rot, fit, split);
          r.used = cnt.map(() => 0); r.placed.forEach(p => r.used[p.t]++);
          cands.push(r);
        }
      }
      for (const r of cands) {
        if (!r.placed.length) continue;
        let a = 0; for (const p of r.placed) a += p.w * p.h;
        const u = a / (s.SW * s.SH), pri = s.pri || 0;
        const key = CMP_MODE === 'cuts' ? u - r.cuts * 0.002 : u;
        if (!best || pri < best.pri || (pri === best.pri && (key > best.key + 1e-9 || (Math.abs(key - best.key) <= 1e-9 && r.cuts < best.cuts)))) best = Object.assign({}, r, { si, u, used: r.used, pri, key });
      }
    }
    if (!best) break;
    cnt = cnt.map((n, t) => n - best.used[t]);
    sheets.push(best); left[best.si]--;
  }
  const unplaced = []; cnt.forEach((n, t) => { for (let i = 0; i < n; i++) unplaced.push({ t, w: types[t].w, h: types[t].h }); });
  return Object.assign(metrics(sheets, stocks), { sheets, unplaced });
}

/* merge touching free rectangles (gap up to kerf) into bigger usable offcuts */
function mergeFree(free, k) {
  let r = free.map(f => Object.assign({}, f)), changed = true;
  const near = (a, b) => Math.abs(a - b) <= k + 1e-6;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < r.length; i++) for (let j = 0; j < r.length; j++) {
      if (i === j) continue; const a = r[i], b = r[j];
      if (Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.w - b.w) < 1e-6 && b.y >= a.y + a.h - 1e-6 && near(b.y, a.y + a.h)) { a.h = b.y + b.h - a.y; r.splice(j, 1); changed = true; break outer; }
      if (Math.abs(a.y - b.y) < 1e-6 && Math.abs(a.h - b.h) < 1e-6 && b.x >= a.x + a.w - 1e-6 && near(b.x, a.x + a.w)) { a.w = b.x + b.w - a.x; r.splice(j, 1); changed = true; break outer; }
    }
  }
  return r;
}

function optimizeAll(types, counts, stocks, opt, iters, mode) {
  CMP_MODE = mode || 'waste';
  const items = []; counts.forEach((n, t) => { for (let i = 0; i < n; i++) items.push({ t, w: types[t].w, h: types[t].h }); });
  const a = optimize(items, stocks, opt, iters);
  const b = solveGreedy(types, counts, stocks, opt);
  return isBetter(b, a) ? b : a;
}
if (typeof module !== 'undefined') { module.exports.optimizeAll = optimizeAll; module.exports.mergeFree = mergeFree; }

