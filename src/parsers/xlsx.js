// Parser de .xlsx con auto-detección de formato:
//  A) Diccionario de datos: una hoja con columnas tabla|columna|tipo|nullable|fk...
//  B) Hojas-como-tabla: cada hoja es una tabla, la primera fila son las columnas.
import * as XLSX from 'xlsx'
import { finalizeSchema } from './sql.js'

const HEADER_SYNONYMS = {
  table: ['tabla', 'table', 'entidad', 'entity', 'tabla_nombre', 'nombre_tabla', 'tablename', 'table_name'],
  column: ['columna', 'column', 'campo', 'field', 'atributo', 'columnname', 'column_name', 'nombre_columna'],
  type: ['tipo', 'type', 'datatype', 'data_type', 'tipo_dato', 'tipodato'],
  nullable: ['nullable', 'nulo', 'nulos', 'permite_nulos', 'admite_nulos', 'is_nullable', 'null'],
  pk: ['pk', 'primary_key', 'primarykey', 'clave_primaria', 'es_pk', 'llave_primaria', 'is_pk'],
  fk: ['fk', 'foreign_key', 'foreignkey', 'clave_foranea', 'llave_foranea', 'referencia', 'references', 'ref'],
  default: ['default', 'valor_default', 'valor_por_defecto', 'predeterminado'],
}

function norm(s) {
  return String(s ?? '').trim().toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // sin tildes
}

function matchHeader(headers, kind) {
  const syns = HEADER_SYNONYMS[kind]
  for (let i = 0; i < headers.length; i++) {
    const h = norm(headers[i])
    if (syns.includes(h)) return i
  }
  // coincidencia parcial
  for (let i = 0; i < headers.length; i++) {
    const h = norm(headers[i])
    if (syns.some((s) => h.includes(s))) return i
  }
  return -1
}

function truthy(v) {
  const s = norm(v)
  return ['1', 'true', 'si', 'sí', 'yes', 'y', 'x', 't', 'verdadero'].includes(s)
}

function inferType(values) {
  let seen = false
  let allInt = true, allNum = true, allBool = true, allDate = true
  for (const v of values) {
    if (v === null || v === undefined || v === '') continue
    seen = true
    if (typeof v === 'number') {
      allBool = false; allDate = false
      if (!Number.isInteger(v)) allInt = false
    } else if (v instanceof Date) {
      allInt = false; allNum = false; allBool = false
    } else {
      const s = norm(v)
      if (!['true', 'false', '0', '1', 'si', 'no'].includes(s)) allBool = false
      if (!/^-?\d+$/.test(s)) allInt = false
      if (!/^-?\d+(\.\d+)?$/.test(s)) allNum = false
      if (isNaN(Date.parse(v))) allDate = false
    }
  }
  if (!seen) return 'text'
  if (allBool) return 'boolean'
  if (allInt) return 'integer'
  if (allNum) return 'decimal'
  if (allDate) return 'timestamp'
  return 'text'
}

function newTable(name) {
  return {
    name, columns: {}, columnOrder: [], primaryKey: [], foreignKeys: [],
    uniques: [], indexes: [], rows: [],
  }
}

function looksLikeDictionary(headers) {
  return matchHeader(headers, 'table') !== -1 && matchHeader(headers, 'column') !== -1
}

export async function parseXlsx(arrayBuffer) {
  const wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: true })
  const schema = { tables: {}, source: 'xlsx', mode: null }

  // ¿alguna hoja es un diccionario de datos?
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, blankrows: false })
    if (!rows.length) continue
    const headers = rows[0].map((h) => String(h ?? ''))
    if (looksLikeDictionary(headers)) {
      schema.mode = 'dictionary'
      parseDictionarySheet(headers, rows.slice(1), schema)
    }
  }
  if (schema.mode === 'dictionary') { finalizeSchema(schema); return schema }

  // si no, cada hoja = tabla
  schema.mode = 'sheets'
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, blankrows: false })
    if (!rows.length) continue
    const headers = rows[0].map((h) => String(h ?? '').trim()).filter(Boolean)
    if (!headers.length) continue
    const table = newTable(sheetName)
    schema.tables[sheetName.toLowerCase()] = table
    const dataRows = rows.slice(1)
    headers.forEach((h, idx) => {
      const colValues = dataRows.map((r) => r[idx])
      const nullable = colValues.some((v) => v === null || v === undefined || v === '')
      table.columns[h.toLowerCase()] = {
        name: h, type: inferType(colValues), rawType: '(inferido)', nullable, default: null, autoIncrement: false,
      }
      table.columnOrder.push(h)
    })
    for (const r of dataRows) {
      const row = {}
      headers.forEach((h, idx) => { row[h] = r[idx] })
      table.rows.push(row)
    }
  }
  finalizeSchema(schema)
  return schema
}

function parseDictionarySheet(headers, dataRows, schema) {
  const iTable = matchHeader(headers, 'table')
  const iCol = matchHeader(headers, 'column')
  const iType = matchHeader(headers, 'type')
  const iNull = matchHeader(headers, 'nullable')
  const iPk = matchHeader(headers, 'pk')
  const iFk = matchHeader(headers, 'fk')
  const iDef = matchHeader(headers, 'default')

  for (const r of dataRows) {
    const tableName = String(r[iTable] ?? '').trim()
    const colName = String(r[iCol] ?? '').trim()
    if (!tableName || !colName) continue
    const key = tableName.toLowerCase()
    if (!schema.tables[key]) schema.tables[key] = newTable(tableName)
    const table = schema.tables[key]
    const isPk = iPk !== -1 && truthy(r[iPk])
    table.columns[colName.toLowerCase()] = {
      name: colName,
      type: iType !== -1 ? norm(r[iType]) || 'text' : 'text',
      rawType: iType !== -1 ? String(r[iType] ?? '') : '',
      nullable: iNull !== -1 ? !falsyNullable(r[iNull]) : true,
      default: iDef !== -1 ? (r[iDef] ?? null) : null,
      autoIncrement: false,
    }
    table.columnOrder.push(colName)
    if (isPk && !table.primaryKey.includes(colName)) table.primaryKey.push(colName)
    if (iFk !== -1 && r[iFk]) {
      const ref = String(r[iFk]).trim()
      const mm = ref.match(/([\w]+)\s*[.(]\s*([\w]+)/)
      table.foreignKeys.push({
        columns: [colName],
        refTable: mm ? mm[1] : ref,
        refColumns: mm ? [mm[2]] : [],
      })
    }
  }
}

// nullable: "NO"/"NOT NULL"/false => no nullable
function falsyNullable(v) {
  const s = norm(v)
  return ['no', 'not null', 'notnull', 'false', '0', 'n', 'f'].includes(s)
}
