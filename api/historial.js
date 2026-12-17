import { verificarToken } from './_lib/auth.js';
import { leerProyectos } from './_lib/excel.js';
import { fechaExcel } from './_lib/fechas.js';
import { normalizarRadicado, estadoDe, ETIQUETAS_ESTADO } from './_lib/tramite.js';
import { lineaDeTiempo, leerBitacora } from './_lib/historial.js';

// GET /api/historial?radicado=260383 → datos, línea de tiempo y bitácora del proyecto
export default async function handler(req, res) {
  const auth = verificarToken(req);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error, reason: auth.reason });
  const rad = normalizarRadicado(req.query?.radicado);
  if (!rad || rad.length > 40) return res.status(400).json({ success: false, error: 'Radicado inválido' });
  try {
    const { proyectos } = await leerProyectos({ incluirPrivados: true });
    const p = proyectos.find(x => normalizarRadicado(x.radicado) === rad)
      || proyectos.find(x => normalizarRadicado(x.radicado).endsWith(rad));
    let bitacora = null, errorBitacora = '';
    try { bitacora = await leerBitacora(p ? p.radicado : rad); } catch (e) { errorBitacora = e.message; }
    return res.status(200).json({
      success: true,
      proyecto: p ? {
        radicado: String(p.radicado).trim(), solicitante: String(p.solicitante || '').trim(),
        direccion: String(p.direccion || '').trim(), modalidad: String(p.modalidad || '').trim(),
        uso: String(p.uso || '').trim(), descripcion: String(p.descripcion || '').trim(),
        matricula: String(p.matricula || '').trim(), estado: ETIQUETAS_ESTADO[estadoDe(p)] || estadoDe(p),
        fechaRadicacion: fechaExcel(p.fechaRadicacion)
      } : null,
      lineaDeTiempo: p ? lineaDeTiempo(p) : [],
      bitacora,
      errorBitacora
    });
  } catch (e) {
    console.error('historial', rad, e.stack || e.message);
    return res.status(500).json({ success: false, error: e.message });
  }
}
