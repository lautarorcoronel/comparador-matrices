import React from 'react'

function fkLabel(fk) {
  return `${(fk.columns || []).join(', ')} → ${fk.refTable}(${(fk.refColumns || []).join(', ')})`
}

export default function SchemaDiff({ result }) {
  const { summary, onlyInA, onlyInB, tableDiffs, labelA, labelB } = result

  return (
    <section className="results">
      <h2>Diferencias de esquema</h2>

      <div className="summary-grid">
        <Stat label="Tablas en A" value={summary.tablesA} />
        <Stat label="Tablas en B" value={summary.tablesB} />
        <Stat label="Comunes" value={summary.commonTables} />
        <Stat label="Solo en A" value={summary.onlyInA} tone={summary.onlyInA ? 'a' : ''} />
        <Stat label="Solo en B" value={summary.onlyInB} tone={summary.onlyInB ? 'b' : ''} />
        <Stat label="Con cambios" value={summary.tablesWithChanges} tone={summary.tablesWithChanges ? 'warn' : ''} />
        <Stat label="Diferencias" value={summary.totalDiffs} tone={summary.totalDiffs ? 'warn' : 'ok'} />
      </div>

      {summary.identical && (
        <div className="banner ok">✅ Los esquemas son estructuralmente idénticos.</div>
      )}

      <div className="legend"><span className="chip a">A = {labelA}</span><span className="chip b">B = {labelB}</span></div>

      {(onlyInA.length > 0 || onlyInB.length > 0) && (
        <div className="card">
          <h3>Tablas presentes en una sola matriz</h3>
          <div className="two-col">
            <div>
              <h4 className="ta">Solo en A ({onlyInA.length})</h4>
              {onlyInA.length ? <ul>{onlyInA.map((t) => <li key={t}>{t}</li>)}</ul> : <em>—</em>}
            </div>
            <div>
              <h4 className="tb">Solo en B ({onlyInB.length})</h4>
              {onlyInB.length ? <ul>{onlyInB.map((t) => <li key={t}>{t}</li>)}</ul> : <em>—</em>}
            </div>
          </div>
        </div>
      )}

      {tableDiffs.map((td) => (
        <div className="card" key={td.table}>
          <h3>Tabla <code>{td.table}</code></h3>

          {(td.colsOnlyInA.length > 0 || td.colsOnlyInB.length > 0) && (
            <div className="two-col">
              <div>
                <h4 className="ta">Columnas solo en A ({td.colsOnlyInA.length})</h4>
                {td.colsOnlyInA.length ? <ul>{td.colsOnlyInA.map((c) => <li key={c}>{c}</li>)}</ul> : <em>—</em>}
              </div>
              <div>
                <h4 className="tb">Columnas solo en B ({td.colsOnlyInB.length})</h4>
                {td.colsOnlyInB.length ? <ul>{td.colsOnlyInB.map((c) => <li key={c}>{c}</li>)}</ul> : <em>—</em>}
              </div>
            </div>
          )}

          {td.changedColumns.length > 0 && (
            <>
              <h4>Columnas con atributos distintos</h4>
              <table className="diff-table">
                <thead><tr><th>Columna</th><th>Atributo</th><th>A</th><th>B</th></tr></thead>
                <tbody>
                  {td.changedColumns.flatMap((cc) =>
                    cc.changes.map((ch, i) => (
                      <tr key={`${cc.column}-${ch.attr}`}>
                        {i === 0 && <td rowSpan={cc.changes.length}><code>{cc.column}</code></td>}
                        <td>{ch.attr}</td>
                        <td className="va">{fmt(ch.a)}</td>
                        <td className="vb">{fmt(ch.b)}</td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            </>
          )}

          {td.pkChanged && (
            <div className="pk-diff">
              <h4>Clave primaria distinta</h4>
              <div className="two-col">
                <div className="ta">A: {td.pkA.length ? td.pkA.join(', ') : <em>sin PK</em>}</div>
                <div className="tb">B: {td.pkB.length ? td.pkB.join(', ') : <em>sin PK</em>}</div>
              </div>
            </div>
          )}

          {(td.fkOnlyInA.length > 0 || td.fkOnlyInB.length > 0) && (
            <div className="two-col">
              <div>
                <h4 className="ta">FKs solo en A ({td.fkOnlyInA.length})</h4>
                {td.fkOnlyInA.length ? <ul>{td.fkOnlyInA.map((f, i) => <li key={i}><code>{fkLabel(f)}</code></li>)}</ul> : <em>—</em>}
              </div>
              <div>
                <h4 className="tb">FKs solo en B ({td.fkOnlyInB.length})</h4>
                {td.fkOnlyInB.length ? <ul>{td.fkOnlyInB.map((f, i) => <li key={i}><code>{fkLabel(f)}</code></li>)}</ul> : <em>—</em>}
              </div>
            </div>
          )}
        </div>
      ))}
    </section>
  )
}

function fmt(v) {
  if (v === true) return 'sí'
  if (v === false) return 'no'
  if (v === null || v === undefined || v === '') return '∅'
  return String(v)
}

function Stat({ label, value, tone = '' }) {
  return (
    <div className={`stat ${tone}`}>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  )
}
