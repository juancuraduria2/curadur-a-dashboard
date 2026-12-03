import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { FIRMAS } from './firmas-datos.js';
import { CARLITO_REGULAR, CARLITO_BOLD, LOGO_PNG } from './recursos-acta.js';

// ============================================
// ACTA DE OBSERVACIONES Y CORRECCIONES (PDF)
// ============================================
// Reproduce el formato oficial de la Curaduría: logo, título con número AOC,
// datos del solicitante y del predio, observaciones arquitectónicas y
// estructurales numeradas, plazo para subsanar, firmas y hoja de notificación.
// Fuente Carlito (métricamente igual a Calibri, licencia libre).
//
// Formato del texto de observaciones (lo que se edita en la plataforma):
//   "1. texto"      → observación numerada (sangría francesa)
//   "• texto"       → viñeta dentro de la observación
//   "TÍTULO:"       → subtítulo en negrilla (todo en mayúsculas y termina en ":")
//   otra línea      → párrafo dentro de la observación anterior
//   **texto**       → negrilla

// Copia en un Uint8Array propio: pdf-lib lee el ArrayBuffer completo e ignora el
// desplazamiento de los Buffer de Node (en producción eso daba 'SOI not found in JPEG').
const bytes = (b64) => new Uint8Array(Buffer.from(b64, 'base64'));
const imagenFirma = (k) => bytes(FIRMAS[k]);

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export const fechaActa = (iso) => (iso ? `${iso.slice(8, 10)} ${MESES[parseInt(iso.slice(5, 7), 10) - 1]} ${iso.slice(0, 4)}` : '');

// Etiquetas de los profesionales (por las iniciales del Excel) y firma del curador
export const REVISORES = {
  DMUM: 'Diana Uribe', AMMF: 'Adriana Marulanda', LAA: 'Laura Arandia', MCMF: 'Camila Marulanda', MPMP: 'Maria Paula Montes',
  CERA: 'Camilo Rodriguez', JOGL: 'Jorge Obed', ACU: 'Alejandra Calderon'
};
const imagenRevisor = (clave) => {
  const k = String(clave || '').trim().toUpperCase();
  return REVISORES[k] && FIRMAS[k] ? imagenFirma(k) : null;
};

const PIE_1 = 'Tel. 3454110 / 3454111   ·   Cel. (321) 6521692   ·   curaduria2pereira@gmail.com';
const PIE_2 = 'Cl. 19 #6-48 Centro Comercial Alcides Arévalo (Oficina 408) Pereira';

const NOTA = '"Si las observaciones aquí descritas conllevan a introducir cambios arquitectónicos y estructurales en el proyecto presentado; el diseño estructural, los estudios geotécnicos, diseño de elementos no estructurales y el diseño arquitectónico que se presente como respuesta a esta acta de observaciones deberá dar cumplimiento al reglamento Colombiano de construcción sismorresistente NSR-10 y la norma que lo adicione, modifique y sustituya, así como el cumplimiento de las normas urbanísticas y de edificación que le sean aplicables."';

// Convierte "texto con **negrilla**" en trozos { t, b }
const trozos = (texto, base = false) => String(texto || '').split(/(\*\*[^*]+\*\*)/).filter(Boolean)
  .map(t => (t.startsWith('**') && t.endsWith('**') ? { t: t.slice(2, -2), b: true } : { t, b: base }));

// Reemplaza caracteres que la fuente no trae
const limpio = (t) => String(t || '').replace(/[‐‑]/g, '-').replace(/[​﻿]/g, '').replace(/\t/g, ' ');

export async function generarActa(c) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const normal = await pdf.embedFont(bytes(CARLITO_REGULAR), { subset: false, features: { liga: false, clig: false, dlig: false, rlig: false } });
  const negrita = await pdf.embedFont(bytes(CARLITO_BOLD), { subset: false, features: { liga: false, clig: false, dlig: false, rlig: false } });
  const logo = await pdf.embedPng(bytes(LOGO_PNG));

  const ANCHO = 612, ALTO = 792;
  const IZQ = 85, DER = 535, ARRIBA = 655, ABAJO = 78;
  const TAM = 11, INTERLINEA = 14.2;
  const negro = rgb(0, 0, 0);
  const titulo = `ACTA DE OBSERVACIONES Y CORRECCIONES   No. AOC – ${limpio(c.radicado)}`;

  let pagina, y;
  const nuevaPagina = () => {
    pagina = pdf.addPage([ANCHO, ALTO]);
    const alto = 50, ancho = (logo.width / logo.height) * alto;
    pagina.drawImage(logo, { x: 14, y: ALTO - 16 - alto, width: ancho, height: alto });
    const wT = negrita.widthOfTextAtSize(titulo, 11.5);
    pagina.drawText(titulo, { x: DER - wT, y: 712, size: 11.5, font: negrita, color: negro });
    pagina.drawLine({ start: { x: DER - wT, y: 710 }, end: { x: DER, y: 710 }, thickness: 0.7, color: negro });
    const fecha = limpio(c.fechaActa);
    pagina.drawText(fecha, { x: DER - negrita.widthOfTextAtSize(fecha, 11.5), y: 697, size: 11.5, font: negrita, color: negro });
    // Pie de página
    pagina.drawLine({ start: { x: 120, y: 44 }, end: { x: 492, y: 44 }, thickness: 0.5, color: rgb(0.8, 0.8, 0.8) });
    for (const [t, yy] of [[PIE_1, 32], [PIE_2, 21]]) {
      pagina.drawText(t, { x: 306 - normal.widthOfTextAtSize(t, 7.5) / 2, y: yy, size: 7.5, font: normal, color: rgb(0.3, 0.3, 0.3) });
    }
    y = ARRIBA;
  };
  const espacio = (n) => { if (y - n < ABAJO) nuevaPagina(); else y -= n; };

  // Escribe un párrafo con trozos {t, b}; justificado salvo la última línea
  const parrafo = (runs, { x = IZQ, ancho = DER - IZQ, alinear = 'justificar', tam = TAM, primera = null, despues = 6 } = {}) => {
    const palabras = [];
    for (const r of runs) {
      for (const w of limpio(r.t).split(/\s+/).filter(Boolean)) palabras.push({ t: w, f: r.b ? negrita : normal });
    }
    if (!palabras.length) return;
    const lineas = [];
    let actual = [], anchoActual = 0;
    const esp = normal.widthOfTextAtSize(' ', tam);
    for (const w of palabras) {
      const ww = w.f.widthOfTextAtSize(w.t, tam);
      if (actual.length && anchoActual + esp + ww > ancho) { lineas.push(actual); actual = []; anchoActual = 0; }
      actual.push({ ...w, ancho: ww });
      anchoActual += (actual.length > 1 ? esp : 0) + ww;
    }
    if (actual.length) lineas.push(actual);

    lineas.forEach((linea, i) => {
      if (y - INTERLINEA < ABAJO) nuevaPagina();
      y -= INTERLINEA;
      if (i === 0 && primera) pagina.drawText(primera.t, { x: primera.x, y, size: tam, font: primera.f || normal, color: negro });
      const total = linea.reduce((s, w) => s + w.ancho, 0);
      const ultima = i === lineas.length - 1;
      let hueco = esp;
      let xx = x;
      if (alinear === 'justificar' && !ultima && linea.length > 1) hueco = (ancho - total) / (linea.length - 1);
      if (alinear === 'derecha') xx = x + ancho - (total + esp * (linea.length - 1));
      for (const w of linea) {
        pagina.drawText(w.t, { x: xx, y, size: tam, font: w.f, color: negro });
        xx += w.ancho + hueco;
      }
    });
    y -= despues;
  };

  nuevaPagina();

  // Radicación y fecha (a la derecha)
  parrafo([{ t: `Radicación ${c.radicado}` }], { alinear: 'derecha', despues: 0 });
  parrafo([{ t: c.fechaRadicacion }], { alinear: 'derecha', despues: 10 });

  // Destinatario
  parrafo([{ t: c.tratamiento || 'Señor(a):' }], { alinear: 'izquierda', despues: 0 });
  parrafo([{ t: `${String(c.solicitante || '').replace(/\.$/, '')}.`, b: true }], { alinear: 'izquierda', despues: 0 });
  if (c.identificacion) parrafo([{ t: `Identificación: ${c.identificacion}` }], { alinear: 'izquierda', despues: 0 });
  if (c.telefono) parrafo([{ t: `Teléfono: ${c.telefono}` }], { alinear: 'izquierda', despues: 0 });
  if (c.direccion) parrafo([{ t: `Dirección del Predio: ${c.direccion}` }], { alinear: 'izquierda', despues: 0 });
  parrafo([{ t: 'Cordial saludo,' }], { alinear: 'izquierda', despues: 10 });

  // Introducción
  const predio = [
    c.matricula ? `matrícula Inmobiliaria No. ${c.matricula}` : '',
    c.fichaCatastral ? `Ficha Catastral No. ${c.fichaCatastral}` : ''
  ].filter(Boolean).join(' y ');
  parrafo([
    { t: 'Una vez efectuada la revisión técnica, jurídica, estructural y arquitectónica de la solicitud de ' },
    { t: `${c.modalidad || 'LICENCIA'},`, b: true },
    { t: ` para el predio${predio ? ` identificado con ${predio}` : ''} en cumplimiento de lo establecido y en concordancia con el artículo 2.2.6.1.2.2.4 del Decreto 1077 de 2015 modificado por el artículo 8 del Decreto 1203 de 2017, el Curador Urbano No.2 de Pereira, procede a emitir la presente ` },
    { t: 'ACTA DE OBSERVACIONES', b: true },
    { t: ', con el propósito de informarle sobre la ' },
    { t: 'documentación, actualizaciones, correcciones, aclaraciones y/o requisitos pendientes', b: true },
    { t: ' en la solicitud presentada que deben hacerse al proyecto para dar continuidad al trámite solicitado:' }
  ], { despues: 12 });

  // Observaciones
  const SANGRIA = IZQ + 18, TEXTO = IZQ + 36;
  const seccion = (nombre, texto) => {
    if (!String(texto || '').trim()) return;
    parrafo([{ t: nombre }], { alinear: 'izquierda', despues: 6 });
    const lineas = String(texto).replace(/\r/g, '').split('\n');
    for (const bruta of lineas) {
      const l = bruta.trim();
      if (!l) { espacio(4); continue; }
      const num = l.match(/^(\d{1,2})\s?[.)]\s*(.*)$/);
      const vin = l.match(/^[•●▪◦\-–]\s*(.*)$/);
      if (num) {
        parrafo(trozos(num[2]), { x: TEXTO, ancho: DER - TEXTO, primera: { t: `${num[1]}.`, x: SANGRIA }, despues: 6 });
      } else if (vin) {
        parrafo(trozos(vin[1]), { x: TEXTO + 14, ancho: DER - TEXTO - 14, primera: { t: '•', x: TEXTO + 2 }, despues: 2 });
      } else if (/^[A-ZÁÉÍÓÚÑ0-9 ().,\-–]+:$/.test(l)) {
        parrafo([{ t: l, b: true }], { alinear: 'izquierda', despues: 6 });
      } else {
        parrafo(trozos(l), { x: TEXTO, ancho: DER - TEXTO, despues: 6 });
      }
    }
    espacio(4);
  };
  seccion('ARQUITECTÓNICAS:', c.arquitectonicas);
  seccion('ESTRUCTURALES:', c.estructurales);

  // Nota, plazo y cierre
  parrafo([{ t: 'NOTA: ', b: true }, { t: NOTA }], { despues: 10 });
  parrafo([{ t: 'PLAZO PARA SUBSANAR:', b: true }], { alinear: 'izquierda', despues: 2 });
  parrafo([
    { t: 'Usted contará con un plazo de ' },
    { t: `treinta (30) días hábiles (${c.fechaLimite})`, b: true },
    { t: ' para dar respuesta a estas observaciones. Este plazo podrá ser ampliado, hasta por un término adicional de quince (15) días hábiles enviando una solicitud escrita a la curaduría o diligenciando el formato de Ampliación de Términos que encuentra en nuestra página Web. Durante este plazo se suspenderá el término para la expedición de la licencia, el cual, salvo renuncia expresa, se reanudará el día hábil siguiente al vencimiento del término máximo con el que cuenta el solicitante para dar respuesta al acta de observaciones. El lapso de tiempo entre la expedición del Acta de observaciones y la comunicación de la misma, no será contabilizado dentro del término que la curaduría tiene para pronunciarse Artículo 2.2.6.1.2.2.4 del Decreto 1077 de 2015, modificado por el artículo 19 del Decreto 1783 de diciembre de 2021.' }
  ], { despues: 10 });
  parrafo([{ t: 'En el caso de que no se dé cumplimiento a los requerimientos exigidos en esta Acta de Observaciones y Correcciones, dentro de los términos indicados, la solicitud se entenderá desistida y en consecuencia se precederá a archivar el expediente mediante acto administrativo” Art. 2.2.6.1.2.3.4 Decreto 1077 de 2015.' }], { despues: 10 });
  parrafo([{ t: 'De conformidad con el artículo 2.2.6.6.8.5 del Decreto 1077 de 2015, en caso de ser desistido el proyecto, el cargo fijo “cf”, no se reintegrará al interesado.' }], { despues: 10 });
  parrafo([{ t: 'Si tiene alguna inquietud sobre el Acta de Observaciones puede comunicarse con nosotros en los horarios establecidos y por medio de los canales de comunicación habilitados. Esperamos su pronta respuesta a la información aquí requerida para dar continuidad a su solicitud.' }], { despues: 12 });

  // Firmas (no se parten entre páginas): firma del curador y etiquetas de los revisores
  if (y - 230 < ABAJO) nuevaPagina();
  parrafo([{ t: 'Cordialmente,' }], { alinear: 'izquierda', despues: 4 });
  const firma = await pdf.embedJpg(imagenFirma('CURADOR'));
  const anchoFirma = 140, altoFirma = (firma.height / firma.width) * anchoFirma;
  y -= altoFirma;
  pagina.drawImage(firma, { x: IZQ, y, width: anchoFirma, height: altoFirma });
  y -= 2;
  parrafo([{ t: c.curador || 'LUIS FERNANDO MONTES POSADA', b: true }], { alinear: 'izquierda', despues: 0 });
  parrafo([{ t: 'Curador Urbano No.02 de Pereira.' }], { alinear: 'izquierda', despues: 18 });

  const revisores = [['Revisor Técnico Arquitectónico', c.revisorArq], ['Revisor Técnico Estructural', c.revisorEst]];
  const anchoCol = (DER - IZQ - 20) / 2;
  const imagenes = await Promise.all(revisores.map(([, k]) => { const b = imagenRevisor(k); return b ? pdf.embedJpg(b) : null; }));
  const altoEtiqueta = Math.max(...imagenes.map(im => (im ? (im.height / im.width) * Math.min(anchoCol, 215) : 30)));
  if (y - altoEtiqueta - 20 < ABAJO) nuevaPagina();
  const yTitulo = y - INTERLINEA;
  revisores.forEach(([cargo], i) => {
    const x = IZQ + i * (anchoCol + 20);
    pagina.drawText(`${cargo}:`, { x, y: yTitulo, size: 10, font: negrita, color: negro });
    const im = imagenes[i];
    if (im) {
      const w = Math.min(anchoCol, 215), h = (im.height / im.width) * w;
      pagina.drawImage(im, { x, y: yTitulo - 6 - h, width: w, height: h });
    } else {
      pagina.drawText('____________________________', { x, y: yTitulo - 24, size: TAM, font: normal, color: negro });
    }
  });
  y = yTitulo - 6 - altoEtiqueta - 10;

  // Hoja de notificación
  nuevaPagina();
  parrafo([{ t: 'Notificación al Solicitante:', b: true }], { alinear: 'izquierda', despues: 4 });
  parrafo([{ t: `Fecha de Notificación: ${c.fechaActa}.` }], { alinear: 'izquierda', despues: 12 });
  parrafo([{ t: `En la fecha notifico al solicitante de licencia urbanística con radicado ${c.radicado} del contenido del Acta de Observaciones y correcciones No. ${c.radicado}.` }], { despues: 8 });
  parrafo([{ t: 'Dejo constancia de la entrega de copia integra, autentica y gratuita al solicitante.' }], { despues: 30 });
  parrafo([{ t: 'Firma del Solicitante: _______________________________________________' }], { alinear: 'izquierda', despues: 40 });
  // Notificadora: etiqueta de Valentina (control de términos) en todas las actas
  parrafo([{ t: 'Notificadora:', b: true }], { alinear: 'izquierda', despues: 6 });
  const notificadora = await pdf.embedJpg(imagenFirma('VALENTINA'));
  const anchoN = 215, altoN = (notificadora.height / notificadora.width) * anchoN;
  if (y - altoN < ABAJO) nuevaPagina();
  y -= altoN;
  pagina.drawImage(notificadora, { x: IZQ, y, width: anchoN, height: altoN });

  return Buffer.from(await pdf.save());
}
