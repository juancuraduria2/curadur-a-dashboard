import React, { useState, useEffect } from 'react';
import { Star, Copy, Clock, CheckCircle, FileText, AlertTriangle } from 'lucide-react';
import CargarExpensas from './CargarExpensas.jsx';

// ============================================
// PESTAÑA "ESTRATÉGICOS" DE INGRESOS Y FINANZAS
// ============================================
// Expensas (CV y CF) de los proyectos con CV de 5 millones o más y pronóstico de ingresos.
// Los datos llegan de /api/finanzas?seccion=expensas (solo juanmontes y luisfernando).
// "Copiar lista" copia únicamente los números de radicado, sin valores.

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const pesos = (n) => `$ ${Math.round(Number(n) || 0).toLocaleString('es-CO')}`;
const fecha = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—');
const nombreMes = (k) => `${MESES[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`;
const etiquetaGrupo = (k) => (k === 'vencidos' ? 'Plazo ya vencido' : k === 'sinFecha' ? 'Sin fecha límite' : `Vence en ${nombreMes(k)}`);

const FILTROS = [
  { id: 'porPagar', texto: 'En pagos' },
  { id: 'enTramite', texto: 'En trámite' },
  { id: 'pagado', texto: 'Pagados' },
  { id: 'todos', texto: 'Todos' }
];

export default function Estrategicos({ llamarApi, avisar }) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  const [filtro, setFiltro] = useState('porPagar');
  const [mesCarga, setMesCarga] = useState('');

  const cargar = async () => {
    setError(null);
    try { setDatos(await llamarApi('GET', { seccion: 'expensas' })); } catch (e) { setError(e.message); }
  };
  useEffect(() => { cargar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  if (error) {
    return (
      <div className="fin-aviso error">
        <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <span style={{ flex: 1 }}>No se pudieron cargar las expensas: {error}</span>
        <button className="fin-btn fin-btn-secundario" onClick={cargar}>Reintentar</button>
      </div>
    );
  }
  if (!datos) return <div className="fin-cargando">Cargando proyectos estratégicos...</div>;

  const { filas, pronostico } = datos;
  const subir = <CargarExpensas llamarApi={llamarApi} avisar={avisar} minimo={datos.minimo} onGuardado={cargar} />;
  if (!filas.length) {
    return (
      <div className="fin-vacio">
        <Star size={40} color="#ccc" />
        <h3>Aún no hay expensas cargadas</h3>
        <p>Sube el Excel de radicaciones del mes. Aquí aparecerán los proyectos con cargo variable de {pesos(datos.minimo)} o más.</p>
        {subir}
      </div>
    );
  }

  const mesesCarga = [...new Set(filas.map(f => f.mes))].sort().reverse();
  const delMes = mesCarga ? filas.filter(f => f.mes === mesCarga) : filas;
  const visibles = filtro === 'todos' ? delMes : delMes.filter(f => f.situacion === filtro);
  const orden = (k) => (k === 'vencidos' ? '0' : k === 'sinFecha' ? '9999' : k);
  const grupos = Object.entries(pronostico.porMes).sort(([a], [b]) => orden(a).localeCompare(orden(b)));

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(visibles.map(f => f.radicado).join('\n'));
      avisar({ texto: `${visibles.length} radicados copiados, sin valores`, tipo: 'ok' });
    } catch { avisar({ texto: 'El navegador no permitió copiar', tipo: 'error' }); }
  };

  return (
    <>
      {subir}
      <div className="fin-kpis">
        <div className="fin-kpi naranja">
          <div className="fin-kpi-label"><Clock size={14} />Por entrar (en pagos)</div>
          <div className="fin-kpi-valor">{pesos(pronostico.porPagar)}</div>
          <div className="fin-kpi-sub">CV de proyectos en Pagos sin aporte</div>
        </div>
        <div className="fin-kpi verde">
          <div className="fin-kpi-label"><CheckCircle size={14} />Pagado este mes</div>
          <div className="fin-kpi-valor">{pesos(pronostico.pagadoEsteMes)}</div>
          <div className="fin-kpi-sub">CV según la fecha de aporte de pagos</div>
        </div>
        <div className="fin-kpi azul">
          <div className="fin-kpi-label"><FileText size={14} />Más adelante</div>
          <div className="fin-kpi-valor">{pesos(pronostico.enTramite)}</div>
          <div className="fin-kpi-sub">CV de proyectos que aún no llegan a Pagos</div>
        </div>
      </div>

      {grupos.length > 0 && (
        <div className="fin-card">
          <div className="fin-card-titulo">Pronóstico por fecha límite de pago</div>
          <div className="fin-card-sub">El cliente puede pagar antes; la fecha es el último día que tiene para hacerlo.</div>
          {grupos.map(([k, g]) => (
            <div className="fin-desglose-fila" key={k}>
              <span>{etiquetaGrupo(k)} <span style={{ color: '#999', fontSize: 12 }}>({g.proyectos} {g.proyectos === 1 ? 'proyecto' : 'proyectos'})</span></span>
              <span className="num">{pesos(g.cv)}</span>
            </div>
          ))}
        </div>
      )}

      <div className="fin-card">
        <div className="fin-seccion-cabecera">
          <div className="fin-tabs">
            {FILTROS.map(f => (
              <button key={f.id} className={`fin-tab ${filtro === f.id ? 'active' : ''}`} onClick={() => setFiltro(f.id)}>{f.texto}</button>
            ))}
          </div>
          <div className="fin-selectores">
            <select className="fin-select" aria-label="Mes del Excel" value={mesCarga} onChange={(e) => setMesCarga(e.target.value)}>
              <option value="">Todos los meses</option>
              {mesesCarga.map(m => <option key={m} value={m}>Excel de {nombreMes(m)}</option>)}
            </select>
            <button className="fin-btn fin-btn-oscuro" onClick={copiar} disabled={!visibles.length}><Copy size={15} /> Copiar radicados</button>
          </div>
        </div>
        {visibles.length === 0 ? <div className="fin-vacio-lista">No hay proyectos estratégicos en este grupo.</div> : (
          <div className="fin-tabla">
            <table>
              <thead><tr>
                <th>Radicado</th><th>Estado</th><th>Límite / pago</th><th className="num">CV</th><th className="num">CF</th><th>Marcado en Excel</th>
              </tr></thead>
              <tbody>
                {visibles.map(f => (
                  <tr key={f.radicado}>
                    <td><strong>{f.radicado}</strong></td>
                    <td>{f.estado}</td>
                    <td>{fecha(f.fechaPago || f.limitePago)}</td>
                    <td className="num">{pesos(f.cv)}</td>
                    <td className="num">{pesos(f.cf)}</td>
                    <td>{f.marcado ? 'Sí' : <span style={{ color: '#c62828', fontWeight: 600 }}>Falta</span>}</td>
                  </tr>
                ))}
                <tr className="total">
                  <td colSpan={3}>Total ({visibles.length})</td>
                  <td className="num">{pesos(visibles.reduce((s, f) => s + f.cv, 0))}</td>
                  <td className="num">{pesos(visibles.reduce((s, f) => s + f.cf, 0))}</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
