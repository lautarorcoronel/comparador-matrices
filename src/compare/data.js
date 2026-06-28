// Comparación de DATOS (solo si el usuario activa el checkbox).
// Compara filas por tabla común usando la PK si existe; si no, por la fila completa.
// Acotado para no explotar en memoria/UI.

const MAX_DIFF_ROWS = 200

function rowKey(row, keyCols) {
  if (keyCols && keyCols.length) {
    return keyCols.map((c) => norm(row[c] ?? row[findCi(row, c)])).join('||')
  }
  return JSON.stringify(Object.keys(row).sort().map((k) => [k.toLowerCase(), norm(row[k])]))
}

function findCi(row, col) {
  const lc = String(col).toLowerCase()
  return Object.keys(row).find((k) => k.toLowerCase() === lc)
}

function norm(v) {
  if (v === null || v === undefined) return '∅'
  if (v instanceof Date) return v.toISOString()
  return String(v).trim()
}

export function compareData(a, b) {
  const keysA = Object.keys(a.tables)
  const keysB = Object.keys(b.tables)
  const setB = new Set(keysB)
  const common = keysA.filter((k) => setB.has(k))

  const tables = []
  for (const key of common) {
    const ta = a.tables[key]
    const tb = b.tables[key]
    if (!ta.rows.length && !tb.rows.length) continue

    // usar PK común si ambas la declaran y existe en columnas
    let keyCols = ta.primaryKey.filter((c) => tb.primaryKey.map((x) => x.toLowerCase()).includes(c.toLowerCase()))
    if (!keyCols.length) keyCols = null

    const mapA = new Map()
    for (const r of ta.rows) mapA.set(rowKey(r, keyCols), r)
    const mapB = new Map()
    for (const r of tb.rows) mapB.set(rowKey(r, keyCols), r)

    const onlyInA = []
    const onlyInB = []
    const changed = []

    for (const [k, r] of mapA) {
      if (!mapB.has(k)) onlyInA.push(r)
      else if (keyCols) {
        const diff = rowFieldDiff(r, mapB.get(k))
        if (diff.length) changed.push({ key: k, diff })
      }
    }
    for (const [k, r] of mapB) if (!mapA.has(k)) onlyInB.push(r)

    tables.push({
      table: ta.name,
      rowsA: ta.rows.length,
      rowsB: tb.rows.length,
      keyMode: keyCols ? `PK (${keyCols.join(', ')})` : 'fila completa',
      onlyInA: onlyInA.slice(0, MAX_DIFF_ROWS),
      onlyInB: onlyInB.slice(0, MAX_DIFF_ROWS),
      changed: changed.slice(0, MAX_DIFF_ROWS),
      onlyInACount: onlyInA.length,
      onlyInBCount: onlyInB.length,
      changedCount: changed.length,
      truncated: onlyInA.length > MAX_DIFF_ROWS || onlyInB.length > MAX_DIFF_ROWS || changed.length > MAX_DIFF_ROWS,
    })
  }
  return { tables }
}

function rowFieldDiff(ra, rb) {
  const cols = new Set([...Object.keys(ra), ...Object.keys(rb)].map((c) => c.toLowerCase()))
  const diff = []
  for (const c of cols) {
    const va = norm(ra[findCi(ra, c)])
    const vb = norm(rb[findCi(rb, c)])
    if (va !== vb) diff.push({ column: c, a: va, b: vb })
  }
  return diff
}
