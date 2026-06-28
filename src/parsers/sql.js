// Parser DDL tolerante y multi-dialecto (MySQL, PostgreSQL, SQL Server, genérico).
// Extrae un modelo de esquema; no ejecuta SQL.
// También parsea INSERT INTO para el modo "comparar datos".

// ---------- utilidades léxicas ----------

// Quita comentarios -- de línea y /* */ de bloque sin romper strings.
function stripComments(sql) {
  let out = ''
  let i = 0
  const n = sql.length
  while (i < n) {
    const c = sql[i]
    const c2 = sql[i + 1]
    // string entre comillas simples
    if (c === "'") {
      out += c
      i++
      while (i < n) {
        out += sql[i]
        if (sql[i] === "'" && sql[i + 1] === "'") { out += sql[i + 1]; i += 2; continue }
        if (sql[i] === "'") { i++; break }
        i++
      }
      continue
    }
    // comentario de línea
    if (c === '-' && c2 === '-') {
      while (i < n && sql[i] !== '\n') i++
      continue
    }
    if (c === '#' && (i === 0 || sql[i - 1] === '\n')) {
      while (i < n && sql[i] !== '\n') i++
      continue
    }
    // comentario de bloque
    if (c === '/' && c2 === '*') {
      i += 2
      while (i < n && !(sql[i] === '*' && sql[i + 1] === '/')) i++
      i += 2
      continue
    }
    out += c
    i++
  }
  return out
}

// Normaliza un identificador: quita `backticks`, "comillas", [corchetes] y esquema.
function unquote(id) {
  if (!id) return ''
  let s = id.trim()
  // tomar el último segmento calificado (esquema.tabla -> tabla), respetando comillas
  // split simple por punto fuera de comillas
  const parts = []
  let cur = ''
  let q = null
  for (const ch of s) {
    if (q) {
      cur += ch
      if ((q === '`' && ch === '`') || (q === '"' && ch === '"') || (q === ']' && ch === ']')) q = null
      continue
    }
    if (ch === '`' || ch === '"') { q = ch; cur += ch; continue }
    if (ch === '[') { q = ']'; cur += ch; continue }
    if (ch === '.') { parts.push(cur); cur = ''; continue }
    cur += ch
  }
  parts.push(cur)
  let last = parts[parts.length - 1].trim()
  last = last.replace(/^`(.*)`$/s, '$1')
            .replace(/^"(.*)"$/s, '$1')
            .replace(/^\[(.*)\]$/s, '$1')
  return last.trim()
}

// Divide por comas a nivel superior (respeta paréntesis y comillas).
function splitTopLevel(body) {
  const items = []
  let depth = 0
  let cur = ''
  let q = null
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]
    if (q) {
      cur += ch
      if (q === "'" && ch === "'" && body[i + 1] === "'") { cur += body[++i]; continue }
      if ((q === "'" && ch === "'") || (q === '`' && ch === '`') ||
          (q === '"' && ch === '"') || (q === ']' && ch === ']')) q = null
      continue
    }
    if (ch === "'" || ch === '`' || ch === '"') { q = ch; cur += ch; continue }
    if (ch === '[') { q = ']'; cur += ch; continue }
    if (ch === '(') { depth++; cur += ch; continue }
    if (ch === ')') { depth--; cur += ch; continue }
    if (ch === ',' && depth === 0) { items.push(cur.trim()); cur = ''; continue }
    cur += ch
  }
  if (cur.trim()) items.push(cur.trim())
  return items
}

// Lee el primer identificador (posiblemente entrecomillado) de un texto.
function readIdentifier(text) {
  const s = text.trimStart()
  if (!s) return { id: '', rest: '' }
  const open = s[0]
  const closeMap = { '`': '`', '"': '"', '[': ']' }
  if (closeMap[open]) {
    const close = closeMap[open]
    let i = 1
    let raw = open
    while (i < s.length) {
      raw += s[i]
      if (s[i] === close) { i++; break }
      i++
    }
    return { id: raw, rest: s.slice(i) }
  }
  const m = s.match(/^[\w$]+/)
  if (!m) return { id: '', rest: s }
  return { id: m[0], rest: s.slice(m[0].length) }
}

// Encuentra el contenido entre paréntesis balanceados a partir de la posición del '('.
function matchParens(text, startIdx) {
  let depth = 0
  let q = null
  for (let i = startIdx; i < text.length; i++) {
    const ch = text[i]
    if (q) {
      if (q === "'" && ch === "'" && text[i + 1] === "'") { i++; continue }
      if ((q === "'" && ch === "'") || (q === '`' && ch === '`') ||
          (q === '"' && ch === '"') || (q === ']' && ch === ']')) q = null
      continue
    }
    if (ch === "'" || ch === '`' || ch === '"') { q = ch; continue }
    if (ch === '[') { q = ']'; continue }
    if (ch === '(') depth++
    if (ch === ')') { depth--; if (depth === 0) return { body: text.slice(startIdx + 1, i), end: i } }
  }
  return { body: text.slice(startIdx + 1), end: text.length }
}

// ---------- parseo de columnas / constraints ----------

const CONSTRAINT_STARTS = /^(constraint|primary\s+key|foreign\s+key|unique|key|index|check|fulltext|spatial)\b/i

function parseColumnList(text) {
  // "(col1, col2)" o "col1, col2" -> [ids normalizados]
  let t = text.trim()
  if (t.startsWith('(')) t = t.slice(1, t.lastIndexOf(')'))
  return splitTopLevel(t).map((c) => unquote(c.split(/\s+/)[0]))
}

function parseColumnDef(def) {
  const { id, rest } = readIdentifier(def)
  const name = unquote(id)
  if (!name) return null
  let r = rest.trim()
  // tipo: primer token + posible (...) + posibles palabras de tipo (e.g. "double precision", "varying")
  const typeMatch = r.match(/^([A-Za-z][\w]*(\s+(precision|varying))?)\s*(\([^)]*\))?/i)
  let type = ''
  if (typeMatch) {
    type = typeMatch[0].replace(/\s+/g, ' ').trim()
    r = r.slice(typeMatch[0].length)
  }
  const upper = r.toUpperCase()
  const notNull = /\bNOT\s+NULL\b/.test(upper)
  const explicitNull = /(^|\s)NULL(\s|$)/.test(upper.replace(/NOT\s+NULL/g, ''))
  const isPk = /\bPRIMARY\s+KEY\b/.test(upper)
  const isUnique = /\bUNIQUE\b/.test(upper)
  const autoInc = /\b(AUTO_?INCREMENT|IDENTITY|SERIAL|GENERATED\s+(ALWAYS|BY\s+DEFAULT)\s+AS\s+IDENTITY)\b/.test(upper) ||
                  /\b(SERIAL|BIGSERIAL|SMALLSERIAL)\b/.test(type.toUpperCase())
  const defMatch = r.match(/\bDEFAULT\s+(.+?)(?=\s+(?:NOT\s+NULL|NULL|PRIMARY|UNIQUE|REFERENCES|CHECK|COMMENT|AUTO_INCREMENT|IDENTITY|GENERATED|COLLATE)\b|$)/i)
  let dflt = defMatch ? defMatch[1].trim() : null

  // FK inline:  col type REFERENCES other(col)
  let inlineFk = null
  const refMatch = r.match(/\bREFERENCES\s+([`"\[\]\w.]+)\s*(\(([^)]*)\))?/i)
  if (refMatch) {
    inlineFk = {
      columns: [name],
      refTable: unquote(refMatch[1]),
      refColumns: refMatch[3] ? parseColumnList(refMatch[3]) : [],
    }
  }

  return {
    column: {
      name,
      type: normalizeType(type),
      rawType: type,
      nullable: notNull ? false : true,
      default: dflt,
      autoIncrement: autoInc,
    },
    isPk,
    isUnique,
    inlineFk,
  }
}

// Normaliza alias de tipos comunes para comparar entre dialectos.
function normalizeType(type) {
  if (!type) return ''
  let t = type.toLowerCase().replace(/\s+/g, ' ').trim()
  const base = t.replace(/\(.*$/, '').trim()
  const params = (t.match(/\((.*)\)/) || [])[1]
  const alias = {
    int: 'integer', int4: 'integer', int8: 'bigint', int2: 'smallint',
    serial: 'integer', bigserial: 'bigint', smallserial: 'smallint',
    bool: 'boolean', bit: 'boolean',
    varchar: 'varchar', 'character varying': 'varchar', 'varchar varying': 'varchar',
    nvarchar: 'varchar', char: 'char', nchar: 'char', text: 'text', ntext: 'text',
    float: 'float', float8: 'double', 'double precision': 'double', real: 'float',
    datetime: 'timestamp', datetime2: 'timestamp', smalldatetime: 'timestamp',
    timestamptz: 'timestamp', numeric: 'decimal', dec: 'decimal', money: 'decimal',
  }
  const canon = alias[base] || base
  // conservar parámetros relevantes (longitud/precisión) para tipos de texto/decimal
  if (params && /^(varchar|char|decimal|numeric)$/.test(canon)) return `${canon}(${params})`
  return canon
}

// ---------- parseo de tablas ----------

function newSchema() {
  return { tables: {}, dialect: 'sql' }
}

function ensureTable(schema, name) {
  const key = name.toLowerCase()
  if (!schema.tables[key]) {
    schema.tables[key] = {
      name,
      columns: {},
      columnOrder: [],
      primaryKey: [],
      foreignKeys: [],
      uniques: [],
      indexes: [],
      rows: [],
    }
  }
  return schema.tables[key]
}

export function parseSql(sql) {
  const schema = newSchema()
  const clean = stripComments(sql)

  // CREATE TABLE
  const reCreate = /\bCREATE\s+(?:TEMP(?:ORARY)?\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?/gi
  let m
  while ((m = reCreate.exec(clean)) !== null) {
    const after = clean.slice(m.index + m[0].length)
    const { id, rest } = readIdentifier(after)
    const tableName = unquote(id)
    if (!tableName) continue
    const parenIdx = rest.indexOf('(')
    if (parenIdx === -1) continue
    const { body } = matchParens(rest, parenIdx)
    const table = ensureTable(schema, tableName)
    const items = splitTopLevel(body)
    for (const item of items) {
      if (CONSTRAINT_STARTS.test(item)) {
        parseConstraint(item, table)
      } else {
        const parsed = parseColumnDef(item)
        if (parsed && parsed.column) {
          const col = parsed.column
          if (!table.columns[col.name.toLowerCase()]) table.columnOrder.push(col.name)
          table.columns[col.name.toLowerCase()] = col
          if (parsed.isPk && !table.primaryKey.includes(col.name)) table.primaryKey.push(col.name)
          if (parsed.isUnique) table.uniques.push([col.name])
          if (parsed.inlineFk) table.foreignKeys.push(parsed.inlineFk)
        }
      }
    }
  }

  // ALTER TABLE ... ADD [CONSTRAINT ...] (FOREIGN KEY | PRIMARY KEY | UNIQUE)
  const reAlter = /\bALTER\s+TABLE\s+([`"\[\]\w.]+)\s+([\s\S]*?);/gi
  while ((m = reAlter.exec(clean)) !== null) {
    const table = ensureTable(schema, unquote(m[1]))
    const actions = m[2]
    // FOREIGN KEY
    const reFk = /FOREIGN\s+KEY\s*\(([^)]*)\)\s*REFERENCES\s+([`"\[\]\w.]+)\s*(\(([^)]*)\))?/gi
    let fk
    while ((fk = reFk.exec(actions)) !== null) {
      table.foreignKeys.push({
        columns: parseColumnList(fk[1]),
        refTable: unquote(fk[2]),
        refColumns: fk[4] ? parseColumnList(fk[4]) : [],
      })
    }
    const pk = actions.match(/PRIMARY\s+KEY\s*\(([^)]*)\)/i)
    if (pk) for (const c of parseColumnList(pk[1])) if (!table.primaryKey.includes(c)) table.primaryKey.push(c)
  }

  parseInserts(clean, schema)
  finalizeSchema(schema)
  return schema
}

// Las columnas de la PK son implícitamente NOT NULL en todos los dialectos.
export function finalizeSchema(schema) {
  for (const t of Object.values(schema.tables)) {
    for (const pk of t.primaryKey) {
      const col = t.columns[pk.toLowerCase()]
      if (col) col.nullable = false
    }
  }
}

function parseConstraint(item, table) {
  let t = item.trim()
  // quitar "CONSTRAINT nombre"
  const cm = t.match(/^constraint\s+([`"\[\]\w.]+)\s+/i)
  if (cm) t = t.slice(cm[0].length)
  const u = t.toUpperCase()

  const fk = t.match(/FOREIGN\s+KEY\s*\(([^)]*)\)\s*REFERENCES\s+([`"\[\]\w.]+)\s*(\(([^)]*)\))?/i)
  if (fk) {
    table.foreignKeys.push({
      columns: parseColumnList(fk[1]),
      refTable: unquote(fk[2]),
      refColumns: fk[4] ? parseColumnList(fk[4]) : [],
    })
    return
  }
  if (/^PRIMARY\s+KEY/i.test(t)) {
    const cols = t.match(/\(([^)]*)\)/)
    if (cols) for (const c of parseColumnList(cols[1])) if (!table.primaryKey.includes(c)) table.primaryKey.push(c)
    return
  }
  if (/^UNIQUE/i.test(t)) {
    const cols = t.match(/\(([^)]*)\)/)
    if (cols) table.uniques.push(parseColumnList(cols[1]))
    return
  }
  if (/^(KEY|INDEX|FULLTEXT|SPATIAL)/i.test(u)) {
    const cols = t.match(/\(([^)]*)\)/)
    if (cols) table.indexes.push(parseColumnList(cols[1]))
    return
  }
  // CHECK u otros: ignorar para el esquema comparado
}

// ---------- INSERTs (modo datos) ----------

function splitValues(text) {
  // divide los tuples "(...),(...)" a nivel superior
  return splitTopLevel(text).map((v) => {
    let s = v.trim()
    if (s.startsWith('(')) s = s.slice(1, s.lastIndexOf(')'))
    return splitTopLevel(s).map(parseScalar)
  })
}

function parseScalar(v) {
  const s = v.trim()
  if (/^null$/i.test(s)) return null
  if (/^'.*'$/s.test(s)) return s.slice(1, -1).replace(/''/g, "'")
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s)
  return s
}

function parseInserts(clean, schema) {
  const re = /\bINSERT\s+(?:IGNORE\s+)?INTO\s+([`"\[\]\w.]+)\s*(\(([^)]*)\))?\s*VALUES\s*/gi
  let m
  while ((m = re.exec(clean)) !== null) {
    const table = ensureTable(schema, unquote(m[1]))
    const cols = m[3] ? parseColumnList(m[3]) : table.columnOrder
    // capturar el bloque VALUES hasta el ';'
    const start = re.lastIndex
    let end = clean.indexOf(';', start)
    if (end === -1) end = clean.length
    const valuesText = clean.slice(start, end)
    const tuples = splitValues(valuesText)
    for (const tuple of tuples) {
      const row = {}
      tuple.forEach((val, i) => { row[cols[i] || `col${i}`] = val })
      table.rows.push(row)
    }
  }
}
