import { useState } from 'react'

export default function PathFinder({
  tableNames, maxPaths, pathCount,
  paths, selectedPathIdx,
  onSearch, onReset, onSelectPath,
}) {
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

  const hasPaths = searched && paths.length > 0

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
            {searched && pathCount === 0 && (
              <span className="pf-result pf-result--none">경로 없음</span>
            )}
          </div>

          {/* 경로 목록 */}
          {hasPaths && (
            <div className="pf-paths">
              <div className="pf-paths-header">
                <span>
                  {selectedPathIdx >= 0
                    ? `경로 ${selectedPathIdx + 1} / ${pathCount}`
                    : `${pathCount}개 경로 발견${pathCount >= maxPaths ? ' (최대)' : ''}`
                  }
                </span>
                {selectedPathIdx >= 0 && (
                  <button className="pf-clear-sel" onClick={() => onSelectPath(selectedPathIdx)}>
                    전체 보기
                  </button>
                )}
              </div>
              <div className="pf-paths-list">
                {paths.map((path, i) => (
                  <div
                    key={i}
                    className={`pf-path-item${selectedPathIdx === i ? ' pf-path-item--selected' : ''}`}
                    onClick={() => onSelectPath(i)}
                    title={path.nodes.join(' → ')}
                  >
                    <span className="pf-path-hops">{path.nodes.length - 1}홉</span>
                    <span className="pf-path-seq">
                      {path.nodes.map((node, ni) => (
                        <span key={ni}>
                          {ni > 0 && <span className="pf-seq-arrow">→</span>}
                          <span className="pf-seq-node">{node}</span>
                        </span>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
