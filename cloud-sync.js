// Netlify Identity + Functions + Blobs adapter. Identity is verified server-side.
const CLOUD_KINDS = ['contacts', 'leads', 'deals', 'activities'];
const CLOUD_EMPTY_DATA = () => ({ contacts: [], leads: [], deals: [], activities: [] });
const CRM_OWNER_EMAIL = 'minazp3c@gmail.com';
let netlifyUser = null;
let cloudBaseline = new Map();
let cloudSyncQueue = Promise.resolve();
let cloudSyncBusy = false;
let cloudRefreshRequested = false;
let cloudPollTimer = null;
let cloudVersion = 0;

function updateCloudStatus(status) {
  const label = document.getElementById('cloudStatus');
  if (label) label.textContent = status;
}

function setCloudIdentity(user) {
  const account = document.getElementById('accountName');
  const accountEmail = document.getElementById('accountEmail');
  if (account) account.textContent = user?.user_metadata?.full_name || user?.userMetadata?.full_name || user?.name || user?.email || 'Conta';
  if (accountEmail) accountEmail.textContent = user?.email || '';
}

function validUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ''));
}

function ensureCloudRecordIds(dataset) {
  for (const kind of CLOUD_KINDS) {
    for (const record of dataset[kind] || []) {
      if (!validUuid(record.id)) record.id = crypto.randomUUID();
    }
  }
  return dataset;
}

function flattenRecords(dataset) {
  const rows = new Map();
  for (const kind of CLOUD_KINDS) {
    for (const record of dataset[kind] || []) {
      if (!validUuid(record.id)) record.id = crypto.randomUUID();
      rows.set(`${kind}:${record.id}`, structuredClone(record));
    }
  }
  return rows;
}

function rowsToDataset(rows) {
  const result = CLOUD_EMPTY_DATA();
  for (const row of rows || []) {
    if (!result[row.kind]) continue;
    result[row.kind].push(row.record);
  }
  return result;
}

function localBackup() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function countRecords(dataset) {
  return CLOUD_KINDS.reduce((sum, kind) => sum + (dataset?.[kind]?.length || 0), 0);
}

function canManageCrmUsers() {
  const email = String(netlifyUser?.email || '').toLowerCase();
  return email === CRM_OWNER_EMAIL || netlifyUser?.roles?.includes('rrico-admin') === true;
}

async function crmUsersRequest(method = 'GET', payload = null) {
  if (!canManageCrmUsers()) throw new Error('Somente o administrador pode gerenciar contas.');
  const response = await fetch('/.netlify/functions/crm-users', {
    method,
    headers: payload ? { 'Content-Type': 'application/json' } : {},
    body: payload ? JSON.stringify(payload) : undefined,
    cache: 'no-store',
    credentials: 'same-origin'
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Erro HTTP ${response.status}`);
  return result;
}

async function loadCrmUsers() {
  const target = document.getElementById('crmUsersList');
  if (!target || !canManageCrmUsers()) return;
  target.innerHTML = '<p class="muted">Carregando usuários…</p>';
  try {
    const { users = [] } = await crmUsersRequest('GET');
    target.innerHTML = `<table><thead><tr><th>NOME</th><th>E-MAIL</th><th>ACESSO</th></tr></thead><tbody>${users.map(user => {
      const name = user.user_metadata?.full_name || user.userMetadata?.full_name || user.email || 'Usuário';
      const roles = user.app_metadata?.roles || user.appMetadata?.roles || [];
      const access = roles.includes('rrico-admin') ? 'Administrador' : 'CRM compartilhado';
      return `<tr><td>${esc(name)}</td><td>${esc(user.email || '')}</td><td>${esc(access)}</td></tr>`;
    }).join('') || '<tr><td colspan="3" class="empty">Nenhum usuário encontrado.</td></tr>'}</tbody></table>`;
  } catch (error) {
    target.innerHTML = `<p class="muted">${esc(error.message || 'Não foi possível carregar os usuários.')}</p>`;
  }
}

async function createCrmUser(payload) {
  return crmUsersRequest('POST', payload);
}

window.RRICOUserAdmin = {
  canManageUsers: canManageCrmUsers,
  loadUsers: loadCrmUsers,
  createUser: createCrmUser
};

async function cloudRequest(method = 'GET', payload = null, version = null) {
  if (!netlifyUser) throw new Error('Entre na conta antes de sincronizar.');
  const url = version === null ? '/.netlify/functions/crm-records' : `/.netlify/functions/crm-records?version=${encodeURIComponent(version)}`;
  const response = await fetch(url, {
    method,
    headers: {
      ...(payload ? { 'Content-Type': 'application/json' } : {})
    },
    body: payload ? JSON.stringify(payload) : undefined,
    cache: 'no-store',
    credentials: 'same-origin'
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Erro HTTP ${response.status}`);
  if (Number.isInteger(result.version)) cloudVersion = result.version;
  return result;
}

function baselineFromRows(rows) {
  return new Map((rows || []).map(row => [
    `${row.kind}:${row.record.id}`,
    JSON.stringify(row.record)
  ]));
}

async function startCloudSession(user) {
  netlifyUser = user;
  setCloudIdentity(user);
  updateCloudStatus('Carregando dados compartilhados…');
  try {
    const result = await cloudRequest('GET');
    cloudVersion = Number(result.version || 0);
    const local = localBackup();
    const remoteRows = result.records || [];
    if (remoteRows.length) {
      if (local && countRecords(local) && !localStorage.getItem(`${KEY}-netlify-backup`)) {
        localStorage.setItem(`${KEY}-netlify-backup`, JSON.stringify(local));
      }
      data = rowsToDataset(remoteRows);
      cloudBaseline = baselineFromRows(remoteRows);
    } else if (local && countRecords(local)) {
      const approved = confirm(`O espaço Netlify está vazio. Encontrei ${countRecords(local)} registro(s) salvos neste navegador. Deseja copiá-los para a conta compartilhada?`);
      if (approved) {
        data = ensureCloudRecordIds(structuredClone(local));
        cloudBaseline = new Map();
        const ok = await syncCloudDiff();
        if (!ok) throw new Error('Não foi possível importar os dados locais.');
      } else {
        data = CLOUD_EMPTY_DATA();
        cloudBaseline = new Map();
        localStorage.setItem(KEY, JSON.stringify(data));
      }
    } else {
      // The built-in seed data is only a demo. Do not silently put it in the shared CRM.
      data = CLOUD_EMPTY_DATA();
      cloudBaseline = new Map();
      localStorage.setItem(KEY, JSON.stringify(data));
    }
    login();
    updateCloudStatus('Sincronizado • atualização automática');
    startCloudPolling();
  } catch (error) {
    netlifyUser = null;
    updateCloudStatus('Falha ao conectar');
    toast(error.message || 'Não foi possível abrir o espaço compartilhado.');
    window.CRMIdentity?.logout().catch(() => {});
  }
}

async function refreshCloudRecords() {
  if (!netlifyUser || cloudSyncBusy) { cloudRefreshRequested = true; return; }
  try {
    const result = await cloudRequest('GET', null, cloudVersion);
    if (!result.changed) {
      updateCloudStatus('Sincronizado • atualização automática');
      return;
    }
    const rows = result.records || [];
    const nextBaseline = baselineFromRows(rows);
    if (JSON.stringify([...nextBaseline]) !== JSON.stringify([...cloudBaseline])) {
      cloudBaseline = nextBaseline;
      data = rowsToDataset(rows);
      localStorage.setItem(KEY, JSON.stringify(data));
      render();
    }
    updateCloudStatus('Sincronizado • atualização automática');
  } catch (error) {
    updateCloudStatus('Reconectando…');
    console.error('Falha ao atualizar o CRM:', error);
  }
}

function startCloudPolling() {
  clearInterval(cloudPollTimer);
  cloudPollTimer = setInterval(() => refreshCloudRecords(), 2000);
}

async function syncCloudDiff() {
  if (!netlifyUser) return false;
  cloudSyncBusy = true;
  updateCloudStatus('Sincronizando…');
  try {
    ensureCloudRecordIds(data);
    const current = flattenRecords(data);
    const upserts = [];
    for (const [key, record] of current) {
      if (cloudBaseline.get(key) === JSON.stringify(record)) continue;
      const separator = key.indexOf(':');
      upserts.push({ kind: key.slice(0, separator), record });
    }
    for (const item of upserts) await cloudRequest('PUT', item);

    const removed = [...cloudBaseline.keys()].filter(key => !current.has(key));
    for (const key of removed) {
      const separator = key.indexOf(':');
      await cloudRequest('DELETE', { kind: key.slice(0, separator), id: key.slice(separator + 1) });
    }

    cloudBaseline = new Map([...current].map(([key, value]) => [key, JSON.stringify(value)]));
    localStorage.setItem(KEY, JSON.stringify(data));
    updateCloudStatus('Sincronizado • atualização automática');
    return true;
  } catch (error) {
    updateCloudStatus('Falha na sincronização');
    toast(`Dados mantidos neste computador; falha ao sincronizar: ${error.message || 'erro de conexão'}`);
    return false;
  } finally {
    cloudSyncBusy = false;
    if (cloudRefreshRequested) {
      cloudRefreshRequested = false;
      refreshCloudRecords();
    }
  }
}

function queueCloudSync() {
  if (!netlifyUser) return;
  ensureCloudRecordIds(data);
  localStorage.setItem(KEY, JSON.stringify(data));
  cloudSyncQueue = cloudSyncQueue.then(syncCloudDiff, syncCloudDiff);
}

async function logoutCrm() {
  clearInterval(cloudPollTimer);
  cloudPollTimer = null;
  cloudBaseline = new Map();
  netlifyUser = null;
  await window.CRMIdentity?.logout();
  document.getElementById('app').classList.add('hidden');
  document.getElementById('loginScreen').classList.remove('hidden');
  updateCloudStatus('Desconectado');
}

function netlifyLogin() {
  const email = document.getElementById('loginUser').value.trim();
  const password = document.getElementById('loginPass').value;
  if (!window.CRMIdentity) { toast('O login Netlify ainda não está habilitado neste site.'); return; }
  if (!email || !password) { toast('Informe o e-mail e a senha.'); return; }
  window.CRMIdentity.login(email, password).catch(error => toast(error.message || 'Não foi possível entrar.'));
}

function netlifySignup() {
  const email = document.getElementById('loginUser').value.trim();
  const password = document.getElementById('loginPass').value;
  if (!window.CRMIdentity) { toast('O login Netlify ainda não está habilitado neste site.'); return; }
  if (!email || password.length < 8) { toast('Informe o e-mail e uma senha com pelo menos 8 caracteres.'); return; }
  window.CRMIdentity.signup(email, password, { full_name: email.split('@')[0] })
    .then(() => toast('Conta criada. Confirme o e-mail para entrar.'))
    .catch(error => toast(error.message || 'Não foi possível criar a conta.'));
}

document.getElementById('loginBtn').addEventListener('click', netlifyLogin);
document.getElementById('createAccountBtn').addEventListener('click', netlifySignup);
document.getElementById('loginPass').addEventListener('keydown', event => {
  if (event.key === 'Enter') { event.preventDefault(); netlifyLogin(); }
});
async function initializeNetlifyIdentity() {
  if (!window.CRMIdentity) { updateCloudStatus('Login Netlify indisponível'); return; }
  try {
    await window.CRMIdentity.handleAuthCallback();
    window.CRMIdentity.onAuthChange(user => {
      if (user) startCloudSession(user);
      else if (netlifyUser) logoutCrm();
      else updateCloudStatus('Entre para sincronizar');
    });
    const user = await window.CRMIdentity.getUser();
    if (user) await startCloudSession(user);
    else updateCloudStatus('Entre para sincronizar');
  } catch (error) {
    updateCloudStatus('Falha no login');
    toast(error.message || 'Não foi possível iniciar o login Netlify.');
  }
}
initializeNetlifyIdentity();
