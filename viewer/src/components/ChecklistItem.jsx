const LEVEL_COLOR = {
  Error:      'var(--level-error)',
  Warning:    'var(--level-warning)',
  Suspicious: 'var(--level-suspicious)',
  Info:       'var(--level-info)',
}

export default function ChecklistItem({ item, onToggle }) {
  return (
    <div className={`checklist-item${item.hidden ? ' checklist-item--hidden' : ''}`}>
      <input
        type="checkbox"
        className="checklist-checkbox"
        checked={item.hidden}
        onChange={() => onToggle(item.id)}
        title={item.hidden ? '숨김 해제' : '숨기기'}
      />
      <span
        className="level-badge"
        style={{ color: LEVEL_COLOR[item.level], borderColor: LEVEL_COLOR[item.level] }}
      >
        {item.level}
      </span>
      <span className="checklist-msg">{item.message}</span>
    </div>
  )
}
