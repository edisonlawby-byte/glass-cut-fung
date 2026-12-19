  // Included inside the app closure by build.js.
  let revision = 0, pollTimer = null, signedIn = false, conflict = false;
  async function request(action, data = {}) {
    const response = await fetch('/api/app', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...data }) });
    const result = await response.json().catch(() => ({ error: 'Cannot reach the server.' }));
    if (!response.ok) throw Object.assign(new Error(result.error || 'Request failed.'), { status: response.status });
    return result;
  }
  function loginScreen(message = '') {
    signedIn = false; clearInterval(pollTimer); clearTimeout(saveT);
    $('#root').innerHTML = `<section class="login"><div class="eyebrow">Glass workshop</div><h1>Glass Cut & Profit</h1><p>Plan the job. Reuse your glass. Know your profit.</p><form id="login-form"><label class="f"><span>Username</span><input name="username" autocomplete="username" required placeholder="admin or fung"></label><label class="f"><span>Password</span><input type="password" name="password" autocomplete="current-password" required maxlength="128"></label><p id="login-error" role="status">${esc(message)}</p><button class="btn primary wide" type="submit">Sign in</button></form><p class="hint">Two private accounts. Ask the admin if you need help signing in.</p></section>`;
    $('#login-form').addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget, button = form.querySelector('button'); button.disabled = true;
      try {
        await request('login', { username: form.elements.username.value.trim().toLowerCase(), password: form.elements.password.value });
        form.reset(); await boot();
      } catch (error) { $('#login-error').textContent = error.message; }
      finally { button.disabled = false; }
    });
  }
  const asSnapshot = document => ({ exists: !!document, data: () => document, metadata: { hasPendingWrites: false } });
  function createDatabase() {
    return {
      doc(path) { return { async get() { return asSnapshot((await request('get', { path })).document); } }; },
      collection(collection) { return { async get() { return { docs: (await request('list', { collection })).documents.map(x => ({ id: x.id, data: () => x.data })) }; } }; }
    };
  }
  function writeLocal() { /* Existing device-only records are kept untouched for explicit import. */ }
  function markDirty() {
    if (!signedIn || readOnly) return;
    dirty = true; saveErr = ''; renderSave(); clearTimeout(saveT);
    saveT = setTimeout(flush, 1000);
  }
  function save() { clearTimeout(saveT); return flush(); }
  async function flush() {
    if (!signedIn || !dirty || readOnly || conflict) return false;
    if (writing) return false;
    writing = true; dirty = false; renderSave();
    try {
      const result = await request('save', { user: wsId, state: clone(S), revision, sid: SID });
      revision = result.document.revision; lastWriteAt = result.document.at;
      saveErr = '';
    } catch (error) {
      dirty = true; conflict = error.status === 409; saveErr = error.message;
    }
    writing = false; renderSave(); renderBanner();
    if (dirty && !saveErr) { clearTimeout(saveT); saveT = setTimeout(flush, 50); }
    return !dirty && !saveErr;
  }
  async function settle() {
    if (writing) { toast('Saving. Please try again in a moment.'); return false; }
    if (dirty && !(await save())) { toast('Download your work before leaving. The last save failed.'); return false; }
    return true;
  }
  async function loadSnapIndex(id) {
    return ((await request('get', { path: 'bk/' + id })).document || {}).list || [];
  }
  async function maybeSnapshot(force) {
    if (!force) return; // The server takes snapshots atomically with workspace saves.
    if (!(await settle())) throw new Error('Unsaved work');
    await request('snapshot', { user: wsId, revision });
  }
  async function openWs(id, name) {
    if (signedIn && S && !(await settle())) return false;
    const data = (await request('get', { path: 'ws/' + id })).document;
    loadState(data?.state ? clone(data.state) : cleanTemplate());
    revision = data?.revision || 0; lastWriteAt = data?.at || 0;
    wsId = id; wsName = name || (id === 'fung' ? 'Fung' : 'Admin');
    mode = 'cloud'; dirty = false; conflict = false; saveErr = ''; pendingRemote = null;
    readOnly = isOwner && wsId !== myId;
    render(); return true;
  }
  function applyPendingRemote() {
    if (pendingRemote && !dirty && !writing) {
      const next = pendingRemote; pendingRemote = null;
      loadState(clone(next.state)); revision = next.revision; lastWriteAt = next.at; render();
    }
  }
  async function pollWorkspace() {
    if (!signedIn || dirty || writing || document.hidden || $('#modal.show')) return;
    try {
      const data = (await request('get', { path: 'ws/' + wsId })).document;
      if (!data || data.revision <= revision) return;
      pendingRemote = data;
      if (!/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '')) applyPendingRemote();
    } catch (_) { /* A failed read never switches to device-only storage. */ }
  }
  async function doUpdate() { if (await settle()) location.reload(); }
  function checkJustUpdated() {}
  async function boot() {
    renderLoading();
    try {
      const session = await request('session');
      myId = session.id; isOwner = session.admin;
      db = createDatabase(); usr = { profiles: async () => ({ admin: { name: 'Admin' }, fung: { name: 'Fung' } }) };
      ui.tab = isOwner ? 'admin' : 'order';
      await openWs(myId); signedIn = true;
      if (isOwner) await loadAdmin();
      clearInterval(pollTimer); pollTimer = setInterval(pollWorkspace, 30000);
    } catch (error) { loginScreen(error.status === 401 ? '' : error.message); }
  }
  function download(name, text, type = 'application/json') {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = document.createElement('a'); link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function csvText(state) {
    const safe = value => {
      let text = String(value == null ? '' : value);
      if (/^[\s]*[=+@-]/.test(text) && typeof value !== 'number') text = "'" + text;
      return '"' + text.replace(/"/g, '""') + '"';
    };
    const rows = [['Date','Client','Items','New sheets','Revenue','Glass cost','Other costs','Profit']].concat(state.sales.map(x => [x.date,x.client,x.items,x.sheetCount,num(x.revenue),num(x.material),num(x.other),num(x.revenue)-num(x.material)-num(x.other)]));
    return '\ufeff' + rows.map(row => row.map(safe).join(',')).join('\r\n');
  }
  async function logout() {
    if (!(await settle())) return;
    try { await request('logout'); S = null; dirty = false; ui.admin = null; myFb = null; loginScreen(); }
    catch (error) { toast(error.message); }
  }
  function passwordModal(target = myId) {
    modal(`<h2>${target === myId ? 'Change your password' : 'Reset Fung’s password'}</h2><form id="password-form">${target === myId ? '<label class="f"><span>Current password</span><input type="password" name="current" autocomplete="current-password" required></label>' : '<p class="hint">His saved data stays in place. Existing sessions will be signed out.</p>'}<label class="f"><span>New password · at least 12 characters</span><input type="password" name="password" autocomplete="new-password" minlength="12" maxlength="128" required></label><label class="f"><span>Confirm new password</span><input type="password" name="confirm" autocomplete="new-password" minlength="12" required></label><p id="password-error" role="status"></p><div class="mbtns"><button type="button" class="btn" data-act="closemodal">Cancel</button><button type="submit" class="btn primary">Save password</button></div></form>`);
    $('#password-form').addEventListener('submit', async event => {
      event.preventDefault(); const form = event.currentTarget;
      if (form.elements.password.value !== form.elements.confirm.value) { $('#password-error').textContent = 'Passwords do not match.'; return; }
      if (!(await settle())) return;
      const button = form.querySelector('[type=submit]'); button.disabled = true;
      try {
        await request('password', { user: target, current: form.elements.current?.value, password: form.elements.password.value });
        form.reset();
        if (target === myId) { S = null; loginScreen('Password changed. Sign in again.'); }
        else { closeModal(); toast('Password reset. Share the new password with Fung privately.'); }
      } catch (error) { $('#password-error').textContent = error.message; }
      finally { button.disabled = false; }
    });
  }
  function importLocal() {
    let old;
    try { old = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null'); } catch (_) {}
    if (!old?.state) { toast('No old records found in this browser.'); return; }
    modal(`<h2>Import previous device records</h2><p>This browser has ${num(old.state.sales?.length)} sales and ${num(old.state.leftovers?.length)} leftovers. Import into <b>${esc(wsName)}</b>?</p><p class="hint">This replaces the open workspace. A server backup is kept if it already has records. The old browser copy is preserved.</p><div class="mbtns"><button class="btn" data-act="closemodal">Cancel</button><button class="btn primary" data-act="importconfirm">Import these records</button></div>`);
  }
  async function commitImport() {
    if (readOnly) return;
    try {
      if (!(await settle())) return;
      const old = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null');
      if (!old?.state) throw new Error('No records found.');
      if (revision > 0 && isOwner) await maybeSnapshot(true);
      loadState(clone(old.state)); dirty = true;
      await save(); closeModal(); render(); toast(saveErr || 'Imported and saved.');
    } catch (error) { toast(error.message); }
  }
  function renderBanner() {
    const banner = $('#banner'); if (!banner) return;
    let html = '';
    if (isOwner && wsId !== myId) html += `<div class="banner adminbn"><span>Fung’s workspace · ${readOnly ? 'viewing' : 'editing'}</span><button class="btn sm" data-act="toggleedit">${readOnly ? 'Enable editing' : 'Finish editing'}</button><button class="btn sm" data-act="backtomine">My workspace</button></div>`;
    if (saveErr) html += `<div class="banner warnbn"><span>${esc(saveErr)}</span><button class="btn sm" data-act="downloadjson">Download unsaved work</button></div>`;
    banner.innerHTML = html;
  }
  async function backupsModal() {
    if (!isOwner) { toast('Ask the admin to recover a backup.'); return; }
    modal('<h2>Backups</h2><p>Loading…</p>');
    try {
      const list = await loadSnapIndex(wsId);
      modal(`<div class="rowhead"><h2>Backups · ${esc(wsName)}</h2><button class="iconsm" data-act="closemodal">×</button></div><p class="hint">Up to eight snapshots are saved as the workspace changes, at most once an hour. A restore first saves the current version.</p>${list.map(x => `<div class="bkrow"><div><b>${when(x.at)}</b><small>${x.sales} sales · ${x.leftovers} leftovers</small></div><button class="btn sm" data-act="restoresnap" data-v="${esc(x.slot)}">Restore</button></div>`).join('') || '<p>No backups yet.</p>'}<button class="btn" data-act="snapnow">Back up now</button>`);
    } catch (error) { closeModal(); toast(error.message); }
  }
  async function restoreSnap(slot) {
    try {
      if (!(await settle())) return;
      await request('restore', { user: wsId, slot, revision });
      await openWs(wsId, wsName); closeModal(); toast('Backup restored.');
    } catch (error) { toast(error.message); }
  }
