// ============================================
// LECTURA DEL EXCEL "Seguimiento Proyectos" (SharePoint vía Graph)
// ============================================
// Compartido por excel-data.js, administrativo.js, portal.js y recordatorios.js.
// El código lee la fila 1 del Excel y ubica cada columna por su nombre.
// Si alguien agrega o mueve columnas, el dashboard sigue funcionando.
// "fallback" es la posición confirmada (A=0, B=1...) por si no encuentra el nombre.

export const CAMPOS = {
  // Datos generales (columnas fijas)
  radicado:               { fallback: 0 },   // A
  fechaRadicacion:        { fallback: 1 },   // B
  maximaLegal:            { incluye: ['MAXIMA LEGAL'], fallback: 5 },    // F
  fechaLegal:             { incluye: ['FECHA DE LEGAL'], fallback: 7 },  // H
  estadoActual:           { incluye: ['ESTADO ACTUAL'], fallback: 14 },  // O
  estrategicoExcel:       { incluye: ['PROYECTO ESTRATEG'], fallback: 18 }, // S

  // Arquitectura
  nombreArquitecto:       { incluye: ['NOMBRE PROFESIONAL', 'ARQUITECTURA'], fallback: 23 },            // X
  fechaAsignacionArq:     { incluye: ['ASIGNACION', 'ARQUITECTONICA'], excluye: ['ACTA'], fallback: 24 }, // Y
  fechaPrimeraRevArq:     { incluye: ['PRIMERA', 'ARQUITECTONICA'], fallback: 25 },                     // Z
  fechaAsigArqActa:       { incluye: ['ASIGNACION', 'ARQUITECTONICA', 'ACTA'], fallback: 26 },          // AA
  fechaSegundaRevArq:     { incluye: ['SEGUNDA', 'ARQUITECTONICA'], fallback: 27 },                     // AB
  fechaTerceraRevArq:     { incluye: ['TERCERA', 'ARQUITECTONICA'], fallback: 28 },                     // AC
  fechaRevFinalArq:       { incluye: ['REVISION FINAL', 'ARQUITECTURA'], fallback: 29 },                // AD
  numRevisionesArq:       { incluye: ['NUMERO DE REVISIONES'], ocurrencia: 0, fallback: 30 },           // AE

  // Ingeniería / estructural
  nombreIngeniero:        { incluye: ['NOMBRE PROFESIONAL', 'INGENIERIA'], fallback: 32 },              // AG
  fechaIngresoIng:        { incluye: ['INGENIERIA', 'FECHA INGRESO'], fallback: 33 },                   // AH
  fechaPrimeraRevIng:     { incluye: ['PRIMERA', 'INGENIERIA'], fallback: 34 },                         // AI
  fechaAsigEstrActa:      { incluye: ['ASIGNACION', 'ESTRUCTURAL'], fallback: 35 },                     // AJ
  fechaSegundaRevEstr:    { incluye: ['SEGUNDA', 'ESTRUCTURAL'], fallback: 36 },                        // AK
  fechaTerceraRevEstr:    { incluye: ['TERCERA', 'ESTRUCTURAL'], fallback: 37 },                        // AL
  numRevisionesIng:       { incluye: ['NUMERO DE REVISIONES'], ocurrencia: 1, fallback: 40 },           // AO

  // Acta de observaciones
  actaObservaciones:      { incluye: ['ACTA', 'FECHA NOTIFICACION'], fallback: 43 },                    // AR
  actaFechaLimite:        { incluye: ['ACTA', 'FECHA LIMITE'], fallback: 44 },                          // AS
  actaSolicitudAmpliacion:{ incluye: ['ACTA', 'SOLICITUD AMPLIACION'], fallback: 45 },                  // AT
  actaFechaAmpliacion:    { incluye: ['ACTA', 'FECHA AMPLIACION'], fallback: 46 },                      // AU
  fechaRespuestaActa:     { incluye: ['ACTA', 'ENTREGA'], excluye: ['PERSISTENTES'], fallback: 47 },    // AV
  fechaPersistentes3:     { incluye: ['PERSISTENTES', 'TERCERA'], fallback: 48 },                       // AW
  fechaPersistentes4:     { incluye: ['PERSISTENTES', 'CUARTA'], fallback: 49 },                        // AX

  // Suspensión de términos (terremoto)
  suspensionSolicitud:    { incluye: ['SUSPENSION', 'FECHA SOLICITUD'], fallback: 50 },                 // AY
  suspensionLimite:       { incluye: ['SUSPENSION', 'FECHA LIMITE'], excluye: ['PANDEMIA'], fallback: 51 }, // AZ

  // Finalización y pagos
  fechaFinalizacion:      { incluye: ['FINALIZACION', 'FECHA FINALIZACION'], fallback: 52 },            // BA
  fechaLimitePago:        { incluye: ['FECHA LIMITE PAGO'], fallback: 54 },                             // BC
  fechaAportePagos:       { incluye: ['APORTE PAGOS'], fallback: 55 },                                  // BD

  // Licencia: fecha REAL de expedición.
  // Se excluye BE ("FECHA LIMITE EXPEDICION LICENCIA"), que es la fecha límite, no la real.
  fechaLicencia:          { incluye: ['LICENCIA', 'EXPEDICION'], excluye: ['LIMITE', 'FINALIZACION', 'NOTIFICACION'], fallback: 63 }, // BL

  // Notificación del acto administrativo (licencia o resolución). Las llena quien notifica.
  notifPersonalEnvio:     { incluye: ['NOTIFICACION PERSONAL', 'ENVIO'], fallback: 64 },     // BM: envío de la citación
  notifPersonalRecibido:  { incluye: ['NOTIFICACION PERSONAL', 'RECIBIDO'], fallback: 65 },  // BN: se notificó personalmente
  notifPersonalLimite:    { incluye: ['NOTIFICACION PERSONAL', 'LIMITE'], fallback: 66 },    // BO: (lo calcula la plataforma)
  notifAvisoEnvio:        { incluye: ['NOTIFICACION POR AVISO', 'ENVIO'], fallback: 67 },    // BP: envío del aviso
  notifAvisoRecibido:     { incluye: ['NOTIFICACION POR AVISO', 'RECIBIDO'], fallback: 68 }, // BQ: entrega del aviso (constancia)
  notifAvisoLimite:       { incluye: ['NOTIFICACION POR AVISO', 'LIMITE'], fallback: 69 }    // BR: (lo calcula la plataforma)
};

// ============================================
// CAMPOS DEL MÓDULO ADMINISTRATIVO (solo servidor)
// ============================================
// Datos del solicitante y de la valla. No se envían a /api/excel-data
// (los técnicos no necesitan ver datos personales de los clientes);
// solo los usan /api/administrativo, /api/portal y /api/recordatorios.
// "alternativas": se prueba cada una en orden hasta encontrar la columna.
// Sin fallback: si no encuentra el nombre, el campo queda vacío y aparece
// en "columnasNoEncontradas" para corregir el nombre aquí.

const EXCLUYE_CONTACTO = ['CEDULA', 'NIT', 'CORREO', 'EMAIL', 'TELEFONO', 'CELULAR', 'DOCUMENTO', 'IDENTIFICACION', 'DIRECCION'];

export const CAMPOS_PRIVADOS = {
  solicitante: { alternativas: [
    { incluye: ['NOMBRE', 'SOLICITANTE'], excluye: EXCLUYE_CONTACTO },
    { incluye: ['SOLICITANTE'], excluye: EXCLUYE_CONTACTO },
    { incluye: ['NOMBRE', 'TITULAR'], excluye: EXCLUYE_CONTACTO },
    { incluye: ['TITULAR'], excluye: EXCLUYE_CONTACTO },
    { incluye: ['PROPIETARIO'], excluye: EXCLUYE_CONTACTO }
  ] },
  documento: { alternativas: [
    { incluye: ['CEDULA'] }, { incluye: ['NIT'] },
    { incluye: ['IDENTIFICACION'] },
    { incluye: ['DOCUMENTO'], excluye: ['DOCUMENTOS', 'PENDIENTE', 'FALTANTE'] }
  ] },
  correo: { alternativas: [
    { incluye: ['CORREO'] }, { incluye: ['EMAIL'] }, { incluye: ['E-MAIL'] }, { incluye: ['MAIL'] }
  ] },
  telefono: { alternativas: [
    { incluye: ['CELULAR'] }, { incluye: ['TELEFONO'] }, { incluye: ['MOVIL'] }, { incluye: ['CONTACTO'], excluye: ['CORREO', 'EMAIL'] }
  ] },
  direccion: { alternativas: [
    { incluye: ['DIRECCION'], excluye: ['CORREO', 'COLINDANTES'] }, { incluye: ['PREDIO'], excluye: ['COLINDANTES', 'MATRICULA'] }
  ] },
  modalidad: { alternativas: [
    { incluye: ['MODALIDAD'] }, { incluye: ['TIPO', 'LICENCIA'], excluye: ['FECHA'] }, { incluye: ['TIPO', 'TRAMITE'] }
  ] },
  matricula: { alternativas: [
    { incluye: ['MATRICULA', 'INMOBILIARIA'] }, { incluye: ['MATRICULA'], excluye: ['PROFESIONAL', 'TARJETA'] }
  ] },
  fichaCatastral: { alternativas: [
    { incluye: ['FICHA', 'CATASTRAL'] }, { incluye: ['FICHA'] }, { incluye: ['CATASTRAL'] }, { incluye: ['CODIGO', 'PREDIAL'] }
  ] },
  uso: { alternativas: [
    { incluye: ['USO', 'SOLICITADO'] }, { incluye: ['USO'], excluye: ['FECHA', 'SUELO'] }
  ] },
  descripcion: { alternativas: [
    { incluye: ['DESCRIPCION'] }, { incluye: ['OBJETO'] }
  ] },
  fechaLimiteValla: { alternativas: [
    { incluye: ['VALLA', 'LIMITE'] }, { incluye: ['VALLA', 'VENCE'] }
  ] },
  fechaAporteValla: { alternativas: [
    { incluye: ['VALLA'], excluye: ['LIMITE', 'VENCE'] }
  ] }
};

const normalizar = (texto) => String(texto || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toUpperCase()
  .replace(/\s+/g, ' ')
  .trim();

export const letraColumna = (indice) => {
  if (indice === undefined || indice === null || indice < 0) return null;
  let n = indice + 1;
  let letra = '';
  while (n > 0) {
    const resto = (n - 1) % 26;
    letra = String.fromCharCode(65 + resto) + letra;
    n = Math.floor((n - 1) / 26);
  }
  return letra;
};

function buscar(normalizados, def) {
  const coincidencias = [];
  normalizados.forEach((h, i) => {
    if (!h) return;
    const cumpleIncluye = def.incluye.every(k => h.includes(k));
    const cumpleExcluye = !(def.excluye || []).some(k => h.includes(k));
    if (cumpleIncluye && cumpleExcluye) coincidencias.push(i);
  });
  return coincidencias[def.ocurrencia || 0];
}

export function detectarColumnas(encabezados, definiciones) {
  const normalizados = encabezados.map(normalizar);
  const mapa = {};
  const noEncontradas = [];

  for (const [campo, def] of Object.entries(definiciones)) {
    let indice;
    if (def.alternativas) {
      for (const alt of def.alternativas) {
        indice = buscar(normalizados, alt);
        if (indice !== undefined) break;
      }
    } else if (def.incluye) {
      indice = buscar(normalizados, def);
    } else {
      mapa[campo] = def.fallback;
      continue;
    }
    if (indice !== undefined) {
      mapa[campo] = indice;
    } else {
      mapa[campo] = def.fallback !== undefined ? def.fallback : -1;
      noEncontradas.push(campo);
    }
  }
  return { mapa, noEncontradas };
}

// ============================================
// MICROSOFT GRAPH
// ============================================

let tokenCache = { valor: null, expira: 0 };

// Descarta el token guardado (p. ej. después de conceder permisos nuevos en Azure,
// un token viejo no los trae)
export function olvidarTokenGraph() { tokenCache = { valor: null, expira: 0 }; }

export async function tokenGraph() {
  if (tokenCache.valor && Date.now() < tokenCache.expira) return tokenCache.valor;
  const r = await fetch(
    `https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: process.env.AZURE_CLIENT_ID,
        client_secret: process.env.AZURE_CLIENT_SECRET,
        scope: 'https://graph.microsoft.com/.default'
      }).toString()
    }
  );
  const data = await r.json();
  if (!data.access_token) throw new Error('No se pudo obtener token de Microsoft');
  tokenCache = { valor: data.access_token, expira: Date.now() + ((data.expires_in || 3600) - 300) * 1000 };
  return data.access_token;
}

let sitioCache = null;
export async function sitioId() {
  if (sitioCache) return sitioCache;
  const token = await tokenGraph();
  const r = await fetch('https://graph.microsoft.com/v1.0/sites/curaduria2pereira.sharepoint.com:/sites/intranet', {
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await r.json();
  if (!data.id) throw new Error('No se encontró el sitio de SharePoint');
  sitioCache = data.id;
  return sitioCache;
}

const FILE_ID = '01WQFWMZ5Z3Y7KPKOJ2ZD2M7NFHUUHWQW3';
const HOJA = 'Seguimiento Proyectos';
const FILA_INICIO = 4239;
const FILA_FIN = 6000;

// Lee el Excel y devuelve los proyectos con los campos pedidos.
// incluirPrivados = true agrega los datos del solicitante y de la valla.
export async function leerProyectos({ incluirPrivados = false } = {}) {
  const token = await tokenGraph();
  const auth = { headers: { Authorization: `Bearer ${token}` } };

  const baseUrl = `https://graph.microsoft.com/v1.0/sites/${await sitioId()}/drive/items/${FILE_ID}/workbook/worksheets('${HOJA}')`;

  // 1. Encabezados (fila 1) para ubicar columnas por nombre
  const headersData = await (await fetch(`${baseUrl}/range(address='A1:CZ1')`, auth)).json();
  const encabezados = (headersData.values && headersData.values[0]) || [];

  // fechaInicioPagos (BB, "FINALIZACION DE TRAMITE FECHA NOTIFICACION"): desde aquí
  // corren los 30 días hábiles para aportar pagos
  const definiciones = {
    ...CAMPOS, ...(incluirPrivados ? CAMPOS_PRIVADOS : {}),
    fechaInicioPagos: { incluye: ['FINALIZACION', 'NOTIFICACION'], excluye: ['ACTA', 'LIMITE'] }
  };
  const { mapa, noEncontradas } = detectarColumnas(encabezados, definiciones);
  // Si no se encuentra por nombre, se toma la columna anterior a "FECHA LIMITE PAGO" (BC)
  if (!(mapa.fechaInicioPagos >= 0)) mapa.fechaInicioPagos = mapa.fechaLimitePago >= 1 ? mapa.fechaLimitePago - 1 : 53;
  const iNo = noEncontradas.indexOf('fechaInicioPagos');
  if (iNo >= 0) noEncontradas.splice(iNo, 1);

  // 2. Datos (rango amplio hasta CZ para cubrir columnas futuras)
  const rangeData = await (await fetch(
    `${baseUrl}/range(address='A${FILA_INICIO}:CZ${FILA_FIN}')`, auth
  )).json();
  const rows = rangeData.values || [];

  const proyectos = [];
  for (const [n, row] of rows.entries()) {
    const p = { _fila: FILA_INICIO + n };
    for (const campo of Object.keys(definiciones)) {
      const i = mapa[campo];
      const v = i >= 0 ? row[i] : '';
      p[campo] = v === undefined || v === null ? '' : v;
    }
    if (p.radicado && p.radicado !== '') proyectos.push(p);
  }

  const columnas = {};
  for (const [campo, indice] of Object.entries(mapa)) columnas[campo] = letraColumna(indice);

  return {
    proyectos,
    columnas,
    noEncontradas,
    encabezados: incluirPrivados ? encabezados : undefined
  };
}

// Escribe una fecha (o la borra) en una celda de la hoja de seguimiento.
// fechaIso: 'AAAA-MM-DD' o '' para dejarla vacía. Se guarda como fecha de Excel (dd/mm/aaaa).
export async function escribirFecha(columna, fila, fechaIso) {
  if (!/^[A-Z]{1,3}$/.test(columna) || !(fila >= FILA_INICIO && fila <= FILA_FIN)) throw new Error('Celda inválida');
  const token = await tokenGraph();
  const url = `https://graph.microsoft.com/v1.0/sites/${await sitioId()}/drive/items/${FILE_ID}/workbook/worksheets('${HOJA}')/range(address='${columna}${fila}')`;
  const valor = fechaIso ? Date.UTC(+fechaIso.slice(0, 4), +fechaIso.slice(5, 7) - 1, +fechaIso.slice(8, 10)) / 86400000 + 25569 : '';
  const cuerpo = fechaIso ? { values: [[valor]], numberFormat: [['dd/mm/yyyy']] } : { values: [['']] };
  const r = await fetch(url, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw new Error(`No se pudo escribir en el Excel (${r.status}${e.error?.message ? ': ' + e.error.message : ''})`);
  }
}

