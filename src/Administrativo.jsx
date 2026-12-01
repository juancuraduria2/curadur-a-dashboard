import React, { useEffect, useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, Cell } from 'recharts';
import { Clock, AlertTriangle, FileText, Bell, Settings, RefreshCw, Save, Plus, Trash2, CheckCircle, Mail, MessageCircle, Link2, Send, Search, ClipboardList } from 'lucide-react';

// ============================================
// MÓDULO ADMINISTRATIVO
// Curaduría Urbana N.° 2 de Pereira
// ============================================
// Acceso: admins y control de términos (el servidor también lo valida).
// Datos: /api/administrativo (Excel + Redis) y /api/recordatorios.
//
// Pestañas:
//  1. Resumen         — indicadores y tiempos de legal y debida forma por mes
//  2. Legal y debida forma — lista de requisitos por radicado: se tacha lo que
//     el cliente aportó; lo que falta queda sin tachar (el cliente la ve en el portal)
//  3. Vencimientos    — valla, pagos y respuesta al acta, con contacto al cliente
//  4. Recordatorios   — prueba de envío, historial y configuración

export const puedeVerAdministrativo = (usuario) => !!usuario && ['admin', 'control', 'legal'].includes(usuario.rol);

const PORTAL_URL = `${typeof window !== 'undefined' ? window.location.origin : ''}/consulta`;
const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const corta = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—');
const TIPOS = { valla: 'Valla', pagos: 'Pagos', acta: 'Respuesta al acta' };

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
.adm-btn.sec { background: #eceff1; color: #333; }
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
.chk-texto small.chk-nota { color: #e65100; }
.chk-input { width: 100%; margin-top: 6px; padding: 7px 9px; border: 1px solid #ddd; border-radius: 6px; font-size: 13px; }
.chk-acciones { display: flex; gap: 6px; align-items: center; flex-shrink: 0; }
.chk-pill { border: 1.5px solid #c58a2e; color: #c58a2e; background: white; border-radius: 16px; padding: 5px 14px; font-size: 13px; cursor: pointer; }
.chk-pill.on { border-color: #90a4ae; color: #90a4ae; }
.chk-mini { border: none; background: none; color: #90a4ae; cursor: pointer; padding: 4px; }
.chk-mini:hover { color: #37474f; }
@media (max-width: 900px) { .adm-grid2 { grid-template-columns: 1fr; } .adm-doc { grid-template-columns: 32px 1fr 32px; } .adm-doc .nota { grid-column: 2 / 4; } }
`;

export default function Administrativo({ token, usuario, onSesionExpirada }) {
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState(usuario?.rol === 'legal' ? 'ldf' : 'resumen');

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

  if (cargando && !datos) return <div className="loading">Cargando módulo administrativo…</div>;
  if (error && !datos) return <div className="error-msg">Error: {error} <button className="adm-btn sec" onClick={cargar}>Reintentar</button></div>;

  const TABS = [
    ['resumen', 'Resumen', ClipboardList],
    ['ldf', 'Legal y debida forma', Clock],
    ['vencimientos', 'Vencimientos', AlertTriangle],
    ['recordatorios', 'Recordatorios', Bell]
  ];

  return (
    <div>
      <style>{STYLES_ADM}</style>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 22 }}>Administrativo</h2>
          <p className="adm-mini">Datos del Excel al {corta(datos.hoy)} · {datos.proyectos.length} proyectos</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="adm-btn sec" onClick={() => navigator.clipboard?.writeText(PORTAL_URL)} title={PORTAL_URL}>
            <Link2 size={15} /> Copiar enlace del portal
          </button>
          <button className="adm-btn sec" onClick={cargar} disabled={cargando}><RefreshCw size={15} /> {cargando ? 'Actualizando…' : 'Actualizar'}</button>
        </div>
      </div>

      {datos.columnasNoEncontradas.length > 0 && (
        <div className="adm-aviso">
          <b>Columnas del Excel que no encontré:</b> {datos.columnasNoEncontradas.join(', ')}.
          {' '}Mientras falten, {datos.columnasNoEncontradas.includes('fechaAporteValla') && 'no se controla la valla; '}
          {(datos.columnasNoEncontradas.includes('correo')) && 'no se pueden enviar correos; '}
          {(datos.columnasNoEncontradas.includes('documento')) && 'los clientes no pueden consultar en el portal; '}
          revise el nombre de esas columnas en la fila 1.
        </div>
      )}

      <div className="adm-tabs">
        {TABS.map(([id, nombre, Icono]) => (
          <button key={id} className={`adm-tab ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>
            <Icono size={15} /> {nombre}
          </button>
        ))}
      </div>

      {tab === 'resumen' && <Resumen datos={datos} irA={setTab} />}
      {tab === 'ldf' && <Ldf datos={datos} api={api} onGuardado={actualizarDocs} />}
      {tab === 'vencimientos' && <Vencimientos datos={datos} />}
      {tab === 'recordatorios' && <Recordatorios datos={datos} api={api} usuario={usuario} onConfig={(config) => setDatos(d => ({ ...d, config }))} />}
    </div>
  );
}

// ============================================
// 1. RESUMEN
// ============================================

function promedio(arr) { return arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null; }

function seriePorMes(proyectos, meta) {
  const hoy = new Date();
  const meses = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1);
    meses.push({ clave: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, mes: `${MESES_CORTOS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}` });
  }
  return meses.map(m => {
    const dias = proyectos.filter(p => p.ldf?.fin && p.ldf.fin.slice(0, 7) === m.clave).map(p => p.ldf.dias);
    const prom = promedio(dias);
    return { mes: m.mes, promedio: prom ?? 0, cantidad: dias.length, fuera: prom !== null && prom > meta };
  });
}

function Resumen({ datos, irA }) {
  const { proyectos, config } = datos;
  const enLdf = proyectos.filter(p => p.ldf?.enCurso);
  const fueraMeta = enLdf.filter(p => p.ldf.dias > config.metaLdfDias);
  const venc = proyectos.flatMap(p => p.vencimientos.map(v => ({ ...v, p })));
  const proximos = venc.filter(v => v.diasRestantes >= 0 && v.diasRestantes <= 5);
  const vencidos = venc.filter(v => v.diasRestantes < 0);
  const sinContacto = [...new Set(venc.filter(v => !v.p.correo && !v.p.telefono).map(v => v.p.radicado))];
  const conDocs = proyectos.filter(p => p.documentosFaltantes > 0);
  const serie = seriePorMes(proyectos, config.metaLdfDias);
  const recientes = proyectos.filter(p => p.ldf?.fin && serie.length).map(p => p.ldf.dias);

  return (
    <>
      <div className="stats-grid">
        <div className="stat-card warning" style={{ cursor: 'pointer' }} onClick={() => irA('ldf')}>
          <h3>En legal y debida forma</h3><div className="value">{enLdf.length}</div>
          <p className="adm-mini">{fueraMeta.length} pasados de la meta ({config.metaLdfDias} d)</p>
        </div>
        <div className="stat-card info">
          <h3>Promedio LDF (último año)</h3><div className="value">{promedio(recientes) ?? '—'}</div>
          <p className="adm-mini">días hábiles de radicación a LDF</p>
        </div>
        <div className="stat-card gold" style={{ cursor: 'pointer' }} onClick={() => irA('vencimientos')}>
          <h3>Vencen en 5 días</h3><div className="value">{proximos.length}</div>
          <p className="adm-mini">valla, pagos y actas</p>
        </div>
        <div className="stat-card" style={{ cursor: 'pointer' }} onClick={() => irA('vencimientos')}>
          <h3>Plazos vencidos</h3><div className="value">{vencidos.length}</div>
          <p className="adm-mini">{sinContacto.length} sin correo ni teléfono</p>
        </div>
        <div className="stat-card gray" style={{ cursor: 'pointer' }} onClick={() => irA('ldf')}>
          <h3>Con requisitos pendientes</h3><div className="value">{conDocs.length}</div>
          <p className="adm-mini">proyectos con lista abierta</p>
        </div>
      </div>

      <div className="chart-card" style={{ marginBottom: 20 }}>
        <h3>Días hábiles promedio de radicación a legal y debida forma (por mes en que se completó)</h3>
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={serie}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="mes" />
            <YAxis allowDecimals={false} />
            <Tooltip formatter={(v, n, it) => [`${v} días (${it.payload.cantidad} proyectos)`, 'Promedio']} />
            <ReferenceLine y={config.metaLdfDias} stroke="#388e3c" strokeDasharray="6 4" label={{ value: `Meta ${config.metaLdfDias}`, position: 'right', fill: '#388e3c', fontSize: 12 }} />
            <Bar dataKey="promedio" radius={[6, 6, 0, 0]}>
              {serie.map((s, i) => <Cell key={i} fill={s.fuera ? '#c62828' : '#1976d2'} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

// ============================================
// 2. LEGAL Y DEBIDA FORMA — lista de requisitos
// ============================================
// La persona de legal y debida forma tacha lo que el cliente aportó.
// Lo que no está tachado es lo que falta, y eso mismo ve el cliente en el portal.
// Cada cambio se guarda solo (no hay botón de guardar).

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
    id: r.id, nombre: r.nombre, condicional: r.condicional,
    estado: porId[r.id]?.estado || 'faltante',
    nota: porId[r.id]?.nota || '',
    recibido: porId[r.id]?.recibido || null
  }));
  // Los requisitos agregados a mano se conservan al cambiar de plantilla
  const propios = previos.filter(d => d.id.startsWith('x'));
  return [...base, ...propios];
};

function Ldf({ datos, api, onGuardado }) {
  const { proyectos, config, plantillas, hoy } = datos;
  const [filtro, setFiltro] = useState('ldf');
  const [busqueda, setBusqueda] = useState('');
  const [seleccion, setSeleccion] = useState(null);
  const [items, setItems] = useState([]);
  const [plantilla, setPlantilla] = useState('edificacion');
  const [notaAbierta, setNotaAbierta] = useState(null);
  const [nuevo, setNuevo] = useState('');
  const [estadoGuardado, setEstadoGuardado] = useState('');
  const temporizadores = React.useRef({});

  const activos = proyectos.filter(p => !['EXPEDIDO', 'NEGADO', 'DESISTIDO'].includes(p.estado));
  const lista = activos
    .filter(p => filtro === 'todos' ? true : filtro === 'faltan' ? p.checklist.faltan > 0 : p.ldf?.enCurso)
    .filter(p => !busqueda || `${p.radicado} ${p.solicitante}`.toLowerCase().includes(busqueda.toLowerCase()))
    .sort((a, b) => (b.ldf?.enCurso ? b.ldf.dias : -1) - (a.ldf?.enCurso ? a.ldf.dias : -1))
    .slice(0, 300);
  const proyecto = proyectos.find(p => p.radicado === seleccion);

  const elegir = (p) => {
    const clave = p.plantilla || p.plantillaSugerida || 'edificacion';
    setSeleccion(p.radicado);
    setPlantilla(clave);
    setItems(p.documentos.length ? p.documentos.map(d => ({ ...d })) : itemsDePlantilla(plantillas, clave));
    setNotaAbierta(null);
    setEstadoGuardado(p.documentos.length ? '' : 'nuevo');
  };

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
    else cambiar(i, { estado: 'recibido', recibido: hoy });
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

  return (
    <>
      <div className="adm-grid2">
        <div className="adm-section">
          <h3><Search size={18} /> Radicados</h3>
          <input className="search-input" style={{ width: '100%', marginBottom: 10 }} placeholder="Buscar radicado o solicitante" value={busqueda} onChange={e => setBusqueda(e.target.value)} />
          <div className="adm-filtros">
            {[['ldf', 'Esperando LDF'], ['faltan', 'Con faltantes'], ['todos', 'Todos']].map(([id, n]) => (
              <button key={id} className={`adm-chip ${filtro === id ? 'active' : ''}`} onClick={() => setFiltro(id)}>{n}</button>
            ))}
          </div>
          <div className="adm-lista-rad">
            {lista.map(p => (
              <div key={p.radicado} className={`adm-rad ${seleccion === p.radicado ? 'active' : ''}`} onClick={() => elegir(p)}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <b>{p.radicado}</b>
                  {p.ldf?.enCurso && <span className={`badge ${badgeSemaforo[p.ldf.semaforo]}`}>{p.ldf.dias} d</span>}
                </div>
                <small>{p.solicitante || 'Sin nombre'}</small>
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
                    {proyecto.ldf?.enCurso && <> · <b>{proyecto.ldf.dias} días hábiles</b> esperando LDF</>}
                    {proyecto.ldf?.fin && <> · LDF el {corta(proyecto.ldf.fin)}</>}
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

              {items.map((d, i) => (
                <div key={d.id} className={`chk-item ${d.estado}`}>
                  <button className={`chk-box ${d.estado === 'recibido' ? 'on' : ''}`} disabled={d.estado === 'no_aplica'} onClick={() => tachar(i)}
                    aria-label={d.estado === 'recibido' ? 'Desmarcar' : 'Marcar como aportado'}>
                    {d.estado === 'recibido' && <CheckCircle size={20} />}
                  </button>
                  <div className="chk-texto" onClick={() => d.estado !== 'no_aplica' && tachar(i)}>
                    <span className="chk-nombre">{d.nombre}</span>
                    {d.estado === 'recibido' && d.recibido && <small>Aportado el {corta(d.recibido)}</small>}
                    {d.estado === 'no_aplica' && <small>No aplica para este proyecto</small>}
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

      <LdfTiempos proyectos={proyectos} config={config} />
    </>
  );
}

function LdfTiempos({ proyectos, config }) {
  const hace30 = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const recientes = proyectos.filter(p => p.ldf?.fin && p.ldf.fin >= hace30).sort((a, b) => b.ldf.fin.localeCompare(a.ldf.fin));
  const dentro = recientes.filter(p => p.ldf.dias <= config.metaLdfDias).length;
  return (
    <div className="adm-section">
      <h3><CheckCircle size={18} /> Completados en los últimos 30 días ({recientes.length})</h3>
      <p className="adm-sub">{recientes.length ? `${Math.round((dentro / recientes.length) * 100)}% dentro de la meta de ${config.metaLdfDias} días · promedio ${promedio(recientes.map(p => p.ldf.dias))} días hábiles` : 'Sin datos en el período.'}</p>
      <div className="table"><table>
        <thead><tr><th>Radicado</th><th>Solicitante</th><th>Radicado el</th><th>LDF el</th><th>Días hábiles</th></tr></thead>
        <tbody>
          {recientes.map(p => (
            <tr key={p.radicado}>
              <td><b>{p.radicado}</b></td><td>{p.solicitante || '—'}</td>
              <td>{corta(p.fechaRadicacion)}</td><td>{corta(p.ldf.fin)}</td>
              <td><span className={`badge ${p.ldf.dias > config.metaLdfDias ? 'red' : 'green'}`}>{p.ldf.dias}</span></td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </div>
  );
}

// ============================================
// 3. VENCIMIENTOS
// ============================================

function Vencimientos({ datos }) {
  const [tipo, setTipo] = useState('todos');
  const [rango, setRango] = useState('proximos');

  const filas = useMemo(() => datos.proyectos
    .flatMap(p => p.vencimientos.map(v => ({ ...v, p })))
    .filter(v => tipo === 'todos' || v.tipo === tipo)
    .filter(v => rango === 'todos' ? true : rango === 'vencidos' ? v.diasRestantes < 0 : v.diasRestantes >= 0 && v.diasRestantes <= 10)
    .sort((a, b) => a.diasRestantes - b.diasRestantes), [datos, tipo, rango]);

  return (
    <div className="adm-section">
      <h3><AlertTriangle size={18} /> Plazos a cargo de los clientes</h3>
      <p className="adm-sub">Los días son hábiles. Los recordatorios por correo salen solos; desde aquí puede escribirle al cliente por WhatsApp.</p>
      <div className="adm-filtros">
        {[['todos', 'Todos'], ['valla', 'Valla'], ['pagos', 'Pagos'], ['acta', 'Respuesta al acta']].map(([id, n]) => (
          <button key={id} className={`adm-chip ${tipo === id ? 'active' : ''}`} onClick={() => setTipo(id)}>{n}</button>
        ))}
        <span style={{ width: 16 }} />
        {[['proximos', 'Próximos 10 días'], ['vencidos', 'Vencidos'], ['todos', 'Todos']].map(([id, n]) => (
          <button key={id} className={`adm-chip ${rango === id ? 'active' : ''}`} onClick={() => setRango(id)}>{n}</button>
        ))}
      </div>
      <div className="table"><table>
        <thead><tr><th>Radicado</th><th>Solicitante</th><th>Plazo</th><th>Fecha límite</th><th>Faltan</th><th>Contacto</th><th></th></tr></thead>
        <tbody>
          {filas.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', color: '#888' }}>Sin plazos en este filtro.</td></tr>}
          {filas.map((v, i) => {
            const wa = telefonoWhatsapp(v.p.telefono);
            const msg = mensajeCliente(v.p, v);
            return (
              <tr key={`${v.p.radicado}-${v.tipo}-${i}`}>
                <td><b>{v.p.radicado}</b><div className="adm-mini">{v.p.estadoLabel}</div></td>
                <td>{v.p.solicitante || '—'}</td>
                <td>{TIPOS[v.tipo]}</td>
                <td>{corta(v.limite)}</td>
                <td><span className={`badge ${badgeDias(v.diasRestantes)}`}>{textoDias(v.diasRestantes)}</span></td>
                <td className="adm-mini">{v.p.correo || <span style={{ color: '#c62828' }}>sin correo</span>}<br />{v.p.telefono || ''}</td>
                <td><div className="adm-acciones">
                  {wa && <a className="adm-icon-btn wa" href={`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer"><MessageCircle size={14} /> WhatsApp</a>}
                  {v.p.correo && <a className="adm-icon-btn" href={`mailto:${v.p.correo}?subject=${encodeURIComponent(`Recordatorio radicado ${v.p.radicado}`)}&body=${encodeURIComponent(msg)}`}><Mail size={14} /></a>}
                </div></td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
    </div>
  );
}

// ============================================
// 4. RECORDATORIOS
// ============================================

const RESULTADOS = { enviado: ['green', 'Enviado'], simulado: ['blue', 'Simulado'], sin_correo: ['orange', 'Sin correo'], error: ['red', 'Error'] };

function Recordatorios({ datos, api, usuario, onConfig }) {
  const [log, setLog] = useState(null);
  const [prueba, setPrueba] = useState(null);
  const [ejecutando, setEjecutando] = useState(false);
  const [form, setForm] = useState(() => ({
    ...datos.config,
    avisosTexto: Object.fromEntries(Object.entries(datos.config.avisos).map(([k, v]) => [k, v.join(', ')]))
  }));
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
        body: JSON.stringify({ accion: 'config', config: { ...form, avisos: { valla: aLista(form.avisosTexto.valla), pagos: aLista(form.avisosTexto.pagos), acta: aLista(form.avisosTexto.acta) } } })
      });
      onConfig(config);
      setForm({ ...config, avisosTexto: Object.fromEntries(Object.entries(config.avisos).map(([k, v]) => [k, v.join(', ')])) });
      setMsg('Configuración guardada.');
    } catch (e) { setMsg(`Error: ${e.message}`); }
    finally { setGuardando(false); }
  };

  const activo = datos.config.envioActivo && datos.correoConfigurado;

  return (
    <>
      <div className={activo ? 'adm-ok' : 'adm-aviso'}>
        {activo
          ? <>Envío automático <b>activo</b>. Todos los días hábiles a las 7:00 a. m. se envían los correos de recordatorio.</>
          : <>Envío automático en <b>modo prueba</b>: no sale ningún correo. {!datos.correoConfigurado && 'Falta configurar el buzón remitente en Microsoft 365. '}{!datos.config.envioActivo && 'Actívelo en la configuración cuando haya revisado la simulación.'}</>}
      </div>

      <div className="adm-section">
        <h3><Send size={18} /> ¿Qué se enviaría hoy?</h3>
        <p className="adm-sub">Calcula los recordatorios de hoy sin enviar nada.</p>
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
          <label>Meta de legal y debida forma (días hábiles)
            <input type="number" min={1} max={30} value={form.metaLdfDias} disabled={!esAdmin} onChange={e => setForm({ ...form, metaLdfDias: Number(e.target.value) })} />
          </label>
          <label>Plazo para la valla si el Excel no trae fecha límite (días hábiles)
            <input type="number" min={1} max={30} value={form.diasValla} disabled={!esAdmin} onChange={e => setForm({ ...form, diasValla: Number(e.target.value) })} />
          </label>
          {['valla', 'pagos', 'acta'].map(t => (
            <label key={t}>Avisar {TIPOS[t].toLowerCase()} a los (días hábiles antes)
              <input type="text" value={form.avisosTexto[t]} disabled={!esAdmin} onChange={e => setForm({ ...form, avisosTexto: { ...form.avisosTexto, [t]: e.target.value } })} placeholder="10, 5, 2, 0" />
            </label>
          ))}
          <label>Copia oculta interna de cada correo
            <input type="text" value={form.copiaA} disabled={!esAdmin} onChange={e => setForm({ ...form, copiaA: e.target.value })} placeholder="radicacion@curaduria2pereira.com.co" />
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
              <td><b>{r.radicado}</b></td><td>{r.solicitante || '—'}</td><td>{TIPOS[r.tipo]}</td>
              <td>{corta(r.limite)}</td><td>{r.diasRestantes}</td><td className="adm-mini">{r.correo || '—'}</td>
              <td><span className={`badge ${color}`} title={r.detalle || ''}>{texto}</span></td>
            </tr>
          );
        })}
      </tbody>
    </table></div>
  );
}
