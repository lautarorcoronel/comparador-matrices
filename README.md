# Análisis de Matrices

Interfaz React (Vite) para comparar el **esquema** de dos bases de datos a partir de archivos
`.sql` (DDL) o `.xlsx`, y reportar diferencias de **tablas, columnas, tipos, nullables, PKs y FKs**
(no compara datos por defecto).

Opcionalmente, marcando el checkbox **"También comparar los datos"**, también diffea las filas
(leídas de las hojas del Excel o de los `INSERT` del `.sql`).

## Uso

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # build de producción en dist/
```

1. Soltá o seleccioná un archivo en **Matriz A** y otro en **Matriz B**.
2. (Opcional) activá el checkbox para comparar también los datos.
3. Presioná **Comparar**.
4. (Opcional) **Exportar reporte .md** — descarga un Markdown con las diferencias como
   checklist de acciones, pensado para que un agente lo resuelva (alinea B con A por defecto).

### Reporte Markdown

El reporte incluye:
- Resumen y **checklist de acciones** (una tarea por diferencia).
- Detalle por tabla (columnas, tipos, nullables, defaults, PKs, FKs).
- **Sentencias DDL sugeridas** (`CREATE`/`ALTER`) como *propuestas*, cada una con un
  bloque de **"qué analizar"** y **"preguntas a resolver"**. El protocolo es explícito:
  el agente **no debe asumir nada** (dialecto, tipos exactos, dirección de la verdad,
  nombres de constraints, políticas de FK) y debe analizar los datos reales de B antes de
  aplicar. Todo `DROP` va comentado y marcado como destructivo.

## Formatos soportados

- **`.sql` / `.ddl`** — parser DDL tolerante y multi-dialecto (MySQL backticks, PostgreSQL
  `"comillas"`/`SERIAL`, SQL Server `[corchetes]`/`IDENTITY`, genérico). Soporta `CREATE TABLE`,
  constraints inline y `ALTER TABLE ... ADD CONSTRAINT ... FOREIGN KEY`, e `INSERT` (modo datos).
- **`.xlsx`** — auto-detecta dos formatos:
  - **Diccionario de datos**: una hoja con columnas tipo `tabla | columna | tipo | nullable | pk | fk`.
  - **Hojas como tablas**: cada hoja es una tabla, la primera fila son las columnas (el tipo se infiere).

## Estructura

```
src/
  parsers/   sql.js · xlsx.js · index.js   (archivo → modelo de esquema)
  compare/   schema.js · data.js           (diff de esquema y de datos)
  components/ FileDrop · SchemaDiff · DataDiff
  App.jsx
samples/     a.sql · b.sql · test.mjs      (ejemplos + test de Node)
```

Hay un test de la lógica de parseo/comparación: `node samples/test.mjs`.
