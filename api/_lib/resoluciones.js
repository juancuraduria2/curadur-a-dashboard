// ============================================
// RESOLUCIONES DEL REPOSITORIO DOCUMENTAL
// ============================================
// Las resoluciones que expide la Curaduría se publican en el Repositorio Documental
// (http://repositoriodocumental.com/lf/P2). Cada una tiene un código de verificación
// (el que va impreso bajo el QR, p. ej. P203N0) y se abre en /v/<código>.

const BASE = 'http://repositoriodocumental.com';
const MAX = 30 * 1024 * 1024;

export function codigoDe(texto) {
  const t = String(texto || '').trim();
  const m = t.match(/\/v\/([A-Za-z0-9]+)/) || t.match(/^([A-Za-z0-9]{4,12})$/);
  return m ? m[1].toUpperCase() : null;
}

const esPdf = (r, buf) => /pdf/i.test(r.headers.get('content-type') || '') || (buf && buf.slice(0, 5).toString() === '%PDF-');

function nombreDe(r, codigo) {
  const cd = r.headers.get('content-disposition') || '';
  const m = cd.match(/filename\*=UTF-8''([^;]+)/i) || cd.match(/filename="?([^";]+)"?/i);
  let n = m ? decodeURIComponent(m[1]) : '';
  if (!n) { try { n = decodeURIComponent(new URL(r.url).pathname.split('/').pop() || ''); } catch { /* nada */ } }
  if (!/\.pdf$/i.test(n)) n = `Resolucion ${codigo}.pdf`;
  return n.replace(/[\\/:*?"<>|]/g, ' ').slice(-150);
}

async function traer(url) {
  const r = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (Curaduria2 plataforma)' } });
  if (!r.ok) throw new Error(`El repositorio respondió ${r.status}`);
  const largo = Number(r.headers.get('content-length') || 0);
  if (largo > MAX) throw new Error('La resolución pesa demasiado');
  return { r, buf: Buffer.from(await r.arrayBuffer()) };
}

// Descarga el PDF de una resolución por su código de verificación (o el enlace /v/…)
export async function descargarResolucion(codigoOEnlace) {
  const codigo = codigoDe(codigoOEnlace);
  if (!codigo) throw new Error('Escriba el código de verificación (p. ej. P203N0) o pegue el enlace del repositorio');
  const pagina = `${BASE}/v/${codigo}`;
  const { r, buf } = await traer(pagina);
  if (esPdf(r, buf)) return { codigo, nombre: nombreDe(r, codigo), buffer: buf, origen: r.url };

  // Página del visor: se busca el enlace al PDF (iframe, embed, object o descarga)
  const html = buf.toString('utf8');
  const candidatos = [...html.matchAll(/(?:src|href|data|file)\s*=\s*["']([^"']+)["']/gi)].map(m => m[1])
    .concat([...html.matchAll(/["'](https?:\/\/[^"']+\.pdf[^"']*)["']/gi)].map(m => m[1]))
    .filter(u => /pdf|download|descarg|archivo|file|document|ver/i.test(u) && !/\.(css|js|png|jpe?g|svg|ico|woff2?)(\?|$)/i.test(u));
  const vistos = new Set();
  for (const c of candidatos) {
    let url;
    try { url = new URL(c.replace(/&amp;/g, '&'), r.url).href; } catch { continue; }
    if (vistos.has(url) || url === r.url) continue;
    vistos.add(url);
    try {
      const x = await traer(url);
      if (esPdf(x.r, x.buf)) return { codigo, nombre: nombreDe(x.r, codigo), buffer: x.buf, origen: url };
    } catch { /* probar el siguiente */ }
    if (vistos.size >= 8) break;
  }
  const e = new Error('No encontré el PDF en la página del repositorio. Descárguelo con "Ver" y súbalo a mano.');
  e.titulo = (html.match(/<title>([^<]*)<\/title>/i) || [])[1] || '';
  e.enlaces = [...vistos].slice(0, 8);
  throw e;
}
