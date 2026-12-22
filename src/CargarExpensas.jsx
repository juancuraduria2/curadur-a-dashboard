import React, { useState, useRef } from 'react';
import { Upload, Save, X } from 'lucide-react';
import { interpretarExpensas, unificar, sugerirMes } from './leerExpensas.js';

// Sube el Excel mensual de radicaciones: muestra qué encontró y guarda al confirmar.
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const pesos = (n) => `$ ${Math.round(n).toLocaleString('es-CO')}`;

export default function CargarExpensas({ llamarApi, avisar, minimo, onGuardado }) {
  const entrada = useRef(null);
  const [archivo, setArchivo] = useState(null); // { nombre, grupos }
  const [periodo, setPeriodo] = useState({ anio: 2026, mes: 1 });
  const [respuestas, setRespuestas] = useState({}); // radicado → 'suma' | 'uno'
  const [guardando, setGuardando] = useState(false);

  const elegir = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const { default: leerXlsx } = await import('read-excel-file');
      const grupos = interpretarExpensas(await leerXlsx(f));
      setPeriodo(sugerirMes(f.name, grupos));
      setRespuestas({});
      setArchivo({ nombre: f.name, grupos });
    } catch (err) { avisar({ texto: `No se pudo leer el Excel: ${err.message}`, tipo: 'error' }); }
  };

  const boton = (
    <button className="fin-btn fin-btn-primario" onClick={() => entrada.current.click()}><Upload size={15} /> Subir Excel del mes</button>
  );
  const input = <input ref={entrada} type="file" accept=".xlsx" onChange={elegir} style={{ display: 'none' }} />;
  if (!archivo) return <div>{input}{boton}</div>;

  // Solo se pregunta por los repetidos que serían estratégicos al sumarlos
  const dudosos = archivo.grupos.filter(g => g.cobros.length > 1 && g.cobros.reduce((s, c) => s + c.cv, 0) >= minimo);
  const pendientes = dudosos.some(g => !respuestas[g.radicado]);
  const filas = unificar(archivo.grupos, (r) => respuestas[r] === 'suma');
  const estrategicos = filas.filter(f => f.cv >= minimo);

  const guardar = async () => {
    setGuardando(true);
    try {
      const mes = `${periodo.anio}-${String(periodo.mes).padStart(2, '0')}`;
      const r = await llamarApi('POST', { cuerpo: { expensas: { mes, filas } } });
      setArchivo(null);
      avisar({ texto: `${r.estrategicos.length} proyectos estratégicos guardados`, tipo: 'ok' });
      onGuardado();
    } catch (err) { avisar({ texto: `No se pudo guardar: ${err.message}`, tipo: 'error' }); }
    finally { setGuardando(false); }
  };

  return (
    <div className="fin-card" style={{ textAlign: 'left' }}>
      {input}
      <div className="fin-card-titulo">{archivo.nombre}</div>
      <div className="fin-card-sub">
        {archivo.grupos.length} radicados leídos · <strong>{estrategicos.length} estratégicos</strong> con cargo variable de {pesos(minimo)} o más
      </div>
      {dudosos.map(g => (
        <div className="fin-aviso alerta" key={g.radicado} style={{ marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ flex: '1 1 240px' }}>
            El <strong>{g.radicado}</strong> sale {g.cobros.length} veces (CV {g.cobros.map(c => pesos(c.cv)).join(' y ')}). ¿Son cobros distintos?
          </span>
          {[['suma', 'Sí, sumarlos'], ['uno', 'No, contar uno']].map(([v, t]) => (
            <button key={v} className={`fin-btn ${respuestas[g.radicado] === v ? 'fin-btn-oscuro' : 'fin-btn-secundario'}`}
              onClick={() => setRespuestas({ ...respuestas, [g.radicado]: v })}>{t}</button>
          ))}
        </div>
      ))}
      <div className="fin-selectores">
        <select className="fin-select" aria-label="Mes" value={periodo.mes} onChange={(e) => setPeriodo({ ...periodo, mes: Number(e.target.value) })}>
          {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <select className="fin-select" aria-label="Año" value={periodo.anio} onChange={(e) => setPeriodo({ ...periodo, anio: Number(e.target.value) })}>
          {[-3, -2, -1, 0, 1].map(d => new Date().getFullYear() + d).map(a => <option key={a} value={a}>{a}</option>)}
        </select>
        <button className="fin-btn fin-btn-primario" onClick={guardar} disabled={guardando || pendientes}><Save size={15} /> {guardando ? 'Guardando...' : 'Guardar'}</button>
        <button className="fin-btn fin-btn-secundario" onClick={() => setArchivo(null)} disabled={guardando}><X size={15} /> Cancelar</button>
      </div>
    </div>
  );
}
