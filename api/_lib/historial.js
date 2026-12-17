import { fechaExcel } from './fechas.js';
import { buscarBitacora, descargarArchivo, htmlALineas } from './bitacora.js';
import { REVISORES } from './revisores.js';

// ============================================
// HISTORIAL DE UN PROYECTO: línea de tiempo del Excel + bitácora de SharePoint
// ============================================

const nombre = (ini) => {
  const k = String(ini || '').trim().toUpperCase();
  return !k || k === '/' ? '' : (REVISORES[k] ? `${REVISORES[k]} (${k})` : k);
};

const HITOS = [
  ['fechaRadicacion', 'Radicación'],
  ['fechaLegal', 'Legal y debida forma'],
  ['fechaAporteValla', 'Aporte de la fotografía de la valla'],
  ['fechaAsignacionArq', 'Asignación a revisión arquitectónica', 'nombreArquitecto'],
  ['fechaPrimeraRevArq', '1ª revisión arquitectónica', 'nombreArquitecto'],
  ['fechaIngresoIng', 'Ingreso a revisión estructural', 'nombreIngeniero'],
  ['fechaPrimeraRevIng', '1ª revisión estructural', 'nombreIngeniero'],
  ['actaObservaciones', 'Notificación del acta de observaciones'],
  ['actaSolicitudAmpliacion', 'Solicitud de ampliación de términos'],
  ['fechaRespuestaActa', 'Respuesta del cliente al acta'],
  ['fechaAsigArqActa', 'Asignación arquitectónica de la respuesta al acta', 'nombreArquitecto'],
  ['fechaAsigEstrActa', 'Asignación estructural de la respuesta al acta', 'nombreIngeniero'],
  ['fechaSegundaRevArq', '2ª revisión arquitectónica', 'nombreArquitecto'],
  ['fechaSegundaRevEstr', '2ª revisión estructural', 'nombreIngeniero'],
  ['fechaTerceraRevArq', '3ª revisión arquitectónica', 'nombreArquitecto'],
  ['fechaTerceraRevEstr', '3ª revisión estructural', 'nombreIngeniero'],
  ['fechaRevFinalArq', 'Revisión final arquitectónica', 'nombreArquitecto'],
  ['suspensionSolicitud', 'Solicitud de suspensión de términos'],
  ['fechaInicioPagos', 'Notificación de pagos'],
  ['fechaAportePagos', 'Aporte de pagos'],
  ['fechaLicencia', 'Expedición de la licencia']
];

export function lineaDeTiempo(p) {
  return HITOS.map(([campo, evento, quien]) => {
    const fecha = fechaExcel(p[campo]);
    return fecha ? { fecha, evento, ...(quien && nombre(p[quien]) ? { responsable: nombre(p[quien]) } : {}) } : null;
  }).filter(Boolean).sort((a, b) => a.fecha.localeCompare(b.fecha));
}

// HTML del Word limpio: solo etiquetas de texto, listas y tablas, sin atributos ni imágenes
const PERMITIDAS = new Set(['p', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'br', 'sup', 'sub']);
function limpiarHtml(html) {
  return String(html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/?([a-z0-9]+)\b([^>]*)>/gi, (todo, tag, attrs) => {
      const t = tag.toLowerCase();
      if (!PERMITIDAS.has(t)) return '';
      if (todo.startsWith('</')) return `</${t}>`;
      const span = ['td', 'th'].includes(t) ? (attrs.match(/\b(colspan|rowspan)="\d+"/gi) || []).join(' ') : '';
      return `<${t}${span ? ' ' + span : ''}>`;
    });
}

export async function leerBitacora(radicado, { conHtml = true } = {}) {
  const archivo = await buscarBitacora(radicado);
  if (!archivo) return null;
  const buffer = await descargarArchivo(archivo.id);
  const base = { nombre: archivo.name, webUrl: archivo.webUrl, modificado: archivo.lastModifiedDateTime };
  if (/\.docx$/i.test(archivo.name)) {
    const mammoth = (await import('mammoth')).default;
    const html = (await mammoth.convertToHtml({ buffer }, { convertImage: mammoth.images.imgElement(() => ({ src: '' })) })).value;
    return { ...base, tipo: 'word', texto: htmlALineas(html), ...(conHtml ? { html: limpiarHtml(html) } : {}) };
  }
  const pdf = (await import('pdf-parse/lib/pdf-parse.js')).default;
  return { ...base, tipo: 'pdf', texto: (await pdf(buffer)).text };
}
