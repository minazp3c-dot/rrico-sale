import express from 'express';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { Pool } = pg;
const OWNER_EMAIL = String(process.env.CRM_OWNER_EMAIL || 'minazp3c@gmail.com').trim().toLowerCase();
const PORT = Number(process.env.PORT || 3000);
const DATABASE_URL = process.env.DATABASE_URL;
const SESSION_SECRET = process.env.SESSION_SECRET;
if (!DATABASE_URL || !SESSION_SECRET) throw new Error('Configure DATABASE_URL e SESSION_SECRET no ambiente do app.');

const pool = new Pool({
  connectionString: DATABASE_URL,
  max: 8,
  ...(process.env.DATABASE_SSL === 'true' ? { ssl: { rejectUnauthorized: false } } : {})
});
const app = express();
const PgSession = connectPgSimple(session);
const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, 'dist');
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(express.json({ limit: '1mb' }));
app.use(session({
  name: 'rrico.sid',
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  store: new PgSession({ pool, createTableIfMissing: true, tableName: 'crm_sessions' }),
  cookie: { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 1000 * 60 * 60 * 24 * 14 }
}));

async function ensureSchema() {
  const statements = [
    `CREATE TABLE IF NOT EXISTS crm_users (
      id BIGSERIAL PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      roles TEXT[] NOT NULL DEFAULT ARRAY['rrico-crm']::TEXT[],
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS crm_records (
      kind TEXT NOT NULL CHECK (kind IN ('contacts','leads','deals','activities')),
      id UUID NOT NULL,
      record JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (kind, id)
    )`,
    `CREATE TABLE IF NOT EXISTS crm_meta (
      key TEXT PRIMARY KEY,
      value BIGINT NOT NULL DEFAULT 0
    )`,
    "INSERT INTO crm_meta(key, value) VALUES ('version', 0) ON CONFLICT (key) DO NOTHING"
  ];
  for (const statement of statements) await pool.query(statement);

  const { rows: [{ count }] } = await pool.query('SELECT COUNT(*)::int AS count FROM crm_users');
  if (count === 0) {
    const initialPassword = process.env.CRM_INITIAL_ADMIN_PASSWORD;
    if (!initialPassword || initialPassword.length < 12) {
      throw new Error('Defina CRM_INITIAL_ADMIN_PASSWORD (12+ caracteres) antes do primeiro início.');
    }
    const passwordHash = await bcrypt.hash(initialPassword, 12);
    await pool.query(
      'INSERT INTO crm_users(email, name, password_hash, roles) VALUES ($1, $2, $3, $4)',
      [OWNER_EMAIL, OWNER_EMAIL.split('@')[0], passwordHash, ['rrico-crm', 'rrico-admin']]
    );
  }
}

function json(res, data, status = 200) {
  res.set('Cache-Control', 'private, no-store').status(status).json(data);
}

function sameOrigin(req, res, next) {
  const origin = req.get('origin');
  const host = req.get('x-forwarded-host') || req.get('host');
  if (!origin || !host) return json(res, { error: 'Origem da solicitação inválida.' }, 403);
  try {
    if (new URL(origin).host !== host) return json(res, { error: 'Origem da solicitação inválida.' }, 403);
  } catch {
    return json(res, { error: 'Origem da solicitação inválida.' }, 403);
  }
  next();
}

function publicUser(user) {
  return { id: user.id, email: user.email, name: user.name, roles: user.roles || [] };
}

async function requireUser(req, res, next) {
  try {
    if (!req.session.userId) return json(res, { error: 'Entre no CRM para continuar.' }, 401);
    const { rows } = await pool.query('SELECT id, email, name, roles FROM crm_users WHERE id = $1', [req.session.userId]);
    if (!rows[0]) {
      req.session.destroy(() => {});
      return json(res, { error: 'Sessão inválida. Entre novamente.' }, 401);
    }
    req.crmUser = rows[0];
    next();
  } catch (error) { next(error); }
}

function requireAdmin(req, res, next) {
  const user = req.crmUser;
  if (user?.email !== OWNER_EMAIL && !user?.roles?.includes('rrico-admin')) {
    return json(res, { error: 'Somente o administrador pode gerenciar contas.' }, 403);
  }
  next();
}

async function bumpVersion(client) {
  const { rows } = await client.query("UPDATE crm_meta SET value = value + 1 WHERE key = 'version' RETURNING value");
  return Number(rows[0].value);
}

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
app.get('/api/health', (_req, res) => json(res, { ok: true }));
app.get('/api/auth/me', requireUser, (req, res) => json(res, { user: publicUser(req.crmUser) }));
app.post('/api/auth/login', sameOrigin, loginLimiter, async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || password.length > 128) {
      return json(res, { error: 'E-mail ou senha inválidos.' }, 400);
    }
    const { rows } = await pool.query('SELECT id, email, name, password_hash, roles FROM crm_users WHERE email = $1', [email]);
    const user = rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return json(res, { error: 'E-mail ou senha incorretos.' }, 401);
    }
    await new Promise((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
    req.session.userId = user.id;
    await new Promise((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
    json(res, { user: publicUser(user) });
  } catch (error) { next(error); }
});
app.post('/api/auth/logout', sameOrigin, (req, res) => {
  req.session.destroy(error => {
    if (error) return json(res, { error: 'Não foi possível encerrar a sessão.' }, 500);
    res.clearCookie('rrico.sid', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' });
    json(res, { ok: true });
  });
});

app.get('/api/users', requireUser, requireAdmin, async (_req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT id, email, name, roles, created_at FROM crm_users ORDER BY created_at');
    json(res, { users: rows.map(user => ({ ...publicUser(user), createdAt: user.created_at })) });
  } catch (error) { next(error); }
});
app.post('/api/users', sameOrigin, requireUser, requireAdmin, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!name || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return json(res, { error: 'Informe nome e e-mail válidos.' }, 400);
    }
    if (password.length < 12 || password.length > 128) return json(res, { error: 'A senha precisa ter entre 12 e 128 caracteres.' }, 400);
    const passwordHash = await bcrypt.hash(password, 12);
    const roles = email === OWNER_EMAIL ? ['rrico-crm', 'rrico-admin'] : ['rrico-crm'];
    const { rows } = await pool.query(
      'INSERT INTO crm_users(email, name, password_hash, roles) VALUES ($1, $2, $3, $4) RETURNING id, email, name, roles, created_at',
      [email, name, passwordHash, roles]
    );
    json(res, { user: { ...publicUser(rows[0]), createdAt: rows[0].created_at } }, 201);
  } catch (error) {
    if (error.code === '23505') return json(res, { error: 'Já existe uma conta com esse e-mail.' }, 409);
    next(error);
  }
});

app.get('/api/records', requireUser, async (req, res, next) => {
  try {
    const { rows: [{ value }] } = await pool.query("SELECT value FROM crm_meta WHERE key = 'version'");
    const version = Number(value || 0);
    const requested = req.query.version;
    if (requested !== undefined && Number(requested) === version) return json(res, { version, changed: false });
    const { rows } = await pool.query('SELECT kind, record FROM crm_records ORDER BY updated_at DESC');
    json(res, { version, changed: true, records: rows });
  } catch (error) { next(error); }
});
app.put('/api/records', sameOrigin, requireUser, async (req, res, next) => {
  const { kind, record } = req.body || {};
  const validKinds = new Set(['contacts', 'leads', 'deals', 'activities']);
  if (!validKinds.has(kind) || !record || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(record.id || ''))) {
    return json(res, { error: 'Tipo ou ID inválido.' }, 400);
  }
  if (Buffer.byteLength(JSON.stringify(record)) > 20000) return json(res, { error: 'Registro excede o limite permitido.' }, 413);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      'INSERT INTO crm_records(kind, id, record, updated_at) VALUES ($1, $2, $3, NOW()) ON CONFLICT (kind, id) DO UPDATE SET record = EXCLUDED.record, updated_at = NOW()',
      [kind, record.id, JSON.stringify(record)]
    );
    const version = await bumpVersion(client);
    await client.query('COMMIT');
    json(res, { saved: true, version });
  } catch (error) {
    await client.query('ROLLBACK');
    next(error);
  } finally { client.release(); }
});
app.delete('/api/records', sameOrigin, requireUser, async (req, res, next) => {
  const { kind, id } = req.body || {};
  if (!['contacts', 'leads', 'deals', 'activities'].includes(kind) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(id || ''))) {
    return json(res, { error: 'Tipo ou ID inválido.' }, 400);
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM crm_records WHERE kind = $1 AND id = $2', [kind, id]);
    const version = await bumpVersion(client);
    await client.query('COMMIT');
    json(res, { deleted: true, version });
  } catch (error) {
    await client.query('ROLLBACK');
    next(error);
  } finally { client.release(); }
});

app.use(express.static(dist, { maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0 }));
app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
app.use((error, _req, res, _next) => {
  console.error('CRM request failed:', error.message);
  json(res, { error: 'Não foi possível concluir a solicitação.' }, 500);
});

await ensureSchema();
app.listen(PORT, '0.0.0.0', () => console.log(`RRICO Sale ouvindo na porta ${PORT}.`));
