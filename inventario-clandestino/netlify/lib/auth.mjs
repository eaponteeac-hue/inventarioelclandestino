/* Acceso por PIN. Cada persona entra con un solo PIN y el PIN decide el rol:
     GERENCIA_PIN  gerencia: todo, incluyendo aprobar y rechazar pedidos
     TL_PIN        team leader: todo menos aprobar y rechazar pedidos
   Sin PINs configurados no entra nadie. */
import crypto from 'node:crypto';
import { env, json } from './wa.mjs';

const hash = (s) => crypto.createHash('sha256').update(s).digest();
const same = (a, b) => crypto.timingSafeEqual(hash(a), hash(b));

/* devuelve { role } si el PIN es válido, o { fail: Response } si no */
export function auth(req) {
  const gerencia = env('GERENCIA_PIN'), tl = env('TL_PIN');
  if (!gerencia && !tl) return { fail: json({ error: 'pin_config', message: 'Falta configurar GERENCIA_PIN y TL_PIN en Netlify.' }, 500) };
  if (gerencia === tl) return { fail: json({ error: 'pin_config', message: 'El PIN de gerencia y el de TL no pueden ser iguales. Cambia uno en Netlify.' }, 500) };
  const pin = (req.headers.get('x-pin') || '').trim();
  if (pin && gerencia && same(pin, gerencia)) return { role: 'gerencia' };
  if (pin && tl && same(pin, tl)) return { role: 'tl' };
  return { fail: json({ error: 'pin' }, 401) };
}
