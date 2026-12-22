import React, { useState, useEffect } from 'react';
import ComparativoAnios from './ComparativoAnios.jsx';
import { descargarCSV } from './anios.js';
import CargarExpensas from './CargarExpensas.jsx';
import InformeCurador, { fechaLarga } from './InformeCurador.jsx';
import { Star, Copy, Clock, CheckCircle, FileText, AlertTriangle, Printer, X } from 'lucide-react';

// ============================================
// INGRESOS POR PROYECTO (Ingresos y Finanzas)
// ============================================
// Tres pestañas con los mismos datos: panorama, estrategicos y noEstrategicos.
// Los datos llegan de /api/finanzas?seccion=expensas (solo juanmontes y luisfernando).
// "Copiar radicados" copia únicamente los números, sin valores.

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const pesos = (n) => `$ ${Math.round(Number(n) || 0).toLocaleString('es-CO')}`;
const fecha = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—');
const nombreMes = (k) => (k === 'sinMes' ? 'sin mes' : `${MESES[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`);
const etiquetaGrupo = (k) => (k === 'vencidos' ? 'Plazo ya vencido' : k === 'sinFecha' ? 'Sin fecha límite' : `Vence en ${nombreMes(k)}`);
const orden = (k) => (k === 'vencidos' ? '0' : k === 'sinFecha' ? '9999' : k);
const suma = (lista, campo) => lista.reduce((s, x) => s + (x[campo] || 0), 0);

const TRAMITES = {
  conceptonorma: 'Concepto de norma', conceptosuelo: 'Concepto de uso del suelo', copiaplanos: 'Copia de planos',
  licenciaconstruccion: 'Construcción', licenciaurbanizacion: 'Urbanización', movimientotierra: 'Movimiento de tierra',
  propiedadhorizontal: 'Propiedad horizontal', proyectoetapas: 'Proyecto por etapas', reconocimientos: 'Reconocimiento',
  subdivisionpredios: 'Subdivisión'
};
const nombreTramite = (t) => (t ? t.split(', ').map(x => TRAMITES[x] || x).join(' + ') : '—');

const FILTROS = [
  { id: 'porPagar', texto: 'En pagos' },
  { id: 'enTramite', texto: 'En trámite' },
  { id: 'pagado', texto: 'Pagados' },
  { id: 'todos', texto: 'Todos' }
];

const Indicadores = ({ p }) => (
  <div className="fin-kpis">
    <div className="fin-kpi naranja">
      <div className="fin-kpi-label"><Clock size={14} />Por entrar (en pagos)</div>
      <div className="fin-kpi-valor">{pesos(p.porPagar)}</div>
      <div className="fin-kpi-sub">CV de proyectos en Pagos sin aporte</div>
    </div>
    <div className="fin-kpi verde">
      <div className="fin-kpi-label"><CheckCircle size={14} />Pagado este mes</div>
      <div className="fin-kpi-valor">{pesos(p.pagadoEsteMes)}</div>
      <div className="fin-kpi-sub">CV según la fecha de aporte de pagos</div>
    </div>
    <div className="fin-kpi azul">
      <div className="fin-kpi-label"><FileText size={14} />Más adelante</div>
      <div className="fin-kpi-valor">{pesos(p.enTramite)}</div>
      <div className="fin-kpi-sub">CV de proyectos que aún no llegan a Pagos</div>
    </div>
  </div>
);

const aniosDeMeses = (meses) => [...new Set(meses.map(m => m.mes.slice(0, 4)))].filter(a => /^\d{4}$/.test(a)).sort().reverse();

// ---------- Panorama: los dos grupos lado a lado ----------
function Panorama({ datos, anio, elegirAnio }) {
  const { estrategicos: e, noEstrategicos: n, total: t } = datos.pronostico;
  const limites = [...new Set(Object.keys(t.porMes))].sort((a, b) => orden(a).localeCompare(orden(b)));
  const cv = (g, k) => (g.porMes[k] ? g.porMes[k].cv : 0);
  const filas = [
    ['Por entrar (en pagos)', e.porPagar, n.porPagar, t.porPagar],
    ...limites.map(k => [etiquetaGrupo(k), cv(e, k), cv(n, k), cv(t, k), true]),
    ['Pagado este mes', e.pagadoEsteMes, n.pagadoEsteMes, t.pagadoEsteMes],
    ['Más adelante (en trámite)', e.enTramite, n.enTramite, t.enTramite]
  ];
  const anios = aniosDeMeses(datos.meses);
  const mesesAnio = datos.meses.filter(m => m.mes.startsWith(anio));
  const totalMes = (m) => m.cvEstrategicos + m.cvNoEstrategicos + m.cf + m.cu;
  const cerrados = suma(mesesAnio, 'cvCerrados');
  const estimados = datos.filas.filter(f => f.mesEstimado && f.mes.startsWith(anio)).length;
  return (
    <>
      <Indicadores p={t} />
      <div className="fin-card">
        <div className="fin-card-titulo">Estratégicos y no estratégicos</div>
        <div className="fin-card-sub">Cargo variable (CV) según el estado actual de cada proyecto.</div>
        <div className="fin-tabla"><table>
          <thead><tr><th>Ingreso</th><th className="num">Estratégicos</th><th className="num">No estratégicos</th><th className="num">Total</th></tr></thead>
          <tbody>
            {filas.map(([nombre, a, b, c, detalle]) => (
              <tr key={nombre} style={detalle ? { color: '#777' } : { fontWeight: 600 }}>
                <td style={detalle ? { paddingLeft: 28 } : undefined}>{nombre}</td>
                <td className="num">{pesos(a)}</td><td className="num">{pesos(b)}</td><td className="num">{pesos(c)}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </div>
      <div className="fin-card">
        <div className="fin-seccion-cabecera">
          <div className="fin-card-titulo">Expensas por mes de radicación</div>
          <select className="fin-select" aria-label="Año de radicación" value={anio} onChange={(ev) => elegirAnio(ev.target.value)}>
            {anios.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
        <div className="fin-card-sub">
          Lo que se liquida a los proyectos radicados cada mes, no lo que ya se recaudó.
          {cerrados > 0 && ` No incluye ${pesos(cerrados)} de CV de proyectos desistidos o negados.`}
          {estimados > 0 && ` ${estimados} radicados sin fecha en seguimiento, casi todos conceptos, se ubicaron por su número consecutivo y pueden quedar en el mes vecino.`}
        </div>
        <div className="fin-tabla"><table style={{ minWidth: 820 }}>
          <thead><tr>
            <th>Mes</th><th className="num">Radicados</th><th className="num">CV estratégicos</th><th className="num">CV no estratégicos</th><th className="num">Cargo fijo</th><th className="num">Cargo único</th><th className="num">Total</th>
          </tr></thead>
          <tbody>
            {mesesAnio.map(m => (
              <tr key={m.mes}>
                <td>{nombreMes(m.mes)}</td><td className="num">{m.radicados}</td>
                <td className="num">{pesos(m.cvEstrategicos)}</td><td className="num">{pesos(m.cvNoEstrategicos)}</td>
                <td className="num">{pesos(m.cf)}</td><td className="num">{pesos(m.cu)}</td><td className="num"><strong>{pesos(totalMes(m))}</strong></td>
              </tr>
            ))}
            <tr className="total">
              <td>Total</td><td className="num">{suma(mesesAnio, 'radicados')}</td>
              <td className="num">{pesos(suma(mesesAnio, 'cvEstrategicos'))}</td><td className="num">{pesos(suma(mesesAnio, 'cvNoEstrategicos'))}</td>
              <td className="num">{pesos(suma(mesesAnio, 'cf'))}</td><td className="num">{pesos(suma(mesesAnio, 'cu'))}</td>
              <td className="num">{pesos(mesesAnio.reduce((s, m) => s + totalMes(m), 0))}</td>
            </tr>
          </tbody>
        </table></div>
      </div>
    </>
  );
}

// ---------- Lista de un solo grupo ----------
function Grupo({ datos, estrategicos, avisar }) {
  const [filtro, setFiltro] = useState('porPagar');
  const [mesCarga, setMesCarga] = useState('');
  const filas = datos.filas.filter(f => f.estrategico === estrategicos);
  const p = estrategicos ? datos.pronostico.estrategicos : datos.pronostico.noEstrategicos;
  const mesesCarga = [...new Set(filas.map(f => f.mes))].sort().reverse();
  const delMes = mesCarga ? filas.filter(f => f.mes.startsWith(mesCarga)) : filas;
  const visibles = filtro === 'todos' ? delMes : delMes.filter(f => f.situacion === filtro);
  const grupos = Object.entries(p.porMes).sort(([a], [b]) => orden(a).localeCompare(orden(b)));

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(visibles.map(f => f.radicado).join('\n'));
      avisar({ texto: `${visibles.length} radicados copiados, sin valores`, tipo: 'ok' });
    } catch { avisar({ texto: 'El navegador no permitió copiar', tipo: 'error' }); }
  };

  return (
    <>
      <Indicadores p={p} />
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
            <select className="fin-select" aria-label="Mes de radicación" value={mesCarga} onChange={(ev) => setMesCarga(ev.target.value)}>
              <option value="">Todos los meses</option>
              {[...new Set(mesesCarga.map(m => m.slice(0, 4)))].filter(a => /^\d{4}$/.test(a)).map(a => <option key={a} value={a}>Radicados en {a}</option>)}
              {mesesCarga.map(m => <option key={m} value={m}>Radicados en {nombreMes(m)}</option>)}
            </select>
            <button className="fin-btn fin-btn-oscuro" onClick={copiar} disabled={!visibles.length}><Copy size={15} /> Copiar radicados</button>
          </div>
        </div>
        {visibles.length === 0 ? <div className="fin-vacio-lista">No hay proyectos en este grupo.</div> : (
          <div className="fin-tabla"><table style={{ minWidth: 780 }}>
            <thead><tr>
              <th>Radicado</th><th>Trámite</th><th>Estado</th><th>Límite / pago</th><th className="num">CV</th><th className="num">Cargo fijo</th>
              {estrategicos ? <th>Marcado en Excel</th> : <th className="num">Cargo único</th>}
            </tr></thead>
            <tbody>
              {visibles.map(f => (
                <tr key={f.radicado}>
                  <td><strong>{f.radicado}</strong></td>
                  <td>{nombreTramite(f.tramite)}</td>
                  <td>{f.estado}</td>
                  <td>{fecha(f.fechaPago || f.limitePago)}</td>
                  <td className="num">{pesos(f.cv)}</td>
                  <td className="num">{pesos(f.cf)}</td>
                  {estrategicos
                    ? <td>{f.marcado ? 'Sí' : <span style={{ color: '#c62828', fontWeight: 600 }}>Falta</span>}</td>
                    : <td className="num">{pesos(f.cu)}</td>}
                </tr>
              ))}
              <tr className="total">
                <td colSpan={4}>Total ({visibles.length})</td>
                <td className="num">{pesos(suma(visibles, 'cv'))}</td>
                <td className="num">{pesos(suma(visibles, 'cf'))}</td>
                {estrategicos ? <td /> : <td className="num">{pesos(suma(visibles, 'cu'))}</td>}
              </tr>
            </tbody>
          </table></div>
        )}
      </div>
    </>
  );
}

// ---------- Comparativo de años ----------
function Comparativo({ datos, registrados, llamarApi, avisar }) {
  const mensual = (valor) => (anio) => Array.from({ length: 12 }, (_, i) => valor(`${anio}-${String(i + 1).padStart(2, '0')}`));
  const expensas = Object.fromEntries(datos.meses.map(m => [m.mes, m]));
  const deExpensas = (f) => mensual(k => (expensas[k] ? f(expensas[k]) : null));
  const deRegistro = (campo) => mensual(k => (registrados[k] ? registrados[k][campo] : null));
  const anios = (claves) => [...new Set(claves.map(k => Number(k.slice(0, 4))).filter(Boolean))].sort((a, b) => b - a);
  const aniosRegistro = anios(Object.keys(registrados));
  const anioActual = Number(datos.hoy.slice(0, 4));

  const descargar = async (anio) => {
    try {
      const r = await llamarApi('GET', { seccion: 'cierre', anio });
      descargarCSV(`Cierre ${anio} - Expensas.csv`, r.filas);
    } catch (e) { avisar({ texto: `No se pudo descargar: ${e.message}`, tipo: 'error' }); }
  };

  return (
    <>
      <ComparativoAnios titulo="Expensas de los proyectos radicados" anios={anios(datos.meses.map(m => m.mes))} formato={pesos}
        nota="Lo liquidado a los proyectos radicados cada mes, no lo recaudado. No incluye el cargo variable de desistidos o negados."
        metricas={[
          { id: 'total', nombre: 'Total liquidado', mensual: deExpensas(m => m.cvEstrategicos + m.cvNoEstrategicos + m.cf + m.cu) },
          { id: 'estrategicos', nombre: 'CV estratégicos', mensual: deExpensas(m => m.cvEstrategicos) },
          { id: 'noEstrategicos', nombre: 'CV no estratégicos', mensual: deExpensas(m => m.cvNoEstrategicos) }
        ]} />
      {aniosRegistro.length > 0 && (
        <ComparativoAnios titulo="Ingresos, gastos y utilidad" anios={aniosRegistro} formato={pesos} nota="Según lo guardado en Registrar mes."
          metricas={[['ingresos', 'Ingresos'], ['gastos', 'Gastos totales'], ['utilidad', 'Utilidad neta']].map(([id, nombre]) => ({ id, nombre, mensual: deRegistro(id) }))} />
      )}
      {Array.from({ length: Math.max(0, anioActual - 2026) }, (_, i) => anioActual - 1 - i).map(a => (
        <div key={a}><button className="fin-btn fin-btn-secundario" onClick={() => descargar(a)}>Descargar expensas al cierre de {a}</button></div>
      ))}
    </>
  );
}

export default function ExpensasProyectos({ vista, llamarApi, avisar, informe, registrados }) {
  const [anioElegido, setAnioElegido] = useState(null);
  const [verInforme, setVerInforme] = useState(false);
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);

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
  if (!datos) return <div className="fin-cargando">Cargando ingresos por proyecto...</div>;

  const subir = <CargarExpensas llamarApi={llamarApi} avisar={avisar} minimo={datos.minimo} onGuardado={cargar} />;
  if (!datos.filas.length) {
    return (
      <div className="fin-vacio">
        <Star size={40} color="#ccc" />
        <h3>Aún no hay expensas cargadas</h3>
        <p>Sube el Excel de radicaciones, de uno o varios meses. Los proyectos con cargo variable de {pesos(datos.minimo)} o más quedan como estratégicos.</p>
        {subir}
      </div>
    );
  }

  const aniosExpensas = aniosDeMeses(datos.meses);
  const anio = anioElegido || aniosExpensas[0] || datos.hoy.slice(0, 4);
  if (vista === 'comparativo') {
    return <Comparativo datos={datos} registrados={registrados} llamarApi={llamarApi} avisar={avisar} />;
  }

  const imprimir = () => {
    if (!informe.imprimir(`Informe de Ingresos por Proyecto - Curaduría Urbana 2 Pereira - ${datos.hoy}`)) {
      avisar({ texto: 'El navegador bloqueó la ventana. Permite ventanas emergentes para este sitio.', tipo: 'error' });
    }
  };

  // Con CV pero sin fila en seguimiento: no entran al pronóstico hasta corregir el Excel
  const sinSeguimiento = datos.filas.filter(f => f.situacion === 'sinProyecto' && f.cv > 0);
  return (
    <>
      {subir}
      {vista === 'panorama' && (
        <div>
          <button className="fin-btn fin-btn-oscuro" onClick={() => setVerInforme(true)}><Printer size={16} /> Generar informe para el Curador</button>
        </div>
      )}
      {verInforme && (
        <div className="fin-overlay" onClick={() => setVerInforme(false)}>
          <div className="fin-overlay-barra" onClick={(e) => e.stopPropagation()}>
            <strong style={{ fontSize: 16 }}>Informe para el Curador · {fechaLarga(datos.hoy)}</strong>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <button className="fin-btn fin-btn-primario" onClick={imprimir}><Printer size={16} /> Imprimir / Guardar PDF</button>
              <button className="fin-btn fin-btn-secundario" onClick={() => setVerInforme(false)}><X size={16} /> Cerrar</button>
            </div>
          </div>
          <div className="fin-overlay-hoja" style={{ overflowX: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <style>{informe.estilos}</style>
            <div style={{ minWidth: 640 }}><InformeCurador datos={datos} anio={anio} /></div>
          </div>
        </div>
      )}
      {datos.mesesIncompletos.length > 0 && (
        <div className="fin-aviso info">
          <span>Vuelve a subir el Excel de <strong>{datos.mesesIncompletos.map(nombreMes).join(', ')}</strong>: se cargó cuando la plataforma solo guardaba los estratégicos.</span>
        </div>
      )}
      {sinSeguimiento.length > 0 && (
        <div className="fin-aviso alerta">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>No están en el Excel de seguimiento, o tienen el número distinto, y por eso no entran al pronóstico: <strong>{sinSeguimiento.map(f => f.radicado).join(', ')}</strong></span>
        </div>
      )}
      {vista === 'panorama'
        ? <Panorama datos={datos} anio={anio} elegirAnio={setAnioElegido} />
        : <Grupo key={vista} datos={datos} estrategicos={vista === 'estrategicos'} avisar={avisar} />}
    </>
  );
}
