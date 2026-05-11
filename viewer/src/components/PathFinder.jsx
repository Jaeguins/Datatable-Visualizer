import { useState, useEffect } from 'react'

// edgeKey 형식: "fkTable.fkCol→refTable.refCol"
// prevNode는 경로 탐색 방향 기준 출발 노드
function parseEdgeFields(edgeKey, prevNode) {
  const arrowPos = edgeKey.indexOf('→')
  const fromPart = edgeKey.slice(0, arrowPos)
  const toPart   = edgeKey.slice(arrowPos + 1)
  const fkTable  = fromPart.slice(0, fromPart.lastIndexOf('.'))
  const fkCol    = fromPart.slice(fromPart.lastIndexOf('.') + 1)
  const refCol   = toPart.slice(toPart.lastIndexOf('.') + 1)
  return fkTable === prevNode
    ? { fromField: fkCol,    toField: refCol }
    : { fromField: refCol,   toField: fkCol  }
}

export default function PathFinder({
  tableNames, availableTags = [],
  selectedTags, onTagToggle,
  resetKey,
  maxPaths, pathCount,
  paths, selectedPathIdx,
  onSearch, onReset, onSelectPath,
}) {
  const [from,      setFrom]      = useState('')
  const [to,        setTo]        = useState('')
  const [direction, setDirection] = useState('both')
  const [collapsed, setCollapsed] = useState(false)
  const [searched,  setSearched]  = useState(false)

  // 외부에서 reset이 발생하면 local searched 상태도 초기화
  useEffect(() => {
    setSearched(false)
  }, [resetKey])

  const sorted = [...tableNames].sort()

  function handleSearch() {
    if (!from || !to) return
    onSearch(from, to, { direction, attributeFilters: [] })
    setSearched(true)
  }

  function handleReset() {
    onReset()
    setSearched(false)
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
          {/* 뷰 필터 — 선택된 태그는 뷰와 경로 탐색에 모두 적용 */}
          {availableTags.length > 0 && (
            <div className="pathfinder-row pf-tag-row">
              <span className="pf-tag-label">뷰 필터</span>
              <div className="pf-tag-chips">
                {availableTags.map(tag => (
                  <button
                    key={tag}
                    className={`pf-tag-chip${selectedTags.has(tag) ? ' pf-tag-chip--active' : ''}`}
                    onClick={() => onTagToggle(tag)}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          )}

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
                {paths.map((path, i) => {
                  const tooltip = path.edges.map((e, ei) => {
                    const { fromField, toField } = parseEdgeFields(e.key, path.nodes[ei])
                    return `${path.nodes[ei]}.${fromField} → ${path.nodes[ei + 1]}.${toField}`
                  }).join(' | ')
                  return (
                    <div
                      key={i}
                      className={`pf-path-item${selectedPathIdx === i ? ' pf-path-item--selected' : ''}`}
                      onClick={() => onSelectPath(i)}
                      title={tooltip}
                    >
                      <span className="pf-path-hops">{path.nodes.length - 1}홉</span>
                      <span className="pf-path-seq">
                        {path.nodes.map((node, ni) => {
                          const edge   = ni > 0 ? path.edges[ni - 1] : null
                          const fields = edge ? parseEdgeFields(edge.key, path.nodes[ni - 1]) : null
                          return (
                            <span key={ni}>
                              {fields && (
                                <span className="pf-seq-edge">
                                  <span className="pf-seq-field">{fields.fromField}</span>
                                  <span className="pf-seq-arrow">→</span>
                                  <span className="pf-seq-field">{fields.toField}.</span>
                                </span>
                              )}
                              <span className="pf-seq-node">{node}</span>
                            </span>
                          )
                        })}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
