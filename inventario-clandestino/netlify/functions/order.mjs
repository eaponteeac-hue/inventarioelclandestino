import '../../public/ops.js';
import { env, json, store, clean, digits, dateLabel, mutate, sendWA } from '../lib/wa.mjs';

/* Aprobar o rechazar un pedido y avisarle al suplidor por WhatsApp (Kapso).
   El aviso es la plantilla "pedido_aviso_clandestino" con el botón "Ver pedido"; cuando el suplidor lo toca,
   la función wa-webhook le contesta con la lista completa (un producto por renglón).
   Solo el encargado puede usarlo: pide el PIN del equipo (APP_PIN) y el PIN de encargado (ADMIN_PIN).
   Variables de entorno en Netlify:
     APP_PIN, ADMIN_PIN, KAPSO_API_KEY            (obligatorias)
     KAPSO_PHONE_NUMBER_ID   número que envía     (obligatoria para El Clandestino: el número de WhatsApp de este negocio)
     WA_TEMPLATE, WA_LANG    plantilla aprobada   (por defecto: pedido_aviso_clandestino / es) */

const { applyOp } = globalThis.InvOps;

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const pin = env('APP_PIN');
  if (pin && (req.headers.get('x-pin') || '').trim() !== pin) return json({ error: 'pin' }, 401);
  const admin = env('ADMIN_PIN');
  if (!admin) return json({ error: 'no_admin_pin', message: 'Falta configurar ADMIN_PIN en Netlify.' }, 500);
  if ((req.headers.get('x-admin-pin') || '').trim() !== admin) return json({ error: 'admin_pin', message: 'PIN de encargado incorrecto.' }, 403);

  let body;
  try { body = await req.json(); } catch { return json({ error: 'json' }, 400); }
  const { id, action, lines, note } = body || {};
  if (action === 'check') return json({ ok: true });
  if (!id || !['approve', 'reject'].includes(action)) return json({ error: 'bad_request' }, 400);

  const s = store();
  const now = Date.now();

  if (action === 'reject') {
    const r = await mutate(s, (st) => {
      const o = (st.orders || []).find((x) => x.id === id);
      if (!o) return { abort: true, error: 'not_found' };
      if (!['pendiente', 'error'].includes(o.status)) return { abort: true, error: 'already', status: o.status };
      applyOp(st, { type: 'orderset', id, patch: { status: 'rechazado', note: clean(note), doneAt: now } });
    });
    if (r.error) return json({ error: r.error, message: r.error === 'already' ? `Este pedido ya está ${r.status}.` : 'No se encontró el pedido.' }, r.error === 'busy' ? 503 : 409);
    return json({ state: r.state, v: r.v });
  }

  if (!env('KAPSO_API_KEY')) return json({ error: 'no_kapso_key', message: 'Falta configurar KAPSO_API_KEY en Netlify.' }, 500);

  /* 1) apartar el pedido (pasa a "enviando") para que nadie lo apruebe dos veces */
  let order, sup;
  const lock = await mutate(s, (st) => {
    const o = (st.orders || []).find((x) => x.id === id);
    if (!o) return { abort: true, error: 'not_found' };
    if (!['pendiente', 'error'].includes(o.status)) return { abort: true, error: 'already', status: o.status };
    let ls = o.lines;
    if (Array.isArray(lines)) {
      const q = Object.fromEntries(lines.map((l) => [l.id, Number(l.q)]));
      ls = o.lines.map((l) => (q[l.id] != null && isFinite(q[l.id]) ? { ...l, q: q[l.id] } : l)).filter((l) => l.q > 0);
    }
    if (!ls.length) return { abort: true, error: 'empty' };
    const sp = (st.sups || {})[o.k] || (st.sups || {})[o.s] || {};
    applyOp(st, { type: 'orderset', id, patch: { status: 'enviando', lines: ls, note: clean(note), approvedAt: now } });
    order = { ...o, lines: ls, approvedAt: now }; sup = sp;
  });
  if (lock.error) {
    const msg = { not_found: 'No se encontró el pedido.', already: `Este pedido ya está ${lock.status}.`, empty: 'El pedido no tiene cantidades.', busy: 'El servidor está ocupado, intenta otra vez.' }[lock.error] || lock.error;
    return json({ error: lock.error, message: msg }, lock.error === 'busy' ? 503 : 409);
  }

  /* 2) mandar el aviso con el botón "Ver pedido" */
  const to = digits(sup.phone);
  let patch;
  if (!to) {
    patch = { status: 'error', error: `${order.label || order.s} no tiene número de WhatsApp. Añádelo en Ajustes → Suplidores.` };
  } else {
    try {
      const n = order.lines.length;
      const wamid = await sendWA({
        to,
        type: 'template',
        template: {
          name: env('WA_TEMPLATE', 'pedido_aviso_clandestino'),
          language: { code: env('WA_LANG', 'es') },
          components: [
            { type: 'body', parameters: [clean(sup.contact || order.s), dateLabel(now), String(n)].map((text) => ({ type: 'text', text })) },
            { type: 'button', sub_type: 'quick_reply', index: '0', parameters: [{ type: 'payload', payload: `PEDIDO:${id}` }] },
          ],
        },
      });
      patch = { status: 'enviado', sentAt: Date.now(), to, wamids: [wamid], error: null };
    } catch (e) {
      patch = { status: 'error', error: `No se pudo enviar: ${clean(e.message)}`, to };
    }
  }

  /* 3) guardar el resultado */
  const fin = await mutate(s, (st) => { applyOp(st, { type: 'orderset', id, patch }); });
  if (fin.error) return json({ error: fin.error, message: 'Se intentó enviar pero no se pudo guardar el resultado.' }, 503);
  return json({ state: fin.state, v: fin.v, result: patch.status, message: patch.error || null });
};

export const config = { path: '/api/order' };
