/* Utilidades compartidas para WhatsApp (Kapso) y el estado guardado en Netlify Blobs */
import { getStore } from '@netlify/blobs';

export const KEY = 'state';
export const env = (k, d = '') => (globalThis.Netlify?.env?.get(k) ?? process.env[k] ?? d).trim();
export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
export const store = () => getStore({ name: 'inventario', consistency: 'strong' });

/* Meta no acepta saltos de línea, tabs ni más de 4 espacios seguidos dentro de una variable de plantilla */
export const clean = (s) => String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/ {4,}/g, '   ').trim();
const fmtQ = (n) => (Math.round(Number(n) * 100) / 100).toString();
export const lineText = (l) => `${clean(l.n)}: ${fmtQ(l.q)} ${clean(l.u)}${l.byCase && l.cs > 1 ? ` (${fmtQ(l.q / l.cs)} cajas)` : ''}`;
export const digits = (p) => String(p || '').replace(/\D/g, '');
export const dateLabel = (ts) => new Date(ts - 4 * 3600e3).toISOString().slice(0, 10).split('-').reverse().join('/');

/* El mensaje con la lista, un producto por renglón (se manda como texto normal cuando el suplidor toca "Ver pedido") */
export function listMessage(order) {
  const head = `*Pedido de ${env('BUSINESS_NAME', 'El Clandestino (Bo. Islote, Arecibo)')}* · ${dateLabel(order.approvedAt || order.at || Date.now())}`;
  const body = order.lines.map((l) => `• ${lineText(l)}`).join('\n');
  const tail = 'Por favor confirma disponibilidad y fecha de entrega respondiendo a este mensaje. ¡Gracias!';
  return `${head}\n\n${body}\n\n${tail}`;
}

/* Cambia el estado con control de concurrencia (reintenta si otro teléfono guardó a la vez) */
export async function mutate(st0, fn) {
  const s = st0 || store();
  for (let i = 0; i < 8; i++) {
    const r = await s.getWithMetadata(KEY, { type: 'json' });
    if (!r) return { error: 'not_initialized' };
    const st = r.data;
    const res = fn(st);
    if (res && res.abort) return res;
    st.updatedAt = Date.now();
    const w = await s.setJSON(KEY, st, { onlyIfMatch: r.etag });
    if (w.modified) return { state: st, v: w.etag, res };
    await new Promise((ok) => setTimeout(ok, 60 + Math.random() * 140));
  }
  return { error: 'busy' };
}

/* Envía un mensaje por la API de Kapso y devuelve el id de WhatsApp (wamid) */
export async function sendWA(payload) {
  const phoneId = env('KAPSO_PHONE_NUMBER_ID');
  if (!phoneId) throw new Error('Falta configurar KAPSO_PHONE_NUMBER_ID (el número de WhatsApp de El Clandestino) en Netlify.');
  const r = await fetch(`https://api.kapso.ai/meta/whatsapp/v24.0/${phoneId}/messages`, {
    method: 'POST',
    headers: { 'X-API-Key': env('KAPSO_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...payload }),
  });
  let body = null;
  try { body = await r.json(); } catch {}
  if (!r.ok) {
    const e = body?.error;
    throw new Error(e?.error_user_msg || e?.message || body?.message || `WhatsApp respondió ${r.status}`);
  }
  return body?.messages?.[0]?.id || null;
}
