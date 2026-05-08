'use strict';
/**
 * VER Preprocess Pipeline
 * Usage: node logics/VER/preprocess.js <inputFolder> <outputFolder>
 *
 * Stage 1 (sanitizer)  — scan xlsx files, pick sheets whose name contains
 *                         "scheme", "schema", or "shcema" (typo-safe);
 *                         falls back to all sheets if none match.
 * Stage 2 (extractor)  — convert each matched sheet to an in-memory row array.
 *                         Stages 1+2 share a single xlsx read pass.
 * Stage 3 (regulator)  — normalize row arrays and write regulated TSV files
 *                         + LastLog.log to the output folder.
 */

const fs   = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');

// ── Cell value → string ────────────────────────────────────────────────────

function cellToStr(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    if ('result' in value) return value.result == null ? '' : String(value.result);
    if ('text'   in value) return String(value.text);   // rich text
    if ('error'  in value) return '';                   // formula error
  }
  return String(value);
}

// ── Stage 1 + 2: Sanitizer + Extractor ────────────────────────────────────

async function extractSchemas(inputDir) {
  const files = fs.readdirSync(inputDir)
    .filter(f => f.toLowerCase().endsWith('.xlsx'))
    .sort()
    .map(f => path.resolve(inputDir, f));

  if (files.length === 0) {
    console.log('[Sanitizer] No xlsx files found.');
    return [];
  }

  const result = [];
  for (const xlsxPath of files) {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.readFile(xlsxPath);
    } catch (e) {
      console.warn(`[Sanitizer] Warning: Could not read '${xlsxPath}': ${e.message}`);
      continue;
    }

    const allSheets    = wb.worksheets.map(ws => ws.name);
    const schemaSheets = allSheets.filter(name =>
      ['scheme', 'schema', 'shcema'].some(kw => name.toLowerCase().includes(kw))
    );
    const targetSheets = schemaSheets.length > 0 ? schemaSheets : allSheets;

    const stem = path.basename(xlsxPath, path.extname(xlsxPath));
    let lastRows = null;

    for (const sheetName of targetSheets) {
      const ws = wb.getWorksheet(sheetName);
      if (!ws) {
        console.warn(`[Extractor] Warning: Sheet '${sheetName}' not found in ${path.basename(xlsxPath)}`);
        continue;
      }

      const rowCount = ws.rowCount    || 0;
      const colCount = ws.columnCount || 0;
      const sheetRows = [];
      for (let r = 1; r <= rowCount; r++) {
        const row   = ws.getRow(r);
        const cells = [];
        for (let c = 1; c <= colCount; c++) {
          cells.push(cellToStr(row.getCell(c).value));
        }
        sheetRows.push(cells);
      }
      lastRows = sheetRows; // last matching sheet wins (same behavior as Python)
    }

    if (lastRows !== null) {
      console.log(`[Extractor] Extracted: ${stem}.tsv`);
      result.push({ stem, rows: lastRows });
    }
  }

  console.log(`[Sanitizer] ${files.length} file(s) scanned, ${result.length} TSV(s) extracted.\n`);
  return result;
}

// ── Stage 3: Regulator ─────────────────────────────────────────────────────

const CHAR_FILTER = /[^0-9A-Za-z,_]/g;

function padRows(rows) {
  const maxC = Math.max(0, ...rows.map(r => r.length));
  return rows.map(r => {
    const copy = [...r];
    while (copy.length < maxC) copy.push('');
    return copy;
  });
}

function findCell(rows, value) {
  for (let r = 0; r < rows.length; r++)
    for (let c = 0; c < rows[r].length; c++)
      if (rows[r][c].trim() === value) return [r, c];
  return [null, null];
}

function findColByHeader(headerRow, name) {
  for (let c = 0; c < headerRow.length; c++)
    if (headerRow[c].trim() === name) return c;
  return null;
}

function processFile(stem, rows) {
  const logs = [];
  const log  = msg => logs.push(msg);

  log('='.repeat(60));
  log(`파일     : ${stem}.tsv`);
  log(`시작     : ${new Date().toLocaleString('ko-KR')}`);

  // [1] normalize column widths
  rows = padRows(rows);
  log(`[1] 읽기 완료: ${rows.length}행 × ${rows[0]?.length ?? 0}열`);

  // [2] find TID anchor cell
  let [refR, refC] = findCell(rows, 'TID');
  if (refR === null) {
    log("[오류] 'TID' 셀을 찾을 수 없습니다. 건너뜀.");
    return { logs, success: false };
  }
  log(`[2] 기준 셀 'TID': 행=${refR}, 열=${refC}`);

  // [3] header row is one row above TID
  const headerR = refR - 1;
  if (headerR < 0) {
    log('[오류] 기준 셀이 첫 번째 행 → 헤더 행 없음.');
    return { logs, success: false };
  }
  log(`[3] 헤더 행: ${headerR}행`);

  // [4] strip rows above header and columns left of TID
  rows = rows.slice(headerR).map(r => r.slice(refC));
  rows = padRows(rows);
  log(`[4] 상단 행/좌측 열 제거: ${rows.length}행 × ${rows[0]?.length ?? 0}열`);

  // [5] remove empty rows and columns
  rows = rows.filter(r => r.some(c => c.trim()));
  rows = padRows(rows);
  if (rows.length > 0) {
    const nc       = rows[0].length;
    const keepCols = [];
    for (let c = 0; c < nc; c++)
      if (rows.some(r => r[c].trim())) keepCols.push(c);
    rows = rows.map(r => keepCols.map(c => r[c]));
  }
  log(`[5] 빈 행/열 제거: ${rows.length}행 × ${rows[0]?.length ?? 0}열`);

  if (rows.length === 0) {
    log('[오류] 처리 후 데이터 없음.');
    return { logs, success: false };
  }

  // re-find TID after column removal (indices may have shifted)
  let [refR2, refC2] = findCell(rows, 'TID');
  if (refR2 === null) {
    log('[오류] 정규화 후 TID 셀을 찾을 수 없음.');
    return { logs, success: false };
  }

  const headerRow  = rows[0];
  const tidCol     = refC2;
  const typeCol    = findColByHeader(headerRow, '자료형');
  let   inputValCol = null;
  for (let c = 0; c < headerRow.length; c++) {
    if (headerRow[c].trim().includes('값')) { inputValCol = c; break; }
  }

  log(`[6-1] 열 위치 — TID열: ${tidCol}, 자료형: ${typeCol}, '값'포함열: ${inputValCol}`
    + (inputValCol !== null ? ` ('${headerRow[inputValCol].trim()}')` : ''));

  if (inputValCol === null) {
    log("[경고] '값' 포함 열 없음 → [6-2]~[6-5] 건너뜀.");
  } else {
    // [6-2] TID row → PK
    rows[refR2][inputValCol] = 'PK';
    log(`[6-2] 행${String(refR2).padStart(3, '0')} (기준행): Meta → 'PK'`);

    // [6-3] cells matching (임의.+) → GK
    const gkRows = new Set();
    for (let ri = 1; ri < rows.length; ri++) {
      if (ri === refR2) continue;
      const v = rows[ri][inputValCol].trim();
      if (/\(임의.+\)/.test(v)) {
        rows[ri][inputValCol] = 'GK';
        log(`[6-3]   행${String(ri).padStart(3, '0')}: '${v}' → 'GK'`);
        gkRows.add(ri);
      }
    }
    log(`[6-3] GK 변환 완료: ${gkRows.size}행`);

    // [6-4] extract English words; prefix FK, unless value contains "enum"
    let fkCount = 0;
    for (let ri = 1; ri < rows.length; ri++) {
      if (ri === refR2 || gkRows.has(ri)) continue;
      const raw   = rows[ri][inputValCol];
      const words = raw.match(/[A-Za-z]+(?:_[A-Za-z]+)*/g) || [];
      if (words.length === 0) {
        rows[ri][inputValCol] = '';
        log(`[6-4]   행${String(ri).padStart(3, '0')}: 영어단어 없음 → ''`);
        continue;
      }
      const hasEnum = words.some(w => w.toLowerCase().includes('enum'));
      const joined  = words.join(',');
      if (!hasEnum) {
        rows[ri][inputValCol] = 'FK,' + joined;
        fkCount++;
        log(`[6-4]   행${String(ri).padStart(3, '0')}: FK 추가: '${raw.trim()}' → 'FK,${joined}'`);
      } else {
        rows[ri][inputValCol] = joined;
        log(`[6-4]   행${String(ri).padStart(3, '0')}: Enum 포함, FK 미추가: '${raw.trim()}' → '${joined}'`);
      }
    }
    log(`[6-4] FK 추가 완료: ${fkCount}행`);

    // [6-5] strip chars outside [0-9A-Za-z,_]
    let filteredCount = 0;
    for (let ri = 1; ri < rows.length; ri++) {
      const raw     = rows[ri][inputValCol];
      const cleaned = raw.replace(CHAR_FILTER, '');
      if (cleaned !== raw) {
        log(`[6-5]   행${String(ri).padStart(3, '0')}: '${raw}' → '${cleaned}'`);
        rows[ri][inputValCol] = cleaned;
        filteredCount++;
      }
    }
    log(`[6-5] 문자 필터링 완료: ${filteredCount}행 변경`);
  }

  // [7] keep only TID / 자료형 / 값포함 columns; rename headers
  const keepSet = new Set([tidCol, typeCol, inputValCol].filter(c => c !== null));
  const keep    = [...keepSet].sort((a, b) => a - b);
  log(`[7] 유지 열: 인덱스=${JSON.stringify(keep)}, 원본 헤더=${JSON.stringify(keep.map(c => headerRow[c]))}`);

  rows = rows.map(r => keep.map(c => (c < r.length ? r[c] : '')));

  const fieldPos = keep.indexOf(tidCol);
  const typePos  = typeCol      !== null ? keep.indexOf(typeCol)      : -1;
  const metaPos  = inputValCol  !== null ? keep.indexOf(inputValCol)  : -1;

  rows[0] = rows[0].map((h, i) => {
    if (i === fieldPos) return 'Field';
    if (i === typePos)  return 'Type';
    if (i === metaPos)  return 'Meta';
    return h;
  });
  log(`[7] 헤더 변경 후: ${JSON.stringify(rows[0])}`);

  // [7.5] remove rows where Field is empty or every non-Field cell is empty
  if (fieldPos >= 0) {
    const before = rows.length;
    rows = rows.filter((row, ri) => {
      if (ri === 0) return true;
      const fieldEmpty    = !row[fieldPos]?.trim();
      const othersAllEmpty = row.every((v, ci) => ci === fieldPos || !v.trim());
      return !fieldEmpty && !othersAllEmpty;
    });
    log(`[7.5] 무효 행 제거: ${before - rows.length}행 삭제 → ${rows.length}행 남음`);
  }

  log(`[8] 최종: ${rows.length}행 × ${rows[0]?.length ?? 0}열`);
  log(`종료     : ${new Date().toLocaleString('ko-KR')}`);

  return { logs, success: true, rows };
}

async function regulate(extracted, outputDir) {
  fs.mkdirSync(outputDir, { recursive: true });

  const allLogs = [
    `scheme_regulator 실행: ${new Date().toLocaleString('ko-KR')}`,
    `출력 폴더 : ${path.resolve(outputDir)}`,
    `TSV 파일  : ${extracted.length}개`,
    '',
  ];

  let ok = 0, fail = 0;
  for (const { stem, rows } of extracted) {
    const { logs, success, rows: outRows } = processFile(stem, rows);
    allLogs.push(...logs, '');

    if (success) {
      const tsv     = outRows.map(r => r.join('\t')).join('\r\n');
      const outPath = path.join(outputDir, `${stem}.tsv`);
      fs.writeFileSync(outPath, tsv, 'utf8');
      console.log(`[Regulator] 저장 완료: ${outPath}`);
      ok++;
    } else {
      fail++;
    }
  }

  allLogs.push('='.repeat(60), `결과: 성공 ${ok}개 / 실패 ${fail}개`, `종료: ${new Date().toLocaleString('ko-KR')}`);

  const logPath = path.join(outputDir, 'LastLog.log');
  fs.writeFileSync(logPath, allLogs.join('\n'), 'utf8');

  console.log(`\n완료 — 성공 ${ok}개, 실패 ${fail}개`);
  console.log(`로그 : ${logPath}`);
}

// ── Main ───────────────────────────────────────────────────────────────────

async function main() {
  const [, , inputDir, outputDir] = process.argv;
  if (!inputDir || !outputDir) {
    console.error('Usage: node logics/VER/preprocess.js <inputFolder> <outputFolder>');
    process.exit(1);
  }
  if (!fs.existsSync(inputDir) || !fs.statSync(inputDir).isDirectory()) {
    console.error(`오류: 입력 폴더가 존재하지 않습니다 — ${inputDir}`);
    process.exit(1);
  }

  const extracted = await extractSchemas(inputDir);
  await regulate(extracted, outputDir);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
