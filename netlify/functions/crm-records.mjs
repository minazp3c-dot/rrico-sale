import { getStore } from '@netlify/blobs';
import { getUser } from '@netlify/identity';

const TYPES = new Set(['contacts', 'leads', 'deals', 'activities']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VERSION_KEY = 'meta/version';
const OWNER_EMAIL = 'minazp3c@gmail.com';

function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

async function bumpVersion(store) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const current = await store.getWithMetadata(VERSION_KEY, { type: 'text' });
    const next = Number(current?.data || 0) + 1;
    const options = current?.etag ? { onlyIfMatch: current.etag } : { onlyIfNew: true };
    const result = await store.set(VERSION_KEY, String(next), options);
    if (result.modified) return next;
  }
  throw new Error('Não foi possível atualizar a versão do CRM.');
}

export default async (request) => {
  const user = await getUser();
  const hasCrmAccess = user && (user.roles?.includes('rrico-crm') || String(user.email || '').toLowerCase() === OWNER_EMAIL);
  if (!hasCrmAccess) return json({ error: 'Acesso não autorizado.' }, 401);
  const store = getStore({ name: 'rrico-sale-records', consistency: 'strong' });

  if (request.method === 'GET') {
    const versionEntry = await store.getWithMetadata(VERSION_KEY, { type: 'text' });
    const version = Number(versionEntry?.data || 0);
    const requestedVersion = new URL(request.url).searchParams.get('version');
    if (requestedVersion !== null && Number(requestedVersion) === version) return json({ version, changed: false });
    const { blobs } = await store.list({ prefix: 'records/' });
    const records = [];
    for (const blob of blobs) {
      const row = await store.get(blob.key, { type: 'json' });
      if (row && TYPES.has(row.kind) && row.record && UUID.test(row.record.id)) records.push(row);
    }
    return json({ version, changed: true, records });
  }

  if (request.method === 'PUT') {
    let body;
    try { body = await request.json(); } catch { return json({ error: 'JSON inválido.' }, 400); }
    const { kind, record } = body || {};
    if (!TYPES.has(kind) || !record || !UUID.test(record.id)) return json({ error: 'Tipo ou ID inválido.' }, 400);
    if (new TextEncoder().encode(JSON.stringify(record)).length > 20000) return json({ error: 'Registro excede o limite permitido.' }, 413);
    await store.set(`records/${kind}/${record.id}`, JSON.stringify({ kind, record }));
    return json({ saved: true, version: await bumpVersion(store) });
  }

  if (request.method === 'DELETE') {
    let body;
    try { body = await request.json(); } catch { return json({ error: 'JSON inválido.' }, 400); }
    if (!TYPES.has(body?.kind) || !UUID.test(body?.id || '')) return json({ error: 'Tipo ou ID inválido.' }, 400);
    await store.delete(`records/${body.kind}/${body.id}`);
    return json({ deleted: true, version: await bumpVersion(store) });
  }

  return json({ error: 'Método não permitido.' }, 405);
};
