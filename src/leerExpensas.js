// Interpreta el reporte "Radicaciones Nuevas" (una fila por trámite radicado).
// Columnas que usa: numeroradicado, total_cargo_variable y total_cargo_fijo, en pesos.

const NOMBRES_MES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];

export function interpretarExpensas(filasExcel) {
  const limpio = (c) => String(c ?? '').trim().toLowerCase();
  const iEnc = filasExcel.findIndex(f => f.some(c => limpio(c) === 'numeroradicado'));
  const enc = iEnc >= 0 ? filasExcel[iEnc].map(limpio) : [];
  const col = { r: enc.indexOf('numeroradicado'), cv: enc.indexOf('total_cargo_variable'), cf: enc.indexOf('total_cargo_fijo') };
  if (col.r < 0 || col.cv < 0 || col.cf < 0) {
    throw new Error('El Excel debe tener las columnas numeroradicado, total_cargo_variable y total_cargo_fijo');
  }
  const valor = (v, radicado) => {
    if (v === null || v === undefined || String(v).trim() === '') return 0;
    const n = Number(String(v).trim());
    if (!Number.isFinite(n) || n < 0) throw new Error(`Valor no válido en el radicado ${radicado}: "${v}"`);
    return Math.round(n);
  };
  const grupos = new Map();
  for (const f of filasExcel.slice(iEnc + 1)) {
    const radicado = String(f[col.r] ?? '').trim().toUpperCase().replace(/\s+/g, '');
    if (!radicado) continue;
    const cobro = { cv: valor(f[col.cv], radicado), cf: valor(f[col.cf], radicado) };
    grupos.set(radicado, [...(grupos.get(radicado) || []), cobro]);
  }
  if (!grupos.size) throw new Error('El Excel no tiene radicados');
  return [...grupos].map(([radicado, cobros]) => ({ radicado, cobros }));
}

// Un radicado puede salir en varias filas (p. ej. construcción y movimiento de tierra).
// sumar(radicado) dice si son cobros distintos; si no, cuenta una sola vez el mayor.
export const unificar = (grupos, sumar) => grupos.map(({ radicado, cobros }) => {
  const c = sumar(radicado)
    ? cobros.reduce((a, b) => ({ cv: a.cv + b.cv, cf: a.cf + b.cf }))
    : cobros.reduce((a, b) => (b.cv > a.cv ? b : a));
  return { radicado, ...c };
});

// Mes sugerido: nombre del mes en el archivo y año según el radicado (26xxxx → 2026)
export function sugerirMes(nombreArchivo, grupos, hoy = new Date()) {
  const nombre = String(nombreArchivo || '').toUpperCase();
  const i = NOMBRES_MES.findIndex(m => nombre.includes(m));
  const r = grupos.map(g => g.radicado).find(x => /^\d{6}$/.test(x));
  const anio = r ? 2000 + Number(r.slice(0, 2)) : hoy.getFullYear();
  return { anio, mes: i >= 0 ? i + 1 : hoy.getMonth() + 1 };
}
