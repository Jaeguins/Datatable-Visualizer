import ColumnRow from './ColumnRow'

export default function SchemaBox({
  tableName, table, visual,
  isSelected, isHighlighted,
  pathStep,
  onDragStart, onClick,
}) {
  const { x, y, width } = visual
  const keyPri = col => {
    const k = col.keys ?? []
    if (k.includes('PK')) return 0
    if (k.includes('GK')) return 1
    if (k.includes('FK')) return 2
    return 3
  }
  const sorted = [...(table.columns ?? [])].sort((a, b) => {
    const pd = keyPri(a) - keyPri(b)
    return pd !== 0 ? pd : a.name.localeCompare(b.name)
  })

  const borderColor = isHighlighted
    ? 'var(--color-highlight)'
    : isSelected
    ? 'var(--color-select)'
    : 'var(--border)'

  function handleHullMouseDown(e) {
    if (e.button !== 0) return
    e.stopPropagation()
    onDragStart('move', e)
  }

  function handleResizeMouseDown(e) {
    if (e.button !== 0) return
    e.stopPropagation()
    onDragStart('resize', e)
  }

  return (
    <div
      className="schema-box"
      style={{ left: x, top: y, width, borderColor }}
      data-table={tableName}
      onMouseDown={handleHullMouseDown}
      onClick={onClick}
    >
      <div className="schema-box-header">
        {pathStep != null && <span className="path-step-badge">{pathStep}</span>}
        <span className="schema-box-title">{tableName}</span>
      </div>
      <div className="schema-box-body">
        {sorted.map(col => (
          <ColumnRow key={col.name} column={col} />
        ))}
      </div>
      {/* 우측 resize handle — hull보다 위에 렌더링되어 이벤트 우선 처리 */}
      <div className="schema-box-resize-handle" onMouseDown={handleResizeMouseDown} />
    </div>
  )
}
