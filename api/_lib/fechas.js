// ============================================
// FECHAS Y DÍAS HÁBILES (servidor)
// ============================================
// Todo se maneja como texto 'AAAA-MM-DD' para no depender de la zona
// horaria del servidor (Vercel corre en UTC; Pereira está en UTC-5).
//
// Festivos de Colombia calculados para cualquier año (Ley 51 de 1983,
// "Ley Emiliani"), así no hay que actualizar una lista cada enero.

const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const deIso = (s) => new Date(`${s}T00:00:00Z`);
const sumarDias = (s, n) => { const d = deIso(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };

// Domingo de Pascua (algoritmo de Meeus/Jones/Butcher)
function pascua(anio) {
  const a = anio % 19, b = Math.floor(anio / 100), c = anio % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${anio}-${pad(mes)}-${pad(dia)}`;
}

// Traslada al lunes siguiente (si ya es lunes, queda igual)
const alLunes = (s) => {
  const dow = deIso(s).getUTCDay();
  return dow === 1 ? s : sumarDias(s, (8 - dow) % 7);
};

const cacheFestivos = {};
export function festivosDe(anio) {
  if (cacheFestivos[anio]) return cacheFestivos[anio];
  const p = pascua(anio);
  const lista = [
    `${anio}-01-01`, `${anio}-05-01`, `${anio}-07-20`, `${anio}-08-07`, `${anio}-12-08`, `${anio}-12-25`,
    ...['01-06', '03-19', '06-29', '08-15', '10-12', '11-01', '11-11'].map(md => alLunes(`${anio}-${md}`)),
    sumarDias(p, -3), sumarDias(p, -2),           // Jueves y Viernes Santo
    sumarDias(p, 43), sumarDias(p, 64), sumarDias(p, 71) // Ascensión, Corpus, Sagrado Corazón
  ];
  cacheFestivos[anio] = new Set(lista);
  return cacheFestivos[anio];
}

// Días especiales que define la Curaduría (Configuración › Días especiales):
// sábados que se trabajan y cuentan como hábiles, y días de descanso que no cuentan.
let EXTRA_HABILES = new Set();
let EXTRA_NO_HABILES = new Set();
export function fijarDiasEspeciales({ habiles = [], noHabiles = [] } = {}) {
  EXTRA_HABILES = new Set(habiles);
  EXTRA_NO_HABILES = new Set(noHabiles);
}

export function esHabil(s) {
  if (EXTRA_NO_HABILES.has(s)) return false;
  if (EXTRA_HABILES.has(s)) return true;
  const dow = deIso(s).getUTCDay();
  if (dow === 0 || dow === 6) return false;
  return !festivosDe(Number(s.slice(0, 4))).has(s);
}

// Fecha de hoy en Pereira (UTC-5)
export function hoyBogota() {
  return iso(new Date(Date.now() - 5 * 3600 * 1000));
}

// Suma N días hábiles a una fecha (no cuenta el día de inicio)
export function sumarHabiles(s, n) {
  let actual = s, contados = 0;
  while (contados < n) {
    actual = sumarDias(actual, 1);
    if (esHabil(actual)) contados++;
  }
  return actual;
}

// Días hábiles transcurridos entre dos fechas (sin contar el día de inicio).
// Negativo si fin < inicio.
export function habilesEntre(inicio, fin) {
  if (!inicio || !fin) return null;
  if (inicio === fin) return 0;
  const signo = fin > inicio ? 1 : -1;
  let [a, b] = signo === 1 ? [inicio, fin] : [fin, inicio];
  let n = 0;
  while (a < b) {
    a = sumarDias(a, 1);
    if (esHabil(a)) n++;
  }
  return n * signo;
}

// Convierte lo que llega del Excel (número serial o 'dd/mm/aaaa') a 'AAAA-MM-DD'
export function fechaExcel(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'string' && v.includes('/')) {
    const p = v.trim().split('/');
    if (p.length !== 3) return null;
    const [d, m, a] = p.map(x => parseInt(x, 10));
    if (!d || !m || !a || a < 1950) return null;
    return `${a}-${pad(m)}-${pad(d)}`;
  }
  const num = Number(v);
  if (!Number.isFinite(num) || num < 367) return null; // fórmulas vacías (año 1900)
  return iso(new Date((num - 25569) * 86400 * 1000));
}

export const aTextoCorto = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '');
