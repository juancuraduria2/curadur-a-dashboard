import jwt from 'jsonwebtoken';

// Verifica el token de sesión del dashboard (el mismo que usa excel-data.js)
export function verificarToken(req) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.substring(7) : null;
  if (!token) return { ok: false, status: 401, error: 'Token no proporcionado' };

  const secret = process.env.JWT_SECRET;
  if (!secret) return { ok: false, status: 500, error: 'Error de configuración del servidor' };

  try {
    return { ok: true, usuario: jwt.verify(token, secret) };
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return { ok: false, status: 401, error: 'Sesión expirada', reason: 'expired' };
    }
    return { ok: false, status: 401, error: 'Token inválido', reason: 'invalid' };
  }
}

// Módulo Administrativo: admins (Juan, Luis Fernando), control de términos (Valentina)
// y legal y debida forma (Johana)
export const ROLES_ADMINISTRATIVO = ['admin', 'control', 'legal', 'notificaciones'];

export const puedeAdministrativo = (usuario) =>
  !!usuario && ROLES_ADMINISTRATIVO.includes(usuario.rol);
