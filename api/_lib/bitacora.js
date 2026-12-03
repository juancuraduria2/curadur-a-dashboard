import { sitioId, tokenGraph } from './excel.js';

// ============================================
// BITÁCORA DEL PROYECTO → OBSERVACIONES DEL ACTA
// ============================================
// La bitácora es el historial del proyecto en SharePoint (Word o PDF). Los
// profesionales escriben ahí sus revisiones; de ahí sale el acta de observaciones.
//
// 1. buscarBitacora(radicado): busca en el SharePoint de la intranet el archivo
//    del radicado (prefiere los que se llaman "bitácora", Word antes que PDF).
// 2. textoDeArchivo(): saca el texto del Word (.docx) o del PDF.
// 3. extraerObservaciones(): toma la última revisión arquitectónica (lo que va
//    después de "OBSERVACIONES") y la última revisión estructural, hasta la
//    siguiente anotación con fecha o "PASA A ...".

const normalizar = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

// ---------- 1. Buscar el archivo ----------

export async function buscarBitacora(radicado) {
  const token = await tokenGraph();
  const sitio = await sitioId();
  const q = encodeURIComponent(String(radicado).replace(/'/g, ''));
  const r = await fetch(
    `https://graph.microsoft.com/v1.0/sites/${sitio}/drive/root/search(q='${q}')?$select=id,name,webUrl,file,lastModifiedDateTime,parentReference&$top=100`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const data = await r.json();
  const rad = normalizar(radicado).replace(/\s+/g, '');
  const candidatos = (data.value || [])
    .filter(f => f.file && normalizar(f.name).replace(/\s+/g, '').includes(rad) && /\.(docx|pdf)$/i.test(f.name))
    .map(f => {
      const n = normalizar(f.name);
      const puntos = (n.includes('BITACORA') || n.includes('BIT ') || n.startsWith('BIT') ? 10 : 0) + (/\.DOCX$/.test(n) ? 2 : 0);
      return { ...f, puntos };
    })
    .sort((a, b) => b.puntos - a.puntos || String(b.lastModifiedDateTime).localeCompare(String(a.lastModifiedDateTime)));
  return candidatos[0] || null;
}

export async function descargarArchivo(id) {
  const token = await tokenGraph();
  const r = await fetch(`https://graph.microsoft.com/v1.0/sites/${await sitioId()}/drive/items/${id}/content`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!r.ok) throw new Error(`No se pudo descargar la bitácora (${r.status})`);
  return Buffer.from(await r.arrayBuffer());
}

// ---------- 2. Texto del archivo ----------

export async function textoDeArchivo(buffer, nombre) {
  if (/\.docx$/i.test(nombre)) {
    const mammoth = (await import('mammoth')).default;
    return (await mammoth.extractRawText({ buffer })).value;
  }
  const pdf = (await import('pdf-parse/lib/pdf-parse.js')).default;
  return (await pdf(buffer)).text;
}

// ---------- 3. Extraer las observaciones ----------

// Anotación con fecha: "16 OCT. 2026 VG", "28 DE SEPTIEMBRE DE 2026...", "13/11/26 NSH"
const ES_FECHA = /^(\d{1,2}\s+(DE\s+)?[A-Z]+\.?\s+(DE\s+)?\d{4}|\d{1,2}\/\d{1,2}\/\d{2,4})\b/;
const ES_PASA = /^PASA A\b/;
const ES_ARQ = (n) => /REVISION\s+ARQUITECT/.test(n) && !ES_PASA.test(n);
const ES_EST = (n) => /REVISION\s+ESTRUCTURAL/.test(n) && !ES_PASA.test(n);
const ES_ACTA_GENERADA = (n) => /(GENERA|COMUNICA|NOTIFICA).*ACTA/.test(n);
const MARCA = /^(\d{1,2}\s?[.)]|[•●▪◦\-–])\s*/;

function limpiarLineas(texto) {
  const crudas = String(texto || '').replace(/\r/g, '').split('\n').map(l => l.replace(/[ \t ]+/g, ' ').trim());
  const lineas = [];
  for (const l of crudas) {
    // Superíndices del PDF: "m" + "2" en la línea siguiente → "m²"
    if (/^[23]$/.test(l) && lineas.length && /m$/.test(lineas[lineas.length - 1])) {
      lineas[lineas.length - 1] += l === '2' ? '²' : '³';
      continue;
    }
    lineas.push(l);
  }
  return lineas;
}

// Une las líneas cortadas en párrafos; cada número o viñeta empieza un ítem nuevo
function aItems(lineas) {
  const items = [];
  for (const l of lineas) {
    if (!l) continue;
    if (/^(ARTICULO|PARAGRAFO)\b/.test(normalizar(l))) {
      items.push({ viñeta: false, texto: l }); // citas de norma en párrafo aparte
    } else if (MARCA.test(l)) {
      const viñeta = /^[•●▪◦\-–]/.test(l);
      items.push({ viñeta, texto: viñeta ? l.replace(MARCA, '') : l.replace(/^(\d{1,2})\s?[.)]\s*/, '$1. ') });
    } else if (items.length) {
      items[items.length - 1].texto += ` ${l}`;
    } else {
      items.push({ viñeta: false, texto: l });
    }
  }
  return items.map(i => ({ ...i, texto: i.texto.replace(/\s+/g, ' ').replace(/ ([,.;:])/g, '$1').trim() }));
}

function bloque(lineas, inicio, esOtroEncabezado, buscarObservaciones) {
  let desde = inicio + 1;
  if (buscarObservaciones) {
    for (let i = desde; i < lineas.length; i++) {
      const n = normalizar(lineas[i]);
      if (ES_FECHA.test(n) || ES_PASA.test(n) || esOtroEncabezado(n)) break;
      if (/^OBSERVACIONES\b/.test(n)) { desde = i + 1; break; }
    }
  }
  const cuerpo = [];
  for (let i = desde; i < lineas.length; i++) {
    const n = normalizar(lineas[i]);
    if (ES_FECHA.test(n) || ES_PASA.test(n) || esOtroEncabezado(n) || ES_ACTA_GENERADA(n)) break;
    cuerpo.push(lineas[i]);
  }
  return aItems(cuerpo);
}

const fechaEn = (linea) => {
  const m = String(linea).match(/(\d{1,2}\s+(DE\s+)?[A-Za-zÁÉÍÓÚáéíóú]+\.?\s+(DE\s+)?\d{4}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})/);
  return m ? m[1] : '';
};

export function extraerObservaciones(texto) {
  const lineas = limpiarLineas(texto);
  const norm = lineas.map(normalizar);

  // Solo se miran las revisiones posteriores a la última acta ya generada; si no hay
  // ninguna después, se toman las últimas que existan.
  let corte = -1;
  norm.forEach((n, i) => { if (ES_ACTA_GENERADA(n)) corte = i; });
  const ultimo = (prueba, desde) => {
    let idx = -1;
    norm.forEach((n, i) => { if (i > desde && prueba(n)) idx = i; });
    return idx;
  };
  let iArq = ultimo(ES_ARQ, corte);
  let iEst = ultimo(ES_EST, corte);
  if (iArq < 0 && iEst < 0) { iArq = ultimo(ES_ARQ, -1); iEst = ultimo(ES_EST, -1); }

  const secciones = [];
  if (iArq >= 0) {
    const items = bloque(lineas, iArq, ES_EST, true);
    if (items.length) secciones.push({ tipo: 'arquitectonica', titulo: 'OBSERVACIONES ARQUITECTÓNICAS', fecha: fechaEn(lineas[iArq]), encabezado: lineas[iArq], items });
  }
  if (iEst >= 0) {
    const items = bloque(lineas, iEst, ES_ARQ, false);
    if (items.length) secciones.push({ tipo: 'estructural', titulo: 'OBSERVACIONES ESTRUCTURALES', fecha: fechaEn(lineas[iEst]), encabezado: lineas[iEst], items });
  }
  return secciones;
}

// Texto listo para el correo (los "•" seguidos se muestran como lista)
export function observacionesATexto(secciones) {
  return secciones.map(s => {
    const partes = [s.titulo];
    let lista = [];
    const cerrarLista = () => { if (lista.length) { partes.push(lista.join('\n')); lista = []; } };
    for (const it of s.items) {
      if (it.viñeta) lista.push(`• ${it.texto}`);
      else { cerrarLista(); partes.push(it.texto); }
    }
    cerrarLista();
    return partes.join('\n\n');
  }).join('\n\n');
}

// Texto de una sección para el acta en PDF: numeradas "1." y viñetas "•".
// Si la sección no trae números (p. ej. la estructural con viñetas), cada viñeta
// de primer nivel se vuelve una observación numerada.
export function seccionATextoActa(seccion) {
  const hayNumeros = seccion.items.some(it => !it.viñeta && /^\d{1,2}\. /.test(it.texto));
  let n = 0;
  const lineas = [];
  for (const it of seccion.items) {
    if (!hayNumeros && it.viñeta) { n += 1; lineas.push('', `${n}. ${it.texto}`); continue; }
    if (!it.viñeta && /^\d{1,2}\. /.test(it.texto)) { lineas.push('', it.texto); continue; }
    lineas.push(it.viñeta ? `• ${it.texto}` : it.texto);
  }
  return lineas.join('\n').trim();
}
