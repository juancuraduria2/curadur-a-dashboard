import React, { useEffect, useState } from 'react';
import { X, ExternalLink, RefreshCw, FileText, Clock } from 'lucide-react';

// ============================================
// HISTORIAL DEL PROYECTO
// ============================================
// Línea de tiempo del Excel + bitácora del proyecto (Word o PDF en SharePoint).

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fechaCorta = (iso) => (iso ? `${+iso.slice(8, 10)} ${MESES[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}` : '');

const estilosBitacora = `
.bitacora-html { font-size: 14px; line-height: 1.55; color: #333; }
.bitacora-html p { margin: 0 0 8px; }
.bitacora-html ol, .bitacora-html ul { margin: 0 0 10px; padding-left: 22px; }
.bitacora-html li { margin: 0 0 4px; }
.bitacora-html table { border-collapse: collapse; width: 100%; margin: 0 0 12px; }
.bitacora-html td, .bitacora-html th { border: 1px solid #e0e0e0; padding: 6px 8px; vertical-align: top; }
.bitacora-html h1, .bitacora-html h2, .bitacora-html h3, .bitacora-html h4 { color: #c62828; font-size: 15px; margin: 14px 0 8px; }
`;

export default function Historial({ radicado, token, onClose }) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(true);
  const [tab, setTab] = useState('bitacora');

  const cargar = async () => {
    setCargando(true); setError('');
    try {
      const r = await fetch(`/api/historial?radicado=${encodeURIComponent(radicado)}`, { headers: { Authorization: `Bearer ${token}` } });
      const d = await r.json();
      if (!d.success) throw new Error(d.error || 'No se pudo cargar el historial');
      setDatos(d);
      if (!d.bitacora) setTab('tiempo');
    } catch (e) { setError(e.message); }
    setCargando(false);
  };
  useEffect(() => { cargar(); }, [radicado]);
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);

  const p = datos?.proyecto;
  const b = datos?.bitacora;
  const botonTab = (id, texto, Icono) => (
    <button onClick={() => setTab(id)} style={{
      display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, border: 'none', cursor: 'pointer',
      fontWeight: 600, fontSize: 14, background: tab === id ? '#c62828' : '#f1f1f1', color: tab === id ? '#fff' : '#555'
    }}><Icono size={16} />{texto}</button>
  );

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12 }}>
      <style>{estilosBitacora}</style>
      <div onClick={(e) => e.stopPropagation()} style={{ background: '#fff', borderRadius: 12, width: '100%', maxWidth: 900, maxHeight: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 10px 40px rgba(0,0,0,.3)' }}>
        <div style={{ padding: '16px 20px', borderBottom: '4px solid #c62828', display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, color: '#888' }}>Historial del proyecto</div>
            <div style={{ fontSize: 22, fontWeight: 700, color: '#c62828' }}>Radicado {p?.radicado || radicado}</div>
            {p && (
              <div style={{ fontSize: 14, color: '#555', marginTop: 4 }}>
                {p.solicitante}{p.direccion ? ` · ${p.direccion}` : ''}
                <span style={{ marginLeft: 8, background: '#fdecea', color: '#c62828', borderRadius: 6, padding: '2px 8px', fontSize: 12, fontWeight: 600 }}>{p.estado}</span>
                {(p.modalidad || p.descripcion) && <div style={{ fontSize: 13, color: '#777', marginTop: 4 }}>{[p.modalidad, p.descripcion].filter(Boolean).join(' · ')}</div>}
              </div>
            )}
          </div>
          <button onClick={onClose} aria-label="Cerrar" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#777' }}><X size={24} /></button>
        </div>

        <div style={{ padding: '12px 20px', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', borderBottom: '1px solid #eee' }}>
          {botonTab('bitacora', 'Bitácora', FileText)}
          {botonTab('tiempo', 'Línea de tiempo', Clock)}
          <div style={{ flex: 1 }} />
          {b?.webUrl && (
            <a href={b.webUrl} target="_blank" rel="noreferrer" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#1976d2', textDecoration: 'none' }}>
              <ExternalLink size={15} /> Abrir original
            </a>
          )}
          <button onClick={cargar} title="Volver a cargar" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#777' }}><RefreshCw size={17} /></button>
        </div>

        <div style={{ padding: 20, overflowY: 'auto', flex: 1 }}>
          {cargando && <div style={{ color: '#888', padding: 30, textAlign: 'center' }}>Buscando la bitácora en SharePoint…</div>}
          {!cargando && error && <div style={{ background: '#fdecea', color: '#c62828', padding: 14, borderRadius: 8 }}>Error: {error}</div>}

          {!cargando && !error && tab === 'bitacora' && (
            b ? (
              <>
                <div style={{ fontSize: 12, color: '#999', marginBottom: 12 }}>
                  {b.nombre} · actualizada el {fechaCorta(String(b.modificado || '').slice(0, 10))}
                </div>
                {b.html
                  ? <div className="bitacora-html" dangerouslySetInnerHTML={{ __html: b.html }} />
                  : <div className="bitacora-html" style={{ whiteSpace: 'pre-wrap' }}>{b.texto}</div>}
              </>
            ) : (
              <div style={{ color: '#777', padding: 20, textAlign: 'center' }}>
                No se encontró la bitácora de este radicado en SharePoint.
                {datos?.errorBitacora && <div style={{ fontSize: 12, marginTop: 6 }}>{datos.errorBitacora}</div>}
              </div>
            )
          )}

          {!cargando && !error && tab === 'tiempo' && (
            datos?.lineaDeTiempo?.length ? (
              <div style={{ position: 'relative', paddingLeft: 22 }}>
                <div style={{ position: 'absolute', left: 6, top: 6, bottom: 6, width: 2, background: '#f1c4c4' }} />
                {datos.lineaDeTiempo.map((h, i) => (
                  <div key={i} style={{ position: 'relative', marginBottom: 14 }}>
                    <div style={{ position: 'absolute', left: -21, top: 4, width: 12, height: 12, borderRadius: '50%', background: '#c62828', border: '2px solid #fff' }} />
                    <div style={{ fontSize: 12, color: '#999' }}>{fechaCorta(h.fecha)}</div>
                    <div style={{ fontWeight: 600, color: '#333' }}>{h.evento}</div>
                    {h.responsable && <div style={{ fontSize: 13, color: '#666' }}>{h.responsable}</div>}
                  </div>
                ))}
              </div>
            ) : <div style={{ color: '#777', padding: 20, textAlign: 'center' }}>Este radicado no tiene fechas en el Excel de seguimiento.</div>
          )}
        </div>
      </div>
    </div>
  );
}
