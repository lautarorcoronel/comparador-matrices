import React, { useState, useCallback } from 'react'
import { parseFile } from './parsers/index.js'
import { compareSchemas } from './compare/schema.js'
import { compareData } from './compare/data.js'
import { buildMarkdownReport } from './report/markdown.js'
import FileDrop from './components/FileDrop.jsx'
import SchemaDiff from './components/SchemaDiff.jsx'
import DataDiff from './components/DataDiff.jsx'

export default function App() {
  const [fileA, setFileA] = useState(null)
  const [fileB, setFileB] = useState(null)
  const [schemaA, setSchemaA] = useState(null)
  const [schemaB, setSchemaB] = useState(null)
  const [compareDataFlag, setCompareDataFlag] = useState(false)
  const [result, setResult] = useState(null)
  const [dataResult, setDataResult] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const loadA = useCallback(async (file) => {
    setError(null); setFileA(file); setResult(null); setDataResult(null)
    try { setSchemaA(await parseFile(file)) } catch (e) { setError(`Error leyendo ${file.name}: ${e.message}`); setSchemaA(null) }
  }, [])
  const loadB = useCallback(async (file) => {
    setError(null); setFileB(file); setResult(null); setDataResult(null)
    try { setSchemaB(await parseFile(file)) } catch (e) { setError(`Error leyendo ${file.name}: ${e.message}`); setSchemaB(null) }
  }, [])

  const run = useCallback(() => {
    if (!schemaA || !schemaB) return
    setBusy(true); setError(null)
    try {
      const r = compareSchemas(schemaA, schemaB, fileA?.name || 'A', fileB?.name || 'B')
      setResult(r)
      if (compareDataFlag) setDataResult(compareData(schemaA, schemaB))
      else setDataResult(null)
    } catch (e) {
      setError(`Error comparando: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }, [schemaA, schemaB, compareDataFlag, fileA, fileB])

  const exportReport = useCallback(() => {
    if (!result) return
    const md = buildMarkdownReport(result, dataResult, {
      labelA: fileA?.name, labelB: fileB?.name, schemaA, schemaB,
    })
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const safe = (s) => (s || 'matriz').replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '_')
    const a = document.createElement('a')
    a.href = url
    a.download = `diff_${safe(fileA?.name)}_vs_${safe(fileB?.name)}.md`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }, [result, dataResult, fileA, fileB, schemaA, schemaB])

  const ready = schemaA && schemaB

  return (
    <div className="app">
      <header className="app-header">
        <h1>🔍 Análisis de Matrices</h1>
        <p className="subtitle">Compará el esquema de dos bases (.sql o .xlsx): tablas, columnas, tipos, PKs y FKs.</p>
      </header>

      <section className="drops">
        <FileDrop label="Matriz A" schema={schemaA} fileName={fileA?.name} onFile={loadA} />
        <div className="vs">vs</div>
        <FileDrop label="Matriz B" schema={schemaB} fileName={fileB?.name} onFile={loadB} />
      </section>

      <section className="controls">
        <label className="checkbox">
          <input type="checkbox" checked={compareDataFlag} onChange={(e) => setCompareDataFlag(e.target.checked)} />
          <span>También comparar los <strong>datos</strong> de ambas bases</span>
        </label>
        <div className="actions">
          <button className="btn-primary" disabled={!ready || busy} onClick={run}>
            {busy ? 'Comparando…' : 'Comparar'}
          </button>
          {result && (
            <button className="btn-secondary" onClick={exportReport} title="Descargar reporte .md para un agente">
              ⬇ Exportar reporte .md
            </button>
          )}
        </div>
      </section>

      {compareDataFlag && (
        <p className="hint">
          La comparación de datos usa filas leídas de las hojas (.xlsx) o de los <code>INSERT</code> (.sql).
          Se usa la PK común como clave si existe; si no, la fila completa. Resultados acotados a 200 filas por tabla.
        </p>
      )}

      {error && <div className="error">{error}</div>}

      {result && <SchemaDiff result={result} />}
      {dataResult && <DataDiff result={dataResult} />}

      {!result && ready && !busy && (
        <p className="hint">Listo para comparar. Presioná <strong>Comparar</strong>.</p>
      )}
    </div>
  )
}
