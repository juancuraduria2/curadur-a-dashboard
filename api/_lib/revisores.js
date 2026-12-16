// Profesionales revisores por las iniciales que usa el Excel
export const REVISORES = {
  DMUM: 'Diana Uribe', AMMF: 'Adriana Marulanda', LAA: 'Laura Arandia', MCMF: 'Camila Marulanda', MPMP: 'Maria Paula Montes',
  CERA: 'Camilo Rodriguez', JOGL: 'Jorge Obed', ACU: 'Alejandra Calderon'
};
export const ARQUITECTOS = ['DMUM', 'AMMF', 'LAA', 'MCMF', 'MPMP'];
export const INGENIEROS = ['CERA', 'JOGL', 'ACU'];

// Directorio para enviar informes por WhatsApp (los envía Juan desde su WhatsApp personal)
export const CONTACTOS = [
  { nombre: 'Luis Montes', cargo: 'Curador Urbano', claves: ['PAPA', 'PAPÁ', 'CURADOR', 'LUIS', 'LUIS MONTES', 'LUIS FERNANDO'], telefono: '3104210068', grupo: 'curador' },
  { nombre: 'Adriana Marulanda', iniciales: 'AMMF', telefono: '3155370145', grupo: 'arquitectos' },
  { nombre: 'Diana Uribe', iniciales: 'DMUM', telefono: '3105434751', grupo: 'arquitectos' },
  { nombre: 'Maria Paula Montes', iniciales: 'MPMP', telefono: '3148633088', grupo: 'arquitectos' },
  { nombre: 'Camila Marulanda', iniciales: 'MCMF', telefono: '3176448974', grupo: 'arquitectos' },
  { nombre: 'Laura Arandia', iniciales: 'LAA', telefono: '3186444561', grupo: 'arquitectos' },
  { nombre: 'Camilo Rodriguez', iniciales: 'CERA', telefono: '3217232834', grupo: 'ingenieros' },
  { nombre: 'Jorge Obed', iniciales: 'JOGL', telefono: '3147019208', grupo: 'ingenieros' },
  { nombre: 'Alejandra Calderon', iniciales: 'ACU', telefono: '3145381390', grupo: 'ingenieros' }
];

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();

// "papá", "LAA", "Diana", "arquitectos", "ingenieros", "técnicos", "todos" → contactos
export function resolverContactos(texto) {
  const t = norm(texto);
  if (!t) return [];
  if (['TODOS', 'EQUIPO'].includes(t)) return CONTACTOS;
  if (['TECNICOS', 'REVISORES', 'EQUIPO TECNICO'].includes(t)) return CONTACTOS.filter(c => c.grupo !== 'curador');
  if (['ARQUITECTOS', 'ARQUITECTAS'].includes(t)) return CONTACTOS.filter(c => c.grupo === 'arquitectos');
  if (['INGENIEROS', 'INGENIERAS'].includes(t)) return CONTACTOS.filter(c => c.grupo === 'ingenieros');
  return CONTACTOS.filter(c => norm(c.iniciales) === t || (c.claves || []).map(norm).includes(t) ||
    norm(c.nombre) === t || norm(c.nombre).split(' ')[0] === t || norm(c.nombre).includes(t));
}
