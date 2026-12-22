// Interpreta el reporte "Radicaciones Nuevas" (una fila por trámite radicado).
// Columnas que usa: numeroradicado, total_cargo_variable, total_cargo_fijo, total_cargo_unico
// (en pesos) y tramites, que solo viene escrito en la primera fila de cada tipo.

export function interpretarExpensas(filasExcel) {
  const limpio = (c) => String(c ?? '').trim().toLowerCase();
  const iEnc = filasExcel.findIndex(f => f.some(c => limpio(c) === 'numeroradicado'));
  const enc = iEnc >= 0 ? filasExcel[iEnc].map(limpio) : [];
  const col = { r: enc.indexOf('numeroradicado'), cv: enc.indexOf('total_cargo_variable'), cf: enc.indexOf('total_cargo_fijo'), cu: enc.indexOf('total_cargo_unico'), t: enc.indexOf('tramites') };
  if (col.r < 0 || col.cv < 0 || col.cf < 0 || col.cu < 0) {
    throw new Error('El Excel debe tener las columnas numeroradicado, total_cargo_variable, total_cargo_fijo y total_cargo_unico');
  }
  const valor = (v, radicado) => {
    if (v === null || v === undefined || String(v).trim() === '') return 0;
    const n = Number(String(v).trim());
    if (!Number.isFinite(n) || n < 0) throw new Error(`Valor no válido en el radicado ${radicado}: "${v}"`);
    return Math.round(n);
  };
  const grupos = new Map();
  const sinRadicado = []; // filas con valores pero sin número
  let tramite = '';
  for (const [i, f] of filasExcel.entries()) {
    if (i <= iEnc) continue;
    if (col.t >= 0 && f[col.t]) tramite = String(f[col.t]).trim();
    const radicado = String(f[col.r] ?? '').trim().toUpperCase().replace(/\s+/g, '');
    const cobro = { cv: valor(f[col.cv], radicado), cf: valor(f[col.cf], radicado), cu: valor(f[col.cu], radicado), tramite };
    if (!radicado) {
      if (cobro.cv + cobro.cf + cobro.cu > 0) sinRadicado.push({ fila: i + 1, ...cobro });
      continue;
    }
    grupos.set(radicado, [...(grupos.get(radicado) || []), cobro]);
  }
  if (!grupos.size) throw new Error('El Excel no tiene radicados');
  return { grupos: [...grupos].map(([radicado, cobros]) => ({ radicado, cobros })), sinRadicado };
}

// Un radicado puede salir en varias filas, una por trámite (p. ej. construcción y piscinas).
// El sistema repite en cada una el valor total, así que valores idénticos son un solo cobro.
export const valoresDistintos = ({ cobros: [a, ...resto] }) =>
  resto.some(b => b.cv !== a.cv || b.cf !== a.cf || b.cu !== a.cu);

// sumar(radicado) dice si son cobros distintos; si no, cuenta una sola vez el mayor.
export const unificar = (grupos, sumar) => grupos.map(({ radicado, cobros }) => {
  const c = sumar(radicado)
    ? cobros.reduce((a, b) => ({ cv: a.cv + b.cv, cf: a.cf + b.cf, cu: a.cu + b.cu }))
    : cobros.reduce((a, b) => (b.cv + b.cf + b.cu > a.cv + a.cf + a.cu ? b : a));
  return { radicado, cv: c.cv, cf: c.cf, cu: c.cu, tramite: [...new Set(cobros.map(x => x.tramite))].join(', ') };
});
