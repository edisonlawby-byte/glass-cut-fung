'use strict';
const { randomBytes, scryptSync, timingSafeEqual, createHmac } = require('node:crypto');
const ACCOUNTS = ['admin', 'fung'];
const COOKIE = '__Host-glass_session';
const TTL = 60 * 60 * 12;
const fail = (status, message) => Object.assign(new Error(message), { status });
const copy = x => JSON.parse(JSON.stringify(x));
function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) throw fail(400, 'Use a password with 12 to 128 characters.');
  const salt = randomBytes(16).toString('hex');
  return 'scrypt$' + salt + '$' + scryptSync(password, salt, 64).toString('hex');
}
function validHash(value) { return /^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(value || ''); }
function verifyPassword(password, hash) {
  if (typeof password !== 'string' || password.length > 128 || !validHash(hash)) return false;
  const [, salt, key] = hash.split('$');
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(key, 'hex'));
}
function emptyStore() { return { workspaces: {}, feedback: {}, backups: {}, passwords: {}, versions: {}, attempts: {}, audit: [] }; }
function snapshot(store, user, force, now) {
  const ws = store.workspaces[user]; if (!ws) return;
  const list = store.backups[user] || [];
  if (!force && list.length && now - list[0].at < 3600000) return;
  const next = { slot: randomBytes(8).toString('hex'), at: now, state: copy(ws.state) };
  store.backups[user] = [next, ...list].slice(0, 8);
}
function validateState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state) || !state.settings || !state.order || !Array.isArray(state.order.lines) || !['glass', 'sales', 'products', 'leftovers'].every(k => Array.isArray(state[k]))) throw fail(400, 'Invalid workspace file.');
  if (Buffer.byteLength(JSON.stringify(state)) > 250000) throw fail(413, 'Workspace is too large. Export old records first.');
  return copy(state);
}
function createHandler({ storage, env = process.env, now = () => Date.now() }) {
  // For this two-person app, initial passwords may be provisioned as Vercel
  // secrets. Only scrypt hashes are written to application storage.
  const configured = {};
  for (const id of ACCOUNTS) {
    const prefix = id === 'admin' ? 'ADMIN' : 'USER';
    if (validHash(env[prefix + '_PASSWORD_HASH'])) configured[id] = env[prefix + '_PASSWORD_HASH'];
    else {
      const password = env[prefix + '_PASSWORD'];
      if (typeof password === 'string' && password.length >= 12 && password.length <= 128 && env.SESSION_SECRET?.length >= 32) {
        const salt = createHmac('sha256', env.SESSION_SECRET).update('initial-password:' + id).digest('hex').slice(0,32);
        configured[id] = 'scrypt$' + salt + '$' + scryptSync(password, salt, 64).toString('hex');
      }
    }
  }
  const initialHash = id => configured[id];
  const credential = (store, id) => store.passwords[id] || initialHash(id);
  const version = (store, id) => (store.versions[id] || 0) + ':' + createHmac('sha256', env.SESSION_SECRET).update(credential(store, id)).digest('hex');
  const sign = value => createHmac('sha256', env.SESSION_SECRET).update(value).digest('base64url');
  function session(store, id) {
    const value = Buffer.from(JSON.stringify({ id, exp: now() + TTL * 1000, version: version(store, id), nonce: randomBytes(12).toString('hex') })).toString('base64url');
    return value + '.' + sign(value);
  }
  function identity(req, store) {
    const cookie = String(req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(COOKIE + '='));
    if (!cookie) throw fail(401, 'Please sign in.');
    const [value, mac] = cookie.slice(COOKIE.length + 1).split('.');
    if (!value || !mac || value.length > 2000) throw fail(401, 'Please sign in.');
    const expected = Buffer.from(sign(value)), actual = Buffer.from(mac);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw fail(401, 'Please sign in.');
    let data; try { data = JSON.parse(Buffer.from(value, 'base64url').toString()); } catch (_) { throw fail(401, 'Please sign in.'); }
    if (!ACCOUNTS.includes(data.id) || data.exp <= now() || data.version !== version(store, data.id)) throw fail(401, 'Please sign in again.');
    return data.id;
  }
  async function mutate(fn) {
    for (let n = 0; n < 5; n++) {
      const loaded = await storage.read();
      const store = loaded.data || emptyStore();
      const result = fn(store);
      try { await storage.write(store, loaded.etag); return result; }
      catch (error) { if (error.code !== 'CONFLICT') throw error; }
    }
    throw fail(409, 'Another save is in progress. Try again.');
  }
  function target(body, user) {
    const id = body.user || user;
    if (!ACCOUNTS.includes(id) || (user !== 'admin' && id !== user)) throw fail(403, 'Access denied.');
    return id;
  }
  const audit = (store, actor, action, user) => { store.audit = [{ at: now(), actor, action, user }, ...store.audit].slice(0, 100); };
  function readDocument(store, p, user) {
    const [kind, id, sub, slot, extra] = String(p).split('/');
    if (p === 'meta/app') return { version: 8, notes: '' };
    target({ user: id }, user);
    if (kind === 'ws' && !sub) return store.workspaces[id] || null;
    if (kind === 'fb' && !sub) return { items: store.feedback[id] || [] };
    if (kind === 'bk' && user === 'admin') {
      const list = store.backups[id] || [];
      if (!sub) return { list: list.map(x => ({ slot: x.slot, at: x.at, sales: x.state.sales.length, lines: x.state.order.lines.length, leftovers: x.state.leftovers.length })) };
      if (sub === 'snaps' && slot?.startsWith('s') && !extra) return list.find(x => 's' + x.slot === slot) || null;
    }
    throw fail(403, 'Access denied.');
  }
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    const send = (status, data) => { res.statusCode = status; res.end(JSON.stringify(data)); };
    try {
      if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32 || !ACCOUNTS.every(id => validHash(initialHash(id))) || !storage) throw fail(503, 'The owner needs to finish account setup in Vercel.');
      if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); throw fail(405, 'Method not allowed.'); }
      const allowedOrigin = env.APP_ORIGIN?.replace(/\/$/, '');
      if (!allowedOrigin) throw fail(503, 'The owner needs to set APP_ORIGIN in Vercel.');
      if (req.headers.origin !== allowedOrigin || !String(req.headers['content-type'] || '').startsWith('application/json')) throw fail(403, 'Open the app using its main website address.');
      let body = req.body;
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch (_) { throw fail(400, 'Invalid request.'); } }
      if (!body || typeof body !== 'object' || Buffer.byteLength(JSON.stringify(body)) > 280000) throw fail(413, 'Request is too large.');
      const action = body.action;
      if (action === 'logout') {
        res.setHeader('Set-Cookie', COOKIE + '=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0');
        return send(200, { ok: true });
      }
      if (action === 'login') {
        const account = ACCOUNTS.includes(body.username) ? body.username : 'unknown';
        // Persistent account throttling survives cold starts and applies across instances.
        const permitted = await mutate(store => {
          const a = store.attempts[account];
          if (a && a.until > now() && a.count >= 8) return false;
          store.attempts[account] = { count: a && a.until > now() ? a.count + 1 : 1, until: a && a.until > now() ? a.until : now() + 900000 };
          return true;
        });
        if (!permitted) throw fail(429, 'Too many attempts. Wait 15 minutes before trying again.');
        const store = (await storage.read()).data || emptyStore();
        const ok = verifyPassword(body.password, credential(store, account === 'unknown' ? 'fung' : account));
        if (account === 'unknown' || !ok) throw fail(401, 'Username or password is incorrect.');
        await mutate(s => { delete s.attempts[account]; });
        res.setHeader('Set-Cookie', COOKIE + '=' + session(store, account) + '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=' + TTL);
        return send(200, { id: account, admin: account === 'admin' });
      }
      const loaded = await storage.read(); const store = loaded.data || emptyStore();
      const user = identity(req, store);
      if (action === 'session') return send(200, { id: user, admin: user === 'admin' });
      if (action === 'get') return send(200, { document: readDocument(store, body.path, user) });
      if (action === 'list') {
        if (user !== 'admin' || !['ws', 'fb'].includes(body.collection)) throw fail(403, 'Access denied.');
        const data = body.collection === 'ws' ? store.workspaces : store.feedback;
        return send(200, { documents: ACCOUNTS.map(id => ({ id, data: body.collection === 'ws' ? data[id] || { state: null, at: 0, revision: 0 } : { items: data[id] || [] } })) });
      }
      if (action === 'save') {
        const id = target(body, user), state = validateState(body.state);
        const result = await mutate(s => {
          identity(req, s);
          const old = s.workspaces[id];
          if ((old?.revision || 0) !== body.revision) throw fail(409, 'This workspace changed on another device. Download your work, then reload to get the latest saved version.');
          snapshot(s, id, false, now());
          const ws = { state, at: now(), revision: (old?.revision || 0) + 1, by: user, sid: String(body.sid || '').slice(0, 100) };
          s.workspaces[id] = ws;
          if (!old) snapshot(s, id, true, now());
          if (id !== user) audit(s, user, 'save', id);
          return ws;
        });
        return send(200, { document: result });
      }
      if (action === 'feedback') {
        const id = target(body, user);
        await mutate(s => {
          identity(req, s);
          const items = s.feedback[id] || [];
          if (body.item) {
            if (id !== user || !['idea', 'problem', 'question'].includes(body.item.type) || typeof body.item.text !== 'string' || body.item.text.trim().length < 3) throw fail(400, 'Write a feedback message.');
            if (items.length >= 200) throw fail(400, 'Feedback is full. Ask the admin to export the messages.');
            items.push({ id: randomBytes(10).toString('hex'), at: now(), text: body.item.text.slice(0,2000), type: body.item.type, page: String(body.item.page || '').slice(0,30), status: 'new', reply: '' });
          } else {
            if (user !== 'admin') throw fail(403, 'Access denied.');
            const item = items.find(x => x.id === body.id);
            if (!item) throw fail(404, 'Feedback not found.');
            if (body.patch?.reply !== undefined) item.reply = String(body.patch.reply).slice(0,2000);
            if (['new','planned','done','wontdo'].includes(body.patch?.status)) item.status = body.patch.status;
          }
          s.feedback[id] = items;
        });
        return send(200, { ok: true });
      }
      if (action === 'snapshot' || action === 'restore') {
        if (user !== 'admin') throw fail(403, 'Only the admin can restore backups.');
        const id = target(body, user);
        await mutate(s => {
          identity(req, s);
          const ws = s.workspaces[id]; if (!ws) throw fail(404, 'No workspace saved yet.');
          if ((ws.revision || 0) !== body.revision) throw fail(409, 'Workspace changed. Reload before restoring.');
          const backup = action === 'restore' ? copy((s.backups[id] || []).find(x => x.slot === body.slot) || null) : null;
          if (action === 'restore' && !backup) throw fail(404, 'Backup no longer available.');
          snapshot(s, id, true, now());
          if (backup) s.workspaces[id] = { state: backup.state, at: now(), revision: ws.revision + 1, by: user, sid: '' };
          audit(s, user, action, id);
        });
        return send(200, { ok: true });
      }
      if (action === 'password') {
        const id = target(body, user);
        if (id === user && !verifyPassword(body.current, credential(store, user))) throw fail(401, 'Current password is incorrect.');
        if (user !== 'admin' && id !== user) throw fail(403, 'Access denied.');
        const hash = hashPassword(body.password);
        await mutate(s => {
          identity(req, s);
          if (id === user && !verifyPassword(body.current, credential(s, user))) throw fail(401, 'Current password is incorrect.');
          s.passwords[id] = hash; s.versions[id] = (s.versions[id] || 0) + 1; delete s.attempts[id]; audit(s, user, 'password', id);
        });
        if (id === user) res.setHeader('Set-Cookie', COOKIE + '=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0');
        return send(200, { ok: true });
      }
      if (action === 'audit' && user === 'admin') return send(200, { events: store.audit });
      throw fail(400, 'Unknown action.');
    } catch (error) {
      send(error.status || 503, { error: error.status ? error.message : 'Storage is unavailable. Your changes have not been saved. Try again shortly.' });
    }
  };
}
module.exports = { createHandler, hashPassword, verifyPassword, emptyStore };
