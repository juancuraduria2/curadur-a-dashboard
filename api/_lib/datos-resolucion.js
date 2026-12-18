// ============================================
// NÚMERO Y TÍTULO DE LA RESOLUCIÓN, SACADOS DE LA BITÁCORA
// ============================================
// Al expedir, en la bitácora se anota p. ej. "02 DICIEMBRE 2026 (LICENCIAS) / LIC. CONSTRUCCIÓN Nº 2305"
// y se pega el texto de la resolución: "...solicitó a este Despacho LICENCIA URBANÍSTICA DE
// CONSTRUCCIÓN Modalidad MODIFICACIÓN, para el predio...".
// Las licencias se numeran 66001-2-<año en dos cifras>-<consecutivo de 4 cifras>.

const N = 'N\\s*[º°o]\\.?\\s*';

export function datosResolucion(texto, { tipo = 'licencia', fechaActo = '' } = {}) {
  const t = String(texto || '').replace(/\u00a0/g, ' ');
  const out = {};

  // Número: la última anotación de expedición (la más reciente en la bitácora)
  const patrones = tipo === 'licencia'
    // 1º la anotación de expedición en su propia línea ("LIC. CONSTRUCCIÓN Nº 2305");
    // 2º otras menciones, sin las licencias anteriores que se citan ("…Res. Nº 66001-2-25-2842 de construcción del…, expedida")
    ? [new RegExp(`^[ \\t•*-]*LIC(?:\\.|ENCIA)?\\s+[A-ZÁÉÍÓÚÑ .-]{0,40}?${N}((?:66001-2-\\d{2}-)?\\d{3,5})[ \\t.]*$`, 'gim'),
       new RegExp(`\\b(?:LIC\\.?|LICENCIA)\\s+[A-ZÁÉÍÓÚÑ .]{0,40}?${N}((?:66001-2-\\d{2}-)?\\d{3,5})\\b(?![^\\n]{0,80}expedida)`, 'gi')]
    // primero las anotaciones que dicen desistimiento/negación; si no hay, cualquier "Resolución Nº"
    // (sin la Resolución 1025 de 2021 del Ministerio, que se cita en los considerandos)
    : [new RegExp(`\\b(?:DESISTIMIENTO|DESIST\\.?|NEGACI[OÓ]N|NIEGA)[A-ZÁÉÍÓÚÑ .]{0,40}?${N}(\\d{3,6})\\b`, 'gi'),
       new RegExp(`\\b(?:RESOLUCI[OÓ]N|RES\\.?)[A-ZÁÉÍÓÚÑ .]{0,40}?${N}(?!1025\\s+de\\s+diciembre)(\\d{3,6})\\b`, 'gi')];
  let ultimo = null;
  for (const re of patrones) {
    for (const m of t.matchAll(re)) if (!ultimo || m.index > ultimo.index) ultimo = m;
    if (ultimo) break;
  }
  if (ultimo) {
    let num = ultimo[1];
    if (tipo === 'licencia' && !num.includes('-')) {
      const yy = (fechaActo || new Date().toISOString()).slice(2, 4);
      num = `66001-2-${yy}-${num.padStart(4, '0')}`;
    }
    out.numero = num;
  }

  // Título: "LICENCIA URBANÍSTICA DE … Modalidad …" hasta la coma o "para el predio"
  if (tipo === 'licencia') {
    let tit = null;
    for (const m of t.matchAll(/(LICENCIA\s+URBAN[ÍI]STICA\s+DE\s+[^,\n]{3,80}?)\s+MODALIDAD\s+([^,\n]{2,160}?)(?=\s*,|\s+para\s+(?:el|la|los|las)\b|\s+en\s+el\s+predio|\n|$)/gi)) tit = m;
    if (tit) {
      const limpio = (s) => s.replace(/\s+/g, ' ').trim().toUpperCase();
      out.titulo = `${limpio(tit[1])} Modalidad ${limpio(tit[2])}`;
    }
  } else if (tipo === 'desistimiento') {
    out.titulo = 'Por el cual se dispone archivo por desistimiento';
  }
  return out;
}
