import { useState } from 'react'

export default function PathFinder({ tableNames, maxPaths, pathCount, onSearch, onReset }) {
  const [from,      setFrom]      = useState('')
  const [to,        setTo]        = useState('')
  const [direction, setDirection] = useState('both')
  const [filters,   setFilters]   = useState([])     // [{ key, value }]
  const [collapsed, setCollapsed] = useState(false)
  const [searched,  setSearched]  = useState(false)

  const sorted = [...tableNames].sort()

  function handleSearch() {
    if (!from || !to) return
    onSearch(from, to, {
      direction,
      attributeFilters: filters.filter(f => f.key.trim()),
    })
    setSearched(true)
  }

  function handleReset() {
    onReset()
    setSearched(false)
  }

  function addFilter() {
    setFilters(prev => [...prev, { key: '', value: '' }])
  }

  function updateFilter(i, field, val) {
    setFilters(prev => prev.map((f, idx) => idx === i ? { ...f, [field]: val } : f))
  }

  function removeFilter(i) {
    setFilters(prev => prev.filter((_, idx) => idx !== i))
  }

  return (
    <div className="pathfinder">
      <div className="pathfinder-header">
        <span className="pathfinder-title">Path Finder</span>
        <button className="pathfinder-collapse" onClick={() => setCollapsed(v => !v)}>
          {collapsed ? '▼' : '▲'}
        </button>
      </div>

      {!collapsed && (
        <div className="pathfinder-body">
          {/* 출발·도착 선택 */}
          <div className="pathfinder-row">
            <select className="pf-select" value={from} onChange={e => setFrom(e.target.value)}>
              <option value="">출발 테이블</option>
              {sorted.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
            <span className="pf-arrow">→</span>
            <select className="pf-select" value={to} onChange={e => setTo(e.target.value)}>
              <option value="">도착 테이블</option>
              {sorted.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>

          {/* 방향 */}
          <div className="pathfinder-row pf-directions">
            {[['forward','정방향'], ['backward','역방향'], ['both','양방향']].map(([val, label]) => (
              <label key={val} className="pf-radio">
                <input
                  type="radio"
                  name="pf-dir"
                  value={val}
                  checked={direction === val}
                  onChange={() => setDirection(val)}
                />
                {label}
              </label>
            ))}
          </div>

          {/* 속성 필터 */}
          {filters.map((f, i) => (
            <div key={i} className="pathfinder-row pf-filter-row">
              <input
                className="pf-filter-input"
                placeholder="속성 키"
                value={f.key}
                onChange={e => updateFilter(i, 'key', e.target.value)}
              />
              <span className="pf-eq">=</span>
              <input
                className="pf-filter-input"
                placeholder="값"
                value={f.value}
                onChange={e => updateFilter(i, 'value', e.target.value)}
              />
              <button className="pf-remove" onClick={() => removeFilter(i)}>✕</button>
            </div>
          ))}

          <div className="pathfinder-row">
            <button className="pf-add-filter" onClick={addFilter}>+ 속성 필터</button>
          </div>

          {/* 탐색·초기화 */}
          <div className="pathfinder-row pf-actions">
            <button className="pf-btn pf-btn--primary" onClick={handleSearch} disabled={!from || !to}>
              탐색
            </button>
            <button className="pf-btn" onClick={handleReset} disabled={!searched}>
              초기화
            </button>
            {searched && (
              <span className="pf-result">
                {pathCount}개 발견 (최대 {maxPaths})
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
