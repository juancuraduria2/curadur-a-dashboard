import { verificarToken, puedeAdministrativo } from './_lib/auth.js';
import { leerProyectos } from './_lib/excel.js';
import { redis, guardarJSON, leerJSON } from './_lib/redis.js';
import { hoyBogota, habilesEntre } from './_lib/fechas.js';
import {
  CATALOGO_DOCUMENTOS, PLANTILLAS, CLAVE_CONFIG, CLAVE_DOCS_INDICE, CONFIG_POR_DEFECTO,
  claveDocs, columnasDisponiblesDe, leerConfig, leerDocumentos,
  normalizarRadicado, resumenProyecto, ESTADOS_FINALES, estadoDe,
  CLAVE_DESIST, ESTADOS_DESIST, claveDesist, leerDesistimientos
} from './_lib/tramite.js';
import { fechaExcel } from './_lib/fechas.js';
import { FORMATO_AMPLIACION } from './_lib/formato-ampliacion.js';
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
const TIPOS_CORREO = {
  faltantes: EQUIPO, acta: EQUIPO,
  recordatorio_ldf: EQUIPO, recordatorio_valla: EQUIPO,
  recordatorio_acta: EQUIPO, recordatorio_pagos: EQUIPO
};
const ESTADOS_DOC = ['faltante', 'recibido', 'no_aplica'];
const txt = (v, max = 200) => String(v ?? '').trim().slice(0, max);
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
    avisosEtapa: c.avisosEtapa === undefined ? d.avisosEtapa : Boolean(c.avisosEtapa),
    envioActivo: Boolean(c.envioActivo),
    copiaA: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(copia) ? copia : ''
  };
}

export default async (req, res) => {
  const auth = verificarToken(req);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error, reason: auth.reason });
  if (!puedeAdministrativo(auth.usuario)) return res.status(403).json({ success: false, error: 'Sin acceso al módulo administrativo' });

  try {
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
        const rad = fechaExcel(p.fechaRadicacion);
        return rad && habilesEntre(rad, hoy) <= 260;
      });

      const [documentos, desistimientos, correosPlano] = await Promise.all([
        leerDocumentos(relevantes.map(p => p.radicado)),
        leerDesistimientos(),
        redis(['HGETALL', CLAVE_CORREOS])
      ]);
      const correosEnviados = {};
      for (let i = 0; i < (correosPlano || []).length; i += 2) {
        try { correosEnviados[correosPlano[i]] = JSON.parse(correosPlano[i + 1]); } catch { /* ignorar */ }
      }
      const proyectos = relevantes.map(p => resumenProyecto(p, {
        config, columnasDisponibles, hoy,
        documentos: documentos[normalizarRadicado(p.radicado)]
      }));

      const privados = ['solicitante', 'documento', 'correo', 'telefono', 'direccion', 'modalidad', 'fechaLimiteValla', 'fechaAporteValla'];
      return res.status(200).json({
        success: true,
        hoy,
        config,
        catalogo: CATALOGO_DOCUMENTOS,
        plantillas: PLANTILLAS,
        proyectos,
        desistimientos,
        correosEnviados,
        columnas: Object.fromEntries(privados.map(c => [c, excel.columnas[c]])),
        columnasNoEncontradas: excel.noEncontradas.filter(c => privados.includes(c)),
        remitentes: REMITENTES,
        plantillasCorreo: Object.fromEntries(Object.entries({ ...PLANTILLAS_POR_DEFECTO, ...((await leerJSON(CLAVE_PLANTILLAS, {})) || {}) })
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
          await enviarCorreo({ de, para, asunto, html: textoACorreo(texto), copiaA: config.copiaA, adjuntos });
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
    return res.status(500).json({ success: false, error: error.message });
  }
};
