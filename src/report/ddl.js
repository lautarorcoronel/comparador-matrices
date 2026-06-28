// Genera DDL SUGERIDO (propuestas, no ejecutables a ciegas) para alinear B con A.
// Cada propuesta incluye: la(s) sentencia(s), los riesgos a analizar y las
// preguntas que el agente DEBE resolver antes de aplicar. No asume nada.

function typeText(col) {
  const raw = (col.rawType || '').trim()
  if (raw && raw !== '(inferido)') return { text: raw, inferred: false }
  // tipo inferido (xlsx hojas) o vacío: usar el normalizado pero marcarlo
  return { text: (col.type || 'TEXT').toUpperCase(), inferred: true }
}

function colClause(col) {
  const { text } = typeText(col)
  let s = `${col.name} ${text}`
  if (col.nullable === false) s += ' NOT NULL'
  if (col.default !== null && col.default !== undefined && col.default !== '') s += ` DEFAULT ${col.default}`
  return s
}

function fkClause(fk, name) {
  const cols = (fk.columns || []).join(', ')
  const ref = `${fk.refTable}(${(fk.refColumns || []).join(', ')})`
  return `${name ? `CONSTRAINT ${name} ` : ''}FOREIGN KEY (${cols}) REFERENCES ${ref}`
}

// schemaResult: compareSchemas(); schemaA/schemaB: esquemas completos.
// Devuelve array de propuestas: { id, table, title, severity, sql:[], analyze:[], questions:[] }
export function generateDdl(schemaResult, schemaA, schemaB) {
  const props = []
  const tA = (name) => schemaA?.tables?.[name.toLowerCase()]
  const tB = (name) => schemaB?.tables?.[name.toLowerCase()]
  let n = 0
  const push = (p) => props.push({ id: `T${++n}`, ...p })

  // --- Tablas solo en A: crear en B ---
  for (const name of schemaResult.onlyInA) {
    const t = tA(name)
    let sql = `-- propuesta: crear la tabla en B\nCREATE TABLE ${name} (`
    if (t) {
      const parts = []
      for (const c of t.columnOrder) parts.push('  ' + colClause(t.columns[c.toLowerCase()]))
      if (t.primaryKey.length) parts.push(`  PRIMARY KEY (${t.primaryKey.join(', ')})`)
      t.foreignKeys.forEach((fk, i) => parts.push('  ' + fkClause(fk, `fk_${name}_${i + 1}`)))
      sql += '\n' + parts.join(',\n') + '\n);'
    } else {
      sql += '\n  -- (no se pudo reconstruir la definición desde A)\n);'
    }
    push({
      table: name, title: `Crear tabla \`${name}\` en B`, severity: 'media',
      sql: [sql],
      analyze: [
        'Confirmar que la ausencia de esta tabla en B no sea intencional.',
        'Revisar tipos exactos, longitudes y constraints contra el motor real de B.',
      ],
      questions: [
        `¿La tabla \`${name}\` debe existir en B, o su ausencia es deliberada?`,
        '¿El reconstruido de tipos/PK/FK desde A es correcto para el dominio de B?',
        t && t.foreignKeys.length ? 'Las tablas referenciadas por las FK, ¿ya existen en B?' : null,
      ].filter(Boolean),
    })
  }

  // --- Tablas solo en B: NO eliminar sin preguntar ---
  for (const name of schemaResult.onlyInB) {
    push({
      table: name, title: `Tabla \`${name}\` existe solo en B`, severity: 'alta',
      sql: [`-- propuesta DESTRUCTIVA (no ejecutar sin confirmar)\n-- DROP TABLE ${name};`],
      analyze: [
        'Determinar si la tabla sobra en B o falta en A.',
        'Si contiene datos, evaluar respaldo/migración antes de cualquier eliminación.',
      ],
      questions: [
        `¿\`${name}\` debe eliminarse de B, o en realidad falta en A y hay que portarla allá?`,
        '¿Tiene datos o dependencias (FKs entrantes, vistas, procedimientos) que se romperían?',
      ],
    })
  }

  // --- Diferencias por tabla ---
  for (const td of schemaResult.tableDiffs) {
    const a = tA(td.table)
    const b = tB(td.table)

    // columnas solo en A: agregar a B
    for (const colName of td.colsOnlyInA) {
      const col = a?.columns?.[colName.toLowerCase()]
      const { inferred } = col ? typeText(col) : { inferred: true }
      const sql = col ? `ALTER TABLE ${td.table} ADD COLUMN ${colClause(col)};`
                      : `ALTER TABLE ${td.table} ADD COLUMN ${colName} <TIPO>;`
      const questions = [
        '¿El tipo/longitud/precisión coincide con el dominio real de los datos?',
      ]
      if (col && col.nullable === false && (col.default === null || col.default === '')) {
        questions.unshift(`\`${colName}\` es NOT NULL sin DEFAULT: ¿qué valor backfill para las filas existentes en B, o se agrega NULL y se completa luego?`)
      }
      if (inferred) questions.push('El tipo proviene de inferencia (Excel): confirmar el tipo SQL exacto.')
      push({
        table: td.table, title: `Agregar columna \`${td.table}.${colName}\` en B`, severity: col && col.nullable === false ? 'alta' : 'media',
        sql: [sql],
        analyze: [
          'Verificar el impacto sobre filas existentes (NOT NULL / DEFAULT).',
          'Confirmar el tipo exacto contra el motor de B.',
        ],
        questions,
      })
    }

    // columnas solo en B: no eliminar sin preguntar
    for (const colName of td.colsOnlyInB) {
      push({
        table: td.table, title: `Columna \`${td.table}.${colName}\` existe solo en B`, severity: 'alta',
        sql: [`-- propuesta DESTRUCTIVA (no ejecutar sin confirmar)\n-- ALTER TABLE ${td.table} DROP COLUMN ${colName};`],
        analyze: ['Decidir si la columna sobra en B o falta en A.', 'Si tiene datos, evaluar preservación/migración.'],
        questions: [
          `¿\`${colName}\` debe eliminarse de B, o falta en A y hay que agregarla allá?`,
          '¿La columna contiene datos en uso o está referenciada por índices/constraints?',
        ],
      })
    }

    // columnas con atributos distintos
    for (const cc of td.changedColumns) {
      const col = a?.columns?.[cc.column.toLowerCase()]
      const colB = b?.columns?.[cc.column.toLowerCase()]
      const sql = []
      const analyze = []
      const questions = []
      for (const ch of cc.changes) {
        if (ch.attr === 'tipo') {
          sql.push(`-- alinear tipo con A (sintaxis según motor de B)\nALTER TABLE ${td.table} ALTER COLUMN ${cc.column} TYPE ${col ? typeText(col).text : '<TIPO_A>'};`)
          analyze.push(`Cambio de tipo B(${ch.b}) → A(${ch.a}): verificar si es una conversión segura para los datos existentes.`)
          questions.push(`El cambio de tipo a \`${ch.a}\`, ¿puede truncar o perder precisión/datos en B? ¿Se requiere conversión o cast explícito?`)
        } else if (ch.attr === 'nullable') {
          if (ch.a === false) {
            sql.push(`-- requiere que no existan NULLs en B\nALTER TABLE ${td.table} ALTER COLUMN ${cc.column} SET NOT NULL;`)
            questions.push(`Para poner \`${cc.column}\` como NOT NULL: ¿existen filas con NULL en B? Definir estrategia de backfill antes.`)
          } else {
            sql.push(`ALTER TABLE ${td.table} ALTER COLUMN ${cc.column} DROP NOT NULL;`)
          }
          analyze.push('Revisar nulabilidad actual de los datos en B.')
        } else if (ch.attr === 'default') {
          const def = col && col.default ? col.default : '<DEFAULT_A>'
          sql.push(`ALTER TABLE ${td.table} ALTER COLUMN ${cc.column} SET DEFAULT ${def};`)
          questions.push(`El nuevo DEFAULT (\`${ch.a}\`), ¿aplica solo a filas nuevas o también hay que backfillear las existentes?`)
        } else if (ch.attr === 'autoIncrement') {
          sql.push(`-- auto-incremento/identity: sintaxis MUY dependiente del motor (SERIAL/IDENTITY/AUTO_INCREMENT)\n-- revisar manualmente para ${td.table}.${cc.column}`)
          questions.push('El auto-incremento depende del motor: confirmar mecanismo (SERIAL / IDENTITY / AUTO_INCREMENT) y secuencia/semilla.')
        }
      }
      push({
        table: td.table, title: `Alinear \`${td.table}.${cc.column}\` en B`, severity: 'media',
        sql, analyze: analyze.length ? analyze : ['Validar el atributo contra datos y motor de B.'], questions,
      })
    }

    // PK distinta
    if (td.pkChanged) {
      const sql = []
      if (td.pkB.length) sql.push(`-- quitar PK actual de B (puede requerir nombre del constraint)\nALTER TABLE ${td.table} DROP CONSTRAINT <pk_actual>;`)
      if (td.pkA.length) sql.push(`ALTER TABLE ${td.table} ADD PRIMARY KEY (${td.pkA.join(', ')});`)
      push({
        table: td.table, title: `Redefinir PK de \`${td.table}\` en B`, severity: 'alta',
        sql,
        analyze: [
          `PK en A: ${td.pkA.join(', ') || 'sin PK'} · PK en B: ${td.pkB.join(', ') || 'sin PK'}.`,
          'Una PK nueva exige unicidad y no-nulos en esas columnas; otras tablas pueden referenciarla por FK.',
        ],
        questions: [
          `¿Las columnas \`${td.pkA.join(', ') || '(ninguna)'}\` son únicas y no nulas en los datos actuales de B?`,
          '¿Hay FKs que apuntan a la PK actual de B y se romperían al cambiarla?',
          '¿Cuál es el nombre real del constraint de PK a eliminar en B?',
        ],
      })
    }

    // FKs solo en A: crear en B
    td.fkOnlyInA.forEach((fk, i) => {
      push({
        table: td.table, title: `Crear FK en \`${td.table}\` (B): ${fk.columns.join(', ')} → ${fk.refTable}`, severity: 'media',
        sql: [`ALTER TABLE ${td.table} ADD ${fkClause(fk, `fk_${td.table}_${i + 1}`)};`],
        analyze: [
          'La FK exige integridad referencial: cada valor debe existir en la tabla referenciada.',
          'La tabla y columnas referenciadas deben existir en B.',
        ],
        questions: [
          `¿Existen filas huérfanas en B (valores de \`${fk.columns.join(', ')}\` sin correspondencia en \`${fk.refTable}\`)?`,
          `¿\`${fk.refTable}(${(fk.refColumns || []).join(', ')})\` existe y tiene PK/UNIQUE en B?`,
          '¿Qué política ON DELETE / ON UPDATE corresponde (no se asume ninguna)?',
        ],
      })
    })

    // FKs solo en B: no eliminar sin preguntar
    td.fkOnlyInB.forEach((fk) => {
      push({
        table: td.table, title: `FK solo en B en \`${td.table}\`: ${fk.columns.join(', ')} → ${fk.refTable}`, severity: 'alta',
        sql: [`-- propuesta DESTRUCTIVA (no ejecutar sin confirmar)\n-- ALTER TABLE ${td.table} DROP CONSTRAINT <nombre_fk>;`],
        analyze: ['Decidir si la FK sobra en B o falta en A.'],
        questions: [
          '¿Esta FK debe eliminarse de B o agregarse a A?',
          '¿Cuál es el nombre real del constraint en B?',
        ],
      })
    })
  }

  return props
}
