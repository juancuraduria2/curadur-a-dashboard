// ============================================
// LÓGICA DEL TRÁMITE (servidor) — estado, LDF, vencimientos, documentos
// ============================================
// Usado por /api/administrativo, /api/portal y /api/recordatorios para
// que el equipo, el cliente y los correos vean exactamente lo mismo.

import { fechaExcel, fijarDiasEspeciales, habilesEntre, hoyBogota, sumarHabiles } from './fechas.js';
import { leerJSON, leerVarios, redis } from './redis.js';

// ---------- Configuración (editable desde la pestaña "Configuración") ----------

export const CLAVE_CONFIG = 'adm:config';

export const CONFIG_POR_DEFECTO = {
  plazoLdfDias: 30,          // días hábiles que tiene el cliente desde la radicación para completar requisitos (LDF)
  diasValla: 5,              // días hábiles desde la fecha de LDF para aportar la fotografía de la valla
  diasActa: 30,              // días hábiles para responder el acta de observaciones
  diasAmpliacionActa: 15,    // días hábiles adicionales si el cliente solicita ampliación
  plazoMaximaLegal: 45,      // días hábiles que tiene la Curaduría para resolver, desde LDF
  diasPagos: 30,             // días hábiles para aportar pagos, desde la columna BB
  avisos: {                  // días hábiles antes del vencimiento en que se envía recordatorio
    ldf: [10, 5, 2, 0],
    valla: [3, 1, 0],
    pagos: [10, 5, 2, 0],
    acta: [10, 5, 2, 0]
  },
  avisosEtapa: true,         // avisar al cliente cuando su proyecto cambia de etapa
  // Días especiales (AAAA-MM-DD). Diciembre 2026: se trabajan los sábados
  // 28 nov, 12 y 19 dic, y se descansa el 7, 24 y 31 de diciembre.
  diasEspeciales: {
    habiles: [],
    noHabiles: []
  },
  // Notificación del acto administrativo (licencia o resolución)
  diasCitacion: 5,           // días hábiles que tiene la Curaduría para enviar la citación, desde la expedición
  diasPresentarse: 5,        // días hábiles que tiene el interesado para notificarse personalmente, desde el envío de la citación
  notifDesde: '2026-12-01',  // solo se controlan los actos expedidos desde esta fecha
  envioActivo: false,        // false = modo prueba: se registra lo que se enviaría pero no sale ningún correo
  copiaA: ''                 // correo interno que recibe copia oculta de cada recordatorio
};

// Dic. 2026: el curador decidió no cambiar los términos (los sábados no cuentan y
// los días entre semana sí). Se descartan las fechas especiales que se habían cargado.
const DESCARTADOS = new Set(['2026-11-28', '2026-12-12', '2026-12-19', '2026-12-07', '2026-12-24', '2026-12-31']);
function sinCalendarioDiciembre(d) {
  if (!d) return null;
  return {
    habiles: (d.habiles || []).filter(f => !DESCARTADOS.has(f)),
    noHabiles: (d.noHabiles || []).filter(f => !DESCARTADOS.has(f))
  };
}

export async function leerConfig() {
  const { metaLdfDias, ...guardada } = await leerJSON(CLAVE_CONFIG, {}); // metaLdfDias: versión anterior
  const config = {
    ...CONFIG_POR_DEFECTO,
    ...guardada,
    avisos: { ...CONFIG_POR_DEFECTO.avisos, ...(guardada.avisos || {}) },
    diasEspeciales: sinCalendarioDiciembre(guardada.diasEspeciales) || CONFIG_POR_DEFECTO.diasEspeciales
  };
  fijarDiasEspeciales(config.diasEspeciales); // todos los cálculos de días hábiles los usan
  return config;
}

// ---------- Requisitos de legal y debida forma ----------
// Listas de chequeo por tipo de actuación, tomadas de los documentos de
// requisitos de la Curaduría (Requisitos para las Licencias, dic. 2026),
// basados en el Decreto 1077 de 2015 y la Resolución 1025 de 2021.
// - nombre: lo que ve Johana y el cliente en la lista
// - detalle: el texto completo del requisito (se muestra debajo, en pequeño)
// - condicional: solo aplica en ciertos casos; se puede marcar "No aplica"
// Los id son fijos para poder cambiar de lista sin perder lo ya marcado.

const R = (id, nombre, detalle = '', condicional = false) => ({ id, nombre, detalle, condicional });

const MES = 'con fecha de expedición no mayor a un mes calendario al momento de la radicación';
const REQ = {
  fun: R('fun', 'Formulario Único Nacional diligenciado', 'El formulario único nacional para la solicitud de licencias debidamente diligenciado por el solicitante.'),
  ctl: R('ctl', 'Certificado de tradición y libertad (máx. 1 mes)', `Copia del certificado de libertad y tradición del inmueble o inmuebles objeto de la solicitud, ${MES}.`),
  ced: R('ced', 'Documento de identidad o certificado de existencia y representación legal', `Copia del documento de identidad del solicitante (persona natural) o certificado de existencia y representación legal ${MES} (persona jurídica).`),
  pod: R('pod', 'Poder especial, si actúa mediante apoderado', 'Poder especial debidamente otorgado ante la autoridad competente, con la correspondiente presentación personal.', true),
  pre: R('pre', 'Impuesto predial del último año', 'Copia del documento o declaración privada del impuesto predial del último año, donde figure la nomenclatura alfanumérica o identificación del predio.'),
  mat: R('mat', 'Matrículas profesionales y certificaciones de experiencia', 'Copia de la matrícula o tarjeta profesional de los profesionales intervinientes y de las certificaciones o constancias que acrediten su experiencia, cuando se requiera.'),
  tar: R('tar', 'Copia de la tarjeta profesional', 'Copia de la tarjeta profesional del profesional responsable.'),
  col: R('col', 'Direcciones de los predios colindantes (en el FUN)', 'La dirección de los predios colindantes al proyecto se debe diligenciar en el formulario único nacional.'),
  rie: R('rie', 'Estudios detallados de amenaza y riesgo, si aplica', 'Cuando el predio esté en zona de amenaza y/o riesgo medio o alto de origen geotécnico o hidrológico: estudios detallados de amenaza y riesgo por remoción en masa e inundaciones.', true),
  geo: R('geo', 'Estudio geotécnico y de suelos', 'Copia de los estudios geotécnicos y de suelos, firmados y rotulados por el profesional idóneo.'),
  top: R('top', 'Plano topográfico georreferenciado (MAGNA SIRGAS)', 'Plano topográfico georreferenciado al marco MAGNA SIRGAS (ICDE – IGAC), firmado por ingeniero topográfico matriculado o topógrafo profesional (Ley 70 de 1979), con área, linderos, reservas, secciones viales, afectaciones y limitaciones urbanísticas amojonadas y con coordenadas.')
};
const BASE = [REQ.fun, REQ.ctl, REQ.ced, REQ.pod, REQ.pre, REQ.mat, REQ.col];
const BASE_SIMPLE = [REQ.fun, REQ.ctl, REQ.ced, REQ.pod, REQ.tar];

const CONSTRUCCION = [
  ...BASE,
  R('ph', 'Acta de la propiedad horizontal autorizando las obras, si aplica', 'Copia del acta del órgano competente de la propiedad horizontal (o documento que haga sus veces) autorizando ampliación, adecuación, modificación, reforzamiento estructural o demolición de inmuebles sometidos a PH.', true),
  R('lan', 'Copia de licencias anteriores, si aplica', 'Cuando se trate de modalidades distintas a obra nueva y se radique ante una autoridad distinta a la que expidió la licencia original.', true),
  R('bic', 'Aprobación del Ministerio de Cultura, si es bien de interés cultural', 'Aprobación del Ministerio de Cultura o la entidad competente si el inmueble es de interés cultural.', true),
  R('sos', 'Anexo de construcción sostenible (obra nueva)', 'En la modalidad de obra nueva se debe diligenciar y aportar el anexo de construcción sostenible previsto en la resolución que adopta el FUN.', true),
  R('est', 'Memorias de cálculo y planos estructurales', 'Memorias de cálculos y planos de los diseños estructurales, firmados y rotulados por el profesional idóneo.'),
  R('nes', 'Memorias y planos de elementos no estructurales', 'Memorias y planos del diseño de los elementos no estructurales, firmados y rotulados por el profesional idóneo.'),
  REQ.geo,
  R('arq', 'Planos arquitectónicos', 'Planos del proyecto arquitectónico, firmados y rotulados por el profesional idóneo.'),
  R('loc', 'Plano de localización georreferenciado (MAGNA SIRGAS)', 'Con coordenadas Magna Sirgas; debe contener sección vial, nomenclatura vial, linderos del predio y norte.'),
  R('ri1', 'Memorias y planos firmados por el revisor independiente, si aplica', 'Cuando se requiera revisión independiente de diseños estructurales (art. 15 Ley 400 de 1997, Ley 1796 de 2016, Decreto 945 de 2017): memoria de cálculos y planos estructurales firmados por el revisor independiente.', true),
  R('ri2', 'Memorial del revisor independiente, si aplica', 'Memorial firmado por el revisor independiente de los diseños estructurales certificando el alcance de la revisión efectuada.', true),
  R('xes', 'Experiencia del ingeniero estructural y del revisor (5 años o posgrado)', 'El ingeniero estructural y el ingeniero revisor independiente deben acreditar mínimo 5 años de experiencia en diseño estructural o posgrado en estructuras.'),
  R('xco', 'Experiencia del constructor responsable (3 años)', 'El constructor responsable (ingeniero civil o arquitecto) debe acreditar mínimo 3 años de experiencia en construcción, supervisión o interventoría de edificaciones.'),
  R('xge', 'Experiencia del ingeniero geotecnista (5 años o posgrado)', 'El ingeniero geotecnista debe acreditar mínimo 5 años de experiencia en diseño geotécnico o posgrado en geotecnia.')
];

const URBANIZACION = [
  ...BASE, REQ.top,
  R('urb', 'Plano del proyecto urbanístico', 'Plano de proyecto urbanístico firmado por un arquitecto con matrícula profesional, responsable del diseño.'),
  R('ser', 'Certificación de disponibilidad inmediata de servicios públicos', 'Expedida por las empresas de servicios públicos domiciliarios o la autoridad municipal competente.'),
  REQ.rie
];

const PARCELACION = [
  ...BASE, REQ.top,
  R('par', 'Plano del proyecto de parcelación', 'Firmado por arquitecto con matrícula profesional, con los predios resultantes amojonados y alinderados, cuadro de áreas, perfil vial y demás exigencias urbanísticas y ambientales.'),
  R('sep', 'Autorizaciones de servicios públicos y permisos ambientales', 'Copia de las autorizaciones que sustenten la prestación de agua potable y saneamiento básico, y demás autorizaciones y permisos ambientales.'),
  REQ.rie
];

const unir = (...listas) => [...new Map(listas.flat().map(r => [r.id, r])).values()];

export const PLANTILLAS = {
  construccion: { nombre: 'Licencia de construcción', items: CONSTRUCCION },
  reconocimiento: {
    nombre: 'Reconocimiento de la existencia de una edificación',
    items: [
      ...BASE,
      R('lev', 'Levantamiento arquitectónico de la construcción existente', 'Plano de levantamiento arquitectónico firmado por un arquitecto, responsable legalmente de la veracidad de la información.'),
      R('per', 'Peritaje técnico estructural', 'Peritaje técnico que determine la estabilidad de la construcción y las obras para disminuir la vulnerabilidad sísmica, firmado por un ingeniero civil matriculado.'),
      R('ant', 'Declaración de la antigüedad de la construcción', 'Bajo la gravedad de juramento, que se entiende prestada con la presentación de la solicitud.'),
      R('dt', 'Documento técnico (art. 684 POT, Acuerdo 35 de 2016)', 'Registro fotográfico, uso actual por pisos, edad de la edificación, número de pisos, secciones viales existentes y características especiales; firmado bajo juramento por el propietario y un arquitecto con experiencia no inferior a 2 años.')
    ]
  },
  urbanizacion: { nombre: 'Licencia de urbanización', items: URBANIZACION },
  reurbanizacion: {
    nombre: 'Licencia de urbanización — reurbanización',
    items: [
      ...BASE,
      R('lur', 'Licencia de urbanización y planos aprobados (o acto de legalización)', 'Copia de la licencia de urbanización, sus modificaciones y revalidaciones con los planos urbanísticos aprobados, o los actos de legalización con sus planos.'),
      R('nur', 'Plano del nuevo proyecto urbanístico', 'Firmado por arquitecto con matrícula vigente, identificando la nueva conformación de áreas públicas y privadas.'),
      R('toa', 'Plano topográfico con el que se tramitó la licencia o legalización', 'O los planos topográficos posteriores que lo modificaron, si existen.'),
      REQ.rie
    ]
  },
  urbanizacion_saneamiento: {
    nombre: 'Licencia de urbanización — saneamiento',
    items: [
      ...BASE,
      R('lsa', 'Licencia de urbanización vencida con planos aprobados', 'Con sus modificaciones y revalidaciones; las obras faltantes no deben superar el 20% del área total de cesiones de la licencia vencida.'),
      R('j20', 'Certificación bajo juramento: obras faltantes ≤ 20% de las cesiones', 'Suscrita por el solicitante.'),
      R('pej', 'Plano urbanístico de lo ejecutado y lo que se desarrollará', 'Firmado por arquitecto con matrícula, con cuadro de áreas que diferencie lo ejecutado y lo que se desarrollará.'),
      R('ces', 'Solicitud de entrega de las áreas de cesión ejecutadas', 'Copia de la solicitud radicada ante las dependencias municipales competentes.'),
      R('rie', 'Estudios de amenaza y riesgo, si aplica', 'Si se evidencia un incremento en las condiciones de amenaza y riesgo no previstas en la licencia vencida.', true)
    ]
  },
  parcelacion: { nombre: 'Licencia de parcelación', items: PARCELACION },
  parcelacion_saneamiento: {
    nombre: 'Licencia de parcelación — saneamiento',
    items: [
      ...BASE,
      R('lsp', 'Licencia de parcelación vencida con planos aprobados', 'Licencia vencida de parcelación y construcción en suelo rural, con modificaciones y revalidaciones; obras faltantes ≤ 20% de las cesiones.'),
      R('j20', 'Certificación bajo juramento: obras faltantes ≤ 20% de las cesiones', 'Suscrita por el solicitante.'),
      R('ppa', 'Plano de parcelación de lo ejecutado y lo que se desarrollará', 'Firmado por arquitecto con matrícula, con cuadro de áreas que diferencie lo ejecutado y lo que se desarrollará.')
    ]
  },
  subdivision: {
    nombre: 'Licencia de subdivisión',
    items: [
      ...BASE.filter(r => r.id !== 'col'),
      R('lts', 'Levantamiento topográfico antes y después de la subdivisión', 'Subdivisión rural y urbana: firmado por ingeniero topográfico o topógrafo profesional (Ley 70 de 1979), amojonado, alinderado y con cuadro de áreas.', true),
      R('rel', 'Planos de reloteo', 'Modalidad reloteo: plano con el que se urbanizaron los predios y plano de los predios resultantes, amojonado, alinderado y con cuadro de áreas.', true)
    ]
  },
  urbanizacion_construccion: { nombre: 'Urbanización y construcción', items: unir(URBANIZACION, CONSTRUCCION) },
  reconocimiento_construccion: { nombre: 'Reconocimiento y licencia de construcción', items: [] }, // se llena abajo
  parcelacion_construccion: { nombre: 'Parcelación y construcción', items: unir(PARCELACION, CONSTRUCCION) },
  revalidacion: {
    nombre: 'Revalidación',
    items: [
      REQ.fun, REQ.ctl, REQ.ced, REQ.pod, REQ.mat,
      R('cuv', 'Cuadro de áreas de lo ejecutado y lo que se ejecutará', 'Presentado por el constructor o urbanizador.'),
      R('jur', 'Manifestación bajo juramento del avance de obra (mínimo 50%)', 'Urbanización/parcelación: obras ejecutadas al menos al 50%. Construcción: al menos el 50% de la estructura portante (o de la mitad de las unidades independientes).')
    ]
  },
  prorroga: {
    nombre: 'Prórroga de licencia',
    items: [
      R('spr', 'Solicitud de prórroga (a más tardar 30 días hábiles antes del vencimiento)', 'Debe radicarse con la documentación completa a más tardar 30 días hábiles antes del vencimiento de la licencia.'),
      R('jio', 'Manifestación bajo juramento de iniciación de obra', 'Por parte del urbanizador o constructor responsable.')
    ]
  },
  ph: {
    nombre: 'Reglamento de propiedad horizontal',
    items: [
      ...BASE_SIMPLE,
      R('ali', 'Planos de alinderamiento'),
      R('cdi', 'Cuadro de áreas o proyecto de división'),
      R('lpa', 'Copia de la licencia y planos, si se radica ante otra autoridad', 'Cuando la solicitud se presente ante una autoridad distinta a la que otorgó la licencia.', true),
      R('jph', 'Manifestación bajo juramento de obra construida, si la licencia perdió vigencia', 'Manifestación expresa de que la obra aprobada está construida en su totalidad.', true),
      R('bph', 'Anteproyecto o autorización de intervención, si es bien de interés cultural', '', true)
    ]
  },
  modificacion_planos: {
    nombre: 'Modificación de planos urbanísticos / legalización',
    items: [
      ...BASE_SIMPLE,
      R('lmp', 'Licencia o acto de legalización con sus planos', 'Copia de la licencia de urbanización (modificaciones, prórroga, revalidación) o del acto de legalización, con los planos. No se exige el acto si la aprobación está contenida en el propio plano.'),
      R('npu', 'Planos de la nueva propuesta urbanística'),
      R('ren', 'Plano para renovación urbana, si aplica', 'Debe identificar el área objeto de renovación con base en títulos de propiedad, certificados catastrales de cabida y linderos o sentencias judiciales.', true)
    ]
  },
  cotas: { nombre: 'Ajuste de cotas de áreas', items: [...BASE_SIMPLE, R('pco', 'Copia del plano correspondiente')] },
  piscinas: { nombre: 'Aprobación de piscinas', items: [...BASE_SIMPLE, R('pdi', 'Planos de diseño y arquitectónicos'), REQ.geo] },
  tierras: { nombre: 'Movimiento de tierras', items: [...BASE_SIMPLE, REQ.geo] }
};

PLANTILLAS.reconocimiento_construccion.items = unir(PLANTILLAS.reconocimiento.items, CONSTRUCCION);

// Elige la lista según la columna de tipo de solicitud / modalidad del Excel
export function plantillaSugerida(modalidad) {
  const m = String(modalidad || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const tiene = (...p) => p.some(x => m.includes(x));
  if (tiene('PRORROGA')) return 'prorroga';
  if (tiene('REVALIDA')) return 'revalidacion';
  if (tiene('RECONOC')) {
    return tiene('AMPLIACION', 'ADECUACION', 'REFORZAMIENTO', 'DEMOLICION', 'LICENCIA DE CONSTRUC', 'OBRA NUEVA') || (tiene('MODIFICACION') && !tiene('PLANO'))
      ? 'reconocimiento_construccion' : 'reconocimiento';
  }
  if (tiene('PROPIEDAD HORIZONTAL', 'P.H', 'REGLAMENTO')) return 'ph';
  if (tiene('PISCINA')) return 'piscinas';
  if (tiene('MOVIMIENTO DE TIERRA')) return 'tierras';
  if (tiene('COTA')) return 'cotas';
  if (tiene('LEGALIZACION') || (tiene('MODIFICACION') && tiene('PLANO'))) return 'modificacion_planos';
  const construye = tiene('CONSTRUC', 'OBRA NUEVA', 'AMPLIACION', 'ADECUACION', 'DEMOLICION', 'REFORZAMIENTO', 'CERRAMIENTO');
  if (tiene('PARCELA')) return tiene('SANEAMIENTO') ? 'parcelacion_saneamiento' : construye ? 'parcelacion_construccion' : 'parcelacion';
  if (tiene('URBANIZA')) {
    if (tiene('REURBAN')) return 'reurbanizacion';
    if (tiene('SANEAMIENTO')) return 'urbanizacion_saneamiento';
    return construye ? 'urbanizacion_construccion' : 'urbanizacion';
  }
  if (tiene('SUBDIVI', 'RELOTEO', 'LOTEO')) return 'subdivision';
  return 'construccion';
}

// Listado plano para agregar requisitos sueltos
export const CATALOGO_DOCUMENTOS = [...new Map(
  Object.values(PLANTILLAS).flatMap(p => p.items).map(r => [r.nombre, r.nombre])
).values()];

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
    case 'PENDIENTE_LDF': return { paso: 1, texto: 'Pendiente de legal y debida forma', detalle: 'Su solicitud se radica en legal y debida forma cuando estén completos todos los requisitos de la lista.' };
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

// Texto que ve el cliente, tomado de la columna "Estado del proyecto" del Excel
export function estadoParaCliente(p) {
  const crudo = String(p.estadoActual || '').trim();
  const e = crudo.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!e) return ETIQUETAS_CLIENTE[estadoDe(p)] || 'En trámite';
  if (e.includes('L.D.F') || e.includes('LDF') || e.includes('LEGAL')) return 'Legal y debida forma';
  if (e.includes('ACTA')) return 'Acta de observaciones';
  if (e.includes('SUSPENSION')) return 'Suspensión de términos';
  if (e.includes('PAGO')) return 'Pagos';
  if (e.includes('EN EXPEDICION')) return 'En expedición';
  if (e.includes('EXPEDID')) return 'Licencia expedida';
  if (e.includes('DESIST')) return 'Desistido';
  if (e.includes('NEGAD')) return 'Negado';
  if (e.includes('PENDIENTE')) return 'Revisión técnica — pendientes por aportar';
  if (e.includes('ESTRUC')) return 'Revisión estructural';
  if (e.includes('ARQ')) return 'Revisión arquitectónica';
  if (e.includes('REVISION')) return 'En revisión técnica';
  return crudo.charAt(0).toUpperCase() + crudo.slice(1).toLowerCase();
}

const ETIQUETAS_CLIENTE = {
  PENDIENTE_LDF: 'Legal y debida forma', REV_ARQ: 'Revisión arquitectónica', REV_ESTR: 'Revisión estructural',
  PENDIENTE: 'Revisión técnica — pendientes por aportar', ACTA_OBS: 'Acta de observaciones', SUSPENSION: 'Suspensión de términos',
  PAGOS: 'Pagos', EXPEDIDO: 'Licencia expedida', NEGADO: 'Negado', DESISTIDO: 'Desistido'
};

export const ETIQUETAS_ESTADO = {
  PENDIENTE_LDF: 'Pendiente LDF', REV_ARQ: 'Rev. arquitectónica', REV_ESTR: 'Rev. estructural',
  PENDIENTE: 'Pendientes', ACTA_OBS: 'Acta de observaciones', SUSPENSION: 'Suspensión de términos',
  PAGOS: 'Pagos', EXPEDIDO: 'Expedido', NEGADO: 'Negado', DESISTIDO: 'Desistido'
};

// ---------- Legal y debida forma ----------
// El cliente tiene plazoLdfDias (30) días hábiles desde la radicación para
// completar los requisitos. "revisar" marca datos que no cuadran en el Excel
// (p. ej. un proyecto viejo sin fecha de LDF) para que no dañen los promedios.

export function infoLdf(p, config, hoy = hoyBogota()) {
  const inicio = fechaExcel(p.fechaRadicacion);
  const fin = fechaExcel(p.fechaLegal);
  if (!inicio) return null;
  const estado = estadoDe(p);
  const enCurso = !fin && !ESTADOS_FINALES.includes(estado);
  if (!fin && !enCurso) return { inicio, fin: null, dias: null, enCurso: false, semaforo: 'gris' };
  const plazo = config.plazoLdfDias;
  const dias = habilesEntre(inicio, fin || hoy);
  const limite = sumarHabiles(inicio, plazo);
  const semaforo = dias > plazo ? 'rojo' : dias >= plazo - 5 ? 'amarillo' : 'verde';
  return { inicio, fin, dias, enCurso, plazo, limite, restantes: plazo - dias, semaforo, revisar: dias < 0 || dias > plazo * 3 };
}

// ---------- Vencimientos del cliente ----------
// Cada vencimiento: { tipo, etiqueta, limite, diasRestantes, cumplido }
// diasRestantes en días hábiles; negativo = vencido.

export const TIPOS_VENCIMIENTO = {
  ldf: 'Completar requisitos de legal y debida forma',
  valla: 'Fotografía de la valla',
  acta: 'Respuesta al acta de observaciones',
  pagos: 'Aporte de pagos'
};

export function limitePagoDe(p, config) {
  const inicio = fechaExcel(p.fechaInicioPagos);
  return inicio ? sumarHabiles(inicio, config.diasPagos || 30) : fechaExcel(p.fechaLimitePago);
}

// Fechas límite del acta (base de 30 días y, si pidió ampliación, +15 desde el día 30)
export function limitesActaDe(p, config) {
  const notificacion = fechaExcel(p.actaObservaciones);
  if (!notificacion) return { base: null, ampliacion: null };
  const base = sumarHabiles(notificacion, config.diasActa);
  const ampliacion = fechaExcel(p.actaSolicitudAmpliacion) ? sumarHabiles(base, config.diasAmpliacionActa) : null;
  return { base, ampliacion };
}

export function vencimientosDe(p, config, columnasDisponibles, hoy = hoyBogota()) {
  const estado = estadoDe(p);
  if (ESTADOS_FINALES.includes(estado)) return [];
  const lista = [];
  const radicacion = fechaExcel(p.fechaRadicacion);
  const fechaLdf = fechaExcel(p.fechaLegal);

  // 1. Requisitos de LDF: 30 días hábiles desde la radicación.
  //    Si venció hace más de 30 días hábiles se asume dato viejo del Excel y no se muestra.
  if (radicacion && !fechaLdf) {
    const limite = sumarHabiles(radicacion, config.plazoLdfDias);
    const diasRestantes = habilesEntre(hoy, limite);
    if (diasRestantes >= -30) lista.push({ tipo: 'ldf', desde: radicacion, limite, diasRestantes });
  }

  // 2. Valla: 5 días hábiles desde la fecha de LDF. Solo si el Excel tiene la
  //    columna de aporte (si no, todos los proyectos antiguos saldrían vencidos).
  if (columnasDisponibles.fechaAporteValla && fechaLdf && !fechaExcel(p.fechaAporteValla)) {
    if (habilesEntre(fechaLdf, hoy) <= 30) {
      // Siempre se calcula aquí (no se usa la fecha límite del Excel, que es una fórmula
      // que no conoce los días especiales de la Curaduría)
      const limite = sumarHabiles(fechaLdf, config.diasValla);
      lista.push({ tipo: 'valla', desde: fechaLdf, limite, diasRestantes: habilesEntre(hoy, limite) });
    }
  }

  // 3. Acta: 30 días hábiles desde la notificación. Si el cliente pidió ampliación (AT),
  //    se suman 15 días hábiles contados a partir del día 30.
  const notificacionActa = fechaExcel(p.actaObservaciones);
  if (notificacionActa && !fechaExcel(p.fechaRespuestaActa)) {
    // Se calcula aquí desde la notificación (las columnas de fecha límite del Excel son
    // fórmulas que no conocen los días especiales de la Curaduría)
    const { base, ampliacion } = limitesActaDe(p, config);
    const pidioAmpliacion = Boolean(ampliacion);
    const limite = ampliacion || base;
    lista.push({ tipo: 'acta', desde: notificacionActa, limite, diasRestantes: habilesEntre(hoy, limite), ampliacion: pidioAmpliacion });
  }

  // 4. Pagos: 30 días hábiles desde BB (inicio), con el calendario de la Curaduría.
  //    Si no hay fecha en BB se usa la fecha límite del Excel (BC). Cumplido con BD.
  const limitePago = limitePagoDe(p, config);
  if (limitePago && !fechaExcel(p.fechaAportePagos)) {
    lista.push({ tipo: 'pagos', desde: fechaExcel(p.fechaInicioPagos), limite: limitePago, diasRestantes: habilesEntre(hoy, limitePago) });
  }

  return lista.map(v => ({ ...v, etiqueta: TIPOS_VENCIMIENTO[v.tipo] }));
}

// ---------- Resumen completo de un proyecto ----------

export function resumenChecklist(items = []) {
  const aplicables = items.filter(d => d.estado !== 'no_aplica');
  const listos = aplicables.filter(d => d.estado === 'recibido').length;
  return { total: aplicables.length, listos, faltan: aplicables.length - listos };
}

export function resumenProyecto(p, { config, columnasDisponibles, documentos, hoy }) {
  const estado = estadoDe(p);
  const docs = documentos || { items: [] };
  const items = docs.items || [];
  const checklist = resumenChecklist(items);
  return {
    radicado: String(p.radicado).trim(),
    solicitante: String(p.solicitante || '').trim(),
    documento: String(p.documento || '').trim(),
    correo: String(p.correo || '').trim(),
    telefono: String(p.telefono || '').trim(),
    direccion: String(p.direccion || '').trim(),
    modalidad: String(p.modalidad || '').trim(),
    uso: String(p.uso || '').trim(),
    matricula: String(p.matricula || '').trim(),
    fichaCatastral: String(p.fichaCatastral || '').trim(),
    arquitecto: String(p.nombreArquitecto || '').trim().toUpperCase(),
    ingeniero: String(p.nombreIngeniero || '').trim().toUpperCase(),
    descripcion: String(p.descripcion || '').trim(),
    estado,
    estadoLabel: ETIQUETAS_ESTADO[estado] || estado,
    fechaRadicacion: fechaExcel(p.fechaRadicacion),
    fechaLegal: fechaExcel(p.fechaLegal),
    ldf: infoLdf(p, config, hoy),
    vencimientos: vencimientosDe(p, config, columnasDisponibles, hoy),
    plantilla: docs.plantilla || null,
    plantillaSugerida: plantillaSugerida(p.modalidad),
    documentos: items,
    checklist,
    documentosFaltantes: checklist.faltan,
    documentosActualizado: docs.actualizado || null,
    documentosActualizadoPor: docs.actualizadoPor || null,
    notificacion: notificacionDe(p, config, hoy)
  };
}

// ---------- Notificación del acto administrativo ----------
// 1. Expedición (columna BL): la Curaduría tiene 5 días hábiles para enviar la citación.
// 2. Citación enviada (BM): el interesado tiene 5 días hábiles para notificarse personalmente.
//    Si se presenta (BN) termina el proceso.
// 3. Si no se presenta: queda pendiente de notificación por aviso. Se registra el envío
//    del aviso (BP) y su entrega según la constancia (BQ). La notificación por aviso se
//    entiende surtida al finalizar el día siguiente al de la entrega (CPACA, art. 69).
// Los términos se calculan aquí, en días hábiles (las columnas BO y BR del Excel no se usan).

export const ESTADOS_NOTIF = {
  PENDIENTE_CITACION: 'Pendiente de citación',
  PENDIENTE_PERSONAL: 'Pendiente de notificación personal',
  PENDIENTE_AVISO: 'Pendiente de notificación por aviso',
  AVISO_ENVIADO: 'Aviso enviado · falta constancia de entrega',
  NOTIFICADO_PERSONAL: 'Notificado personalmente',
  NOTIFICADO_AVISO: 'Notificado por aviso'
};

export function tipoActo(p) {
  const e = estadoDe(p);
  if (e === 'DESISTIDO') return { clave: 'desistimiento', nombre: 'Resolución de desistimiento' };
  if (e === 'NEGADO') return { clave: 'negacion', nombre: 'Resolución que niega la solicitud' };
  return { clave: 'licencia', nombre: 'Resolución de otorgamiento de licencia' };
}

export function notificacionDe(p, config = CONFIG_POR_DEFECTO, hoy = hoyBogota()) {
  const acto = fechaExcel(p.fechaLicencia);
  if (!acto || acto < (config.notifDesde || '0000')) return null;
  const citacion = fechaExcel(p.notifPersonalEnvio);
  const personal = fechaExcel(p.notifPersonalRecibido);
  const avisoEnvio = fechaExcel(p.notifAvisoEnvio);
  const avisoEntrega = fechaExcel(p.notifAvisoRecibido);
  const limiteCitacion = sumarHabiles(acto, config.diasCitacion || 5);
  const limitePresentarse = citacion ? sumarHabiles(citacion, config.diasPresentarse || 5) : null;
  const base = { tipo: tipoActo(p), fechaActo: acto, citacion, limiteCitacion, limitePresentarse, personal, avisoEnvio, avisoEntrega };
  const con = (estado, extra = {}) => ({ ...base, estado, estadoLabel: ESTADOS_NOTIF[estado], ...extra,
    diasRestantes: extra.limite ? habilesEntre(hoy, extra.limite) : null });

  if (personal) return con('NOTIFICADO_PERSONAL', { fechaNotificacion: personal, terminado: true });
  if (avisoEntrega) return con('NOTIFICADO_AVISO', { fechaNotificacion: sumarHabiles(avisoEntrega, 1), terminado: true });
  if (avisoEnvio) return con('AVISO_ENVIADO', { desde: avisoEnvio });
  if (citacion) {
    if (hoy <= limitePresentarse) return con('PENDIENTE_PERSONAL', { limite: limitePresentarse, desde: citacion });
    return con('PENDIENTE_AVISO', { desde: limitePresentarse, diasEsperando: habilesEntre(limitePresentarse, hoy) });
  }
  return con('PENDIENTE_CITACION', { limite: limiteCitacion, desde: acto });
}

// ---------- Posibles desistimientos ----------
// Plazos del cliente ya vencidos. Cada uno se identifica por radicado|tipo|fecha límite
// y lleva el estado de la resolución que va registrando el equipo.

export const CLAVE_DESIST = 'adm:desistimientos';
export const ESTADOS_DESIST = ['pendiente', 'proyectada', 'notificada', 'descartada'];
export const claveDesist = (radicado, tipo, limite) => `${normalizarRadicado(radicado)}|${tipo}|${limite}`;

export async function leerDesistimientos() {
  const plano = (await redis(['HGETALL', CLAVE_DESIST])) || [];
  const mapa = {};
  for (let i = 0; i < plano.length; i += 2) {
    try { mapa[plano[i]] = JSON.parse(plano[i + 1]); } catch { /* ignorar */ }
  }
  return mapa;
}

// ---------- Fecha máxima legal (plazo de la Curaduría) ----------
// 45 días hábiles desde la fecha de LDF. El reloj se detiene:
//  - cuando se notifica el acta (incluida la ampliación) hasta la entrega de la respuesta;
//  - cuando empiezan los 30 días de pagos (BB) hasta el aporte de pagos (BD).
// Después de cada pausa sigue con los días que quedaban.
// Devuelve { fecha, pausada, motivo, restantes }.

export function maximaLegal(p, config) {
  const ldf = fechaExcel(p.fechaLegal);
  if (!ldf) return { fecha: null, pausada: false };
  // Pausas: acta (notificación → entrega de respuesta) y pagos (BB → aporte BD)
  const pausas = [
    { motivo: 'acta', inicio: fechaExcel(p.actaObservaciones), fin: fechaExcel(p.fechaRespuestaActa) },
    { motivo: 'pagos', inicio: fechaExcel(p.fechaInicioPagos), fin: fechaExcel(p.fechaAportePagos) }
  ].filter(x => x.inicio && x.inicio >= ldf).sort((x, y) => x.inicio.localeCompare(y.inicio));

  let cursor = ldf;
  let restantes = config.plazoMaximaLegal || 45;
  for (const pausa of pausas) {
    if (pausa.inicio < cursor) continue;
    const usados = habilesEntre(cursor, pausa.inicio);
    if (usados >= restantes) return { fecha: sumarHabiles(cursor, restantes), pausada: false };
    restantes -= usados;
    if (!pausa.fin || pausa.fin < pausa.inicio) return { fecha: null, pausada: true, motivo: pausa.motivo, restantes };
    cursor = pausa.fin;
  }
  return { fecha: sumarHabiles(cursor, restantes), pausada: false };
}

// 'AAAA-MM-DD' → número de serie de Excel (lo que espera el dashboard)
export const aSerialExcel = (iso) => (iso ? Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000 + 25569 : '');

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
