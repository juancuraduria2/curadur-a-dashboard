import React, { useState, useRef } from 'react';
import { Upload, Save, X } from 'lucide-react';
import { interpretarExpensas, unificar, valoresDistintos } from './leerExpensas.js';

// Sube el Excel de radicaciones (uno o varios meses): muestra qué encontró y guarda al
// confirmar. El mes de cada radicado lo pone el servidor.
const pesos = (n) => `$ ${Math.round(n).toLocaleString('es-CO')}`;

export default function CargarExpensas({ llamarApi, avisar, minimo, onGuardado }) {
  const entrada = useRef(null);
  const [archivo, setArchivo] = useState(null); // { nombre, grupos, sinRadicado }
  const [numeros, setNumeros] = useState({}); // fila sin radicado → número escrito
  const [respuestas, setRespuestas] = useState({}); // radicado → 'suma' | 'uno'
  const [guardando, setGuardando] = useState(false);

  const elegir = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const { default: leerXlsx } = await import('read-excel-file');
      const leido = interpretarExpensas(await leerXlsx(f));
      setNumeros({});
      setRespuestas({});
      setArchivo({ nombre: f.name, ...leido });
    } catch (err) { avisar({ texto: `No se pudo leer el Excel: ${err.message}`, tipo: 'error' }); }
  };

  const boton = (
    <button className="fin-btn fin-btn-primario" onClick={() => entrada.current.click()}><Upload size={15} /> Subir Excel</button>
  );
  const input = <input ref={entrada} type="file" accept=".xlsx" onChange={elegir} style={{ display: 'none' }} />;
  if (!archivo) return <div>{input}{boton}</div>;

  const dudosos = archivo.grupos.filter(valoresDistintos);
  const numero = (fila) => String(numeros[fila] || '').trim().toUpperCase();
  const errorNumero = (fila) => {
    const n = numero(fila);
    if (!n) return null;
    if (!/^(OA-)?\d{6}$/.test(n)) return 'Debe ser como 260001 u OA-260001.';
    const repetido = archivo.grupos.some(g => g.radicado === n) || archivo.sinRadicado.some(f => f.fila !== fila && numero(f.fila) === n);
    return repetido ? 'Ese radicado ya está en el Excel.' : null;
  };
  const pendientes = dudosos.some(g => !respuestas[g.radicado]) || archivo.sinRadicado.some(f => errorNumero(f.fila));
  const agregados = archivo.sinRadicado.filter(f => numero(f.fila) && !errorNumero(f.fila))
    .map(f => ({ radicado: numero(f.fila), cobros: [f] }));
  const filas = unificar([...archivo.grupos, ...agregados], (r) => respuestas[r] === 'suma');
  const estrategicos = filas.filter(f => f.cv >= minimo);

  const guardar = async () => {
    setGuardando(true);
    try {
      const r = await llamarApi('POST', { cuerpo: { expensas: { filas } } });
      setArchivo(null);
      avisar({ texto: `Guardados ${r.estrategicos.length} estratégicos y ${r.recibidos - r.estrategicos.length} no estratégicos`, tipo: 'ok' });
      onGuardado();
    } catch (err) { avisar({ texto: `No se pudo guardar: ${err.message}`, tipo: 'error' }); }
    finally { setGuardando(false); }
  };

  return (
    <div className="fin-card" style={{ textAlign: 'left' }}>
      {input}
      <div className="fin-card-titulo">{archivo.nombre}</div>
      <div className="fin-card-sub">
        {filas.length} radicados leídos · <strong>{estrategicos.length} estratégicos</strong> (cargo variable de {pesos(minimo)} o más) · {filas.length - estrategicos.length} no estratégicos
      </div>
      {dudosos.map(g => (
        <div className="fin-aviso alerta" key={g.radicado} style={{ marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ flex: '1 1 240px' }}>
            El <strong>{g.radicado}</strong> sale {g.cobros.length} veces ({g.cobros.map(c => pesos(c.cv + c.cf + c.cu)).join(' y ')}). ¿Son cobros distintos?
          </span>
          {[['suma', 'Sí, sumarlos'], ['uno', 'No, contar uno']].map(([v, t]) => (
            <button key={v} className={`fin-btn ${respuestas[g.radicado] === v ? 'fin-btn-oscuro' : 'fin-btn-secundario'}`}
              onClick={() => setRespuestas({ ...respuestas, [g.radicado]: v })}>{t}</button>
          ))}
        </div>
      ))}
      {archivo.sinRadicado.map(f => (
        <div className="fin-aviso alerta" key={f.fila} style={{ marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ flex: '1 1 240px' }}>
            La fila {f.fila} no tiene radicado (CV {pesos(f.cv)}, cargo fijo {pesos(f.cf)}{f.cu ? `, cargo único ${pesos(f.cu)}` : ''}). Escríbelo o déjalo vacío para no incluirla.
            {errorNumero(f.fila) && <strong style={{ color: '#c62828' }}> {errorNumero(f.fila)}</strong>}
          </span>
          <input className="fin-input" style={{ width: 150 }} aria-label={`Radicado de la fila ${f.fila}`} placeholder="260000"
            value={numeros[f.fila] || ''} onChange={(e) => setNumeros({ ...numeros, [f.fila]: e.target.value })} />
        </div>
      ))}
      <div className="fin-selectores">
        <button className="fin-btn fin-btn-primario" onClick={guardar} disabled={guardando || pendientes}><Save size={15} /> {guardando ? 'Guardando...' : 'Guardar'}</button>
        <button className="fin-btn fin-btn-secundario" onClick={() => setArchivo(null)} disabled={guardando}><X size={15} /> Cancelar</button>
      </div>
    </div>
  );
}
