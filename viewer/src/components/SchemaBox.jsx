import ColumnRow from './ColumnRow'

export default function SchemaBox({
  tableName, table, visual,
  isSelected, isHighlighted,
  onDragStart, onClick,
}) {
  const { x, y, width } = visual
  const sorted = [...(table.columns ?? [])].sort((a, b) => a.name.localeCompare(b.name))

  const borderColor = isHighlighted
    ? 'var(--color-highlight)'
    : isSelected
    ? 'var(--color-select)'
    : 'var(--border)'

  function handleHullMouseDown(e) {
    if (e.button !== 0) return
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
      <div className="schema-box-header">{tableName}</div>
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
