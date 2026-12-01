import { olvidarTokenGraph, tokenGraph } from './excel.js';

// ============================================
// CORREO (Microsoft Graph sendMail)
// ============================================
// Cada área envía desde su buzón institucional:
//  - Legal y debida forma (Johana): ldf@curaduria2pereira.com.co
//  - Actas, pagos y avisos de etapa (Valentina): controldeterminos@curaduria2pereira.com.co
// Requiere el permiso de aplicación Mail.Send en la app de Azure (con consentimiento
// de administrador). Se recomienda limitarlo a estos buzones con una
// ApplicationAccessPolicy de Exchange Online.

export const REMITENTES = {
  ldf: 'ldf@curaduria2pereira.com.co',
  control: 'controldeterminos@curaduria2pereira.com.co'
};

// Qué buzón envía cada tipo de correo
export const remitenteDe = (tipo) =>
  ['faltantes', 'ldf', 'valla', 'recordatorio_ldf', 'recordatorio_valla'].includes(tipo) ? REMITENTES.ldf : REMITENTES.control;

export const MENSAJE_SIN_PERMISO = 'Microsoft todavía no autoriza a la plataforma para enviar correos (falta el permiso Mail.Send en Azure).';

export const PORTAL_URL = process.env.PORTAL_URL || 'https://curadur-a-dashboard.vercel.app/consulta';

export const escapar = (s) => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const correoValido = (c) => /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(String(c || ''));

export async function enviarCorreo(opciones, reintento = true) {
  const { de, para, copiaA, responderA, asunto, html, adjuntos = [] } = opciones;
  const token = await tokenGraph();
  const r = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(de)}/sendMail`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        subject: asunto,
        body: { contentType: 'HTML', content: html },
        toRecipients: [{ emailAddress: { address: para } }],
        bccRecipients: copiaA ? [{ emailAddress: { address: copiaA } }] : [],
        replyTo: responderA ? [{ emailAddress: { address: responderA } }] : [],
        attachments: adjuntos.map(a => ({
          '@odata.type': '#microsoft.graph.fileAttachment', name: a.nombre, contentType: a.tipo, contentBytes: a.base64
        }))
      },
      saveToSentItems: true
    })
  });
  if (!r.ok) {
    let detalle = '';
    let codigo = '';
    try { const e = (await r.json())?.error; detalle = e?.message || ''; codigo = e?.code || ''; } catch { /* sin cuerpo */ }
    if (r.status === 403 || codigo === 'ErrorAccessDenied' || /Access is denied|Authorization_RequestDenied/i.test(detalle)) {
      // Puede ser un token emitido antes de conceder Mail.Send: se pide uno nuevo una vez
      if (reintento) { olvidarTokenGraph(); return enviarCorreo(opciones, false); }
      const err = new Error(MENSAJE_SIN_PERMISO);
      err.sinPermiso = true;
      throw err;
    }
    throw new Error(`No se pudo enviar el correo (${r.status}). ${detalle}`.trim());
  }
}

// Convierte el texto que redacta (o revisa) el equipo en un correo con la
// imagen de la Curaduría. Todo se escapa: el texto nunca se trata como HTML.
// Líneas que empiezan con "•" o "-" se muestran como lista; los enlaces al portal se vuelven botón.
export function textoACorreo(texto) {
  const bloques = String(texto || '').replace(/\r/g, '').split(/\n{2,}/);
  const html = bloques.map(b => {
    const lineas = b.split('\n');
    if (lineas.every(l => /^\s*[•\-]\s+/.test(l))) {
      return `<ul style="margin:0 0 16px;padding-left:20px">${lineas.map(l => `<li style="margin:0 0 6px">${escapar(l.replace(/^\s*[•\-]\s+/, ''))}</li>`).join('')}</ul>`;
    }
    return `<p style="margin:0 0 16px">${lineas.map(escapar).join('<br>')}</p>`;
  }).join('').split(escapar(PORTAL_URL))
    .join(`<a href="${PORTAL_URL}" style="color:#c62828;font-weight:600">${escapar(PORTAL_URL)}</a>`);

  return `<!DOCTYPE html><html><body style="margin:0;background:#f5f5f5;font-family:Segoe UI,Arial,sans-serif;color:#333;font-size:15px;line-height:1.5">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;padding:24px 0"><tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:10px;overflow:hidden;max-width:600px">
<tr><td style="background:#c62828;color:#fff;padding:20px 28px;font-size:18px;font-weight:600">Curaduría Urbana N.° 2 de Pereira</td></tr>
<tr><td style="padding:28px">${html}
<p style="margin:8px 0 0"><a href="${PORTAL_URL}" style="background:#c62828;color:#fff;text-decoration:none;padding:12px 22px;border-radius:6px;display:inline-block">Consultar mi proyecto</a></p>
</td></tr>
<tr><td style="background:#fafafa;padding:16px 28px;font-size:12px;color:#888">Curaduría Urbana N.° 2 de Pereira · Puede responder este correo si tiene preguntas.</td></tr>
</table></td></tr></table></body></html>`;
}

// ============================================
// PLANTILLAS EDITABLES (correos que envían Johana y Valentina)
// ============================================
// Se guardan en Redis (adm:plantillas). Los campos entre llaves se reemplazan
// con los datos del radicado al abrir el correo.

export const CLAVE_PLANTILLAS = 'adm:plantillas';

export const CAMPOS_PLANTILLA = {
  faltantes: ['solicitante', 'radicado', 'faltantes', 'recibidos', 'total', 'fecha_limite', 'dias_restantes', 'portal', 'firma'],
  acta: ['solicitante', 'radicado', 'observaciones', 'fecha_limite', 'dias_restantes', 'portal', 'firma']
};

export const PLANTILLAS_POR_DEFECTO = {
  faltantes: {
    asunto: 'Documentos pendientes — radicado {radicado}',
    texto: `Señor(a) {solicitante}:

Revisamos la documentación de su solicitud con radicado {radicado}. Para radicarla en legal y debida forma y continuar con el trámite, hace falta aportar lo siguiente:

{faltantes}

Ya recibimos {recibidos} de {total} requisitos.

Tiene plazo hasta el {fecha_limite} ({dias_restantes} días hábiles) para completar los requisitos. Si el plazo vence sin completarlos, la solicitud puede entenderse desistida.

Puede subir los documentos directamente en {portal} ingresando con su número de radicado y el nombre del solicitante. Allí también puede ver en todo momento qué le falta.

{firma}`
  },
  acta: {
    asunto: 'Acta de observaciones — radicado {radicado}',
    texto: `Señor(a) {solicitante}:

Le informamos que la revisión técnica del proyecto con radicado {radicado} generó las siguientes observaciones, que deben ser atendidas para continuar con el trámite:

{observaciones}

Tiene plazo hasta el {fecha_limite} para dar respuesta. Si el plazo vence sin respuesta, la solicitud puede entenderse desistida.

Puede consultar el estado de su proyecto en {portal} con su número de radicado y el nombre del solicitante.

{firma}`
  }
};
