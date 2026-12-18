// In-memory stand-in for Claude's `db` and `user` capabilities that enforces the SAME
// rules as capabilities.json: owner reads/writes everything; everyone else only their
// own ws/<id>, bk/<id>/..., fb/<id>; meta/* readable by all, writable by owner.
window.__mk = function (cfg) {
  const store = cfg.store || {}; const subs = {};
  const can = (path, write) => {
    const seg = path.split('/');
    if (cfg.owner) return true;
    if (seg[0] === 'meta') return !write;
    if (['ws', 'bk', 'fb'].includes(seg[0])) return seg[1] === cfg.id && (!write || cfg.write !== false);
    return !write;
  };
  const snap = (p) => { const d = store[p], ok = d && can(p, false); return { id: p.split('/').pop(), exists: !!ok, data: () => ok ? JSON.parse(JSON.stringify(d)) : undefined, metadata: { fromCache: false, hasPendingWrites: false } }; };
  const docRef = (p) => ({ id: p.split('/').pop(), path: p,
    get: async () => snap(p),
    set: async (b) => { if (!can(p, true)) throw { code: 'invalid_argument', message: 'denied' }; store[p] = JSON.parse(JSON.stringify(b)); (subs[p] || []).forEach(f => f(snap(p))); },
    update: async (b) => { if (!can(p, true)) throw { code: 'invalid_argument' }; Object.assign(store[p], b); },
    delete: async () => { if (!can(p, true)) throw { code: 'invalid_argument' }; delete store[p]; },
    onSnapshot: (n) => { (subs[p] = subs[p] || []).push(n); setTimeout(() => n(snap(p)), 10); return () => {}; },
    collection: (c) => colRef(p + '/' + c) });
  const colRef = (p) => ({ path: p, doc: (id) => docRef(p + '/' + id),
    get: async () => { const n = p.split('/').length + 1; const docs = Object.keys(store).filter(k => k.startsWith(p + '/') && k.split('/').length === n && can(k, false)).map(snap); return { docs, size: docs.length, empty: !docs.length }; } });
  const user = { id: async () => cfg.id, isOwner: () => !!cfg.owner, profiles: async (ids) => Object.fromEntries(ids.map(i => [i, { name: cfg.names && cfg.names[i] || i }])) };
  window.__store = store;
  window.claude = { use: async (n) => cfg.signedOut ? null : (n === 'db' ? docRefRoot() : n === 'user' ? user : null) };
  function docRefRoot() { return { doc: docRef, collection: colRef }; }
};
