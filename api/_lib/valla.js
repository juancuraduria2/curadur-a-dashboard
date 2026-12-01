import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { VALLA_PLANTILLA_BASE64 } from './valla-plantilla.js';

// ============================================
// VALLA INFORMATIVA (PDF por radicado)
// ============================================
// Toma la plantilla oficial, tapa el recuadro amarillo y escribe los datos del
// radicado. Johana puede editar cada campo antes de enviarla.
// Coordenadas en puntos PDF (hoja carta 612 x 792, origen abajo a la izquierda).

const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
export const fechaValla = (iso) => (iso ? `${parseInt(iso.slice(8, 10), 10)} ${MESES[parseInt(iso.slice(5, 7), 10) - 1]} ${iso.slice(0, 4)}` : '');

export const OBJECIONES = 'TODA PERSONA INTERESADA EN FORMULAR OBJECIONES A LA EXPEDICIÓN DE LA LICENCIA URBANISTICA, PODRA HACERSE PARTE EN EL TRAMITE ADMINISTRATIVO DESDE LA FECHA DE RADICACION DE LA SOLICITUD HASTA ANTES DE LA EXPEDICION DEL ACTO ADMINISTRATIVO QUE RESUELVA LA SOLICITUD.';

export function camposValla(p, guardados = {}) {
  return {
    curador: 'Arq. LUIS FERNANDO MONTES POSADA',
    cargo: 'CURADOR URBANO No. 2 DE PEREIRA',
    radicado: String(p.radicado || '').trim(),
    fecha: fechaValla(p.fechaRadicacion),
    uso: String(p.uso || '').trim().toUpperCase(),
    descripcion: String(p.descripcion || '').trim().toUpperCase(),
    ...guardados
  };
}

// Corta el texto en líneas que quepan en el ancho dado
function partir(texto, fuente, tam, ancho) {
  const palabras = String(texto || '').split(/\s+/).filter(Boolean);
  const lineas = [];
  let actual = '';
  for (const w of palabras) {
    const prueba = actual ? `${actual} ${w}` : w;
    if (fuente.widthOfTextAtSize(prueba, tam) > ancho && actual) { lineas.push(actual); actual = w; }
    else actual = prueba;
  }
  if (actual) lineas.push(actual);
  return lineas;
}

// Quita caracteres que la fuente estándar no puede escribir
const limpio = (t) => String(t || '').replace(/[^ -ÿ]/g, '').slice(0, 400);

export async function generarValla(campos) {
  const pdf = await PDFDocument.load(Buffer.from(VALLA_PLANTILLA_BASE64, 'base64'));
  const pagina = pdf.getPages()[0];
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const negro = rgb(0, 0, 0);
  const amarillo = rgb(1, 1, 0);

  // Recuadro amarillo: se tapa el contenido y se vuelve a escribir
  const caja = { x: 58, y: 296, ancho: 494, alto: 270 };
  pagina.drawRectangle({ x: caja.x, y: caja.y, width: caja.ancho, height: caja.alto, color: amarillo });
  pagina.drawRectangle({ x: caja.x + 6, y: caja.y - 1, width: caja.ancho - 6, height: caja.alto - 4, borderColor: rgb(0.55, 0.55, 0.55), borderWidth: 0.8 });

  const centro = (texto, y, tam = 14) => {
    const t = limpio(texto);
    pagina.drawText(t, { x: 306 - normal.widthOfTextAtSize(t, tam) / 2, y, size: tam, font: normal, color: negro });
  };
  centro(campos.curador, 545);
  centro(campos.cargo, 529);
  centro('INICIACION DE TRAMITE ADMINISTRATIVO', 513);

  const xEtiqueta = 71;
  const xValor = 222;
  const fila = (etiqueta, valor, y) => {
    pagina.drawText(etiqueta, { x: xEtiqueta, y, size: 11.5, font: negrita, color: negro });
    pagina.drawText(limpio(valor), { x: xValor, y, size: 11.5, font: negrita, color: negro });
  };
  fila('RADICACIÓN No.', campos.radicado, 480);
  fila('FECHA DE RADICACION:', campos.fecha, 456);
  fila('USO SOLICITADO:', campos.uso, 436);

  // Descripción general (puede ocupar varias líneas)
  let y = 410;
  const etiquetaDesc = 'DESCRIPCIÓN GENERAL: ';
  const anchoEtiqueta = negrita.widthOfTextAtSize(etiquetaDesc, 11.5);
  pagina.drawText(etiquetaDesc, { x: xEtiqueta, y, size: 11.5, font: negrita, color: negro });
  const lineasDesc = partir(limpio(campos.descripcion), negrita, 11.5, 470 - anchoEtiqueta);
  const resto = lineasDesc.length ? partir(lineasDesc.slice(1).join(' '), negrita, 11.5, 470) : [];
  if (lineasDesc[0]) pagina.drawText(lineasDesc[0], { x: xEtiqueta + anchoEtiqueta, y, size: 11.5, font: negrita, color: negro });
  for (const l of resto.slice(0, 3)) { y -= 15; pagina.drawText(l, { x: xEtiqueta, y, size: 11.5, font: negrita, color: negro }); }

  // Texto de objeciones
  y -= 30;
  for (const l of partir(OBJECIONES, normal, 8.6, 474)) {
    pagina.drawText(l, { x: xEtiqueta, y, size: 8.6, font: normal, color: negro });
    y -= 13;
  }

  return Buffer.from(await pdf.save());
}
