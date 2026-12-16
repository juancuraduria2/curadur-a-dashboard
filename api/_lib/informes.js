import { redis } from './redis.js';

// Informes compartidos por WhatsApp desde el conector de Claude (vencen en 90 días)
const clave = (id) => `informe:${id}`;
export async function redisSet(id, datos) {
  await redis(['SET', clave(id), JSON.stringify(datos), 'EX', 90 * 24 * 3600]);
}
export async function leerInforme(id) {
  const crudo = await redis(['GET', clave(id)]);
  try { return crudo ? JSON.parse(crudo) : null; } catch { return null; }
}
