import zlib from 'zlib';
import { redis, leerJSON, leerVarios, guardarJSON } from './redis.js';
import { hoyBogota, fechaExcel } from './fechas.js';
import { estadoDe, ETIQUETAS_ESTADO, ESTADOS_FINALES, leerConfig } from './tramite.js';
import { leerExpensas, cruzarExpensas } from './expensas.js';

// ============================================
// CIERRE ANUAL
// ============================================
// Foto fija de los proyectos y las expensas de un año, tal como estaban al terminarlo.
// Se guarda sola la primera vez que la plataforma lee el Excel en el año siguiente (al
// entrar alguien o con el cron de las 7 a. m.) y no se vuelve a escribir.
//   cierre:<año>:proyectos  datos del Excel, comprimidos (sin datos personales)
//   cierre:<año>:expensas   expensas por proyecto, comprimidas (solo /api/finanzas)
//   cierre:<año>:resumen    conteos; se escribe de último y marca que el cierre quedó completo

export const PRIMER_ANIO = 2026;
const clave = (anio, parte) => `cierre:${anio}:${parte}`;
const comprimir = (o) => zlib.gzipSync(JSON.stringify(o)).toString('base64');
const descomprimir = (s) => JSON.parse(zlib.gunzipSync(Buffer.from(s, 'base64')).toString('utf8'));
const anioDe = (v) => Number((fechaExcel(v) || '').slice(0, 4)) || null;

const ES_FECHA = /^(fecha|acta|suspension|maximaLegal|notif)/;
const PRIVADOS = ['solicitante', 'documento', 'correo', 'telefono', 'direccion'];

function filaCierre(p) {
  const r = {};
  for (const [k, v] of Object.entries(p)) {
    if (k === '_fila' || PRIVADOS.includes(k) || v === '' || v === null || v === undefined) continue;
    r[k] = ES_FECHA.test(k) ? (fechaExcel(v) || v) : v;
  }
  r.estadoAlCierre = ETIQUETAS_ESTADO[estadoDe(p)] || estadoDe(p);
  return r;
}

export async function asegurarCierre(proyectos, hoy = hoyBogota()) {
  const anio = Number(hoy.slice(0, 4)) - 1;
  if (anio < PRIMER_ANIO) return null;
  const delAnio = proyectos.filter(p => anioDe(p.fechaRadicacion) === anio);
  if (!delAnio.length) return null; // lectura vacía del Excel: se intenta en la próxima
  if (await redis(['EXISTS', clave(anio, 'resumen')])) return null;

  const [expensas, config] = await Promise.all([leerExpensas(), leerConfig()]);
  const filas = cruzarExpensas(expensas, proyectos, config, hoy).filas.filter(f => f.mes.startsWith(String(anio)));
  const porEstado = {};
  for (const p of delAnio) {
    const e = ETIQUETAS_ESTADO[estadoDe(p)] || estadoDe(p);
    porEstado[e] = (porEstado[e] || 0) + 1;
  }
  const resumen = {
    anio, fecha: new Date().toISOString(), radicados: delAnio.length, porEstado,
    activos: delAnio.filter(p => !ESTADOS_FINALES.includes(estadoDe(p))).length
  };
  await redis(['SET', clave(anio, 'proyectos'), comprimir(delAnio.map(filaCierre))]);
  await redis(['SET', clave(anio, 'expensas'), comprimir(filas)]);
  await guardarJSON(clave(anio, 'resumen'), resumen);
  return resumen;
}

export async function leerCierres(hoy = hoyBogota()) {
  const anios = [];
  for (let a = PRIMER_ANIO; a < Number(hoy.slice(0, 4)); a++) anios.push(a);
  return (await leerVarios(anios.map(a => clave(a, 'resumen')))).filter(Boolean);
}

// parte: 'proyectos' | 'expensas'
export async function leerCierre(anio, parte) {
  if (!/^\d{4}$/.test(String(anio)) || !(await leerJSON(clave(anio, 'resumen')))) return null;
  const crudo = await redis(['GET', clave(anio, parte)]);
  return crudo ? descomprimir(crudo) : null;
}
