// Compara dos esquemas y produce un diff estructural (tablas, columnas, PK, FK, etc.).

function fkKey(fk) {
  return `${(fk.columns || []).join(',')} -> ${fk.refTable}(${(fk.refColumns || []).join(',')})`.toLowerCase()
}

function arrEq(a, b) {
  const x = [...(a || [])].map((s) => String(s).toLowerCase()).sort()
  const y = [...(b || [])].map((s) => String(s).toLowerCase()).sort()
  return x.length === y.length && x.every((v, i) => v === y[i])
}

export function compareSchemas(a, b, labelA = 'A', labelB = 'B') {
  const keysA = Object.keys(a.tables)
  const keysB = Object.keys(b.tables)
  const setB = new Set(keysB)
  const setA = new Set(keysA)

  const onlyInA = keysA.filter((k) => !setB.has(k)).map((k) => a.tables[k].name)
  const onlyInB = keysB.filter((k) => !setA.has(k)).map((k) => b.tables[k].name)
  const common = keysA.filter((k) => setB.has(k))

  const tableDiffs = []
  let totalDiffs = 0

  for (const key of common) {
    const ta = a.tables[key]
    const tb = b.tables[key]
    const colsA = Object.keys(ta.columns)
    const colsB = Object.keys(tb.columns)
    const colSetB = new Set(colsB)
    const colSetA = new Set(colsA)

    const colsOnlyInA = colsA.filter((c) => !colSetB.has(c)).map((c) => ta.columns[c].name)
    const colsOnlyInB = colsB.filter((c) => !colSetA.has(c)).map((c) => tb.columns[c].name)
    const colCommon = colsA.filter((c) => colSetB.has(c))

    const changedColumns = []
    for (const c of colCommon) {
      const ca = ta.columns[c]
      const cb = tb.columns[c]
      const changes = []
      if (ca.type !== cb.type) changes.push({ attr: 'tipo', a: ca.rawType || ca.type, b: cb.rawType || cb.type })
      if (ca.nullable !== cb.nullable) changes.push({ attr: 'nullable', a: ca.nullable, b: cb.nullable })
      if (String(ca.default ?? '') !== String(cb.default ?? '')) changes.push({ attr: 'default', a: ca.default, b: cb.default })
      if (ca.autoIncrement !== cb.autoIncrement) changes.push({ attr: 'autoIncrement', a: ca.autoIncrement, b: cb.autoIncrement })
      if (changes.length) changedColumns.push({ column: ca.name, changes })
    }

    // PK
    const pkChanged = !arrEq(ta.primaryKey, tb.primaryKey)

    // FK
    const fkA = new Map((ta.foreignKeys || []).map((f) => [fkKey(f), f]))
    const fkB = new Map((tb.foreignKeys || []).map((f) => [fkKey(f), f]))
    const fkOnlyInA = [...fkA.keys()].filter((k) => !fkB.has(k)).map((k) => fkA.get(k))
    const fkOnlyInB = [...fkB.keys()].filter((k) => !fkA.has(k)).map((k) => fkB.get(k))

    const n = colsOnlyInA.length + colsOnlyInB.length + changedColumns.length +
              (pkChanged ? 1 : 0) + fkOnlyInA.length + fkOnlyInB.length
    totalDiffs += n
    if (n > 0) {
      tableDiffs.push({
        table: ta.name,
        colsOnlyInA, colsOnlyInB, changedColumns,
        pkChanged, pkA: ta.primaryKey, pkB: tb.primaryKey,
        fkOnlyInA, fkOnlyInB,
      })
    }
  }

  totalDiffs += onlyInA.length + onlyInB.length

  return {
    labelA, labelB,
    summary: {
      tablesA: keysA.length,
      tablesB: keysB.length,
      onlyInA: onlyInA.length,
      onlyInB: onlyInB.length,
      commonTables: common.length,
      tablesWithChanges: tableDiffs.length,
      totalDiffs,
      identical: totalDiffs === 0,
    },
    onlyInA, onlyInB, tableDiffs,
  }
}
