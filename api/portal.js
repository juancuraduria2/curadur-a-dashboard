import { leerProyectos } from './_lib/excel.js';
import { redis } from './_lib/redis.js';
import { hoyBogota } from './_lib/fechas.js';
import {
  ETAPAS_CLIENTE, columnasDisponiblesDe, etapaCliente, leerConfig, leerDocumentos,
  normalizarRadicado, resumenProyecto, soloDigitos
} from './_lib/tramite.js';

// ============================================
// PORTAL DEL CLIENTE — API PÚBLICA
// ============================================
// POST /api/portal { radicado, documento }
// El cliente consulta su proyecto con el número de radicado y la cédula o
// NIT del solicitante. Solo devuelve información del propio trámite y
// nunca datos internos (nombres de revisores, notas internas, contacto).
//
// Protección: máximo 10 consultas fallidas por IP cada 15 minutos.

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

// Compara la cédula/NIT escrita con la del Excel (ignora puntos, guiones y dígito de verificación)
function documentoCoincide(escrito, enExcel) {
  const a = soloDigitos(escrito);
  const b = soloDigitos(enExcel);
  if (a.length < 5 || b.length < 5) return false;
  return a === b || a === b.slice(0, -1) || a.slice(0, -1) === b;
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
    const fallidos = Number(await redis(['GET', claveIp])) || 0;
    if (fallidos >= MAX_FALLIDOS) {
      return res.status(429).json({ success: false, error: 'Demasiados intentos. Intente de nuevo en 15 minutos.' });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const radicado = normalizarRadicado(body.radicado).slice(0, 40);
    const documento = String(body.documento || '').slice(0, 30);
    if (!radicado || soloDigitos(documento).length < 5) {
      return res.status(400).json({ success: false, error: 'Escriba el número de radicado y la cédula o NIT del solicitante.' });
    }

    const excel = await proyectosEnCache();
    const p = excel.proyectos.find(x => normalizarRadicado(x.radicado) === radicado);

    if (!p || !documentoCoincide(documento, p.documento)) {
      await redis(['INCR', claveIp]);
      await redis(['EXPIRE', claveIp, VENTANA_SEG]);
      return res.status(404).json({
        success: false,
        error: 'No encontramos un proyecto con ese radicado y documento. Verifique los datos o comuníquese con la Curaduría.'
      });
    }

    const hoy = hoyBogota();
    const [config, documentos] = await Promise.all([leerConfig(), leerDocumentos([p.radicado])]);
    const r = resumenProyecto(p, {
      config, hoy,
      columnasDisponibles: columnasDisponiblesDe(excel.noEncontradas),
      documentos: documentos[radicado]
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
        etapas: ETAPAS_CLIENTE,
        etapa,
        ldf: r.ldf ? {
          completada: Boolean(r.ldf.fin),
          fecha: r.ldf.fin,
          dias: r.ldf.dias,
          plazo: config.plazoLdfDias,
          limite: r.ldf.limite
        } : null,
        vencimientos: r.vencimientos,
        checklist: r.checklist,
        requisitos: r.documentos
          .filter(d => d.estado !== 'no_aplica')
          .map(d => ({ nombre: d.nombre, aportado: d.estado === 'recibido', fecha: d.recibido || null, nota: d.nota })),
        documentosActualizado: r.documentosActualizado
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'No pudimos consultar el proyecto en este momento. Intente más tarde.' });
  }
};
