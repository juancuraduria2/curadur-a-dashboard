import { verificarToken, puedeAdministrativo } from './_lib/auth.js';
import { leerProyectos, tokenGraph } from './_lib/excel.js';
import { redis } from './_lib/redis.js';
import { aTextoCorto, esHabil, hoyBogota } from './_lib/fechas.js';
import {
  columnasDisponiblesDe, estadoDe, ESTADOS_FINALES, etapaCliente, leerConfig,
  normalizarRadicado, vencimientosDe
} from './_lib/tramite.js';

// ============================================
// RECORDATORIOS AUTOMÁTICOS A CLIENTES
// ============================================
// Lo ejecuta Vercel Cron todos los días (vercel.json) a las 7:00 a. m. de Pereira.
// También se puede ejecutar a mano desde el módulo Administrativo.
//
// Envía un correo cuando a un vencimiento (valla, pagos, respuesta al acta)
// le faltan exactamente los días hábiles configurados (p. ej. 10, 5, 2 y 0).
// Cada aviso se envía una sola vez (queda marcado en Redis).
//
// Seguridad:
//  - Cron: encabezado Authorization: Bearer CRON_SECRET (lo agrega Vercel).
//  - Manual: token de sesión de un usuario admin o control.
//
// Además avisa al cliente cuando su proyecto cambia de etapa (pasa a revisión
// técnica, se notifica el acta, queda viable para pagos o se expide la licencia).
// El estado de cada radicado se guarda en Redis (adm:etapas) solo en la
// ejecución del cron; la primera vez solo se registra, sin enviar.
//
// Correo: Microsoft Graph sendMail desde el buzón MAIL_SENDER.
// Requiere el permiso de aplicación Mail.Send en la app de Azure.
// Mientras "envioActivo" esté apagado o falte MAIL_SENDER, todo es SIMULACIÓN.

const CLAVE_LOG = 'adm:recordatorios:log';
const CLAVE_ETAPAS = 'adm:etapas';
const ETAPAS_AVISABLES = ['REV_ARQ', 'REV_ESTR', 'ACTA_OBS', 'PAGOS', 'EXPEDIDO'];

const TEXTO_ETAPA = {
  REV_ARQ: 'Su solicitud quedó radicada en legal y debida forma y pasó a <strong>revisión técnica</strong>. Recuerde que tiene 5 días hábiles para aportar la fotografía de la valla.',
  REV_ESTR: 'Su proyecto continúa en <strong>revisión técnica</strong>.',
  ACTA_OBS: 'Se expidió el <strong>acta de observaciones</strong> de su proyecto. Tiene 30 días hábiles desde la notificación para dar respuesta, y puede solicitar una ampliación de 15 días hábiles.',
  PAGOS: 'Su proyecto fue declarado <strong>viable</strong>. El siguiente paso es aportar los pagos de impuestos, expensas y demás obligaciones dentro del plazo.',
  EXPEDIDO: 'Su <strong>licencia fue expedida</strong>. Comuníquese con la Curaduría para coordinar la entrega.'
};

function plantillaEtapa({ p, estado }) {
  const nombre = escapar(String(p.solicitante || '').trim() || 'Señor(a) solicitante');
  return `<!DOCTYPE html><html><body style="margin:0;background:#f5f5f5;font-family:Segoe UI,Arial,sans-serif;color:#333">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;padding:24px 0"><tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:10px;overflow:hidden;max-width:560px">
<tr><td style="background:#c62828;color:#fff;padding:20px 28px;font-size:18px;font-weight:600">Curaduría Urbana N.° 2 de Pereira</td></tr>
<tr><td style="padding:28px">
<p style="margin:0 0 16px">${nombre}:</p>
<p style="margin:0 0 16px">Le informamos que su proyecto con radicado <strong>${escapar(p.radicado)}</strong> avanzó de etapa.</p>
<p style="margin:0 0 24px">${TEXTO_ETAPA[estado]}</p>
<p style="margin:0 0 24px"><a href="${PORTAL_URL}" style="background:#c62828;color:#fff;text-decoration:none;padding:12px 22px;border-radius:6px;display:inline-block">Consultar mi proyecto</a></p>
<p style="margin:0;font-size:13px;color:#777">Ingrese con su número de radicado y la cédula o NIT del solicitante.</p>
</td></tr>
<tr><td style="background:#fafafa;padding:16px 28px;font-size:12px;color:#888">Este es un mensaje automático informativo; no reemplaza las notificaciones oficiales del trámite.</td></tr>
</table></td></tr></table></body></html>`;
}
const claveEnviado = (rad, tipo, limite, dias) => `adm:rec:enviado:${normalizarRadicado(rad)}:${tipo}:${limite}:${dias}`;
const correoValido = (c) => /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(c);
const PORTAL_URL = process.env.PORTAL_URL || 'https://curadur-a-dashboard.vercel.app/consulta';

const escapar = (s) => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function textoPlazo(dias) {
  if (dias === 0) return 'vence <strong>hoy</strong>';
  if (dias === 1) return 'vence <strong>mañana</strong> (1 día hábil)';
  return `vence en <strong>${dias} días hábiles</strong>`;
}

const INSTRUCCIONES = {
  ldf: 'Recuerde completar los requisitos pendientes de su solicitud para que quede radicada en legal y debida forma. Si el plazo vence sin completarlos, la solicitud puede entenderse desistida. En la consulta de su proyecto puede ver exactamente qué documentos faltan.',
  valla: 'Su solicitud ya quedó radicada en legal y debida forma. Recuerde aportar la fotografía de la valla instalada en el predio, como lo exige el Decreto 1077 de 2015. Si no se aporta a tiempo, el trámite puede verse afectado.',
  pagos: 'Recuerde aportar los soportes de pago de impuestos, expensas y demás obligaciones para que podamos expedir su licencia. Si el plazo vence sin el aporte, la solicitud puede entenderse desistida.',
  acta: 'Recuerde radicar la respuesta al acta de observaciones con las correcciones solicitadas. Si necesita más tiempo, puede solicitar una ampliación de 15 días hábiles antes del vencimiento. Si el plazo vence sin respuesta, la solicitud puede entenderse desistida.'
};

function plantillaCorreo({ p, v }) {
  const nombre = escapar(String(p.solicitante || '').trim() || 'Señor(a) solicitante');
  return `<!DOCTYPE html><html><body style="margin:0;background:#f5f5f5;font-family:Segoe UI,Arial,sans-serif;color:#333">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;padding:24px 0"><tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:10px;overflow:hidden;max-width:560px">
<tr><td style="background:#c62828;color:#fff;padding:20px 28px;font-size:18px;font-weight:600">Curaduría Urbana N.° 2 de Pereira</td></tr>
<tr><td style="padding:28px">
<p style="margin:0 0 16px">${nombre}:</p>
<p style="margin:0 0 16px">Le recordamos que el plazo para <strong>${escapar(v.etiqueta.charAt(0).toLowerCase() + v.etiqueta.slice(1))}</strong> del radicado <strong>${escapar(p.radicado)}</strong> ${textoPlazo(v.diasRestantes)}: <strong>${aTextoCorto(v.limite)}</strong>.</p>
<p style="margin:0 0 20px">${INSTRUCCIONES[v.tipo]}</p>
<p style="margin:0 0 24px"><a href="${PORTAL_URL}" style="background:#c62828;color:#fff;text-decoration:none;padding:12px 22px;border-radius:6px;display:inline-block">Consultar mi proyecto</a></p>
<p style="margin:0;font-size:13px;color:#777">En la consulta puede ver la etapa de su trámite y los documentos pendientes, con su número de radicado y la cédula o NIT del solicitante.</p>
</td></tr>
<tr><td style="background:#fafafa;padding:16px 28px;font-size:12px;color:#888">Este es un mensaje automático. Si ya realizó el aporte, por favor ignore este correo.</td></tr>
</table></td></tr></table></body></html>`;
}

async function enviarCorreo({ para, copiaA, asunto, html }) {
  const token = await tokenGraph();
  const r = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(process.env.MAIL_SENDER)}/sendMail`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        subject: asunto,
        body: { contentType: 'HTML', content: html },
        toRecipients: [{ emailAddress: { address: para } }],
        bccRecipients: copiaA ? [{ emailAddress: { address: copiaA } }] : []
      },
      saveToSentItems: true
    })
  });
  if (!r.ok) {
    let detalle = '';
    try { detalle = (await r.json())?.error?.message || ''; } catch { /* sin cuerpo */ }
    throw new Error(`Graph ${r.status} ${detalle}`.trim());
  }
}

function autorizado(req) {
  const secreto = process.env.CRON_SECRET;
  if (secreto && req.headers.authorization === `Bearer ${secreto}`) return { ok: true, origen: 'cron' };
  const auth = verificarToken(req);
  if (auth.ok && puedeAdministrativo(auth.usuario)) return { ok: true, origen: 'manual', usuario: auth.usuario };
  return { ok: false };
}

export default async (req, res) => {
  const acceso = autorizado(req);
  if (!acceso.ok) return res.status(401).json({ success: false, error: 'No autorizado' });

  try {
    const hoy = hoyBogota();
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const pidioSimulacion = acceso.origen === 'manual' && body.simular !== false;

    // El cron no envía en fines de semana ni festivos (los días hábiles no cambian)
    if (acceso.origen === 'cron' && !esHabil(hoy)) {
      return res.status(200).json({ success: true, omitido: 'Día no hábil', hoy });
    }

    const [excel, config] = await Promise.all([leerProyectos({ incluirPrivados: true }), leerConfig()]);
    const columnasDisponibles = columnasDisponiblesDe(excel.noEncontradas);
    const envioReal = config.envioActivo && Boolean(process.env.MAIL_SENDER) && !pidioSimulacion;

    const resultados = [];
    for (const p of excel.proyectos) {
      if (ESTADOS_FINALES.includes(estadoDe(p))) continue;
      for (const v of vencimientosDe(p, config, columnasDisponibles, hoy)) {
        if (!(config.avisos[v.tipo] || []).includes(v.diasRestantes)) continue;

        const correo = String(p.correo || '').trim().split(/[;,\s]+/)[0] || '';
        const base = {
          fecha: new Date().toISOString(), radicado: String(p.radicado).trim(), solicitante: String(p.solicitante || '').trim(),
          tipo: v.tipo, limite: v.limite, diasRestantes: v.diasRestantes, correo, canal: 'correo'
        };

        if (!correoValido(correo)) { resultados.push({ ...base, resultado: 'sin_correo' }); continue; }

        const clave = claveEnviado(p.radicado, v.tipo, v.limite, v.diasRestantes);
        if (await redis(['EXISTS', clave])) continue; // ya se envió este aviso

        if (!envioReal) { resultados.push({ ...base, resultado: 'simulado' }); continue; }

        try {
          await enviarCorreo({
            para: correo,
            copiaA: config.copiaA,
            asunto: `Recordatorio: ${v.etiqueta} — radicado ${base.radicado} (${aTextoCorto(v.limite)})`,
            html: plantillaCorreo({ p, v })
          });
          await redis(['SET', clave, '1', 'EX', 60 * 60 * 24 * 90]);
          resultados.push({ ...base, resultado: 'enviado' });
        } catch (e) {
          resultados.push({ ...base, resultado: 'error', detalle: e.message.slice(0, 200) });
        }
      }
    }

    // ---------- Avisos de cambio de etapa ----------
    const plano = (await redis(['HGETALL', CLAVE_ETAPAS])) || [];
    const previas = {};
    for (let i = 0; i < plano.length; i += 2) previas[plano[i]] = plano[i + 1];
    const primeraVez = plano.length === 0;
    const nuevas = [];

    for (const p of excel.proyectos) {
      const clave = normalizarRadicado(p.radicado);
      const estado = estadoDe(p);
      const anterior = previas[clave];
      if (anterior === estado) continue;
      nuevas.push(clave, estado);
      if (primeraVez || anterior === undefined || !config.avisosEtapa) continue;
      if (!ETAPAS_AVISABLES.includes(estado) || etapaCliente(anterior).paso === etapaCliente(estado).paso) continue;

      const correo = String(p.correo || '').trim().split(/[;,\s]+/)[0] || '';
      const base = {
        fecha: new Date().toISOString(), radicado: String(p.radicado).trim(), solicitante: String(p.solicitante || '').trim(),
        tipo: 'etapa', etapa: etapaCliente(estado).texto, limite: null, diasRestantes: null, correo, canal: 'correo'
      };
      if (!correoValido(correo)) { resultados.push({ ...base, resultado: 'sin_correo' }); continue; }
      if (!envioReal) { resultados.push({ ...base, resultado: 'simulado' }); continue; }
      try {
        await enviarCorreo({
          para: correo, copiaA: config.copiaA,
          asunto: `Su proyecto ${base.radicado} avanzó: ${etapaCliente(estado).texto}`,
          html: plantillaEtapa({ p, estado })
        });
        resultados.push({ ...base, resultado: 'enviado' });
      } catch (e) {
        resultados.push({ ...base, resultado: 'error', detalle: e.message.slice(0, 200) });
      }
    }
    // Solo el cron guarda las etapas (una simulación manual no debe "gastar" los avisos)
    if (acceso.origen === 'cron' && nuevas.length) {
      for (let i = 0; i < nuevas.length; i += 200) await redis(['HSET', CLAVE_ETAPAS, ...nuevas.slice(i, i + 200)]);
    }

    // Registro (los simulados manuales no ensucian el historial)
    const registrables = resultados.filter(r => r.resultado !== 'simulado' || acceso.origen === 'cron');
    for (const r of registrables) {
      await redis(['LPUSH', CLAVE_LOG, JSON.stringify({ ...r, origen: acceso.origen })]);
    }
    if (registrables.length) await redis(['LTRIM', CLAVE_LOG, 0, 999]);

    const cuenta = (k) => resultados.filter(r => r.resultado === k).length;
    return res.status(200).json({
      success: true,
      hoy,
      modo: envioReal ? 'envio' : 'simulacion',
      motivoSimulacion: envioReal ? null
        : pidioSimulacion ? 'Ejecución de prueba'
        : !process.env.MAIL_SENDER ? 'Falta configurar el buzón remitente (MAIL_SENDER)'
        : 'El envío automático está apagado en Configuración',
      columnasNoEncontradas: excel.noEncontradas,
      totales: { enviados: cuenta('enviado'), simulados: cuenta('simulado'), sinCorreo: cuenta('sin_correo'), errores: cuenta('error') },
      resultados
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};
