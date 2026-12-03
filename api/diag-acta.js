// Diagnóstico temporal: genera un acta de prueba (sin datos reales) y dice si funcionó.
import { generarActa } from './_lib/acta.js';

export default async function handler(req, res) {
  try {
    const b = await generarActa({ radicado: '000000', fechaActa: '03 Diciembre 2026', fechaRadicacion: '01 Diciembre 2026', tratamiento: 'Señor:', solicitante: 'PRUEBA', identificacion: '1', telefono: '1', direccion: 'PRUEBA', modalidad: 'PRUEBA', matricula: '1', fichaCatastral: '1', revisorArq: 'DMUM', revisorEst: 'CERA', arquitectonicas: '1. Prueba', estructurales: '1. Prueba', fechaLimite: '01 ENERO 2027' });
    return res.status(200).json({ ok: true, bytes: b.length });
  } catch (e) {
    return res.status(200).json({ ok: false, error: e.stack || e.message });
  }
}
