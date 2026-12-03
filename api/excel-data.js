import { verificarToken } from './_lib/auth.js';
import { leerProyectos } from './_lib/excel.js';
import { leerConfig, CONFIG_POR_DEFECTO, maximaLegal, aSerialExcel } from './_lib/tramite.js';

// ============================================
// ENDPOINT DE DATOS DEL EXCEL (protegido)
// ============================================
// La lectura del Excel y la detección de columnas viven en api/_lib/excel.js

export default async (req, res) => {
  const auth = verificarToken(req);
  if (!auth.ok) {
    return res.status(auth.status).json({
      success: false,
      error: auth.error,
      reason: auth.reason
    });
  }

  try {
    const { proyectos, columnas, noEncontradas } = await leerProyectos();
    // Días especiales (sábados hábiles / días de descanso) para el cálculo de términos del dashboard
    let config = CONFIG_POR_DEFECTO;
    try { config = await leerConfig(); } catch { /* sin Redis: valores por defecto */ }
    const diasEspeciales = config.diasEspeciales;

    // Fecha máxima legal calculada aquí (45 días hábiles desde LDF, en pausa durante el
    // acta) con el calendario de la Curaduría. La del Excel queda en maximaLegalExcel.
    for (const p of proyectos) {
      const m = maximaLegal(p, config);
      p.maximaLegalExcel = p.maximaLegal;
      p.maximaLegal = m.fecha ? aSerialExcel(m.fecha) : '';
      p.maximaLegalPausada = m.pausada;
    }

    res.status(200).json({
      success: true,
      total: proyectos.length,
      proyectos,
      columnas,
      columnasNoEncontradas: noEncontradas,
      diasEspeciales,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
};
