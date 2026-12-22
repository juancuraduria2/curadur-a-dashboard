// Funciones para separar y comparar resultados por año. Fechas en 'dd/mm/aaaa'.

const partes = (f) => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(typeof f === 'string' ? f.trim() : '');
  return m ? { dia: +m[1], mes: +m[2], anio: +m[3] } : null;
};

// Año de radicación; si la fecha falta, sale del número (26xxxx → 2026)
export const anioDeProyecto = (p) => {
  const f = partes(p.fechaRadicacion);
  if (f) return f.anio;
  const r = /^(?:OA-)?(\d{2})\d{4}$/.exec(String(p.radicado || '').trim());
  return r ? 2000 + Number(r[1]) : null;
};

// Año en que terminó el trámite; si no hay fecha, el de radicación
export const anioDeCierre = (p, estado) => {
  const f = partes(estado === 'EXPEDIDO' ? p.fechaLicencia : p.fechaFinalizacion);
  return f ? f.anio : anioDeProyecto(p);
};

export const aniosDe = (proyectos, actual) =>
  [...new Set([actual, ...proyectos.map(anioDeProyecto).filter(Boolean)])].sort((a, b) => b - a);

// Movimiento de un año, mes a mes. Cada hecho cuenta en el mes en que ocurrió, sin
// importar el año del radicado. corte = { mes, dia } deja solo lo ocurrido hasta ese día.
export function conteoMensual(proyectos, anio, estadoDe, corte = null) {
  const porMes = Array.from({ length: 12 }, () => ({ radicados: 0, expedidos: 0, desistidos: 0, actas: 0 }));
  const contar = (f, campo) => {
    const x = partes(f);
    if (!x || x.anio !== anio || x.mes < 1 || x.mes > 12) return;
    if (corte && (x.mes > corte.mes || (x.mes === corte.mes && x.dia > corte.dia))) return;
    porMes[x.mes - 1][campo]++;
  };
  proyectos.forEach(p => {
    contar(p.fechaRadicacion, 'radicados');
    contar(p.fechaLicencia, 'expedidos');
    contar(p.actaObservaciones, 'actas');
    if (estadoDe(p) === 'DESISTIDO') contar(partes(p.fechaFinalizacion) ? p.fechaFinalizacion : p.fechaRadicacion, 'desistidos');
  });
  return porMes;
}

// Descarga una lista de objetos como CSV que Excel en español abre bien
export function descargarCSV(nombre, filas) {
  const columnas = [...new Set(filas.flatMap(Object.keys))];
  const celda = (v) => {
    let t = String(v ?? '');
    if (typeof v === 'string' && /^[=+\-@]/.test(t)) t = `'${t}`; // evita que Excel lo lea como fórmula
    return `"${t.replace(/"/g, '""')}"`;
  };
  const texto = [columnas, ...filas.map(f => columnas.map(c => f[c]))].map(f => f.map(celda).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + texto], { type: 'text/csv;charset=utf-8' }));
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
