import crypto from 'node:crypto';
import '../../public/ops.js';
import { env, json, store, digits, listMessage, mutate, sendWA } from '../lib/wa.mjs';

/* Kapso llama aquí cuando llega un mensaje al WhatsApp del negocio.
   Solo actúa cuando un suplidor toca "Ver pedido" en el aviso: le contesta con la lista del pedido.
   Todo lo demás (mensajes normales de clientes o suplidores) se ignora.
   Variables de entorno: KAPSO_WEBHOOK_SECRET (la misma clave secreta del webhook en Kapso), KAPSO_API_KEY. */

const { applyOp } = globalThis.InvOps;

function validSignature(raw, sig, secret) {
  if (!secret || !sig) return false;
  const expected = crypto.createHmac('sha256', secret).update(raw).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(sig).trim(), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/* encuentra a qué pedido corresponde el toque: por el código del botón o por el mensaje al que responde */
function findOrderId(msg, st) {
  const p = msg?.button?.payload || msg?.interactive?.button_reply?.id || '';
  if (p.startsWith('PEDIDO:')) return p.slice(7);
  const ctx = msg?.context?.id;
  if (ctx) {
    const o = (st?.orders || []).find((x) => (x.wamids || []).includes(ctx));
    if (o) return o.id;
  }
  return null;
}

async function handle(payload) {
  const msg = payload?.message;
  if (!msg || !['button', 'interactive'].includes(msg.type)) return 'ignored';
  const s = store();
  const cur = await s.getWithMetadata('state', { type: 'json' });
  const id = findOrderId(msg, cur?.data);
  if (!id) return 'ignored';
  const order = (cur?.data?.orders || []).find((x) => x.id === id);
  if (!order || order.status !== 'enviado') return 'ignored';

  /* evita mandar la lista dos veces si Kapso repite el aviso o el suplidor toca dos veces seguidas */
  if (order.listSentAt && Date.now() - order.listSentAt < 60e3) return 'duplicate';

  const to = digits(msg.from) || order.to;
  let patch;
  try {
    const wamid = await sendWA({ to, type: 'text', text: { preview_url: false, body: listMessage(order) } });
    patch = { listSentAt: Date.now(), listWamid: wamid, listError: null };
  } catch (e) {
    patch = { listError: `No se pudo mandar la lista: ${e.message}` };
  }
  await mutate(s, (st) => { applyOp(st, { type: 'orderset', id, patch }); });
  return patch.listError ? 'error' : 'sent';
}

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get('x-webhook-signature'), env('KAPSO_WEBHOOK_SECRET'))) return json({ error: 'signature' }, 401);
  if (req.headers.get('x-webhook-event') !== 'whatsapp.message.received') return json({ ok: true });

  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: 'json' }, 400); }
  const batch = req.headers.get('x-webhook-batch') === 'true' || body?.batch === true;
  const items = batch ? body.data || [] : [body];
  const results = [];
  for (const p of items) {
    try { results.push(await handle(p)); } catch (e) { results.push('error'); console.error(e); }
  }
  return json({ ok: true, results });
};

export const config = { path: '/api/wa-webhook' };
