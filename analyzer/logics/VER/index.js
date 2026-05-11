'use strict';
/**
 * VER analyze logic
 * xlsx 파일을 직접 읽어 cache.json을 생성한다 (TSV 중간 단계 없음).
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
 *
 * config.ini:
 *   logic   = VER
 *   xlsxDir = <xlsx 파일이 있는 폴더>
 */

const path                = require('path');
const ExcelJS             = require('exceljs');
const { makeCacheData, addTable, addColumn, addForeignKey, addChecklistItem } = require('../../utils/schema-builder');
const cl                  = require('../../utils/checklist');
const { normalizeMetaCell } = require('../../utils/meta-normalizer');

// ── 플래그 셀 파싱: 비어있지 않으면 1, 비어있으면 0 ──────────────────────────
function parseFlag(v) {
  return String(v ?? '').trim() !== '' ? 1 : 0
}

// ── Cell value → string ────────────────────────────────────────────────────

function cellToStr(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    if ('result' in value) return value.result == null ? '' : String(value.result);
    if ('text'   in value) return String(value.text);
    if ('error'  in value) return '';
  }
  return String(value);
}

// ── 시트 → 2D 문자열 배열 ──────────────────────────────────────────────────

function sheetTo2D(ws) {
  const rowCount = ws.rowCount    || 0;
  const colCount = ws.columnCount || 0;
  const rows = [];
  for (let r = 1; r <= rowCount; r++) {
    const row   = ws.getRow(r);
    const cells = [];
    for (let c = 1; c <= colCount; c++) {
      cells.push(cellToStr(row.getCell(c).value).trim());
    }
    rows.push(cells);
  }
  return rows;
}

// ── 시트 2D → 컬럼 목록 추출 ─────────────────────────────────────────────
// 반환: [{ name, type, keys, attributes, normalizedMeta }]
//   - 이름이 '#'으로 시작하거나 타입이 없는 열은 건너뜀 (코멘트/불완전 컬럼)
//   - Row 2 = Client 사용 여부, Row 3 = Server 사용 여부
//   - 값이 1인 속성만 해시태그 키로 포함: { "#client": 1, "#server": 1 }

function extractColumnsFromSheet(rows2D) {
  if (rows2D.length < 6) return [];
  const maxCol = rows2D.reduce((max, r) => r.length > max ? r.length : max, 0);
  const cols   = [];

  for (let c = 0; c < maxCol; c++) {
    const name = (rows2D[0]?.[c] ?? '').trim();
    if (!name || name.startsWith('#')) continue;  // 빈 이름 또는 코멘트 컬럼 skip

    const type = (rows2D[1]?.[c] ?? '').trim();
    if (!type) continue;  // 타입 없는 컬럼 skip

    // Row 2 = Client 사용 여부, Row 3 = Server 사용 여부
    const client = parseFlag(rows2D[2]?.[c]);
    const server = parseFlag(rows2D[3]?.[c]);
    // rows2D[4] = 의미 (미사용)
    const rawMeta        = (rows2D[5]?.[c] ?? '').trim();
    const normalizedMeta = normalizeMetaCell(rawMeta);

    const tokens = normalizedMeta.split(',').map(t => t.trim()).filter(Boolean);
    const keys   = [];
    if (name === 'TID') keys.push('PK');
    // PK(TID)는 GK가 될 수 없음
    if (!keys.includes('PK') && tokens.includes('GK')) keys.push('GK');
    if (tokens.includes('FK')) keys.push('FK');

    // 값이 1인 속성만 해시태그 키로 포함 (0 = 속성 없음)
    const attributes = {};
    if (server) attributes['#server'] = 1;
    if (client) attributes['#client'] = 1;

    cols.push({ name, type, keys, attributes, normalizedMeta });
  }

  return cols;
}

// ── Main ───────────────────────────────────────────────────────────────────

async function analyze(xlsxFiles, config) {
  const cache     = makeCacheData('VER', config?.viewer ?? {});
  const tableInfo = {};

  if (xlsxFiles.length === 0) {
    addChecklistItem(cache, cl.warning('xlsx 파일 없음 — xlsxDir에 .xlsx 파일이 없습니다.'));
    return cache;
  }

  // ── First pass: 테이블·컬럼 구성 ─────────────────────────────────────────
  for (const xlsxPath of xlsxFiles) {
    const stem      = path.basename(xlsxPath, path.extname(xlsxPath));
    const tableName = stem.startsWith('VER_') ? stem.slice(4) : stem;

    if (tableInfo[tableName]) {
      addChecklistItem(cache, cl.warning(
        `중복 테이블명 — '${tableName}': '${path.basename(xlsxPath)}'이 이미 등록된 이름과 충돌합니다. 건너뜁니다.`
      ));
      continue;
    }

    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.readFile(xlsxPath);
    } catch (e) {
      addChecklistItem(cache, cl.error(`xlsx 읽기 실패 — ${path.basename(xlsxPath)}: ${e.message}`));
      continue;
    }

    // Sanitize: '#'으로 시작하지 않는 시트 선택
    const nonHashSheets = wb.worksheets.map(ws => ws.name).filter(n => !n.startsWith('#'));
    if (nonHashSheets.length === 0) {
      addChecklistItem(cache, cl.warning(
        `대상 시트 없음 — ${path.basename(xlsxPath)}: '#'으로 시작하지 않는 시트가 없습니다.`
      ));
      continue;
    }
    if (nonHashSheets.length > 1) {
      addChecklistItem(cache, cl.warning(
        `복수 대상 시트 — ${path.basename(xlsxPath)}: '${nonHashSheets.join("', '")}' 중 ` +
        `첫 번째 '${nonHashSheets[0]}' 사용`
      ));
    }

    const ws      = wb.getWorksheet(nonHashSheets[0]);
    const rows2D  = sheetTo2D(ws);
    const columns = extractColumnsFromSheet(rows2D);

    if (columns.length === 0) {
      addChecklistItem(cache, cl.warning(
        `유효 컬럼 없음 — ${path.basename(xlsxPath)} [${nonHashSheets[0]}]: 6행 이상 + 이름 있는 열이 필요합니다.`
      ));
      continue;
    }

    const table      = addTable(cache, tableName);
    const fieldSet   = new Set();
    const seenFields = new Set();
    let   hasPK      = false;

    for (const col of columns) {
      const { name, type, keys, attributes } = col;
      if (seenFields.has(name)) {
        addChecklistItem(cache, cl.warning(
          `중복 Field — ${path.basename(xlsxPath)} [${name}]: 건너뜁니다.`
        ));
        continue;
      }
      seenFields.add(name);
      fieldSet.add(name);

      if (keys.includes('PK')) hasPK = true;
      if (keys.includes('PK') && keys.includes('FK')) {
        addChecklistItem(cache, cl.suspicious(
          `PK이면서 FK — ${path.basename(xlsxPath)} [${name}]: 의도된 설계인지 확인이 필요합니다.`
        ));
      }

      addColumn(table, name, type, keys, attributes);
    }

    if (!hasPK) {
      addChecklistItem(cache, cl.info(`PK 없음 — 테이블 '${tableName}' (${path.basename(xlsxPath)})`));
    }

    tableInfo[tableName] = { fieldSet, columns, fileName: path.basename(xlsxPath) };
  }

  // ── Second pass: FK 참조 해석 ─────────────────────────────────────────────
  for (const [tblName, { columns, fileName }] of Object.entries(tableInfo)) {
    for (const col of columns) {
      if (!col.keys.includes('FK')) continue;

      const tokens = col.normalizedMeta.split(',').map(t => t.trim()).filter(Boolean);
      const words  = tokens.filter(t => t !== 'FK' && t !== 'GK' && t !== 'PK');


      if (words.length === 0) {
        addChecklistItem(cache, cl.suspicious(
          `FK 참조어 없음 — ${fileName} [${col.name}]: Meta에 'FK'만 있고 참조 단어가 없습니다.`
        ));
        continue;
      }

      const tableMatches = words.filter(w => tableInfo[w]);
      if (tableMatches.length === 0) {
        addChecklistItem(cache, cl.suspicious(
          `FK 테이블 미발견 — ${fileName} [${col.name}]: 단어(${words.join(', ')}) 중 일치하는 테이블이 없습니다.`
        ));
        continue;
      }
      if (tableMatches.length > 1) {
        addChecklistItem(cache, cl.warning(
          `FK 테이블 후보 복수 — ${fileName} [${col.name}]: (${tableMatches.join(', ')}) 중 첫 번째 '${tableMatches[0]}'을 사용합니다.`
        ));
      }

      const refTable  = tableMatches[0];
      const remaining = words.filter(w => w !== refTable);
      const fieldMatches = remaining.filter(w => tableInfo[refTable].fieldSet.has(w));

      if (fieldMatches.length === 0) {
        const hint = remaining.length === 0
          ? '참조 테이블명 이후 남은 단어가 없습니다.'
          : `단어(${remaining.join(', ')}) 중 '${refTable}'의 필드와 일치하는 것이 없습니다.`;
        addChecklistItem(cache, cl.suspicious(
          `FK 필드 미발견 — ${fileName} [${col.name}] → '${refTable}': ${hint}`
        ));
        continue;
      }
      if (fieldMatches.length > 1) {
        addChecklistItem(cache, cl.warning(
          `FK 필드 후보 복수 — ${fileName} [${col.name}] → '${refTable}': (${fieldMatches.join(', ')}) 중 첫 번째 '${fieldMatches[0]}'을 사용합니다.`
        ));
      }

      const refField = fieldMatches[0];
      if (refTable === tblName) {
        addChecklistItem(cache, cl.info(
          `FK 자기참조 — ${fileName} [${col.name}]: 같은 테이블 '${tblName}'의 '${refField}'를 참조합니다.`
        ));
      }

      // FK attributes = 해당 컬럼의 해시태그 속성 복사 (PathFinder 필터용)
      addForeignKey(cache.tables[tblName], col.name, refTable, refField, col.attributes);
    }
  }

  return cache;
}

module.exports = { analyze };
