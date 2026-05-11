/**
 * 브라우저용 VER 분석기
 * xlsx File[] → cache JSON (analyzer/logics/VER 로직 포트)
 *
 * 시트 선택: '#'으로 시작하지 않는 시트. 복수 감지 시 Warning + 첫 번째 사용.
 * 시트 구조: 상위 6행 = 고정 메타데이터, 각 열 = 하나의 스키마(컬럼)
 *   Row 0: 이름 (Field) — 'TID' 이면 PK
 *   Row 1: 타입 (Type)
 *   Row 2: 클라이언트 사용 여부 (1/0) → attributes.client
 *   Row 3: 서버 사용 여부 (1/0)      → attributes.server
 *   Row 4: 의미 (미사용)
 *   Row 5: 형식 정보 → normalizeMetaCell() 후 GK/FK 추출
 * 테이블명: xlsx 파일명에서 'VER_' 접두사 제거
 */
import * as XLSX from 'xlsx'

// ─── 인라인 checklist ────────────────────────────────────────────────────────
let _id = 0
const cl = {
  error:      m => ({ id: `E${++_id}`, level: 'Error',      message: m, hidden: false }),
  warning:    m => ({ id: `W${++_id}`, level: 'Warning',    message: m, hidden: false }),
  suspicious: m => ({ id: `S${++_id}`, level: 'Suspicious', message: m, hidden: false }),
  info:       m => ({ id: `I${++_id}`, level: 'Info',       message: m, hidden: false }),
}

function makeCache() {
  return {
    version: '1',
    generatedAt: new Date().toISOString(),
    logicName: 'VER',
    tables: {},
    visual: {},
    viewerState: {
      viewport: { x: 0, y: 0, scale: 1.0 },
      checklistShowHidden: false,
      checklistDock: 'bottom',
      checklistSize: 200,
      pathFinderMaxPaths: 50,
    },
    checklist: [],
  }
}

function addTable(cache, name) {
  if (!cache.tables[name]) {
    cache.tables[name] = { columns: [], foreignKeys: [] }
    cache.visual[name]  = { x: 0, y: 0, width: 200 }
  }
  return cache.tables[name]
}

const addCol = (tbl, name, type, keys, attributes) =>
  tbl.columns.push({ name, type, keys, attributes })

const addFK = (tbl, col, refT, refC, attributes) =>
  tbl.foreignKeys.push({ column: col, refTable: refT, refColumn: refC, attributes })

const addCL = (cache, item) => cache.checklist.push(item)

// ─── Sheet → 2-D string array (최초 6행만) ──────────────────────────────────
// 필요한 메타데이터는 0~5행뿐이므로 범위를 제한한다.
// 전체 시트를 raw:false로 읽으면 6행 이후의 수식 셀을 SheetJS가 재귀 평가하다
// 스택 오버플로(RangeError: Maximum call stack size exceeded)가 발생할 수 있음.
function sheetTo2D(sheet) {
  const ref = sheet['!ref']
  if (!ref) return []
  const full    = XLSX.utils.decode_range(ref)
  const limited = {
    s: { r: full.s.r,     c: full.s.c },
    e: { r: full.s.r + 5, c: full.e.c },  // 6행만 읽기
  }
  const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '', range: limited })
  return aoa.map(row => row.map(v => String(v ?? '').trim()))
}

// ─── 플래그 셀 파싱: 비어있지 않으면 1, 비어있으면 0 ────────────────────────
function parseFlag(v) {
  return String(v ?? '').trim() !== '' ? 1 : 0
}

// ─── Meta 정규화 (scheme_regulator.py GK/FK 분류 로직) ──────────────────────
// 입력: 형식 정보 셀 원본값 (정규화 전 raw)
// 출력: 정규화된 토큰 문자열 (예: 'GK', 'FK,TableName,FieldName', '')
// 이 함수와 그 결과를 파싱하는 토큰 분석 로직은 preprocess.js/index.js와 동일하게 유지
export function normalizeMetaCell(raw) {
  const v = raw.trim()
  if (!v) return ''
  if (/\(임의.+\)/.test(v)) return 'GK'
  const words = v.match(/[A-Za-z]+(?:_[A-Za-z]+)*/g) ?? []
  if (words.length === 0) return v.replace(/[^0-9A-Za-z,_]/g, '')
  const hasEnum = words.some(w => w.toLowerCase() === 'enum')
  const base    = hasEnum ? words.join(',') : 'FK,' + words.join(',')
  return base.replace(/[^0-9A-Za-z,_]/g, '')
}

// ─── 시트 2D 배열 → 컬럼 목록 추출 ──────────────────────────────────────────
// 시트 최소 6행 필요. 각 열이 하나의 스키마(컬럼).
// 반환: [{ name, type, keys, attributes, normalizedMeta }]
//   - 이름이 '#'으로 시작하거나 타입이 없는 열은 건너뜀 (코멘트/불완전 컬럼)
//   - Row 2 = Client 사용 여부, Row 3 = Server 사용 여부
//   - 값이 1인 속성만 해시태그 키로 포함: { "#client": 1, "#server": 1 }
function extractColumnsFromSheet(rows2D) {
  if (rows2D.length < 6) return []

  const maxCol = rows2D.reduce((max, r) => r.length > max ? r.length : max, 0)
  const cols   = []

  for (let c = 0; c < maxCol; c++) {
    const name = (rows2D[0]?.[c] ?? '').trim()
    if (!name || name.startsWith('#')) continue  // 빈 이름 또는 코멘트 컬럼 skip

    const type = (rows2D[1]?.[c] ?? '').trim()
    if (!type) continue  // 타입 없는 컬럼 skip

    // Row 2 = Client 사용 여부, Row 3 = Server 사용 여부
    const client = parseFlag(rows2D[2]?.[c])
    const server = parseFlag(rows2D[3]?.[c])
    // rows2D[4] = 의미 (미사용)
    const rawMeta        = (rows2D[5]?.[c] ?? '').trim()
    const normalizedMeta = normalizeMetaCell(rawMeta)

    const tokens = normalizedMeta.split(',').map(t => t.trim()).filter(Boolean)
    const keys   = []
    if (name === 'TID') keys.push('PK')
    // PK(TID)는 GK가 될 수 없음
    if (!keys.includes('PK') && tokens.includes('GK')) keys.push('GK')
    if (tokens.includes('FK')) keys.push('FK')

    // 값이 1인 속성만 해시태그 키로 포함 (0 = 속성 없음)
    const attributes = {}
    if (server) attributes['#server'] = 1
    if (client) attributes['#client'] = 1

    cols.push({ name, type, keys, attributes, normalizedMeta })
  }

  return cols
}

// ─── 메인 분석 함수 ───────────────────────────────────────────────────────────
// onProgress(current, total, filename) — 파일 단위 진행 콜백 (선택)
export async function analyzeXlsxFiles(files, { onProgress } = {}) {
  _id = 0
  const cache     = makeCache()
  const tableInfo = {}

  const sorted = [...files]
    .filter(f => /\.xlsx$/i.test(f.name))
    .sort((a, b) => a.name.localeCompare(b.name))

  if (sorted.length === 0) {
    addCL(cache, cl.error('xlsx 파일 없음 — 선택된 폴더에 .xlsx 파일이 없습니다.'))
    return cache
  }

  console.group(`[VER] xlsx 분석 — ${sorted.length}개 파일`)

  // ── First pass: 테이블·컬럼 구성 ─────────────────────────────────────────
  for (let _i = 0; _i < sorted.length; _i++) {
    const file = sorted[_i]
    console.log(`  [${_i + 1}/${sorted.length}] ${file.name}`)
    onProgress?.(_i + 1, sorted.length, file.name)
    const stem      = file.name.replace(/\.xlsx$/i, '')
    const tableName = stem.startsWith('VER_') ? stem.slice(4) : stem

    if (tableInfo[tableName]) {
      addCL(cache, cl.warning(`중복 테이블명 — '${tableName}': '${file.name}' 건너뜀`))
      continue
    }

    let wb
    try {
      wb = XLSX.read(await file.arrayBuffer(), { type: 'array', raw: false })
    } catch (e) {
      addCL(cache, cl.error(`xlsx 읽기 실패 — ${file.name}: ${e.message}`))
      continue
    }

    // Sanitize: '#'으로 시작하지 않는 시트 선택
    const nonHashSheets = wb.SheetNames.filter(n => !n.startsWith('#'))
    if (nonHashSheets.length === 0) {
      addCL(cache, cl.warning(
        `대상 시트 없음 — ${file.name}: '#'으로 시작하지 않는 시트가 없습니다.`
      ))
      continue
    }
    if (nonHashSheets.length > 1) {
      addCL(cache, cl.warning(
        `복수 대상 시트 — ${file.name}: '${nonHashSheets.join("', '")}' 중 ` +
        `첫 번째 '${nonHashSheets[0]}' 사용`
      ))
    }
    const target = nonHashSheets[0]

    const rows2D  = sheetTo2D(wb.Sheets[target])
    const columns = extractColumnsFromSheet(rows2D)

    if (columns.length === 0) {
      addCL(cache, cl.warning(
        `유효 컬럼 없음 — ${file.name} [${target}]: 6행 이상 + 이름 있는 열이 필요합니다.`
      ))
      continue
    }

    const table    = addTable(cache, tableName)
    const fldSet   = new Set()
    const seenFlds = new Set()
    let   hasPK    = false

    for (const col of columns) {
      const { name, type, keys, attributes } = col
      if (seenFlds.has(name)) {
        addCL(cache, cl.warning(`중복 Field — ${file.name} [${name}]: 건너뜀`))
        continue
      }
      seenFlds.add(name)
      fldSet.add(name)

      if (keys.includes('PK')) hasPK = true
      if (keys.includes('PK') && keys.includes('FK'))
        addCL(cache, cl.suspicious(`PK이면서 FK — ${file.name} [${name}]`))

      addCol(table, name, type, keys, attributes)
    }

    if (!hasPK) addCL(cache, cl.info(`PK 없음 — 테이블 '${tableName}' (${file.name})`))

    tableInfo[tableName] = { fldSet, columns, name: file.name }
  }

  // ── Second pass: FK 참조 해석 ─────────────────────────────────────────────
  console.log('  FK 참조 해석 중...')
  // 대소문자 무시 테이블명 맵을 한 번만 구성
  const tblLower = Object.fromEntries(
    Object.keys(tableInfo).map(k => [k.toLowerCase(), k])
  )

  for (const [tblName, { columns, name }] of Object.entries(tableInfo)) {
    for (const col of columns) {
      if (!col.keys.includes('FK')) continue

      const tokens = col.normalizedMeta.split(',').map(t => t.trim()).filter(Boolean)
      // FK/GK/PK 토큰을 제외한 단어들이 참조 후보
      const words  = tokens.filter(t => t !== 'FK' && t !== 'GK' && t !== 'PK')

      if (words.length === 0) {
        addCL(cache, cl.suspicious(`FK 참조어 없음 — ${name} [${col.name}]`))
        continue
      }

      const tblM = words.map(w => tblLower[w.toLowerCase()]).filter(Boolean)
      if (tblM.length === 0) {
        addCL(cache, cl.suspicious(
          `FK 테이블 미발견 — ${name} [${col.name}]: (${words.join(', ')})`
        ))
        continue
      }
      if (tblM.length > 1)
        addCL(cache, cl.warning(
          `FK 테이블 후보 복수 — ${name} [${col.name}]: '${tblM[0]}' 사용`
        ))

      const refT = tblM[0]
      const rem  = words.filter(w => tblLower[w.toLowerCase()] !== refT)
      const fldM = rem.filter(w => tableInfo[refT].fldSet.has(w))

      if (fldM.length === 0) {
        const hint = rem.length === 0
          ? '참조 테이블명 이후 단어 없음'
          : `(${rem.join(', ')}) 중 '${refT}' 필드 없음`
        addCL(cache, cl.suspicious(
          `FK 필드 미발견 — ${name} [${col.name}] → '${refT}': ${hint}`
        ))
        continue
      }
      if (fldM.length > 1)
        addCL(cache, cl.warning(
          `FK 필드 후보 복수 — ${name} [${col.name}] → '${refT}': '${fldM[0]}' 사용`
        ))

      const refC = fldM[0]
      if (refT === tblName)
        addCL(cache, cl.info(
          `FK 자기참조 — ${name} [${col.name}]: '${tblName}'.'${refC}'`
        ))

      // FK attributes = 해당 컬럼의 해시태그 속성 복사 (PathFinder 필터용)
      addFK(cache.tables[tblName], col.name, refT, refC, col.attributes)
    }
  }

  console.log('  완료')
  console.groupEnd()
  return cache
}
