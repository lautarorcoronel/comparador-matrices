import { readFileSync } from 'node:fs'
import { parseSql } from '../src/parsers/sql.js'
import { compareSchemas } from '../src/compare/schema.js'
import { compareData } from '../src/compare/data.js'

const a = parseSql(readFileSync(new URL('./a.sql', import.meta.url), 'utf8'))
const b = parseSql(readFileSync(new URL('./b.sql', import.meta.url), 'utf8'))

const res = compareSchemas(a, b, 'a.sql', 'b.sql')
console.log('=== SUMMARY ===')
console.log(res.summary)
console.log('onlyInA:', res.onlyInA, 'onlyInB:', res.onlyInB)
for (const td of res.tableDiffs) {
  console.log(`\n--- ${td.table} ---`)
  console.log(' colsOnlyInA:', td.colsOnlyInA, 'colsOnlyInB:', td.colsOnlyInB)
  console.log(' changed:', JSON.stringify(td.changedColumns))
  console.log(' pkChanged:', td.pkChanged, td.pkA, '/', td.pkB)
  console.log(' fkOnlyInA:', td.fkOnlyInA.map(f=>f.columns+'->'+f.refTable), 'fkOnlyInB:', td.fkOnlyInB.map(f=>f.columns+'->'+f.refTable))
}
console.log('\n=== DATA ===')
const data = compareData(a, b)
console.log(JSON.stringify(data.tables, null, 1))

import { buildMarkdownReport } from '../src/report/markdown.js'
import { writeFileSync } from 'node:fs'
const md = buildMarkdownReport(res, data, { labelA: 'a.sql', labelB: 'b.sql', schemaA: a, schemaB: b })
writeFileSync(new URL('./diff_report.md', import.meta.url), md)
const ddlIdx = md.indexOf('## Sentencias DDL')
console.log('\n=== DDL SECTION (preview) ===')
console.log(md.slice(ddlIdx, ddlIdx + 2200))
