// ============================================
// REDIS (Upstash vía REST) — compartido por los endpoints
// ============================================
// Los archivos dentro de api/_lib no son endpoints: Vercel ignora
// las carpetas que empiezan con guion bajo.

const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export async function redis(comando) {
  if (!REDIS_URL || !REDIS_TOKEN) throw new Error('Redis no configurado');
  const r = await fetch(REDIS_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(comando)
  });
  const data = await r.json();
  if (!r.ok || data.error) throw new Error(data.error || `Redis HTTP ${r.status}`);
  return data.result;
}

export async function leerJSON(clave, pordefecto = null) {
  const crudo = await redis(['GET', clave]);
  if (!crudo) return pordefecto;
  try { return JSON.parse(crudo); } catch { return pordefecto; }
}

export async function guardarJSON(clave, valor) {
  return redis(['SET', clave, JSON.stringify(valor)]);
}

export async function leerVarios(claves) {
  if (!claves.length) return [];
  const valores = await redis(['MGET', ...claves]);
  return (valores || []).map(v => {
    if (!v) return null;
    try { return JSON.parse(v); } catch { return null; }
  });
}
