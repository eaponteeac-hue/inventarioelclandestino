import { getStore } from '@netlify/blobs';
import '../../public/ops.js';
import { auth } from '../lib/auth.mjs';

const { applyOp } = globalThis.InvOps;
const KEY = 'state';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/* la app lee el rol de la cabecera x-role: también viaja en las respuestas 304, que no llevan cuerpo */
export default async (req) => {
  const { role, fail } = auth(req);
  if (fail) return fail;
  const res = await handle(req);
  res.headers.set('x-role', role);
  return res;
};

async function handle(req) {
  const store = getStore({ name: 'inventario', consistency: 'strong' });

  if (req.method === 'GET') {
    const since = new URL(req.url).searchParams.get('v');
    const r = await store.getWithMetadata(KEY, { type: 'json' });
    if (!r) return json({ state: null, v: null });
    if (since && since === r.etag) return new Response(null, { status: 304, headers: { 'cache-control': 'no-store' } });
    return json({ state: r.data, v: r.etag });
  }

  if (req.method === 'POST') {
    let body;
    try { body = await req.json(); } catch { return json({ error: 'json' }, 400); }
    const list = Array.isArray(body.ops) ? body.ops : body.op ? [body.op] : [];
    if (!list.length) return json({ error: 'empty' }, 400);
    // el estado de aprobación de un pedido solo lo cambia /api/order, que exige gerencia
    if (list.some((op) => op?.type === 'orderset')) return json({ error: 'forbidden' }, 403);
    for (let i = 0; i < 8; i++) {
      const r = await store.getWithMetadata(KEY, { type: 'json' });
      let st = r ? r.data : null;
      for (const op of list) st = applyOp(st, op);
      if (!st) return json({ error: 'not_initialized' }, 409);
      st.updatedAt = Date.now();
      const res = r
        ? await store.setJSON(KEY, st, { onlyIfMatch: r.etag })
        : await store.setJSON(KEY, st, { onlyIfNew: true });
      if (res.modified) {
        // copia diaria de seguridad (solo la primera escritura de cada día)
        const day = new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10);
        try { await store.setJSON(`backup/${day}`, st, { onlyIfNew: true }); } catch {}
        return json({ state: st, v: res.etag });
      }
      await new Promise((ok) => setTimeout(ok, 60 + Math.random() * 140));
    }
    return json({ error: 'busy' }, 503);
  }

  return json({ error: 'method' }, 405);
}

export const config = { path: '/api/state' };
