import { leerInforme } from './_lib/informes.js';
import { textoACorreo, escapar } from './_lib/correo.js';

// Página pública (con enlace secreto) de un informe compartido por WhatsApp
export default async function handler(req, res) {
  const id = String(req.query?.id || '').replace(/[^A-Za-z0-9_-]/g, '');
  const inf = id.length >= 12 ? await leerInforme(id) : null;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('Cache-Control', 'private, no-store');
  if (!inf) return res.status(404).send('<p style="font-family:sans-serif;padding:24px">Este informe no existe o ya venció.</p>');
  const fecha = new Date(inf.creado).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'long', year: 'numeric' });
  const html = textoACorreo(`## ${inf.titulo}\n\n${inf.contenido}`, { boton: false, responder: false })
    .replace('<html>', `<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapar(inf.titulo)}</title></head>`)
    .replace('<table width="600"', '<table width="100%"')
    .replace('Curaduría Urbana N.° 2 de Pereira', `Curaduría Urbana N.° 2 de Pereira · Informe del ${fecha}`);
  return res.status(200).send(html);
}
