import crypto from 'crypto';
import { REVISORES, CONTACTOS, resolverContactos } from './_lib/revisores.js';
import { redisSet } from './_lib/informes.js';
import { lineaDeTiempo, leerBitacora } from './_lib/historial.js';
import { descargarResolucion } from './_lib/resoluciones.js';
import { leerProyectos } from './_lib/excel.js';
import { redis, leerJSON } from './_lib/redis.js';
import { leerExpensas, guardarExpensas, cruzarExpensas } from './_lib/expensas.js';
import { hoyBogota, habilesEntre, fechaExcel } from './_lib/fechas.js';
import {
  leerConfig, leerDocumentos, leerDesistimientos, columnasDisponiblesDe, resumenProyecto,
  normalizarRadicado, estadoDe, ETIQUETAS_ESTADO, ESTADOS_FINALES, maximaLegal, notificacionDe
} from './_lib/tramite.js';

// ============================================
// CONECTOR MCP — la plataforma de la Curaduría dentro de Claude
// ============================================
// Se agrega en Claude como conector personalizado con la URL
//   https://curadur-a-dashboard.vercel.app/mcp/<MCP_TOKEN>
// El token (variable de entorno MCP_TOKEN) es la llave: quien tenga la URL ve los datos.
// No cambia el Excel ni envía correos. Lo único que guarda son los informes que se
// comparten por WhatsApp (página /informe/<id>) y las expensas por proyecto.

const SERVIDOR = { name: 'curaduria2-pereira', version: '1.0.0' };
const VERSIONES = ['2025-06-18', '2025-03-26', '2024-11-05'];

function tokenValido(token) {
  const esperado = process.env.MCP_TOKEN || '';
  const dado = String(token || '');
  if (esperado.length < 20 || dado.length !== esperado.length) return false;
  return crypto.timingSafeEqual(Buffer.from(dado), Buffer.from(esperado));
}

// ---------- Datos ----------

const CAMPOS_FECHA = /^(fecha|acta(Observaciones|FechaLimite|FechaAmpliacion|SolicitudAmpliacion)|suspension|maximaLegal)/;

// Registro completo del Excel con las fechas en AAAA-MM-DD
function filaLegible(p) {
  const r = {};
  for (const [k, v] of Object.entries(p)) {
    if (v === '' || v === null || v === undefined) continue;
    r[k] = CAMPOS_FECHA.test(k) && typeof v === 'number' ? (fechaExcel(v) || v) : (typeof v === 'string' ? v.trim() : v);
  }
  return r;
}

async function cargar() {
  const hoy = hoyBogota();
  const [excel, config] = await Promise.all([leerProyectos({ incluirPrivados: true }), leerConfig()]);
  const columnasDisponibles = columnasDisponiblesDe(excel.noEncontradas);
  return { hoy, excel, config, columnasDisponibles };
}

function compacto(p, ctx, documentos) {
  const r = resumenProyecto(p, { ...ctx, documentos });
  const m = maximaLegal(p, ctx.config);
  return {
    radicado: r.radicado, solicitante: r.solicitante, modalidad: r.modalidad, uso: r.uso,
    direccion: r.direccion, estado: r.estadoLabel, arquitecto: r.arquitecto, ingeniero: r.ingeniero,
    fechaRadicacion: r.fechaRadicacion, fechaLegal: r.fechaLegal,
    maximaLegal: m.fecha || null, maximaLegalEnPausa: m.pausada || false,
    vencimientos: r.vencimientos.map(v => ({ tipo: v.etiqueta, limite: v.limite, diasHabilesRestantes: v.diasRestantes })),
    documentosFaltantes: documentos ? r.documentosFaltantes : undefined
  };
}

const sinTildes = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

async function hashJSON(clave) {
  const plano = (await redis(['HGETALL', clave])) || [];
  const mapa = {};
  for (let i = 0; i < plano.length; i += 2) { try { mapa[plano[i]] = JSON.parse(plano[i + 1]); } catch { /* ignorar */ } }
  return mapa;
}

async function listaJSON(clave, n) {
  const crudo = (await redis(['LRANGE', clave, 0, n - 1])) || [];
  return crudo.map(x => { try { return JSON.parse(x); } catch { return null; } }).filter(Boolean);
}

// ---------- Herramientas ----------

const HERRAMIENTAS = [
  {
    name: 'resumen_general',
    description: 'Panorama de la Curaduría Urbana N.° 2 de Pereira hoy: proyectos por estado, por revisor (arquitecto e ingeniero), radicaciones por mes, y plazos de los clientes vencidos o por vencer (LDF, valla, acta de observaciones, pagos). Úsala primero para cualquier informe general.',
    inputSchema: { type: 'object', properties: {} },
    async run() {
      const ctx = await cargar();
      const porEstado = {}, porArq = {}, porIng = {}, porMes = {};
      let vencidos = 0, proximos = 0;
      for (const p of ctx.excel.proyectos) {
        const e = ETIQUETAS_ESTADO[estadoDe(p)] || estadoDe(p);
        porEstado[e] = (porEstado[e] || 0) + 1;
        const rad = fechaExcel(p.fechaRadicacion);
        if (rad) porMes[rad.slice(0, 7)] = (porMes[rad.slice(0, 7)] || 0) + 1;
        if (ESTADOS_FINALES.includes(estadoDe(p))) continue;
        const a = String(p.nombreArquitecto || '').trim().toUpperCase() || 'SIN ASIGNAR';
        const i = String(p.nombreIngeniero || '').trim().toUpperCase() || 'SIN ASIGNAR';
        porArq[a] = (porArq[a] || 0) + 1; porIng[i] = (porIng[i] || 0) + 1;
        for (const v of resumenProyecto(p, ctx).vencimientos) {
          if (v.diasRestantes < 0) vencidos++; else if (v.diasRestantes <= 5) proximos++;
        }
      }
      return {
        hoy: ctx.hoy, totalProyectos: ctx.excel.proyectos.length,
        porEstado, activosPorArquitecto: porArq, activosPorIngeniero: porIng,
        radicacionesPorMes: Object.fromEntries(Object.entries(porMes).sort()),
        plazosClientes: { vencidos, venceEnCincoDiasHabilesOMenos: proximos },
        nota: 'Estados finales: Expedido, Negado, Desistido. Los demás están activos.'
      };
    }
  },
  {
    name: 'buscar_proyectos',
    description: 'Lista proyectos (radicados) con filtros. Busca por texto en radicado, solicitante, dirección, modalidad, uso o matrícula; filtra por estado, revisor y rango de fecha de radicación. Devuelve datos resumidos y plazos de cada uno.',
    inputSchema: {
      type: 'object',
      properties: {
        texto: { type: 'string', description: 'Texto a buscar (radicado, nombre del solicitante, dirección, modalidad…)' },
        estado: { type: 'string', description: 'Parte del nombre del estado, p. ej. "acta", "pagos", "expedido", "revisión", "legal". "activos" para todos los no finalizados.' },
        revisor: { type: 'string', description: 'Iniciales o nombre del arquitecto o ingeniero, p. ej. "DMUM"' },
        radicadoDesde: { type: 'string', description: 'Fecha de radicación desde (AAAA-MM-DD)' },
        radicadoHasta: { type: 'string', description: 'Fecha de radicación hasta (AAAA-MM-DD)' },
        limite: { type: 'number', description: 'Máximo de resultados (por defecto 100, máximo 500)' }
      }
    },
    async run(a = {}) {
      const ctx = await cargar();
      const texto = sinTildes(a.texto), estado = sinTildes(a.estado), revisor = sinTildes(a.revisor);
      const limite = Math.min(500, Math.max(1, Number(a.limite) || 100));
      const encontrados = ctx.excel.proyectos.filter(p => {
        const est = estadoDe(p);
        if (texto && !sinTildes([p.radicado, p.solicitante, p.direccion, p.modalidad, p.uso, p.matricula, p.descripcion].join(' ')).includes(texto)) return false;
        if (estado === 'ACTIVOS' && ESTADOS_FINALES.includes(est)) return false;
        if (estado && estado !== 'ACTIVOS' && !sinTildes(`${ETIQUETAS_ESTADO[est] || ''} ${est} ${p.estadoActual}`).includes(estado)) return false;
        if (revisor && !sinTildes(`${p.nombreArquitecto} ${p.nombreIngeniero}`).includes(revisor)) return false;
        const rad = fechaExcel(p.fechaRadicacion) || '';
        if (a.radicadoDesde && (!rad || rad < a.radicadoDesde)) return false;
        if (a.radicadoHasta && (!rad || rad > a.radicadoHasta)) return false;
        return true;
      });
      return {
        hoy: ctx.hoy, total: encontrados.length, mostrados: Math.min(limite, encontrados.length),
        proyectos: encontrados.slice(-limite).reverse().map(p => compacto(p, ctx))
      };
    }
  },
  {
    name: 'proyecto',
    description: 'Todo sobre un radicado: datos completos del Excel (solicitante, contacto, revisiones, fechas), estado, plazos, máxima legal, lista de documentos de legal y debida forma, datos del acta y la valla guardados, correos enviados y documentos que subió el cliente.',
    inputSchema: { type: 'object', properties: { radicado: { type: 'string', description: 'Número de radicado, p. ej. 260383' } }, required: ['radicado'] },
    async run(a = {}) {
      const rad = normalizarRadicado(a.radicado);
      const ctx = await cargar();
      const p = ctx.excel.proyectos.find(x => normalizarRadicado(x.radicado) === rad)
        || ctx.excel.proyectos.find(x => normalizarRadicado(x.radicado).endsWith(rad));
      if (!p) return { error: `No se encontró el radicado ${a.radicado}` };
      const clave = normalizarRadicado(p.radicado);
      const [docs, actas, vallas, correos, notif] = await Promise.all([
        leerDocumentos([clave]), hashJSON('adm:actas'), hashJSON('adm:vallas'),
        hashJSON('adm:correos:ultimo'), listaJSON('adm:notificaciones', 200)
      ]);
      const r = resumenProyecto(p, { ...ctx, documentos: docs[clave] });
      return {
        hoy: ctx.hoy,
        resumen: { ...r, maximaLegal: maximaLegal(p, ctx.config) },
        excel: filaLegible(p),
        acta: actas[clave] || null,
        valla: vallas[clave] || null,
        correosEnviados: Object.fromEntries(Object.entries(correos).filter(([k]) => k.startsWith(`${clave}|`))),
        documentosSubidosPorCliente: notif.filter(n => normalizarRadicado(n.radicado) === clave)
      };
    }
  },
  {
    name: 'historial_proyecto',
    description: 'Historial completo de un radicado: línea de tiempo con todas las fechas del trámite (radicación, LDF, cada revisión con su responsable, acta, respuesta, pagos, licencia) y el texto completo de la bitácora del proyecto en SharePoint, donde los profesionales anotan cada revisión y sus observaciones.',
    inputSchema: { type: 'object', properties: { radicado: { type: 'string', description: 'Número de radicado, p. ej. 260383' } }, required: ['radicado'] },
    async run(a = {}) {
      const rad = normalizarRadicado(a.radicado);
      const { proyectos } = await leerProyectos({ incluirPrivados: true });
      const p = proyectos.find(x => normalizarRadicado(x.radicado) === rad) || proyectos.find(x => normalizarRadicado(x.radicado).endsWith(rad));
      let bitacora = null, errorBitacora;
      try { bitacora = await leerBitacora(p ? p.radicado : rad, { conHtml: false }); } catch (e) { errorBitacora = e.message; }
      return {
        radicado: p ? String(p.radicado).trim() : a.radicado,
        estado: p ? (ETIQUETAS_ESTADO[estadoDe(p)] || estadoDe(p)) : null,
        lineaDeTiempo: p ? lineaDeTiempo(p) : [],
        bitacora: bitacora ? { ...bitacora, texto: String(bitacora.texto).slice(0, 60000) } : null,
        ...(errorBitacora ? { errorBitacora } : {}),
        ...(!p ? { nota: 'El radicado no está en el Excel Seguimiento Proyectos (filas actuales); se buscó solo la bitácora.' } : {})
      };
    }
  },
  {
    name: 'notificaciones_actos',
    description: 'Estado de la notificación de licencias y resoluciones (desistimiento, negación) expedidas: pendientes de citación (5 días hábiles desde la expedición), esperando notificación personal (5 días desde la citación), pendientes de notificación por aviso, avisos sin constancia de entrega y notificados.',
    inputSchema: { type: 'object', properties: { incluirNotificados: { type: 'boolean', description: 'Incluir los ya notificados (por defecto no)' } } },
    async run(a = {}) {
      const ctx = await cargar();
      const lista = ctx.excel.proyectos.map(p => ({ p, n: notificacionDe(p, ctx.config, ctx.hoy) }))
        .filter(x => x.n && (a.incluirNotificados || !x.n.terminado))
        .map(({ p, n }) => ({ radicado: String(p.radicado).trim(), solicitante: String(p.solicitante || '').trim(), telefono: String(p.telefono || '').trim(), correo: String(p.correo || '').trim(), ...n }));
      const conteo = {};
      for (const x of lista) conteo[x.estadoLabel] = (conteo[x.estadoLabel] || 0) + 1;
      return { hoy: ctx.hoy, desde: ctx.config.notifDesde, conteo, expedientes: lista };
    }
  },
  {
    name: 'resolucion_repositorio',
    description: 'Verifica una resolución publicada en el Repositorio Documental de la Curaduría por su código de verificación (el que va bajo el QR, p. ej. P203N0): si se puede descargar, su nombre de archivo y tamaño, y el enlace.',
    inputSchema: { type: 'object', properties: { codigo: { type: 'string', description: 'Código de verificación, p. ej. P203N0, o enlace http://repositoriodocumental.com/v/…' } }, required: ['codigo'] },
    async run(a = {}) {
      try {
        const r = await descargarResolucion(a.codigo);
        return { ok: true, codigo: r.codigo, nombre: r.nombre, tamanoMB: +(r.buffer.length / 1048576).toFixed(2), enlace: `http://repositoriodocumental.com/v/${r.codigo}`, origenPdf: r.origen };
      } catch (e) { return { ok: false, error: e.message, titulo: e.titulo, enlacesProbados: e.enlaces }; }
    }
  },
  {
    name: 'vencimientos',
    description: 'Plazos de los clientes (requisitos de LDF 30 días, valla 5 días, respuesta al acta 30+15 días, pagos 30 días) vencidos o que vencen dentro de N días hábiles, ordenados por fecha, en días hábiles de Colombia.',
    inputSchema: {
      type: 'object',
      properties: {
        dias: { type: 'number', description: 'Ventana en días hábiles hacia adelante (por defecto 10)' },
        tipo: { type: 'string', enum: ['ldf', 'valla', 'acta', 'pagos'], description: 'Solo un tipo de plazo' },
        incluirVencidos: { type: 'boolean', description: 'Incluir los ya vencidos (por defecto sí)' }
      }
    },
    async run(a = {}) {
      const ctx = await cargar();
      const dias = Number.isFinite(Number(a.dias)) ? Number(a.dias) : 10;
      const lista = [];
      for (const p of ctx.excel.proyectos) {
        for (const v of resumenProyecto(p, ctx).vencimientos) {
          if (a.tipo && v.tipo !== a.tipo) continue;
          if (v.diasRestantes > dias) continue;
          if (v.diasRestantes < 0 && a.incluirVencidos === false) continue;
          lista.push({
            radicado: String(p.radicado).trim(), solicitante: String(p.solicitante || '').trim(),
            correo: String(p.correo || '').trim(), telefono: String(p.telefono || '').trim(),
            plazo: v.etiqueta, desde: v.desde, limite: v.limite, diasHabilesRestantes: v.diasRestantes,
            ...(v.tipo === 'acta' ? { conAmpliacion: v.ampliacion } : {})
          });
        }
      }
      lista.sort((x, y) => String(x.limite).localeCompare(String(y.limite)));
      return { hoy: ctx.hoy, total: lista.length, plazos: lista };
    }
  },
  {
    name: 'tiempos_de_revision',
    description: 'Tiempos de trámite en días hábiles para proyectos radicados en un periodo: radicación→LDF, LDF→primera revisión arquitectónica y estructural, notificación del acta→respuesta, y radicación→licencia. Sirve para informes de productividad por revisor.',
    inputSchema: {
      type: 'object',
      properties: {
        radicadoDesde: { type: 'string', description: 'AAAA-MM-DD (por defecto, hace 6 meses)' },
        radicadoHasta: { type: 'string', description: 'AAAA-MM-DD (por defecto, hoy)' }
      }
    },
    async run(a = {}) {
      const ctx = await cargar();
      const hasta = a.radicadoHasta || ctx.hoy;
      const d = new Date(`${ctx.hoy}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 6);
      const desde = a.radicadoDesde || d.toISOString().slice(0, 10);
      const entre = (x, y) => { const f1 = fechaExcel(x), f2 = fechaExcel(y); return f1 && f2 && f2 >= f1 ? habilesEntre(f1, f2) : null; };
      const filas = ctx.excel.proyectos.filter(p => { const r = fechaExcel(p.fechaRadicacion); return r && r >= desde && r <= hasta; })
        .map(p => ({
          radicado: String(p.radicado).trim(), estado: ETIQUETAS_ESTADO[estadoDe(p)] || estadoDe(p),
          arquitecto: String(p.nombreArquitecto || '').trim().toUpperCase(), ingeniero: String(p.nombreIngeniero || '').trim().toUpperCase(),
          radicacionALdf: entre(p.fechaRadicacion, p.fechaLegal),
          ldfAPrimeraRevArq: entre(p.fechaLegal, p.fechaPrimeraRevArq),
          ldfAPrimeraRevEstr: entre(p.fechaLegal, p.fechaPrimeraRevIng),
          actaARespuesta: entre(p.actaObservaciones, p.fechaRespuestaActa),
          radicacionALicencia: entre(p.fechaRadicacion, p.fechaLicencia),
          revisionesArq: p.numRevisionesArq || null, revisionesEstr: p.numRevisionesIng || null
        }));
      const prom = (k) => { const v = filas.map(f => f[k]).filter(x => x !== null && x <= 400); return v.length ? { promedio: +(v.reduce((s, x) => s + x, 0) / v.length).toFixed(1), casos: v.length } : null; };
      return {
        periodo: { desde, hasta }, proyectos: filas.length,
        promedios: Object.fromEntries(['radicacionALdf', 'ldfAPrimeraRevArq', 'ldfAPrimeraRevEstr', 'actaARespuesta', 'radicacionALicencia'].map(k => [k, prom(k)])),
        nota: 'Días hábiles. Se excluyen del promedio valores mayores a 400 (datos atípicos del Excel).',
        detalle: filas
      };
    }
  },
  {
    name: 'informe_productividad',
    description: 'Productividad de cada arquitecto e ingeniero revisor en un periodo: proyectos asignados, revisiones hechas (1ª, 2ª, 3ª y final), días hábiles promedio de asignación a primera revisión, licencias expedidas en que participó, y su carga actual (proyectos activos y cuántos esperan su revisión, con el más antiguo). Úsala para informes de productividad del equipo técnico.',
    inputSchema: {
      type: 'object',
      properties: {
        desde: { type: 'string', description: 'AAAA-MM-DD (por defecto, primer día del mes actual)' },
        hasta: { type: 'string', description: 'AAAA-MM-DD (por defecto, hoy)' },
        revisor: { type: 'string', description: 'Iniciales para ver solo a uno, p. ej. "LAA"' }
      }
    },
    async run(a = {}) {
      const ctx = await cargar();
      const desde = a.desde || `${ctx.hoy.slice(0, 8)}01`, hasta = a.hasta || ctx.hoy;
      const enPeriodo = (v) => { const f = fechaExcel(v); return Boolean(f && f >= desde && f <= hasta); };
      const habiles = (x, y) => { const f1 = fechaExcel(x), f2 = fechaExcel(y); return f1 && f2 && f2 >= f1 ? habilesEntre(f1, f2) : null; };
      const ini = (v) => { const k = String(v || '').trim().toUpperCase(); return !k || k === '/' ? '' : k; };
      const roles = [
        { rol: 'Arquitecto', campo: 'nombreArquitecto', asignacion: 'fechaAsignacionArq', primera: 'fechaPrimeraRevArq',
          otras: ['fechaSegundaRevArq', 'fechaTerceraRevArq', 'fechaRevFinalArq'], etapa: 'REV_ARQ' },
        { rol: 'Ingeniero', campo: 'nombreIngeniero', asignacion: 'fechaIngresoIng', primera: 'fechaPrimeraRevIng',
          otras: ['fechaSegundaRevEstr', 'fechaTerceraRevEstr'], etapa: 'REV_ESTR' }
      ];
      const por = {};
      for (const p of ctx.excel.proyectos) {
        const est = estadoDe(p);
        for (const r of roles) {
          const k = ini(p[r.campo]);
          if (!k || (a.revisor && k !== String(a.revisor).trim().toUpperCase())) continue;
          const x = por[k] ||= {
            iniciales: k, nombre: REVISORES[k] || k, rol: r.rol, asignadosEnPeriodo: 0, primerasRevisiones: 0,
            revisionesPosteriores: 0, revisionesTotales: 0, diasAsignacionAPrimera: [], licenciasExpedidas: 0,
            activos: 0, esperandoSuRevision: 0, masAntiguoSinPrimeraRevision: null
          };
          if (enPeriodo(p[r.asignacion])) x.asignadosEnPeriodo++;
          if (enPeriodo(p[r.primera])) {
            x.primerasRevisiones++;
            const d = habiles(p[r.asignacion], p[r.primera]);
            if (d !== null && d <= 200) x.diasAsignacionAPrimera.push(d);
          }
          x.revisionesPosteriores += r.otras.filter(c => enPeriodo(p[c])).length;
          if (est === 'EXPEDIDO' && enPeriodo(p.fechaLicencia)) x.licenciasExpedidas++;
          if (!ESTADOS_FINALES.includes(est)) {
            x.activos++;
            if (est === r.etapa) x.esperandoSuRevision++;
            const asig = fechaExcel(p[r.asignacion]);
            if (asig && !fechaExcel(p[r.primera]) && est !== 'PENDIENTE_LDF') {
              const dias = habilesEntre(asig, ctx.hoy);
              if (dias <= 200 && (!x.masAntiguoSinPrimeraRevision || dias > x.masAntiguoSinPrimeraRevision.diasHabiles)) {
                x.masAntiguoSinPrimeraRevision = { radicado: String(p.radicado).trim(), asignado: asig, diasHabiles: dias };
              }
            }
          }
        }
      }
      const lista = Object.values(por).map(x => {
        const d = x.diasAsignacionAPrimera;
        const { diasAsignacionAPrimera, ...resto } = x;
        return { ...resto, revisionesTotales: x.primerasRevisiones + x.revisionesPosteriores,
          promedioDiasHabilesAsignacionAPrimeraRevision: d.length ? +(d.reduce((s2, v) => s2 + v, 0) / d.length).toFixed(1) : null };
      }).sort((x, y) => x.rol.localeCompare(y.rol) || y.revisionesTotales - x.revisionesTotales);
      return {
        periodo: { desde, hasta }, hoy: ctx.hoy, revisores: lista,
        notas: 'Días hábiles de Colombia. "Revisiones posteriores" son 2ª, 3ª y revisión final registradas en el periodo. Las fechas salen del Excel Seguimiento Proyectos; si una fecha no se registró, no se cuenta.'
      };
    }
  },
  {
    name: 'preparar_whatsapp',
    description: 'Prepara el envío de un informe por WhatsApp. Publica el informe completo como página web privada (enlace difícil de adivinar, vence en 90 días) y devuelve, para cada destinatario, un enlace de WhatsApp con el mensaje ya escrito y el enlace al informe. El usuario toca el enlace y envía desde su propio WhatsApp. Los destinatarios se pueden dar por nombre o grupo sin teléfono: "papá"/"curador", iniciales (LAA, DMUM…), nombre ("Diana"), "arquitectos", "ingenieros", "técnicos" o "todos"; los números salen del directorio guardado (herramienta contactos). Antes de llamarla, muestra el informe al usuario y confirma a quién va. El contenido admite **negrilla**, títulos con ##, listas con "- " y tablas en formato | col | col |.',
    inputSchema: {
      type: 'object',
      properties: {
        titulo: { type: 'string', description: 'Título del informe' },
        contenido: { type: 'string', description: 'Informe completo en texto (markdown sencillo)' },
        mensaje: { type: 'string', description: 'Texto corto del WhatsApp (sin el enlace; se agrega solo)' },
        destinatarios: {
          type: 'array',
          items: { type: 'object', properties: { nombre: { type: 'string', description: 'Nombre, iniciales o grupo (papá, arquitectos, ingenieros, técnicos, todos)' }, telefono: { type: 'string', description: 'Opcional si la persona está en el directorio. Celular de 10 dígitos o con indicativo' } } }
        }
      },
      required: ['titulo', 'contenido', 'destinatarios']
    },
    async run(a = {}) {
      const id = crypto.randomBytes(12).toString('base64url');
      await redisSet(id, { titulo: String(a.titulo).slice(0, 200), contenido: String(a.contenido).slice(0, 100000), creado: new Date().toISOString() });
      const url = `https://curadur-a-dashboard.vercel.app/informe/${id}`;
      const lista = [], sinNumero = [];
      for (const d of a.destinatarios || []) {
        if (d.telefono) { lista.push(d); continue; }
        const encontrados = resolverContactos(d.nombre);
        if (!encontrados.length) { sinNumero.push(`${d.nombre} (no está en el directorio)`); continue; }
        for (const c of encontrados) {
          if (!c.telefono) sinNumero.push(`${c.nombre} (sin celular guardado)`);
          else if (!lista.some(x => x.nombre === c.nombre)) lista.push({ nombre: c.nombre, telefono: c.telefono });
        }
      }
      const enlaces = lista.map(d => {
        let tel = String(d.telefono || '').replace(/\D/g, '');
        if (tel.length === 10) tel = `57${tel}`;
        const saludo = d.nombre ? `Hola ${String(d.nombre).split(' ')[0]}, ` : '';
        const texto = `${saludo}${a.mensaje || `te comparto el informe: ${a.titulo}.`}\n\n${url}`;
        return { nombre: d.nombre || '', telefono: tel, valido: tel.length >= 11, whatsapp: `https://wa.me/${tel}?text=${encodeURIComponent(texto)}` };
      });
      return { informe: url, enlaces, sinNumero, instruccion: 'Muestra al usuario cada enlace de WhatsApp como enlace para tocar, con el nombre del destinatario.' };
    }
  },
  {
    name: 'contactos',
    description: 'Directorio para enviar informes por WhatsApp: el curador (papá de Juan) y los arquitectos e ingenieros revisores, con iniciales y celular.',
    inputSchema: { type: 'object', properties: {} },
    async run() { return { contactos: CONTACTOS.map(({ claves, ...c }) => c) }; }
  },
  {
    name: 'actividad_administrativa',
    description: 'Actividad reciente del módulo Administrativo: documentos que subieron los clientes por el portal, recordatorios automáticos enviados o simulados, último correo enviado por radicado y tipo, y posibles desistimientos con su estado.',
    inputSchema: { type: 'object', properties: { cantidad: { type: 'number', description: 'Cuántos registros recientes de cada lista (por defecto 50)' } } },
    async run(a = {}) {
      const n = Math.min(300, Math.max(1, Number(a.cantidad) || 50));
      const [notif, log, correos, desist] = await Promise.all([
        listaJSON('adm:notificaciones', n), listaJSON('adm:recordatorios:log', n),
        hashJSON('adm:correos:ultimo'), leerDesistimientos()
      ]);
      const ultimos = Object.entries(correos).map(([k, v]) => ({ clave: k, ...v }))
        .sort((x, y) => String(y.fecha || '').localeCompare(String(x.fecha || ''))).slice(0, n);
      return { documentosSubidosPorClientes: notif, recordatorios: log, correosEnviados: ultimos, desistimientos: desist };
    }
  },
  {
    name: 'finanzas',
    description: 'Módulo Ingresos y Finanzas de la Curaduría: datos registrados por mes (ingresos, gastos y demás campos del informe para la Junta) y la configuración. Sin parámetro devuelve todos los meses.',
    inputSchema: { type: 'object', properties: { mes: { type: 'string', description: 'AAAA-MM para un solo mes' } } },
    async run(a = {}) {
      let meses = ((await redis(['SMEMBERS', 'finanzas:meses'])) || []).filter(m => /^\d{4}-\d{2}$/.test(m)).sort();
      if (a.mes) meses = meses.filter(m => m === a.mes);
      const valores = meses.length ? await redis(['MGET', ...meses.map(m => `finanzas:mes:${m}`)]) : [];
      const datos = {};
      meses.forEach((m, i) => { try { datos[m] = JSON.parse(valores[i]); } catch { /* ignorar */ } });
      return { meses: datos, config: await leerJSON('finanzas:config', null) };
    }
  },
  {
    name: 'expensas_proyectos',
    description: 'CONFIDENCIAL (solo Juan y el Curador; no incluir en informes para técnicos): expensas de cada proyecto (cargo variable CV, fijo CF y único CU), separadas en estratégicos (CV de 5 millones o más) y no estratégicos, con su estado actual, el pronóstico de ingresos según los que están en Pagos (solo CV) y las expensas liquidadas por mes.',
    inputSchema: { type: 'object', properties: {} },
    async run() {
      const [expensas, ctx] = await Promise.all([leerExpensas(), cargar()]);
      return cruzarExpensas(expensas, ctx.excel.proyectos, ctx.config, ctx.hoy);
    }
  },
  {
    name: 'guardar_expensas',
    description: 'Guarda las expensas del Excel que entrega Juan (de uno o varios meses). Enviar TODAS las filas con el radicado escrito como en la plataforma (p. ej. 260381) y los valores en pesos. Devuelve la lista de radicados estratégicos (CV de 5 millones o más, sin valores) para pasarla a seguimiento. Volver a enviar un radicado reemplaza sus valores. Usar solo cuando Juan entregue el archivo.',
    escribe: true,
    inputSchema: {
      type: 'object',
      required: ['filas'],
      properties: {
        mes: { type: 'string', description: 'AAAA-MM, solo si todo el Excel es de un mismo mes. Si se omite, el mes sale de la fecha de radicación en seguimiento' },
        filas: {
          type: 'array',
          items: {
            type: 'object',
            required: ['radicado', 'cv', 'cf'],
            properties: { radicado: { type: 'string' }, cv: { type: 'number', description: 'Cargo variable en pesos' }, cf: { type: 'number', description: 'Cargo fijo en pesos' }, cu: { type: 'number', description: 'Cargo único en pesos' }, tramite: { type: 'string', description: 'Tipo de trámite' } }
          }
        }
      }
    },
    async run(a = {}) {
      const ctx = await cargar();
      const r = await guardarExpensas(a.mes, a.filas);
      const existentes = new Set(ctx.excel.proyectos.map(p => normalizarRadicado(p.radicado)));
      return { ...r, noEstanEnSeguimiento: r.estrategicos.filter(x => !existentes.has(x)) };
    }
  },
  {
    name: 'configuracion_y_columnas',
    description: 'Reglas de plazos configuradas (días de LDF, valla, acta, ampliación, pagos, máxima legal, avisos) y qué columna del Excel "Seguimiento Proyectos" corresponde a cada campo. Útil para explicar de dónde sale cada dato.',
    inputSchema: { type: 'object', properties: {} },
    async run() {
      const ctx = await cargar();
      return { config: ctx.config, columnas: ctx.excel.columnas, columnasNoEncontradas: ctx.excel.noEncontradas };
    }
  }
];

// ---------- JSON-RPC ----------

async function atender(m) {
  const { id, method, params = {} } = m || {};
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  const err = (code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
  if (id === undefined || id === null) return null; // notificación

  if (method === 'initialize') {
    const pedida = params.protocolVersion;
    return ok({
      protocolVersion: VERSIONES.includes(pedida) ? pedida : VERSIONES[0],
      capabilities: { tools: {} },
      serverInfo: SERVIDOR,
      instructions: 'Datos de la Curaduría Urbana N.° 2 de Pereira (licencias urbanísticas). Fuente: Excel "Seguimiento Proyectos" en SharePoint y el módulo Administrativo. Los plazos se cuentan en días hábiles de Colombia. Empieza por resumen_general para informes generales y usa proyecto para un radicado puntual. No modifica el Excel. Para compartir un informe por WhatsApp usa preparar_whatsapp después de que el usuario apruebe el texto y los destinatarios.'
    });
  }
  if (method === 'ping') return ok({});
  if (method === 'tools/list') {
    return ok({ tools: HERRAMIENTAS.map(({ name, description, inputSchema, escribe }) => ({ name, description, inputSchema, annotations: { readOnlyHint: name !== 'preparar_whatsapp' && !escribe } })) });
  }
  if (method === 'tools/call') {
    const h = HERRAMIENTAS.find(x => x.name === params.name);
    if (!h) return err(-32602, `Herramienta desconocida: ${params.name}`);
    try {
      const r = await h.run(params.arguments || {});
      return ok({ content: [{ type: 'text', text: JSON.stringify(r) }], isError: Boolean(r && r.error) });
    } catch (e) {
      console.error('mcp', params.name, e.stack || e.message);
      return ok({ content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true });
    }
  }
  if (method === 'resources/list') return ok({ resources: [] });
  if (method === 'prompts/list') return ok({ prompts: [] });
  return err(-32601, `Método no soportado: ${method}`);
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();

  if (!tokenValido(req.query?.token)) return res.status(401).json({ error: 'No autorizado' });

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Use POST (MCP Streamable HTTP)' });
  }

  let cuerpo;
  try { cuerpo = typeof req.body === 'string' ? JSON.parse(req.body || 'null') : req.body; }
  catch { return res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido' } }); }

  if (Array.isArray(cuerpo)) {
    const respuestas = (await Promise.all(cuerpo.map(atender))).filter(Boolean);
    return respuestas.length ? res.status(200).json(respuestas) : res.status(202).end();
  }
  const r = await atender(cuerpo);
  return r ? res.status(200).json(r) : res.status(202).end();
}
