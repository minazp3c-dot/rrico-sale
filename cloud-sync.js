// Supabase browser adapter. Data access is enforced by PostgreSQL RLS.
const SUPABASE_CONFIG_KEY = 'rrico-sale-supabase-config-v1';
const CLOUD_KINDS = ['contacts', 'leads', 'deals', 'activities'];
const CLOUD_EMPTY_DATA = () => ({ contacts: [], leads: [], deals: [], activities: [] });
let supabaseClient = null;
let cloudUser = null;
let cloudOrganizationId = null;
let cloudRole = null;
let cloudChannel = null;
let cloudBaseline = new Map();
let cloudSyncQueue = Promise.resolve();
let cloudSyncBusy = false;
let cloudRefreshRequested = false;
let cloudSignupMode = false;

function getSupabaseConfig() {
  try { return JSON.parse(localStorage.getItem(SUPABASE_CONFIG_KEY) || '{}'); }
  catch { return {}; }
}

function configureSupabaseClient() {
  const config = getSupabaseConfig();
  if (!config.url || !config.key || !window.supabase?.createClient) {
    supabaseClient = null;
    return null;
  }
  supabaseClient = window.supabase.createClient(config.url, config.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  return supabaseClient;
}

function saveSupabaseConfig() {
  const url = document.getElementById('supabaseUrl')?.value.trim() || '';
  const key = document.getElementById('supabasePublishableKey')?.value.trim() || '';
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) {
    toast('Informe a URL do projeto Supabase no formato https://<projeto>.supabase.co.');
    return;
  }
  if (!key || key.startsWith('sb_secret_') || key.startsWith('service_role')) {
    toast('Use somente a chave publishable/anon. Nunca coloque uma chave secret/service_role no CRM.');
    return;
  }
  localStorage.setItem(SUPABASE_CONFIG_KEY, JSON.stringify({ url, key }));
  configureSupabaseClient();
  toast('Projeto Supabase configurado neste navegador. Entre com sua conta do CRM.');
  updateCloudStatus('Aguardando login');
}

function updateCloudStatus(status) {
  const label = document.getElementById('cloudStatus');
  if (label) label.textContent = status;
}

function setCloudIdentity(user) {
  const email = user?.email || 'Administrador';
  const name = user?.user_metadata?.full_name || email;
  const account = document.getElementById('accountName');
  const accountEmail = document.getElementById('accountEmail');
  if (account) account.textContent = name;
  if (accountEmail) accountEmail.textContent = email;
}

function toggleCloudSignup() {
  cloudSignupMode = !cloudSignupMode;
  const orgWrap = document.getElementById('organizationNameWrap');
  const submit = document.getElementById('loginBtn');
  const switcher = document.getElementById('createAccountBtn');
  if (orgWrap) orgWrap.classList.toggle('hidden', !cloudSignupMode);
  if (submit) submit.textContent = cloudSignupMode ? 'Criar conta e espaço' : 'Entrar no RRICO Sale';
  if (switcher) switcher.textContent = cloudSignupMode ? 'Já tenho conta — entrar' : 'Criar uma conta sincronizada';
}

async function handleCrmLogin() {
  const email = document.getElementById('loginUser').value.trim();
  const password = document.getElementById('loginPass').value;
  const client = configureSupabaseClient();
  if (!client) {
    if (email === 'admin@rricosale.com.br' && password === 'rrico123') {
      cloudUser = null;
      cloudOrganizationId = null;
      updateCloudStatus('Ambiente local');
      setCloudIdentity({ email: 'admin@rricosale.com.br', user_metadata: { full_name: 'Administrador' } });
      login();
      toast('Modo local: os dados não sincronizam entre computadores.');
    } else {
      toast('Configure o projeto Supabase abaixo ou use o acesso demonstrativo local.');
    }
    return;
  }
  if (!email || !password) { toast('Informe o e-mail e a senha da conta sincronizada.'); return; }
  const button = document.getElementById('loginBtn');
  if (button) { button.disabled = true; button.textContent = 'Conectando…'; }
  try {
    const { data: authData, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    await startCloudSession(authData.user);
  } catch (error) {
    toast(error.message || 'Não foi possível entrar na conta do CRM.');
  } finally {
    if (button) { button.disabled = false; button.textContent = cloudSignupMode ? 'Criar conta e espaço' : 'Entrar no RRICO Sale'; }
  }
}

async function handleCrmSignup() {
  const client = configureSupabaseClient();
  if (!client) { toast('Configure o projeto Supabase antes de criar uma conta sincronizada.'); return; }
  const email = document.getElementById('loginUser').value.trim();
  const password = document.getElementById('loginPass').value;
  if (!email || password.length < 8) { toast('Informe o e-mail e uma senha com pelo menos 8 caracteres.'); return; }
  const button = document.getElementById('loginBtn');
  if (button) { button.disabled = true; button.textContent = 'Criando conta…'; }
  try {
    const { data: authData, error } = await client.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: email.split('@')[0] },
        emailRedirectTo: window.location.href.split('?')[0]
      }
    });
    if (error) throw error;
    if (authData.session && authData.user) await startCloudSession(authData.user);
    else toast('Conta criada. Confirme o e-mail e depois entre para criar o espaço compartilhado.');
  } catch (error) {
    toast(error.message || 'Não foi possível criar a conta.');
  } finally {
    if (button) { button.disabled = false; button.textContent = cloudSignupMode ? 'Criar conta e espaço' : 'Entrar no RRICO Sale'; }
  }
}

function countRecords(dataset) {
  return CLOUD_KINDS.reduce((sum, kind) => sum + (dataset?.[kind]?.length || 0), 0);
}

function localBackup() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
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

function cloudRowsToDataset(rows) {
  const result = CLOUD_EMPTY_DATA();
  for (const row of rows || []) {
    if (!result[row.record_type]) continue;
    result[row.record_type].push({ ...(row.data || {}), id: row.record_id });
  }
  return result;
}

async function fetchCloudRecords() {
  const { data: rows, error } = await supabaseClient
    .from('crm_records')
    .select('organization_id,record_type,record_id,data,updated_at')
    .eq('organization_id', cloudOrganizationId);
  if (error) throw error;
  return rows || [];
}

function baselineFromRows(rows) {
  return new Map((rows || []).map(row => [
    `${row.record_type}:${row.record_id}`,
    JSON.stringify({ ...(row.data || {}), id: row.record_id })
  ]));
}

async function migrateLocalDataToCloud(localData) {
  const dataToImport = ensureCloudRecordIds(structuredClone(localData));
  const count = countRecords(dataToImport);
  data = dataToImport;
  localStorage.setItem(KEY, JSON.stringify(data));
  cloudBaseline = new Map();
  const synced = await syncCloudDiff();
  if (!synced) {
    toast('A importação não foi concluída. Seus dados continuam salvos neste computador; tente novamente depois de corrigir a conexão.');
    return;
  }
  toast(`${count} registro(s) enviados para o espaço compartilhado.`);
}

async function startCloudSession(user) {
  cloudUser = user;
  setCloudIdentity(user);
  updateCloudStatus('Carregando dados…');

  let { data: membership, error: membershipError } = await supabaseClient
    .from('memberships')
    .select('organization_id,role')
    .eq('user_id', user.id)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (membershipError) throw membershipError;

  if (!membership) {
    const name = document.getElementById('organizationName')?.value.trim() || 'RRICO GROUP';
    const { data: organizationId, error } = await supabaseClient.rpc('create_or_get_workspace', { p_name: name });
    if (error) throw error;
    membership = { organization_id: organizationId, role: 'owner' };
  }
  cloudOrganizationId = membership.organization_id;
  cloudRole = membership.role;

  const { data: organization, error: organizationError } = await supabaseClient
    .from('organizations').select('name').eq('id', cloudOrganizationId).maybeSingle();
  if (organizationError) throw organizationError;
  const workspace = document.getElementById('workspaceName');
  if (workspace) workspace.textContent = organization?.name || 'RRICO GROUP';

  const rows = await fetchCloudRecords();
  const savedLocally = localBackup() || structuredClone(data);
  if (rows.length) {
    if (savedLocally && countRecords(savedLocally) && !localStorage.getItem(`${KEY}-precloud-backup`)) {
      localStorage.setItem(`${KEY}-precloud-backup`, JSON.stringify(savedLocally));
    }
    data = cloudRowsToDataset(rows);
    cloudBaseline = baselineFromRows(rows);
  } else {
    const localCount = countRecords(savedLocally);
    if (savedLocally && localCount) {
      const counts = CLOUD_KINDS.map(kind => `${savedLocally[kind]?.length || 0} ${kind}`).join(', ');
      const approved = confirm(`O espaço compartilhado está vazio. Encontrei ${localCount} registro(s) neste navegador (${counts}). Deseja enviar esses dados para o banco Supabase deste CRM? Eles ficarão visíveis apenas a membros autenticados deste espaço.`);
      if (!approved) {
        await supabaseClient.auth.signOut();
        cloudUser = null;
        cloudOrganizationId = null;
        updateCloudStatus('Sincronização pendente');
        toast('Nada foi enviado. Seus dados locais foram mantidos neste computador.');
        return false;
      }
      await migrateLocalDataToCloud(savedLocally);
    } else {
      data = CLOUD_EMPTY_DATA();
      cloudBaseline = new Map();
      localStorage.setItem(KEY, JSON.stringify(data));
    }
  }

  setCloudIdentity(user);
  updateCloudStatus('Conectando em tempo real…');
  login();
  subscribeToCloudChanges();
  return true;
}

function subscribeToCloudChanges() {
  if (cloudChannel) supabaseClient.removeChannel(cloudChannel);
  cloudChannel = supabaseClient
    .channel(`rrico-records-${cloudOrganizationId}`)
    .on('postgres_changes', {
      event: '*', schema: 'public', table: 'crm_records',
      filter: `organization_id=eq.${cloudOrganizationId}`
    }, () => {
      if (cloudSyncBusy) { cloudRefreshRequested = true; return; }
      refreshCloudRecords().catch(error => {
        updateCloudStatus('Reconectando…');
        console.error('Falha ao atualizar dados em tempo real:', error);
      });
    })
    .subscribe(status => {
      if (status === 'SUBSCRIBED') updateCloudStatus('Sincronizado em tempo real');
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') updateCloudStatus('Reconectando…');
    });
}

async function refreshCloudRecords() {
  if (!cloudOrganizationId || cloudSyncBusy) { cloudRefreshRequested = true; return; }
  const rows = await fetchCloudRecords();
  cloudBaseline = baselineFromRows(rows);
  data = cloudRowsToDataset(rows);
  localStorage.setItem(KEY, JSON.stringify(data));
  render();
}

async function syncCloudDiff() {
  if (!cloudOrganizationId || !cloudUser) return;
  cloudSyncBusy = true;
  updateCloudStatus('Sincronizando…');
  try {
    ensureCloudRecordIds(data);
    const current = flattenRecords(data);
    const upserts = [];
    for (const [key, record] of current) {
      if (cloudBaseline.get(key) === JSON.stringify(record)) continue;
      const separator = key.indexOf(':');
      upserts.push({
        organization_id: cloudOrganizationId,
        record_type: key.slice(0, separator),
        record_id: record.id,
        data: record,
        created_by: cloudUser.id
      });
    }
    if (upserts.length) {
      const { error } = await supabaseClient.from('crm_records')
        .upsert(upserts, { onConflict: 'organization_id,record_type,record_id' });
      if (error) throw error;
    }

    const removed = [...cloudBaseline.keys()].filter(key => !current.has(key));
    for (const kind of CLOUD_KINDS) {
      const ids = removed.filter(key => key.startsWith(`${kind}:`)).map(key => key.slice(kind.length + 1));
      if (!ids.length) continue;
      const { error } = await supabaseClient.from('crm_records')
        .delete().eq('organization_id', cloudOrganizationId).eq('record_type', kind).in('record_id', ids);
      if (error) throw error;
    }

    cloudBaseline = new Map([...current].map(([key, value]) => [key, JSON.stringify(value)]));
    localStorage.setItem(KEY, JSON.stringify(data));
    updateCloudStatus('Sincronizado em tempo real');
    return true;
  } catch (error) {
    updateCloudStatus('Falha na sincronização');
    toast(`Alteração local mantida; sincronização falhou: ${error.message || 'erro de conexão'}`);
    return false;
  } finally {
    cloudSyncBusy = false;
    if (cloudRefreshRequested) {
      cloudRefreshRequested = false;
      refreshCloudRecords().catch(error => {
        updateCloudStatus('Falha na sincronização');
        console.error('Falha ao reconciliar alterações remotas:', error);
      });
    }
  }
}

function queueCloudSync() {
  if (!cloudOrganizationId || !cloudUser) return;
  ensureCloudRecordIds(data);
  localStorage.setItem(KEY, JSON.stringify(data));
  cloudSyncQueue = cloudSyncQueue.then(syncCloudDiff, syncCloudDiff);
}

async function logoutCrm() {
  try { if (supabaseClient && cloudUser) await supabaseClient.auth.signOut(); }
  catch (error) { console.error('Erro ao encerrar sessão Supabase:', error); }
  if (cloudChannel && supabaseClient) await supabaseClient.removeChannel(cloudChannel);
  cloudChannel = null;
  cloudUser = null;
  cloudOrganizationId = null;
  cloudRole = null;
  cloudBaseline = new Map();
  gmailAccessToken = null;
  document.getElementById('app').classList.add('hidden');
  document.getElementById('loginScreen').classList.remove('hidden');
  updateCloudStatus(supabaseClient ? 'Desconectado' : 'Ambiente local');
}

async function resumeCloudSession() {
  if (!configureSupabaseClient()) {
    updateCloudStatus('Ambiente local');
    return;
  }
  const { data: sessionData, error } = await supabaseClient.auth.getSession();
  if (error) { toast('Não foi possível recuperar a sessão do banco.'); return; }
  if (sessionData.session?.user) {
    try { await startCloudSession(sessionData.session.user); }
    catch (sessionError) {
      updateCloudStatus('Falha ao carregar');
      toast(sessionError.message || 'Não foi possível abrir o espaço compartilhado.');
    }
  } else updateCloudStatus('Pronto para entrar');
}

document.getElementById('loginBtn').addEventListener('click', () => {
  if (cloudSignupMode) handleCrmSignup(); else handleCrmLogin();
});
document.getElementById('loginPass').addEventListener('keydown', event => {
  if (event.key === 'Enter') {
    event.preventDefault();
    if (cloudSignupMode) handleCrmSignup(); else handleCrmLogin();
  }
});
document.getElementById('createAccountBtn').addEventListener('click', toggleCloudSignup);
document.getElementById('saveSupabaseConfigBtn').addEventListener('click', saveSupabaseConfig);
resumeCloudSession().catch(error => {
  updateCloudStatus('Falha ao carregar');
  console.error('Falha ao iniciar Supabase Auth:', error);
});
