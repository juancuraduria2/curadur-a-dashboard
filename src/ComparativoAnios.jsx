import React, { useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';

// Tabla y gráfico mes a mes de dos años. La usan Estadísticas y Finanzas.
//   metricas: [{ id, nombre, mensual(anio) → 12 valores (null = sin datos),
//                acumulado?(anio, corte) → total hasta el corte }]
// Si uno de los años está en curso, la variación solo compara meses ya terminados y el
// acumulado llega a la misma fecha en los dos años.

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const sel = { padding: '9px 12px', border: '1px solid #e0e0e0', borderRadius: 8, background: 'white', fontSize: 14, fontFamily: 'inherit' };
const num = { textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' };
const th = { textAlign: 'left', padding: '10px 12px', fontSize: 12, color: '#666', background: '#f5f5f5', textTransform: 'uppercase' };
const td = { padding: '10px 12px', borderBottom: '1px solid #f0f0f0', fontSize: 14 };

const variacion = (a, b) => {
  if (a === null || b === null || !b) return '—';
  const v = ((a - b) / Math.abs(b)) * 100;
  return `${v > 0 ? '+' : ''}${v.toFixed(1).replace('.', ',')} %`;
};

export default function ComparativoAnios({ titulo, nota, anios, metricas, formato = (n) => n.toLocaleString('es-CO'), hoy = new Date() }) {
  const [idMetrica, setIdMetrica] = useState(metricas[0].id);
  const [anioA, setAnioA] = useState(anios[0]);
  const [anioB, setAnioB] = useState(anios[1]);
  const caja = { background: 'white', padding: 22, borderRadius: 12, boxShadow: '0 2px 8px rgba(0,0,0,0.05)', marginBottom: 20 };

  if (anios.length < 2) {
    return (
      <div style={caja}>
        <h3 style={{ marginBottom: 8 }}>{titulo}</h3>
        <p style={{ color: '#666', fontSize: 14 }}>Por ahora solo hay datos de {anios[0]}. La comparación aparece aquí cuando entre el primer mes de otro año.</p>
      </div>
    );
  }

  const m = metricas.find(x => x.id === idMetrica);
  const a = m.mensual(anioA);
  const b = m.mensual(anioB);
  const actual = hoy.getFullYear();
  const enCurso = anioA === actual || anioB === actual;
  const corte = enCurso ? { mes: hoy.getMonth() + 1, dia: hoy.getDate() } : { mes: 12, dia: 31 };
  const terminado = (i) => !enCurso || i + 1 < corte.mes;
  // Sin acumulado propio: suma de los meses terminados con datos en los dos años
  const comparables = MESES.map((_, i) => i).filter(i => terminado(i) && a[i] !== null && b[i] !== null);
  const acumulado = (anio, serie) => m.acumulado ? m.acumulado(anio, corte)
    : comparables.length ? comparables.reduce((s, i) => s + serie[i], 0) : null;
  const totalA = acumulado(anioA, a);
  const totalB = acumulado(anioB, b);
  const f = (v) => (v === null ? '—' : formato(v));
  const etiquetaTotal = !enCurso && comparables.length === 12 ? 'Total año'
    : m.acumulado ? `Acumulado al ${corte.dia} de ${MESES[corte.mes - 1].toLowerCase()}` : 'Suma de meses comparables';
  const selector = (valor, cambiar, etiqueta) => (
    <select style={sel} aria-label={etiqueta} value={valor} onChange={(e) => cambiar(Number(e.target.value))}>
      {anios.map(x => <option key={x} value={x}>{x}</option>)}
    </select>
  );

  return (
    <div style={caja}>
      <h3 style={{ marginBottom: 12 }}>{titulo}</h3>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 16 }}>
        <select style={sel} aria-label="Dato a comparar" value={idMetrica} onChange={(e) => setIdMetrica(e.target.value)}>
          {metricas.map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}
        </select>
        {selector(anioA, setAnioA, 'Año')} <span style={{ color: '#666', fontSize: 14 }}>frente a</span> {selector(anioB, setAnioB, 'Año anterior')}
      </div>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={MESES.map((x, i) => ({ mes: x.slice(0, 3), [anioB]: b[i], [anioA]: a[i] }))}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="mes" fontSize={12} />
          <YAxis fontSize={11} width={62} tickFormatter={(v) => (Math.abs(v) >= 1e6 ? `${Math.round(v / 1e6)} M` : v)} />
          <Tooltip formatter={(v) => formato(v)} />
          <Legend />
          <Bar isAnimationActive={false} dataKey={String(anioB)} fill="#90a4ae" />
          <Bar isAnimationActive={false} dataKey={String(anioA)} fill="#c62828" />
        </BarChart>
      </ResponsiveContainer>
      <div style={{ overflowX: 'auto', marginTop: 12 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>Mes</th><th style={{ ...th, ...num }}>{anioB}</th><th style={{ ...th, ...num }}>{anioA}</th><th style={{ ...th, ...num }}>Variación</th></tr></thead>
          <tbody>
            {MESES.map((x, i) => {
              const futuroA = anioA === actual && i + 1 > corte.mes;
              const futuroB = anioB === actual && i + 1 > corte.mes;
              return (
                <tr key={x}>
                  <td style={td}>{x}</td><td style={{ ...td, ...num }}>{futuroB ? '—' : f(b[i])}</td><td style={{ ...td, ...num }}>{futuroA ? '—' : f(a[i])}</td>
                  <td style={{ ...td, ...num, color: '#666' }}>{terminado(i) ? variacion(a[i], b[i]) : enCurso && i + 1 === corte.mes ? 'En curso' : '—'}</td>
                </tr>
              );
            })}
            <tr style={{ fontWeight: 700, background: '#fafafa' }}>
              <td style={td}>{etiquetaTotal}</td><td style={{ ...td, ...num }}>{f(totalB)}</td><td style={{ ...td, ...num }}>{f(totalA)}</td><td style={{ ...td, ...num }}>{variacion(totalA, totalB)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      {nota && <p style={{ color: '#888', fontSize: 12, marginTop: 10 }}>{nota}</p>}
    </div>
  );
}
