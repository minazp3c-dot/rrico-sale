import { admin, getUser, verifyRequestOrigin } from '@netlify/identity';

const OWNER_EMAIL = 'minazp3c@gmail.com';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

function canManageUsers(user) {
  return Boolean(user && (
    String(user.email || '').toLowerCase() === OWNER_EMAIL ||
    user.roles?.includes('rrico-admin')
  ));
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    confirmedAt: user.confirmed_at || user.confirmedAt || null,
    createdAt: user.created_at || user.createdAt || null,
    userMetadata: user.user_metadata || user.userMetadata || {},
    appMetadata: user.app_metadata || user.appMetadata || {}
  };
}

async function ensureCrmRole(user) {
  const metadata = user.app_metadata || user.appMetadata || {};
  const currentRoles = Array.isArray(metadata.roles) ? metadata.roles : [];
  const isOwner = String(user.email || '').toLowerCase() === OWNER_EMAIL;
  const requiredRoles = isOwner ? ['rrico-crm', 'rrico-admin'] : ['rrico-crm'];
  const roles = [...new Set([...currentRoles, ...requiredRoles])];
  if (roles.length === currentRoles.length && roles.every((role, index) => role === currentRoles[index])) return user;
  return admin.updateUser(user.id, { app_metadata: { ...metadata, roles } });
}

export default async (request) => {
  const user = await getUser();
  if (!user) return json({ error: 'Entre no CRM para continuar.' }, 401);
  if (!canManageUsers(user)) return json({ error: 'Somente o administrador pode gerenciar contas.' }, 403);

  if (request.method === 'GET') {
    try {
      const users = await admin.listUsers({ perPage: 100 });
      const repairedUsers = await Promise.all(users.map(ensureCrmRole));
      return json({ users: repairedUsers.map(publicUser) });
    } catch {
      return json({ error: 'Não foi possível consultar os usuários.' }, 500);
    }
  }

  if (request.method === 'POST') {
    try {
      verifyRequestOrigin(request);
      const body = await request.json();
      const name = String(body?.name || '').trim();
      const email = String(body?.email || '').trim().toLowerCase();
      const password = String(body?.password || '');

      if (!name || name.length > 100 || !EMAIL.test(email) || email.length > 254) {
        return json({ error: 'Informe um nome e um e-mail válidos.' }, 400);
      }
      if (password.length < 12 || password.length > 128) {
        return json({ error: 'A senha inicial precisa ter entre 12 e 128 caracteres.' }, 400);
      }

      const users = await admin.listUsers({ perPage: 100 });
      if (users.some(existing => String(existing.email || '').toLowerCase() === email)) {
        return json({ error: 'Já existe uma conta com esse e-mail.' }, 409);
      }

      const created = await admin.createUser({
        email,
        password,
        data: {
          app_metadata: { roles: ['rrico-crm'] },
          user_metadata: { full_name: name }
        }
      });
      const userWithRole = await ensureCrmRole(created);
      return json({ user: publicUser(userWithRole) }, 201);
    } catch (error) {
      const detail = String(error?.message || '').toLowerCase();
      if (detail.includes('already') || detail.includes('exists')) {
        return json({ error: 'Já existe uma conta com esse e-mail.' }, 409);
      }
      if (detail.includes('origin')) return json({ error: 'Origem da solicitação inválida.' }, 403);
      return json({ error: 'Não foi possível criar a conta. Tente novamente.' }, 500);
    }
  }

  return json({ error: 'Método não permitido.' }, 405);
};
