import { verificarToken } from './_lib/auth.js';
import { leerProyectos } from './_lib/excel.js';
import { asegurarCierre, leerCierres, leerCierre } from './_lib/cierre.js';
import { leerConfig, CONFIG_POR_DEFECTO, maximaLegal, aSerialExcel, limitePagoDe, limitesActaDe } from './_lib/tramite.js';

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
    const esAdmin = auth.usuario.rol === 'admin';
    // Proyectos guardados en el cierre de un año (?cierre=2026)
    if (req.query?.cierre) {
      if (!esAdmin) return res.status(403).json({ success: false, error: 'Acceso restringido' });
      const guardados = await leerCierre(req.query.cierre, 'proyectos');
      if (!guardados) return res.status(404).json({ success: false, error: 'Ese año aún no tiene cierre' });
      return res.status(200).json({ success: true, proyectos: guardados });
    }

    const { proyectos, columnas, noEncontradas } = await leerProyectos();
    // Cierre del año anterior: se guarda una sola vez y nunca debe impedir ver los datos
    let cierres = [];
    try {
      await asegurarCierre(proyectos);
      if (esAdmin) cierres = await leerCierres();
    } catch (e) { console.error('cierre anual', e.message); }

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
      p.maximaLegalMotivo = m.motivo || '';

      // Pagos (30 días hábiles desde BB) y acta (30 + 15) con el calendario de la Curaduría;
      // los valores originales del Excel quedan con sufijo "Excel"
      const limitePago = limitePagoDe(p, config);
      p.fechaLimitePagoExcel = p.fechaLimitePago;
      if (limitePago) p.fechaLimitePago = aSerialExcel(limitePago);
      const acta = limitesActaDe(p, config);
      p.actaFechaLimiteExcel = p.actaFechaLimite;
      p.actaFechaAmpliacionExcel = p.actaFechaAmpliacion;
      if (acta.base) p.actaFechaLimite = aSerialExcel(acta.base);
      p.actaFechaAmpliacion = acta.ampliacion ? aSerialExcel(acta.ampliacion) : '';
    }

    res.status(200).json({
      success: true,
      total: proyectos.length,
      proyectos,
      columnas,
      columnasNoEncontradas: noEncontradas,
      diasEspeciales,
      cierres,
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
