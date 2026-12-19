/* ---------- App v4 (per-person cloud data + admin) ---------- */
(function () {
  'use strict';
  const EMBED = JSON.parse(document.getElementById('state').textContent);
  const LOCAL_KEY = 'glasscut-local-v4', UI_KEY = 'glasscut-ui-v4';
  const APP_VERSION = 6;
  const SID = Math.random().toString(36).slice(2, 10);
  let updateInfo = null, metaUnsub = null;
  const SNAP_SLOTS = 8, SNAP_EVERY = 60 * 60 * 1000;
  const COLORS = ['#f4b6c2', '#a8d8d0', '#c9b8e8', '#f7d794', '#a7c7f2', '#f5b895', '#b8e0a8', '#e8b8d8', '#9fd3e6', '#e6d3a8', '#c2c2f0', '#f0c2a8'];
  const UNITS = { mm: 1, cm: 10, m: 1000, in: 25.4 };
  const UNIT_LABEL = { mm: 'mm', cm: 'cm', m: 'm', in: 'inch' };
  const CURR = {
    IDR: { loc: 'id-ID', dec: 0, label: 'IDR — Rupiah (Rp)' }, TWD: { loc: 'en-US', dec: 0, label: 'TWD — NT$' },
    USD: { loc: 'en-US', dec: 2, label: 'USD — $' }, SGD: { loc: 'en-SG', dec: 2, label: 'SGD — S$' },
    MYR: { loc: 'ms-MY', dec: 2, label: 'MYR — RM' }, JPY: { loc: 'ja-JP', dec: 0, label: 'JPY — ¥' }
  };
  const MODE_INFO = {
    waste: { icon: '♻', label: 'Least waste', desc: 'Fewest sheets, offcuts kept together' },
    cuts: { icon: '✂', label: 'Fewer cuts', desc: 'Faster to cut, same glass where possible' },
    offcut: { icon: '▣', label: 'Biggest leftover', desc: 'Leaves the largest reusable piece' },
    left: { icon: '↺', label: 'Use leftovers first', desc: 'Uses your stored offcuts before new sheets' },
    newonly: { icon: '✦', label: 'New glass only', desc: 'Ignores leftovers — for comparison' }
  };

  let S = null;
  // mode: 'loading' | 'cloud' | 'local'
  let mode = 'loading', localWhy = '', dirty = false, writing = false, writeAgain = false, saveErr = '', saveT = null;
  let db = null, usr = null, myId = null, isOwner = false, wsId = null, wsName = '', unsubWs = null, pendingRemote = null, lastWriteAt = 0;
  let snapIndex = null;
  let ui = { tab: 'order', openLine: null, openLeft: null, admin: null };
  let OPT = null, zoom = 2, busy = false;
  const readOnly = false;

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function uid() { return Math.random().toString(36).slice(2, 9); }
  function num(v) { if (typeof v === 'number') return isFinite(v) ? v : 0; const n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : 0; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function today() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function when(ms) { if (!ms) return '—'; const d = new Date(ms); return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); }
  const $ = (q) => document.querySelector(q);
  try { const u = JSON.parse(localStorage.getItem(UI_KEY) || 'null'); if (u && u.tab) ui.tab = u.tab; } catch (e) { }

  function normalize(st) {
    st = st && typeof st === 'object' ? st : cleanTemplate();
    st.settings = Object.assign({ currency: 'IDR', unit: 'cm', kerf: 0, trim: 0, rotate: true, minKeep: 100, round: 50 }, st.settings || {});
    st.glass = st.glass || []; st.products = st.products || []; st.sales = st.sales || []; st.leftovers = st.leftovers || [];
    st.order = Object.assign({ client: '', date: '', note: '', other: 0, priceBy: 'pc', lines: [], useLeft: false, skipLeft: {} }, st.order || {});
    st.order.skipLeft = st.order.skipLeft || {};
    st.order.lines.forEach(l => { if (l.auto === undefined) l.auto = !(num(l.price) > 0); });
    st.glass.forEach(g => {
      if (!g.costBy) g.costBy = num(g.cost) > 0 ? 'sheet' : 'm2';
      if (!g.sellBy) g.sellBy = g.sellMode === 'markup' ? 'markup' : (num(g.sellM2) > 0 ? 'price' : 'markup');
      delete g.sellMode;
    });
    if (!st.order.lines.length) st.order.lines.push({ id: uid(), name: '', type: (st.glass[0] && st.glass[0].type) || '', l: '', w: '', qty: 1, price: '', auto: true });
    delete st.rev; delete st.v;
    return st;
  }
  function cleanTemplate() {
    return { settings: { currency: 'IDR', unit: 'cm', kerf: 0, trim: 0, rotate: true, minKeep: 100, round: 50 },
      glass: [{ id: uid(), type: '5mm Clear', l: 2440, w: 1220, cost: '', costM2: '', costBy: 'm2', onHand: '', sellBy: 'markup', sellM2: '', markup: '' }],
      products: [], leftovers: [], sales: [], order: { client: '', date: '', note: '', other: 0, priceBy: 'pc', useLeft: false, skipLeft: {}, lines: [] } };
  }
  function starter() { return isOwner ? clone(EMBED) : cleanTemplate(); }
  function loadState(st) {
    S = normalize(st); OPT = null; ui.openLeft = null;
    ui.openLine = (S.order.lines.length === 1 && !(num(S.order.lines[0].l) > 0)) ? S.order.lines[0].id : null;
  }

  function blankLine() { return { id: uid(), name: '', type: (S.glass && S.glass[0] && S.glass[0].type) || '', l: '', w: '', qty: 1, price: '', auto: true }; }
  function saveUi() { try { localStorage.setItem(UI_KEY, JSON.stringify({ tab: ui.tab })); } catch (e) { } }
  function writeLocal() { try { localStorage.setItem(LOCAL_KEY, JSON.stringify({ state: S, at: Date.now() })); } catch (e) { } }
  function markDirty() {
    if (mode === 'local') { writeLocal(); dirty = false; renderSave(); return; }
    if (mode !== 'cloud') return;
    dirty = true; saveErr = ''; renderSave();
    clearTimeout(saveT); saveT = setTimeout(flush, 1200);
  }
  function save() { clearTimeout(saveT); return flush(); }

  async function flush() {
    if (mode !== 'cloud' || !dirty) return;
    if (writing) { writeAgain = true; return; }
    writing = true; dirty = false; renderSave();
    const body = { state: clone(S), at: Date.now(), sid: SID, by: myId };
    const size = JSON.stringify(body).length;
    try {
      if (size > 250000) throw { code: 'too_big' };
      await db.doc('ws/' + wsId).set(body);
      lastWriteAt = body.at;
      if (size > 200000) toast('Your data is getting large — copy your sales to Excel and clear old ones soon');
      maybeSnapshot(false).catch(() => { });
    } catch (e) {
      const code = (e && e.code) || 'unavailable';
      if (code === 'unavailable' && !flush._retried) { flush._retried = true; dirty = true; writing = false; setTimeout(() => { flush(); }, 800 + Math.random() * 800); return; }
      if (code === 'invalid_argument' && wsId === myId) { goLocal('noaccess'); writing = false; return; }
      saveErr = code === 'too_big' ? 'Data too large to save' : code === 'quota_exceeded' ? 'Storage full' : code === 'revoked' ? 'Access removed' : 'Not saved — will retry';
      dirty = true;
      if (code === 'unavailable') setTimeout(() => { if (dirty) flush(); }, 15000);
    }
    flush._retried = false;
    writing = false; renderSave();
    if (writeAgain || (dirty && !saveErr)) { writeAgain = false; flush(); }
  }

  // ---- backups: up to 8 snapshots, at most one per hour ----
  async function loadSnapIndex(id) {
    try { const s = await db.doc('bk/' + id).get(); return s.exists ? (s.data().list || []).slice() : []; } catch (e) { return []; }
  }
  async function maybeSnapshot(force) {
    if (mode !== 'cloud') return;
    const id = wsId;
    if (!snapIndex || snapIndex.id !== id) snapIndex = { id, list: await loadSnapIndex(id) };
    const list = snapIndex.list, newest = list.reduce((a, x) => Math.max(a, x.at || 0), 0);
    if (!force && Date.now() - newest < SNAP_EVERY) return;
    let slot = 0;
    if (list.length < SNAP_SLOTS) { for (let k = 0; k < SNAP_SLOTS; k++) if (!list.some(x => x.slot === k)) { slot = k; break; } }
    else slot = list.slice().sort((a, b) => a.at - b.at)[0].slot;
    const at = Date.now();
    await db.doc('bk/' + id + '/snaps/s' + slot).set({ state: clone(S), at });
    const entry = { slot, at, sales: S.sales.length, lines: S.order.lines.filter(lineOk).length, leftovers: S.leftovers.length, glass: S.glass.length };
    snapIndex.list = list.filter(x => x.slot !== slot).concat([entry]);
    await db.doc('bk/' + id).set({ list: snapIndex.list });
  }

  // ---- workspaces ----
  function goLocal(why) {
    if (unsubWs) { unsubWs(); unsubWs = null; }
    const wasCloud = mode === 'cloud' && S;
    mode = 'local'; localWhy = why; wsId = null;
    if (!wasCloud) {
      let st = null;
      try { const d = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null'); if (d && d.state) st = d.state; } catch (e) { }
      loadState(st || starter());
    }
    writeLocal(); render();
  }

  async function openWs(id, name) {
    const ref = db.doc('ws/' + id);
    const snap = await ref.get();
    let fresh = false;
    if (snap.exists && snap.data() && snap.data().state) { loadState(clone(snap.data().state)); lastWriteAt = snap.data().at || 0; }
    else if (id === myId) {
      // first visit: start from this device's demo data if any, else the template
      let st = null; try { const d = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null'); if (d && d.state) st = d.state; } catch (e) { }
      loadState(st || starter()); fresh = true;
    } else { toast('No data for that person'); return false; }
    if (unsubWs) unsubWs();
    mode = 'cloud'; wsId = id; wsName = name || ''; snapIndex = null; pendingRemote = null; dirty = false; saveErr = '';
    unsubWs = ref.onSnapshot(s => {
      if (!s.exists || s.metadata.hasPendingWrites) return;
      const d = s.data(); if (!d || !d.state || d.sid === SID || (d.at || 0) <= lastWriteAt) return;
      lastWriteAt = d.at;
      if (dirty || writing) return;
      const ae = document.activeElement;
      if (ae && /INPUT|SELECT|TEXTAREA/.test(ae.tagName)) { pendingRemote = d.state; return; }
      loadState(clone(d.state)); render(); toast('Updated from another device');
    }, () => { });
    render();
    if (fresh) { dirty = true; flush(); }
    return true;
  }
  function applyPendingRemote() { if (pendingRemote && !dirty && !writing) { loadState(clone(pendingRemote)); pendingRemote = null; render(); toast('Updated from another device'); } }

  function watchMeta() {
    if (metaUnsub || !db) return;
    try {
      metaUnsub = db.doc('meta/app').onSnapshot(s => {
        if (!s.exists) return; const d = s.data() || {};
        if (num(d.version) > APP_VERSION) { const first = !updateInfo; updateInfo = { version: num(d.version), notes: String(d.notes || '').slice(0, 200) }; renderBanner(); if (first) toast('Update available — tap Refresh'); }
      }, () => { metaUnsub = null; });
    } catch (e) { }
  }
  async function doUpdate() {
    try { if (dirty || writing) { clearTimeout(saveT); await flush(); } } catch (e) { }
    try { localStorage.setItem('glasscut-ver', String(APP_VERSION)); } catch (e) { }
    location.reload();
  }
  function checkJustUpdated() {
    try {
      const seen = num(localStorage.getItem('glasscut-ver'));
      if (seen && seen < APP_VERSION) setTimeout(() => toast('✓ Updated to the latest version'), 600);
      localStorage.setItem('glasscut-ver', String(APP_VERSION));
    } catch (e) { }
  }
  async function boot() {
    renderLoading();
    const c = window.claude;
    if (!c || typeof c.use !== 'function') { goLocal('nocap'); return; }
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; goLocal('timeout'); } }, 10000);
    try {
      const [d, u] = await Promise.all([c.use('db'), c.use('user')]);
      if (done) return;
      if (!d || !u) { done = true; clearTimeout(timer); goLocal('signedout'); return; }
      db = d; usr = u;
      myId = await u.id();
      try { isOwner = !!(await Promise.resolve(u.isOwner())); } catch (e) { isOwner = false; }
      if (!myId) { done = true; clearTimeout(timer); goLocal('signedout'); return; }
      const ok = await openWs(myId);
      done = true; clearTimeout(timer);
      if (ok) watchMeta();
      if (ok && isOwner) loadAdmin().then(() => renderBadges());
      if (!ok) goLocal('error');
    } catch (e) { if (!done) { done = true; clearTimeout(timer); goLocal('error'); } }
  }

  // ---- formatting ----
  function cur() { return CURR[S.settings.currency] || CURR.IDR; }
  function money(n) {
    if (!isFinite(n)) return '—'; const c = cur();
    try { return new Intl.NumberFormat(c.loc, { style: 'currency', currency: S.settings.currency, maximumFractionDigits: c.dec, minimumFractionDigits: 0 }).format(n); }
    catch (e) { return S.settings.currency + ' ' + Math.round(n); }
  }
  function grp(n) { if (n === '' || n == null || !isFinite(+n)) return ''; const c = cur(); return new Intl.NumberFormat(c.loc, { maximumFractionDigits: c.dec === 0 ? 0 : 2 }).format(+n); }
  function seps() { const p = new Intl.NumberFormat(cur().loc).formatToParts(1234567.5); return { g: (p.find(x => x.type === 'group') || {}).value || ',', d: (p.find(x => x.type === 'decimal') || {}).value || '.' }; }
  function parseMoney(s) { s = String(s || '').trim(); if (!s) return ''; const { g, d } = seps(); s = s.split(g).join(''); if (d !== '.') s = s.split(d).join('.'); s = s.replace(/[^\d.\-]/g, ''); const n = parseFloat(s); return isFinite(n) ? n : ''; }
  const F = () => UNITS[S.settings.unit] || 10;
  function toU(mm) { if (mm === '' || mm == null) return ''; const v = num(mm) / F(); return +v.toFixed(S.settings.unit === 'm' ? 4 : S.settings.unit === 'mm' ? 1 : 2); }
  function len(mm) { const v = toU(mm); return v === '' ? '' : String(v); }
  const U = () => UNIT_LABEL[S.settings.unit] || 'cm';
  function size(l, w) { return `${len(l)} × ${len(w)} ${U()}`; }
  function m2(mm2) { return (mm2 / 1e6).toLocaleString(undefined, { maximumFractionDigits: 2 }) + ' m²'; }
  function int(n) { return Math.round(n).toLocaleString(); }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }

  // ---- model helpers ----
  function glassTypes() { const s = []; S.glass.forEach(g => { const t = (g.type || '').trim(); if (t && !s.includes(t)) s.push(t); }); return s; }
  function lineType(ln) { const ts = glassTypes(); return ts.includes(ln.type) ? ln.type : (ts[0] || ''); }
  function lineArea(ln) { return num(ln.l) * num(ln.w); }
  function lineOk(ln) { return num(ln.l) > 0 && num(ln.w) > 0 && Math.floor(num(ln.qty)) > 0; }
  function glassOf(type) { return S.glass.find(g => (g.type || '').trim() === type && num(g.l) > 0 && num(g.w) > 0) || S.glass.find(g => (g.type || '').trim() === type); }
  function sheetM2(g) { return g && num(g.l) > 0 && num(g.w) > 0 ? num(g.l) * num(g.w) / 1e6 : 0; }
  function costM2(g) { if (!g) return 0; if (g.costBy === 'm2') return num(g.costM2); const a = sheetM2(g); return a ? num(g.cost) / a : 0; }
  function costSheet(g) { if (!g) return 0; return g.costBy === 'm2' ? num(g.costM2) * sheetM2(g) : num(g.cost); }
  function sellM2(g) { if (!g) return 0; return g.sellBy === 'markup' ? costM2(g) * (1 + num(g.markup) / 100) : num(g.sellM2); }
  function markupOf(g) { if (g.sellBy === 'markup') return num(g.markup); const c = costM2(g), s2 = num(g.sellM2); return c > 0 && s2 > 0 ? (s2 / c - 1) * 100 : NaN; }
  function roundUp(x) { const r = num(S.settings.round); return r > 0 ? Math.ceil(x / r - 1e-9) * r : Math.round(x * 100) / 100; }
  function isAuto(ln) { return ln.auto !== false; }
  function autoUnit(ln) { const sm = sellM2(glassOf(lineType(ln))); if (!(sm > 0)) return 0; return S.order.priceBy === 'm2' ? sm : (lineArea(ln) > 0 ? roundUp(lineArea(ln) / 1e6 * sm) : 0); }
  function unitPrice(ln) { return isAuto(ln) ? autoUnit(ln) : num(ln.price); }
  function linePrice(ln, q) { const qq = q == null ? Math.floor(num(ln.qty)) : q, u = unitPrice(ln); return S.order.priceBy === 'm2' ? qq * lineArea(ln) / 1e6 * u : qq * u; }
  function priceHelp(ln) {
    const g = glassOf(lineType(ln)), sm = sellM2(g);
    if (!isAuto(ln)) return sm > 0 ? `Manual price · <button class="link" data-act="autoprice" data-v="${esc(ln.id)}">↺ use auto (${money(S.order.priceBy === 'm2' ? sm : autoUnit(ln))})</button>` : 'Manual price';
    if (!(sm > 0)) return `<span class="neg">No order price for ${esc(lineType(ln) || 'this glass')}.</span> <button class="link" data-act="tab" data-v="stock">Set it in Stock ›</button>`;
    if (S.order.priceBy === 'm2') return `<span class="autotag">AUTO</span> order price of ${esc(lineType(ln))}`;
    return `<span class="autotag">AUTO</span> ${money(sm)}/m² × ${(lineArea(ln) / 1e6).toLocaleString(undefined, { maximumFractionDigits: 4 })} m²${num(S.settings.round) > 0 ? ' · rounded up to ' + money(num(S.settings.round)) : ''}`;
  }
  function lineName(ln, i) { return ln.name || ('Item ' + (i + 1)); }
  function colorOf(i) { return COLORS[i % COLORS.length]; }
  function orderTypes() { const t = []; S.order.lines.forEach(l => { if (lineOk(l)) { const x = lineType(l); if (!t.includes(x)) t.push(x); } }); return t; }
  function leftOk(lo) { return num(lo.l) > 0 && num(lo.w) > 0 && Math.floor(num(lo.qty)) > 0; }
  function leftFor(types) { return S.leftovers.filter(lo => leftOk(lo) && types.includes((lo.type || '').trim())); }
  function availLeft() { return leftFor(orderTypes()).filter(lo => !S.order.skipLeft[lo.id]); }
  function orderTotals() { let pcs = 0, area = 0, rev = 0; S.order.lines.forEach(l => { if (!lineOk(l)) return; const q = Math.floor(num(l.qty)); pcs += q; area += q * lineArea(l); rev += linePrice(l, q); }); return { pcs, area, rev }; }

  // ---- optimization ----
  function sigNow() {
    const st = S.settings;
    return JSON.stringify([S.order.lines.filter(lineOk).map(l => [l.id, num(l.l), num(l.w), Math.floor(num(l.qty)), lineType(l)]), S.glass.map(g => [g.type, num(g.l), num(g.w)]),
      num(st.kerf), num(st.trim), !!st.rotate, num(st.minKeep), !!S.order.useLeft, S.order.useLeft ? availLeft().map(x => [x.id, num(x.l), num(x.w), num(x.qty)]) : 0]);
  }
  function isStale() { return !OPT || OPT.sig !== sigNow(); }

  function setupGroups(useLeft) {
    const st = S.settings, rot = !!st.rotate, trim = Math.max(0, num(st.trim));
    const lines = S.order.lines.map((ln, i) => ({ ln, i })).filter(x => lineOk(x.ln));
    const groups = [];
    orderTypes().forEach(type => {
      const ls = lines.filter(x => lineType(x.ln) === type);
      const stocks = [];
      S.glass.forEach((g, gi) => {
        if ((g.type || '').trim() !== type || !(num(g.l) > 0 && num(g.w) > 0)) return;
        let SW = num(g.l), SH = num(g.w); if (rot && SH > SW) { const t = SW; SW = SH; SH = t; }
        const uw = SW - 2 * trim, uh = SH - 2 * trim; if (uw <= 0 || uh <= 0) return;
        stocks.push({ kind: 'new', gi, SW, SH, uw, uh, trim, qty: Infinity, pri: 1, cost: costSheet(g) });
      });
      if (useLeft) availLeft().filter(lo => (lo.type || '').trim() === type).forEach(lo => {
        let SW = num(lo.l), SH = num(lo.w); if (rot && SH > SW) { const t = SW; SW = SH; SH = t; }
        stocks.push({ kind: 'left', lid: lo.id, SW, SH, uw: SW, uh: SH, trim: 0, qty: Math.floor(num(lo.qty)), pri: 0, cost: 0 });
      });
      groups.push({ type, stocks, tps: ls.map(x => ({ w: num(x.ln.l), h: num(x.ln.w) })), counts: ls.map(x => Math.floor(num(x.ln.qty))), lineIdx: ls.map(x => x.i) });
    });
    return groups;
  }

  function runVariant(mode, useLeft, iters) {
    const st = S.settings, rot = !!st.rotate, k = Math.max(0, num(st.kerf)), minKeep = Math.max(0, num(st.minKeep));
    const groups = setupGroups(useLeft);
    groups.forEach(g => {
      if (!g.stocks.some(s => s.kind === 'new') && !g.stocks.length) { g.noStock = true; g.sheets = []; g.unplaced = g.counts.reduce((a, b) => a + b, 0); g.tooBig = []; return; }
      const r = optimizeAll(g.tps, g.counts, g.stocks, { kerf: k, rot }, iters, mode === 'left' || mode === 'newonly' ? 'waste' : mode);
      g.sheets = r.sheets; g.unplaced = r.unplaced.length;
      g.sheets.forEach(sh => { sh.keep = mergeFree(sh.free, k).filter(f => Math.min(f.w, f.h) >= minKeep - 1e-6 && minKeep > 0); });
      g.tooBig = [];
      g.tps.forEach((t, ti) => { if (!g.stocks.some(s => (t.w <= s.uw + 1e-6 && t.h <= s.uh + 1e-6) || (rot && t.h <= s.uw + 1e-6 && t.w <= s.uh + 1e-6))) g.tooBig.push(g.lineIdx[ti]); });
    });
    const sig = groups.map(g => (g.sheets || []).map(sh => sh.si + ':' + sh.placed.map(q => [q.t, q.x.toFixed(1), q.y.toFixed(1), q.w].join(',')).sort().join(';')).join('|')).join('#');
    return { mode, useLeft, groups, sig };
  }

  function runOptimize(deep) {
    const useLeft = !!S.order.useLeft && availLeft().length > 0;
    const it = deep ? 3000 : 150;
    const plan = useLeft ? [['left', true], ['cuts', true], ['offcut', true], ['newonly', false]] : [['waste', false], ['cuts', false], ['offcut', false]];
    const out = [];
    plan.forEach(([m, ul]) => {
      const v = runVariant(m, ul, it);
      const same = out.find(o => o.sig === v.sig);
      if (same) same.also.push(m); else { v.also = []; out.push(v); }
    });
    OPT = { sig: sigNow(), variants: out, sel: 0 };
  }

  function econ(v) {
    const lines = S.order.lines.map((ln, i) => ({ ln, i })).filter(x => lineOk(x.ln));
    let revenue = 0, material = 0, wasteCost = 0, sheetArea = 0, usedArea = 0, pcs = 0, newSheets = 0, leftUsed = 0, unplaced = 0, keepArea = 0, keepN = 0, costMissing = false, priceMissing = false;
    const perLine = {}, need = {}, leftList = {};
    lines.forEach(x => { const q = Math.floor(num(x.ln.qty)); pcs += q; revenue += linePrice(x.ln, q); if (!(unitPrice(x.ln) > 0)) priceMissing = true; perLine[x.i] = { q, area: q * lineArea(x.ln), cost: 0 }; });
    v.groups.forEach(g => {
      unplaced += g.unplaced || 0;
      let gMat = 0, gPanel = 0;
      (g.sheets || []).forEach(sh => {
        const s = g.stocks[sh.si]; let a = 0; sh.placed.forEach(p => a += p.w * p.h);
        sheetArea += s.SW * s.SH; usedArea += a;
        sh.keep.forEach(f => { keepArea += f.w * f.h; keepN++; });
        if (s.kind === 'new') { if (!(s.cost > 0)) costMissing = true; gMat += s.cost; newSheets++; need[s.gi] = (need[s.gi] || 0) + 1; let ka = 0; sh.keep.forEach(f => ka += f.w * f.h); wasteCost += s.cost * Math.max(0, 1 - (a + ka) / (s.SW * s.SH)); }
        else { leftUsed++; leftList[s.lid] = (leftList[s.lid] || 0) + 1; }
      });
      g.lineIdx.forEach(i => gPanel += perLine[i].area);
      g.lineIdx.forEach(i => { perLine[i].cost = gPanel ? gMat * perLine[i].area / gPanel : 0; });
      material += gMat;
    });
    const other = num(S.order.other);
    return { lines, revenue, material, wasteCost, other, profit: revenue - material - other, margin: revenue ? (revenue - material - other) / revenue : NaN,
      sheetArea, usedArea, pcs, newSheets, leftUsed, unplaced, keepArea, keepN, costMissing, priceMissing, perLine, need, leftList,
      cuts: v.groups.reduce((a, g) => a + (g.sheets || []).reduce((b, s) => b + s.cuts, 0), 0) };
  }

  // ---- shell ----
  const ICON = {
    order: '<svg viewBox="0 0 24 24"><path d="M9 4h6M8 3h8v3H8z M6 5H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-1M8 11h8M8 15h5"/></svg>',
    plan: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 12h10M13 5v14M13 9h8"/></svg>',
    stock: '<svg viewBox="0 0 24 24"><path d="M4 8l8-4 8 4-8 4z M4 12l8 4 8-4 M4 16l8 4 8-4"/></svg>',
    sales: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>'
  };
  ICON.chat = '<svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z M8.5 11h.01 M12 11h.01 M15.5 11h.01"/></svg>';
  ICON.admin = '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M9 12l2 2 4-4"/></svg>';
  function tabs() { const t = [['order', 'Order'], ['plan', 'Cut plan'], ['stock', 'Stock'], ['sales', 'Sales']]; if (isOwner && mode === 'cloud') t.push(['admin', 'Admin']); return t; }
  function renderLoading() {
    $('#root').innerHTML = `<div class="loading"><span class="logo big">◧</span><b>Loading your data…</b><small>Glass Cut &amp; Profit</small></div><div id="toast"></div>`;
  }

  function render() {
    $('#root').innerHTML = `
      <header class="top"><div class="brand"><span class="logo">◧</span><div><b>Glass Cut</b><small>& Profit</small></div></div>
        <div class="tright"><div id="savebox"></div><button class="iconbtn" data-act="feedback" aria-label="Feedback">${ICON.chat}</button><button class="iconbtn" data-act="settings" aria-label="Settings">${ICON.gear}</button></div></header>
      <div id="banner"></div><main id="main"></main><div id="bar"></div>
      <nav class="bnav">${tabs().map(([k, l]) => `<button data-act="tab" data-v="${k}" class="${ui.tab === k ? 'on' : ''}">${ICON[k]}<span>${l}</span><em id="bdg-${k}"></em></button>`).join('')}</nav>
      <div id="modal"></div><div id="toast"></div>`;
    if (ui.tab === 'admin' && !(isOwner && mode === 'cloud')) ui.tab = 'order';
    renderSave(); renderBanner(); renderMain();
  }
  function renderSave() {
    const b = $('#savebox'); if (!b) return;
    if (mode === 'local') b.innerHTML = '<span class="pill warnp">Device only</span>';
    else if (saveErr) b.innerHTML = `<button class="btn sm hot" data-act="save">⚠ ${esc(saveErr)}</button>`;
    else if (dirty || writing) b.innerHTML = '<span class="pill ok">Saving…</span>';
    else b.innerHTML = '<span class="pill ok">✓ Saved</span>';
  }
  function renderBanner() {
    const b = $('#banner'); if (!b) return;
    let h = '';
    if (updateInfo) h += `<div class="banner updbn"><span>🎉 <b>New version available.</b>${updateInfo.notes ? ' ' + esc(updateInfo.notes) : ''} Refresh to get it — your data is safe.</span><button class="btn sm primary nowrap" data-act="doupdate">Refresh</button></div>`;
    if (mode === 'local') {
      const msg = {
        signedout: '<b>Not signed in.</b> Your data stays on this device only. Sign in to Claude to keep it safe in your account.',
        nocap: '<b>Offline copy.</b> Your data stays on this device only.',
        noaccess: "<b>You can't save to your account here yet.</b> Ask the owner to invite you by email as an <b>Editor</b>. Until then your data stays on this device.",
        timeout: "<b>Couldn't reach your saved data.</b> Working on this device for now.",
        error: "<b>Couldn't load your saved data.</b> Working on this device for now."
      }[localWhy] || 'Your data stays on this device only.';
      h += `<div class="banner warnbn">${msg}${/timeout|error/.test(localWhy) ? ' <button class="link" data-act="retryboot">Try again</button>' : ''}</div>`;
    } else if (mode === 'cloud' && wsId !== myId) {
      h += `<div class="banner adminbn"><span>👁 You're managing <b>${esc(wsName || 'someone')}'s</b> data — changes save to their account.</span><button class="btn sm nowrap" data-act="backtomine">Back to mine</button></div>`;
    }
    b.innerHTML = h;
  }
  function renderBadges() {
    const t = orderTotals();
    const set = (id, txt, cls) => { const e = $('#bdg-' + id); if (e) { e.textContent = txt; e.className = txt !== '' ? 'show ' + (cls || '') : ''; } };
    set('order', t.pcs ? t.pcs : '');
    if (t.pcs && !isStale()) { const e = econ(OPT.variants[OPT.sel]); set('plan', e.newSheets + e.leftUsed); }
    else set('plan', t.pcs ? '!' : '', 'warnb');
    if (ui.admin && ui.admin.fb) { const n = ui.admin.fb.filter(x => (x.status || 'new') === 'new').length; set('admin', n ? n : ''); }
    const lc = S.leftovers.filter(leftOk).reduce((a, l) => a + Math.floor(num(l.qty)), 0); set('stock', lc ? lc : '', 'soft');
  }
  function renderBar() {
    const el = $('#bar'); if (!el) return;
    const t = orderTotals();
    if (ui.tab !== 'order' || !t.pcs) { el.innerHTML = ''; el.className = ''; return; }
    el.className = 'show';
    const fresh = !isStale(); let right;
    if (fresh) { const e = econ(OPT.variants[OPT.sel]); right = `<b class="${e.profit >= 0 ? 'pos' : 'neg'}">${money(e.profit)}</b><small>profit · ${plural(e.newSheets, 'sheet')} ›</small>`; }
    else right = `<span class="gobtn">Cut plan ›</span>`;
    el.innerHTML = `<button class="sumbar" data-act="tab" data-v="plan"><div><b>${t.pcs} pcs · ${m2(t.area)}</b><small>${t.rev ? money(t.rev) + ' revenue' : 'add prices to see revenue'}</small></div><div class="r">${right}</div></button>`;
  }
  function renderMain() {
    const m = $('#main');
    document.querySelectorAll('.bnav button').forEach(b => b.classList.toggle('on', b.getAttribute('data-v') === ui.tab));
    if (ui.tab === 'order') m.innerHTML = orderHTML();
    else if (ui.tab === 'plan') m.innerHTML = planHTML();
    else if (ui.tab === 'stock') m.innerHTML = stockHTML();
    else if (ui.tab === 'admin') m.innerHTML = adminHTML();
    else m.innerHTML = salesHTML();
    renderBar(); renderBadges();
  }
  function refreshLive() { renderBar(); renderBadges(); }

  // ---- inputs ----
  function inLen(path, mm, label) { return `<label class="f"><span>${label}</span><input inputmode="decimal" data-k="${path}" data-t="len" value="${esc(len(mm))}" placeholder="0"></label>`; }
  function inMoney(path, v, label, ph) { return `<label class="f"><span>${label}</span><input inputmode="decimal" data-k="${path}" data-t="money" value="${esc(grp(v))}" placeholder="${esc(ph || '0')}"></label>`; }
  function stepper(path, v) { return `<div class="step"><button data-act="qty" data-v="${path}|-1" aria-label="Less">−</button><input inputmode="numeric" data-k="${path}" data-t="int" value="${esc(v)}"><button data-act="qty" data-v="${path}|1" aria-label="More">+</button></div>`; }
  function miniStep(path, v) { return `<div class="mstep"><button data-act="qty" data-v="${path}|-1">−</button><b data-show="${path}">${esc(v)}</b><button data-act="qty" data-v="${path}|1">+</button></div>`; }
  function glassSelect(path, val) {
    const ts = glassTypes();
    if (!ts.length) return `<button class="link" data-act="tab" data-v="stock">Add a glass type in Stock first ›</button>`;
    return `<select data-k="${path}" data-t="text">${ts.map(t => `<option ${t === val ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  }

  // ---- ORDER ----
  function orderHTML() {
    const o = S.order, uL = U();
    const prods = S.products.filter(p => num(p.l) > 0 && num(p.w) > 0);
    const chips = prods.length ? `<div class="qa"><span class="qal">Quick add from My products</span><div class="chips">${prods.map(p => `<button class="chip" data-act="addprod" data-v="${esc(p.id)}"><b>+ ${p.name ? esc(p.name) : len(p.l) + '×' + len(p.w)}</b><small>${p.name ? len(p.l) + '×' + len(p.w) + ' · ' : ''}${esc(p.type || '')}</small></button>`).join('')}</div></div>` : '';
    const lines = o.lines.map((ln, i) => {
      const open = ui.openLine === ln.id;
      if (!open) return `<div class="lrow" data-act="openline" data-v="${esc(ln.id)}">
          <span class="dot" style="background:${colorOf(i)}"></span>
          <div class="lmain"><b>${esc(lineName(ln, i))}</b><small>${num(ln.l) > 0 && num(ln.w) > 0 ? size(ln.l, ln.w) : '<span class="neg">size missing</span>'} · ${esc(lineType(ln))}</small></div>
          ${miniStep(`order.lines.${i}.qty`, ln.qty)}
          <div class="lsum"><b id="lt-${i}">${unitPrice(ln) > 0 ? money(linePrice(ln)) : '—'}</b><small>edit ›</small></div></div>`;
      return `<div class="line open">
        <div class="lh"><span class="dot" style="background:${colorOf(i)}"></span>
          <input class="name" data-k="order.lines.${i}.name" data-t="text" value="${esc(ln.name)}" placeholder="Item ${i + 1} (name optional)">
          <button class="iconsm" data-act="saveprod" data-v="${i}" title="Save as my product">☆</button>
          <button class="iconsm x" data-act="delline" data-v="${i}" aria-label="Remove">×</button></div>
        <div class="lg">${inLen(`order.lines.${i}.l`, ln.l, 'Length (' + uL + ')')}<span class="times">×</span>${inLen(`order.lines.${i}.w`, ln.w, 'Width (' + uL + ')')}</div>
        <div class="lg2"><label class="f"><span>Glass</span>${glassSelect(`order.lines.${i}.type`, lineType(ln))}</label><label class="f"><span>Qty</span>${stepper(`order.lines.${i}.qty`, ln.qty)}</label></div>
        <div class="lg3"><label class="f"><span>${o.priceBy === 'm2' ? 'Price / m²' : 'Price / piece'}</span><input inputmode="decimal" id="pi-${i}" class="${isAuto(ln) ? 'isauto' : ''}" data-k="order.lines.${i}.price" data-t="money" value="${esc(grp(isAuto(ln) ? (autoUnit(ln) || '') : ln.price))}" placeholder="0"></label><div class="ltot"><span>Line total</span><b id="lt-${i}">${money(linePrice(ln))}</b></div></div>
        <div class="phelp" id="ph-${i}">${priceHelp(ln)}</div>
        <button class="btn sm done" data-act="closeline">✓ Done</button>
      </div>`;
    }).join('');
    return `
      <div class="card">
        <div class="rowhead"><h2>Client request</h2><button class="link danger" data-act="neworder">New order</button></div>
        <div class="g2"><label class="f"><span>Client</span><input data-k="order.client" data-t="text" value="${esc(o.client)}" placeholder="e.g. Pak Budi"></label>
        <label class="f"><span>Date</span><input type="date" data-k="order.date" data-t="text" value="${esc(o.date || today())}"></label></div>
        <label class="f"><span>Note</span><input data-k="order.note" data-t="text" value="${esc(o.note)}" placeholder="Delivery, edge polish, etc."></label>
      </div>
      <div class="card">
        <div class="rowhead"><h2>Pieces to cut</h2>
          <div class="seg"><button data-act="priceby" data-v="pc" class="${o.priceBy !== 'm2' ? 'on' : ''}">Per piece</button><button data-act="priceby" data-v="m2" class="${o.priceBy === 'm2' ? 'on' : ''}">Per m²</button></div></div>
        ${lines}
        <button class="btn add" data-act="addline">+ Add piece</button>
        ${chips}
      </div>
      <div class="card"><div class="g2 nomb">${inMoney('order.other', o.other, 'Other costs (labour, delivery…)')}<div class="hint small" style="align-self:end">Taken off the profit for this order.</div></div></div>`;
  }

  // ---- PLAN ----
  function blankSVG(SW, SH, t) {
    const mn = Math.min(SW, SH), pad = mn * 0.015;
    return `<svg viewBox="${-pad} ${-pad} ${SW + 2 * pad} ${SH + 2 * pad}" class="sheetsvg" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="${SW}" height="${SH}" rx="${mn * 0.01}" fill="var(--glass)" stroke="var(--ink2)" stroke-width="${mn * 0.006}" stroke-dasharray="${mn * 0.02} ${mn * 0.012}"/>
      ${t > 0 ? `<rect x="${t}" y="${t}" width="${SW - 2 * t}" height="${SH - 2 * t}" fill="none" stroke="var(--line)" stroke-width="${mn * 0.004}"/>` : ''}
      <text x="${SW / 2}" y="${SH / 2}" font-size="${mn * 0.09}" class="offtxt" text-anchor="middle" dominant-baseline="middle">${len(SW)} × ${len(SH)}</text></svg>`;
  }

  function planHTML() {
    const t = orderTotals();
    if (!t.pcs) return `<div class="empty card"><div class="big-ico">◧</div><h2>Nothing to cut yet</h2><p>Add the client's pieces in <b>Order</b> first.</p><button class="btn primary" data-act="tab" data-v="order">Go to Order</button></div>`;
    const types = orderTypes();
    const left = leftFor(types);
    const useLeft = !!S.order.useLeft;
    // glass source
    let html = `<div class="card">
      <h2>Which glass to use?</h2>
      <div class="seg big"><button data-act="useleft" data-v="0" class="${!useLeft ? 'on' : ''}">✦ New sheets only</button><button data-act="useleft" data-v="1" class="${useLeft ? 'on' : ''}">↺ Leftovers + new</button></div>`;
    if (useLeft) {
      html += left.length ? `<p class="hint mt8">Tick the leftover pieces you can use for this job:</p>${left.map(lo => `
        <label class="lpick"><input type="checkbox" data-act2="skipleft" data-v="${esc(lo.id)}" ${S.order.skipLeft[lo.id] ? '' : 'checked'}><span class="cb"></span>
          <span class="lpm"><b>${size(lo.l, lo.w)}</b><small>${esc(lo.type)}${Math.floor(num(lo.qty)) > 1 ? ' · ×' + Math.floor(num(lo.qty)) : ''}${lo.note ? ' · ' + esc(lo.note) : ''}</small></span></label>`).join('')}`
        : `<p class="hint mt8">No stored leftovers of ${types.map(esc).join(', ')} yet.</p>`;
    }
    html += `<button class="btn add mt8" data-act="addleft" data-v="plan">+ Add leftover glass from a previous project</button></div>`;
    // optimize button
    const stale = isStale();
    html += `<button class="optbtn ${busy ? 'busy' : ''}" data-act="optimize" ${busy ? 'disabled' : ''}><span>${busy ? 'Optimizing…' : '⚡ OPTIMIZE!'}</span><small>${t.pcs} pieces · ${m2(t.area)} · ${types.map(esc).join(', ')}</small></button>`;
    if (stale) {
      if (OPT) html += `<div class="warn">The order or glass changed since the last optimize — tap <b>OPTIMIZE!</b> again.</div>`;
      types.forEach(type => {
        const g = S.glass.find(x => (x.type || '').trim() === type && num(x.l) > 0 && num(x.w) > 0);
        if (!g) { html += `<div class="warn">No sheet size set for <b>${esc(type || 'this glass')}</b>. <button class="link" data-act="tab" data-v="stock">Add it in Stock ›</button></div>`; return; }
        let SW = num(g.l), SH = num(g.w); if (S.settings.rotate && SH > SW) { const x = SW; SW = SH; SH = x; }
        html += `<div class="card sheet ghost"><div class="shead"><b>${esc(type)}</b><span class="dim">empty sheet</span></div>${blankSVG(SW, SH, num(S.settings.trim))}
          <p class="hint center mt8">Tap <b>OPTIMIZE!</b> to see how the pieces fit.</p></div>`;
      });
      return html;
    }
    // suggestions
    const vs = OPT.variants;
    html += `<div class="sugs">${vs.map((v, i) => {
      const e = econ(v), mi = MODE_INFO[v.mode], names = [mi.label].concat(v.also.map(a => MODE_INFO[a].label));
      return `<button class="sug ${OPT.sel === i ? 'on' : ''}" data-act="pickvar" data-v="${i}">
        <span class="si">${mi.icon}</span><b>${names.join(' · ')}</b>
        <small>${plural(e.newSheets, 'new sheet')}${e.leftUsed ? ' + ' + plural(e.leftUsed, 'leftover') : ''}</small>
        <small>${e.sheetArea ? (e.usedArea / e.sheetArea * 100).toFixed(1) : 0}% used · ${e.cuts} cuts</small>
        <small>keep ${m2(e.keepArea)}</small></button>`;
    }).join('')}</div>`;
    const v = vs[OPT.sel], e = econ(v);
    html += `<p class="hint">${MODE_INFO[v.mode].desc}.</p>`;
    const util = e.sheetArea ? e.usedArea / e.sheetArea : 0;
    html += `<div class="tiles">
      <div class="tile accent"><span>New sheets</span><b>${e.newSheets}</b><small>${e.leftUsed ? '+ ' + plural(e.leftUsed, 'leftover') + ' used' : 'no leftovers used'}</small></div>
      <div class="tile"><span>Glass used</span><b>${(util * 100).toFixed(1)}%</b><div class="meter"><i style="width:${util * 100}%"></i></div></div>
      <div class="tile"><span>Profit</span><b class="${e.profit >= 0 ? 'pos' : 'neg'}">${money(e.profit)}</b><small>${isFinite(e.margin) ? (e.margin * 100).toFixed(1) + '% margin' : 'add prices'}</small></div>
      <div class="tile"><span>Leftover to keep</span><b>${e.keepN}</b><small>pieces · ${m2(e.keepArea)}</small></div></div>`;
    // need
    html += `<div class="card"><h2>Glass you need</h2>`;
    Object.keys(e.need).forEach(gi => {
      const gl = S.glass[gi], n = e.need[gi];
      const tracked = String(gl.onHand == null ? '' : gl.onHand).trim() !== '';
      const have = num(gl.onHand), short = tracked ? Math.max(0, n - have) : 0;
      html += `<div class="need ${tracked ? (short ? 'bad' : 'good') : ''}"><div><b>${esc(gl.type)}</b><small>new · ${size(gl.l, gl.w)}</small></div><div class="nn"><b>${n}</b><small>sheet${n === 1 ? '' : 's'}</small></div>
        <div class="nst">${!tracked ? '<small>stock not tracked</small>' : short ? `<b class="neg">Short ${short}</b><small>have ${int(have)} · buy ${money(short * costSheet(gl))}</small>` : `<b class="pos">In stock ✓</b><small>${int(have)} → ${int(have - n)} left</small>`}</div></div>`;
    });
    Object.keys(e.leftList).forEach(lid => {
      const lo = S.leftovers.find(x => x.id === lid); if (!lo) return;
      html += `<div class="need left"><div><b>${esc(lo.type)}</b><small>leftover · ${size(lo.l, lo.w)}</small></div><div class="nn"><b>${e.leftList[lid]}</b><small>piece${e.leftList[lid] === 1 ? '' : 's'}</small></div><div class="nst"><b class="pos">Free ✓</b><small>already paid</small></div></div>`;
    });
    if (e.unplaced) v.groups.forEach(g => { if (g.unplaced) html += `<div class="warn">⚠ ${g.unplaced} piece${g.unplaced > 1 ? 's' : ''} of ${esc(g.type)} ${g.tooBig.length ? 'are bigger than any sheet: ' + g.tooBig.map(i => esc(lineName(S.order.lines[i], i))).join(', ') : "couldn't be placed"}.</div>`; });
    html += `</div>`;
    // profit
    const notes = [];
    if (e.priceMissing) notes.push('Some pieces have no price.');
    if (e.costMissing) notes.push('Some glass has no buy price (set it in Stock).');
    html += `<div class="card profit"><h2>Job profit</h2>
      <div class="kv"><div><span>Revenue · ${e.pcs} pcs</span><b>${money(e.revenue)}</b></div>
      <div><span>New glass · ${plural(e.newSheets, 'sheet')}</span><b>− ${money(e.material)}</b></div>
      ${e.leftUsed ? `<div><span>Leftovers · ${e.leftUsed}</span><b>${money(0)}</b></div>` : ''}
      ${e.other ? `<div><span>Other costs</span><b>− ${money(e.other)}</b></div>` : ''}
      <div class="tot"><span>Profit</span><b class="${e.profit >= 0 ? 'pos' : 'neg'}">${money(e.profit)}</b></div>
      <div class="muted"><span>Scrap value (too small to keep)</span><b>${money(e.wasteCost)}</b></div></div>
      ${notes.length ? `<p class="hint">${notes.join(' ')}</p>` : ''}
      <button class="btn primary wide" data-act="record" ${readOnly ? 'disabled' : ''}>✓ Save as sale${S.order.client ? ' — ' + esc(S.order.client) : ''}</button></div>`;
    // layouts
    let n = 0; OPT.zoomList = [];
    v.groups.forEach(g => {
      if (!g.sheets || !g.sheets.length) return;
      const grp = [];
      g.sheets.forEach(sh => { const sig = sh.si + '|' + sh.placed.map(q => [q.t, q.x.toFixed(1), q.y.toFixed(1), q.w, q.h].join(',')).sort().join(';'); const x = grp.find(z => z.sig === sig); if (x) x.n++; else grp.push({ sig, sh, n: 1 }); });
      if (v.groups.length > 1) html += `<h3 class="gh">${esc(g.type)}</h3>`;
      grp.forEach(G => {
        const sh = G.sh, s = g.stocks[sh.si]; let a = 0; sh.placed.forEach(q => a += q.w * q.h);
        const from = n + 1; if (s.kind !== 'left') n += G.n;
        const lo = s.kind === 'left' ? S.leftovers.find(x => x.id === s.lid) : null;
        const title = s.kind === 'left' ? 'Leftover piece' + (G.n > 1 ? 's ×' + G.n : '') : (G.n > 1 ? `Sheet ${from}–${n}` : `Sheet ${from}`);
        const zi = OPT.zoomList.length; OPT.zoomList.push({ sh, s, g, label: title });
        const cl = {}; sh.placed.forEach(q => { const li = g.lineIdx[q.t]; cl[li] = (cl[li] || 0) + 1; });
        html += `<div class="card sheet ${s.kind === 'left' ? 'isleft' : ''}">
          <div class="shead"><b>${title}</b>${G.n > 1 ? `<span class="pill">same cut ×${G.n}</span>` : ''}${s.kind === 'left' ? '<span class="pill lp">↺ reused</span>' : ''}<span class="dim">${size(s.SW, s.SH)}${lo && lo.note ? ' · ' + esc(lo.note) : ''}</span><span class="use ${a / (s.SW * s.SH) > .85 ? 'pos' : ''}">${(a / (s.SW * s.SH) * 100).toFixed(1)}%</span></div>
          <div class="svgwrap" data-act="zoom" data-v="${zi}">${sheetSVG(sh, s, g)}<span class="zoomhint">⤢ enlarge</span></div>
          <div class="cutlist">${Object.keys(cl).map(li => { const ln = S.order.lines[li]; return `<span><i style="background:${colorOf(+li)}"></i>${cl[li]}× ${esc(lineName(ln, +li))} <em>${len(ln.l)}×${len(ln.w)}</em></span>`; }).join('')}</div>
          ${sh.keep.length ? `<div class="keeps"><b>Keep:</b> ${sh.keep.map(f => `<span>${len(f.w)}×${len(f.h)}</span>`).join('')}</div>` : ''}
          <div class="sfoot"><span>${sh.placed.length} pcs</span><span>${sh.cuts} cuts</span></div></div>`;
      });
    });
    html += `<div class="card"><h2>Per piece</h2><div class="tbl"><table><thead><tr><th>Piece</th><th>Qty</th><th>Glass cost/pc</th><th>Profit/pc</th></tr></thead><tbody>
      ${e.lines.map(x => { const pl = e.perLine[x.i], rev = linePrice(x.ln, pl.q); return `<tr><td><span class="dot" style="background:${colorOf(x.i)}"></span> ${esc(lineName(x.ln, x.i))}<div class="dim">${len(x.ln.l)}×${len(x.ln.w)}</div></td><td>${pl.q}</td><td>${money(pl.cost / pl.q)}</td><td class="${rev - pl.cost >= 0 ? 'pos' : 'neg'}">${unitPrice(x.ln) > 0 ? money((rev - pl.cost) / pl.q) : '—'}</td></tr>`; }).join('')}
      </tbody></table></div><p class="hint">New-glass cost shared by piece area. Leftovers count as free.</p></div>
      <button class="btn ghost wide" data-act="deep">🔍 Still too much waste? Search deeper</button>`;
    return html;
  }

  function sheetSVG(sh, s, g) {
    const SW = s.SW, SH = s.SH, t = s.trim || 0, mn = Math.min(SW, SH), pad = mn * 0.015, hid = 'h' + Math.round(mn) + Math.round(SW);
    let o = `<svg viewBox="${-pad} ${-pad} ${SW + 2 * pad} ${SH + 2 * pad}" class="sheetsvg" xmlns="http://www.w3.org/2000/svg">
      <defs><pattern id="${hid}" width="${mn * 0.03}" height="${mn * 0.03}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="${mn * 0.03}" stroke="var(--hatch)" stroke-width="${mn * 0.006}"/></pattern></defs>
      <rect x="0" y="0" width="${SW}" height="${SH}" fill="var(--waste)" stroke="var(--ink2)" stroke-width="${mn * 0.006}"/>
      <rect x="${t}" y="${t}" width="${SW - 2 * t}" height="${SH - 2 * t}" fill="url(#${hid})"/>`;
    const mx = Math.max(SW, SH);
    (sh.keep || []).forEach(f => {
      const vert = f.h > f.w * 1.6, along = vert ? f.h : f.w, across = vert ? f.w : f.h;
      let label = 'keep ' + len(f.w) + '×' + len(f.h);
      let fs = Math.min(across * 0.45, mx * 0.03, along / (label.length * 0.6));
      if (fs < mx * 0.014) { label = len(f.w) + '×' + len(f.h); fs = Math.min(across * 0.5, along / (label.length * 0.6)); }
      const cx = t + f.x + f.w / 2, cy = t + f.y + f.h / 2;
      o += `<rect x="${t + f.x}" y="${t + f.y}" width="${f.w}" height="${f.h}" fill="var(--keep)" stroke="var(--accent)" stroke-width="${mn * 0.005}" stroke-dasharray="${mn * 0.015} ${mn * 0.01}"/>`;
      if (fs > mx * 0.006) o += `<text transform="translate(${cx} ${cy})${vert ? ' rotate(-90)' : ''}" font-size="${fs}" class="keeptxt" text-anchor="middle" dominant-baseline="middle">${label}</text>`;
    });
    sh.placed.forEach(q => {
      const li = g.lineIdx[q.t], x = t + q.x, y = t + q.y;
      const fs = Math.max(Math.min(Math.min(q.w, q.h) * 0.24, mx * 0.028), mx * 0.012);
      o += `<rect x="${x}" y="${y}" width="${q.w}" height="${q.h}" fill="${colorOf(li)}" stroke="#2a2a2a" stroke-width="${mn * 0.004}"/>
        <text x="${x + q.w / 2}" y="${y + fs * 1.05}" font-size="${fs}" text-anchor="middle" class="ptxt">${len(q.w)}</text>
        <text transform="translate(${x + fs * 0.95} ${y + q.h / 2}) rotate(-90)" font-size="${fs}" text-anchor="middle" class="ptxt">${len(q.h)}</text>`;
      const nm = S.order.lines[li] && S.order.lines[li].name;
      if (nm && q.w > fs * 4 && q.h > fs * 3.2) o += `<text x="${x + q.w / 2 + fs * 0.4}" y="${y + q.h / 2 + fs * 0.5}" font-size="${fs * 0.8}" text-anchor="middle" class="ntxt">${esc(nm.length > 10 ? nm.slice(0, 9) + '…' : nm)}</text>`;
    });
    return o + '</svg>';
  }

  // ---- STOCK ----
  function stockHTML() {
    const uL = U(); let val = 0;
    S.glass.forEach(g => { if (String(g.onHand == null ? '' : g.onHand).trim() !== '') val += num(g.onHand) * costSheet(g); });
    const ts = glassTypes();
    const glass = S.glass.map((g, i) => `
      <div class="line">
        <div class="lh"><span class="glassico"></span><b class="lt">Glass ${i + 1}</b><button class="iconsm x" data-act="delglass" data-v="${i}" aria-label="Remove">×</button></div>
        <label class="f mb"><span>Glass spec (thickness / colour / type)</span><input data-k="glass.${i}.type" data-t="text" value="${esc(g.type)}" placeholder="e.g. 5mm Clear, 8mm Tempered"></label>
        <div class="lg">${inLen(`glass.${i}.l`, g.l, 'Sheet length (' + uL + ')')}<span class="times">×</span>${inLen(`glass.${i}.w`, g.w, 'Sheet width (' + uL + ')')}</div>
        <label class="f mb"><span>Sheets in stock</span>${stepper(`glass.${i}.onHand`, g.onHand)}</label>
        <div class="pricebox">
          <b class="pbh">① Buy price <small>(harga beli)</small></b>
          <div class="g2 nomb">${priceIn(`glass.${i}.costM2`, g.costBy === 'm2' ? g.costM2 : roundMoney(costM2(g)), 'Per m²', 'cm2-' + i, g.costBy !== 'm2')}${priceIn(`glass.${i}.cost`, g.costBy === 'm2' ? roundMoney(costSheet(g)) : g.cost, 'Per sheet', 'cs-' + i, g.costBy === 'm2')}</div>
          <p class="hint tiny">Type either one — the other is worked out from the sheet size.</p>
          <b class="pbh">② Margin & selling price <small>(harga jual)</small></b>
          <div class="g2 nomb"><label class="f"><span>Margin %</span><input inputmode="decimal" id="mk-${i}" class="${g.sellBy !== 'markup' ? 'isauto' : ''}" data-k="glass.${i}.markup" data-t="text" value="${esc(g.sellBy === 'markup' ? g.markup : (isFinite(markupOf(g)) ? +markupOf(g).toFixed(1) : ''))}" placeholder="e.g. 30"></label>${priceIn(`glass.${i}.sellM2`, g.sellBy === 'markup' ? roundMoney(sellM2(g)) : g.sellM2, 'Selling price / m²', 'sp-' + i, g.sellBy === 'markup')}</div>
          <div class="calc" id="gp-${i}">${glassPriceInfo(g)}</div>
          <p class="hint tiny nomb">③ Order prices = selling price × piece area (filled in automatically).</p>
        </div>
      </div>`).join('');
    const lefts = S.leftovers.map((lo, i) => {
      if (ui.openLeft !== lo.id) return `<div class="lrow" data-act="openleft" data-v="${esc(lo.id)}"><span class="glassico sm"></span>
        <div class="lmain"><b>${num(lo.l) > 0 ? size(lo.l, lo.w) : '<span class="neg">size missing</span>'}</b><small>${esc(lo.type || '—')}${lo.note ? ' · ' + esc(lo.note) : ''}${lo.date ? ' · ' + esc(lo.date) : ''}</small></div>
        ${miniStep(`leftovers.${i}.qty`, lo.qty)}<div class="lsum"><small>edit ›</small></div></div>`;
      return `<div class="line open">
        <div class="lh"><span class="glassico"></span><b class="lt">Leftover piece</b><button class="iconsm x" data-act="delleft" data-v="${i}" aria-label="Remove">×</button></div>
        <div class="lg">${inLen(`leftovers.${i}.l`, lo.l, 'Length (' + uL + ')')}<span class="times">×</span>${inLen(`leftovers.${i}.w`, lo.w, 'Width (' + uL + ')')}</div>
        <div class="lg2"><label class="f"><span>Glass</span>${glassSelect(`leftovers.${i}.type`, lo.type)}</label><label class="f"><span>Pieces</span>${stepper(`leftovers.${i}.qty`, lo.qty)}</label></div>
        <label class="f"><span>Note (where it's from, edge chips, odd shape…)</span><input data-k="leftovers.${i}.note" data-t="text" value="${esc(lo.note)}"></label>
        <p class="hint mt8">Odd shape? Enter the biggest clean rectangle you can still cut from it.</p>
        <button class="btn sm done" data-act="closeleft">✓ Done</button></div>`;
    }).join('');
    const lArea = S.leftovers.filter(leftOk).reduce((a, l) => a + num(l.l) * num(l.w) * Math.floor(num(l.qty)), 0);
    const prods = S.products.map((p, i) => `
      <div class="line compact">
        <div class="lh"><span class="dot" style="background:var(--accent2)"></span><input class="name" data-k="products.${i}.name" data-t="text" value="${esc(p.name)}" placeholder="Name (optional)"><button class="iconsm x" data-act="delprod" data-v="${i}" aria-label="Remove">×</button></div>
        <div class="pg">${inLen(`products.${i}.l`, p.l, 'L (' + uL + ')')}<span class="times">×</span>${inLen(`products.${i}.w`, p.w, 'W (' + uL + ')')}${inMoney(`products.${i}.price`, p.price, 'Fixed price', 'auto')}</div>
        ${ts.length > 1 ? `<label class="f mt8"><span>Glass</span><select data-k="products.${i}.type" data-t="text">${ts.map(t => `<option ${t === p.type ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>` : ''}
      </div>`).join('');
    return `
      <div class="card">
        <div class="rowhead"><h2>New glass sheets</h2>${val ? `<span class="pill">Value ${money(val)}</span>` : ''}</div>
        <p class="hint">The glass you buy: spec, sheet size, price and how many you have. The cut plan works out how many each order needs.</p>
        ${glass}<button class="btn add" data-act="addglass">+ Add glass type</button>
      </div>
      <div class="card">
        <div class="rowhead"><h2>Leftover glass</h2>${lArea ? `<span class="pill">${m2(lArea)}</span>` : ''}</div>
        <p class="hint">Offcuts from earlier jobs. They're added here when you save a sale, and you can use them on the Cut plan page (↺ Leftovers + new).</p>
        ${lefts || '<p class="hint center">No leftovers stored yet.</p>'}
        <button class="btn add" data-act="addleft" data-v="stock">+ Add leftover piece</button>
      </div>
      <div class="card">
        <h2>My products</h2>
        <p class="hint">Sizes you sell often — shown as quick-add buttons on the Order page. Leave the price empty to use the automatic m² price.</p>
        ${prods}<button class="btn add" data-act="addproduct">+ Add product</button>
      </div>`;
  }

  // ---- SALES ----
  function salesHTML() {
    const sales = S.sales.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const P = s => num(s.revenue) - num(s.material) - num(s.other);
    const tot = sales.reduce((a, s) => { a.rev += num(s.revenue); a.cost += num(s.material) + num(s.other); a.sh += num(s.sheetCount); return a; }, { rev: 0, cost: 0, sh: 0 });
    const ym = today().slice(0, 7);
    const mo = sales.filter(s => (s.date || '').slice(0, 7) === ym).reduce((a, s) => { a.rev += num(s.revenue); a.p += P(s); a.n++; return a; }, { rev: 0, p: 0, n: 0 });
    const months = {}; sales.forEach(s => { const k = (s.date || '').slice(0, 7); if (!k) return; months[k] = months[k] || { rev: 0, p: 0 }; months[k].rev += num(s.revenue); months[k].p += P(s); });
    const mk = Object.keys(months).sort().slice(-12);
    const mx = Math.max(1, ...mk.map(k => Math.max(months[k].rev, Math.abs(months[k].p))));
    const chart = mk.length ? `<div class="card"><h2>By month</h2><div class="legend"><span><i class="lr"></i>Revenue</span><span><i class="lp"></i>Profit</span></div>
      <div class="vchart">${mk.map(k => `<div class="vcol"><div class="vb"><i class="rev" style="height:${months[k].rev / mx * 100}%"></i><i class="${months[k].p >= 0 ? 'prof' : 'loss'}" style="height:${Math.abs(months[k].p) / mx * 100}%"></i></div><small>${k.slice(5)}/${k.slice(2, 4)}</small></div>`).join('')}</div></div>` : '';
    const list = sales.length ? sales.map(s => `<div class="sale">
        <div class="sl1"><b>${esc(s.client || 'Sale')}</b><b class="${P(s) >= 0 ? 'pos' : 'neg'}">${money(P(s))}</b></div>
        <div class="dim small">${esc(s.date)} · ${esc(s.items || '')}</div>
        <div class="sl2"><span>Revenue ${money(num(s.revenue))}</span><span>Cost ${money(num(s.material) + num(s.other))}</span>${s.sheetCount ? `<span>${s.sheetCount} sheets</span>` : ''}</div>
        <div class="sl3"><button class="link" data-act="editsale" data-v="${esc(s.id)}">Edit</button><button class="link danger" data-act="delsale" data-v="${esc(s.id)}">Delete</button></div></div>`).join('')
      : '<p class="hint center">No sales yet. Optimize an order, then tap <b>Save as sale</b> on the Cut plan page.</p>';
    return `<div class="tiles">
      <div class="tile accent"><span>Total revenue</span><b>${money(tot.rev)}</b><small>${plural(sales.length, 'sale')}</small></div>
      <div class="tile"><span>Total profit</span><b class="${tot.rev - tot.cost >= 0 ? 'pos' : 'neg'}">${money(tot.rev - tot.cost)}</b><small>${tot.rev ? ((tot.rev - tot.cost) / tot.rev * 100).toFixed(1) + '% margin' : '&nbsp;'}</small></div>
      <div class="tile"><span>This month</span><b>${money(mo.rev)}</b><small>profit ${money(mo.p)}</small></div>
      <div class="tile"><span>Costs</span><b>${money(tot.cost)}</b><small>${int(tot.sh)} new sheets used</small></div></div>
      ${chart}
      <div class="card"><div class="rowhead"><h2>Sales log</h2><button class="btn sm" data-act="manual" ${readOnly ? 'disabled' : ''}>+ Add</button></div>${list}
      ${sales.length ? '<button class="btn ghost wide" data-act="csv">Copy as CSV (paste into Excel)</button>' : ''}</div>`;
  }

  // ---- modals ----
  function modal(html, cls) { const m = $('#modal'); m.innerHTML = `<div class="mback" data-act="closemodal"></div><div class="mbox ${cls || ''}">${html}</div>`; m.classList.add('show'); return m; }
  function closeModal() { const m = $('#modal'); m.classList.remove('show'); m.innerHTML = ''; }

  // ---- ADMIN (owner only) ----
  function adminHTML() {
    const A = ui.admin;
    if (!A || A.loading) return `<div class="card center"><p class="hint">Loading everyone's data…</p></div>`;
    if (A.error) return `<div class="card"><p class="neg">Couldn't load: ${esc(A.error)}</p><button class="btn" data-act="adminrefresh">Try again</button></div>`;
    const rows = A.rows.map(r => `<div class="arow">
        <div class="ahead"><span class="avatar">${esc((r.name || '?').slice(0, 1).toUpperCase())}</span><div class="lmain"><b>${esc(r.name)}${r.id === wsId ? ' <span class="pill">open now</span>' : ''}</b><small>Last saved ${when(r.at)} · ${Math.max(1, Math.round(r.kb))} KB</small></div></div>
        <div class="astats"><span><b>${r.sales}</b> sales</span><span><b>${money(r.rev)}</b> revenue</span><span><b>${r.glass}</b> glass types</span><span><b>${r.left}</b> leftovers</span></div>
        <div class="abtns"><button class="btn sm primary" data-act="adminopen" data-v="${esc(r.id)}">Open</button><button class="btn sm" data-act="adminbk" data-v="${esc(r.id)}">Backups</button><button class="btn sm" data-act="admincopy" data-v="${esc(r.id)}">Copy data</button></div></div>`).join('');
    return adminFbHTML() + `<div class="card"><div class="rowhead"><h2>People using this app</h2><button class="btn sm" data-act="adminrefresh">↻ Refresh</button></div>
        <p class="hint">Only you, the owner, can see this page. Each person's stock, orders and sales are private to them — you can open anyone's to check, fix or restore it.</p>
        ${rows || '<p class="hint center">Nobody has saved data yet.</p>'}</div>
      <div class="card"><h2>Give someone access</h2><ol class="steps">
        <li>On the artifact page tap <b>Share</b>.</li>
        <li>Set General access to <b>only people invited</b> (turn off the public link — saving doesn't work while it's on).</li>
        <li>Invite them <b>by email</b> as <b>Editor</b>.</li>
        <li>They open the link signed in to Claude — their own empty copy is created automatically.</li></ol>
        <p class="hint">Editors can also change the page itself, so only invite people you trust.</p></div>`;
  }
  async function loadAdmin() {
    ui.admin = { loading: true }; if (ui.tab === 'admin') renderMain();
    try {
      const q = await db.collection('ws').get();
      const rows = [], docs = {};
      q.docs.forEach(d => {
        const x = d.data() || {}, st = x.state || {}; docs[d.id] = x;
        rows.push({ id: d.id, at: x.at || 0, sales: (st.sales || []).length, rev: (st.sales || []).reduce((a, z) => a + num(z.revenue), 0), glass: (st.glass || []).length, left: (st.leftovers || []).length, kb: JSON.stringify(x).length / 1024 });
      });
      let names = {}; try { names = (await usr.profiles(rows.map(r => r.id))) || {}; } catch (e) { }
      rows.forEach(r => { r.name = r.id === myId ? 'You' : ((names[r.id] && names[r.id].name) || 'Someone'); });
      rows.sort((a, b) => (a.id === myId ? -1 : b.id === myId ? 1 : b.at - a.at));
      ui.admin = { rows, docs, fb: await loadAdminFb() };
    } catch (e) { ui.admin = { error: (e && (e.message || e.code)) || 'unknown' }; }
    if (ui.tab === 'admin') renderMain();
  }
  async function backupsModal() {
    if (mode !== 'cloud') { toast('Backups need you to be signed in'); return; }
    modal(`<h2>Backups</h2><p class="hint">Loading…</p>`);
    const list = (await loadSnapIndex(wsId)).sort((a, b) => b.at - a.at);
    modal(`<div class="rowhead"><h2>Backups${wsId !== myId ? ' — ' + esc(wsName) : ''}</h2><button class="iconsm x" data-act="closemodal">×</button></div>
      <p class="hint">A copy is kept automatically at most once an hour (last ${SNAP_SLOTS}). Restoring first backs up what's there now, so you can undo.</p>
      ${list.length ? list.map(x => `<div class="bkrow"><div class="lmain"><b>${when(x.at)}</b><small>${x.sales} sales · ${x.lines} order pieces · ${x.leftovers} leftovers</small></div><button class="btn sm" data-act="restoresnap" data-v="${x.slot}">Restore</button></div>`).join('') : '<p class="hint center">No backups yet — the first one is made after the next save.</p>'}
      <div class="mt"><button class="btn sm" data-act="snapnow">Back up now</button> <button class="btn sm" data-act="copyjson">Copy data as text</button> <button class="btn sm" data-act="pastejson">Restore from text…</button></div>`);
  }
  async function restoreSnap(slot) {
    try {
      const s = await db.doc('bk/' + wsId + '/snaps/s' + slot).get();
      if (!s.exists || !s.data().state) { toast('That backup is empty'); return; }
      const st = clone(s.data().state);
      await maybeSnapshot(true);
      loadState(st); dirty = true; await save(); closeModal(); render(); toast('Restored backup from ' + when(s.data().at));
    } catch (e) { toast('Restore failed'); }
  }
  function copyText(txt, okMsg) { try { navigator.clipboard.writeText(txt).then(() => toast(okMsg), () => toast('Copy blocked by browser')); } catch (e) { toast('Copy blocked by browser'); } }

  // ---- FEEDBACK ----
  const FB_TYPES = { idea: '💡 Idea', problem: '🐞 Problem', question: '❓ Question' };
  const FB_STATUS = { new: 'New', planned: 'Planned', done: 'Done ✓', wontdo: "Won't do" };
  const TAB_NAMES = { order: 'Order', plan: 'Cut plan', stock: 'Stock', sales: 'Sales', admin: 'Admin' };
  let fbType = 'idea', myFb = null;
  async function loadMyFb() { try { const s = await db.doc('fb/' + myId).get(); myFb = s.exists ? (s.data().items || []).slice() : []; } catch (e) { myFb = []; } }
  async function feedbackModal() {
    if (mode !== 'cloud') { modal(`<div class="rowhead"><h2>Feedback</h2><button class="iconsm x" data-act="closemodal">×</button></div><p class="hint">Sign in to Claude (and get access from the owner) to send feedback.</p>`); return; }
    renderFbModal(true); await loadMyFb(); renderFbModal(false);
  }
  function renderFbModal(loading) {
    const items = (myFb || []).slice().sort((a, b) => b.at - a.at);
    modal(`<div class="rowhead"><h2>Feedback</h2><button class="iconsm x" data-act="closemodal">×</button></div>
      <p class="hint">Something confusing, missing or broken? Tell us — every message is read and used to improve the app.</p>
      <div class="chips fbt">${Object.keys(FB_TYPES).map(k => `<button class="chip sm ${fbType === k ? 'on' : ''}" data-act="fbtype" data-v="${k}">${FB_TYPES[k]}</button>`).join('')}</div>
      <textarea id="fbtext" rows="4" placeholder="${fbType === 'problem' ? 'What happened? What did you expect?' : fbType === 'question' ? 'What would you like to know?' : 'What would make this app better for you?'}"></textarea>
      <div class="mbtns"><button class="btn primary" data-act="fbsend">Send feedback</button></div>
      <h3 class="fbh">Your feedback</h3>
      ${loading ? '<p class="hint">Loading…</p>' : items.length ? items.map(fbItemHTML).join('') : '<p class="hint">Nothing sent yet.</p>'}`);
  }
  function fbItemHTML(it) {
    return `<div class="fbi"><div class="fbm"><span class="fbtag">${FB_TYPES[it.type] || it.type}</span><span class="st st-${esc(it.status || 'new')}">${FB_STATUS[it.status || 'new']}</span><small>${when(it.at)} · ${esc(TAB_NAMES[it.page] || it.page || '')}</small></div>
      <p>${esc(it.text)}</p>${it.reply ? `<div class="fbr"><b>Reply:</b> ${esc(it.reply)}</div>` : ''}</div>`;
  }
  async function sendFeedback() {
    const t = ($('#fbtext').value || '').trim();
    if (t.length < 3) { toast('Write a little more first'); return; }
    const item = { id: uid(), at: Date.now(), type: fbType, text: t.slice(0, 2000), page: ui.tab, status: 'new', reply: '' };
    try {
      const ref = db.doc('fb/' + myId); const s = await ref.get();
      const items = s.exists ? (s.data().items || []).slice() : [];
      items.push(item); await ref.set({ items, at: Date.now() });
      myFb = items; renderFbModal(false); toast('Thanks! Feedback sent 🙏');
    } catch (e) { toast((e && e.code) === 'invalid_argument' ? "You don't have access to send feedback yet" : 'Could not send — try again'); }
  }
  async function loadAdminFb() {
    try {
      const q = await db.collection('fb').get(), all = [];
      q.docs.forEach(d => ((d.data() || {}).items || []).forEach(it => all.push(Object.assign({ uid: d.id }, it))));
      let names = {}; try { names = (await usr.profiles([...new Set(all.map(x => x.uid))])) || {}; } catch (e) { }
      all.forEach(x => { x.name = x.uid === myId ? 'You' : ((names[x.uid] && names[x.uid].name) || 'Someone'); });
      all.sort((a, b) => ((a.status || 'new') === 'new' ? 0 : 1) - ((b.status || 'new') === 'new' ? 0 : 1) || b.at - a.at);
      return all;
    } catch (e) { return null; }
  }
  async function updateFb(uidv, id, patch) {
    try {
      const ref = db.doc('fb/' + uidv); const s = await ref.get(); if (!s.exists) return;
      const items = (s.data().items || []).map(it => it.id === id ? Object.assign({}, it, patch) : it);
      await ref.set({ items, at: Date.now() });
      if (ui.admin && ui.admin.fb) ui.admin.fb.forEach(x => { if (x.uid === uidv && x.id === id) Object.assign(x, patch); });
      toast('Updated'); renderBadges(); if (ui.tab === 'admin' && patch.status) renderMain();
    } catch (e) { toast('Could not update'); }
  }
  function adminFbHTML() {
    const fb = ui.admin && ui.admin.fb;
    if (fb == null) return `<div class="card"><h2>Feedback</h2><p class="hint">Couldn't load feedback.</p></div>`;
    const n = fb.filter(x => (x.status || 'new') === 'new').length;
    return `<div class="card"><div class="rowhead"><h2>Feedback ${n ? `<span class="pill">${n} new</span>` : ''}</h2></div>
      <p class="hint">Want changes made? Tell Claude: <b>"read user feedback and improve"</b>.</p>
      ${fb.length ? fb.map(x => `<div class="fbi"><div class="fbm"><span class="fbtag">${FB_TYPES[x.type] || x.type}</span><b class="small">${esc(x.name)}</b><small>${when(x.at)} · ${esc(TAB_NAMES[x.page] || x.page || '')}</small></div>
        <p>${esc(x.text)}</p>
        <div class="fbctl"><select data-fbstatus="${esc(x.uid)}|${esc(x.id)}">${Object.keys(FB_STATUS).map(k => `<option value="${k}" ${(x.status || 'new') === k ? 'selected' : ''}>${FB_STATUS[k]}</option>`).join('')}</select>
        <input data-fbreply="${esc(x.uid)}|${esc(x.id)}" value="${esc(x.reply || '')}" placeholder="Reply (they'll see it)"></div></div>`).join('') : '<p class="hint center">No feedback yet.</p>'}</div>`;
  }

  function settingsModal() {
    const st = S.settings;
    modal(`<div class="rowhead"><h2>Settings</h2><button class="iconsm x" data-act="closemodal">×</button></div>
      <label class="f"><span>Currency</span><select id="s_cur">${Object.keys(CURR).map(c => `<option value="${c}" ${c === st.currency ? 'selected' : ''}>${CURR[c].label}</option>`).join('')}</select></label>
      <p class="hint">Changing currency only changes the symbol — prices are not converted.</p>
      <label class="f"><span>Measurement unit</span><select id="s_unit">${Object.keys(UNITS).map(u => `<option value="${u}" ${u === st.unit ? 'selected' : ''}>${{ mm: 'Millimetre (mm)', cm: 'Centimetre (cm)', m: 'Metre (m)', in: 'Inch (in)' }[u]}</option>`).join('')}</select></label>
      <p class="hint">Sizes already entered are converted automatically.</p>
      <div class="g2">${inLen('settings.kerf', st.kerf, 'Cut thickness (' + U() + ')')}${inLen('settings.trim', st.trim, 'Edge trim / side (' + U() + ')')}</div>
      ${inLen('settings.minKeep', st.minKeep, 'Keep leftovers at least this wide (' + U() + ')')}
      <p class="hint mt8">Offcuts narrower than this count as scrap; bigger ones are suggested for leftover storage.</p>
      <label class="f"><span>Round automatic piece prices up to</span><select data-k="settings.round" data-t="text">${[0, 1, 10, 50, 100, 500, 1000].map(r => `<option value="${r}" ${num(st.round) === r ? 'selected' : ''}>${r ? money(r) : 'No rounding'}</option>`).join('')}</select></label>
      <label class="tog"><span>Allow rotating pieces<small>Turn off for patterned glass with a direction</small></span><input type="checkbox" data-k="settings.rotate" data-t="bool" ${st.rotate ? 'checked' : ''}><i></i></label>
      <div class="keepbox"><b>Your data</b><p class="hint">${mode === 'cloud' ? (wsId === myId ? 'Saved to your Claude account automatically.' : "You're editing " + esc(wsName) + "'s data.") : 'Stored on this device only.'}</p>
        <button class="btn sm" data-act="backups" ${mode === 'cloud' ? '' : 'disabled'}>Backups & restore</button> <button class="btn sm" data-act="copyjson">Copy data as text</button></div>
      <p class="hint center mt8">App version ${APP_VERSION}</p>
      <button class="btn primary wide" data-act="closemodal">Done</button>`);
  }

  function leftModal(from) {
    const ts = glassTypes(), ot = orderTypes();
    const def = (from === 'plan' && ot[0]) || ts[0] || '';
    const m = modal(`<h2>Add leftover glass</h2>
      <p class="hint">A piece left from an earlier job. Odd shape? Enter the biggest clean rectangle you can cut from it.</p>
      <label class="f"><span>Glass</span>${ts.length ? `<select id="n_type">${ts.map(t => `<option ${t === def ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>` : '<input id="n_type" placeholder="e.g. 5mm Clear">'}</label>
      <div class="lg"><label class="f"><span>Length (${U()})</span><input id="n_l" inputmode="decimal"></label><span class="times">×</span><label class="f"><span>Width (${U()})</span><input id="n_w" inputmode="decimal"></label></div>
      <div class="g2"><label class="f"><span>Pieces</span><input id="n_q" inputmode="numeric" value="1"></label><label class="f"><span>Note</span><input id="n_note" placeholder="e.g. from Pak Budi job"></label></div>
      <div class="mbtns"><button class="btn ghost" data-act="closemodal">Cancel</button><button class="btn primary" data-act="commitleft">Add leftover</button></div>`);
    m._from = from; setTimeout(() => { const x = $('#n_l'); if (x) x.focus(); }, 50);
  }
  function commitLeft() {
    const m = $('#modal'), l = num($('#n_l').value) * F(), w = num($('#n_w').value) * F();
    if (!(l > 0 && w > 0)) { toast('Enter the length and width'); return; }
    S.leftovers.push({ id: uid(), type: ($('#n_type').value || '').trim(), l: +l.toFixed(3), w: +w.toFixed(3), qty: Math.max(1, Math.floor(num($('#n_q').value))), note: $('#n_note').value.trim(), date: today() });
    if (m._from === 'plan') S.order.useLeft = true;
    closeModal(); markDirty(); renderMain(); toast('Leftover added');
  }

  function saleModal(sale, job) {
    const deduct = job ? job.need.filter(x => x.tracked) : [];
    let keepRows = '';
    if (job) {
      keepRows = job.keeps.map((k, i) => `<div class="krow"><label class="kc"><input type="checkbox" data-kk="${i}" checked><span class="cb"></span></label>
        <input inputmode="decimal" data-kl="${i}" value="${esc(len(k.l))}"><span class="times">×</span><input inputmode="decimal" data-kw="${i}" value="${esc(len(k.w))}"><small>${esc(k.type)}</small></div>`).join('');
    }
    const m = modal(`<h2>${sale.id ? 'Edit sale' : 'Save as sale'}</h2>
      <div class="g2"><label class="f"><span>Client</span><input id="f_client" value="${esc(sale.client || '')}"></label><label class="f"><span>Date</span><input type="date" id="f_date" value="${esc(sale.date || today())}"></label></div>
      <label class="f"><span>Items</span><input id="f_items" value="${esc(sale.items || '')}"></label>
      <div class="g2"><label class="f"><span>Revenue</span><input inputmode="decimal" id="f_rev" data-t="money" value="${esc(grp(sale.revenue))}"></label>
      <label class="f"><span>Glass cost</span><input inputmode="decimal" id="f_mat" data-t="money" value="${esc(grp(sale.material))}"></label></div>
      <div class="g2"><label class="f"><span>Other costs</span><input inputmode="decimal" id="f_oth" data-t="money" value="${esc(grp(sale.other))}"></label>
      <label class="f"><span>New sheets used</span><input inputmode="numeric" id="f_sh" value="${esc(sale.sheetCount)}"></label></div>
      ${deduct.length ? `<label class="tog"><span>Take new sheets out of stock<small>${deduct.map(d => `${d.n}× ${esc(d.type)}`).join(', ')}</small></span><input type="checkbox" id="f_ded" checked><i></i></label>` : ''}
      ${job && job.leftUsed.length ? `<label class="tog"><span>Remove used leftovers from storage<small>${job.leftUsed.reduce((a, x) => a + x.n, 0)} piece(s)</small></span><input type="checkbox" id="f_lu" checked><i></i></label>` : ''}
      ${job ? `<div class="keepbox"><b>Leftover glass to keep</b><p class="hint">Untick scrap you'll throw away. Fix the size if you'll trim it differently.</p><div id="krows">${keepRows || '<p class="hint">No reusable offcuts in this plan.</p>'}</div>
        <button class="link" data-act="addkeep">+ Add another piece</button></div>
        <label class="tog"><span>Start a new empty order after saving</span><input type="checkbox" id="f_new"><i></i></label>` : ''}
      <div class="mbtns"><button class="btn ghost" data-act="closemodal">Cancel</button><button class="btn primary" data-act="commitsale">Save sale</button></div>`);
    m._sale = sale; m._job = job;
  }
  function commitSale() {
    const m = $('#modal'), sale = m._sale, job = m._job;
    const rec = Object.assign({}, sale, { id: sale.id || uid(), client: $('#f_client').value.trim(), date: $('#f_date').value || today(), items: $('#f_items').value.trim(),
      revenue: num(parseMoney($('#f_rev').value)), material: num(parseMoney($('#f_mat').value)), other: num(parseMoney($('#f_oth').value)), sheetCount: num($('#f_sh').value) });
    let kept = 0;
    if (job) {
      if ($('#f_ded') && $('#f_ded').checked) job.need.forEach(d => { if (d.tracked) S.glass[d.gi].onHand = Math.max(0, num(S.glass[d.gi].onHand) - d.n); });
      if ($('#f_lu') && $('#f_lu').checked) job.leftUsed.forEach(x => { const lo = S.leftovers.find(z => z.id === x.lid); if (lo) lo.qty = Math.floor(num(lo.qty)) - x.n; });
      S.leftovers = S.leftovers.filter(lo => Math.floor(num(lo.qty)) > 0 || !(num(lo.l) > 0));
      document.querySelectorAll('#krows .krow').forEach(r => {
        const cb = r.querySelector('input[type=checkbox]'); if (!cb || !cb.checked) return;
        const ins = r.querySelectorAll('input[inputmode=decimal]'), l = num(ins[0].value) * F(), w = num(ins[1].value) * F();
        if (!(l > 0 && w > 0)) return;
        const type = r.getAttribute('data-type') || (job.keeps[+cb.getAttribute('data-kk')] || {}).type || glassTypes()[0] || '';
        const note = 'From ' + (rec.client || 'sale') + ' ' + rec.date;
        const ex = S.leftovers.find(z => z.type === type && Math.abs(num(z.l) - l) < 0.5 && Math.abs(num(z.w) - w) < 0.5 && z.note === note);
        if (ex) ex.qty = Math.floor(num(ex.qty)) + 1; else S.leftovers.push({ id: uid(), type, l: +l.toFixed(3), w: +w.toFixed(3), qty: 1, note, date: rec.date });
        kept++;
      });
      if ($('#f_new') && $('#f_new').checked) newOrder();
    }
    const i = S.sales.findIndex(s => s.id === rec.id); if (i >= 0) S.sales[i] = rec; else S.sales.push(rec);
    closeModal(); markDirty(); OPT = null; ui.tab = 'sales'; saveUi(); render(); save();
    if (kept) setTimeout(() => toast(plural(kept, 'leftover piece') + ' added to Stock'), 2300);
  }
  function newOrder() { const l = blankLine(); S.order = { client: '', date: today(), note: '', other: 0, priceBy: S.order.priceBy || 'pc', lines: [l], useLeft: S.order.useLeft, skipLeft: {} }; ui.openLine = l.id; OPT = null; }

  function zoomModal(zi) {
    const z = OPT && OPT.zoomList && OPT.zoomList[zi]; if (!z) return;
    zoom = 2;
    modal(`<div class="rowhead"><h2>${z.label}</h2><div class="zb"><button class="btn sm" data-act="zm" data-v="-1">−</button><button class="btn sm" data-act="zm" data-v="1">+</button><button class="iconsm x" data-act="closemodal">×</button></div></div>
      <div class="zoomwrap"><div id="zin" style="width:${zoom * 100}%">${sheetSVG(z.sh, z.s, z.g)}</div></div>
      <p class="hint">Drag to move around. Dashed teal = leftover to keep · hatched = scrap.</p>`, 'wide');
  }
  function toast(msg) { const t = $('#toast'); if (!t) return; t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200); }

  function doOptimize(deep) {
    if (busy) return; busy = true; renderMain();
    setTimeout(() => {
      try { runOptimize(deep); } catch (err) { toast('Optimize failed: ' + err.message); }
      busy = false; renderMain();
      const el = document.querySelector('.sugs'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (OPT && OPT.variants.length > 1) toast(OPT.variants.length + ' layouts found — pick one');
    }, 40);
  }

  // ---- events ----
  function setPath(path, val) { const p = path.split('.'); let o = S; for (let i = 0; i < p.length - 1; i++) o = o[p[i]]; o[p[p.length - 1]] = val; }
  function getPath(path) { return path.split('.').reduce((o, k) => o == null ? o : o[k], S); }
  function onField(el) {
    const k = el.getAttribute('data-k'); if (!k) return;
    const t = el.getAttribute('data-t'); let v;
    if (t === 'bool') v = el.checked;
    else if (t === 'len') { const s = el.value.trim(); v = s === '' ? '' : +(num(s) * F()).toFixed(4); }
    else if (t === 'money') v = parseMoney(el.value);
    else if (t === 'int') { const s = el.value.trim(); v = s === '' ? '' : Math.max(0, Math.floor(num(s))); }
    else v = el.value;
    setPath(k, v); afterChange(k);
  }
  function afterChange(k) {
    const mm = k.match(/^order\.lines\.(\d+)\./);
    if (/^order\.lines\.\d+\.price$/.test(k)) { const ln = S.order.lines[+mm[1]]; ln.auto = false; const pi = $('#pi-' + mm[1]); if (pi) pi.classList.remove('isauto'); }
    if (mm || /^glass\./.test(k) || /^order\.priceBy/.test(k) || k === 'settings.round') S.order.lines.forEach((ln, i) => refreshLine(i));
    const gm = k.match(/^glass\.(\d+)\.(\w+)$/);
    if (gm) {
      const g = S.glass[+gm[1]], f = gm[2];
      if (f === 'costM2') g.costBy = 'm2';
      else if (f === 'cost') g.costBy = 'sheet';
      else if (f === 'markup') g.sellBy = 'markup';
      else if (f === 'sellM2') g.sellBy = 'price';
      // keep the stored "other side" in sync so data stays complete
      if (g.costBy === 'm2') g.cost = roundMoney(costSheet(g)); else g.costM2 = roundMoney(costM2(g));
      refreshGlass(+gm[1]);
      S.order.lines.forEach((ln, i) => refreshLine(i));
    }
    markDirty(); refreshLive();
  }
  function refreshLine(i) {
    const ln = S.order.lines[i]; if (!ln) return;
    const lt = $('#lt-' + i); if (lt) lt.textContent = unitPrice(ln) > 0 ? money(linePrice(ln)) : '—';
    const pi = $('#pi-' + i); if (pi && isAuto(ln) && document.activeElement !== pi) pi.value = grp(autoUnit(ln) || '');
    const ph = $('#ph-' + i); if (ph) ph.innerHTML = priceHelp(ln);
  }
  function roundMoney(x) { if (!(x > 0)) return ''; return cur().dec === 0 ? Math.round(x) : Math.round(x * 100) / 100; }
  function priceIn(path, v, label, id, isAutoVal) { return `<label class="f"><span>${label}</span><input inputmode="decimal" id="${id}" class="${isAutoVal ? 'isauto' : ''}" data-k="${path}" data-t="money" value="${esc(grp(v))}" placeholder="0"></label>`; }
  function refreshGlass(i) {
    const g = S.glass[i]; if (!g) return;
    const setv = (id, v, auto) => { const el = $('#' + id); if (!el) return; el.classList.toggle('isauto', auto); if (auto && document.activeElement !== el) el.value = v; };
    setv('cm2-' + i, grp(roundMoney(costM2(g))), g.costBy !== 'm2');
    setv('cs-' + i, grp(roundMoney(costSheet(g))), g.costBy === 'm2');
    setv('sp-' + i, grp(roundMoney(sellM2(g))), g.sellBy === 'markup');
    const mk = markupOf(g); setv('mk-' + i, isFinite(mk) ? String(+mk.toFixed(1)) : '', g.sellBy !== 'markup');
    const el = $('#gp-' + i); if (el) el.innerHTML = glassPriceInfo(g);
  }
  function glassPriceInfo(g) {
    const c = costM2(g), sm = sellM2(g), mk = markupOf(g);
    if (!(c > 0) && !(sm > 0)) return '<span class="dim">Enter the buy price to start.</span>';
    if (!(c > 0)) return `<span class="dim">Selling at ${money(sm)}/m² — add the buy price to see your profit.</span>`;
    if (!(sm > 0)) return `<span>Buy ${money(c)}/m² — now set a margin %.</span>`;
    return `<span>${money(c)}</span> + <span>${isFinite(mk) ? (+mk.toFixed(1)) + '%' : '?'}</span> = <b>${money(sm)}/m²</b> <em class="${sm - c >= 0 ? 'pos' : 'neg'}">profit ${money(sm - c)}/m²</em>`;
  }
  document.addEventListener('input', e => { if (e.target.matches('[data-k]')) onField(e.target); });
  document.addEventListener('focusin', e => { const el = e.target; if (el.getAttribute && el.getAttribute('data-t') === 'money' && el.value) { const v = parseMoney(el.value); el.value = v === '' ? '' : String(v); try { el.select(); } catch (er) { } } });
  document.addEventListener('focusout', e => { const el = e.target; if (el.getAttribute && el.getAttribute('data-t') === 'money' && el.value) el.value = grp(parseMoney(el.value)); setTimeout(() => { if (!document.activeElement || !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) applyPendingRemote(); }, 300); });
  document.addEventListener('change', e => {
    const el = e.target;
    if (el.hasAttribute && el.hasAttribute('data-fbstatus')) { const [a, b2] = el.getAttribute('data-fbstatus').split('|'); updateFb(a, b2, { status: el.value }); return; }
    if (el.hasAttribute && el.hasAttribute('data-fbreply')) { const [a, b2] = el.getAttribute('data-fbreply').split('|'); updateFb(a, b2, { reply: el.value.trim() }); return; }
    if (el.id === 's_cur') { S.settings.currency = el.value; markDirty(); renderMain(); toast('Currency: ' + el.value); }
    if (el.id === 's_unit') { S.settings.unit = el.value; markDirty(); settingsModal(); renderMain(); toast('Sizes now in ' + U()); }
    if (el.getAttribute('data-act2') === 'skipleft') { const id = el.getAttribute('data-v'); if (el.checked) delete S.order.skipLeft[id]; else S.order.skipLeft[id] = true; markDirty(); refreshLive(); }
  });

  document.addEventListener('click', e => {
    if (e.target.matches('input,select,textarea,label.lpick *')) { if (!e.target.closest('[data-act="qty"]')) return; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.getAttribute('data-act'), v = b.getAttribute('data-v');
    switch (act) {
      case 'tab': if (ui.tab === v) return; ui.tab = v; saveUi(); if (v === 'admin') loadAdmin(); renderMain(); window.scrollTo(0, 0); break;
      case 'save': saveErr = ''; dirty = true; save(); break;
      case 'retryboot': boot(); break;
      case 'backtomine': openWs(myId).then(() => { ui.tab = 'order'; render(); }); break;
      case 'adminrefresh': loadAdmin(); break;
      case 'adminopen': { const r = ui.admin && ui.admin.rows.find(x => x.id === v); if (dirty) save(); openWs(v, r ? (r.id === myId ? '' : r.name) : '').then(ok => { if (ok) { ui.tab = 'order'; saveUi(); render(); } }); break; }
      case 'adminbk': { const r = ui.admin && ui.admin.rows.find(x => x.id === v); if (dirty) save(); openWs(v, r ? (r.id === myId ? '' : r.name) : '').then(ok => { if (ok) { render(); backupsModal(); } }); break; }
      case 'admincopy': { const d = ui.admin && ui.admin.docs[v]; if (d) copyText(JSON.stringify({ state: d.state, at: d.at }), 'Copied — paste it somewhere safe'); break; }
      case 'backups': backupsModal(); break;
      case 'feedback': feedbackModal(); break;
      case 'doupdate': b.textContent = 'Updating…'; doUpdate(); break;
      case 'fbtype': { fbType = v; const t = $('#fbtext') ? $('#fbtext').value : ''; renderFbModal(myFb == null); if ($('#fbtext')) $('#fbtext').value = t; break; }
      case 'fbsend': sendFeedback(); break;
      case 'snapnow': maybeSnapshot(true).then(() => { toast('Backed up'); backupsModal(); }).catch(() => toast('Backup failed')); break;
      case 'restoresnap':
        if (b.dataset.c) restoreSnap(+v);
        else { b.dataset.c = 1; b.textContent = 'Tap to confirm'; setTimeout(() => { if (b.isConnected) { delete b.dataset.c; b.textContent = 'Restore'; } }, 3000); }
        break;
      case 'copyjson': copyText(JSON.stringify({ state: S, at: Date.now() }), 'Copied — paste it somewhere safe (notes, email)'); break;
      case 'pastejson': modal(`<h2>Restore from text</h2><p class="hint">Paste data you copied earlier with "Copy data as text". What's here now is backed up first.</p><textarea id="pj" rows="6" placeholder='{"state": …}'></textarea><div class="mbtns"><button class="btn ghost" data-act="closemodal">Cancel</button><button class="btn primary" data-act="commitjson">Restore</button></div>`); break;
      case 'commitjson': {
        let st = null; try { const o = JSON.parse($('#pj').value); st = o && o.state ? o.state : o; } catch (err) { }
        if (!st || typeof st !== 'object' || !Array.isArray(st.glass || []) ) { toast("That text isn't valid data"); return; }
        (mode === 'cloud' ? maybeSnapshot(true) : Promise.resolve()).catch(() => { }).then(() => { loadState(clone(st)); closeModal(); markDirty(); render(); toast('Data restored'); });
        break;
      }
      case 'settings': settingsModal(); break;
      case 'closemodal': closeModal(); renderMain(); break;
      case 'qty': {
        const [path, d] = v.split('|'); const cv = Math.max(0, Math.floor(num(getPath(path))) + (+d));
        setPath(path, cv);
        const inp = document.querySelector(`input[data-k="${path}"]`); if (inp) inp.value = cv;
        const sh = document.querySelector(`[data-show="${path}"]`); if (sh) sh.textContent = cv;
        afterChange(path); break;
      }
      case 'openline': ui.openLine = v; renderMain(); break;
      case 'closeline': ui.openLine = null; renderMain(); break;
      case 'addline': { const l = blankLine(); const last = S.order.lines[S.order.lines.length - 1]; if (last) l.type = lineType(last); S.order.lines.push(l); ui.openLine = l.id; markDirty(); renderMain(); const ins = document.querySelectorAll('[data-k$=".l"][data-k^="order.lines"]'); if (ins.length) ins[ins.length - 1].focus(); break; }
      case 'delline': S.order.lines.splice(+v, 1); if (!S.order.lines.length) { const l = blankLine(); S.order.lines.push(l); ui.openLine = l.id; } markDirty(); renderMain(); break;
      case 'priceby': S.order.priceBy = v; markDirty(); renderMain(); break;
      case 'neworder':
        if (b.dataset.c) { newOrder(); markDirty(); renderMain(); toast('New order started'); }
        else { b.dataset.c = 1; b.textContent = 'Tap again to clear'; setTimeout(() => { if (b.isConnected) { delete b.dataset.c; b.textContent = 'New order'; } }, 3000); }
        break;
      case 'addprod': {
        const p = S.products.find(x => x.id === v); if (!p) return;
        const ex = S.order.lines.find(l => num(l.l) === num(p.l) && num(l.w) === num(p.w) && (l.name || '') === (p.name || '') && lineType(l) === (p.type || lineType(l)));
        if (ex) ex.qty = Math.floor(num(ex.qty)) + 1;
        else {
          const blank = S.order.lines.find(l => !(num(l.l) > 0) && !(num(l.w) > 0) && !l.name);
          const nl = { id: uid(), name: p.name, type: p.type || glassTypes()[0] || '', l: p.l, w: p.w, qty: 1, price: p.price, auto: !(num(p.price) > 0) };
          if (blank) Object.assign(blank, nl, { id: blank.id }); else S.order.lines.push(nl);
          ui.openLine = null;
        }
        markDirty(); renderMain(); toast('Added ' + (p.name || len(p.l) + '×' + len(p.w)) + (ex ? ' (now ' + ex.qty + ')' : '')); break;
      }
      case 'saveprod': { const ln = S.order.lines[+v]; if (!ln || !(num(ln.l) > 0)) { toast('Enter a size first'); return; } S.products.push({ id: uid(), name: ln.name, type: lineType(ln), l: ln.l, w: ln.w, price: isAuto(ln) ? '' : ln.price }); markDirty(); renderMain(); toast('Saved to My products ☆'); break; }
      case 'addglass': S.glass.push({ id: uid(), type: '', l: '', w: '', cost: '', costM2: '', costBy: 'm2', onHand: '', sellBy: 'markup', markup: '', sellM2: '' }); markDirty(); renderMain(); break;
      case 'delglass': S.glass.splice(+v, 1); markDirty(); renderMain(); break;
      case 'addproduct': S.products.push({ id: uid(), name: '', type: glassTypes()[0] || '', l: '', w: '', price: '' }); markDirty(); renderMain(); break;
      case 'delprod': S.products.splice(+v, 1); markDirty(); renderMain(); break;
      case 'openleft': ui.openLeft = v; renderMain(); break;
      case 'closeleft': ui.openLeft = null; renderMain(); break;
      case 'delleft': S.leftovers.splice(+v, 1); ui.openLeft = null; markDirty(); renderMain(); break;
      case 'addleft': leftModal(v); break;
      case 'commitleft': commitLeft(); break;
      case 'useleft': S.order.useLeft = v === '1'; markDirty(); renderMain(); break;
      case 'autoprice': { const ln = S.order.lines.find(x => x.id === v); if (ln) { ln.auto = true; markDirty(); renderMain(); } break; }
      case 'optimize': doOptimize(false); break;
      case 'deep': doOptimize(true); break;
      case 'pickvar': OPT.sel = +v; renderMain(); break;
      case 'zoom': zoomModal(+v); break;
      case 'zm': { zoom = Math.max(1, Math.min(6, zoom + (+v))); const z = $('#zin'); if (z) z.style.width = zoom * 100 + '%'; break; }
      case 'addkeep': {
        const box = $('#krows'); const ph = box.querySelector('p'); if (ph) ph.remove();
        const t = orderTypes()[0] || glassTypes()[0] || '';
        box.insertAdjacentHTML('beforeend', `<div class="krow" data-type="${esc(t)}"><label class="kc"><input type="checkbox" checked><span class="cb"></span></label><input inputmode="decimal" placeholder="L"><span class="times">×</span><input inputmode="decimal" placeholder="W"><small>${esc(t)}</small></div>`);
        break;
      }
      case 'record': {
        if (isStale()) { toast('Tap OPTIMIZE! first'); return; }
        const vv = OPT.variants[OPT.sel], E = econ(vv);
        const need = Object.keys(E.need).map(gi => { const gl = S.glass[gi]; return { gi: +gi, n: E.need[gi], type: gl.type + ' ' + len(gl.l) + '×' + len(gl.w), tracked: String(gl.onHand == null ? '' : gl.onHand).trim() !== '' }; });
        const leftUsed = Object.keys(E.leftList).map(lid => ({ lid, n: E.leftList[lid] }));
        const keeps = []; vv.groups.forEach(g => (g.sheets || []).forEach(sh => sh.keep.forEach(f => keeps.push({ type: g.type, l: Math.max(f.w, f.h), w: Math.min(f.w, f.h) }))));
        const items = E.lines.map(x => `${Math.floor(num(x.ln.qty))}× ${x.ln.name ? x.ln.name + ' ' : ''}${len(x.ln.l)}×${len(x.ln.w)}`).join(', ') + ' ' + U();
        saleModal({ client: S.order.client, date: S.order.date || today(), items, revenue: Math.round(E.revenue * 100) / 100, material: Math.round(E.material * 100) / 100, other: E.other, sheetCount: E.newSheets }, { need, leftUsed, keeps });
        break;
      }
      case 'commitsale': commitSale(); break;
      case 'manual': saleModal({ date: today(), revenue: '', material: '', other: '', sheetCount: '' }, null); break;
      case 'editsale': { const s = S.sales.find(x => x.id === v); if (s) saleModal(clone(s), null); break; }
      case 'delsale':
        if (b.dataset.c) { S.sales = S.sales.filter(x => x.id !== v); markDirty(); renderMain(); save(); }
        else { b.dataset.c = 1; b.textContent = 'Tap again to delete'; setTimeout(() => { if (b.isConnected) { delete b.dataset.c; b.textContent = 'Delete'; } }, 3000); }
        break;
      case 'csv': {
        const q = x => '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"';
        const rows = [['Date', 'Client', 'Items', 'New sheets', 'Revenue', 'Glass cost', 'Other cost', 'Profit']].concat(S.sales.map(s => [s.date, s.client, s.items, s.sheetCount, num(s.revenue), num(s.material), num(s.other), num(s.revenue) - num(s.material) - num(s.other)]));
        try { navigator.clipboard.writeText(rows.map(r => r.map(q).join(',')).join('\n')).then(() => toast('Copied — paste into Excel'), () => toast('Copy blocked by browser')); } catch (err) { toast('Copy blocked by browser'); }
        break;
      }
    }
  });

  // ---- boot ----
  window.addEventListener('pagehide', () => { if (dirty) flush(); });
  checkJustUpdated();
  boot();
})();
