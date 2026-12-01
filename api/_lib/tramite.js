// ============================================
// LÓGICA DEL TRÁMITE (servidor) — estado, LDF, vencimientos, documentos
// ============================================
// Usado por /api/administrativo, /api/portal y /api/recordatorios para
// que el equipo, el cliente y los correos vean exactamente lo mismo.

import { fechaExcel, habilesEntre, hoyBogota, sumarHabiles } from './fechas.js';
import { leerJSON, leerVarios, redis } from './redis.js';

// ---------- Configuración (editable desde la pestaña "Configuración") ----------

export const CLAVE_CONFIG = 'adm:config';

export const CONFIG_POR_DEFECTO = {
  metaLdfDias: 5,            // días hábiles objetivo para la revisión de legal y debida forma
  diasValla: 5,              // días hábiles para aportar la fotografía de la valla (si el Excel no trae la fecha límite)
  avisos: {                  // días hábiles antes del vencimiento en que se envía recordatorio
    valla: [3, 1, 0],
    pagos: [10, 5, 2, 0],
    acta: [10, 5, 2, 0]
  },
  envioActivo: false,        // false = modo prueba: se registra lo que se enviaría pero no sale ningún correo
  copiaA: ''                 // correo interno que recibe copia oculta de cada recordatorio
};

export async function leerConfig() {
  const guardada = await leerJSON(CLAVE_CONFIG, {});
  return {
    ...CONFIG_POR_DEFECTO,
    ...guardada,
    avisos: { ...CONFIG_POR_DEFECTO.avisos, ...(guardada.avisos || {}) }
  };
}

// ---------- Catálogo de documentos ----------
// Basado en los requisitos generales del Decreto 1077 de 2015 y la
// Resolución 1025 de 2021 (Formulario Único Nacional). Se pueden agregar
// documentos personalizados por radicado.

export const CATALOGO_DOCUMENTOS = [
  'Formulario Único Nacional diligenciado y firmado',
  'Certificado de tradición y libertad (no mayor a un mes)',
  'Documento de identidad del solicitante',
  'Certificado de existencia y representación legal',
  'Poder especial debidamente otorgado',
  'Recibo de pago del impuesto predial',
  'Relación de direcciones de predios colindantes',
  'Fotografía de la valla instalada',
  'Planos arquitectónicos firmados',
  'Planos estructurales firmados',
  'Memorias de cálculo estructural',
  'Estudio geotécnico y de suelos',
  'Matrículas profesionales y certificados de vigencia',
  'Certificaciones de experiencia de los profesionales',
  'Peritaje técnico (reconocimiento de edificación)',
  'Disponibilidad de servicios públicos',
  'Levantamiento topográfico',
  'Autorización de la copropiedad / propiedad horizontal'
];

export const claveDocs = (radicado) => `adm:docs:${normalizarRadicado(radicado)}`;
export const CLAVE_DOCS_INDICE = 'adm:docs:indice';

export async function leerDocumentos(radicados) {
  const lista = await leerVarios(radicados.map(claveDocs));
  const mapa = {};
  radicados.forEach((r, i) => { mapa[normalizarRadicado(r)] = lista[i] || { items: [] }; });
  return mapa;
}

export async function radicadosConDocumentos() {
  return (await redis(['SMEMBERS', CLAVE_DOCS_INDICE])) || [];
}

// ---------- Utilidades ----------

export const normalizarRadicado = (r) => String(r || '').trim().toUpperCase().replace(/\s+/g, '');
export const soloDigitos = (v) => String(v || '').replace(/\D/g, '');

// ---------- Estado del trámite ----------
// Misma lógica de getEstadoFlujo en main.jsx (sin los ajustes manuales
// que cada usuario guarda en su navegador).

export function estadoDe(p) {
  const estado = String(p.estadoActual || '').toUpperCase().trim();
  if (estado === 'EXPEDIDO' || estado === 'EN EXPEDICION' || estado === 'EN EXPEDICIÓN') return 'EXPEDIDO';
  if (estado === 'DESISTIDO') return 'DESISTIDO';
  if (estado === 'NEGADO') return 'NEGADO';
  if (estado === 'NO L.D.F' || !fechaExcel(p.fechaLegal)) return 'PENDIENTE_LDF';
  if (estado === 'ACTA DE OBSERVACIONES') return 'ACTA_OBS';
  if (estado === 'SUSPENSIÓN DE TÉRMINOS' || estado === 'SUSPENSION DE TERMINOS') return 'SUSPENSION';
  if (estado === 'PAGOS') return 'PAGOS';
  if (estado === 'PENDIENTES' || estado === 'PENDIENTE') return 'PENDIENTE';
  if (estado.includes('ARQ')) return 'REV_ARQ';
  if (estado.includes('ESTRUC')) return 'REV_ESTR';
  if (estado === 'REVISIÓN' || estado === 'REVISION') return 'REV_ARQ';
  if (fechaExcel(p.actaObservaciones) && !fechaExcel(p.fechaRespuestaActa)) return 'ACTA_OBS';
  return 'REV_ARQ';
}

export const ESTADOS_FINALES = ['EXPEDIDO', 'NEGADO', 'DESISTIDO'];

// Etapas que ve el cliente en el portal (línea de tiempo)
export const ETAPAS_CLIENTE = [
  'Radicación',
  'Legal y debida forma',
  'Revisión técnica',
  'Acta de observaciones',
  'Pagos',
  'Licencia expedida'
];

export function etapaCliente(estado) {
  switch (estado) {
    case 'PENDIENTE_LDF': return { paso: 1, texto: 'En revisión de legal y debida forma', detalle: 'Estamos verificando que la documentación radicada esté completa.' };
    case 'REV_ARQ': return { paso: 2, texto: 'En revisión técnica (arquitectónica)', detalle: 'El equipo de arquitectura está revisando su proyecto.' };
    case 'REV_ESTR': return { paso: 2, texto: 'En revisión técnica (estructural)', detalle: 'El equipo de ingeniería está revisando su proyecto.' };
    case 'PENDIENTE': return { paso: 2, texto: 'Revisión técnica con pendientes', detalle: 'Hay aspectos por aportar o aclarar. Revise la lista de documentos.' };
    case 'ACTA_OBS': return { paso: 3, texto: 'Acta de observaciones notificada', detalle: 'Debe dar respuesta al acta dentro del plazo indicado.' };
    case 'SUSPENSION': return { paso: 3, texto: 'Términos suspendidos', detalle: 'Los términos del trámite se encuentran suspendidos.' };
    case 'PAGOS': return { paso: 4, texto: 'Proyecto viable — pendiente de pagos', detalle: 'Debe aportar los pagos de impuestos, expensas y demás obligaciones.' };
    case 'EXPEDIDO': return { paso: 5, texto: 'Licencia expedida', detalle: 'Su licencia fue expedida.' };
    case 'NEGADO': return { paso: -1, texto: 'Solicitud negada', detalle: 'Comuníquese con la Curaduría para más información.' };
    case 'DESISTIDO': return { paso: -1, texto: 'Trámite desistido', detalle: 'Comuníquese con la Curaduría para más información.' };
    default: return { paso: 1, texto: 'En trámite', detalle: '' };
  }
}

export const ETIQUETAS_ESTADO = {
  PENDIENTE_LDF: 'Pendiente LDF', REV_ARQ: 'Rev. arquitectónica', REV_ESTR: 'Rev. estructural',
  PENDIENTE: 'Pendientes', ACTA_OBS: 'Acta de observaciones', SUSPENSION: 'Suspensión de términos',
  PAGOS: 'Pagos', EXPEDIDO: 'Expedido', NEGADO: 'Negado', DESISTIDO: 'Desistido'
};

// ---------- Legal y debida forma ----------

export function infoLdf(p, config, hoy = hoyBogota()) {
  const inicio = fechaExcel(p.fechaRadicacion);
  const fin = fechaExcel(p.fechaLegal);
  if (!inicio) return null;
  const estado = estadoDe(p);
  const enCurso = !fin && !ESTADOS_FINALES.includes(estado);
  if (!fin && !enCurso) return { inicio, fin: null, dias: null, enCurso: false, semaforo: 'gris' };
  const dias = habilesEntre(inicio, fin || hoy);
  const meta = config.metaLdfDias;
  const semaforo = dias > meta ? 'rojo' : dias >= Math.max(1, meta - 1) ? 'amarillo' : 'verde';
  return { inicio, fin, dias, enCurso, meta, semaforo };
}

// ---------- Vencimientos del cliente ----------
// Cada vencimiento: { tipo, etiqueta, limite, diasRestantes, cumplido }
// diasRestantes en días hábiles; negativo = vencido.

export const TIPOS_VENCIMIENTO = {
  valla: 'Fotografía de la valla',
  pagos: 'Aporte de pagos',
  acta: 'Respuesta al acta de observaciones'
};

export function vencimientosDe(p, config, columnasDisponibles, hoy = hoyBogota()) {
  const estado = estadoDe(p);
  if (ESTADOS_FINALES.includes(estado)) return [];
  const lista = [];
  const radicacion = fechaExcel(p.fechaRadicacion);

  // Valla: solo si el Excel tiene la columna de aporte (si no, todos los
  // proyectos antiguos saldrían vencidos) y durante el inicio del trámite.
  if (columnasDisponibles.fechaAporteValla && radicacion && !fechaExcel(p.fechaAporteValla)) {
    const limite = fechaExcel(p.fechaLimiteValla) || sumarHabiles(radicacion, config.diasValla);
    const diasDesdeRadicacion = habilesEntre(radicacion, hoy);
    if (diasDesdeRadicacion <= 30) {
      lista.push({ tipo: 'valla', limite, diasRestantes: habilesEntre(hoy, limite) });
    }
  }

  // Respuesta al acta: AU (fecha de ampliación) reemplaza a AS si se concedió prórroga
  const notificacionActa = fechaExcel(p.actaObservaciones);
  const limiteActa = fechaExcel(p.actaFechaAmpliacion) || fechaExcel(p.actaFechaLimite);
  if (notificacionActa && limiteActa && !fechaExcel(p.fechaRespuestaActa)) {
    lista.push({ tipo: 'acta', limite: limiteActa, diasRestantes: habilesEntre(hoy, limiteActa) });
  }

  // Pagos: BC (fecha límite) sin BD (aporte)
  const limitePago = fechaExcel(p.fechaLimitePago);
  if (limitePago && !fechaExcel(p.fechaAportePagos)) {
    lista.push({ tipo: 'pagos', limite: limitePago, diasRestantes: habilesEntre(hoy, limitePago) });
  }

  return lista.map(v => ({ ...v, etiqueta: TIPOS_VENCIMIENTO[v.tipo] }));
}

// ---------- Resumen completo de un proyecto ----------

export function resumenProyecto(p, { config, columnasDisponibles, documentos, hoy }) {
  const estado = estadoDe(p);
  const docs = documentos || { items: [] };
  return {
    radicado: String(p.radicado).trim(),
    solicitante: String(p.solicitante || '').trim(),
    documento: String(p.documento || '').trim(),
    correo: String(p.correo || '').trim(),
    telefono: String(p.telefono || '').trim(),
    direccion: String(p.direccion || '').trim(),
    modalidad: String(p.modalidad || '').trim(),
    estado,
    estadoLabel: ETIQUETAS_ESTADO[estado] || estado,
    fechaRadicacion: fechaExcel(p.fechaRadicacion),
    fechaLegal: fechaExcel(p.fechaLegal),
    ldf: infoLdf(p, config, hoy),
    vencimientos: vencimientosDe(p, config, columnasDisponibles, hoy),
    documentos: docs.items || [],
    documentosFaltantes: (docs.items || []).filter(d => d.estado !== 'recibido').length,
    documentosActualizado: docs.actualizado || null
  };
}

// Qué columnas privadas sí existen en el Excel
export function columnasDisponiblesDe(noEncontradas) {
  const faltan = new Set(noEncontradas || []);
  return {
    solicitante: !faltan.has('solicitante'),
    documento: !faltan.has('documento'),
    correo: !faltan.has('correo'),
    telefono: !faltan.has('telefono'),
    fechaLimiteValla: !faltan.has('fechaLimiteValla'),
    fechaAporteValla: !faltan.has('fechaAporteValla')
  };
}
