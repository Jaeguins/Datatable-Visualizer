const BOX_WIDTH  = 200
const HEADER_H   = 32
const ROW_H      = 24   // .column-row { min-height: 24px }
const COL_GAP    = 60   // 레이어 간 가로 여백
const ROW_GAP    = 32   // 박스 간 세로 여백
const ORIGIN_X   = 40
const ORIGIN_Y   = 40

/**
 * FK 참조 관계를 기반으로 테이블 박스의 초기 위치를 계산한다.
 * 참조받는(부모) 테이블이 왼쪽, 참조하는(자식) 테이블이 오른쪽에 배치된다.
 *
 * @param {object} tables - cacheData.tables
 * @param {object} existingVisual - 기존 visual (너비 보존에 사용)
 * @returns {{ [tableName]: { x, y, width } }}
 */
export function autoLayout(tables, existingVisual = {}) {
  const names = Object.keys(tables)
  if (names.length === 0) return {}

  // 각 테이블의 레이어 = max(refTable의 레이어 + 1) for all FK
  const layer = {}
  for (const name of names) layer[name] = 0

  // FK 그래프 기반 레이어 전파 (사이클 대비 names.length+1번 순회)
  for (let iter = 0; iter <= names.length; iter++) {
    let changed = false
    for (const [name, table] of Object.entries(tables)) {
      for (const fk of (table.foreignKeys ?? [])) {
        if (layer[fk.refTable] == null) continue
        const needed = layer[fk.refTable] + 1
        if (layer[name] < needed) {
          layer[name] = needed
          changed = true
        }
      }
    }
    if (!changed) break
  }

  // 레이어별 테이블 목록 (알파벳 정렬로 결정론적 배치)
  const byLayer = {}
  for (const name of names) {
    const l = layer[name]
    ;(byLayer[l] ??= []).push(name)
  }
  for (const l of Object.keys(byLayer)) byLayer[l].sort()

  // 레이어별 x 좌표 계산
  const layerNums = Object.keys(byLayer).map(Number).sort((a, b) => a - b)
  const layerX = {}
  let x = ORIGIN_X
  for (const l of layerNums) {
    layerX[l] = x
    x += BOX_WIDTH + COL_GAP
  }

  // 레이어 내 y 좌표 계산 (각 박스의 실제 높이 기준)
  const result = {}
  for (const l of layerNums) {
    let y = ORIGIN_Y
    for (const name of byLayer[l]) {
      const colCount = (tables[name].columns ?? []).length
      const height   = HEADER_H + colCount * ROW_H
      result[name] = {
        x: layerX[l],
        y,
        width: existingVisual[name]?.width ?? BOX_WIDTH,
      }
      y += height + ROW_GAP
    }
  }

  return result
}

/** visual이 모두 (0,0)인지 판별 */
export function needsAutoLayout(visual) {
  const values = Object.values(visual)
  return values.length === 0 || values.every(v => v.x === 0 && v.y === 0)
}
