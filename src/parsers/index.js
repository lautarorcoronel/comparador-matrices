import { parseSql } from './sql.js'
import { parseXlsx } from './xlsx.js'

// Detecta el tipo por extensión / contenido y devuelve un esquema normalizado.
export async function parseFile(file) {
  const name = file.name.toLowerCase()
  if (name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.xlsm')) {
    const buf = await file.arrayBuffer()
    const schema = await parseXlsx(buf)
    schema.fileName = file.name
    schema.kind = 'xlsx'
    return schema
  }
  if (name.endsWith('.sql') || name.endsWith('.ddl') || name.endsWith('.txt')) {
    const text = await file.text()
    const schema = parseSql(text)
    schema.fileName = file.name
    schema.kind = 'sql'
    return schema
  }
  // fallback: intentar como texto SQL
  const text = await file.text()
  const schema = parseSql(text)
  schema.fileName = file.name
  schema.kind = 'sql'
  return schema
}

export { parseSql, parseXlsx }
