import React from 'react';

// ============================================
// INFORME DE INGRESOS POR PROYECTO PARA EL CURADOR
// ============================================
// Se abre desde Panorama. Usa los mismos datos de la pestaña, los estilos del informe
// para la Junta (inf-*) y la misma impresión, que busca el id fin-informe-contenido.

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const pesos = (n) => `$\u00a0${Math.round(Number(n) || 0).toLocaleString('es-CO')}`;
const fecha = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—');
export const fechaLarga = (s) => `${Number(s.slice(8, 10))} de ${MESES[Number(s.slice(5, 7)) - 1]} de ${s.slice(0, 4)}`;
const nombreMes = (k) => (k === 'sinMes' ? 'sin mes' : `${MESES[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`);
const etiquetaGrupo = (k) => (k === 'vencidos' ? 'Plazo ya vencido' : k === 'sinFecha' ? 'Sin fecha límite' : `Vence en ${nombreMes(k)}`);
const orden = (k) => (k === 'vencidos' ? '0' : k === 'sinFecha' ? '9999' : k);
const suma = (lista, campo) => lista.reduce((s, x) => s + (x[campo] || 0), 0);
const pct = (a, b) => (b > 0 ? `${((a / b) * 100).toFixed(1).replace('.', ',')} %` : '—');
const plural = (n, uno, varios) => `${n.toLocaleString('es-CO')} ${n === 1 ? uno : varios}`;

export default function InformeCurador({ datos, anio }) {
  const { estrategicos: e, noEstrategicos: n, total: t } = datos.pronostico;
  const enPagos = datos.filas.filter(f => f.situacion === 'porPagar' && f.cv > 0)
    .sort((a, b) => String(a.limitePago || '9').localeCompare(String(b.limitePago || '9')) || b.cv - a.cv);
  const tramite = datos.filas.filter(f => f.situacion === 'enTramite' && f.estrategico);
  const cerrados = datos.filas.filter(f => f.situacion === 'cerrado' && f.cv > 0 && f.mes.startsWith(anio));
  const sinSeguimiento = datos.filas.filter(f => f.situacion === 'sinProyecto' && f.cv > 0);
  const sinMarcar = datos.filas.filter(f => f.estrategico && !f.marcado && ['enTramite', 'porPagar'].includes(f.situacion));
  const estimados = datos.filas.filter(f => f.mesEstimado && f.mes.startsWith(anio)).length;
  const limites = Object.keys(t.porMes).sort((a, b) => orden(a).localeCompare(orden(b)));
  const cv = (g, k) => (g.porMes[k] ? g.porMes[k].cv : 0);
  const totalMes = (m) => m.cvEstrategicos + m.cvNoEstrategicos + m.cf + m.cu;
  const meses = datos.meses.filter(m => m.mes.startsWith(anio)).sort((a, b) => a.mes.localeCompare(b.mes));

  const porEstado = Object.values(tramite.reduce((r, f) => {
    r[f.estado] = r[f.estado] || { estado: f.estado, proyectos: 0, cv: 0 };
    r[f.estado].proyectos += 1;
    r[f.estado].cv += f.cv;
    return r;
  }, {})).sort((a, b) => b.cv - a.cv);
  const mayores = tramite.slice(0, 5);

  const resumen = [
    enPagos.length
      ? `Hay ${pesos(t.porPagar)} de cargo variable por entrar, de ${plural(enPagos.length, 'proyecto', 'proyectos')} en etapa de pagos: ${pesos(e.porPagar)} de estratégicos y ${pesos(n.porPagar)} de no estratégicos.`
      : 'En este momento no hay proyectos en etapa de pagos pendientes por aportar.',
    `Más adelante hay ${pesos(t.enTramite)} en proyectos que siguen en trámite. ${plural(tramite.length, 'proyecto estratégico concentra', 'proyectos estratégicos concentran')} el ${pct(e.enTramite, t.enTramite)} de ese valor.`,
    ...(mayores.length === 5 ? [`Los cinco estratégicos de mayor valor en trámite suman ${pesos(suma(mayores, 'cv'))}, el ${pct(suma(mayores, 'cv'), t.enTramite)} de lo que está en trámite.`] : []),
    ...(mayores.length && mayores[0].cv >= t.enTramite * 0.2 ? [`Un solo proyecto, el ${mayores[0].radicado}${mayores[0].solicitante ? ` (${mayores[0].solicitante})` : ''}, vale ${pesos(mayores[0].cv)}, el ${pct(mayores[0].cv, t.enTramite)} de lo que está en trámite. Estado actual: ${mayores[0].estado}.`] : []),
    ...(cerrados.length ? [`${plural(cerrados.length, `proyecto radicado en ${anio} y desistido o negado representaba`, `proyectos radicados en ${anio} y desistidos o negados representaban`)} ${pesos(suma(cerrados, 'cv'))} de cargo variable que ya no se espera recibir.`] : [])
  ];

  return (
    <div id="fin-informe-contenido" className="inf-doc">
      <style>{'.inf-doc .inf-tabla td { padding: 4px 8px; } .inf-doc .inf-seccion { margin-bottom: 14px; } .inf-doc .inf-parrafo { margin: 0 0 4px; } .inf-doc .inf-pie { margin-top: 10px; break-before: avoid; } .inf-doc .inf-cabecera { padding-bottom: 10px; margin-bottom: 14px; }'}</style>
      <div className="inf-cabecera">
        <div className="inf-marca">
          <img src={`${window.location.origin}/logo-curaduria2.png`} alt="Curaduría Urbana N.° 2 de Pereira" style={{ height: 52 }} />
        </div>
        <div className="inf-cabecera-der">
          <div className="inf-titulo">Informe de Ingresos por Proyecto</div>
          <div className="inf-periodo">Corte al {fechaLarga(datos.hoy)}</div>
          <div className="inf-meta">Pagos y trámites de todos los años · Expensas de {anio}</div>
          <div className="inf-confidencial">Confidencial · Uso exclusivo del Curador</div>
        </div>
      </div>

      <div className="inf-seccion inf-sin-corte">
        <div className="inf-h2">1. Resumen</div>
        {resumen.map((x, i) => <p key={i} className="inf-parrafo">{x}</p>)}
        <div className="inf-kpis" style={{ marginTop: 10 }}>
          {[['Por entrar (en pagos)', t.porPagar, ''], ['Pagado este mes', t.pagadoEsteMes, 'verde'], ['Más adelante (en trámite)', t.enTramite, 'azul']].map(([a, b, c]) => (
            <div key={a} className={`inf-kpi ${c}`}><div className="inf-kpi-label">{a}</div><div className="inf-kpi-valor">{pesos(b)}</div></div>
          ))}
        </div>
        <div className="inf-nota">Valores de cargo variable. Son estratégicos los proyectos con cargo variable de {pesos(datos.minimo)} o más.</div>
      </div>

      <div className="inf-seccion">
        <div className="inf-h2">2. Ingresos por entrar</div>
        <table className="inf-tabla inf-sin-corte">
          <thead><tr><th>Fecha límite de pago</th><th className="num">Estratégicos</th><th className="num">No estratégicos</th><th className="num">Total</th></tr></thead>
          <tbody>
            {limites.map(k => (
              <tr key={k}><td>{etiquetaGrupo(k)}</td><td className="num">{pesos(cv(e, k))}</td><td className="num">{pesos(cv(n, k))}</td><td className="num">{pesos(cv(t, k))}</td></tr>
            ))}
            <tr className="total"><td>Total</td><td className="num">{pesos(e.porPagar)}</td><td className="num">{pesos(n.porPagar)}</td><td className="num">{pesos(t.porPagar)}</td></tr>
          </tbody>
        </table>
        {enPagos.length > 0 && (
          <>
            <div className="inf-h3">Proyectos en pagos</div>
            <table className="inf-tabla">
              <thead><tr><th>Radicado</th><th>Solicitante</th><th>Grupo</th><th>Límite</th><th className="num">Cargo variable</th></tr></thead>
              <tbody>
                {enPagos.map(f => (
                  <tr key={f.radicado} className="inf-sin-corte">
                    <td><strong>{f.radicado}</strong></td><td>{f.solicitante || '—'}</td><td>{f.estrategico ? 'Estratégico' : 'No estratégico'}</td>
                    <td>{fecha(f.limitePago)}</td><td className="num">{pesos(f.cv)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        <div className="inf-nota">El cliente puede pagar antes de la fecha límite.</div>
      </div>

      {tramite.length > 0 && (
        <div className="inf-seccion">
          <div className="inf-h2">3. Proyectos estratégicos en trámite</div>
          <table className="inf-tabla inf-sin-corte">
            <thead><tr><th>Estado</th><th className="num">Proyectos</th><th className="num">Cargo variable</th><th className="num">Participación</th></tr></thead>
            <tbody>
              {porEstado.map(x => (
                <tr key={x.estado}><td>{x.estado}</td><td className="num">{x.proyectos}</td><td className="num">{pesos(x.cv)}</td><td className="num">{pct(x.cv, e.enTramite)}</td></tr>
              ))}
              <tr className="total"><td>Total</td><td className="num">{tramite.length}</td><td className="num">{pesos(e.enTramite)}</td><td className="num">100,0 %</td></tr>
            </tbody>
          </table>
          <div className="inf-h3">Detalle, de mayor a menor valor</div>
          <table className="inf-tabla">
            <thead><tr><th>Radicado</th><th>Solicitante</th><th>Estado</th><th className="num">Cargo variable</th></tr></thead>
            <tbody>
              {tramite.map(f => (
                <tr key={f.radicado} className="inf-sin-corte"><td><strong>{f.radicado}</strong></td><td>{f.solicitante || '—'}</td><td>{f.estado}</td><td className="num">{pesos(f.cv)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="inf-seccion inf-sin-corte">
        <div className="inf-h2">{tramite.length > 0 ? 4 : 3}. Expensas por mes de radicación, {anio}</div>
        <table className="inf-tabla">
          <thead><tr><th>Mes</th><th className="num">Radicados</th><th className="num">CV estratégicos</th><th className="num">CV no estratégicos</th><th className="num">Cargo fijo</th><th className="num">Cargo único</th><th className="num">Total</th></tr></thead>
          <tbody>
            {meses.map(m => (
              <tr key={m.mes}><td>{nombreMes(m.mes)}</td><td className="num">{m.radicados}</td><td className="num">{pesos(m.cvEstrategicos)}</td><td className="num">{pesos(m.cvNoEstrategicos)}</td><td className="num">{pesos(m.cf)}</td><td className="num">{pesos(m.cu)}</td><td className="num">{pesos(totalMes(m))}</td></tr>
            ))}
            <tr className="total"><td>Total</td><td className="num">{suma(meses, 'radicados')}</td><td className="num">{pesos(suma(meses, 'cvEstrategicos'))}</td><td className="num">{pesos(suma(meses, 'cvNoEstrategicos'))}</td><td className="num">{pesos(suma(meses, 'cf'))}</td><td className="num">{pesos(suma(meses, 'cu'))}</td><td className="num">{pesos(meses.reduce((s, m) => s + totalMes(m), 0))}</td></tr>
          </tbody>
        </table>
        <div className="inf-nota">
          Lo liquidado a los proyectos radicados cada mes, no lo recaudado. No incluye el cargo variable de proyectos desistidos o negados.
          {estimados > 0 && ` El mes de ${estimados.toLocaleString('es-CO')} radicados sin fecha en seguimiento, casi todos conceptos, se estimó por su número consecutivo.`}
        </div>
      </div>

      {(sinSeguimiento.length > 0 || sinMarcar.length > 0) && (
        <div className="inf-seccion inf-sin-corte">
          <div className="inf-h2">{tramite.length > 0 ? 5 : 4}. Pendientes por corregir en seguimiento</div>
          {sinSeguimiento.length > 0 && (
            <p className="inf-parrafo"><strong>Radicados que no aparecen en seguimiento</strong> ({pesos(suma(sinSeguimiento, 'cv'))} de cargo variable que no está en los totales por entrar ni en trámite): {sinSeguimiento.map(f => f.radicado).join(', ')}.</p>
          )}
          {sinMarcar.length > 0 && (
            <p className="inf-parrafo"><strong>Estratégicos activos sin marcar en el Excel:</strong> {sinMarcar.map(f => f.radicado).join(', ')}.</p>
          )}
        </div>
      )}

      <div className="inf-pie">
        <span>Curaduría Urbana N.° 2 de Pereira · Informe de Ingresos por Proyecto · {fechaLarga(datos.hoy)}</span>
        <span>Documento confidencial</span>
      </div>
    </div>
  );
}
