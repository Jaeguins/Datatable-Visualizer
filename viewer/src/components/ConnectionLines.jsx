const HEADER_H = 32
const ROW_H    = 26

function getColumnY(tableName, colName, tables, visual) {
  const pos  = visual[tableName]
  if (!pos) return null
  const cols = [...(tables[tableName]?.columns ?? [])].sort((a, b) => a.name.localeCompare(b.name))
  const idx  = cols.findIndex(c => c.name === colName)
  if (idx < 0) return null
  return pos.y + HEADER_H + idx * ROW_H + ROW_H / 2
}

export default function ConnectionLines({ tables, visual, highlightedEdges }) {
  const lines = []

  for (const [fromTable, table] of Object.entries(tables)) {
    const fromPos = visual[fromTable]
    if (!fromPos) continue

    for (const fk of (table.foreignKeys ?? [])) {
      const toPos = visual[fk.refTable]
      if (!toPos) continue

      const x1 = fromPos.x + fromPos.width
      const y1 = getColumnY(fromTable, fk.column, tables, visual)
      const x2 = toPos.x
      const y2 = getColumnY(fk.refTable, fk.refColumn, tables, visual)
      if (y1 == null || y2 == null) continue

      const edgeKey      = `${fromTable}.${fk.column}→${fk.refTable}.${fk.refColumn}`
      const isHighlighted = highlightedEdges.has(edgeKey)

      // 수평 방향 bezier 제어점: 거리 절반을 각 끝점에서 수평으로 뻗음
      const cp = Math.max(Math.abs(x2 - x1) / 2, 60)
      const d  = `M ${x1} ${y1} C ${x1 + cp} ${y1}, ${x2 - cp} ${y2}, ${x2} ${y2}`

      lines.push(
        <path
          key={edgeKey}
          d={d}
          stroke={isHighlighted ? 'var(--color-highlight)' : 'var(--color-fk-line)'}
          strokeWidth={isHighlighted ? 2.5 : 1.5}
          strokeOpacity={isHighlighted ? 1 : 0.65}
          fill="none"
        />
      )
    }
  }

  return (
    <svg
      style={{ position: 'absolute', top: 0, left: 0, overflow: 'visible', pointerEvents: 'none' }}
      width="0"
      height="0"
    >
      <defs>
        <marker id="arrowhead" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
          <path d="M 0 0 L 6 3 L 0 6 Z" fill="var(--color-fk-line)" />
        </marker>
      </defs>
      {lines}
    </svg>
  )
}
