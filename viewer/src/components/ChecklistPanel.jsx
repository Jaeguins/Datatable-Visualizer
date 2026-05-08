import ChecklistItem from './ChecklistItem'

export default function ChecklistPanel({
  dock, size, checklist, showHidden,
  onDockChange, onSizeChange, onToggleHidden, onToggleItem,
}) {
  const visible     = showHidden ? checklist : checklist.filter(i => !i.hidden)
  const hiddenCount = checklist.filter(i => i.hidden).length

  function handleResizeMouseDown(e) {
    if (e.button !== 0) return
    e.preventDefault()
    const startCoord = dock === 'bottom' ? e.clientY : e.clientX
    const startSize  = size

    const onMove = (ev) => {
      const delta = dock === 'bottom'
        ? startCoord - ev.clientY
        : startCoord - ev.clientX
      onSizeChange(Math.max(80, startSize + delta))
    }
    const onUp = () => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup',   onUp)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup',   onUp)
  }

  const panelStyle = dock === 'bottom'
    ? { height: size, borderTop:  '1px solid var(--border)' }
    : { width:  size, borderLeft: '1px solid var(--border)' }

  return (
    <div className={`checklist-panel checklist-panel--${dock}`} style={panelStyle}>
      {/* 크기 조절 핸들 */}
      <div
        className={`checklist-resize checklist-resize--${dock}`}
        onMouseDown={handleResizeMouseDown}
      />

      {/* 헤더 */}
      <div className="checklist-header">
        <span className="checklist-title">체크리스트</span>
        <span className="checklist-count">{checklist.length}건</span>
        <div className="checklist-header-actions">
          <button className="checklist-btn" onClick={onToggleHidden}>
            {showHidden ? '숨김 닫기' : `숨김 ${hiddenCount}개`}
          </button>
          <button
            className="checklist-btn"
            onClick={() => onDockChange(dock === 'bottom' ? 'right' : 'bottom')}
            title="도킹 전환"
          >
            {dock === 'bottom' ? '▶' : '▼'}
          </button>
        </div>
      </div>

      {/* 목록 */}
      <div className="checklist-body">
        {visible.length === 0
          ? <div className="checklist-empty">표시할 항목 없음</div>
          : visible.map(item => (
              <ChecklistItem key={item.id} item={item} onToggle={onToggleItem} />
            ))
        }
      </div>
    </div>
  )
}
