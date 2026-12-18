import crypto from 'crypto';
import { verificarToken, ROLES_ADMINISTRATIVO } from './_lib/auth.js';
import { leerProyectos, escribirFecha, sitioId, tokenGraph, olvidarTokenGraph } from './_lib/excel.js';
import { redis, leerJSON, guardarJSON } from './_lib/redis.js';
import { REMITENTES, enviarCorreo, textoACorreo, correoValido } from './_lib/correo.js';
import { hoyBogota } from './_lib/fechas.js';
import { leerConfig, normalizarRadicado, notificacionDe, aSerialExcel } from './_lib/tramite.js';
import { descargarArchivo } from './_lib/bitacora.js';
import { descargarResolucion, codigoDe } from './_lib/resoluciones.js';
import { leerBitacora } from './_lib/historial.js';
import { datosResolucion } from './_lib/datos-resolucion.js';

// ============================================
// NOTIFICACIÓN DE LICENCIAS Y RESOLUCIONES — citación y aviso por correo
// ============================================
// GET  ?radicado=…                         → datos guardados (resolución, número, título, envíos)
// POST { accion: 'repositorio', radicado, codigo }  → baja la resolución del Repositorio Documental
// POST { accion: 'iniciarCarga', radicado, nombre, tamano } → subir la resolución a mano (por partes)
// POST ?carga=<token>&inicio=<byte>  (binario)
// POST { accion: 'datos', radicado, numero, titulo }
// POST { accion: 'enviar', radicado, tipo: 'citacion'|'aviso', para, asunto, texto }
//   Sale de informacion@. La citación registra la fecha en BM; el aviso adjunta la resolución y registra BP.

const clave = (rad) => `adm:notifacto:${rad}`;
const claveCarga = (t) => `adm:notifacto:carga:${t}`;
const TAM_PARTE = 320 * 1024 * 12;
const txt = (v, max = 300) => String(v ?? '').trim().slice(0, max);
const limpiarNombre = (n) => String(n || 'resolucion.pdf').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^A-Za-z0-9._ -]/g, '').replace(/\s+/g, ' ').trim().slice(-120) || 'resolucion.pdf';
const carpeta = (rad) => `Notificaciones/${rad.replace(/[^A-Z0-9-]/g, '_')}`;

async function graph(url, opciones = {}) {
  const hacer = async () => fetch(url, { ...opciones, headers: { Authorization: `Bearer ${await tokenGraph()}`, ...(opciones.headers || {}) } });
  let r = await hacer();
  if (r.status === 401 || r.status === 403) { olvidarTokenGraph(); r = await hacer(); }
  return r;
}

async function leerCuerpoBinario(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  const partes = [];
  for await (const c of req) partes.push(c);
  return Buffer.concat(partes);
}

const leer = async (rad) => (await leerJSON(clave(rad))) || {};

async function guardarResolucion(rad, archivo, extra = {}) {
  const reg = await leer(rad);
  reg.resolucion = { id: archivo.id, nombre: archivo.name, url: archivo.webUrl, tamano: archivo.size, fecha: new Date().toISOString(), ...extra };
  await guardarJSON(clave(rad), reg);
  return reg;
}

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
    headers: { 'Content-Length': String(datos.length), 'Content-Range': `bytes ${inicio}-${inicio + datos.length - 1}/${sesion.tamano}` },
    body: datos
  });
  if (r.status === 202) return res.status(200).json({ success: true, completo: false });
  if (r.status !== 200 && r.status !== 201) return res.status(502).json({ success: false, error: 'No se pudo guardar el archivo en SharePoint' });
  const archivo = await r.json();
  await redis(['DEL', claveCarga(token)]);
  const reg = await guardarResolucion(sesion.radicado, archivo, { fuente: 'subida', por: sesion.por });
  return res.status(200).json({ success: true, completo: true, registro: reg });
}

export default async function handler(req, res) {
  try {
    const auth = verificarToken(req);
    if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error, reason: auth.reason });
    if (!ROLES_ADMINISTRATIVO.includes(auth.usuario.rol)) return res.status(403).json({ success: false, error: 'Sin acceso' });

    if (req.method === 'GET') {
      const rad = normalizarRadicado(req.query.radicado);
      const registro = await leer(rad);
      // Número y título de la resolución desde la bitácora, para no copiarlos a mano
      let sugerencia = null;
      if (!registro.numero || !registro.titulo) {
        try {
          const [excel, config] = await Promise.all([leerProyectos({ incluirPrivados: true }), leerConfig()]);
          const p = excel.proyectos.find(x => normalizarRadicado(x.radicado) === rad);
          const n = p ? notificacionDe(p, config) : null;
          const bit = await leerBitacora(p ? p.radicado : rad, { conHtml: false });
          if (bit) sugerencia = { ...datosResolucion(bit.texto, { tipo: n?.tipo?.clave || 'licencia', fechaActo: n?.fechaActo }), bitacora: bit.nombre };
        } catch (e) { console.error('notif-actos bitácora', rad, e.message); }
      }
      return res.status(200).json({ success: true, registro, sugerencia });
    }
    if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Método no permitido' });
    if (req.query?.carga) return await recibirParte(req, res);

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const rad = normalizarRadicado(body.radicado);
    if (!rad) return res.status(400).json({ success: false, error: 'Falta el radicado' });
    const por = auth.usuario.nombre || auth.usuario.username;

    if (body.accion === 'datos') {
      const reg = await leer(rad);
      reg.numero = txt(body.numero, 60);
      reg.titulo = txt(body.titulo, 300);
      await guardarJSON(clave(rad), reg);
      return res.status(200).json({ success: true, registro: reg });
    }

    if (body.accion === 'repositorio') {
      const codigo = codigoDe(body.codigo);
      if (!codigo) return res.status(400).json({ success: false, error: 'Escriba el código de verificación (p. ej. P203N0) o pegue el enlace del repositorio' });
      let res_;
      try { res_ = await descargarResolucion(codigo); }
      catch (e) { return res.status(502).json({ success: false, error: e.message }); }
      const nombre = limpiarNombre(res_.nombre);
      const r = await graph(`https://graph.microsoft.com/v1.0/sites/${await sitioId()}/drive/root:/${encodeURI(`${carpeta(rad)}/${nombre}`)}:/content?@microsoft.graph.conflictBehavior=replace`,
        { method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: res_.buffer });
      if (!r.ok) return res.status(502).json({ success: false, error: `No se pudo guardar la resolución en SharePoint (${r.status})` });
      const reg = await guardarResolucion(rad, await r.json(), { fuente: 'repositorio', codigo, por });
      // El nombre del archivo suele traer el número: "RESOLUCIÓN No. 66001-2-26-3218.pdf"
      const num = (res_.nombre.match(/N[o°º]\.?\s*([0-9][0-9-]*[0-9])/i) || [])[1];
      if (num && !reg.numero) { reg.numero = num; await guardarJSON(clave(rad), reg); }
      return res.status(200).json({ success: true, registro: reg });
    }

    if (body.accion === 'iniciarCarga') {
      const tamano = Number(body.tamano);
      if (!Number.isInteger(tamano) || tamano <= 0 || tamano > 60 * 1024 * 1024) return res.status(400).json({ success: false, error: 'El archivo debe pesar menos de 60 MB' });
      const nombre = limpiarNombre(body.nombre);
      if (!/\.pdf$/i.test(nombre)) return res.status(400).json({ success: false, error: 'La resolución debe ser un PDF' });
      const r = await graph(`https://graph.microsoft.com/v1.0/sites/${await sitioId()}/drive/root:/${encodeURI(`${carpeta(rad)}/${nombre}`)}:/createUploadSession`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': 'replace' } })
      });
      const sesion = await r.json();
      if (!sesion.uploadUrl) return res.status(502).json({ success: false, error: 'No se pudo preparar la carga en SharePoint' });
      const token = crypto.randomBytes(24).toString('hex');
      await guardarJSON(claveCarga(token), { uploadUrl: sesion.uploadUrl, radicado: rad, tamano, por });
      await redis(['EXPIRE', claveCarga(token), 3600]);
      return res.status(200).json({ success: true, token, tamParte: TAM_PARTE });
    }

    if (body.accion === 'enviar') {
      const tipo = ['citacion', 'aviso'].includes(body.tipo) ? body.tipo : null;
      const para = String(body.para || '').split(/[;,\s]+/).map(x => x.trim()).filter(Boolean).slice(0, 5);
      const asunto = txt(body.asunto, 200);
      const texto = String(body.texto || '').slice(0, 30000);
      if (!tipo || !para.length || !para.every(correoValido) || !asunto || texto.trim().length < 20) {
        return res.status(400).json({ success: false, error: 'Revise el destinatario, el asunto y el texto del correo' });
      }
      const reg = await leer(rad);
      const adjuntos = [];
      if (tipo === 'aviso') {
        if (!reg.resolucion?.id) return res.status(400).json({ success: false, error: 'Primero adjunte la resolución (del repositorio o subiendo el PDF)' });
        const buf = await descargarArchivo(reg.resolucion.id);
        adjuntos.push({ nombre: reg.resolucion.nombre, tipo: 'application/pdf', base64: buf.toString('base64') });
      }
      const config = await leerConfig();
      try {
        await enviarCorreo({ de: REMITENTES.notificaciones, para, asunto, html: textoACorreo(texto, { boton: false, responder: false }), copiaA: config.copiaA, adjuntos });
      } catch (e) {
        return res.status(e.sinPermiso ? 409 : 502).json({ success: false, error: e.message });
      }
      const hoy = hoyBogota();
      reg[tipo] = { fecha: new Date().toISOString(), dia: hoy, para: para.join(', '), por };
      await guardarJSON(clave(rad), reg);

      // Fecha en el Excel: citación → BM; aviso → BP (si todavía está vacía)
      const campo = tipo === 'citacion' ? 'notifPersonalEnvio' : 'notifAvisoEnvio';
      const [excel, conf] = await Promise.all([leerProyectos({ incluirPrivados: true }), leerConfig()]);
      const p = excel.proyectos.find(x => normalizarRadicado(x.radicado) === rad);
      let aviso = '';
      if (p && !p[campo]) {
        try { await escribirFecha(excel.columnas[campo], p._fila, hoy); p[campo] = aSerialExcel(hoy); }
        catch (e) { aviso = `El correo salió, pero no pude escribir la fecha en el Excel: ${e.message}`; }
      }
      await redis(['LPUSH', 'adm:notif:log', JSON.stringify({ fecha: reg[tipo].fecha, radicado: rad, campo, valor: hoy, por, correo: para.join(', ') })]);
      return res.status(200).json({ success: true, registro: reg, notificacion: p ? notificacionDe(p, conf, hoy) : null, aviso });
    }

    return res.status(400).json({ success: false, error: 'Acción no reconocida' });
  } catch (e) {
    console.error('notif-actos', e.stack || e.message);
    return res.status(500).json({ success: false, error: e.message });
  }
}
