import React, { useState } from 'react'

export default function DataDiff({ result }) {
  if (!result.tables.length) {
    return (
      <section className="results">
        <h2>Diferencias de datos</h2>
        <div className="banner">No se encontraron filas para comparar (sin INSERTs / hojas con datos en tablas comunes).</div>
      </section>
    )
  }
  return (
    <section className="results">
      <h2>Diferencias de datos</h2>
      {result.tables.map((t) => <DataTable key={t.table} t={t} />)}
    </section>
  )
}

function DataTable({ t }) {
  const [open, setOpen] = useState(false)
  const identical = t.onlyInACount === 0 && t.onlyInBCount === 0 && t.changedCount === 0
  return (
    <div className="card">
      <h3 onClick={() => setOpen(!open)} style={{ cursor: 'pointer' }}>
        {open ? '▼' : '▶'} <code>{t.table}</code>{' '}
        {identical
          ? <span className="badge ok">datos idénticos</span>
          : <span className="badge warn">{t.onlyInACount}+{t.onlyInBCount} filas únicas · {t.changedCount} cambiadas</span>}
      </h3>
      <div className="data-meta">
        Filas A: {t.rowsA} · Filas B: {t.rowsB} · clave: {t.keyMode}
        {t.truncated && <span className="badge warn"> resultados acotados a 200</span>}
      </div>
      {open && !identical && (
        <div className="two-col">
          <RowsBlock title={`Solo en A (${t.onlyInACount})`} rows={t.onlyInA} cls="ta" />
          <RowsBlock title={`Solo en B (${t.onlyInBCount})`} rows={t.onlyInB} cls="tb" />
        </div>
      )}
      {open && t.changed.length > 0 && (
        <>
          <h4>Filas cambiadas (misma PK, valores distintos)</h4>
          <table className="diff-table">
            <thead><tr><th>Clave</th><th>Columna</th><th>A</th><th>B</th></tr></thead>
            <tbody>
              {t.changed.flatMap((row) =>
                row.diff.map((d, i) => (
                  <tr key={`${row.key}-${d.column}`}>
                    {i === 0 && <td rowSpan={row.diff.length}><code>{row.key}</code></td>}
                    <td>{d.column}</td>
                    <td className="va">{d.a}</td>
                    <td className="vb">{d.b}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </>
      )}
    </div>
  )
}

function RowsBlock({ title, rows, cls }) {
  if (!rows.length) return <div><h4 className={cls}>{title}</h4><em>—</em></div>
  const cols = Object.keys(rows[0])
  return (
    <div>
      <h4 className={cls}>{title}</h4>
      <div className="scroll-x">
        <table className="data-table">
          <thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>{cols.map((c) => <td key={c}>{String(r[c] ?? '∅')}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
