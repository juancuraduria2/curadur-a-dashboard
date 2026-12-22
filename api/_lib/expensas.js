import { redis } from './redis.js';
import { fechaExcel } from './fechas.js';
import { normalizarRadicado, estadoDe, ETIQUETAS_ESTADO, limitePagoDe } from './tramite.js';

// ============================================
// EXPENSAS POR PROYECTO (estratégicos y no estratégicos)
// ============================================
// Estratégico = cargo variable (CV) >= 5 millones. El cargo fijo (CF) y el cargo
// único (CU) no cuentan para el mínimo ni para el pronóstico.
// Los valores solo se entregan por /api/finanzas (juanmontes y luisfernando) y por el
// conector MCP. Nunca deben agregarse a /api/excel-data, que ven todos los usuarios.

export const MINIMO_ESTRATEGICO = 5000000;
const CLAVE = 'finanzas:expensas'; // hash: radicado → { cv, cf, cu, tramite, mes, actualizado }

const esValor = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;

export async function leerExpensas() {
  const plano = (await redis(['HGETALL', CLAVE])) || [];
  const lista = [];
  for (let i = 0; i < plano.length; i += 2) {
    try { lista.push({ radicado: plano[i], ...JSON.parse(plano[i + 1]) }); } catch { /* ignorar registro dañado */ }
  }
  return lista;
}

// Guarda todas las filas del mes; enviar de nuevo un radicado reemplaza sus valores.
// Si alguna fila es inválida o está repetida no se guarda nada.
export async function guardarExpensas(mes, filas) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(mes || ''))) throw new Error('Mes inválido (formato AAAA-MM)');
  if (!Array.isArray(filas) || !filas.length || filas.length > 1000) throw new Error('Se esperan entre 1 y 1000 filas');
  const actualizado = new Date().toISOString();
  const vistos = new Set();
  const guardar = [];
  const estrategicos = [];
  for (const f of filas) {
    const r = normalizarRadicado(f?.radicado);
    const cu = f?.cu ?? 0;
    if (!r || !esValor(f.cv) || !esValor(f.cf) || !esValor(cu)) throw new Error(`Fila inválida: ${JSON.stringify(f)}`);
    if (vistos.has(r)) throw new Error(`Radicado repetido: ${r}`);
    vistos.add(r);
    const cv = Math.round(f.cv);
    guardar.push(r, JSON.stringify({
      cv, cf: Math.round(f.cf), cu: Math.round(cu), tramite: String(f.tramite || '').slice(0, 120), mes, actualizado
    }));
    if (cv >= MINIMO_ESTRATEGICO) estrategicos.push(r);
  }
  await redis(['HSET', CLAVE, ...guardar]);
  return { recibidos: filas.length, estrategicos };
}

// Pronóstico de un grupo de proyectos. Solo cargo variable.
function pronosticoDe(filas, hoy) {
  const mesHoy = hoy.slice(0, 7);
  const suma = (cond) => filas.filter(cond).reduce((s, f) => s + f.cv, 0);
  const porMes = {};
  for (const f of filas) {
    if (f.situacion !== 'porPagar' || !f.cv) continue;
    const k = !f.limitePago ? 'sinFecha' : f.limitePago < hoy ? 'vencidos' : f.limitePago.slice(0, 7);
    porMes[k] = porMes[k] || { cv: 0, proyectos: 0 };
    porMes[k].cv += f.cv;
    porMes[k].proyectos += 1;
  }
  return {
    proyectos: filas.length,
    porPagar: suma(f => f.situacion === 'porPagar'),
    pagadoEsteMes: suma(f => f.situacion === 'pagado' && String(f.fechaPago || '').startsWith(mesHoy)),
    enTramite: suma(f => f.situacion === 'enTramite'),
    porMes
  };
}

// Cruza las expensas con el estado actual de cada proyecto.
// situacion: porPagar (en Pagos, sin aporte) · pagado (con aporte o expedido)
//            enTramite (aún no llega a Pagos) · cerrado (desistido o negado) · sinProyecto
export function cruzarExpensas(expensas, proyectos, config, hoy) {
  const porRadicado = new Map(proyectos.map(p => [normalizarRadicado(p.radicado), p]));
  const filas = expensas.map(e => {
    const base = { ...e, cu: e.cu || 0, estrategico: e.cv >= MINIMO_ESTRATEGICO };
    const p = porRadicado.get(e.radicado);
    if (!p) return { ...base, situacion: 'sinProyecto', estado: 'No está en seguimiento', limitePago: null, fechaPago: null, marcado: false };
    const estado = estadoDe(p);
    const fechaPago = fechaExcel(p.fechaAportePagos) || null;
    let situacion = 'enTramite';
    if (['DESISTIDO', 'NEGADO'].includes(estado)) situacion = 'cerrado';
    else if (fechaPago || estado === 'EXPEDIDO') situacion = 'pagado';
    else if (estado === 'PAGOS') situacion = 'porPagar';
    return {
      ...base, situacion, fechaPago,
      estado: ETIQUETAS_ESTADO[estado] || estado,
      limitePago: situacion === 'porPagar' ? (limitePagoDe(p, config) || null) : null,
      marcado: String(p.estrategicoExcel || '').trim().toUpperCase().replace('Í', 'I') === 'SI'
    };
  }).sort((a, b) => b.cv - a.cv || b.cu - a.cu);

  // Expensas liquidadas por mes de radicación. El CV de desistidos y negados va aparte.
  const meses = {};
  for (const f of filas) {
    const m = meses[f.mes] = meses[f.mes] || { mes: f.mes, radicados: 0, cvEstrategicos: 0, cvNoEstrategicos: 0, cf: 0, cu: 0, cvCerrados: 0 };
    m.radicados += 1;
    m.cf += f.cf;
    m.cu += f.cu;
    if (f.situacion === 'cerrado') m.cvCerrados += f.cv;
    else m[f.estrategico ? 'cvEstrategicos' : 'cvNoEstrategicos'] += f.cv;
  }
  return {
    hoy, minimo: MINIMO_ESTRATEGICO, filas,
    pronostico: {
      estrategicos: pronosticoDe(filas.filter(f => f.estrategico), hoy),
      noEstrategicos: pronosticoDe(filas.filter(f => !f.estrategico), hoy),
      total: pronosticoDe(filas, hoy)
    },
    meses: Object.values(meses).sort((a, b) => b.mes.localeCompare(a.mes)),
    // Meses subidos cuando solo se guardaban los estratégicos (sin campo cu)
    mesesIncompletos: [...new Set(expensas.filter(e => e.cu === undefined).map(e => e.mes))].sort()
  };
}
