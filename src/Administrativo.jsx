import React, { useEffect, useMemo, useState } from 'react';
import { Clock, AlertTriangle, FileText, Bell, Settings, RefreshCw, Save, Plus, Trash2, CheckCircle, Mail, MessageCircle, Link2, Send, Search, ClipboardList, Stamp } from 'lucide-react';

// ============================================
// MÓDULO ADMINISTRATIVO
// Curaduría Urbana N.° 2 de Pereira
// ============================================
// Acceso: admins y control de términos (el servidor también lo valida).
// Datos: /api/administrativo (Excel + Redis) y /api/recordatorios.
//
// Pestañas:
//  1. Resumen (admins)               — las dos áreas y todo lo que vence pronto
//  2. Legal y debida forma (Johana)  — lista de requisitos por radicado, archivos
//     que sube el cliente, valla y posibles desistimientos por LDF
//  3. Actas y pagos (Valentina)      — actas de observaciones, pagos y posibles desistimientos
//  4. Recordatorios (admins)         — prueba de envío, historial y configuración

export const puedeVerAdministrativo = (usuario) => !!usuario && ['admin', 'control', 'legal', 'notificaciones'].includes(usuario.rol);

const PORTAL_URL = `${typeof window !== 'undefined' ? window.location.origin : ''}/consulta`;
const corta = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—');
const TIPOS = { ldf: 'Requisitos LDF', valla: 'Foto de la valla', acta: 'Respuesta al acta', pagos: 'Pagos', etapa: 'Cambio de etapa', correo_faltantes: 'Faltantes LDF (manual)', correo_acta: 'Acta (manual)', correo_recordatorio_ldf: 'Recordatorio LDF (manual)', correo_recordatorio_valla: 'Recordatorio valla (manual)', correo_recordatorio_acta: 'Recordatorio acta (manual)', correo_recordatorio_pagos: 'Recordatorio pagos (manual)' };

const textoDias = (d) => (d < 0 ? `Vencido (${-d} d)` : d === 0 ? 'Hoy' : `${d} d hábiles`);
const badgeDias = (d) => (d < 0 ? 'red' : d <= 2 ? 'red' : d <= 5 ? 'orange' : 'green');
const badgeSemaforo = { verde: 'green', amarillo: 'orange', rojo: 'red', gris: 'gray' };

const telefonoWhatsapp = (t) => {
  const d = String(t || '').replace(/\D/g, '');
  if (d.length === 10 && d.startsWith('3')) return `57${d}`;
  if (d.length === 12 && d.startsWith('573')) return d;
  return null;
};

const mensajeCliente = (p, v) =>
  `Buenos días${p.solicitante ? `, ${p.solicitante}` : ''}. Le escribimos de la Curaduría Urbana N.° 2 de Pereira. ` +
  `Le recordamos que el plazo para ${v.etiqueta.toLowerCase()} del radicado ${p.radicado} ` +
  `${v.diasRestantes < 0 ? 'venció' : 'vence'} el ${corta(v.limite)}. ` +
  (v.tipo === 'acta' && !v.ampliacion && v.diasRestantes >= 0 ? 'Si necesita más tiempo, puede solicitar una ampliación de términos de 15 días hábiles antes del vencimiento. ' : '') +
  `Puede consultar el estado de su proyecto y los documentos pendientes en ${PORTAL_URL}`;

const STYLES_ADM = `
.adm-tabs { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 24px; }
.adm-tab { background: white; border: 1px solid #e0e0e0; padding: 10px 16px; border-radius: 8px; cursor: pointer; font-size: 14px; color: #555; display: flex; align-items: center; gap: 6px; }
.adm-tab.active { background: #c62828; color: white; border-color: #c62828; }
.adm-aviso { background: #fff8e1; border-left: 4px solid #f9a825; padding: 14px 16px; border-radius: 8px; margin-bottom: 20px; font-size: 14px; line-height: 1.5; }
.adm-ok { background: #e8f5e9; border-left: 4px solid #388e3c; padding: 12px 16px; border-radius: 8px; margin-bottom: 16px; font-size: 14px; }
.adm-section { background: white; border-radius: 12px; padding: 22px; box-shadow: 0 2px 8px rgba(0,0,0,0.05); margin-bottom: 20px; }
.adm-section h3 { font-size: 16px; margin-bottom: 14px; display: flex; align-items: center; gap: 8px; }
.adm-sub { color: #777; font-size: 13px; margin: -8px 0 14px; }
.adm-filtros { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
.adm-chip { border: 1px solid #ddd; background: white; padding: 6px 12px; border-radius: 16px; font-size: 13px; cursor: pointer; }
.adm-chip.active { background: #37474f; color: white; border-color: #37474f; }
.adm-acciones { display: flex; gap: 6px; }
.adm-icon-btn { border: 1px solid #ddd; background: white; border-radius: 6px; padding: 6px 8px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: #444; text-decoration: none; }
.adm-icon-btn:hover { background: #f5f5f5; }
.adm-icon-btn.wa { color: #1b873f; border-color: #b7e1c4; }
.adm-grid2 { display: grid; grid-template-columns: 320px 1fr; gap: 20px; }
.adm-lista-rad { max-height: 520px; overflow-y: auto; border: 1px solid #eee; border-radius: 8px; }
.adm-rad { padding: 10px 12px; border-bottom: 1px solid #f2f2f2; cursor: pointer; font-size: 13px; }
.adm-rad:hover { background: #fafafa; }
.adm-rad.active { background: #ffebee; }
.adm-rad small { display: block; color: #888; }
.adm-doc { display: grid; grid-template-columns: 32px 1fr 1fr 32px; gap: 8px; align-items: center; padding: 8px 0; border-bottom: 1px solid #f2f2f2; }
.adm-doc input[type=text] { width: 100%; padding: 7px 9px; border: 1px solid #e0e0e0; border-radius: 6px; font-size: 13px; }
.adm-doc .nombre { font-size: 14px; }
.adm-doc .nombre.ok { color: #888; text-decoration: line-through; }
.adm-check { width: 26px; height: 26px; border-radius: 6px; border: 2px solid #ccc; background: white; cursor: pointer; display: flex; align-items: center; justify-content: center; }
.adm-check.on { background: #388e3c; border-color: #388e3c; color: white; }
.adm-agregar { display: flex; gap: 8px; margin-top: 14px; flex-wrap: wrap; }
.adm-agregar select, .adm-agregar input, .adm-form input { padding: 9px 10px; border: 1px solid #ddd; border-radius: 6px; font-size: 14px; }
.adm-agregar select { flex: 1; min-width: 220px; }
.adm-agregar input { flex: 1; min-width: 180px; }
.adm-btn { background: #c62828; color: white; border: none; padding: 9px 16px; border-radius: 6px; cursor: pointer; font-size: 14px; display: inline-flex; align-items: center; gap: 6px; }
.adm-btn.sec { background: #eceff1; color: #333; text-decoration: none; }
.adm-btn:disabled { opacity: .6; cursor: wait; }
.adm-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; }
.adm-form label { font-size: 13px; color: #555; display: flex; flex-direction: column; gap: 6px; }
.adm-mini { font-size: 12px; color: #888; }
.adm-select { padding: 9px 10px; border: 1px solid #ddd; border-radius: 6px; font-size: 13px; max-width: 320px; }
.chk-encabezado { display: flex; justify-content: space-between; align-items: center; gap: 10px; color: #607d8b; font-size: 14px; margin: 18px 0 8px; }
.chk-barra { height: 6px; background: #eceff1; border-radius: 3px; overflow: hidden; margin-bottom: 6px; }
.chk-barra div { height: 100%; background: #388e3c; transition: width .3s; }
.chk-item { display: flex; align-items: center; gap: 14px; padding: 14px 0; border-bottom: 1px solid #eee; }
.chk-box { width: 40px; height: 40px; flex-shrink: 0; border: 1.5px solid #37474f; border-radius: 9px; background: white; cursor: pointer; display: flex; align-items: center; justify-content: center; color: white; }
.chk-box.on { background: #388e3c; border-color: #388e3c; }
.chk-box:disabled { border-color: #cfd8dc; cursor: default; }
.chk-texto { flex: 1; cursor: pointer; min-width: 0; }
.chk-nombre { font-size: 16px; color: #263238; }
.chk-item.recibido .chk-nombre { text-decoration: line-through; color: #90a4ae; }
.chk-item.no_aplica .chk-nombre { color: #b0bec5; }
.chk-texto small { display: block; font-size: 12px; color: #90a4ae; margin-top: 3px; }
.chk-texto small.chk-detalle { color: #90a4ae; line-height: 1.4; }
.chk-texto small.chk-nota { color: #e65100; }
.chk-input { width: 100%; margin-top: 6px; padding: 7px 9px; border: 1px solid #ddd; border-radius: 6px; font-size: 13px; }
.chk-acciones { display: flex; gap: 6px; align-items: center; flex-shrink: 0; }
.chk-pill { border: 1.5px solid #c58a2e; color: #c58a2e; background: white; border-radius: 16px; padding: 5px 14px; font-size: 13px; cursor: pointer; }
.chk-pill.on { border-color: #90a4ae; color: #90a4ae; }
.chk-mini { border: none; background: none; color: #90a4ae; cursor: pointer; padding: 4px; }
.chk-mini:hover { color: #37474f; }
.adm-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; flex-wrap: wrap; gap: 10px; }
.adm-top h2 { font-size: 22px; }
.adm-tab-resp { font-size: 11px; background: rgba(0,0,0,.08); padding: 2px 8px; border-radius: 10px; margin-left: 4px; }
.adm-tab.active .adm-tab-resp { background: rgba(255,255,255,.25); }
.adm-area { background: white; border-radius: 12px; padding: 20px 22px; box-shadow: 0 2px 8px rgba(0,0,0,0.05); margin-bottom: 20px; border-top: 4px solid #c62828; }
.adm-area-titulo { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; flex-wrap: wrap; margin-bottom: 16px; }
.adm-area-titulo h3 { font-size: 18px; margin-bottom: 4px; }
.adm-area-titulo p { color: #78909c; font-size: 13px; max-width: 720px; line-height: 1.5; }
.adm-resp { background: #fbe9e7; color: #b71c1c; padding: 6px 12px; border-radius: 16px; font-size: 13px; white-space: nowrap; }
.adm-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; }
.adm-kpi { background: #f7f8fa; border-radius: 10px; padding: 12px 14px; border-left: 4px solid #90a4ae; }
.adm-kpi .v { font-size: 26px; font-weight: 700; color: #37474f; line-height: 1.1; }
.adm-kpi .l { font-size: 12px; color: #607d8b; margin-top: 4px; }
.adm-kpi.naranja { border-left-color: #f57c00; } .adm-kpi.naranja .v { color: #e65100; }
.adm-kpi.rojo { border-left-color: #c62828; } .adm-kpi.rojo .v { color: #c62828; }
.adm-kpi.azul { border-left-color: #1976d2; } .adm-kpi.azul .v { color: #1565c0; }
.adm-kpi.morado { border-left-color: #7b1fa2; } .adm-kpi.morado .v { color: #7b1fa2; }
.adm-resumen-areas { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
.adm-resumen-areas .adm-area { margin-bottom: 20px; }
.adm-select.estado-pendiente { border-color: #ef9a9a; color: #c62828; }
.adm-select.estado-proyectada { border-color: #ffcc80; color: #e65100; }
.adm-select.estado-notificada { border-color: #a5d6a7; color: #2e7d32; }
.adm-select.estado-descartada { color: #90a4ae; }
.chk-archivo { display: block; font-size: 13px; margin-top: 4px; }
.chk-archivo a { color: #1565c0; text-decoration: none; }
.chk-archivo .chk-mini { font-size: 12px; color: #1565c0; }
.chk-archivo span { color: #90a4ae; }
.chk-revision { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
.chk-revision .adm-btn { padding: 6px 12px; font-size: 13px; }
.adm-campos-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }
.adm-campos-chips .adm-chip { font-size: 12px; padding: 5px 10px; background: #e3f2fd; border-color: #bbdefb; color: #1565c0; }
.adm-adjunto { background: #fffde7; border: 1px solid #fff59d; border-radius: 8px; padding: 12px; margin-bottom: 12px; }
.adm-valla-campos { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; margin-top: 12px; }
.adm-notif-btn { position: relative; }
.adm-notif-num { position: absolute; top: -6px; right: -6px; background: #c62828; color: #fff; border-radius: 10px; font-size: 11px; padding: 1px 6px; font-weight: 700; }
.adm-notif-panel { position: absolute; right: 0; top: 46px; width: 380px; max-height: 460px; overflow-y: auto; background: #fff; border-radius: 12px; box-shadow: 0 10px 30px rgba(0,0,0,.18); z-index: 300; }
.adm-notif-panel h4 { padding: 14px 16px; border-bottom: 1px solid #eee; font-size: 14px; }
.adm-notif { padding: 12px 16px; border-bottom: 1px solid #f2f2f2; font-size: 13px; }
.adm-notif.nueva { background: #e3f2fd; }
.adm-notif small { display: block; color: #78909c; margin-top: 2px; }
.adm-notif .acc { display: flex; gap: 6px; margin-top: 8px; }
.adm-modal-fondo { position: fixed; inset: 0; background: rgba(0,0,0,.45); z-index: 500; display: flex; align-items: center; justify-content: center; padding: 16px; }
.adm-modal { background: white; border-radius: 14px; padding: 24px; width: 100%; max-width: 720px; max-height: 92vh; overflow-y: auto; box-shadow: 0 10px 40px rgba(0,0,0,.25); }
.adm-modal h3 { font-size: 17px; margin-bottom: 16px; display: flex; gap: 8px; align-items: center; }
.adm-campo { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: #555; margin-bottom: 12px; }
.adm-campo input, .adm-campo textarea { padding: 10px 12px; border: 1px solid #ddd; border-radius: 8px; font-size: 14px; font-family: inherit; line-height: 1.5; }
.adm-campo textarea { resize: vertical; }
.chk-enviar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 12px 0 4px; }
.adm-buscar-acta { position: relative; margin-bottom: 14px; }
.adm-buscar-acta .search-input { width: 100%; }
.adm-sugerencias { position: absolute; top: 100%; left: 0; right: 0; background: white; border: 1px solid #ddd; border-radius: 8px; box-shadow: 0 6px 20px rgba(0,0,0,.1); z-index: 20; }
.adm-sugerencias div { padding: 10px 12px; cursor: pointer; font-size: 13px; border-bottom: 1px solid #f2f2f2; }
.adm-sugerencias div:hover { background: #fafafa; }
@media (max-width: 900px) { .adm-resumen-areas { grid-template-columns: 1fr; } }
@media (max-width: 900px) { .adm-grid2 { grid-template-columns: 1fr; } .adm-doc { grid-template-columns: 32px 1fr 32px; } .adm-doc .nota { grid-column: 2 / 4; } }
`;

// ============================================
// ÁREAS Y PERMISOS
// ============================================
// Cada área tiene su responsable y su propia pestaña:
//  - Legal y debida forma → Johana (rol legal)
//  - Actas y pagos        → Valentina (rol control)
// Los administradores ven todo, más el resumen y la configuración de recordatorios.

const AREAS = {
  resumen: { nombre: 'Resumen', icono: ClipboardList },
  ldf: { nombre: 'Legal y debida forma', responsable: 'Johana', icono: FileText },
  actas: { nombre: 'Actas y pagos', responsable: 'Valentina', icono: Clock },
  notificaciones: { nombre: 'Notificaciones', icono: Stamp },
  recordatorios: { nombre: 'Recordatorios', icono: Bell }
};

const PESTANAS_POR_ROL = {
  admin: ['resumen', 'ldf', 'actas', 'notificaciones', 'recordatorios'],
  legal: ['ldf', 'actas', 'notificaciones'],   // Johana: mismo acceso que Valentina, empieza en su área
  control: ['actas', 'notificaciones', 'ldf'],
  notificaciones: ['notificaciones']   // Camila Salazar
};

export default function Administrativo({ token, usuario, onSesionExpirada }) {
  const pestanas = PESTANAS_POR_ROL[usuario?.rol] || ['ldf'];
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState(pestanas[0]);
  const [radicadoInicial, setRadicadoInicial] = useState(null);

  const api = async (url, opciones = {}) => {
    const r = await fetch(url, {
      ...opciones,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(opciones.headers || {}) }
    });
    if (r.status === 401) { onSesionExpirada?.(); throw new Error('Sesión expirada'); }
    const data = await r.json();
    if (!data.success) throw new Error(data.error || 'Error del servidor');
    return data;
  };

  const cargar = async () => {
    setCargando(true);
    setError(null);
    try { setDatos(await api('/api/administrativo')); }
    catch (e) { setError(e.message); }
    finally { setCargando(false); }
  };

  useEffect(() => { cargar(); }, []);

  const actualizarDocs = (radicado, registro) => {
    setDatos(d => ({
      ...d,
      proyectos: d.proyectos.map(p => p.radicado.toUpperCase().replace(/\s+/g, '') === radicado
        ? { ...p, ...resumenDocs(registro) }
        : p)
    }));
  };

  const actualizarDesist = (clave, registro) => {
    setDatos(d => {
      const desistimientos = { ...d.desistimientos };
      if (registro) desistimientos[clave] = registro; else delete desistimientos[clave];
      return { ...d, desistimientos };
    });
  };

  if (cargando && !datos) return <div className="loading">Cargando módulo administrativo…</div>;
  if (error && !datos) return <div className="error-msg">Error: {error} <button className="adm-btn sec" onClick={cargar}>Reintentar</button></div>;

  const actualizarCorreo = (clave, registro) => setDatos(d => ({ ...d, correosEnviados: { ...(d.correosEnviados || {}), [clave]: registro } }));
  const actualizarPlantilla = (tipo, plantilla) => setDatos(d => ({ ...d, plantillasCorreo: { ...d.plantillasCorreo, [tipo]: plantilla } }));
  datosGlobales = datos;
  const comunes = { datos, api, usuario, onDesist: actualizarDesist, onCorreo: actualizarCorreo, onPlantilla: actualizarPlantilla };

  return (
    <div>
      <style>{STYLES_ADM}</style>
      <div className="adm-top">
        <div>
          <h2>Administrativo</h2>
          <p className="adm-mini">Datos del Excel al {corta(datos.hoy)} · {datos.proyectos.length} proyectos</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Notificaciones api={api} onAbrir={(rad) => { setTab('ldf'); setRadicadoInicial(rad); }} />
          <button className="adm-btn sec" onClick={() => navigator.clipboard?.writeText(PORTAL_URL)} title={PORTAL_URL}>
            <Link2 size={15} /> Copiar enlace del portal
          </button>
          <button className="adm-btn sec" onClick={cargar} disabled={cargando}><RefreshCw size={15} /> {cargando ? 'Actualizando…' : 'Actualizar'}</button>
        </div>
      </div>

      {datos.columnasNoEncontradas.length > 0 && usuario?.rol === 'admin' && (
        <div className="adm-aviso">
          <b>Columnas del Excel que no encontré:</b> {datos.columnasNoEncontradas.join(', ')}.
          {' '}Mientras falten, {datos.columnasNoEncontradas.includes('fechaAporteValla') && 'no se controla la valla; '}
          {(datos.columnasNoEncontradas.includes('correo')) && 'no se pueden enviar correos; '}
          {(datos.columnasNoEncontradas.includes('documento')) && 'los clientes no pueden consultar en el portal; '}
          revise el nombre de esas columnas en la fila 1.
        </div>
      )}

      {pestanas.length > 1 && (
        <div className="adm-tabs">
          {pestanas.map(id => {
            const a = AREAS[id];
            const Icono = a.icono;
            return (
              <button key={id} className={`adm-tab ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>
                <Icono size={15} /> {a.nombre}{a.responsable && <span className="adm-tab-resp">{a.responsable}</span>}
              </button>
            );
          })}
        </div>
      )}

      {tab === 'resumen' && <Resumen datos={datos} irA={setTab} />}
      {tab === 'ldf' && <Ldf {...comunes} onGuardado={actualizarDocs} radicadoInicial={radicadoInicial} />}
      {tab === 'actas' && <ActasPagos {...comunes} />}
      {tab === 'notificaciones' && <NotificacionActos datos={datos} api={api} token={token}
        onActualizado={(rad, notificacion) => setDatos(d => ({ ...d, proyectos: d.proyectos.map(p => p.radicado === rad ? { ...p, notificacion } : p) }))} />}
      {tab === 'recordatorios' && <Recordatorios datos={datos} api={api} usuario={usuario} onConfig={(config) => setDatos(d => ({ ...d, config }))} />}
    </div>
  );
}

// ============================================
// PIEZAS COMUNES
// ============================================

function EncabezadoArea({ area, descripcion, kpis }) {
  const a = AREAS[area];
  return (
    <div className="adm-area">
      <div className="adm-area-titulo">
        <div>
          <h3>{a.nombre}</h3>
          <p>{descripcion}</p>
        </div>
        {a.responsable && <span className="adm-resp">Responsable: <b>{a.responsable}</b></span>}
      </div>
      <div className="adm-kpis">
        {kpis.map(k => (
          <div key={k.label} className={`adm-kpi ${k.tono || ''}`} onClick={k.onClick} style={k.onClick ? { cursor: 'pointer' } : undefined}>
            <div className="v">{k.valor}</div>
            <div className="l">{k.label}</div>
            {k.nota && <div className="n">{k.nota}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

const plazosDe = (proyectos, tipos) => proyectos
  .flatMap(p => p.vencimientos.filter(v => tipos.includes(v.tipo)).map(v => ({ ...v, p })))
  .sort((a, b) => a.diasRestantes - b.diasRestantes);

const filtrarRango = (filas, rango) => filas.filter(v =>
  rango === 'todos' ? true : rango === 'vencidos' ? v.diasRestantes < 0 : v.diasRestantes >= 0 && v.diasRestantes <= 10);

function Chips({ opciones, valor, onCambio }) {
  return (
    <div className="adm-filtros">
      {opciones.map(([id, n]) => (
        <button key={id} className={`adm-chip ${valor === id ? 'active' : ''}`} onClick={() => onCambio(id)}>{n}</button>
      ))}
    </div>
  );
}

// Texto del recordatorio de un plazo (el que antes se abría en Outlook)
function textoRecordatorio(p, v, usuario, config) {
  const area = ['ldf', 'valla'].includes(v.tipo) ? 'Legal y debida forma' : 'Control de términos';
  const plazo = v.diasRestantes < 0
    ? `venció el ${fechaLarga(v.limite)}`
    : v.diasRestantes === 0 ? `vence hoy, ${fechaLarga(v.limite)}`
    : `vence el ${fechaLarga(v.limite)} (faltan ${v.diasRestantes} días hábiles)`;
  const instrucciones = {
    ldf: 'Recuerde completar los requisitos pendientes para que su solicitud quede radicada en legal y debida forma. Si el plazo vence sin completarlos, la solicitud puede entenderse desistida.',
    valla: 'Recuerde aportar la fotografía de la valla instalada en el predio.',
    pagos: 'Recuerde aportar los soportes de pago de impuestos, expensas y demás obligaciones para que podamos expedir su licencia. Si el plazo vence sin el aporte, la solicitud puede entenderse desistida.',
    acta: v.ampliacion
      ? 'Este es el plazo de la ampliación de términos que solicitó. Recuerde radicar la respuesta al acta de observaciones antes de esta fecha; si vence sin respuesta, la solicitud puede entenderse desistida.'
      : `Recuerde radicar la respuesta al acta de observaciones con las correcciones solicitadas. Si necesita más tiempo, puede solicitar una ampliación de términos de ${config?.diasAmpliacionActa ?? 15} días hábiles, que empiezan a contar al vencerse los ${config?.diasActa ?? 30} días; la solicitud debe radicarse antes del vencimiento. Adjuntamos el formato de solicitud de ampliación de términos para que lo diligencie.`
  }[v.tipo];
  return [
    `Señor(a) ${p.solicitante || 'solicitante'}:`,
    `Le recordamos que el plazo para ${v.etiqueta.charAt(0).toLowerCase() + v.etiqueta.slice(1)} del radicado ${p.radicado} ${plazo}.`,
    v.tipo === 'acta' && v.diasRestantes < 0 ? null : instrucciones,
    `Puede consultar su proyecto en ${PORTAL_URL} con su número de radicado y el nombre del solicitante.`,
    firma(usuario, area)
  ].filter(Boolean).join('\n\n');
}

function Contacto({ v, onCorreo }) {
  const wa = telefonoWhatsapp(v.p.telefono);
  const msg = mensajeCliente(v.p, v);
  return (
    <div className="adm-acciones">
      {wa && <a className="adm-icon-btn wa" href={`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer"><MessageCircle size={14} /> WhatsApp</a>}
      {v.p.correo && onCorreo && <button className="adm-icon-btn" title={`Enviar recordatorio a ${v.p.correo}`} onClick={() => onCorreo(v)}><Mail size={14} /> Correo</button>}
      {!wa && !v.p.correo && <span className="adm-mini" style={{ color: '#c62828' }}>sin contacto</span>}
    </div>
  );
}

// Tabla de plazos del cliente. "desdeLabel" muestra la fecha de inicio del plazo.
function TablaPlazos({ filas, desdeLabel, vacio, accion, correo }) {
  const [redactar, setRedactar] = useState(null);
  return (
    <>
    {redactar && correo && (
      <CorreoModal p={redactar.p} tipo={`recordatorio_${redactar.tipo}`} api={correo.api}
        de={['ldf', 'valla'].includes(redactar.tipo) ? correo.datos.remitentes?.ldf : correo.datos.remitentes?.control}
        asuntoInicial={`Recordatorio: ${redactar.etiqueta} — radicado ${redactar.p.radicado}`}
        textoInicial={textoRecordatorio(redactar.p, redactar, correo.usuario, correo.datos.config)}
        formato={redactar.tipo === 'acta' && !redactar.ampliacion && redactar.diasRestantes >= 0}
        valla={redactar.tipo === 'valla' ? camposValla(correo.datos, redactar.p) : null}
        onEnviado={correo.onCorreo} onCerrar={() => setRedactar(null)} />
    )}
    <div className="table"><table>
      <thead><tr><th>Radicado</th><th>Solicitante</th>{desdeLabel && <th>{desdeLabel}</th>}<th>Fecha límite</th><th>Faltan</th><th>Contacto</th>{accion && <th></th>}</tr></thead>
      <tbody>
        {filas.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', color: '#888' }}>{vacio || 'Nada en este filtro.'}</td></tr>}
        {filas.map((v, i) => (
          <tr key={`${v.p.radicado}-${v.tipo}-${i}`}>
            <td><b>{v.p.radicado}</b><div className="adm-mini">{v.p.estadoLabel}</div></td>
            <td>{v.p.solicitante || '—'}</td>
            {desdeLabel && <td>{corta(v.desde)}</td>}
            <td>{corta(v.limite)}{v.ampliacion && <div><span className="badge purple">con ampliación +15</span></div>}</td>
            <td><span className={`badge ${badgeDias(v.diasRestantes)}`}>{textoDias(v.diasRestantes)}</span></td>
            <td><Contacto v={v} onCorreo={correo ? setRedactar : null} />
              {correo && correo.datos.correosEnviados?.[`${v.p.radicado.toUpperCase().replace(/\s+/g, '')}|recordatorio_${v.tipo}`] &&
                <div className="adm-mini" style={{ marginTop: 4 }}>Recordatorio: {textoEnviado(correo.datos.correosEnviados[`${v.p.radicado.toUpperCase().replace(/\s+/g, '')}|recordatorio_${v.tipo}`])}</div>}
            </td>
            {accion && <td>{accion(v)}</td>}
          </tr>
        ))}
      </tbody>
    </table></div>
    </>
  );
}

// ============================================
// POSIBLES DESISTIMIENTOS
// ============================================
// Plazos del cliente ya vencidos. El equipo marca en qué va la resolución.

const ESTADOS_DESIST = [
  ['pendiente', 'Pendiente', 'red'],
  ['proyectada', 'Resolución proyectada', 'orange'],
  ['notificada', 'Notificada', 'green'],
  ['descartada', 'Descartada (sí aportó)', 'gray']
];

const claveDesist = (radicado, tipo, limite) => `${radicado.toUpperCase().replace(/\s+/g, '')}|${tipo}|${limite}`;

function Desistimientos({ datos, api, onDesist, tipos }) {
  const [verDescartados, setVerDescartados] = useState(false);
  const [guardando, setGuardando] = useState(null);
  const filas = plazosDe(datos.proyectos, tipos)
    .filter(v => v.diasRestantes < 0)
    .map(v => {
      const clave = claveDesist(v.p.radicado, v.tipo, v.limite);
      return { ...v, clave, registro: datos.desistimientos?.[clave] || null };
    })
    .filter(v => verDescartados || v.registro?.estado !== 'descartada');

  const cambiar = async (v, estado) => {
    setGuardando(v.clave);
    try {
      const r = await api('/api/administrativo', {
        method: 'POST',
        body: JSON.stringify({ accion: 'desistimiento', radicado: v.p.radicado, tipo: v.tipo, limite: v.limite, estado })
      });
      onDesist(r.clave, r.registro);
    } catch (e) { alert(e.message); }
    finally { setGuardando(null); }
  };

  return (
    <div className="adm-section">
      <h3><AlertTriangle size={18} /> Posibles desistimientos ({filas.filter(v => !v.registro || v.registro.estado === 'pendiente').length} pendientes)</h3>
      <p className="adm-sub">Plazos vencidos sin que el cliente aportara. Verifique en el expediente antes de proyectar la resolución y vaya marcando el avance.</p>
      <label className="adm-mini" style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 10 }}>
        <input type="checkbox" checked={verDescartados} onChange={e => setVerDescartados(e.target.checked)} /> Mostrar descartados
      </label>
      <div className="table"><table>
        <thead><tr><th>Radicado</th><th>Solicitante</th><th>Plazo vencido</th><th>Venció</th><th>Resolución</th></tr></thead>
        <tbody>
          {filas.length === 0 && <tr><td colSpan={5} style={{ textAlign: 'center', color: '#888' }}>No hay plazos vencidos.</td></tr>}
          {filas.map(v => {
            const estado = v.registro?.estado || 'pendiente';
            return (
              <tr key={v.clave}>
                <td><b>{v.p.radicado}</b></td>
                <td>{v.p.solicitante || '—'}</td>
                <td>{TIPOS[v.tipo]}{v.ampliacion ? ' (con ampliación)' : ''}</td>
                <td>{corta(v.limite)}<div className="adm-mini">hace {-v.diasRestantes} días hábiles</div></td>
                <td>
                  <select className={`adm-select estado-${estado}`} value={estado} disabled={guardando === v.clave} onChange={e => cambiar(v, e.target.value)}>
                    {ESTADOS_DESIST.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
                  </select>
                  {v.registro && <div className="adm-mini">{v.registro.por} · {corta(v.registro.fecha)}</div>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
    </div>
  );
}

// ============================================
// CORREOS PRELLENADOS (faltantes de LDF y acta de observaciones)
// ============================================
// El texto se arma solo con la información del sistema; la persona lo revisa,
// puede ajustarlo y lo envía con un clic desde el buzón de la Curaduría.

const fechaLarga = (s) => {
  if (!s) return '';
  const M = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  return `${parseInt(s.slice(8, 10), 10)} de ${M[parseInt(s.slice(5, 7), 10) - 1]} de ${s.slice(0, 4)}`;
};
const firma = (usuario, area) => `Cordialmente,\n\n${usuario?.nombre || ''}\n${area}\nCuraduría Urbana N.° 2 de Pereira`;

const AREA_CORREO = { faltantes: 'Legal y debida forma', acta: 'Control de términos' };

// Reemplaza {campo} por su valor; los campos desconocidos se dejan tal cual
const rellenar = (plantilla, valores) => String(plantilla || '').replace(/\{([a-z_]+)\}/g, (m, k) => (valores[k] ?? m));

// Fechas como en el acta oficial: "03 Diciembre 2026"
const MESES_ACTA = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const fechaActaTexto = (iso) => (iso ? `${iso.slice(8, 10)} ${MESES_ACTA[parseInt(iso.slice(5, 7), 10) - 1]} ${iso.slice(0, 4)}` : '');
let datosGlobales = {};

// Datos con que arranca el acta en PDF: lo guardado antes o lo que trae el Excel
const camposActa = (datos, p) => ({
  radicado: p.radicado,
  fechaActa: fechaActaTexto(datos.hoy),
  fechaRadicacion: fechaActaTexto(p.fechaRadicacion),
  tratamiento: 'Señor(a):',
  solicitante: String(p.solicitante || '').toUpperCase(),
  identificacion: p.documento || '',
  telefono: p.telefono || '',
  direccion: String(p.direccion || '').toUpperCase(),
  modalidad: String(p.modalidad || '').toUpperCase(),
  matricula: p.matricula || '',
  fichaCatastral: p.fichaCatastral || '',
  arquitectonicas: '',
  estructurales: '',
  fechaLimite: fechaActaTexto(datos.actaLimiteHoy).toUpperCase(),
  curador: 'LUIS FERNANDO MONTES POSADA',
  revisorArq: p.arquitecto || '',
  revisorEst: p.ingeniero || '',
  ...(datos.actas?.[claveRad(p.radicado)] || {})
});

const REVISORES_ARQ = { DMUM: 'Diana Uribe', AMMF: 'Adriana Marulanda', LAA: 'Laura Arandia', MCMF: 'Camila Marulanda', MPMP: 'Maria Paula Montes' };
const REVISORES_EST = { CERA: 'Camilo Rodríguez', JOGL: 'Jorge Obed', ACU: 'Alejandra Calderón' };

const CAMPOS_ACTA_UI = [
  ['fechaActa', 'Fecha del acta'], ['fechaLimite', 'Fecha límite (30 días hábiles)'], ['fechaRadicacion', 'Fecha de radicación'],
  ['tratamiento', 'Tratamiento (Señor:/Señora:)'], ['solicitante', 'Solicitante'], ['identificacion', 'Identificación'],
  ['telefono', 'Teléfono'], ['direccion', 'Dirección del predio'], ['modalidad', 'Solicitud (licencia y modalidad)'],
  ['matricula', 'Matrícula inmobiliaria'], ['fichaCatastral', 'Ficha catastral'], ['curador', 'Curador']
];

function valoresCorreo(tipo, p, usuario, items) {
  const tipoPlazo = tipo === 'acta' ? 'acta' : 'ldf';
  const v = p.vencimientos.find(x => x.tipo === tipoPlazo);
  const comunes = {
    solicitante: p.solicitante || 'solicitante',
    radicado: p.radicado,
    fecha_limite: v ? fechaLarga(v.limite) : '[fecha límite]',
    dias_restantes: v ? String(v.diasRestantes) : '[días]',
    portal: PORTAL_URL,
    firma: firma(usuario, AREA_CORREO[tipo])
  };
  if (tipo === 'acta') {
    return {
      ...comunes,
      solicitante: String(p.solicitante || 'solicitante').toUpperCase(),
      fecha_hoy: fechaActaTexto(datosGlobales.hoy).toUpperCase(),
      fecha_limite: fechaActaTexto(datosGlobales.actaLimiteHoy).toUpperCase()
    };
  }
  const aplicables = (items || []).filter(d => d.estado !== 'no_aplica');
  const faltan = aplicables.filter(d => d.estado !== 'recibido');
  return {
    ...comunes,
    faltantes: faltan.map(d => `• ${d.nombre}${d.nota ? ` — ${d.nota}` : ''}`).join('\n'),
    recibidos: String(aplicables.length - faltan.length),
    total: String(aplicables.length)
  };
}

function correoDesdePlantilla(datos, tipo, p, usuario, items) {
  const pl = datos.plantillasCorreo?.[tipo] || {};
  const valores = valoresCorreo(tipo, p, usuario, items);
  return { asunto: rellenar(pl.asunto, valores), texto: rellenar(pl.texto, valores) };
}

// Editor de la plantilla: Johana edita la de faltantes, Valentina la del acta
const NOMBRES_CAMPO = {
  fecha_hoy: 'Fecha de hoy',
  solicitante: 'Solicitante', radicado: 'Radicado', faltantes: 'Lista de faltantes', recibidos: 'N.° recibidos',
  total: 'N.° requisitos', fecha_limite: 'Fecha límite', dias_restantes: 'Días restantes', portal: 'Enlace al portal',
  firma: 'Firma', observaciones: 'Observaciones (bitácora)'
};

function PlantillaModal({ tipo, datos, api, onGuardada, onCerrar }) {
  const actual = datos.plantillasCorreo[tipo];
  const [asunto, setAsunto] = useState(actual.asunto);
  const [texto, setTexto] = useState(actual.texto);
  const [estado, setEstado] = useState('');
  const area = React.useRef(null);

  const insertar = (campo) => {
    const el = area.current;
    const marca = `{${campo}}`;
    const ini = el?.selectionStart ?? texto.length;
    const fin = el?.selectionEnd ?? texto.length;
    setTexto(texto.slice(0, ini) + marca + texto.slice(fin));
    setTimeout(() => { el?.focus(); el?.setSelectionRange(ini + marca.length, ini + marca.length); }, 0);
  };

  const guardar = async (restaurar = false) => {
    setEstado('guardando');
    try {
      const r = await api('/api/administrativo', { method: 'POST', body: JSON.stringify({ accion: 'plantillaCorreo', tipo, asunto, texto, restaurar }) });
      onGuardada(tipo, r.plantilla);
      if (restaurar) { setAsunto(r.plantilla.asunto); setTexto(r.plantilla.texto); }
      setEstado('ok');
    } catch (e) { setEstado(`Error: ${e.message}`); }
  };

  return (
    <div className="adm-modal-fondo" onClick={onCerrar}>
      <div className="adm-modal" onClick={e => e.stopPropagation()}>
        <h3><Settings size={18} /> Plantilla: {tipo === 'acta' ? 'acta de observaciones' : 'faltantes de legal y debida forma'}</h3>
        <p className="adm-sub">Este es el texto con el que se abre el correo. Los campos entre llaves se llenan solos con los datos de cada radicado. Haga clic en un campo para insertarlo donde está el cursor.</p>
        <div className="adm-campos-chips">
          {datos.camposPlantilla[tipo].map(c => <button key={c} className="adm-chip" onClick={() => insertar(c)}>{NOMBRES_CAMPO[c] || c}</button>)}
        </div>
        <label className="adm-campo">Asunto
          <input value={asunto} onChange={e => setAsunto(e.target.value)} />
        </label>
        <label className="adm-campo">Texto
          <textarea ref={area} value={texto} onChange={e => setTexto(e.target.value)} rows={18} />
        </label>
        {actual.por && <p className="adm-mini" style={{ marginBottom: 10 }}>Última edición: {actual.por} · {new Date(actual.actualizado).toLocaleDateString('es-CO')}</p>}
        {estado === 'ok' && <div className="adm-ok">Plantilla guardada. Los próximos correos usarán este texto.</div>}
        {estado.startsWith('Error') && <p className="error-msg">{estado}</p>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <button className="adm-btn sec" onClick={() => { if (confirm('¿Volver al texto original?')) guardar(true); }}>Restaurar texto original</button>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="adm-btn sec" onClick={onCerrar}>Cerrar</button>
            <button className="adm-btn" onClick={() => guardar(false)} disabled={estado === 'guardando'}><Save size={15} /> {estado === 'guardando' ? 'Guardando…' : 'Guardar plantilla'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- Valla informativa ----------
const MESES_VALLA = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
const fechaValla = (iso) => (iso ? `${parseInt(iso.slice(8, 10), 10)} ${MESES_VALLA[parseInt(iso.slice(5, 7), 10) - 1]} ${iso.slice(0, 4)}` : '');
const claveRad = (r) => String(r || '').toUpperCase().replace(/\s+/g, '');

// Datos con que arranca la valla: lo guardado antes para el radicado o lo que trae el Excel
const camposValla = (datos, p) => ({
  curador: 'Arq. LUIS FERNANDO MONTES POSADA',
  cargo: 'CURADOR URBANO No. 2 DE PEREIRA',
  radicado: p.radicado,
  fecha: fechaValla(p.fechaRadicacion),
  uso: String(p.uso || '').toUpperCase(),
  descripcion: String(p.descripcion || '').toUpperCase(),
  ...(datos.vallas?.[claveRad(p.radicado)] || {})
});

const CAMPOS_VALLA_UI = [
  ['radicado', 'Radicación No.'], ['fecha', 'Fecha de radicación'], ['uso', 'Uso solicitado'],
  ['descripcion', 'Descripción general'], ['curador', 'Curador'], ['cargo', 'Cargo']
];

async function descargarArchivo(api, id) {
  try { window.open((await api(`/api/administrativo?descargar=${encodeURIComponent(id)}`)).url, '_blank'); }
  catch (e) { alert(e.message); }
}

// Abre la pestaña en el mismo clic (si se abre después de esperar al servidor,
// el navegador la bloquea) y luego le pone el PDF. Si no hay pestaña, lo descarga.
const abrirPdf = async (obtener) => {
  let ventana = null;
  try { ventana = window.open('', '_blank'); } catch { ventana = null; }
  if (ventana) {
    try { ventana.document.write('<p style="font-family:sans-serif;padding:24px">Generando el PDF…</p>'); } catch { /* sin acceso */ }
  }
  try {
    const r = await obtener();
    const bytes = Uint8Array.from(atob(r.base64), c => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    if (ventana && !ventana.closed) {
      ventana.location.href = url;
    } else {
      const a = document.createElement('a');
      a.href = url; a.download = r.nombre || 'documento.pdf';
      document.body.appendChild(a); a.click(); a.remove();
    }
    setTimeout(() => URL.revokeObjectURL(url), 120000);
  } catch (e) {
    if (ventana && !ventana.closed) ventana.close();
    throw e;
  }
};

function textoValla(p, usuario) {
  const v = p.vencimientos.find(x => x.tipo === 'valla');
  return [
    `Señor(a) ${p.solicitante || 'solicitante'}:`,
    `Su solicitud con radicado ${p.radicado} quedó radicada en legal y debida forma${p.fechaLegal ? ` el ${fechaLarga(p.fechaLegal)}` : ''}. Adjuntamos la valla informativa de su proyecto.`,
    `Debe instalarla en el sitio de la obra, en un lugar visible desde la vía pública, y enviarnos una fotografía de la valla instalada dentro de los 5 días hábiles siguientes a la radicación en legal y debida forma${v ? ` (a más tardar el ${fechaLarga(v.limite)})` : ''}. De lo contrario, la solicitud se considerará desistida.`,
    'Puede enviar la fotografía respondiendo este correo o a informacion@curaduria2pereira.com.co.',
    `Puede consultar el estado de su proyecto en ${PORTAL_URL} con su número de radicado y el nombre del solicitante.`,
    firma(usuario, 'Legal y debida forma')
  ].join('\n\n');
}

function CorreoModal({ p, tipo, de, asuntoInicial, textoInicial, api, onEnviado, onCerrar, formato, valla, acta }) {
  const [para, setPara] = useState(String(p.correo || '').split(/[;,\s]+/)[0] || '');
  const [asunto, setAsunto] = useState(asuntoInicial);
  const [texto, setTexto] = useState(textoInicial);
  const [estado, setEstado] = useState('');
  const [adjuntarFormato, setAdjuntarFormato] = useState(Boolean(formato));
  const [adjuntarValla, setAdjuntarValla] = useState(Boolean(valla));
  const [vallaCampos, setVallaCampos] = useState(valla || null);
  const [editandoValla, setEditandoValla] = useState(false);
  const [previa, setPrevia] = useState('');
  const verValla = async () => {
    setPrevia('generando');
    try { await abrirPdf(() => api('/api/administrativo', { method: 'POST', body: JSON.stringify({ accion: 'valla', radicado: p.radicado, campos: vallaCampos }) })); setPrevia(''); }
    catch (e) { setPrevia(`Error: ${e.message}`); }
  };
  const pendienteBitacora = texto.includes('[PEGUE AQUÍ');
  const MARCA_BITACORA = '[PEGUE AQUÍ LAS OBSERVACIONES DE LA BITÁCORA]';
  const [bitacora, setBitacora] = useState(null); // { estado, archivo, secciones, error }
  // Acta en PDF: datos editables + observaciones leídas de la bitácora
  const [actaCampos, setActaCampos] = useState(acta || null);
  const [adjuntarActa, setAdjuntarActa] = useState(Boolean(acta));
  const [editandoActa, setEditandoActa] = useState(false);
  const traerBitacora = async (forzar = false) => {
    setBitacora({ estado: 'cargando' });
    try {
      const r = await api('/api/administrativo', { method: 'POST', body: JSON.stringify({ accion: 'bitacora', radicado: p.radicado }) });
      setBitacora({ estado: r.texto ? 'ok' : 'vacia', archivo: r.archivo, secciones: r.secciones, aviso: r.aviso });
      if (r.texto) {
        setActaCampos(c => (forzar || !(c.arquitectonicas || c.estructurales)
          ? { ...c, arquitectonicas: r.arquitectonicas, estructurales: r.estructurales } : c));
      }
    } catch (e) {
      setBitacora({ estado: 'error', error: e.message });
    }
  };
  useEffect(() => { if (tipo === 'acta' && acta) traerBitacora(false); }, []);
  const sinObservaciones = adjuntarActa && actaCampos && !(actaCampos.arquitectonicas || '').trim() && !(actaCampos.estructurales || '').trim();
  const verActa = async () => {
    setPrevia('generando');
    try { await abrirPdf(() => api('/api/administrativo', { method: 'POST', body: JSON.stringify({ accion: 'acta', radicado: p.radicado, campos: actaCampos }) })); setPrevia(''); }
    catch (e) { setPrevia(`Error: ${e.message}`); }
  };

  const enviar = async () => {
    setEstado('enviando');
    try {
      const r = await api('/api/administrativo', { method: 'POST', body: JSON.stringify({ accion: 'enviarCorreo', tipo, radicado: p.radicado, para, asunto, texto, adjuntarFormato, adjuntarValla, vallaCampos, adjuntarActa, actaCampos }) });
      onEnviado(r.clave, r.registro);
      setEstado('ok');
    } catch (e) {
      setEstado(e.message.includes('Mail.Send') ? 'sin_buzon' : `Error: ${e.message}`);
    }
  };

  return (
    <div className="adm-modal-fondo" onClick={onCerrar}>
      <div className="adm-modal" onClick={e => e.stopPropagation()}>
        <h3><Mail size={18} /> {{ acta: 'Enviar acta de observaciones', faltantes: 'Enviar faltantes al cliente', valla: 'Enviar valla informativa' }[tipo] || 'Enviar recordatorio'} — {p.radicado}</h3>
        {estado === 'ok' ? (
          <>
            <div className="adm-ok">Correo enviado a <b>{para}</b>.</div>
            <button className="adm-btn" onClick={onCerrar}>Cerrar</button>
          </>
        ) : (
          <>
            {de && <p className="adm-mini" style={{ marginBottom: 10 }}>De: <b>{de}</b></p>}
            <label className="adm-campo">Para
              <input value={para} onChange={e => setPara(e.target.value)} placeholder="correo@cliente.com" />
            </label>
            <label className="adm-campo">Asunto
              <input value={asunto} onChange={e => setAsunto(e.target.value)} />
            </label>
            <label className="adm-campo">Mensaje <span className="adm-mini">(puede editarlo antes de enviar · **texto** = negrilla · un párrafo que empieza con [rojo] sale en rojo)</span>
              <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={16} />
            </label>
            {actaCampos && (
              <div className="adm-adjunto">
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                  <input type="checkbox" checked={adjuntarActa} onChange={e => setAdjuntarActa(e.target.checked)} />
                  📎 Adjuntar <b>ACTA DE OBSERVACIONES RAD. {actaCampos.radicado}.pdf</b>
                </label>
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <button className="adm-icon-btn" onClick={() => setEditandoActa(!editandoActa)}><Settings size={14} /> {editandoActa ? 'Ocultar acta' : 'Editar acta'}</button>
                  <button className="adm-icon-btn" onClick={verActa} disabled={previa === 'generando'}><FileText size={14} /> {previa === 'generando' ? 'Generando…' : 'Ver PDF'}</button>
                </div>
                {previa.startsWith('Error') && <p className="error-msg">{previa}</p>}
                {editandoActa && (
                  <div className="adm-valla-campos">
                    {CAMPOS_ACTA_UI.map(([k, n]) => (
                      <label key={k} className="adm-campo" style={['direccion', 'modalidad'].includes(k) ? { gridColumn: '1 / -1' } : undefined}>{n}
                        <input value={actaCampos[k] || ''} onChange={e => setActaCampos({ ...actaCampos, [k]: e.target.value })} />
                      </label>
                    ))}
                    {[['revisorArq', 'Revisor arquitectónico (etiqueta en el acta)', REVISORES_ARQ], ['revisorEst', 'Revisor estructural (etiqueta en el acta)', REVISORES_EST]].map(([k, n, opciones]) => (
                      <label key={k} className="adm-campo">{n}
                        <select value={actaCampos[k] || ''} onChange={e => setActaCampos({ ...actaCampos, [k]: e.target.value })} style={{ padding: '10px 12px', border: '1px solid #ddd', borderRadius: 8 }}>
                          <option value="">— Sin etiqueta (línea de firma) —</option>
                          {Object.entries(opciones).map(([ini, nom]) => <option key={ini} value={ini}>{nom} ({ini})</option>)}
                        </select>
                      </label>
                    ))}
                    {[['arquitectonicas', 'Observaciones arquitectónicas'], ['estructurales', 'Observaciones estructurales']].map(([k, n]) => (
                      <label key={k} className="adm-campo" style={{ gridColumn: '1 / -1' }}>{n}
                        <textarea rows={12} value={actaCampos[k] || ''} onChange={e => setActaCampos({ ...actaCampos, [k]: e.target.value })} />
                      </label>
                    ))}
                    <p className="adm-mini" style={{ gridColumn: '1 / -1' }}>
                      "1." empieza una observación numerada, "•" una viñeta, una línea en MAYÚSCULAS terminada en ":" es un subtítulo y **texto** va en negrilla. Los cambios se guardan para este radicado al enviar.
                    </p>
                  </div>
                )}
              </div>
            )}
            {valla && (
              <div className="adm-adjunto">
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                  <input type="checkbox" checked={adjuntarValla} onChange={e => setAdjuntarValla(e.target.checked)} />
                  📎 Adjuntar <b>Valla informativa - radicado {vallaCampos.radicado}.pdf</b>
                </label>
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <button className="adm-icon-btn" onClick={() => setEditandoValla(!editandoValla)}><Settings size={14} /> {editandoValla ? 'Ocultar datos' : 'Editar valla'}</button>
                  <button className="adm-icon-btn" onClick={verValla} disabled={previa === 'generando'}><FileText size={14} /> {previa === 'generando' ? 'Generando…' : 'Ver PDF'}</button>
                </div>
                {previa.startsWith('Error') && <p className="error-msg">{previa}</p>}
                {editandoValla && (
                  <div className="adm-valla-campos">
                    {CAMPOS_VALLA_UI.map(([k, n]) => (
                      <label key={k} className="adm-campo" style={k === 'descripcion' ? { gridColumn: '1 / -1' } : undefined}>{n}
                        {k === 'descripcion'
                          ? <textarea rows={2} value={vallaCampos[k] || ''} onChange={e => setVallaCampos({ ...vallaCampos, [k]: e.target.value.toUpperCase() })} />
                          : <input value={vallaCampos[k] || ''} onChange={e => setVallaCampos({ ...vallaCampos, [k]: k === 'curador' ? e.target.value : e.target.value.toUpperCase() })} />}
                      </label>
                    ))}
                    <p className="adm-mini" style={{ gridColumn: '1 / -1' }}>Los cambios se guardan para este radicado al enviar el correo.</p>
                  </div>
                )}
              </div>
            )}
            {formato && (
              <label className="adm-mini" style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, fontSize: 13 }}>
                <input type="checkbox" checked={adjuntarFormato} onChange={e => setAdjuntarFormato(e.target.checked)} />
                📎 Adjuntar <a href="/formatos/solicitud-ampliacion-terminos.pdf" target="_blank" rel="noreferrer">Solicitud de ampliación de términos.pdf</a>
              </label>
            )}
            {tipo === 'acta' && bitacora && (
              <div className={bitacora.estado === 'ok' ? 'adm-ok' : 'adm-aviso'} style={{ margin: '0 0 12px', fontSize: 13 }}>
                {bitacora.estado === 'cargando' && 'Buscando la bitácora en SharePoint y leyendo las observaciones…'}
                {bitacora.estado === 'ok' && (
                  <>Observaciones del acta tomadas de <a href={bitacora.archivo.url} target="_blank" rel="noreferrer"><b>{bitacora.archivo.nombre}</b></a>:{' '}
                    {bitacora.secciones.map(x => `${x.tipo === 'arquitectonica' ? 'arquitectónica' : 'estructural'} (${x.n} observaciones${x.fecha ? `, ${x.fecha}` : ''})`).join(' y ')}.
                    {' '}Revíselas antes de enviar.</>
                )}
                {bitacora.estado === 'vacia' && <>{bitacora.aviso} <a href={bitacora.archivo.url} target="_blank" rel="noreferrer">Abrir bitácora</a></>}
                {bitacora.estado === 'error' && <>{bitacora.error} Puede escribir las observaciones en "Editar acta".</>}
                {bitacora.estado !== 'cargando' && (
                  <button className="adm-icon-btn" style={{ marginLeft: 8 }} onClick={() => traerBitacora(true)}><RefreshCw size={13} /> Volver a leer</button>
                )}
              </div>
            )}
            {sinObservaciones && bitacora?.estado !== 'cargando' && <div className="adm-aviso" style={{ margin: '0 0 12px' }}>El acta no tiene observaciones. Use "Volver a leer" o escríbalas en "Editar acta".</div>}
            {pendienteBitacora && <div className="adm-aviso" style={{ margin: '0 0 12px' }}>Reemplace el texto entre corchetes por las observaciones de la bitácora antes de enviar.</div>}
            {estado === 'sin_buzon' && (
              <div className="adm-aviso" style={{ margin: '0 0 12px' }}>
                Microsoft todavía no autoriza a la plataforma para enviar correos. Mientras se activa el permiso, puede abrirlo en Outlook o copiar el texto.
                <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                  <a className="adm-btn sec" href={`mailto:${para}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(texto)}`}>Abrir en Outlook</a>
                  <button className="adm-btn sec" onClick={() => navigator.clipboard?.writeText(texto)}>Copiar texto</button>
                </div>
              </div>
            )}
            {estado.startsWith('Error') && <p className="error-msg" style={{ margin: '0 0 12px' }}>{estado}</p>}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="adm-btn sec" onClick={onCerrar}>Cancelar</button>
              <button className="adm-btn" onClick={enviar} disabled={estado === 'enviando' || pendienteBitacora || sinObservaciones || !para}>
                <Send size={15} /> {estado === 'enviando' ? 'Enviando…' : 'Enviar correo'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const textoEnviado = (registro) => registro ? `Enviado el ${new Date(registro.fecha).toLocaleDateString('es-CO')} por ${registro.por}` : '';

// ============================================
// NOTIFICACIONES (archivos que suben los clientes)
// ============================================

function Notificaciones({ api, onAbrir }) {
  const [abierto, setAbierto] = useState(false);
  const [info, setInfo] = useState({ items: [], noLeidas: 0, visto: '' });

  const cargar = () => api('/api/administrativo?notificaciones=1').then(setInfo).catch(() => {});
  useEffect(() => { cargar(); const t = setInterval(cargar, 120000); return () => clearInterval(t); }, []);

  const abrir = () => {
    const nuevo = !abierto;
    setAbierto(nuevo);
    if (nuevo && info.noLeidas) {
      api('/api/administrativo', { method: 'POST', body: JSON.stringify({ accion: 'notificacionesVistas' }) })
        .then(() => setInfo(i => ({ ...i, noLeidas: 0 }))).catch(() => {});
    }
  };

  return (
    <div style={{ position: 'relative' }}>
      <button className="adm-btn sec adm-notif-btn" onClick={abrir} title="Documentos que subieron los clientes">
        <Bell size={15} /> Notificaciones
        {info.noLeidas > 0 && <span className="adm-notif-num">{info.noLeidas}</span>}
      </button>
      {abierto && (
        <div className="adm-notif-panel">
          <h4>Documentos subidos por clientes</h4>
          {info.items.length === 0 && <div className="adm-notif"><small>Todavía no hay documentos subidos desde el portal.</small></div>}
          {info.items.map((n, i) => (
            <div key={i} className={`adm-notif ${n.fecha > info.visto ? 'nueva' : ''}`}>
              <b>{n.radicado}</b> · {n.solicitante || 'Cliente'}
              <small>{n.requisito}</small>
              <small>📎 {n.archivo} · {new Date(n.fecha).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}</small>
              <div className="acc">
                <button className="adm-icon-btn" onClick={() => { setAbierto(false); onAbrir(n.radicado); }}>Abrir lista</button>
                <button className="adm-icon-btn" onClick={() => descargarArchivo(api, n.id)}>⬇ Descargar</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ============================================
// 1. RESUMEN (administradores)
// ============================================

function Resumen({ datos, irA }) {
  const { proyectos, config } = datos;
  const enLdf = proyectos.filter(p => p.ldf?.enCurso && !p.ldf.revisar);
  const porRevisar = proyectos.filter(p => p.documentos.some(d => d.enRevision));
  const ldfVencen = plazosDe(proyectos, ['ldf', 'valla']).filter(v => v.diasRestantes >= 0 && v.diasRestantes <= 5);
  const actas = plazosDe(proyectos, ['acta']);
  const pagos = plazosDe(proyectos, ['pagos']);
  const desist = (tipos) => plazosDe(proyectos, tipos).filter(v => v.diasRestantes < 0)
    .filter(v => !['notificada', 'descartada'].includes(datos.desistimientos?.[claveDesist(v.p.radicado, v.tipo, v.limite)]?.estado)).length;
  const proximos = plazosDe(proyectos, ['ldf', 'valla', 'acta', 'pagos']).filter(v => v.diasRestantes >= 0 && v.diasRestantes <= 5);

  return (
    <>
      <div className="adm-resumen-areas">
        <EncabezadoArea area="ldf" descripcion={`Requisitos (${config.plazoLdfDias} días hábiles) y foto de la valla (${config.diasValla} días desde LDF)`} kpis={[
          { label: 'Esperando LDF', valor: enLdf.length, onClick: () => irA('ldf') },
          { label: 'Archivos por revisar', valor: porRevisar.length, tono: porRevisar.length ? 'azul' : '', onClick: () => irA('ldf') },
          { label: 'Vencen en 5 días', valor: ldfVencen.length, tono: ldfVencen.length ? 'naranja' : '', onClick: () => irA('ldf') },
          { label: 'Posibles desistimientos', valor: desist(['ldf']), tono: desist(['ldf']) ? 'rojo' : '', onClick: () => irA('ldf') }
        ]} />
        <EncabezadoArea area="actas" descripcion={`Respuesta al acta (${config.diasActa} + ${config.diasAmpliacionActa} días hábiles) y pagos`} kpis={[
          { label: 'Actas esperando respuesta', valor: actas.filter(v => v.diasRestantes >= 0).length, onClick: () => irA('actas') },
          { label: 'Pagos pendientes', valor: pagos.filter(v => v.diasRestantes >= 0).length, onClick: () => irA('actas') },
          { label: 'Vencen en 5 días', valor: [...actas, ...pagos].filter(v => v.diasRestantes >= 0 && v.diasRestantes <= 5).length, tono: 'naranja', onClick: () => irA('actas') },
          { label: 'Posibles desistimientos', valor: desist(['acta', 'pagos']), tono: desist(['acta', 'pagos']) ? 'rojo' : '', onClick: () => irA('actas') }
        ]} />
      </div>

      <div className="adm-section">
        <h3><AlertTriangle size={18} /> Todo lo que vence en los próximos 5 días hábiles</h3>
        <div className="table"><table>
          <thead><tr><th>Radicado</th><th>Solicitante</th><th>Plazo</th><th>Responsable</th><th>Fecha límite</th><th>Faltan</th></tr></thead>
          <tbody>
            {proximos.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', color: '#888' }}>Nada vence en los próximos 5 días hábiles.</td></tr>}
            {proximos.slice(0, 20).map((v, i) => (
              <tr key={i}>
                <td><b>{v.p.radicado}</b></td><td>{v.p.solicitante || '—'}</td><td>{TIPOS[v.tipo]}</td>
                <td>{['ldf', 'valla'].includes(v.tipo) ? 'Johana' : 'Valentina'}</td>
                <td>{corta(v.limite)}</td><td><span className={`badge ${badgeDias(v.diasRestantes)}`}>{textoDias(v.diasRestantes)}</span></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </div>
    </>
  );
}

// ============================================
// 3. ACTAS Y PAGOS — Valentina
// ============================================

function ActasPagos({ datos, api, usuario, onDesist, onCorreo, onPlantilla }) {
  const { proyectos, config } = datos;
  const [rangoActas, setRangoActas] = useState('todos');
  const [rangoPagos, setRangoPagos] = useState('todos');
  const [redactar, setRedactar] = useState(null);
  const [editandoPlantilla, setEditandoPlantilla] = useState(false);
  const [buscarActa, setBuscarActa] = useState('');
  const coincidencias = buscarActa.trim().length >= 3
    ? proyectos.filter(p => !['EXPEDIDO', 'NEGADO', 'DESISTIDO'].includes(p.estado) && `${p.radicado} ${p.solicitante}`.toLowerCase().includes(buscarActa.toLowerCase())).slice(0, 6)
    : [];
  const botonActa = (v) => {
    const reg = datos.correosEnviados?.[`${v.p.radicado.toUpperCase().replace(/\s+/g, '')}|acta`];
    return (
      <div>
        <button className="adm-icon-btn" onClick={() => setRedactar(v.p)}><Send size={14} /> Enviar acta</button>
        {reg && <div className="adm-mini" style={{ marginTop: 4 }}>{textoEnviado(reg)}</div>}
      </div>
    );
  };
  const actas = plazosDe(proyectos, ['acta']);
  const pagos = plazosDe(proyectos, ['pagos']);
  const vigentes = (f) => f.filter(v => v.diasRestantes >= 0);
  const pronto = (f) => f.filter(v => v.diasRestantes >= 0 && v.diasRestantes <= 5);
  const OPC = [['todos', 'Vigentes'], ['proximos', 'Próximos 10 días'], ['vencidos', 'Vencidos']];
  const filtrar = (f, r) => r === 'todos' ? vigentes(f) : filtrarRango(f, r);

  return (
    <>
      <EncabezadoArea area="actas"
        descripcion={`El cliente tiene ${config.diasActa} días hábiles desde la notificación del acta (+${config.diasAmpliacionActa} si pide ampliación) y el plazo de pagos que indica el Excel.`}
        kpis={[
          { label: 'Actas esperando respuesta', valor: vigentes(actas).length },
          { label: 'Con ampliación', valor: vigentes(actas).filter(v => v.ampliacion).length, tono: 'morado' },
          { label: 'Actas vencen en 5 días', valor: pronto(actas).length, tono: pronto(actas).length ? 'naranja' : '' },
          { label: 'Pagos pendientes', valor: vigentes(pagos).length },
          { label: 'Pagos vencen en 5 días', valor: pronto(pagos).length, tono: pronto(pagos).length ? 'naranja' : '' },
          { label: 'Plazos vencidos', valor: [...actas, ...pagos].filter(v => v.diasRestantes < 0).length, tono: 'rojo' }
        ]} />

      <div className="adm-section">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
          <h3 style={{ margin: 0 }}><FileText size={18} /> Actas de observaciones</h3>
          <button className="adm-btn sec" onClick={() => setEditandoPlantilla(true)}><Settings size={15} /> Editar plantilla del acta</button>
        </div>
        {editandoPlantilla && <PlantillaModal tipo="acta" datos={datos} api={api} onGuardada={onPlantilla} onCerrar={() => setEditandoPlantilla(false)} />}
        <Chips opciones={OPC} valor={rangoActas} onCambio={setRangoActas} />
        <div className="adm-buscar-acta">
          <input className="search-input" placeholder="Enviar acta de otro radicado: escriba el número o el solicitante" value={buscarActa} onChange={e => setBuscarActa(e.target.value)} />
          {coincidencias.length > 0 && (
            <div className="adm-sugerencias">
              {coincidencias.map(p => (
                <div key={p.radicado} onClick={() => { setRedactar(p); setBuscarActa(''); }}><b>{p.radicado}</b> · {p.solicitante || 'Sin nombre'} · {p.estadoLabel}</div>
              ))}
            </div>
          )}
        </div>
        <TablaPlazos filas={filtrar(actas, rangoActas)} desdeLabel="Notificada" vacio="No hay actas en este filtro." accion={botonActa} correo={{ datos, api, usuario, onCorreo }} />
        {redactar && (
          <CorreoModal p={redactar} tipo="acta" api={api} de={datos.remitentes?.control}
            asuntoInicial={correoDesdePlantilla(datos, 'acta', redactar, usuario).asunto}
            textoInicial={correoDesdePlantilla(datos, 'acta', redactar, usuario).texto}
            acta={camposActa(datos, redactar)}
            onEnviado={onCorreo} onCerrar={() => setRedactar(null)} />
        )}
      </div>

      <div className="adm-section">
        <h3><Clock size={18} /> Pagos</h3>
        <Chips opciones={OPC} valor={rangoPagos} onCambio={setRangoPagos} />
        <TablaPlazos filas={filtrar(pagos, rangoPagos)} vacio="No hay pagos en este filtro." correo={{ datos, api, usuario, onCorreo }} />
      </div>

      <Desistimientos datos={datos} api={api} onDesist={onDesist} tipos={['acta', 'pagos']} />
    </>
  );
}

// ============================================
// NOTIFICACIÓN DE LOS ACTOS ADMINISTRATIVOS
// ============================================
// Licencias y resoluciones (desistimiento, negación) desde su expedición (columna BL).
// Quien notifica registra aquí cada fecha; se escribe directo en el Excel (BM, BN, BP, BQ)
// y los términos se calculan en días hábiles.

const PASOS_NOTIF = {
  notifPersonalEnvio: 'Envío de la citación',
  notifPersonalRecibido: 'Notificación personal (se presentó)',
  notifAvisoEnvio: 'Envío del aviso',
  notifAvisoRecibido: 'Entrega del aviso (según constancia)'
};
const CAMPO_FECHA_NOTIF = { notifPersonalEnvio: 'citacion', notifPersonalRecibido: 'personal', notifAvisoEnvio: 'avisoEnvio', notifAvisoRecibido: 'avisoEntrega' };

const ESTADO_NOTIF_UI = {
  PENDIENTE_CITACION: { color: 'orange', siguiente: ['notifPersonalEnvio'] },
  PENDIENTE_PERSONAL: { color: 'blue', siguiente: ['notifPersonalRecibido'] },
  PENDIENTE_AVISO: { color: 'red', siguiente: ['notifAvisoEnvio', 'notifPersonalRecibido'] },
  AVISO_ENVIADO: { color: 'purple', siguiente: ['notifAvisoRecibido'] },
  NOTIFICADO_PERSONAL: { color: 'green', siguiente: [] },
  NOTIFICADO_AVISO: { color: 'green', siguiente: [] }
};

function RegistroFecha({ p, campo, api, onActualizado, valorInicial, compacto }) {
  const [fecha, setFecha] = useState(valorInicial || '');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const guardar = async (valor) => {
    setGuardando(true); setError('');
    try {
      const r = await api('/api/administrativo', { method: 'POST', body: JSON.stringify({ accion: 'notificacion', radicado: p.radicado, campo, fecha: valor }) });
      onActualizado(p.radicado, r.notificacion);
    } catch (e) { setError(e.message); }
    setGuardando(false);
  };
  return (
    <div style={{ marginBottom: compacto ? 6 : 0 }}>
      <div className="adm-mini" style={{ marginBottom: 2 }}>{PASOS_NOTIF[campo]}</div>
      <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
        <input type="date" value={fecha} max={new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })}
          onChange={e => setFecha(e.target.value)} style={{ padding: '4px 6px', border: '1px solid #ddd', borderRadius: 6, fontSize: 13 }} />
        <button className="adm-icon-btn" disabled={!fecha || guardando || fecha === valorInicial} onClick={() => guardar(fecha)}>
          <Save size={13} /> {guardando ? 'Guardando…' : 'Registrar'}
        </button>
        {valorInicial && (
          <button className="adm-icon-btn" title="Borrar esta fecha del Excel" disabled={guardando}
            onClick={() => { if (window.confirm(`¿Borrar la fecha de "${PASOS_NOTIF[campo]}" del radicado ${p.radicado}?`)) { setFecha(''); guardar(''); } }}>
            <Trash2 size={13} />
          </button>
        )}
      </div>
      {error && <div style={{ color: '#c62828', fontSize: 12, marginTop: 2 }}>{error}</div>}
    </div>
  );
}

// ---------- Correos de citación y aviso (salen de informacion@) ----------

const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const UNIDADES = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince',
  'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis',
  'veintisiete', 'veintiocho', 'veintinueve'];
const DECENAS = { 3: 'treinta', 4: 'cuarenta', 5: 'cincuenta', 6: 'sesenta', 7: 'setenta', 8: 'ochenta', 9: 'noventa' };
const enLetras = (n) => n < 30 ? UNIDADES[n] : `${DECENAS[Math.floor(n / 10)]}${n % 10 ? ` y ${UNIDADES[n % 10]}` : ''}`;
const hoyIso = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
const fechaNotifLarga = (iso) => `${iso.slice(8, 10)} de ${MESES_L[+iso.slice(5, 7) - 1]} de ${iso.slice(0, 4)}`;
const fechaAvisoTitulo = (iso) => `${MESES_L[+iso.slice(5, 7) - 1].toUpperCase()} ${+iso.slice(8, 10)} DE ${iso.slice(0, 4)}`;
// "(30) treinta de noviembre de dos mil veintiséis (2026)"
const fechaEnLetras = (iso) => {
  if (!iso) return '(fecha de la citación)';
  const d = +iso.slice(8, 10), y = +iso.slice(0, 4);
  return `(${iso.slice(8, 10)}) ${d === 1 ? 'primero' : enLetras(d)} de ${MESES_L[+iso.slice(5, 7) - 1]} de dos mil ${enLetras(y - 2000)} (${y})`;
};

const PIE_NOTIF = `La Curaduría 2 Pereira informa que el correo electrónico único y exclusivo para recibir notificaciones es: **informacion@curaduria2pereira.com.co** en el asunto del correo tener presente el número de radicación, el área y/o nombre del profesional al cual va dirigida la comunicación.

Agradecemos la atención prestada y los invitamos hacer uso de nuestros canales de información:
Conmutador: (606) 3419132 - (606) 3419133 · Celular Empresarial: (+57) 3216521692 · WhatsApp: (+57) 3246664725 · Sitio Web: https://curaduria2pereira.com.co

Cordialmente,

Curaduría Urbana N.° 2 de Pereira`;

const RECURSOS_LICENCIA = 'El recurso de apelación podrá interponerse directamente, o como subsidiario del de reposición y, cuando proceda, será obligatorio para acceder a la jurisdicción, el de queja podrá interponerse facultativamente cuando se niegue la apelación (art.25 Decreto 1783 de 2021 art. 76, Código de Procedimiento Administrativo y de lo contencioso Administrativo – Ley 1437 de 2.011), podrán presentarse de manera presencial o electrónica, de conformidad con lo previsto en el Capítulo IV del Código de Procedimiento Administrativo y de lo Contencioso Administrativo, y de las demás normas que reglamentan los procedimientos por medios electrónicos. (Decreto 1783 de 2021 Art. 25).';
const RECURSOS_DESIST = '(Inciso Tercero parágrafo 1 art. 2.2.6.1.2.3.9 Decreto Nacional 1.077 de 2.015).';

function textoNotif(tipo, p, d) {
  const correos = String(p.correo || '').split(/[;,\s]+/).filter(Boolean).join('\n');
  const res = `Resolución N°${d.numero || '(número)'} "${d.titulo || '(título de la resolución)'}"`;
  if (tipo === 'citacion') {
    return `**CITACIÓN PARA NOTIFICACIÓN PERSONAL**

Pereira, ${fechaNotifLarga(hoyIso())}

SEÑOR(A):
**${(p.solicitante || '').toUpperCase()}**
DIRECCIÓN: ${correos}

REF: CITACIÓN NOTIFICACIÓN PERSONAL

En los términos del artículo 68 del Código de Procedimiento Administrativo y de lo Contencioso Administrativo, me permito citarlos a comparecer a este despacho dentro del término de cinco (5) días hábiles siguientes al recibo de esta comunicación para efectos de surtir notificación personal del siguiente acto administrativo:

**${res}**. En el evento de no comparecer le será notificado por Aviso, de conformidad con lo determinado en el artículo 69 de la ley 1437 de 2011.

${PIE_NOTIF}`;
  }
  const recursos = p.notificacion?.tipo?.clave === 'desistimiento' ? RECURSOS_DESIST : RECURSOS_LICENCIA;
  return `**NOTIFICACIÓN POR AVISO**

${fechaAvisoTitulo(hoyIso())}

Para efectos de cumplir la notificación de:
**Resolución N°${d.numero || '(número)'}**
**"${d.titulo || '(título de la resolución)'}"**

DIRECCIÓN: ${correos}

La Curaduría Urbana Segunda de Pereira, con el objeto de dar cumplimiento a lo ordenado por el artículo 69 de la LEY 1437 DE 2011, en concordancia con el artículo 2.2.6.1.2.3.7 del Decreto 1077 de 2015, procede a notificar por medio del presente AVISO a: **${(p.solicitante || '').toUpperCase()}**, quien no compareció a la citación enviada a través del correo electrónico, el día ${fechaEnLetras(p.notificacion?.citacion || d.citacion?.dia)}, para ser notificado del siguiente acto administrativo: ${res}. Proferida por esta curaduría. Contra el presente acto administrativo procede el recurso de reposición ante el curador urbano 2, debiendo interponerse dentro de los diez días hábiles siguientes a su notificación. ${recursos} Se dejará constancia de la entrega de copia íntegra, autentica y gratuita de esta resolución a los notificados. La presente notificación se entiende surtida al finalizar el día siguiente al de la entrega del aviso en el lugar de destino.

${PIE_NOTIF}`;
}

function NotifCorreoModal({ p, tipo, api, token, onEnviado, onCerrar }) {
  const [reg, setReg] = useState(null);
  const [numero, setNumero] = useState('');
  const [titulo, setTitulo] = useState('');
  const [codigo, setCodigo] = useState('');
  const [para, setPara] = useState(String(p.correo || '').split(/[;,\s]+/).filter(Boolean).join(', '));
  const [asunto, setAsunto] = useState(tipo === 'citacion' ? 'CITACIÓN PARA NOTIFICACIÓN PERSONAL' : 'NOTIFICACIÓN POR AVISO');
  const [texto, setTexto] = useState('');
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');
  const [listo, setListo] = useState(null);
  const [deBitacora, setDeBitacora] = useState('');

  useEffect(() => {
    api(`/api/notif-actos?radicado=${encodeURIComponent(p.radicado)}`).then(r => {
      const g = r.registro || {}, sug = r.sugerencia || {};
      const num = g.numero || sug.numero || '';
      const tit = g.titulo || sug.titulo || (p.notificacion?.tipo?.clave === 'desistimiento' ? 'Por el cual se dispone archivo por desistimiento' : '');
      setReg(g); setNumero(num); setTitulo(tit);
      setDeBitacora(!g.numero && (sug.numero || sug.titulo) ? sug.bitacora || 'la bitácora' : '');
      setTexto(textoNotif(tipo, p, { ...g, numero: num, titulo: tit }));
    }).catch(e => setError(e.message));
  }, []);

  const rehacer = (n = numero, t = titulo, g = reg) => setTexto(textoNotif(tipo, p, { ...g, numero: n, titulo: t }));
  const guardarDatos = async () => {
    try { const r = await api('/api/notif-actos', { method: 'POST', body: JSON.stringify({ accion: 'datos', radicado: p.radicado, numero, titulo }) }); setReg(r.registro); rehacer(); }
    catch (e) { setError(e.message); }
  };
  const traerRepositorio = async () => {
    setOcupado('repositorio'); setError('');
    try {
      const r = await api('/api/notif-actos', { method: 'POST', body: JSON.stringify({ accion: 'repositorio', radicado: p.radicado, codigo }) });
      setReg(r.registro);
      if (r.registro.numero && !numero) { setNumero(r.registro.numero); rehacer(r.registro.numero, titulo, r.registro); }
    } catch (e) { setError(e.message); }
    setOcupado('');
  };
  const subir = async (archivo) => {
    if (!archivo) return;
    setOcupado('subiendo'); setError('');
    try {
      const ini = await api('/api/notif-actos', { method: 'POST', body: JSON.stringify({ accion: 'iniciarCarga', radicado: p.radicado, nombre: archivo.name, tamano: archivo.size }) });
      let fin = null;
      for (let i = 0; i < archivo.size; i += ini.tamParte) {
        const trozo = archivo.slice(i, Math.min(i + ini.tamParte, archivo.size));
        const r = await fetch(`/api/notif-actos?carga=${ini.token}&inicio=${i}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream' }, body: trozo });
        const d = await r.json();
        if (!d.success) throw new Error(d.error || 'No se pudo subir');
        if (d.completo) fin = d.registro;
      }
      if (fin) setReg(fin);
    } catch (e) { setError(e.message); }
    setOcupado('');
  };
  const enviar = async () => {
    if (!numero.trim() || !titulo.trim()) { setError('Escriba el número y el título de la resolución'); return; }
    if (tipo === 'aviso' && !reg?.resolucion) { setError('Adjunte la resolución antes de enviar el aviso'); return; }
    setOcupado('enviando'); setError('');
    try {
      await api('/api/notif-actos', { method: 'POST', body: JSON.stringify({ accion: 'datos', radicado: p.radicado, numero, titulo }) });
      const r = await api('/api/notif-actos', { method: 'POST', body: JSON.stringify({ accion: 'enviar', radicado: p.radicado, tipo, para, asunto, texto }) });
      setListo(r);
      if (r.notificacion) onEnviado(p.radicado, r.notificacion);
    } catch (e) { setError(e.message); }
    setOcupado('');
  };

  return (
    <div className="adm-modal-fondo" onClick={onCerrar}>
      <div className="adm-modal" onClick={e => e.stopPropagation()}>
        <h3><Mail size={18} /> {tipo === 'citacion' ? 'Citación para notificación personal' : 'Notificación por aviso'} — {p.radicado}</h3>
        {listo ? (
          <>
            <div className="adm-ok">Correo enviado a <b>{para}</b> desde informacion@. La fecha quedó registrada en el Excel ({tipo === 'citacion' ? 'columna BM' : 'columna BP'}).</div>
            {listo.aviso && <p className="error-msg">{listo.aviso}</p>}
            <button className="adm-btn" onClick={onCerrar}>Cerrar</button>
          </>
        ) : !reg ? <div className="loading">Cargando…</div> : (
          <>
            <p className="adm-mini" style={{ marginBottom: 10 }}>De: <b>informacion@curaduria2pereira.com.co</b> · {p.notificacion?.tipo?.nombre}</p>
            <div className="adm-adjunto" style={{ marginBottom: 12 }}>
              <b style={{ fontSize: 13 }}>Resolución</b>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8, marginTop: 6 }}>
                <label className="adm-campo">Número
                  <input value={numero} onChange={e => setNumero(e.target.value)} onBlur={guardarDatos} placeholder="66001-2-26-3218" />
                </label>
                <label className="adm-campo">Título
                  <input value={titulo} onChange={e => setTitulo(e.target.value)} onBlur={guardarDatos} placeholder="LICENCIA URBANÍSTICA DE CONSTRUCCIÓN Modalidad OBRA NUEVA" />
                </label>
              </div>
              {deBitacora && <div className="adm-mini" style={{ color: '#2e7d32' }}>Número y título tomados de {deBitacora}. Revíselos antes de enviar.</div>}
              {!numero && !deBitacora && <div className="adm-mini" style={{ color: '#f57c00' }}>No encontré el número en la bitácora; escríbalo a mano.</div>}
              <div style={{ fontSize: 13, margin: '6px 0' }}>
                {reg.resolucion
                  ? <>📎 <a href={reg.resolucion.url} target="_blank" rel="noreferrer">{reg.resolucion.nombre}</a> <span className="adm-mini">({(reg.resolucion.tamano / 1048576).toFixed(1)} MB{tipo === 'aviso' ? ' · va adjunta al aviso' : ''})</span></>
                  : <span className="adm-mini">{tipo === 'aviso' ? 'Falta adjuntar la resolución (obligatoria para el aviso).' : 'Opcional en la citación; se usa después en el aviso.'}</span>}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <input value={codigo} onChange={e => setCodigo(e.target.value)} placeholder="Código del repositorio (p. ej. P203N0)" style={{ padding: '6px 8px', border: '1px solid #ddd', borderRadius: 6, fontSize: 13, width: 230 }} />
                <button className="adm-icon-btn" disabled={!codigo.trim() || !!ocupado} onClick={traerRepositorio}>{ocupado === 'repositorio' ? 'Trayendo…' : 'Traer del repositorio'}</button>
                <a className="adm-icon-btn" href="http://repositoriodocumental.com/lf/P2" target="_blank" rel="noreferrer"><Link2 size={13} /> Abrir repositorio</a>
                <label className="adm-icon-btn" style={{ cursor: 'pointer' }}>{ocupado === 'subiendo' ? 'Subiendo…' : 'Subir PDF'}
                  <input type="file" accept="application/pdf" style={{ display: 'none' }} disabled={!!ocupado} onChange={e => subir(e.target.files[0])} />
                </label>
              </div>
            </div>
            <label className="adm-campo">Para <span className="adm-mini">(varios separados por coma)</span>
              <input value={para} onChange={e => setPara(e.target.value)} />
            </label>
            <label className="adm-campo">Asunto
              <input value={asunto} onChange={e => setAsunto(e.target.value)} />
            </label>
            <label className="adm-campo">Mensaje <button className="adm-icon-btn" style={{ marginLeft: 8 }} onClick={(e) => { e.preventDefault(); rehacer(); }}><RefreshCw size={12} /> Rehacer con los datos</button>
              <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={16} />
            </label>
            {error && <p className="error-msg">{error}</p>}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="adm-btn sec" onClick={onCerrar}>Cancelar</button>
              <button className="adm-btn" onClick={enviar} disabled={!!ocupado}><Send size={15} /> {ocupado === 'enviando' ? 'Enviando…' : 'Enviar'}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function NotificacionActos({ datos, api, token, onActualizado }) {
  const { config } = datos;
  const [filtro, setFiltro] = useState('tramite');
  const [buscar, setBuscar] = useState('');
  const [abierto, setAbierto] = useState(null);
  const [correo, setCorreo] = useState(null);
  const lista = datos.proyectos.filter(p => p.notificacion)
    .sort((a, b) => String(a.notificacion.limite || a.notificacion.desde || '9').localeCompare(String(b.notificacion.limite || b.notificacion.desde || '9')));
  const de = (e) => lista.filter(p => p.notificacion.estado === e);
  const alertas = lista.filter(p => p.notificacion.diasRestantes !== null && p.notificacion.diasRestantes <= 1);
  const notificados = lista.filter(p => p.notificacion.terminado);
  const filas = lista.filter(p => {
    const n = p.notificacion;
    if (filtro === 'tramite' && n.terminado) return false;
    if (filtro === 'alertas' && !(n.diasRestantes !== null && n.diasRestantes <= 1)) return false;
    if (!['tramite', 'alertas', 'todos', 'NOTIFICADO'].includes(filtro) && n.estado !== filtro) return false;
    if (filtro === 'NOTIFICADO' && !n.terminado) return false;
    if (buscar.trim() && !`${p.radicado} ${p.solicitante}`.toLowerCase().includes(buscar.trim().toLowerCase())) return false;
    return true;
  });

  return (
    <>
      <EncabezadoArea area="notificaciones"
        descripcion={`Desde la expedición, la Curaduría tiene ${config.diasCitacion || 5} días hábiles para enviar la citación; el interesado tiene ${config.diasPresentarse || 5} días hábiles desde el envío para notificarse personalmente. Si no se presenta, se notifica por aviso. Actos expedidos desde el ${corta(config.notifDesde)}.`}
        kpis={[
          { label: 'Pendientes de citación', valor: de('PENDIENTE_CITACION').length, tono: de('PENDIENTE_CITACION').length ? 'naranja' : '', onClick: () => setFiltro('PENDIENTE_CITACION') },
          { label: 'Esperando notificación personal', valor: de('PENDIENTE_PERSONAL').length, onClick: () => setFiltro('PENDIENTE_PERSONAL') },
          { label: 'Pendientes de aviso', valor: de('PENDIENTE_AVISO').length, tono: de('PENDIENTE_AVISO').length ? 'rojo' : '', onClick: () => setFiltro('PENDIENTE_AVISO') },
          { label: 'Aviso sin constancia', valor: de('AVISO_ENVIADO').length, tono: 'morado', onClick: () => setFiltro('AVISO_ENVIADO') },
          { label: 'Vencen hoy o mañana', valor: alertas.length, tono: alertas.length ? 'rojo' : '', onClick: () => setFiltro('alertas') },
          { label: 'Notificados', valor: notificados.length, onClick: () => setFiltro('NOTIFICADO') }
        ]} />

      {correo && <NotifCorreoModal p={correo.p} tipo={correo.tipo} api={api} token={token} onEnviado={onActualizado} onCerrar={() => setCorreo(null)} />}
      <div className="adm-section">
        <h3><Stamp size={18} /> Notificación de licencias y resoluciones</h3>
        <Chips opciones={[['tramite', 'En trámite'], ['alertas', 'Alertas'], ['PENDIENTE_CITACION', 'Citación'], ['PENDIENTE_PERSONAL', 'Notif. personal'],
          ['PENDIENTE_AVISO', 'Por aviso'], ['AVISO_ENVIADO', 'Sin constancia'], ['NOTIFICADO', 'Notificados'], ['todos', 'Todos']]}
          valor={filtro} onCambio={setFiltro} />
        <input className="search-input" placeholder="Buscar radicado o solicitante" value={buscar} onChange={e => setBuscar(e.target.value)} style={{ marginBottom: 12 }} />
        <div className="table"><table>
          <thead><tr><th>Radicado</th><th>Solicitante</th><th>Expedición</th><th>Estado</th><th>Término</th><th>Registrar</th></tr></thead>
          <tbody>
            {filas.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', color: '#888' }}>Nada en este filtro.</td></tr>}
            {filas.map(p => {
              const n = p.notificacion;
              const ui = ESTADO_NOTIF_UI[n.estado];
              return (
                <tr key={p.radicado}>
                  <td><b>{p.radicado}</b><div className="adm-mini">{n.tipo.nombre}</div></td>
                  <td>{p.solicitante || '—'}<div className="adm-mini">{[p.telefono, p.correo].filter(Boolean).join(' · ')}</div></td>
                  <td>{corta(n.fechaActo)}</td>
                  <td>
                    <span className={`badge ${ui.color}`}>{n.estadoLabel}</span>
                    {n.citacion && <div className="adm-mini">Citación: {corta(n.citacion)}</div>}
                    {n.avisoEnvio && <div className="adm-mini">Aviso: {corta(n.avisoEnvio)}</div>}
                    {n.fechaNotificacion && <div className="adm-mini">Notificado: {corta(n.fechaNotificacion)}</div>}
                  </td>
                  <td>
                    {n.limite ? (<>
                      <div>{n.estado === 'PENDIENTE_CITACION' ? 'Enviar citación' : 'Presentarse'} hasta {corta(n.limite)}</div>
                      <span className={`badge ${badgeDias(n.diasRestantes)}`}>{textoDias(n.diasRestantes)}</span>
                    </>) : n.estado === 'PENDIENTE_AVISO' ? (
                      <div>No se presentó (venció {corta(n.desde)})<div className="adm-mini">{n.diasEsperando} d hábiles esperando el aviso</div></div>
                    ) : '—'}
                  </td>
                  <td style={{ minWidth: 230 }}>
                    {n.estado === 'PENDIENTE_CITACION' && <button className="adm-btn" style={{ marginBottom: 6 }} onClick={() => setCorreo({ p, tipo: 'citacion' })}><Send size={14} /> Enviar citación</button>}
                    {n.estado === 'PENDIENTE_AVISO' && <button className="adm-btn" style={{ marginBottom: 6 }} onClick={() => setCorreo({ p, tipo: 'aviso' })}><Send size={14} /> Enviar aviso</button>}
                    {ui.siguiente.map(c => <RegistroFecha key={c} p={p} campo={c} api={api} onActualizado={onActualizado} valorInicial="" compacto />)}
                    <button className="adm-icon-btn" onClick={() => setAbierto(abierto === p.radicado ? null : p.radicado)}>
                      {abierto === p.radicado ? 'Ocultar fechas' : 'Corregir fechas'}
                    </button>
                    {abierto === p.radicado && (
                      <div style={{ marginTop: 8, padding: 8, background: '#fafafa', borderRadius: 8 }}>
                        {Object.keys(PASOS_NOTIF).map(c => (
                          <RegistroFecha key={`${c}-${n[CAMPO_FECHA_NOTIF[c]] || ''}`} p={p} campo={c} api={api} onActualizado={onActualizado}
                            valorInicial={n[CAMPO_FECHA_NOTIF[c]] || ''} compacto />
                        ))}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
        <p className="adm-mini" style={{ marginTop: 10 }}>
          Las fechas que registre aquí se guardan en el Excel (columnas BM, BN, BP y BQ). La notificación por aviso se entiende surtida al finalizar el día hábil siguiente a la entrega.
        </p>
      </div>
    </>
  );
}

// ============================================
// 2. LEGAL Y DEBIDA FORMA — Johana
// ============================================
// La persona de legal y debida forma tacha lo que el cliente aportó.
// Lo que no está tachado es lo que falta, y eso mismo ve el cliente en el portal.
// Cada cambio se guarda solo (no hay botón de guardar).
// Si el cliente sube un archivo desde el portal, el requisito queda "por revisar":
// Johana lo abre en SharePoint y lo acepta (se tacha) o lo devuelve con una nota.

const resumenDocs = (registro) => {
  const items = registro.items || [];
  const aplicables = items.filter(d => d.estado !== 'no_aplica');
  const listos = aplicables.filter(d => d.estado === 'recibido').length;
  return {
    documentos: items,
    plantilla: registro.plantilla,
    checklist: { total: aplicables.length, listos, faltan: aplicables.length - listos },
    documentosFaltantes: aplicables.length - listos,
    documentosActualizado: registro.actualizado,
    documentosActualizadoPor: registro.actualizadoPor
  };
};

const itemsDePlantilla = (plantillas, clave, previos = []) => {
  const porId = Object.fromEntries(previos.map(d => [d.id, d]));
  const base = (plantillas[clave]?.items || []).map(r => ({
    id: r.id, nombre: r.nombre, detalle: r.detalle || '', condicional: r.condicional,
    estado: porId[r.id]?.estado || 'faltante',
    nota: porId[r.id]?.nota || '',
    recibido: porId[r.id]?.recibido || null
  }));
  // Los requisitos agregados a mano se conservan al cambiar de plantilla
  const propios = previos.filter(d => d.id.startsWith('x'));
  return [...base, ...propios];
};

function Ldf({ datos, api, usuario, onGuardado, onDesist, onCorreo, onPlantilla, radicadoInicial }) {
  const { proyectos, config, plantillas, hoy } = datos;
  const [filtro, setFiltro] = useState('ldf');
  const [devolviendo, setDevolviendo] = useState(null);
  const [redactando, setRedactando] = useState(false);
  const [editandoPlantilla, setEditandoPlantilla] = useState(false);
  const [enviandoValla, setEnviandoValla] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [seleccion, setSeleccion] = useState(null);
  const [items, setItems] = useState([]);
  const [plantilla, setPlantilla] = useState('construccion');
  const [notaAbierta, setNotaAbierta] = useState(null);
  const [nuevo, setNuevo] = useState('');
  const [estadoGuardado, setEstadoGuardado] = useState('');
  const temporizadores = React.useRef({});

  const activos = proyectos.filter(p => !['EXPEDIDO', 'NEGADO', 'DESISTIDO'].includes(p.estado));
  const lista = activos
    .filter(p => filtro === 'todos' ? true : filtro === 'faltan' ? p.checklist.faltan > 0 : filtro === 'revisar' ? p.documentos.some(d => d.enRevision) : p.ldf?.enCurso)
    .filter(p => !busqueda || `${p.radicado} ${p.solicitante}`.toLowerCase().includes(busqueda.toLowerCase()))
    .sort((a, b) => (b.ldf?.enCurso && !b.ldf.revisar ? b.ldf.dias : -1) - (a.ldf?.enCurso && !a.ldf.revisar ? a.ldf.dias : -1))
    .slice(0, 300);
  const proyecto = proyectos.find(p => p.radicado === seleccion);

  const elegir = (p) => {
    const clave = plantillas[p.plantilla] ? p.plantilla : (p.plantillaSugerida || 'construccion');
    setSeleccion(p.radicado);
    setPlantilla(clave);
    setItems(p.documentos.length ? p.documentos.map(d => ({ ...d })) : itemsDePlantilla(plantillas, clave));
    setNotaAbierta(null);
    setEstadoGuardado(p.documentos.length ? '' : 'nuevo');
  };
  // Al abrir desde una notificación, seleccionar ese radicado
  useEffect(() => {
    if (!radicadoInicial) return;
    const p = proyectos.find(x => claveRad(x.radicado) === claveRad(radicadoInicial));
    if (p) { setFiltro('todos'); elegir(p); }
  }, [radicadoInicial]);


  const guardar = (nuevosItems, nuevaPlantilla = plantilla) => {
    setItems(nuevosItems);
    setEstadoGuardado('guardando');
    const radicado = seleccion;
    clearTimeout(temporizadores.current[radicado]);
    temporizadores.current[radicado] = setTimeout(async () => {
      try {
        const { registro } = await api('/api/administrativo', {
          method: 'POST',
          body: JSON.stringify({ accion: 'documentos', radicado, plantilla: nuevaPlantilla, items: nuevosItems })
        });
        onGuardado(radicado.toUpperCase().replace(/\s+/g, ''), registro);
        setEstadoGuardado('ok');
      } catch (e) {
        setEstadoGuardado(`Error: ${e.message}`);
      }
    }, 700);
  };

  const cambiar = (i, cambios) => guardar(items.map((d, j) => (j === i ? { ...d, ...cambios } : d)));
  const tachar = (i) => {
    const d = items[i];
    if (d.estado === 'recibido') cambiar(i, { estado: 'faltante', recibido: null });
    else cambiar(i, { estado: 'recibido', recibido: hoy, enRevision: false });
  };
  const cambiarPlantilla = (clave) => { setPlantilla(clave); guardar(itemsDePlantilla(plantillas, clave, items), clave); };
  const agregar = () => {
    const n = nuevo.trim();
    if (!n || items.some(d => d.nombre.toLowerCase() === n.toLowerCase())) return;
    guardar([...items, { id: `x${Date.now()}`, nombre: n, estado: 'faltante', nota: '', condicional: false }]);
    setNuevo('');
  };

  const aplicables = items.filter(d => d.estado !== 'no_aplica');
  const listos = aplicables.filter(d => d.estado === 'recibido').length;
  const completo = aplicables.length > 0 && listos === aplicables.length;

  const enLdf = proyectos.filter(p => p.ldf?.enCurso && !p.ldf.revisar);
  const porRevisar = proyectos.filter(p => p.documentos.some(d => d.enRevision));
  const plazosLdf = plazosDe(proyectos, ['ldf']);
  const vallas = plazosDe(proyectos, ['valla']);
  const [rangoValla, setRangoValla] = useState('todos');

  return (
    <>
      <EncabezadoArea area="ldf"
        descripcion={`El cliente tiene ${config.plazoLdfDias} días hábiles desde la radicación para completar los requisitos, y ${config.diasValla} días hábiles desde LDF para aportar la foto de la valla.`}
        kpis={[
          { label: 'Esperando LDF', valor: enLdf.length, onClick: () => setFiltro('ldf') },
          { label: 'Archivos por revisar', valor: porRevisar.length, tono: porRevisar.length ? 'azul' : '', onClick: () => setFiltro('revisar') },
          { label: 'Requisitos vencen en 5 días', valor: plazosLdf.filter(v => v.diasRestantes >= 0 && v.diasRestantes <= 5).length, tono: 'naranja' },
          { label: 'Valla pendiente', valor: vallas.filter(v => v.diasRestantes >= 0).length },
          { label: 'Plazos vencidos', valor: [...plazosLdf, ...vallas].filter(v => v.diasRestantes < 0).length, tono: 'rojo' }
        ]} />

      <div className="adm-grid2">
        <div className="adm-section">
          <h3><Search size={18} /> Radicados</h3>
          <input className="search-input" style={{ width: '100%', marginBottom: 10 }} placeholder="Buscar radicado o solicitante" value={busqueda} onChange={e => setBusqueda(e.target.value)} />
          <div className="adm-filtros">
            {[['ldf', 'Esperando LDF'], ['revisar', `Por revisar (${porRevisar.length})`], ['faltan', 'Con faltantes'], ['todos', 'Todos']].map(([id, n]) => (
              <button key={id} className={`adm-chip ${filtro === id ? 'active' : ''}`} onClick={() => setFiltro(id)}>{n}</button>
            ))}
          </div>
          <div className="adm-lista-rad">
            {lista.map(p => (
              <div key={p.radicado} className={`adm-rad ${seleccion === p.radicado ? 'active' : ''}`} onClick={() => elegir(p)}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <b>{p.radicado}</b>
                  {p.ldf?.enCurso && <span className={`badge ${p.ldf.revisar ? 'gray' : badgeSemaforo[p.ldf.semaforo]}`} title={p.ldf.revisar ? 'Revisar fechas en el Excel' : `Día ${p.ldf.dias} de ${p.ldf.plazo}`}>{p.ldf.revisar ? 'revisar' : `${p.ldf.dias}/${p.ldf.plazo} d`}</span>}
                </div>
                <small>{p.solicitante || 'Sin nombre'}</small>
                {p.documentos.some(d => d.enRevision) && <small style={{ color: '#1565c0', fontWeight: 600 }}>📎 {p.documentos.filter(d => d.enRevision).length} archivo(s) nuevo(s) por revisar</small>}
                <small>{p.checklist.total ? `${p.checklist.listos} de ${p.checklist.total} aportados` : 'Lista sin iniciar'} · {p.estadoLabel}</small>
              </div>
            ))}
            {lista.length === 0 && <div className="adm-rad"><small>Sin radicados en este filtro.</small></div>}
          </div>
        </div>

        <div className="adm-section">
          {!proyecto && (
            <p className="adm-sub" style={{ margin: 0 }}>
              Elija un radicado. Tache cada requisito a medida que el cliente lo aporte; lo que quede sin tachar es lo que falta,
              y el cliente lo ve igual en el portal de consulta.
            </p>
          )}
          {proyecto && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <div>
                  <h3 style={{ marginBottom: 4 }}><ClipboardList size={18} /> {proyecto.radicado}</h3>
                  <p className="adm-mini">{proyecto.solicitante || 'Sin nombre'} · radicado el {corta(proyecto.fechaRadicacion)}
                    {proyecto.ldf?.enCurso && !proyecto.ldf.revisar && <> · <b>día {proyecto.ldf.dias} de {proyecto.ldf.plazo}</b> para completar requisitos (vence {corta(proyecto.ldf.limite)})</>}
                    {proyecto.ldf?.revisar && <> · <b>revisar fechas en el Excel</b></>}
                    {proyecto.ldf?.fin && <> · LDF el {corta(proyecto.ldf.fin)}</>}
                  </p>
                  <p className="adm-mini" style={{ marginTop: 4 }}>
                    Tipo de solicitud en el Excel: <b>{proyecto.modalidad || 'sin dato'}</b>
                    {proyecto.plantillaSugerida && plantilla !== proyecto.plantillaSugerida && <> · lista sugerida: {plantillas[proyecto.plantillaSugerida]?.nombre}</>}
                  </p>
                </div>
                <select className="adm-select" value={plantilla} onChange={e => cambiarPlantilla(e.target.value)}>
                  {Object.entries(plantillas).map(([k, v]) => <option key={k} value={k}>{v.nombre}</option>)}
                </select>
              </div>

              <div className="chk-encabezado">
                <span>{plantillas[plantilla]?.nombre.split(' (')[0]} · se radica ante Curaduría Urbana N.° 2 · <b>{listos} de {aplicables.length} aportados</b></span>
                {completo && <span className="badge green">Completo</span>}
              </div>
              <div className="chk-barra"><div style={{ width: `${aplicables.length ? (listos / aplicables.length) * 100 : 0}%` }} /></div>

              <div className="chk-enviar">
                <button className="adm-btn" disabled={completo || !aplicables.length} onClick={() => setRedactando(true)}>
                  <Mail size={15} /> Enviar faltantes al cliente
                </button>
                <button className="adm-btn sec" onClick={() => setEditandoPlantilla(true)}><Settings size={15} /> Editar plantilla</button>
                <button className="adm-btn sec" onClick={() => setEnviandoValla(true)}><Send size={15} /> Enviar valla al cliente</button>
                <span className="adm-mini">
                  {textoEnviado(datos.correosEnviados?.[`${proyecto.radicado.toUpperCase().replace(/\s+/g, '')}|faltantes`]) || 'El correo se arma solo con lo que está sin tachar.'}
                </span>
              </div>
              {enviandoValla && (
                <CorreoModal p={proyecto} tipo="valla" api={api} de={datos.remitentes?.ldf}
                  asuntoInicial={`Valla informativa — radicado ${proyecto.radicado}`}
                  textoInicial={textoValla(proyecto, usuario)}
                  valla={camposValla(datos, proyecto)}
                  onEnviado={onCorreo} onCerrar={() => setEnviandoValla(false)} />
              )}
              {editandoPlantilla && <PlantillaModal tipo="faltantes" datos={datos} api={api} onGuardada={onPlantilla} onCerrar={() => setEditandoPlantilla(false)} />}
              {redactando && (
                <CorreoModal p={proyecto} tipo="faltantes" api={api} de={datos.remitentes?.ldf}
                  asuntoInicial={correoDesdePlantilla(datos, 'faltantes', proyecto, usuario, items).asunto}
                  textoInicial={correoDesdePlantilla(datos, 'faltantes', proyecto, usuario, items).texto}
                  onEnviado={onCorreo} onCerrar={() => setRedactando(false)} />
              )}

              {items.map((d, i) => (
                <div key={d.id} className={`chk-item ${d.estado}`}>
                  <button className={`chk-box ${d.estado === 'recibido' ? 'on' : ''}`} disabled={d.estado === 'no_aplica'} onClick={() => tachar(i)}
                    aria-label={d.estado === 'recibido' ? 'Desmarcar' : 'Marcar como aportado'}>
                    {d.estado === 'recibido' && <CheckCircle size={20} />}
                  </button>
                  <div className="chk-texto" onClick={() => d.estado !== 'no_aplica' && tachar(i)}>
                    <span className="chk-nombre">{d.nombre}</span>
                    {d.detalle && d.estado === 'faltante' && <small className="chk-detalle">{d.detalle}</small>}
                    {d.estado === 'recibido' && d.recibido && <small>Aportado el {corta(d.recibido)}</small>}
                    {d.estado === 'no_aplica' && <small>No aplica para este proyecto</small>}
                    {d.enRevision && <span className="badge blue" style={{ marginTop: 4, display: 'inline-block' }}>Archivo nuevo del cliente — por revisar</span>}
                    {(d.archivos || []).map(a => (
                      <div key={a.id} className="chk-archivo" onClick={e => e.stopPropagation()}>
                        <a href={a.url} target="_blank" rel="noreferrer">📎 {a.nombre}</a> <span>· {corta(a.fecha)}</span>
                        <button className="chk-mini" title="Descargar" onClick={() => descargarArchivo(api, a.id)}>⬇ Descargar</button>
                      </div>
                    ))}
                    {d.enRevision && (
                      <div className="chk-revision" onClick={e => e.stopPropagation()}>
                        <button className="adm-btn" onClick={() => tachar(i)}><CheckCircle size={14} /> Aceptar</button>
                        <button className="adm-btn sec" onClick={() => setDevolviendo(devolviendo === i ? null : i)}>Devolver al cliente</button>
                      </div>
                    )}
                    {devolviendo === i && (
                      <input autoFocus className="chk-input" onClick={e => e.stopPropagation()} placeholder="¿Qué debe corregir? (el cliente lo verá en el portal)"
                        onKeyDown={e => { if (e.key === 'Enter' && e.target.value.trim()) { cambiar(i, { enRevision: false, nota: e.target.value.trim() }); setDevolviendo(null); } }} />
                    )}
                    {d.nota && notaAbierta !== i && <small className="chk-nota">Nota para el cliente: {d.nota}</small>}
                    {notaAbierta === i && (
                      <input autoFocus className="chk-input" onClick={e => e.stopPropagation()} placeholder="Nota para el cliente (p. ej. falta la firma del ingeniero)"
                        defaultValue={d.nota} onBlur={e => { cambiar(i, { nota: e.target.value }); setNotaAbierta(null); }}
                        onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); }} />
                    )}
                  </div>
                  <div className="chk-acciones">
                    {d.condicional && (
                      <button className={`chk-pill ${d.estado === 'no_aplica' ? 'on' : ''}`}
                        onClick={() => cambiar(i, { estado: d.estado === 'no_aplica' ? 'faltante' : 'no_aplica', recibido: null })}>
                        {d.estado === 'no_aplica' ? 'No aplica' : 'Si aplica'}
                      </button>
                    )}
                    <button className="chk-mini" title="Nota para el cliente" onClick={() => setNotaAbierta(notaAbierta === i ? null : i)}><MessageCircle size={15} /></button>
                    {d.id.startsWith('x') && <button className="chk-mini" title="Quitar" onClick={() => guardar(items.filter((_, j) => j !== i))}><Trash2 size={15} /></button>}
                  </div>
                </div>
              ))}

              <div className="adm-agregar">
                <input placeholder="Agregar otro requisito…" value={nuevo} onChange={e => setNuevo(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') agregar(); }} />
                <button className="adm-btn sec" onClick={agregar} disabled={!nuevo.trim()}><Plus size={15} /> Agregar</button>
              </div>

              <p className="adm-mini" style={{ marginTop: 12 }}>
                {estadoGuardado === 'guardando' && 'Guardando…'}
                {estadoGuardado === 'ok' && <span style={{ color: '#388e3c' }}>✓ Guardado. El cliente ya lo ve en el portal.</span>}
                {estadoGuardado === 'nuevo' && 'Lista nueva: se guarda en cuanto tache el primer requisito.'}
                {estadoGuardado.startsWith('Error') && <span style={{ color: '#c62828' }}>{estadoGuardado}</span>}
                {!estadoGuardado && proyecto.documentosActualizado && `Última actualización ${corta(proyecto.documentosActualizado.slice(0, 10))}${proyecto.documentosActualizadoPor ? ` por ${proyecto.documentosActualizadoPor}` : ''}`}
              </p>
            </>
          )}
        </div>
      </div>

      <div className="adm-section">
        <h3><Clock size={18} /> Fotografía de la valla</h3>
        <p className="adm-sub">{config.diasValla} días hábiles desde la fecha de legal y debida forma.</p>
        <Chips opciones={[['todos', 'Vigentes'], ['proximos', 'Próximos 10 días'], ['vencidos', 'Vencidos']]} valor={rangoValla} onCambio={setRangoValla} />
        <TablaPlazos filas={rangoValla === 'todos' ? vallas.filter(v => v.diasRestantes >= 0) : filtrarRango(vallas, rangoValla)} desdeLabel="Fecha LDF" correo={{ datos, api, usuario, onCorreo }}
          vacio={datos.columnasNoEncontradas.includes('fechaAporteValla') ? 'Falta la columna de aporte de valla en el Excel.' : 'No hay vallas pendientes en este filtro.'} />
      </div>

      <Desistimientos datos={datos} api={api} onDesist={onDesist} tipos={['ldf']} />

      <LdfTiempos proyectos={proyectos} config={config} />
    </>
  );
}

function LdfTiempos({ proyectos, config }) {
  const hace30 = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const recientes = proyectos.filter(p => p.ldf?.fin && p.ldf.fin >= hace30 && !p.ldf.revisar).sort((a, b) => b.ldf.fin.localeCompare(a.ldf.fin));
  const dentro = recientes.filter(p => p.ldf.dias <= config.plazoLdfDias).length;
  return (
    <div className="adm-section">
      <h3><CheckCircle size={18} /> Radicados en legal y debida forma en los últimos 30 días ({recientes.length})</h3>
      <p className="adm-sub">{recientes.length ? `${dentro} de ${recientes.length} completaron requisitos dentro de los ${config.plazoLdfDias} días hábiles` : 'Sin datos en el período.'}</p>
      <div className="table"><table>
        <thead><tr><th>Radicado</th><th>Solicitante</th><th>Radicado el</th><th>LDF el</th><th>Días hábiles</th></tr></thead>
        <tbody>
          {recientes.map(p => (
            <tr key={p.radicado}>
              <td><b>{p.radicado}</b></td><td>{p.solicitante || '—'}</td>
              <td>{corta(p.fechaRadicacion)}</td><td>{corta(p.ldf.fin)}</td>
              <td><span className={`badge ${p.ldf.dias > config.plazoLdfDias ? 'red' : 'green'}`}>{p.ldf.dias}</span></td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </div>
  );
}

// ============================================
// 4. RECORDATORIOS (administradores)
// ============================================

const RESULTADOS = { enviado: ['green', 'Enviado'], simulado: ['blue', 'Simulado'], sin_correo: ['orange', 'Sin correo'], error: ['red', 'Error'] };

function Recordatorios({ datos, api, usuario, onConfig }) {
  const [log, setLog] = useState(null);
  const [prueba, setPrueba] = useState(null);
  const [ejecutando, setEjecutando] = useState(false);
  const isoATexto = (l) => (l || []).map(f => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`).join(', ');
  const textoAIso = (t) => String(t || '').split(/[,;\s]+/).map(x => x.trim()).filter(Boolean).map(x => {
    const m = x.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
  }).filter(Boolean);
  const aForm = (config) => ({
    ...config,
    avisosTexto: Object.fromEntries(Object.entries(config.avisos).map(([k, v]) => [k, v.join(', ')])),
    especialesTexto: { habiles: isoATexto(config.diasEspeciales?.habiles), noHabiles: isoATexto(config.diasEspeciales?.noHabiles) }
  });
  const [form, setForm] = useState(() => aForm(datos.config));
  const [guardando, setGuardando] = useState(false);
  const [msg, setMsg] = useState('');
  const esAdmin = usuario?.rol === 'admin';

  useEffect(() => { api('/api/administrativo?log=1').then(d => setLog(d.log)).catch(() => setLog([])); }, []);

  const simular = async () => {
    setEjecutando(true);
    try { setPrueba(await api('/api/recordatorios', { method: 'POST', body: JSON.stringify({ simular: true }) })); }
    catch (e) { setPrueba({ error: e.message }); }
    finally { setEjecutando(false); }
  };

  const guardarConfig = async () => {
    setGuardando(true); setMsg('');
    const aLista = (t) => String(t || '').split(/[,\s]+/).map(Number).filter(n => Number.isInteger(n));
    try {
      const { config } = await api('/api/administrativo', {
        method: 'POST',
        body: JSON.stringify({ accion: 'config', config: { ...form, avisos: Object.fromEntries(['ldf', 'valla', 'acta', 'pagos'].map(t => [t, aLista(form.avisosTexto[t])])), diasEspeciales: { habiles: textoAIso(form.especialesTexto.habiles), noHabiles: textoAIso(form.especialesTexto.noHabiles) } } })
      });
      onConfig(config);
      setForm(aForm(config));
      setMsg('Configuración guardada.');
    } catch (e) { setMsg(`Error: ${e.message}`); }
    finally { setGuardando(false); }
  };

  const activo = datos.config.envioActivo;

  return (
    <>
      <div className={activo ? 'adm-ok' : 'adm-aviso'}>
        {activo
          ? <>Envío automático <b>activo</b>. Todos los días hábiles a las 7:00 a. m. se envían los recordatorios: requisitos y valla desde <b>{datos.remitentes?.ldf}</b>; actas, pagos y cambios de etapa desde <b>{datos.remitentes?.control}</b>.</>
          : <>Envío automático en <b>modo prueba</b>: no sale ningún correo. {!datos.config.envioActivo && 'Actívelo en la configuración cuando haya revisado la simulación.'}</>}
      </div>

      <div className="adm-section">
        <h3><Send size={18} /> ¿Qué se enviaría hoy?</h3>
        <p className="adm-sub">Calcula los recordatorios de plazos y los avisos de cambio de etapa de hoy, sin enviar nada.</p>
        <button className="adm-btn" onClick={simular} disabled={ejecutando}><RefreshCw size={15} /> {ejecutando ? 'Calculando…' : 'Simular recordatorios de hoy'}</button>
        {prueba?.error && <p className="error-msg">{prueba.error}</p>}
        {prueba?.resultados && (
          <div style={{ marginTop: 16 }}>
            <p className="adm-mini" style={{ marginBottom: 10 }}>{prueba.resultados.length} recordatorios: {prueba.totales.simulados} con correo, {prueba.totales.sinCorreo} sin correo registrado.</p>
            <TablaLog filas={prueba.resultados} />
          </div>
        )}
      </div>

      <div className="adm-section">
        <h3><Bell size={18} /> Historial</h3>
        {log === null ? <p className="adm-mini">Cargando…</p> : log.length === 0 ? <p className="adm-mini">Todavía no hay recordatorios registrados.</p> : <TablaLog filas={log.slice(0, 100)} conFecha />}
      </div>

      <div className="adm-section">
        <h3><Settings size={18} /> Configuración {!esAdmin && <span className="adm-mini">(solo lectura)</span>}</h3>
        <div className="adm-form">
          {[['plazoLdfDias', 'Plazo para completar requisitos de LDF (días hábiles desde la radicación)'],
            ['diasValla', 'Plazo para la foto de la valla (días hábiles desde LDF)'],
            ['diasActa', 'Plazo para responder el acta (días hábiles)'],
            ['diasAmpliacionActa', 'Ampliación del acta si la solicitan (días hábiles)']].map(([k, t]) => (
            <label key={k}>{t}
              <input type="number" min={0} max={60} value={form[k]} disabled={!esAdmin} onChange={e => setForm({ ...form, [k]: Number(e.target.value) })} />
            </label>
          ))}
          <label style={{ gridColumn: '1 / -1' }}>Días hábiles adicionales — sábados u otros días que se trabajan (dd/mm/aaaa, separados por coma)
            <input type="text" value={form.especialesTexto.habiles} disabled={!esAdmin} onChange={e => setForm({ ...form, especialesTexto: { ...form.especialesTexto, habiles: e.target.value } })} placeholder="28/11/2026, 12/12/2026" />
          </label>
          <label style={{ gridColumn: '1 / -1' }}>Días NO hábiles adicionales — días de descanso de la Curaduría (dd/mm/aaaa, separados por coma)
            <input type="text" value={form.especialesTexto.noHabiles} disabled={!esAdmin} onChange={e => setForm({ ...form, especialesTexto: { ...form.especialesTexto, noHabiles: e.target.value } })} placeholder="24/12/2026, 31/12/2026" />
          </label>
          {['ldf', 'valla', 'acta', 'pagos'].map(t => (
            <label key={t}>Avisar {TIPOS[t].toLowerCase()} a los (días hábiles antes)
              <input type="text" value={form.avisosTexto[t]} disabled={!esAdmin} onChange={e => setForm({ ...form, avisosTexto: { ...form.avisosTexto, [t]: e.target.value } })} placeholder="10, 5, 2, 0" />
            </label>
          ))}
          <label>Copia oculta interna de cada correo
            <input type="text" value={form.copiaA} disabled={!esAdmin} onChange={e => setForm({ ...form, copiaA: e.target.value })} placeholder="radicacion@curaduria2pereira.com.co" />
          </label>
          <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <input type="checkbox" checked={form.avisosEtapa !== false} disabled={!esAdmin} onChange={e => setForm({ ...form, avisosEtapa: e.target.checked })} />
            Avisar al cliente cuando su proyecto cambie de etapa
          </label>
          <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <input type="checkbox" checked={form.envioActivo} disabled={!esAdmin} onChange={e => setForm({ ...form, envioActivo: e.target.checked })} />
            Enviar correos de verdad (apagar = modo prueba)
          </label>
        </div>
        {esAdmin && (
          <div style={{ marginTop: 16, display: 'flex', gap: 12, alignItems: 'center' }}>
            <button className="adm-btn" onClick={guardarConfig} disabled={guardando}><Save size={15} /> {guardando ? 'Guardando…' : 'Guardar configuración'}</button>
            {msg && <span className="adm-mini" style={{ color: msg.startsWith('Error') ? '#c62828' : '#388e3c' }}>{msg}</span>}
          </div>
        )}
      </div>
    </>
  );
}

function TablaLog({ filas, conFecha }) {
  return (
    <div className="table"><table>
      <thead><tr>{conFecha && <th>Fecha</th>}<th>Radicado</th><th>Solicitante</th><th>Plazo</th><th>Vence</th><th>Días</th><th>Correo</th><th>Resultado</th></tr></thead>
      <tbody>
        {filas.map((r, i) => {
          const [color, texto] = RESULTADOS[r.resultado] || ['gray', r.resultado];
          return (
            <tr key={i}>
              {conFecha && <td className="adm-mini">{new Date(r.fecha).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}</td>}
              <td><b>{r.radicado}</b></td><td>{r.solicitante || '—'}</td><td>{TIPOS[r.tipo]}{r.etapa ? <div className="adm-mini">{r.etapa}</div> : null}</td>
              <td>{r.limite ? corta(r.limite) : '—'}</td><td>{r.diasRestantes ?? '—'}</td><td className="adm-mini">{r.correo || '—'}</td>
              <td><span className={`badge ${color}`} title={r.detalle || ''}>{texto}</span></td>
            </tr>
          );
        })}
      </tbody>
    </table></div>
  );
}
