const HEADER_H = 32
const ROW_H    = 24   // .column-row { min-height: 24px }

// SchemaBox 와 동일한 정렬 기준 — 불일치 시 선이 엉뚱한 행에 연결됨
function keyPriority(col) {
  const k = col.keys ?? []
  if (k.includes('PK')) return 0
  if (k.includes('GK')) return 1
  if (k.includes('FK')) return 2
  return 3
}

function getColumnY(tableName, colName, tables, visual) {
  const pos  = visual[tableName]
  if (!pos) return null
  const cols = [...(tables[tableName]?.columns ?? [])].sort((a, b) => {
    const pd = keyPriority(a) - keyPriority(b)
    return pd !== 0 ? pd : a.name.localeCompare(b.name)
  })
  const idx  = cols.findIndex(c => c.name === colName)
  if (idx < 0) return null
  return pos.y + HEADER_H + idx * ROW_H + ROW_H / 2
}

export default function ConnectionLines({ tables, visual, highlightedEdges }) {
  const normalLines      = []
  const highlightedLines = []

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

      const edgeKey       = `${fromTable}.${fk.column}→${fk.refTable}.${fk.refColumn}`
      const isHighlighted = highlightedEdges.has(edgeKey)

      const cp = Math.max(Math.abs(x2 - x1) / 2, 60)
      const d  = `M ${x1} ${y1} C ${x1 + cp} ${y1}, ${x2 - cp} ${y2}, ${x2} ${y2}`

      // CSS 변수(var())는 SVG 프레젠테이션 어트리뷰트가 아닌 style prop 에서만 확실히 해석됨
      const el = (
        <path
          key={edgeKey}
          d={d}
          style={{
            stroke:        isHighlighted ? 'var(--color-highlight)' : 'var(--color-fk-line)',
            strokeWidth:   isHighlighted ? 2.5 : 1.5,
            strokeOpacity: isHighlighted ? 1   : 0.55,
            fill:          'none',
          }}
          markerEnd={isHighlighted ? 'url(#arrow-hl)' : 'url(#arrow-fk)'}
        />
      )

      if (isHighlighted) highlightedLines.push(el)
      else               normalLines.push(el)
    }
  }

  return (
    // width/height 어트리뷰트를 0으로 설정하면 SVG 스펙상 요소 렌더링 자체가 비활성화됨.
    // 어트리뷰트 없이 두면 CSS 기본값(300×150)이 적용되고,
    // overflow: visible 로 canvas 내 어느 좌표든 페인팅 가능.
    <svg
      style={{
        position:      'absolute',
        top:           0,
        left:          0,
        overflow:      'visible',
        pointerEvents: 'none',
      }}
    >
      <defs>
        <marker id="arrow-fk" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
          <path d="M 0 0 L 7 3.5 L 0 7 Z"
            style={{ fill: 'var(--color-fk-line)', fillOpacity: 0.55 }} />
        </marker>
        <marker id="arrow-hl" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
          <path d="M 0 0 L 7 3.5 L 0 7 Z"
            style={{ fill: 'var(--color-highlight)' }} />
        </marker>
      </defs>
      {/* 일반 선 먼저 → 하이라이트 선이 위에 표시 */}
      {normalLines}
      {highlightedLines}
    </svg>
  )
}
