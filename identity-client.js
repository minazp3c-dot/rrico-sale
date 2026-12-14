let crmCurrentUser = null;
const crmAuthListeners = new Set();

function notifyCrmAuth(user) {
  crmCurrentUser = user || null;
  crmAuthListeners.forEach(listener => listener(crmCurrentUser));
}

async function crmAuthRequest(path, method = 'GET', payload = null) {
  const response = await fetch(path, {
    method,
    headers: payload ? { 'Content-Type': 'application/json' } : {},
    body: payload ? JSON.stringify(payload) : undefined,
    cache: 'no-store',
    credentials: 'same-origin'
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || `Erro HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return result;
}

async function getUser() {
  try {
    const { user } = await crmAuthRequest('/api/auth/me');
    crmCurrentUser = user;
    return user;
  } catch (error) {
    if (error.status === 401) return null;
    throw error;
  }
}

async function login(email, password) {
  const { user } = await crmAuthRequest('/api/auth/login', 'POST', { email, password });
  notifyCrmAuth(user);
  return user;
}

async function logout() {
  await crmAuthRequest('/api/auth/logout', 'POST', {});
  notifyCrmAuth(null);
}

function onAuthChange(listener) {
  crmAuthListeners.add(listener);
  return () => crmAuthListeners.delete(listener);
}

window.CRMIdentity = { getUser, login, logout, onAuthChange };
