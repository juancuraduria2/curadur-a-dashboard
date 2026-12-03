import crypto from 'crypto';
import { leerProyectos, olvidarTokenGraph, sitioId, tokenGraph } from './_lib/excel.js';
import { redis, leerJSON, guardarJSON } from './_lib/redis.js';
import { REMITENTES, enviarCorreo, textoACorreo } from './_lib/correo.js';
import { hoyBogota } from './_lib/fechas.js';
import {
  ETAPAS_CLIENTE, CLAVE_DOCS_INDICE, estadoParaCliente, claveDocs, columnasDisponiblesDe, etapaCliente, leerConfig, leerDocumentos,
  normalizarRadicado, resumenProyecto, soloDigitos
} from './_lib/tramite.js';

// ============================================
// PORTAL DEL CLIENTE — API PÚBLICA
// ============================================
// POST /api/portal { radicado, solicitante }
// El cliente consulta su proyecto con el número de radicado y el nombre del
// solicitante tal como aparece en el Excel (no tiene que ser exacto: se ignoran
// tildes, mayúsculas y el orden, y basta con dos palabras del nombre). Solo devuelve información del propio trámite y
// nunca datos internos (nombres de revisores, notas internas, contacto).
//
// Protección: máximo 10 consultas fallidas por IP cada 15 minutos.
//
// CARGA DE DOCUMENTOS (el cliente sube lo que le falta):
// 1. POST { accion: 'iniciarCarga', radicado, solicitante, requisitoId, nombre, tamano }
//    → crea una sesión de carga en SharePoint (carpeta "Portal clientes/<radicado>")
//      y devuelve un token de un solo uso.
// 2. POST /api/portal?carga=<token>&inicio=<byte>  (cuerpo binario, partes de 3,75 MB)
//    → el servidor reenvía cada parte a SharePoint. Al llegar la última, el archivo
//      queda registrado en el requisito y marcado "por revisar" para Johana.
// Las partes pasan por el servidor porque Vercel limita cada petición a 4,5 MB.

const MAX_BYTES = 100 * 1024 * 1024;
const TAM_PARTE = 320 * 1024 * 12; // 3,75 MB (SharePoint exige múltiplos de 320 KB)
const EXTENSIONES = ['pdf', 'jpg', 'jpeg', 'png', 'heic', 'dwg', 'dxf', 'zip', 'rar', 'doc', 'docx', 'xls', 'xlsx'];
const claveCarga = (token) => `portal:carga:${token}`;
const limpiarNombre = (n) => String(n || 'archivo').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^A-Za-z0-9._ -]/g, '').replace(/\s+/g, ' ').trim().slice(-120) || 'archivo';

async function leerCuerpoBinario(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  const partes = [];
  for await (const c of req) partes.push(c);
  return Buffer.concat(partes);
}

// Recibe una parte del archivo y la reenvía a SharePoint
async function recibirParte(req, res) {
  const token = String(req.query.carga || '').replace(/[^a-f0-9]/g, '');
  const sesion = token && await leerJSON(claveCarga(token));
  if (!sesion) return res.status(404).json({ success: false, error: 'La carga expiró. Vuelva a intentarlo.' });

  const inicio = Number(req.query.inicio);
  const datos = await leerCuerpoBinario(req);
  if (!Number.isInteger(inicio) || inicio < 0 || !datos.length || inicio + datos.length > sesion.tamano) {
    return res.status(400).json({ success: false, error: 'Parte del archivo inválida' });
  }

  const r = await fetch(sesion.uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Length': String(datos.length),
      'Content-Range': `bytes ${inicio}-${inicio + datos.length - 1}/${sesion.tamano}`
    },
    body: datos
  });
  if (r.status === 202) return res.status(200).json({ success: true, completo: false });
  if (r.status !== 200 && r.status !== 201) {
    let detalle = '';
    try { detalle = (await r.json())?.error?.message || ''; } catch { /* sin cuerpo */ }
    return res.status(502).json({ success: false, error: `No se pudo guardar el archivo. ${detalle}`.trim() });
  }

  // Último trozo: SharePoint devuelve el archivo creado
  const archivo = await r.json();
  const registro = (await leerJSON(claveDocs(sesion.radicado))) || { items: [] };
  const hoy = hoyBogota();
  registro.items = (registro.items || []).map(d => d.id !== sesion.requisitoId ? d : {
    ...d,
    enRevision: true,
    archivos: [...(d.archivos || []), {
      id: archivo.id, nombre: archivo.name, url: archivo.webUrl, tamano: archivo.size, fecha: hoy
    }].slice(-10)
  });
  registro.actualizado = new Date().toISOString();
  registro.actualizadoPor = 'Cliente (portal)';
  await guardarJSON(claveDocs(sesion.radicado), registro);
  await redis(['SADD', CLAVE_DOCS_INDICE, sesion.radicado]);
  await redis(['DEL', claveCarga(token)]);

  // Aviso a Johana: en la plataforma (campana) y por correo a ldf@, con el archivo
  // adjunto si pesa menos de 3 MB y llegó en una sola parte.
  const aviso = {
    fecha: new Date().toISOString(), radicado: sesion.radicado, solicitante: sesion.solicitante || '',
    requisitoId: sesion.requisitoId, requisito: sesion.requisito || '', archivo: archivo.name, id: archivo.id, url: archivo.webUrl, tamano: archivo.size
  };
  try {
    await redis(['LPUSH', 'adm:notificaciones', JSON.stringify(aviso)]);
    await redis(['LTRIM', 'adm:notificaciones', 0, 199]);
  } catch (e) { console.error('notificación', e.message); }
  try {
    const adjuntar = inicio === 0 && datos.length <= 3 * 1024 * 1024;
    const texto = [
      'Nuevo documento recibido desde el portal de clientes.',
      `• Radicado: ${sesion.radicado}\n• Solicitante: ${sesion.solicitante || '—'}\n• Requisito: ${sesion.requisito || sesion.requisitoId}\n• Archivo: ${archivo.name} (${(archivo.size / 1048576).toFixed(1)} MB)`,
      adjuntar ? 'El archivo va adjunto a este correo.' : 'El archivo pesa más de 3 MB; ábralo desde SharePoint o desde la plataforma.',
      `Ver en SharePoint: ${archivo.webUrl}`,
      'Para darle entrada, abra el radicado en Administrativo › Legal y debida forma y use Aceptar o Devolver al cliente.'
    ].join('\n\n');
    await enviarCorreo({
      de: REMITENTES.ldf, para: REMITENTES.ldf,
      asunto: `Nuevo documento del cliente — radicado ${sesion.radicado}: ${sesion.requisito || ''}`.trim(),
      html: textoACorreo(texto, { boton: false }),
      adjuntos: adjuntar ? [{ nombre: archivo.name, tipo: 'application/octet-stream', base64: datos.toString('base64') }] : []
    });
  } catch (e) { console.error('correo de aviso a LDF', e.message); }

  return res.status(200).json({ success: true, completo: true, nombre: archivo.name });
}

// Prepara la carga de un archivo para un requisito
async function iniciarCarga(body, radicado, res, solicitante = '') {
  const registro = (await leerJSON(claveDocs(radicado))) || { items: [] };
  const req = (registro.items || []).find(d => d.id === String(body.requisitoId || ''));
  if (!req || req.estado !== 'faltante') {
    return res.status(400).json({ success: false, error: 'Ese requisito no está pendiente.' });
  }
  const tamano = Number(body.tamano);
  if (!Number.isInteger(tamano) || tamano <= 0 || tamano > MAX_BYTES) {
    return res.status(400).json({ success: false, error: 'El archivo debe pesar menos de 100 MB.' });
  }
  const nombre = limpiarNombre(body.nombre);
  const ext = nombre.split('.').pop().toLowerCase();
  if (!EXTENSIONES.includes(ext)) {
    return res.status(400).json({ success: false, error: `Tipo de archivo no permitido. Use: ${EXTENSIONES.join(', ')}.` });
  }

  const carpeta = `Portal clientes/${radicado.replace(/[^A-Z0-9-]/g, '_')}`;
  const ruta = `${carpeta}/${req.id} - ${nombre}`;
  const crearSesion = async () => fetch(
    `https://graph.microsoft.com/v1.0/sites/${await sitioId()}/drive/root:/${encodeURI(ruta)}:/createUploadSession`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${await tokenGraph()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': 'rename' } })
    }
  );
  let r = await crearSesion();
  if (r.status === 403 || r.status === 401) { olvidarTokenGraph(); r = await crearSesion(); } // token anterior al permiso
  const sesion = await r.json();
  if (!sesion.uploadUrl) {
    console.error('createUploadSession', r.status, JSON.stringify(sesion).slice(0, 300));
    return res.status(502).json({ success: false, error: 'La carga de archivos no está disponible en este momento. Comuníquese con la Curaduría.' });
  }

  const tokenCarga = crypto.randomBytes(24).toString('hex');
  await guardarJSON(claveCarga(tokenCarga), { uploadUrl: sesion.uploadUrl, radicado, requisitoId: req.id, requisito: req.nombre, solicitante, tamano });
  await redis(['EXPIRE', claveCarga(tokenCarga), 3600]);
  return res.status(200).json({ success: true, token: tokenCarga, tamParte: TAM_PARTE });
}

const MAX_FALLIDOS = 10;
const VENTANA_SEG = 15 * 60;

// Caché en memoria mientras la función esté "caliente" (evita leer el Excel en cada consulta)
let cache = { datos: null, hasta: 0 };
async function proyectosEnCache() {
  if (cache.datos && Date.now() < cache.hasta) return cache.datos;
  const datos = await leerProyectos({ incluirPrivados: true });
  cache = { datos, hasta: Date.now() + 3 * 60 * 1000 };
  return datos;
}

// Radicado escrito por el cliente vs. el del Excel: se compara igual o solo por dígitos
// (p. ej. "260319" = "26-0319"), siempre que tenga al menos 5 dígitos.
function mismoRadicado(escrito, enExcel) {
  const a = normalizarRadicado(escrito), b = normalizarRadicado(enExcel);
  if (a === b) return true;
  const da = soloDigitos(a), db = soloDigitos(b);
  return da.length >= 5 && da === db;
}

// Nombre escrito por el cliente vs. el del Excel. Se comparan palabras sin tildes:
// todas las palabras escritas (de 2 letras o más) deben estar en el nombre del Excel
// y deben ser al menos 2 (o el nombre completo si en el Excel tiene una sola palabra).
const palabras = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toUpperCase().replace(/[^A-Z0-9Ñ ]/g, ' ').split(/\s+/).filter(w => w.length >= 2);
const RELLENO = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'Y', 'SAS', 'S', 'A', 'LTDA', 'SA']);
function nombreCoincide(escrito, enExcel) {
  const excel = new Set(palabras(enExcel));
  const dichas = palabras(escrito).filter(w => !RELLENO.has(w));
  const necesarias = Math.min(2, [...excel].filter(w => !RELLENO.has(w)).length);
  if (!excel.size || dichas.length < Math.max(1, necesarias)) return false;
  return dichas.every(w => excel.has(w));
}

const ipDe = (req) => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'desconocida').split(',')[0].trim();

export default async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Método no permitido' });
  }

  const claveIp = `portal:fallidos:${ipDe(req)}`;
  try {
    if (req.query?.carga) return await recibirParte(req, res);

    const fallidos = Number(await redis(['GET', claveIp])) || 0;
    if (fallidos >= MAX_FALLIDOS) {
      return res.status(429).json({ success: false, error: 'Demasiados intentos. Intente de nuevo en 15 minutos.' });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const radicado = normalizarRadicado(body.radicado).slice(0, 40);
    const solicitante = String(body.solicitante || '').slice(0, 120);
    if (!radicado || palabras(solicitante).length < 1) {
      return res.status(400).json({ success: false, error: 'Escriba el número de radicado y el nombre del solicitante.' });
    }

    const excel = await proyectosEnCache();
    const p = excel.proyectos.find(x => mismoRadicado(radicado, x.radicado));

    if (p && !palabras(p.solicitante).length) {
      console.log('portal: radicado sin nombre de solicitante en el Excel', radicado);
      return res.status(404).json({
        success: false,
        error: 'Este radicado todavía no tiene registrado el nombre del solicitante. Comuníquese con la Curaduría para habilitar la consulta.'
      });
    }

    if (!p || !nombreCoincide(solicitante, p.solicitante)) {
      console.log('portal: consulta fallida', radicado, p ? 'nombre no coincide' : 'radicado no encontrado', `(${excel.proyectos.length} proyectos leídos)`);
      await redis(['INCR', claveIp]);
      await redis(['EXPIRE', claveIp, VENTANA_SEG]);
      return res.status(404).json({
        success: false,
        error: 'No encontramos un proyecto con ese radicado y nombre. Escriba el nombre del solicitante como aparece en el formulario de radicación, o comuníquese con la Curaduría.'
      });
    }

    if (body.accion === 'iniciarCarga') return await iniciarCarga(body, normalizarRadicado(p.radicado), res, String(p.solicitante || '').trim());

    const hoy = hoyBogota();
    const [config, documentos] = await Promise.all([leerConfig(), leerDocumentos([p.radicado])]);
    const r = resumenProyecto(p, {
      config, hoy,
      columnasDisponibles: columnasDisponiblesDe(excel.noEncontradas),
      documentos: documentos[normalizarRadicado(p.radicado)]
    });
    const etapa = etapaCliente(r.estado);

    return res.status(200).json({
      success: true,
      hoy,
      proyecto: {
        radicado: r.radicado,
        solicitante: r.solicitante,
        direccion: r.direccion,
        modalidad: r.modalidad,
        fechaRadicacion: r.fechaRadicacion,
        estado: estadoParaCliente(p),
        etapas: ETAPAS_CLIENTE,
        etapa,
        ldf: r.ldf ? {
          completada: Boolean(r.ldf.fin),
          fecha: r.ldf.fin,
          dias: r.ldf.dias,
          plazo: config.plazoLdfDias,
          limite: r.ldf.limite
        } : null,
        vencimientos: r.vencimientos.map(v => v.tipo === 'acta' && !v.ampliacion && v.diasRestantes >= 0
          ? { ...v, formato: '/formatos/solicitud-ampliacion-terminos.pdf' } : v),
        checklist: r.checklist,
        requisitos: r.documentos
          .filter(d => d.estado !== 'no_aplica')
          .map(d => ({
            id: d.id, nombre: d.nombre, detalle: d.detalle || '', aportado: d.estado === 'recibido', fecha: d.recibido || null, nota: d.nota,
            enRevision: Boolean(d.enRevision), archivos: (d.archivos || []).map(a => ({ nombre: a.nombre, fecha: a.fecha }))
          })),
        documentosActualizado: r.documentosActualizado
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'No pudimos consultar el proyecto en este momento. Intente más tarde.' });
  }
};
