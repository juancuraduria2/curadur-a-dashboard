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
  control: 'controldeterminos@curaduria2pereira.com.co',
  notificaciones: 'informacion@curaduria2pereira.com.co'   // citaciones y avisos (Camila Salazar)
};

// Qué buzón envía cada tipo de correo
export const remitenteDe = (tipo) =>
  ['faltantes', 'ldf', 'valla', 'recordatorio_ldf', 'recordatorio_valla'].includes(tipo) ? REMITENTES.ldf : REMITENTES.control;

export const MENSAJE_SIN_PERMISO = 'Microsoft todavía no autoriza a la plataforma para enviar correos (falta el permiso Mail.Send en Azure).';

export const PORTAL_URL = process.env.PORTAL_URL || 'https://curadur-a-dashboard.vercel.app/consulta';

// Logo oficial (public/logo-curaduria2.png) servido desde la plataforma
export const LOGO_URL = `${new URL(PORTAL_URL).origin}/logo-curaduria2.png`;
export const ENCABEZADO_CORREO = `<tr><td style="background:#fff;padding:18px 28px;border-bottom:4px solid #c62828"><img src="${LOGO_URL}" alt="Curaduría 2 Pereira" height="48" style="height:48px;display:block;border:0"></td></tr>`;

export const escapar = (s) => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const correoValido = (c) => /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(String(c || ''));

export async function enviarCorreo(opciones, reintento = true) {
  const { de, para, copiaA, responderA, asunto, html, adjuntos = [] } = opciones;
  // Graph no acepta más de ~4 MB en una sola llamada: con adjuntos grandes se arma un borrador
  const pesoAdjuntos = adjuntos.reduce((t, a) => t + String(a.base64 || '').length, 0);
  if (pesoAdjuntos > 3 * 1024 * 1024) return enviarCorreoGrande(opciones);
  const token = await tokenGraph();
  const r = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(de)}/sendMail`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        subject: asunto,
        body: { contentType: 'HTML', content: html },
        toRecipients: (Array.isArray(para) ? para : [para]).map(address => ({ emailAddress: { address } })),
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
// Formato: **texto** en negrilla; un párrafo que empieza con [rojo] sale en rojo y negrilla.
export function textoACorreo(texto, { boton = true, responder = true } = {}) {
  const negrilla = (t) => t.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const bloques = String(texto || '').replace(/\r/g, '').split(/\n{2,}/);
  const html = bloques.map(b => {
    const lineas = b.split('\n');
    if (lineas.every(l => /^\s*[•\-]\s+/.test(l))) {
      return `<ul style="margin:0 0 16px;padding-left:20px">${lineas.map(l => `<li style="margin:0 0 6px">${negrilla(escapar(l.replace(/^\s*[•\-]\s+/, '')))}</li>`).join('')}</ul>`;
    }
    if (lineas.length > 1 && lineas.every(l => /^\s*\|/.test(l))) {
      const celdas = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map(c => negrilla(escapar(c.trim())));
      const filas = lineas.filter(l => !/^\s*\|[\s:|-]+\|?\s*$/.test(l)).map(celdas);
      const [cab, ...cuerpo] = filas;
      const td = 'padding:6px 10px;border:1px solid #e0e0e0;font-size:13px';
      return `<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 16px;width:100%"><tr>${cab.map(c => `<th style="${td};background:#c62828;color:#fff;text-align:left">${c}</th>`).join('')}</tr>${cuerpo.map((f, i) => `<tr style="background:${i % 2 ? '#fafafa' : '#fff'}">${f.map(c => `<td style="${td}">${c}</td>`).join('')}</tr>`).join('')}</table>`;
    }
    if (/^#{1,4}\s+/.test(b) && lineas.length === 1) {
      return `<h3 style="margin:8px 0 12px;color:#c62828;font-size:17px">${negrilla(escapar(b.replace(/^#{1,4}\s+/, '')))}</h3>`;
    }
    if (/^\[rojo\]\s*/i.test(b)) {
      return `<p style="margin:0 0 16px;color:#d32f2f;font-weight:700">${negrilla(escapar(b.replace(/^\[rojo\]\s*/i, ''))).split('\n').join('<br>')}</p>`;
    }
    return `<p style="margin:0 0 16px">${lineas.map(l => negrilla(escapar(l))).join('<br>')}</p>`;
  }).join('').split(escapar(PORTAL_URL))
    .join(`<a href="${PORTAL_URL}" style="color:#c62828;font-weight:600">${escapar(PORTAL_URL)}</a>`);

  return `<!DOCTYPE html><html><body style="margin:0;background:#f5f5f5;font-family:Segoe UI,Arial,sans-serif;color:#333;font-size:15px;line-height:1.5">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;padding:24px 0"><tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:10px;overflow:hidden;max-width:600px">
${ENCABEZADO_CORREO}
<tr><td style="padding:28px">${html}
${boton ? `<p style="margin:8px 0 0"><a href="${PORTAL_URL}" style="background:#c62828;color:#fff;text-decoration:none;padding:12px 22px;border-radius:6px;display:inline-block">Hacer seguimiento a mi proyecto</a></p>
<p style="margin:8px 0 0;font-size:13px;color:#666">Ingrese con su número de radicado y el nombre del solicitante.</p>` : ''}
</td></tr>
<tr><td style="background:#fafafa;padding:16px 28px;font-size:12px;color:#888">Curaduría Urbana N.° 2 de Pereira${responder ? " · Puede responder este correo si tiene preguntas." : ""}</td></tr>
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
  acta: ['fecha_hoy', 'solicitante', 'radicado', 'fecha_limite', 'portal', 'firma']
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
    asunto: 'Acta de observaciones y correcciones — radicado {radicado}',
    texto: `Pereira, {fecha_hoy}.

Señor(a):
**{solicitante}.**
Ciudad.

Asunto: Acta de observaciones y correcciones.

Reciba un cordial saludo. Mediante este oficio nos permitimos informarle que el Curador Urbano No. 02 de Pereira, en cumplimiento a lo dispuesto en el artículo 2.2.6.1.2.2.4 del Decreto Nacional 1077 de 2.015 modificado por el artículo 8 del Decreto 1203 de 2.017, ha expedido **ACTA DE OBSERVACIONES Y CORRECCIONES** para el proyecto radicado con **No. OA-{radicado}** ante esta curaduría la cual anexamos al presente oficio.

En cumplimiento a la disposición legal citada usted contará con un plazo de **treinta (30) días hábiles ({fecha_limite})** para dar respuesta a estas observaciones. Este plazo podrá ser ampliado, hasta por un término adicional de **quince (15) días hábiles** enviando una solicitud escrita a la curaduría o diligenciando el formato de Ampliación de Términos que encuentra en nuestra página Web www.curaduria2pereira.com.co

[rojo] Durante este plazo se suspenderá el término para la expedición de la licencia, el cual, salvo renuncia expresa, se reanudará el día hábil siguiente al vencimiento del término máximo con el que cuenta el solicitante para dar respuesta al acta de observaciones. El lapso de tiempo entre la expedición del Acta de observaciones y la comunicación de la misma, no será contabilizado dentro del término que la curaduría tiene para pronunciarse Artículo 2.2.6.1.2.2.4 del Decreto 1077 de 2015, modificado por el artículo 19 del Decreto 1783 de diciembre de 2021.

En el caso de que no se dé cumplimiento a los requerimientos exigidos en esta **Acta de Observaciones y Correcciones**, dentro de los términos indicados, **la solicitud se entenderá desistida y en consecuencia se precederá a archivar el expediente mediante acto administrativo**" Art. 2.2.6.1.2.3.4 Decreto 1077 de 2015.

Cordialmente,

**Por favor no responder a este correo directamente**, la Curaduría 2 Pereira informa que el correo electrónico único y exclusivo para recibir documentos y comunicaciones es informacion@curaduria2pereira.com.co`
  }
};

// Correo con adjuntos grandes (resoluciones escaneadas de 5 MB o más):
// borrador → adjuntos por sesión de carga → enviar. Requiere el permiso Mail.ReadWrite en Azure.
async function enviarCorreoGrande(opciones, reintento = true) {
  try { return await enviarCorreoGrandeUnaVez(opciones); }
  catch (e) {
    // Un token pedido antes de conceder Mail.ReadWrite no lo trae: se pide uno nuevo una vez
    if (e.sinPermiso && reintento) { olvidarTokenGraph(); return enviarCorreoGrande(opciones, false); }
    throw e;
  }
}

async function enviarCorreoGrandeUnaVez({ de, para, copiaA, responderA, asunto, html, adjuntos = [] }) {
  const token = await tokenGraph();
  const buzon = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(de)}`;
  const h = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const fallo = async (r, paso) => {
    let detalle = '';
    try { detalle = (await r.json())?.error?.message || ''; } catch { /* sin cuerpo */ }
    if (r.status === 403 || /Access is denied|Authorization_RequestDenied/i.test(detalle)) {
      const e = new Error('El adjunto pesa más de 3 MB y para enviarlo Microsoft exige el permiso Mail.ReadWrite (aplicación) en Azure, que todavía no está concedido.');
      e.sinPermiso = true;
      throw e;
    }
    throw new Error(`No se pudo enviar el correo (${paso}, ${r.status}). ${detalle}`.trim());
  };
  let r = await fetch(`${buzon}/messages`, {
    method: 'POST', headers: h,
    body: JSON.stringify({
      subject: asunto,
      body: { contentType: 'HTML', content: html },
      toRecipients: (Array.isArray(para) ? para : [para]).map(address => ({ emailAddress: { address } })),
      bccRecipients: copiaA ? [{ emailAddress: { address: copiaA } }] : [],
      replyTo: responderA ? [{ emailAddress: { address: responderA } }] : []
    })
  });
  if (!r.ok) return fallo(r, 'borrador');
  const { id } = await r.json();
  for (const a of adjuntos) {
    const datos = Buffer.from(a.base64, 'base64');
    if (datos.length < 3 * 1024 * 1024) {
      r = await fetch(`${buzon}/messages/${id}/attachments`, { method: 'POST', headers: h,
        body: JSON.stringify({ '@odata.type': '#microsoft.graph.fileAttachment', name: a.nombre, contentType: a.tipo, contentBytes: a.base64 }) });
      if (!r.ok) return fallo(r, 'adjunto');
      continue;
    }
    r = await fetch(`${buzon}/messages/${id}/attachments/createUploadSession`, { method: 'POST', headers: h,
      body: JSON.stringify({ AttachmentItem: { attachmentType: 'file', name: a.nombre, size: datos.length, contentType: a.tipo } }) });
    if (!r.ok) return fallo(r, 'sesión del adjunto');
    const { uploadUrl } = await r.json();
    const PARTE = 320 * 1024 * 10;
    for (let i = 0; i < datos.length; i += PARTE) {
      const trozo = datos.subarray(i, Math.min(i + PARTE, datos.length));
      const p = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Length': String(trozo.length), 'Content-Range': `bytes ${i}-${i + trozo.length - 1}/${datos.length}`, 'Content-Type': 'application/octet-stream' }, body: trozo });
      if (![200, 201, 202].includes(p.status)) return fallo(p, 'carga del adjunto');
    }
  }
  r = await fetch(`${buzon}/messages/${id}/send`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) return fallo(r, 'envío');
}

