import { redis } from './redis.js';
import { fechaExcel } from './fechas.js';
import { normalizarRadicado, estadoDe, ETIQUETAS_ESTADO, limitePagoDe } from './tramite.js';

// ============================================
// EXPENSAS DE PROYECTOS ESTRATÉGICOS
// ============================================
// Estratégico = cargo variable (CV) >= 5 millones. El cargo fijo (CF) es solo informativo.
// Los valores solo se entregan por /api/finanzas (juanmontes y luisfernando) y por el
// conector MCP. Nunca deben agregarse a /api/excel-data, que ven todos los usuarios.

export const MINIMO_ESTRATEGICO = 5000000;
const CLAVE = 'finanzas:expensas'; // hash: radicado → { cv, cf, mes, actualizado }

const esValor = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;

export async function leerExpensas() {
  const plano = (await redis(['HGETALL', CLAVE])) || [];
  const lista = [];
  for (let i = 0; i < plano.length; i += 2) {
    try { lista.push({ radicado: plano[i], ...JSON.parse(plano[i + 1]) }); } catch { /* ignorar registro dañado */ }
  }
  return lista;
}

// Recibe todas las filas del mes y guarda solo las estratégicas. Si un radicado ya
// guardado llega corregido por debajo del mínimo, se retira. Si alguna fila es
// inválida o está repetida no se guarda nada.
export async function guardarExpensas(mes, filas) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(mes || ''))) throw new Error('Mes inválido (formato AAAA-MM)');
  if (!Array.isArray(filas) || !filas.length || filas.length > 1000) throw new Error('Se esperan entre 1 y 1000 filas');
  const vistos = new Set();
  for (const f of filas) {
    const r = normalizarRadicado(f?.radicado);
    if (!r || !esValor(f.cv) || !esValor(f.cf)) throw new Error(`Fila inválida: ${JSON.stringify(f)}`);
    if (vistos.has(r)) throw new Error(`Radicado repetido: ${r}`);
    vistos.add(r);
  }
  const actualizado = new Date().toISOString();
  const guardar = [];
  const quitar = [];
  const estrategicos = [];
  for (const f of filas) {
    const r = normalizarRadicado(f.radicado);
    const cv = Math.round(f.cv);
    const cf = Math.round(f.cf);
    if (cv >= MINIMO_ESTRATEGICO) {
      estrategicos.push(r);
      guardar.push(r, JSON.stringify({ cv, cf, mes, actualizado }));
    } else quitar.push(r);
  }
  if (guardar.length) await redis(['HSET', CLAVE, ...guardar]);
  const retirados = quitar.length ? await redis(['HDEL', CLAVE, ...quitar]) : 0;
  return { recibidos: filas.length, estrategicos, retirados };
}

// Cruza las expensas con el estado actual de cada proyecto.
// situacion: porPagar (en Pagos, sin aporte) · pagado (con aporte o expedido)
//            enTramite (aún no llega a Pagos) · cerrado (desistido o negado) · sinProyecto
export function cruzarExpensas(expensas, proyectos, config, hoy) {
  const porRadicado = new Map(proyectos.map(p => [normalizarRadicado(p.radicado), p]));
  const filas = expensas.map(e => {
    const p = porRadicado.get(e.radicado);
    if (!p) return { ...e, situacion: 'sinProyecto', estado: 'No está en seguimiento', limitePago: null, fechaPago: null, marcado: false };
    const estado = estadoDe(p);
    const fechaPago = fechaExcel(p.fechaAportePagos) || null;
    let situacion = 'enTramite';
    if (['DESISTIDO', 'NEGADO'].includes(estado)) situacion = 'cerrado';
    else if (fechaPago || estado === 'EXPEDIDO') situacion = 'pagado';
    else if (estado === 'PAGOS') situacion = 'porPagar';
    return {
      ...e, situacion, fechaPago,
      estado: ETIQUETAS_ESTADO[estado] || estado,
      limitePago: situacion === 'porPagar' ? (limitePagoDe(p, config) || null) : null,
      marcado: String(p.estrategicoExcel || '').trim().toUpperCase().replace('Í', 'I') === 'SI'
    };
  }).sort((a, b) => b.cv - a.cv);

  const mesHoy = hoy.slice(0, 7);
  const suma = (cond) => filas.filter(cond).reduce((s, f) => s + f.cv, 0);
  const porMes = {};
  for (const f of filas) {
    if (f.situacion !== 'porPagar') continue;
    const k = !f.limitePago ? 'sinFecha' : f.limitePago < hoy ? 'vencidos' : f.limitePago.slice(0, 7);
    porMes[k] = porMes[k] || { cv: 0, proyectos: 0 };
    porMes[k].cv += f.cv;
    porMes[k].proyectos += 1;
  }
  return {
    hoy, minimo: MINIMO_ESTRATEGICO, filas,
    // Solo cargo variable
    pronostico: {
      porPagar: suma(f => f.situacion === 'porPagar'),
      pagadoEsteMes: suma(f => f.situacion === 'pagado' && String(f.fechaPago || '').startsWith(mesHoy)),
      enTramite: suma(f => f.situacion === 'enTramite'),
      porMes
    }
  };
}
