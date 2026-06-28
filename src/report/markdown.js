// Genera un reporte Markdown de las diferencias, orientado a que un agente lo resuelva.
// Cada diferencia se expresa como contexto A/B + acción sugerida para alinear B con A.
import { generateDdl } from './ddl.js'

function fmt(v) {
  if (v === true) return '`sí`'
  if (v === false) return '`no`'
  if (v === null || v === undefined || v === '') return '`∅` (vacío)'
  return `\`${String(v)}\``
}

function fkLabel(fk) {
  return `${(fk.columns || []).join(', ')} → ${fk.refTable}(${(fk.refColumns || []).join(', ')})`
}

function attrName(attr) {
  return ({ tipo: 'tipo de dato', nullable: 'nullabilidad', default: 'valor por defecto', autoIncrement: 'auto-incremento' })[attr] || attr
}

// schemaResult: salida de compareSchemas. dataResult: salida de compareData (o null).
// opts: { labelA, labelB }
export function buildMarkdownReport(schemaResult, dataResult, opts = {}) {
  const A = opts.labelA || schemaResult.labelA || 'A'
  const B = opts.labelB || schemaResult.labelB || 'B'
  const s = schemaResult.summary
  const lines = []

  lines.push('# Reporte de diferencias de esquema')
  lines.push('')
  lines.push('> Documento generado automáticamente por **Análisis de Matrices**.')
  lines.push('> Convención: **A** es el esquema de referencia y **B** el que se quiere alinear.')
  lines.push('> Cada diferencia incluye una **acción sugerida** para llevar B al estado de A.')
  lines.push('> Invertí el sentido si tu fuente de verdad es B.')
  lines.push('')
  lines.push('| | Origen | Tablas |')
  lines.push('|---|---|---|')
  lines.push(`| **A** | \`${A}\` | ${s.tablesA} |`)
  lines.push(`| **B** | \`${B}\` | ${s.tablesB} |`)
  lines.push('')
  lines.push('## Resumen')
  lines.push('')
  lines.push(`- Tablas comunes: **${s.commonTables}**`)
  lines.push(`- Tablas solo en A: **${s.onlyInA}**`)
  lines.push(`- Tablas solo en B: **${s.onlyInB}**`)
  lines.push(`- Tablas con cambios: **${s.tablesWithChanges}**`)
  lines.push(`- Diferencias estructurales totales: **${s.totalDiffs}**`)
  lines.push('')

  if (s.identical) {
    lines.push('✅ **Los esquemas son estructuralmente idénticos.** No hay acciones pendientes.')
    lines.push('')
  }

  // Checklist de acciones (resumen accionable arriba de todo)
  const tasks = collectTasks(schemaResult, A, B)
  if (tasks.length) {
    lines.push('## Checklist de acciones')
    lines.push('')
    for (const t of tasks) lines.push(`- [ ] ${t}`)
    lines.push('')
  }

  // Detalle
  if (schemaResult.onlyInA.length || schemaResult.onlyInB.length) {
    lines.push('## Tablas presentes en una sola matriz')
    lines.push('')
    if (schemaResult.onlyInA.length) {
      lines.push(`### Solo en A (faltan en B) — ${schemaResult.onlyInA.length}`)
      lines.push('')
      for (const t of schemaResult.onlyInA) {
        lines.push(`- \`${t}\` — **Acción:** crear la tabla \`${t}\` en B.`)
      }
      lines.push('')
    }
    if (schemaResult.onlyInB.length) {
      lines.push(`### Solo en B (no existen en A) — ${schemaResult.onlyInB.length}`)
      lines.push('')
      for (const t of schemaResult.onlyInB) {
        lines.push(`- \`${t}\` — **Acción:** evaluar si debe eliminarse de B o agregarse a A.`)
      }
      lines.push('')
    }
  }

  if (schemaResult.tableDiffs.length) {
    lines.push('## Diferencias por tabla')
    lines.push('')
    for (const td of schemaResult.tableDiffs) {
      lines.push(`### Tabla \`${td.table}\``)
      lines.push('')

      if (td.colsOnlyInA.length) {
        lines.push(`**Columnas solo en A (faltan en B):**`)
        lines.push('')
        for (const c of td.colsOnlyInA) lines.push(`- \`${c}\` — **Acción:** agregar la columna \`${c}\` a \`${td.table}\` en B.`)
        lines.push('')
      }
      if (td.colsOnlyInB.length) {
        lines.push(`**Columnas solo en B (no existen en A):**`)
        lines.push('')
        for (const c of td.colsOnlyInB) lines.push(`- \`${c}\` — **Acción:** evaluar si eliminar \`${c}\` de B o agregarla a A.`)
        lines.push('')
      }

      if (td.changedColumns.length) {
        lines.push('**Columnas con atributos distintos:**')
        lines.push('')
        lines.push('| Columna | Atributo | A | B | Acción sugerida |')
        lines.push('|---|---|---|---|---|')
        for (const cc of td.changedColumns) {
          for (const ch of cc.changes) {
            lines.push(`| \`${cc.column}\` | ${attrName(ch.attr)} | ${fmt(ch.a)} | ${fmt(ch.b)} | Ajustar \`${cc.column}\` en B a ${fmt(ch.a)} |`)
          }
        }
        lines.push('')
      }

      if (td.pkChanged) {
        lines.push('**Clave primaria distinta:**')
        lines.push('')
        lines.push(`- A: ${td.pkA.length ? '`' + td.pkA.join(', ') + '`' : '_sin PK_'}`)
        lines.push(`- B: ${td.pkB.length ? '`' + td.pkB.join(', ') + '`' : '_sin PK_'}`)
        lines.push(`- **Acción:** redefinir la PK de \`${td.table}\` en B como ${td.pkA.length ? '`' + td.pkA.join(', ') + '`' : 'sin PK'}.`)
        lines.push('')
      }

      if (td.fkOnlyInA.length) {
        lines.push('**FKs solo en A (faltan en B):**')
        lines.push('')
        for (const f of td.fkOnlyInA) lines.push(`- \`${fkLabel(f)}\` — **Acción:** crear esta FK en B.`)
        lines.push('')
      }
      if (td.fkOnlyInB.length) {
        lines.push('**FKs solo en B (no existen en A):**')
        lines.push('')
        for (const f of td.fkOnlyInB) lines.push(`- \`${fkLabel(f)}\` — **Acción:** evaluar si eliminar esta FK de B o agregarla a A.`)
        lines.push('')
      }
    }
  }

  // DDL sugerido (propuestas + qué analizar + preguntas a resolver)
  const ddl = generateDdl(schemaResult, opts.schemaA, opts.schemaB)
  if (ddl.length) {
    lines.push('## Sentencias DDL sugeridas (PROPUESTAS — no ejecutar a ciegas)')
    lines.push('')
    lines.push('> ⚠️ **Protocolo obligatorio para el agente.** El SQL de abajo es un punto de partida,')
    lines.push('> **no** una solución lista. Antes de ejecutar **cualquier** sentencia debés:')
    lines.push('>')
    lines.push('> 1. **No asumir nada.** No infieras dialecto, tipos exactos, nombres de constraints,')
    lines.push('>    políticas de FK, ni la dirección de la verdad (¿manda A o B?). Si no está confirmado, **preguntá**.')
    lines.push('> 2. **Analizar los datos reales de B** antes de cada cambio (NULLs, duplicados, huérfanos,')
    lines.push('>    truncamiento por tipo) — el reporte se basa solo en el esquema, no en los datos.')
    lines.push('> 3. **Resolver todas las "Preguntas a resolver"** de cada ítem con el responsable.')
    lines.push('>    Si una pregunta queda sin respuesta, **no apliques** esa sentencia.')
    lines.push('> 4. **Confirmar el motor/dialecto de B** (MySQL, PostgreSQL, SQL Server…): la sintaxis de')
    lines.push('>    `ALTER COLUMN`, auto-incremento e `IDENTITY`/`SERIAL` cambia entre motores. Los placeholders')
    lines.push('>    `<...>` deben completarse manualmente, nunca adivinarse.')
    lines.push('> 5. **Tratar como DESTRUCTIVO** todo `DROP` (tabla, columna, constraint): van comentados')
    lines.push('>    a propósito; requieren confirmación explícita y respaldo previo.')
    lines.push('> 6. Aplicar en un entorno de prueba y **verificar** antes de tocar producción.')
    lines.push('')
    const sev = { alta: '🔴 alta', media: '🟡 media', baja: '🟢 baja' }
    for (const p of ddl) {
      lines.push(`### [${p.id}] ${p.title}`)
      lines.push('')
      lines.push(`- **Tabla:** \`${p.table}\` · **Atención requerida:** ${sev[p.severity] || p.severity}`)
      lines.push('')
      lines.push('**SQL propuesto:**')
      lines.push('')
      lines.push('```sql')
      lines.push(p.sql.join('\n\n'))
      lines.push('```')
      lines.push('')
      if (p.analyze.length) {
        lines.push('**Qué debe analizar el agente:**')
        lines.push('')
        for (const a of p.analyze) lines.push(`- ${a}`)
        lines.push('')
      }
      if (p.questions.length) {
        lines.push('**Preguntas a resolver antes de aplicar (no asumir respuestas):**')
        lines.push('')
        for (const q of p.questions) lines.push(`- [ ] ${q}`)
        lines.push('')
      }
    }
  }

  // Datos (opcional)
  if (dataResult && dataResult.tables.length) {
    lines.push('## Diferencias de datos')
    lines.push('')
    lines.push('> Comparación de filas en tablas comunes. Solo informativo para el agente.')
    lines.push('')
    for (const t of dataResult.tables) {
      const identical = t.onlyInACount === 0 && t.onlyInBCount === 0 && t.changedCount === 0
      lines.push(`### \`${t.table}\``)
      lines.push('')
      lines.push(`- Filas en A: ${t.rowsA} · Filas en B: ${t.rowsB} · clave usada: ${t.keyMode}`)
      if (identical) {
        lines.push('- ✅ Datos idénticos en tablas comunes.')
        lines.push('')
        continue
      }
      lines.push(`- Filas solo en A: **${t.onlyInACount}** · solo en B: **${t.onlyInBCount}** · cambiadas: **${t.changedCount}**`)
      if (t.truncated) lines.push('- ⚠️ Resultados acotados a 200 filas por tabla.')
      lines.push('')
      if (t.changed.length) {
        lines.push('| Clave | Columna | A | B |')
        lines.push('|---|---|---|---|')
        for (const row of t.changed) {
          for (const d of row.diff) {
            lines.push(`| \`${row.key}\` | ${d.column} | \`${d.a}\` | \`${d.b}\` |`)
          }
        }
        lines.push('')
      }
    }
  }

  lines.push('---')
  lines.push('')
  lines.push('### Instrucciones para el agente')
  lines.push('')
  lines.push('1. **No asumas nada.** Este reporte describe diferencias de *esquema*, no el estado de los datos')
  lines.push('   ni el motor de destino. Cualquier dato faltante (dialecto, dirección de la verdad, nombres de')
  lines.push('   constraints, tipos exactos, políticas de FK) **se pregunta**, no se infiere.')
  lines.push('2. Tratá cada ítem del **Checklist de acciones** como una tarea independiente.')
  lines.push('3. Para cada propuesta DDL, **primero** resolvé sus *Preguntas a resolver* y **analizá los datos')
  lines.push('   reales de B**; recién entonces adaptá y aplicá la sentencia. Si falta una respuesta, no apliques.')
  lines.push('4. Aplicá los cambios sobre **B** para alinearlo con **A** salvo que el responsable indique lo contrario.')
  lines.push('5. Todo `DROP` (tabla/columna/constraint) es **destructivo**: requiere confirmación explícita y respaldo.')
  lines.push('6. Probá en un entorno no productivo y verificá el resultado antes de promover los cambios.')
  lines.push('')

  return lines.join('\n')
}

function collectTasks(r, A, B) {
  const tasks = []
  for (const t of r.onlyInA) tasks.push(`Crear tabla \`${t}\` en B.`)
  for (const t of r.onlyInB) tasks.push(`Revisar tabla \`${t}\` que solo existe en B (eliminar o portar a A).`)
  for (const td of r.tableDiffs) {
    for (const c of td.colsOnlyInA) tasks.push(`Agregar columna \`${td.table}.${c}\` en B.`)
    for (const c of td.colsOnlyInB) tasks.push(`Revisar columna \`${td.table}.${c}\` que solo existe en B.`)
    for (const cc of td.changedColumns) {
      const attrs = cc.changes.map((ch) => attrName(ch.attr)).join(', ')
      tasks.push(`Alinear \`${td.table}.${cc.column}\` en B (${attrs}).`)
    }
    if (td.pkChanged) tasks.push(`Redefinir PK de \`${td.table}\` en B.`)
    for (const f of td.fkOnlyInA) tasks.push(`Crear FK \`${fkLabel(f)}\` en \`${td.table}\` (B).`)
    for (const f of td.fkOnlyInB) tasks.push(`Revisar FK \`${fkLabel(f)}\` que solo existe en \`${td.table}\` (B).`)
  }
  return tasks
}
