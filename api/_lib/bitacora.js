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
    // Se usa el HTML del Word para conservar las listas numeradas y con viñetas
    // (en el texto plano Word no incluye los números ni las viñetas automáticas)
    const mammoth = (await import('mammoth')).default;
    const html = (await mammoth.convertToHtml({ buffer })).value;
    return { texto: htmlALineas(html), porParrafo: true };
  }
  const pdf = (await import('pdf-parse/lib/pdf-parse.js')).default;
  return { texto: (await pdf(buffer)).text, porParrafo: false };
}

const entidades = (t) => t.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n));

// Convierte el HTML de mammoth en líneas: cada párrafo o ítem de lista es una línea;
// los ítems de listas numeradas llevan "N." y los de viñetas "•".
export function htmlALineas(html) {
  const lineas = [];
  const pila = []; // { tipo: 'ol'|'ul', n }
  let actual = '';
  const cerrar = () => {
    const t = entidades(actual.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    actual = '';
    if (!t) return;
    const lista = pila[pila.length - 1];
    if (!lista) lineas.push(t);
    else if (lista.tipo === 'ol' && pila.length === 1) lineas.push(`${lista.n}. ${t}`);
    else lineas.push(`• ${t}`);
  };
  for (const parte of String(html).split(/(<\/?(?:ol|ul|li|p|h\d|br)[^>]*>)/i)) {
    const tag = parte.match(/^<(\/?)(ol|ul|li|p|h\d|br)\b/i);
    if (!tag) { actual += parte; continue; }
    const [, cierre, nombre] = tag;
    const n = nombre.toLowerCase();
    if (n === 'ol' || n === 'ul') {
      cerrar();
      if (cierre) pila.pop(); else pila.push({ tipo: n, n: 0 });
    } else if (n === 'li') {
      if (!cierre) { cerrar(); if (pila.length) pila[pila.length - 1].n += 1; } else cerrar();
    } else if (n === 'br') {
      actual += ' ';
    } else if (cierre) {
      cerrar();
    }
  }
  cerrar();
  return lineas.join('\n');
}

// ---------- 3. Extraer las observaciones ----------

// Anotación con fecha: "16 OCT. 2026 VG", "28 DE SEPTIEMBRE DE 2026...", "13/11/26 NSH"
const ES_FECHA = /^(\d{1,2}\s+(DE\s+)?[A-Z]+\.?\s+(DE\s+)?\d{4}|\d{1,2}\/\d{1,2}\/\d{2,4})\b/;
const ES_PASA = /^PASA A\b/;
const ES_ARQ = (n) => /REVISION\s+(TECNICA\s+)?ARQ/.test(n) && !ES_PASA.test(n);
const ES_EST = (n) => /REVISION\s+(TECNICA\s+)?ESTRUC/.test(n) && !ES_PASA.test(n);
const ES_OBS = (n) => /^OBSERVACIONES\s*:?$/.test(n.trim());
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
function aItems(lineas, porParrafo = false) {
  const items = [];
  for (const l of lineas) {
    if (!l) continue;
    if (/^(ARTICULO|PARAGRAFO)\b/.test(normalizar(l))) {
      items.push({ viñeta: false, texto: l }); // citas de norma en párrafo aparte
    } else if (MARCA.test(l)) {
      const viñeta = /^[•●▪◦\-–]/.test(l);
      items.push({ viñeta, texto: viñeta ? l.replace(MARCA, '') : l.replace(/^(\d{1,2})\s?[.)]\s*/, '$1. ') });
    } else if (items.length && !porParrafo) {
      items[items.length - 1].texto += ` ${l}`; // PDF: líneas cortadas del mismo párrafo
    } else {
      items.push({ viñeta: false, texto: l });
    }
  }
  return items.map(i => ({ ...i, texto: i.texto.replace(/\s+/g, ' ').replace(/ ([,.;:])/g, '$1').trim() }));
}

function bloque(lineas, inicio, esOtroEncabezado, buscarObservaciones, porParrafo) {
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
  return aItems(cuerpo, porParrafo);
}

const fechaEn = (linea) => {
  const m = String(linea).match(/(\d{1,2}\s+(DE\s+)?[A-Za-zÁÉÍÓÚáéíóú]+\.?\s+(DE\s+)?\d{4}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})/);
  return m ? m[1] : '';
};

export function extraerObservaciones(entrada) {
  const { texto, porParrafo } = typeof entrada === 'string' ? { texto: entrada, porParrafo: false } : entrada;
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
  const hayObsDespues = norm.some((n, i) => i > corte && ES_OBS(n));
  if (iArq < 0 && iEst < 0 && !hayObsDespues) { corte = -1; iArq = ultimo(ES_ARQ, -1); iEst = ultimo(ES_EST, -1); }
  // Si la revisión arquitectónica no tiene título y solo dice "OBSERVACIONES",
  // se toma el último "OBSERVACIONES" que no esté dentro de la revisión estructural.
  let arqSinTitulo = false;
  if (iArq < 0) {
    // fin del bloque estructural (para no confundir su contenido)
    let finEst = -1;
    if (iEst >= 0) {
      finEst = norm.length;
      for (let i = iEst + 1; i < norm.length; i++) {
        if (ES_FECHA.test(norm[i]) || ES_PASA.test(norm[i]) || ES_ACTA_GENERADA(norm[i])) { finEst = i; break; }
      }
    }
    norm.forEach((n, i) => {
      if (i > corte && ES_OBS(n) && !(iEst >= 0 && i > iEst && i < finEst)) { iArq = i; arqSinTitulo = true; }
    });
  }
  const secciones = [];
  if (iArq >= 0) {
    const items = bloque(lineas, iArq, ES_EST, !arqSinTitulo, porParrafo);
    if (items.length) secciones.push({ tipo: 'arquitectonica', titulo: 'OBSERVACIONES ARQUITECTÓNICAS', fecha: fechaEn(lineas[iArq]) || (lineas.slice(Math.max(0, iArq - 40), iArq).reverse().map(fechaEn).find(Boolean) || ''), encabezado: arqSinTitulo ? 'OBSERVACIONES' : lineas[iArq], items, sinTitulo: arqSinTitulo });
  }
  if (iEst >= 0) {
    const items = bloque(lineas, iEst, (n) => ES_ARQ(n) || ES_OBS(n), false, porParrafo);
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
  const esNumero = (it) => !it.viñeta && /^\d{1,2}\. /.test(it.texto);
  const hayNumeros = seccion.items.some(esNumero);
  let n = 0;
  const lineas = [];
  for (const it of seccion.items) {
    if (!hayNumeros) {
      // Sin numeración en la bitácora: cada párrafo o viñeta es una observación numerada
      if (/^[A-ZÁÉÍÓÚÑ0-9 ().,\-–]+:$/.test(it.texto)) { lineas.push('', it.texto); continue; } // subtítulo
      n += 1; lineas.push('', `${n}. ${it.texto}`); continue;
    }
    if (esNumero(it)) { lineas.push('', it.texto); continue; }
    lineas.push(it.viñeta ? `• ${it.texto}` : it.texto);
  }
  return lineas.join('\n').trim();
}
