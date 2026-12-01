import { verificarToken } from './_lib/auth.js';
import { leerProyectos } from './_lib/excel.js';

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

    res.status(200).json({
      success: true,
      total: proyectos.length,
      proyectos,
      columnas,
      columnasNoEncontradas: noEncontradas,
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
