import React, { useRef, useState } from 'react';
import { Search, FileText, Clock, CheckCircle, Calendar, ArrowLeft, Upload } from 'lucide-react';

// ============================================
// PORTAL DEL CLIENTE — /consulta
// ============================================
// Página pública: el cliente escribe su número de radicado y el nombre
// del solicitante, y ve la etapa de su trámite, el tiempo en legal y
// debida forma, sus próximos vencimientos y los documentos pendientes.
// Los datos vienen de /api/portal.

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fechaLarga = (s) => (s ? `${parseInt(s.slice(8, 10), 10)} de ${MESES[parseInt(s.slice(5, 7), 10) - 1]} de ${s.slice(0, 4)}` : '');

function textoDias(d) {
  if (d < 0) return `Venció hace ${-d} día${d === -1 ? '' : 's'} hábil${d === -1 ? '' : 'es'}`;
  if (d === 0) return 'Vence hoy';
  if (d === 1) return 'Vence mañana';
  return `Faltan ${d} días hábiles`;
}
const colorDias = (d) => (d < 0 ? 'rojo' : d <= 2 ? 'rojo' : d <= 5 ? 'amarillo' : 'verde');

const STYLES_PORTAL = `
.portal { min-height: 100vh; background: #f4f5f7; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #263238; }
.portal * { box-sizing: border-box; }
.portal-header { background: #fff; color: #37474f; padding: 14px 20px; border-bottom: 4px solid #c62828; }
.portal-header-inner { max-width: 760px; margin: 0 auto; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.portal-header h1 { font-size: 18px; margin: 0; font-weight: 600; }
.portal-header p { font-size: 13px; margin: 0; color: #78909c; }
.portal-main { max-width: 760px; margin: 0 auto; padding: 24px 16px 60px; }
.portal-card { background: #fff; border-radius: 14px; padding: 22px; box-shadow: 0 2px 10px rgba(0,0,0,.05); margin-bottom: 16px; }
.portal-card h2 { font-size: 17px; margin: 0 0 6px; }
.portal-card h3 { font-size: 15px; margin: 0 0 12px; display: flex; align-items: center; gap: 8px; color: #37474f; }
.portal-muted { color: #78909c; font-size: 14px; line-height: 1.5; }
.portal-form label { display: block; font-size: 13px; font-weight: 600; color: #546e7a; margin: 14px 0 6px; }
.portal-form input { width: 100%; padding: 13px 14px; border: 1px solid #cfd8dc; border-radius: 10px; font-size: 16px; }
.portal-form input:focus { outline: none; border-color: #c62828; }
.portal-btn { width: 100%; margin-top: 18px; background: #c62828; color: #fff; border: none; padding: 14px; border-radius: 10px; font-size: 15px; font-weight: 600; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 8px; }
.portal-btn:disabled { opacity: .6; cursor: wait; }
.portal-btn.sec { background: #eceff1; color: #37474f; width: auto; padding: 10px 16px; margin: 0 0 16px; font-size: 14px; }
.portal-error { background: #ffebee; color: #b71c1c; padding: 12px 14px; border-radius: 10px; font-size: 14px; margin-top: 14px; }
.portal-dato { display: flex; justify-content: space-between; gap: 12px; padding: 8px 0; border-bottom: 1px solid #f0f0f0; font-size: 14px; }
.portal-dato span:first-child { color: #78909c; }
.portal-dato span:last-child { text-align: right; font-weight: 500; }
.portal-etapa { background: #fff8e1; border-left: 4px solid #f9a825; padding: 14px; border-radius: 8px; margin-top: 14px; }
.portal-etapa.final { background: #e8f5e9; border-left-color: #388e3c; }
.portal-etapa.cerrado { background: #ffebee; border-left-color: #c62828; }
.portal-estado-label { display: block; font-size: 12px; text-transform: uppercase; letter-spacing: .5px; color: #78909c; margin-bottom: 4px; }
.portal-etapa strong { display: block; font-size: 16px; margin-bottom: 4px; }
.portal-linea { display: flex; gap: 4px; margin-top: 18px; }
.portal-paso { flex: 1; text-align: center; font-size: 11px; color: #90a4ae; }
.portal-paso .barra { height: 6px; border-radius: 3px; background: #eceff1; margin-bottom: 6px; }
.portal-paso.hecho .barra { background: #388e3c; }
.portal-paso.actual .barra { background: #f9a825; }
.portal-paso.actual { color: #37474f; font-weight: 600; }
.portal-venc { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 10px; margin-bottom: 8px; }
.portal-venc.verde { background: #e8f5e9; } .portal-venc.amarillo { background: #fff8e1; } .portal-venc.rojo { background: #ffebee; }
.portal-formato { display: inline-block; margin-top: 6px; font-size: 13px; color: #c62828; font-weight: 600; }
.portal-venc b { display: block; font-size: 14px; }
.portal-venc small { color: #607d8b; }
.portal-venc .dias { font-weight: 700; font-size: 13px; text-align: right; white-space: nowrap; }
.portal-venc.rojo .dias { color: #c62828; } .portal-venc.amarillo .dias { color: #e65100; } .portal-venc.verde .dias { color: #2e7d32; }
.portal-doc { display: flex; gap: 10px; padding: 10px 0; border-bottom: 1px solid #f0f0f0; font-size: 14px; }
.portal-doc:last-child { border-bottom: none; }
.portal-doc small { display: block; color: #78909c; margin-top: 2px; }
.portal-barra { height: 6px; background: #eceff1; border-radius: 3px; overflow: hidden; margin: 8px 0 6px; }
.portal-barra div { height: 100%; background: #388e3c; }
.portal-req { display: flex; gap: 12px; align-items: flex-start; padding: 11px 0; border-bottom: 1px solid #f0f0f0; font-size: 14px; }
.portal-req:last-child { border-bottom: none; }
.portal-req .caja { width: 24px; height: 24px; flex-shrink: 0; border: 1.5px solid #607d8b; border-radius: 6px; display: flex; align-items: center; justify-content: center; color: #fff; }
.portal-req.ok .caja { background: #388e3c; border-color: #388e3c; }
.portal-req.ok .nombre { text-decoration: line-through; color: #90a4ae; }
.portal-req small { display: block; font-size: 12px; color: #90a4ae; margin-top: 2px; }
.portal-req small.nota { color: #e65100; }
.portal-req small.revision { color: #1565c0; }
.portal-subir { border: 1px solid #c62828; color: #c62828; background: #fff; border-radius: 8px; padding: 7px 12px; font-size: 13px; cursor: pointer; display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
.portal-subir:disabled { opacity: .5; cursor: wait; }
.portal-progreso { height: 5px; background: #eceff1; border-radius: 3px; margin-top: 6px; overflow: hidden; }
.portal-progreso div { height: 100%; background: #1976d2; transition: width .2s; }
.portal-ldf { display: flex; align-items: center; gap: 16px; }
.portal-ldf .num { font-size: 36px; font-weight: 700; color: #c62828; line-height: 1; }
.portal-ldf .num.ok { color: #388e3c; }
.portal-pie { text-align: center; color: #90a4ae; font-size: 12px; margin-top: 24px; line-height: 1.6; }
`;

export default function Portal() {
  const [radicado, setRadicado] = useState('');
  const [solicitante, setSolicitante] = useState('');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [proyecto, setProyecto] = useState(null);
  const [subiendo, setSubiendo] = useState(null); // { id, progreso, error, ok }
  const archivoRef = useRef(null);
  const requisitoRef = useRef(null);

  const consultar = async (e) => {
    e?.preventDefault();
    setError('');
    setCargando(true);
    try {
      const r = await fetch('/api/portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ radicado, solicitante })
      });
      const data = await r.json();
      if (!data.success) setError(data.error || 'No fue posible consultar.');
      else setProyecto(data.proyecto);
    } catch {
      setError('No fue posible conectarse. Revise su conexión e intente de nuevo.');
    } finally {
      setCargando(false);
    }
  };

  // Sube el archivo en partes de 3,75 MB a través del servidor
  const elegirArchivo = (id) => { requisitoRef.current = id; archivoRef.current.value = ''; archivoRef.current.click(); };
  const subir = async (archivo) => {
    const id = requisitoRef.current;
    if (!archivo || !id) return;
    setSubiendo({ id, progreso: 0 });
    try {
      const r = await fetch('/api/portal', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'iniciarCarga', radicado, solicitante, requisitoId: id, nombre: archivo.name, tamano: archivo.size })
      });
      const ini = await r.json();
      if (!ini.success) throw new Error(ini.error);
      for (let inicio = 0; inicio < archivo.size; inicio += ini.tamParte) {
        const parte = archivo.slice(inicio, Math.min(inicio + ini.tamParte, archivo.size));
        const rp = await fetch(`/api/portal?carga=${ini.token}&inicio=${inicio}`, {
          method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: parte
        });
        const dp = await rp.json();
        if (!dp.success) throw new Error(dp.error);
        setSubiendo({ id, progreso: Math.round(((inicio + parte.size) / archivo.size) * 100) });
      }
      setSubiendo({ id, ok: true });
      await consultar();
    } catch (e) {
      setSubiendo({ id, error: e.message || 'No se pudo subir el archivo.' });
    }
  };

  const p = proyecto;
  const paso = p?.etapa?.paso;

  return (
    <div className="portal">
      <style>{STYLES_PORTAL}</style>
      <header className="portal-header">
        <div className="portal-header-inner">
          <img src="/logo-curaduria2.png" alt="Curaduría 2 Pereira" style={{ height: 44 }} />
          <div className="portal-header-txt">
            <p>Consulta del estado de su trámite</p>
          </div>
        </div>
      </header>

      <main className="portal-main">
        {!p && (
          <div className="portal-card">
            <h2>Consulte su proyecto</h2>
            <p className="portal-muted">Escriba el número de radicado y el nombre del solicitante (persona o empresa) como aparece en el formulario de radicación.</p>
            <form className="portal-form" onSubmit={consultar}>
              <label htmlFor="rad">Número de radicado</label>
              <input id="rad" value={radicado} onChange={e => setRadicado(e.target.value)} placeholder="Ej.: 66001-2-26-0123" autoComplete="off" required />
              <label htmlFor="doc">Nombre del solicitante</label>
              <input id="doc" value={solicitante} onChange={e => setSolicitante(e.target.value)} placeholder="Ej.: Mauricio Arenas Montoya" autoComplete="off" required />
              <button className="portal-btn" disabled={cargando}>
                <Search size={18} /> {cargando ? 'Consultando…' : 'Consultar'}
              </button>
              {error && <div className="portal-error">{error}</div>}
            </form>
          </div>
        )}

        {p && (
          <>
            <button className="portal-btn sec" onClick={() => { setProyecto(null); setSolicitante(''); }}>
              <ArrowLeft size={16} /> Consultar otro radicado
            </button>

            <div className="portal-card">
              <h2>Radicado {p.radicado}</h2>
              {p.solicitante && <div className="portal-dato"><span>Solicitante</span><span>{p.solicitante}</span></div>}
              {p.modalidad && <div className="portal-dato"><span>Trámite</span><span>{p.modalidad}</span></div>}
              {p.direccion && <div className="portal-dato"><span>Predio</span><span>{p.direccion}</span></div>}
              <div className="portal-dato"><span>Fecha de radicación</span><span>{fechaLarga(p.fechaRadicacion)}</span></div>

              <div className={`portal-etapa ${paso === 5 ? 'final' : paso === -1 ? 'cerrado' : ''}`}>
                <span className="portal-estado-label">Estado del proyecto</span>
                <strong>{p.estado || p.etapa.texto}</strong>
                <span className="portal-muted">{p.etapa.detalle}</span>
              </div>

              {paso >= 0 && (
                <div className="portal-linea">
                  {p.etapas.map((nombre, i) => (
                    <div key={nombre} className={`portal-paso ${i < paso || paso === 5 ? 'hecho' : i === paso ? 'actual' : ''}`}>
                      <div className="barra" />{nombre}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {p.ldf && (
              <div className="portal-card">
                <h3><Clock size={18} /> Plazo de legal y debida forma</h3>
                <div className="portal-ldf">
                  <div className={`num ${p.ldf.completada ? 'ok' : ''}`}>{p.ldf.completada ? '✓' : p.ldf.dias}</div>
                  <div className="portal-muted">
                    {p.ldf.completada
                      ? <>Su solicitud quedó radicada en legal y debida forma el <b>{fechaLarga(p.ldf.fecha)}</b>.</>
                      : <>de {p.ldf.plazo} días hábiles que tiene para completar los requisitos. Fecha límite: <b>{fechaLarga(p.ldf.limite)}</b>. Revise abajo la lista de lo que falta.</>}
                  </div>
                </div>
              </div>
            )}

            <div className="portal-card">
              <h3><Calendar size={18} /> Plazos a su cargo</h3>
              {p.vencimientos.length === 0 && <p className="portal-muted">No tiene plazos pendientes en este momento.</p>}
              {p.vencimientos.map(v => (
                <div key={v.tipo} className={`portal-venc ${colorDias(v.diasRestantes)}`}>
                  <div><b>{v.etiqueta}</b><small>Fecha límite: {fechaLarga(v.limite)}{v.ampliacion ? ' (incluye ampliación de 15 días)' : ''}</small>
                    {v.formato && <a className="portal-formato" href={v.formato} target="_blank" rel="noreferrer">Descargar formato de solicitud de ampliación de términos</a>}</div>
                  <div className="dias">{textoDias(v.diasRestantes)}</div>
                </div>
              ))}
            </div>

            <div className="portal-card">
              <h3><FileText size={18} /> Requisitos de legal y debida forma</h3>
              {p.requisitos.length === 0 ? (
                <p className="portal-muted">La Curaduría aún no ha publicado la lista de requisitos de su proyecto.</p>
              ) : (
                <>
                  <p className="portal-muted" style={{ marginBottom: 6 }}>
                    {p.checklist.faltan === 0
                      ? 'Usted aportó todos los requisitos.'
                      : <>Ha aportado <b>{p.checklist.listos} de {p.checklist.total}</b>. Los que aparecen sin tachar son los que faltan.</>}
                  </p>
                  <div className="portal-barra"><div style={{ width: `${p.checklist.total ? (p.checklist.listos / p.checklist.total) * 100 : 0}%` }} /></div>
                  <input ref={archivoRef} type="file" style={{ display: 'none' }} onChange={e => subir(e.target.files[0])}
                    accept=".pdf,.jpg,.jpeg,.png,.heic,.dwg,.dxf,.zip,.rar,.doc,.docx,.xls,.xlsx" />
                  {p.requisitos.map((d, i) => {
                    const s = subiendo?.id === d.id ? subiendo : null;
                    return (
                      <div key={i} className={`portal-req ${d.aportado ? 'ok' : ''}`}>
                        <span className="caja">{d.aportado && <CheckCircle size={16} />}</span>
                        <div style={{ flex: 1 }}>
                          <span className="nombre">{d.nombre}</span>
                          {d.aportado && d.fecha && <small>Aportado el {fechaLarga(d.fecha)}</small>}
                          {!d.aportado && !d.enRevision && d.detalle && <small>{d.detalle}</small>}
                          {!d.aportado && d.enRevision && <small className="revision">Recibimos su archivo. Está en revisión.</small>}
                          {!d.aportado && !d.enRevision && d.nota && <small className="nota">{d.nota}</small>}
                          {!d.aportado && d.archivos.length > 0 && <small>Archivos enviados: {d.archivos.map(a => a.nombre).join(', ')}</small>}
                          {s?.progreso !== undefined && !s.ok && !s.error && <div className="portal-progreso"><div style={{ width: `${s.progreso}%` }} /></div>}
                          {s?.error && <small className="nota">{s.error}</small>}
                        </div>
                        {!d.aportado && (
                          <button className="portal-subir" disabled={!!subiendo && !subiendo.ok && !subiendo.error} onClick={() => elegirArchivo(d.id)}>
                            <Upload size={14} /> {d.archivos.length ? 'Subir otro' : 'Subir'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                  <p className="portal-muted" style={{ fontSize: 12, marginTop: 10 }}>Puede subir PDF, imágenes, planos (DWG) o archivos comprimidos de hasta 100 MB.</p>
                </>
              )}
            </div>

            <p className="portal-pie">
              Información tomada de nuestro sistema al momento de su consulta.<br />
              Los días se cuentan en días hábiles. Para cualquier inquietud comuníquese con la Curaduría.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
