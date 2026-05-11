const MAX_HOP = 25  // 단일 경로 최대 홉 수 (무한루프 방지)

/**
 * 두 테이블 사이의 K-최단 경로를 탐색한다.
 * 비가중 그래프이므로 BFS = Dijkstra와 동치.
 * Yen's K-Shortest Paths 방식으로 길이 오름차순으로 최대 maxPaths개를 반환.
 *
 * @param {object} tables   - cacheData.tables
 * @param {string} from     - 출발 테이블명
 * @param {string} to       - 도착 테이블명
 * @param {object} options
 * @param {'forward'|'backward'|'both'} options.direction
 * @param {string[]} options.attributeFilters  해시태그 문자열 목록 (예: ['#client','#server']). 미지정 시 전체 허용.
 * @param {number} options.maxPaths
 * @returns {Array<{nodes: string[], edges: {key:string}[]}>}
 */
export function findPaths(tables, from, to, options = {}) {
  const { direction = 'both', attributeFilters = [], maxPaths = 200 } = options

  if (!tables[from] || !tables[to] || from === to) return []

  const adj = buildAdjacency(tables, direction, attributeFilters)

  // BFS: 각 큐 항목 = { nodes: 방문 노드 배열, edges: 통과한 간선 배열 }
  // 단순 경로(simple path)만 허용 — nodes에 포함된 노드는 재방문 금지
  const queue   = [{ nodes: [from], edges: [] }]
  const results = []

  while (queue.length > 0 && results.length < maxPaths) {
    const { nodes, edges } = queue.shift()
    const current = nodes[nodes.length - 1]

    if (current === to) {
      results.push({ nodes, edges })
      continue
    }

    if (nodes.length >= MAX_HOP) continue

    for (const edge of (adj[current] ?? [])) {
      if (nodes.includes(edge.to)) continue  // 사이클 차단
      queue.push({
        nodes: [...nodes, edge.to],
        edges: [...edges, { key: edge.key }],
      })
    }
  }

  return results
}

/**
 * direction·attributeFilters를 반영한 인접 리스트를 구성한다.
 * 간선 key는 항상 FK 원래 방향(fromTable.col→refTable.refCol) 형식을 유지하여
 * ConnectionLines 하이라이팅에 바로 사용할 수 있다.
 */
function buildAdjacency(tables, direction, attributeFilters) {
  const adj = {}

  for (const [tableName, table] of Object.entries(tables)) {
    for (const fk of (table.foreignKeys ?? [])) {
      // 속성 필터 — AND 조건: 선택된 태그 모두를 FK attributes가 포함해야 통과
      // 미선택(빈 배열) 시 전체 허용
      if (attributeFilters.length > 0) {
        const attrs = fk.attributes ?? {}
        if (!attributeFilters.every(tag => tag in attrs)) continue
      }

      // 간선 key는 항상 FK 원본 방향 포맷 (ConnectionLines와 동일)
      const key = `${tableName}.${fk.column}→${fk.refTable}.${fk.refColumn}`

      if (direction === 'forward' || direction === 'both') {
        // 정방향: FK 보유 테이블 → 참조 대상 테이블
        ;(adj[tableName] ??= []).push({ to: fk.refTable, key })
      }

      if (direction === 'backward' || direction === 'both') {
        // 역방향: 참조 대상 테이블 → FK 보유 테이블
        ;(adj[fk.refTable] ??= []).push({ to: tableName, key })
      }
    }
  }

  return adj
}
