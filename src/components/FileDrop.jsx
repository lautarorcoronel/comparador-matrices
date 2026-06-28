import React, { useRef, useState } from 'react'

export default function FileDrop({ label, schema, fileName, onFile }) {
  const inputRef = useRef(null)
  const [drag, setDrag] = useState(false)

  const pick = (files) => { if (files && files[0]) onFile(files[0]) }

  const tableCount = schema ? Object.keys(schema.tables).length : 0
  const colCount = schema
    ? Object.values(schema.tables).reduce((s, t) => s + Object.keys(t.columns).length, 0)
    : 0

  return (
    <div
      className={`filedrop ${drag ? 'drag' : ''} ${schema ? 'loaded' : ''}`}
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files) }}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".sql,.ddl,.txt,.xlsx,.xls,.xlsm"
        hidden
        onChange={(e) => pick(e.target.files)}
      />
      <div className="filedrop-label">{label}</div>
      {!fileName && <div className="filedrop-hint">Arrastrá o hacé clic<br /><small>.sql · .xlsx</small></div>}
      {fileName && (
        <div className="filedrop-info">
          <div className="filedrop-name">📄 {fileName}</div>
          {schema && (
            <div className="filedrop-stats">
              <span className="badge">{schema.kind?.toUpperCase()}</span>
              {schema.mode && <span className="badge alt">{schema.mode === 'dictionary' ? 'diccionario' : 'hojas'}</span>}
              <span>{tableCount} tablas</span>
              <span>{colCount} columnas</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
