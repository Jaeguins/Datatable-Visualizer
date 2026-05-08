/**
 * 브라우저용 VER 분석기
 * xlsx File[] → cache JSON (analyzer/logics/VER 로직 포트)
 */
import * as XLSX from 'xlsx'

// ─── 인라인 checklist / schema-builder ───────────────────────────────────────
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

const addCol = (tbl, name, type, keys)             => tbl.columns.push({ name, type, keys })
const addFK  = (tbl, col, refT, refC)              => tbl.foreignKeys.push({ column: col, refTable: refT, refColumn: refC, attributes: {} })
const addCL  = (cache, item)                        => cache.checklist.push(item)

// ─── Sheet → 2-D string array ────────────────────────────────────────────────
function sheetTo2D(sheet) {
  const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' })
  return aoa.map(row => row.map(v => String(v ?? '').trim()))
}

// ─── Regulator (scheme_regulator.py 포트) ────────────────────────────────────
function padRows(rows) {
  const maxC = Math.max(0, ...rows.map(r => r.length))
  return rows.map(r => { const c = [...r]; while (c.length < maxC) c.push(''); return c })
}

function regulateSheet(raw) {
  let rows = padRows(raw.map(r => r.map(v => String(v ?? '').trim())))

  // TID 셀 탐색
  let refR = -1, refC = -1
  outer: for (let r = 0; r < rows.length; r++)
    for (let c = 0; c < rows[r].length; c++)
      if (rows[r][c] === 'TID') { refR = r; refC = c; break outer }
  if (refR < 0) return { rows: null, error: '"TID" 셀 없음' }

  // 헤더 행 = TID 위 1행
  if (refR === 0) return { rows: null, error: '헤더 행(TID 위 1행) 없음' }
  rows = rows.slice(refR - 1).map(r => r.slice(refC))
  rows = padRows(rows)

  // 빈 행/열 제거
  rows = rows.filter(r => r.some(v => v !== ''))
  rows = padRows(rows)
  if (rows.length > 0) {
    const nc = rows[0].length
    const kc = Array.from({ length: nc }, (_, i) => i).filter(c => rows.some(r => r[c] !== ''))
    rows = rows.map(r => kc.map(c => r[c] ?? ''))
  }
  if (rows.length === 0) return { rows: null, error: '빈 데이터' }

  // TID 재탐색
  let r2 = -1, c2 = -1
  outer2: for (let r = 0; r < rows.length; r++)
    for (let c = 0; c < rows[r].length; c++)
      if (rows[r][c] === 'TID') { r2 = r; c2 = c; break outer2 }
  if (r2 < 0) return { rows: null, error: '정규화 후 "TID" 없음' }

  const hdr  = rows[0]
  const tidC = c2
  const typC = hdr.findIndex(h => h === '자료형')
  const valC = hdr.findIndex(h => h.includes('값'))

  if (valC >= 0) {
    rows[r2][valC] = 'PK'                          // 6-2: TID 기준행 → PK

    const gk = new Set()
    for (let r = 1; r < rows.length; r++) {        // 6-3: (임의.+) → GK
      if (r === r2) continue
      if (/\(임의.+\)/.test(rows[r][valC])) { rows[r][valC] = 'GK'; gk.add(r) }
    }

    for (let r = 1; r < rows.length; r++) {        // 6-4: 영어단어 → FK 또는 enum
      if (r === r2 || gk.has(r)) continue
      const words = rows[r][valC].match(/[A-Za-z]+(?:_[A-Za-z]+)*/g) ?? []
      if (words.length === 0) { rows[r][valC] = ''; continue }
      const hasEnum = words.some(w => w.toLowerCase() === 'enum')
      rows[r][valC] = hasEnum ? words.join(',') : 'FK,' + words.join(',')
    }

    for (let r = 1; r < rows.length; r++)          // 6-5: 문자 필터
      rows[r][valC] = rows[r][valC].replace(/[^0-9A-Za-z,_]/g, '')
  }

  // 열 추출 + 헤더 이름 변경
  const keep = [tidC, typC, valC].filter(c => c >= 0)
  rows = rows.map(r => keep.map(c => r[c] ?? ''))
  const rn = {}
  keep.forEach((oc, pos) => {
    if (oc === tidC) rn[pos] = 'Field'
    else if (oc === typC) rn[pos] = 'Type'
    else if (oc === valC) rn[pos] = 'Meta'
  })
  rows[0] = rows[0].map((v, i) => rn[i] ?? v)

  // 무효 행 제거 (Field 비거나, Field 외 전부 빈 행)
  const fp = keep.indexOf(tidC)
  if (fp >= 0) {
    rows = rows.filter((row, ri) => {
      if (ri === 0) return true
      return row[fp] && !row.every((v, i) => i === fp || !v)
    })
  }

  return { rows, error: null }
}

// ─── 메인 분석 함수 ───────────────────────────────────────────────────────────
export async function analyzeXlsxFiles(files) {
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

  // ── First pass: 테이블·컬럼 구성 ─────────────────────────────────────────
  for (const file of sorted) {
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

    // Sanitize: scheme/schema/shcema 포함 시트 선택, 없으면 전체
    const schemaSheets = wb.SheetNames.filter(n => /scheme|schema|shcema/i.test(n))
    const target = (schemaSheets.length > 0 ? schemaSheets : wb.SheetNames).at(-1)
    if (!target) { addCL(cache, cl.warning(`시트 없음 — ${file.name}`)); continue }

    const { rows, error } = regulateSheet(sheetTo2D(wb.Sheets[target]))
    if (!rows) { addCL(cache, cl.error(`정규화 실패 — ${file.name}: ${error}`)); continue }

    const hdr = rows[0]
    const fI = hdr.indexOf('Field'), tI = hdr.indexOf('Type'), mI = hdr.indexOf('Meta')
    if (fI < 0) { addCL(cache, cl.error(`'Field' 열 없음 — ${file.name}`)); continue }
    if (tI < 0) { addCL(cache, cl.error(`'Type' 열 없음 — ${file.name}`)); continue }
    if (mI < 0)   addCL(cache, cl.info(`'Meta' 열 없음 — ${file.name}: PK/GK/FK 파악 불가`))

    const dataRows = rows.slice(1)
    if (dataRows.length === 0) addCL(cache, cl.warning(`데이터 행 없음 — ${file.name}`))

    const table  = addTable(cache, tableName)
    const fldSet = new Set(), seen = new Set()
    let hasPK = false

    for (let ri = 0; ri < dataRows.length; ri++) {
      const row   = dataRows[ri]
      const field = (row[fI] ?? '').trim()
      const type  = (row[tI] ?? '').trim()
      const meta  = mI >= 0 ? (row[mI] ?? '').trim() : ''
      if (!field) { addCL(cache, cl.warning(`빈 Field — ${file.name} ${ri+1}행`)); continue }
      if (seen.has(field)) { addCL(cache, cl.warning(`중복 Field — ${file.name} [${field}]`)); continue }
      seen.add(field); fldSet.add(field)

      const tok  = meta.split(',').map(t => t.trim()).filter(Boolean)
      const keys = []
      if (tok.includes('PK')) { keys.push('PK'); hasPK = true }
      if (tok.includes('GK')) keys.push('GK')
      if (tok.includes('FK')) keys.push('FK')
      if (keys.includes('PK') && keys.includes('FK'))
        addCL(cache, cl.suspicious(`PK이면서 FK — ${file.name} [${field}]`))
      addCol(table, field, type, keys)
    }

    if (!hasPK) addCL(cache, cl.info(`PK 없음 — 테이블 '${tableName}'`))
    tableInfo[tableName] = { fldSet, dataRows, fI, mI, name: file.name }
  }

  // ── Second pass: FK 참조 해석 ─────────────────────────────────────────────
  // 테이블명 대소문자 구분 없이 매칭하기 위한 소문자 → 원본명 맵
  const tableNameLower = Object.fromEntries(
    Object.keys(tableInfo).map(k => [k.toLowerCase(), k])
  )

  for (const [tblName, { dataRows, fI, mI, name }] of Object.entries(tableInfo)) {
    if (mI < 0) continue
    for (const row of dataRows) {
      const field = (row[fI] ?? '').trim()
      const meta  = (row[mI] ?? '').trim()
      if (!field) continue
      const tok = meta.split(',').map(t => t.trim()).filter(Boolean)
      if (!tok.includes('FK')) continue

      const words = tok.filter(t => t !== 'FK')
      if (words.length === 0) {
        addCL(cache, cl.suspicious(`FK 참조어 없음 — ${name} [${field}]`)); continue
      }

      const tblM = words
        .map(w => tableNameLower[w.toLowerCase()])
        .filter(Boolean)
      if (tblM.length === 0) {
        addCL(cache, cl.suspicious(`FK 테이블 미발견 — ${name} [${field}]: (${words.join(', ')})`)); continue
      }
      if (tblM.length > 1)
        addCL(cache, cl.warning(`FK 테이블 후보 복수 — ${name} [${field}]: '${tblM[0]}' 사용`))

      const refT = tblM[0]
      const rem  = words.filter(w => tableNameLower[w.toLowerCase()] !== refT)
      const fldM = rem.filter(w => tableInfo[refT].fldSet.has(w))
      if (fldM.length === 0) {
        const hint = rem.length === 0 ? '참조 테이블명 이후 단어 없음' : `(${rem.join(', ')}) 중 '${refT}' 필드 없음`
        addCL(cache, cl.suspicious(`FK 필드 미발견 — ${name} [${field}] → '${refT}': ${hint}`)); continue
      }
      if (fldM.length > 1)
        addCL(cache, cl.warning(`FK 필드 후보 복수 — ${name} [${field}] → '${refT}': '${fldM[0]}' 사용`))

      const refC = fldM[0]
      if (refT === tblName)
        addCL(cache, cl.info(`FK 자기참조 — ${name} [${field}]: '${tblName}'.'${refC}'`))
      addFK(cache.tables[tblName], field, refT, refC)
    }
  }

  return cache
}
