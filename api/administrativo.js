import { verificarToken, puedeAdministrativo } from './_lib/auth.js';
import { leerProyectos, escribirFecha } from './_lib/excel.js';
import { redis, guardarJSON, leerJSON } from './_lib/redis.js';
import { hoyBogota, habilesEntre } from './_lib/fechas.js';
import {
  CATALOGO_DOCUMENTOS, PLANTILLAS, CLAVE_CONFIG, CLAVE_DOCS_INDICE, CONFIG_POR_DEFECTO,
  claveDocs, columnasDisponiblesDe, leerConfig, leerDocumentos,
  normalizarRadicado, resumenProyecto, ESTADOS_FINALES, estadoDe,
  CLAVE_DESIST, ESTADOS_DESIST, claveDesist, leerDesistimientos,
  notificacionDe, aSerialExcel
} from './_lib/tramite.js';
import { fechaExcel } from './_lib/fechas.js';
import { FORMATO_AMPLIACION } from './_lib/formato-ampliacion.js';
import { generarValla } from './_lib/valla.js';
import { buscarBitacora, descargarArchivo, extraerObservaciones, observacionesATexto, seccionATextoActa, textoDeArchivo } from './_lib/bitacora.js';
import { generarActa } from './_lib/acta.js';
import { sumarHabiles } from './_lib/fechas.js';
import { sitioId, tokenGraph } from './_lib/excel.js';
import { CAMPOS_PLANTILLA, CLAVE_PLANTILLAS, PLANTILLAS_POR_DEFECTO, REMITENTES, correoValido, enviarCorreo, remitenteDe, textoACorreo } from './_lib/correo.js';

// ============================================
// MÓDULO ADMINISTRATIVO — API
// ============================================
// Acceso: admins, control de términos y legal y debida forma.
//
// GET  /api/administrativo           → proyectos con LDF, vencimientos y documentos + configuración
// GET  /api/administrativo?log=1     → últimos recordatorios enviados o simulados
// POST /api/administrativo { accion: 'documentos', radicado, items }  → guarda la lista de documentos
// POST /api/administrativo { accion: 'desistimiento', radicado, tipo, limite, estado } → estado de la resolución
// POST /api/administrativo { accion: 'config', config }               → guarda la configuración (solo admin)

const CLAVE_LOG = 'adm:recordatorios:log';
const CLAVE_CORREOS = 'adm:correos:ultimo';      // último correo manual por radicado|tipo
// Johana (legal) y Valentina (control) tienen el mismo acceso
const EQUIPO = ['admin', 'control', 'legal'];
const CLAVE_VALLAS = 'adm:vallas';                // campos de la valla editados por radicado
const CLAVE_NOTIF = 'adm:notificaciones';         // archivos que suben los clientes (últimos 200)
const CLAVE_NOTIF_VISTO = 'adm:notificaciones:visto';
const TIPOS_CORREO = {
  faltantes: EQUIPO, acta: EQUIPO, valla: EQUIPO,
  recordatorio_ldf: EQUIPO, recordatorio_valla: EQUIPO,
  recordatorio_acta: EQUIPO, recordatorio_pagos: EQUIPO
};
const ESTADOS_DOC = ['faltante', 'recibido', 'no_aplica'];
const txt = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const CLAVE_ACTAS = 'adm:actas';                  // datos del acta editados por radicado
const CAMPOS_ACTA = ['radicado', 'fechaActa', 'fechaRadicacion', 'tratamiento', 'solicitante', 'identificacion', 'telefono', 'direccion', 'modalidad', 'matricula', 'fichaCatastral', 'arquitectonicas', 'estructurales', 'fechaLimite', 'curador', 'revisorArq', 'revisorEst'];
const limpiarActa = (c = {}) => Object.fromEntries(CAMPOS_ACTA.filter(k => c[k] !== undefined)
  .map(k => [k, ['arquitectonicas', 'estructurales'].includes(k) ? String(c[k] || '').slice(0, 60000) : txt(c[k], 300)]));
const nombreActa = (rad) => `ACTA DE OBSERVACIONES RAD. ${rad}.pdf`;

const CAMPOS_VALLA = ['curador', 'cargo', 'radicado', 'fecha', 'uso', 'descripcion'];
const limpiarValla = (c = {}) => Object.fromEntries(CAMPOS_VALLA.filter(k => c[k] !== undefined).map(k => [k, txt(c[k], k === 'descripcion' ? 400 : 120)]));
const nombreValla = (rad) => `Valla informativa - radicado ${rad}.pdf`;

async function hashJSON(clave) {
  const plano = (await redis(['HGETALL', clave])) || [];
  const mapa = {};
  for (let i = 0; i < plano.length; i += 2) { try { mapa[plano[i]] = JSON.parse(plano[i + 1]); } catch { /* ignorar */ } }
  return mapa;
}

const fechaOk = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? v : null);

function limpiarItems(items) {
  if (!Array.isArray(items)) return [];
  return items.slice(0, 60).map((d, i) => ({
    id: txt(d?.id, 40) || `d${Date.now()}${i}`,
    nombre: txt(d?.nombre, 160),
    estado: ESTADOS_DOC.includes(d?.estado) ? d.estado : 'faltante',
    nota: txt(d?.nota, 300),
    condicional: Boolean(d?.condicional),
    detalle: txt(d?.detalle, 600),
    enRevision: d?.estado === 'recibido' ? false : Boolean(d?.enRevision),
    solicitado: fechaOk(d?.solicitado),
    recibido: d?.estado === 'recibido' ? (fechaOk(d?.recibido) || hoyBogota()) : null
  })).filter(d => d.nombre);
}

const listaDias = (arr, def) => {
  if (!Array.isArray(arr)) return def;
  const n = [...new Set(arr.map(Number).filter(x => Number.isInteger(x) && x >= 0 && x <= 30))].sort((a, b) => b - a);
  return n.length ? n.slice(0, 6) : def;
};

const listaFechas = (arr) => (Array.isArray(arr) ? [...new Set(arr.filter(f => /^\d{4}-\d{2}-\d{2}$/.test(String(f))))].sort().slice(0, 60) : []);

function limpiarConfig(c = {}) {
  const d = CONFIG_POR_DEFECTO;
  const entero = (v, min, max, def) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : def; };
  const copia = txt(c.copiaA, 120);
  return {
    plazoLdfDias: entero(c.plazoLdfDias, 1, 60, d.plazoLdfDias),
    diasValla: entero(c.diasValla, 1, 30, d.diasValla),
    diasActa: entero(c.diasActa, 1, 60, d.diasActa),
    diasAmpliacionActa: entero(c.diasAmpliacionActa, 0, 30, d.diasAmpliacionActa),
    avisos: {
      ldf: listaDias(c.avisos?.ldf, d.avisos.ldf),
      valla: listaDias(c.avisos?.valla, d.avisos.valla),
      pagos: listaDias(c.avisos?.pagos, d.avisos.pagos),
      acta: listaDias(c.avisos?.acta, d.avisos.acta)
    },
    diasEspeciales: {
      habiles: listaFechas(c.diasEspeciales?.habiles),
      noHabiles: listaFechas(c.diasEspeciales?.noHabiles)
    },
    avisosEtapa: c.avisosEtapa === undefined ? d.avisosEtapa : Boolean(c.avisosEtapa),
    diasCitacion: entero(c.diasCitacion, 1, 30, d.diasCitacion),
    diasPresentarse: entero(c.diasPresentarse, 1, 30, d.diasPresentarse),
    notifDesde: /^\d{4}-\d{2}-\d{2}$/.test(c.notifDesde || '') ? c.notifDesde : d.notifDesde,
    envioActivo: Boolean(c.envioActivo),
    copiaA: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(copia) ? copia : ''
  };
}

export default async (req, res) => {
  const auth = verificarToken(req);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error, reason: auth.reason });
  if (!puedeAdministrativo(auth.usuario)) return res.status(403).json({ success: false, error: 'Sin acceso al módulo administrativo' });

  try {
    // ---------- Notificaciones: archivos que suben los clientes ----------
    if (req.method === 'GET' && req.query?.notificaciones) {
      const crudo = (await redis(['LRANGE', CLAVE_NOTIF, 0, 49])) || [];
      const items = crudo.map(x => { try { return JSON.parse(x); } catch { return null; } }).filter(Boolean);
      const visto = (await redis(['HGET', CLAVE_NOTIF_VISTO, auth.usuario.username])) || '';
      return res.status(200).json({ success: true, items, visto, noLeidas: items.filter(n => n.fecha > visto).length });
    }

    // ---------- Descargar un archivo subido por el cliente ----------
    if (req.method === 'GET' && req.query?.descargar) {
      const id = String(req.query.descargar).replace(/[^A-Za-z0-9!_-]/g, '');
      const r = await fetch(`https://graph.microsoft.com/v1.0/sites/${await sitioId()}/drive/items/${id}?select=name,@microsoft.graph.downloadUrl`, {
        headers: { Authorization: `Bearer ${await tokenGraph()}` }
      });
      const d = await r.json();
      const url = d['@microsoft.graph.downloadUrl'];
      if (!url) return res.status(404).json({ success: false, error: 'No se encontró el archivo en SharePoint' });
      return res.status(200).json({ success: true, url, nombre: d.name });
    }

    // ---------- Log de recordatorios ----------
    if (req.method === 'GET' && req.query?.log) {
      const crudo = (await redis(['LRANGE', CLAVE_LOG, 0, 299])) || [];
      const log = crudo.map(x => { try { return JSON.parse(x); } catch { return null; } }).filter(Boolean);
      return res.status(200).json({ success: true, log });
    }

    // ---------- Datos del módulo ----------
    if (req.method === 'GET') {
      const hoy = hoyBogota();
      const [excel, config] = await Promise.all([leerProyectos({ incluirPrivados: true }), leerConfig()]);
      const columnasDisponibles = columnasDisponiblesDe(excel.noEncontradas);

      // Proyectos activos + finalizados radicados en el último año (para el histórico de LDF)
      const relevantes = excel.proyectos.filter(p => {
        if (!ESTADOS_FINALES.includes(estadoDe(p))) return true;
        if (notificacionDe(p, config, hoy)) return true; // en trámite de notificación
        const rad = fechaExcel(p.fechaRadicacion);
        return rad && habilesEntre(rad, hoy) <= 260;
      });

      const [documentos, desistimientos, correosPlano, vallas, actas] = await Promise.all([
        leerDocumentos(relevantes.map(p => p.radicado)),
        leerDesistimientos(),
        redis(['HGETALL', CLAVE_CORREOS]),
        hashJSON(CLAVE_VALLAS),
        hashJSON(CLAVE_ACTAS)
      ]);
      const correosEnviados = {};
      for (let i = 0; i < (correosPlano || []).length; i += 2) {
        try { correosEnviados[correosPlano[i]] = JSON.parse(correosPlano[i + 1]); } catch { /* ignorar */ }
      }
      const proyectos = relevantes.map(p => resumenProyecto(p, {
        config, columnasDisponibles, hoy,
        documentos: documentos[normalizarRadicado(p.radicado)]
      }));

      const privados = ['solicitante', 'documento', 'correo', 'telefono', 'direccion', 'modalidad', 'matricula', 'fichaCatastral', 'uso', 'descripcion', 'fechaLimiteValla', 'fechaAporteValla'];
      return res.status(200).json({
        success: true,
        hoy,
        config,
        catalogo: CATALOGO_DOCUMENTOS,
        plantillas: PLANTILLAS,
        proyectos,
        desistimientos,
        correosEnviados,
        vallas,
        actas,
        actaLimiteHoy: sumarHabiles(hoy, config.diasActa),  // fecha límite si el acta se notifica hoy
        columnas: Object.fromEntries(privados.map(c => [c, excel.columnas[c]])),
        columnasNoEncontradas: excel.noEncontradas.filter(c => privados.includes(c)),
        remitentes: REMITENTES,
        plantillasCorreo: Object.fromEntries(Object.entries({ ...PLANTILLAS_POR_DEFECTO, ...((await leerJSON(CLAVE_PLANTILLAS, {})) || {}) })
          // una plantilla del acta guardada con el formato anterior (observaciones en el correo) se reemplaza por la oficial
          .map(([k, v]) => [k, k === 'acta' && String(v.texto || '').includes('{observaciones}') ? PLANTILLAS_POR_DEFECTO.acta : v])
          .map(([k, v]) => [k, { ...v, texto: String(v.texto || '').replaceAll('la cédula o NIT del solicitante', 'el nombre del solicitante') }])),
        plantillasPorDefecto: PLANTILLAS_POR_DEFECTO,
        camposPlantilla: CAMPOS_PLANTILLA,
        timestamp: new Date().toISOString()
      });
    }

    // ---------- Guardar ----------
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});

      if (body.accion === 'documentos') {
        const radicado = normalizarRadicado(body.radicado);
        if (!radicado || radicado.length > 40) return res.status(400).json({ success: false, error: 'Radicado inválido' });
        // Los archivos los sube el cliente desde el portal: se conservan los del servidor
        // y, si llegó uno nuevo mientras se editaba, el requisito sigue "por revisar".
        const previo = (await leerJSON(claveDocs(radicado), { items: [] })) || { items: [] };
        const previos = Object.fromEntries((previo.items || []).map(d => [d.id, d]));
        const enviados = Array.isArray(body.items) ? body.items : [];
        const items = limpiarItems(enviados).map((d, i) => {
          const archivos = previos[d.id]?.archivos || [];
          const conocidos = Array.isArray(enviados[i]?.archivos) ? enviados[i].archivos.length : 0;
          const nuevoArchivo = archivos.length > conocidos;
          return { ...d, archivos, enRevision: d.estado !== 'recibido' && (d.enRevision || nuevoArchivo) };
        });
        const registro = {
          plantilla: Object.keys(PLANTILLAS).includes(body.plantilla) ? body.plantilla : null,
          items,
          actualizado: new Date().toISOString(),
          actualizadoPor: auth.usuario.nombre || auth.usuario.username
        };
        await guardarJSON(claveDocs(radicado), registro);
        await redis(['SADD', CLAVE_DOCS_INDICE, radicado]);
        return res.status(200).json({ success: true, registro });
      }

      if (body.accion === 'desistimiento') {
        const radicado = normalizarRadicado(body.radicado);
        const tipo = ['ldf', 'acta', 'pagos', 'valla'].includes(body.tipo) ? body.tipo : null;
        const limite = fechaOk(body.limite);
        const estado = ESTADOS_DESIST.includes(body.estado) ? body.estado : null;
        if (!radicado || !tipo || !limite || !estado) return res.status(400).json({ success: false, error: 'Datos incompletos' });
        const clave = claveDesist(radicado, tipo, limite);
        if (estado === 'pendiente') {
          await redis(['HDEL', CLAVE_DESIST, clave]);
          return res.status(200).json({ success: true, clave, registro: null });
        }
        const registro = { estado, fecha: hoyBogota(), por: auth.usuario.nombre || auth.usuario.username, nota: txt(body.nota, 200) };
        await redis(['HSET', CLAVE_DESIST, clave, JSON.stringify(registro)]);
        return res.status(200).json({ success: true, clave, registro });
      }

      // Correo redactado (prellenado) por Johana o Valentina y enviado desde el buzón de la Curaduría
      if (body.accion === 'enviarCorreo') {
        const tipo = TIPOS_CORREO[body.tipo] ? body.tipo : null;
        if (!tipo) return res.status(400).json({ success: false, error: 'Tipo de correo inválido' });
        if (!TIPOS_CORREO[tipo].includes(auth.usuario.rol)) return res.status(403).json({ success: false, error: 'Sin permiso para este correo' });
        const radicado = normalizarRadicado(body.radicado);
        const para = txt(body.para, 120);
        const asunto = txt(body.asunto, 200);
        const texto = String(body.texto || '').slice(0, 30000);
        if (!radicado || !correoValido(para) || !asunto || texto.trim().length < 20) {
          return res.status(400).json({ success: false, error: 'Revise el destinatario, el asunto y el texto del correo' });
        }
        const config = await leerConfig();
        const de = remitenteDe(tipo);
        try {
          const adjuntos = tipo === 'recordatorio_acta' && body.adjuntarFormato ? [FORMATO_AMPLIACION] : [];
          if (tipo === 'acta' && body.adjuntarActa && body.actaCampos) {
            const campos = limpiarActa(body.actaCampos);
            const pdf = await generarActa(campos);
            adjuntos.unshift({ nombre: nombreActa(campos.radicado || radicado), tipo: 'application/pdf', base64: pdf.toString('base64') });
            await redis(['HSET', CLAVE_ACTAS, radicado, JSON.stringify(campos)]);
          }
          if (tipo === 'acta' && body.adjuntarFormato) adjuntos.push(FORMATO_AMPLIACION);
          if (['valla', 'recordatorio_valla'].includes(tipo) && body.adjuntarValla && body.vallaCampos) {
            const campos = limpiarValla(body.vallaCampos);
            const pdf = await generarValla(campos);
            adjuntos.push({ nombre: nombreValla(campos.radicado || radicado), tipo: 'application/pdf', base64: pdf.toString('base64') });
            await redis(['HSET', CLAVE_VALLAS, radicado, JSON.stringify(campos)]);
          }
          await enviarCorreo({ de, para, asunto, html: textoACorreo(texto, { responder: tipo !== 'acta' }), copiaA: config.copiaA, adjuntos });
        } catch (e) {
          return res.status(e.sinPermiso ? 409 : 502).json({ success: false, codigo: e.sinPermiso ? 'sin_permiso' : 'error_envio', error: e.message });
        }
        const registro = { fecha: new Date().toISOString(), por: auth.usuario.nombre || auth.usuario.username, para, de };
        await redis(['HSET', CLAVE_CORREOS, `${radicado}|${tipo}`, JSON.stringify(registro)]);
        await redis(['LPUSH', CLAVE_LOG, JSON.stringify({
          fecha: registro.fecha, radicado, tipo: `correo_${tipo}`, correo: para,
          canal: 'correo', resultado: 'enviado', origen: 'manual', por: registro.por, limite: null, diasRestantes: null, solicitante: ''
        })]);
        return res.status(200).json({ success: true, clave: `${radicado}|${tipo}`, registro });
      }

      // Plantilla de correo: Johana edita la de faltantes, Valentina la del acta, admins ambas
      if (body.accion === 'plantillaCorreo') {
        const tipo = ['faltantes', 'acta'].includes(body.tipo) ? body.tipo : null;
        if (!tipo) return res.status(400).json({ success: false, error: 'Tipo de plantilla inválido' });
        if (!TIPOS_CORREO[tipo].includes(auth.usuario.rol)) return res.status(403).json({ success: false, error: 'Sin permiso para esta plantilla' });
        const actuales = (await leerJSON(CLAVE_PLANTILLAS, {})) || {};
        if (body.restaurar) {
          delete actuales[tipo];
        } else {
          const asunto = txt(body.asunto, 200);
          const texto = String(body.texto || '').slice(0, 20000);
          if (!asunto || texto.trim().length < 20) return res.status(400).json({ success: false, error: 'La plantilla necesita asunto y texto' });
          actuales[tipo] = { asunto, texto, actualizado: new Date().toISOString(), por: auth.usuario.nombre || auth.usuario.username };
        }
        await guardarJSON(CLAVE_PLANTILLAS, actuales);
        return res.status(200).json({ success: true, plantilla: actuales[tipo] || PLANTILLAS_POR_DEFECTO[tipo] });
      }

      // Observaciones del acta tomadas de la bitácora del proyecto en SharePoint
      if (body.accion === 'bitacora') {
        const radicado = String(body.radicado || '').trim().slice(0, 40);
        if (!radicado) return res.status(400).json({ success: false, error: 'Radicado inválido' });
        const archivo = await buscarBitacora(radicado);
        if (!archivo) {
          return res.status(404).json({ success: false, error: `No encontré en SharePoint una bitácora (Word o PDF) con el radicado ${radicado} en el nombre.` });
        }
        const contenido = await textoDeArchivo(await descargarArchivo(archivo.id), archivo.name);
        const secciones = extraerObservaciones(contenido);
        const info = { nombre: archivo.name, url: archivo.webUrl, modificado: archivo.lastModifiedDateTime };
        if (!secciones.length) {
          return res.status(200).json({ success: true, archivo: info, secciones: [], texto: '', aviso: 'Encontré la bitácora pero no reconocí revisiones arquitectónicas ni estructurales con observaciones.' });
        }
        const deTipo = (t) => secciones.find(x => x.tipo === t);
        return res.status(200).json({
          success: true, archivo: info,
          secciones: secciones.map(({ tipo, titulo, fecha, encabezado, items, sinTitulo }) => ({ tipo, titulo, fecha, encabezado, sinTitulo, n: items.length })),
          texto: observacionesATexto(secciones),
          arquitectonicas: deTipo('arquitectonica') ? seccionATextoActa(deTipo('arquitectonica')) : '',
          estructurales: deTipo('estructural') ? seccionATextoActa(deTipo('estructural')) : ''
        });
      }

      // Vista previa / guardado del acta de observaciones en PDF
      if (body.accion === 'acta') {
        const radicado = normalizarRadicado(body.radicado);
        if (!radicado) return res.status(400).json({ success: false, error: 'Radicado inválido' });
        const campos = limpiarActa(body.campos);
        if (body.guardar) await redis(['HSET', CLAVE_ACTAS, radicado, JSON.stringify(campos)]);
        const pdf = await generarActa(campos);
        return res.status(200).json({ success: true, nombre: nombreActa(campos.radicado || radicado), base64: pdf.toString('base64') });
      }

      // Vista previa / guardado de la valla informativa
      if (body.accion === 'valla') {
        const radicado = normalizarRadicado(body.radicado);
        if (!radicado) return res.status(400).json({ success: false, error: 'Radicado inválido' });
        const campos = limpiarValla(body.campos);
        if (body.guardar) await redis(['HSET', CLAVE_VALLAS, radicado, JSON.stringify(campos)]);
        const pdf = await generarValla(campos);
        return res.status(200).json({ success: true, campos, nombre: nombreValla(campos.radicado || radicado), base64: pdf.toString('base64') });
      }

      // Registrar una fecha de la notificación del acto: se escribe directo en el Excel
      if (body.accion === 'notificacion') {
        const CAMPOS_NOTIF = ['notifPersonalEnvio', 'notifPersonalRecibido', 'notifAvisoEnvio', 'notifAvisoRecibido'];
        if (!CAMPOS_NOTIF.includes(body.campo)) return res.status(400).json({ success: false, error: 'Campo inválido' });
        const fecha = String(body.fecha || '');
        if (fecha && !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return res.status(400).json({ success: false, error: 'Fecha inválida' });
        const hoy = hoyBogota();
        if (fecha && fecha > hoy) return res.status(400).json({ success: false, error: 'La fecha no puede ser futura' });
        const radicado = normalizarRadicado(body.radicado);
        const [excel, config] = await Promise.all([leerProyectos({ incluirPrivados: true }), leerConfig()]);
        const p = excel.proyectos.find(x => normalizarRadicado(x.radicado) === radicado);
        if (!p) return res.status(404).json({ success: false, error: 'No encontré el radicado en el Excel' });
        const columna = excel.columnas[body.campo];
        await escribirFecha(columna, p._fila, fecha);
        p[body.campo] = fecha ? aSerialExcel(fecha) : '';
        await redis(['LPUSH', 'adm:notif:log', JSON.stringify({ fecha: new Date().toISOString(), radicado, campo: body.campo, valor: fecha, por: auth.usuario.username })]);
        await redis(['LTRIM', 'adm:notif:log', 0, 999]);
        return res.status(200).json({ success: true, celda: `${columna}${p._fila}`, notificacion: notificacionDe(p, config, hoy) });
      }

      if (body.accion === 'notificacionesVistas') {
        await redis(['HSET', CLAVE_NOTIF_VISTO, auth.usuario.username, new Date().toISOString()]);
        return res.status(200).json({ success: true });
      }

      if (body.accion === 'config') {
        if (auth.usuario.rol !== 'admin') return res.status(403).json({ success: false, error: 'Solo los administradores cambian la configuración' });
        const config = limpiarConfig(body.config);
        await guardarJSON(CLAVE_CONFIG, config);
        return res.status(200).json({ success: true, config });
      }

      return res.status(400).json({ success: false, error: 'Acción no reconocida' });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ success: false, error: 'Método no permitido' });
  } catch (error) {
    console.error('administrativo', req.method, req.body?.accion || '', req.body?.radicado || '', error.stack || error.message);
    return res.status(500).json({ success: false, error: error.message });
  }
};
