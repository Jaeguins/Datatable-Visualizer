'use strict';
/**
 * VER analyze logic
 * Reads regulated TSV files produced by preprocess.js and builds cache data.
 *
 * config.ini:
 *   logic   = VER
 *   xlsxDir = <preprocess.js output folder containing .tsv files>
 */

const fs   = require('fs');
const path = require('path');
const { makeCacheData, addTable, addColumn, addForeignKey, addChecklistItem } = require('../../utils/schema-builder');
const cl = require('../../utils/checklist');

// ── TSV parser ─────────────────────────────────────────────────────────────

function parseTsv(raw) {
  return raw
    .replace(/^﻿/, '')            // strip BOM (utf-8-sig compat)
    .split(/\r?\n/)
    .map(line => line.split('\t'))
    .filter(row => row.some(cell => cell.trim()));
}

// ── Main ───────────────────────────────────────────────────────────────────

async function analyze(_xlsxFiles, config) {
  // Resolve TSV directory from config (same field as xlsxDir, but contains regulated TSVs)
  const tsvDir = path.resolve(__dirname, '../../..', config?.analyzer?.xlsxDir ?? './data');
  const cache  = makeCacheData('VER', config?.viewer ?? {});

  // ── Read TSV file list ───────────────────────────────────────────────────
  let tsvFiles;
  try {
    tsvFiles = fs.readdirSync(tsvDir)
      .filter(f => f.toLowerCase().endsWith('.tsv'))
      .sort()
      .map(f => ({ name: f, absPath: path.join(tsvDir, f) }));
  } catch (e) {
    addChecklistItem(cache, cl.error(`TSV 폴더 접근 실패 — ${tsvDir}: ${e.message}`));
    return cache;
  }

  if (tsvFiles.length === 0) {
    addChecklistItem(cache, cl.warning(`TSV 파일 없음 — ${tsvDir}: preprocess.js를 먼저 실행하세요.`));
    return cache;
  }

  // tableInfo: intermediate data shared between first and second pass
  // { [tableName]: { fieldSet: Set<string>, dataRows: string[][], fieldIdx, metaIdx, name } }
  const tableInfo = {};

  // ── First pass: build tables and columns ─────────────────────────────────
  for (const { name, absPath } of tsvFiles) {
    const stem      = path.basename(name, '.tsv');
    const tableName = stem.startsWith('VER_') ? stem.slice(4) : stem;

    if (tableInfo[tableName]) {
      addChecklistItem(cache, cl.warning(
        `중복 테이블명 — '${tableName}': '${name}'이 이미 등록된 이름과 충돌합니다. 이 파일을 건너뜁니다.`
      ));
      continue;
    }

    // Read and parse TSV
    let rows;
    try {
      rows = parseTsv(fs.readFileSync(absPath, 'utf8'));
    } catch (e) {
      addChecklistItem(cache, cl.error(`TSV 읽기 실패 — ${name}: ${e.message}`));
      continue;
    }

    if (rows.length === 0) {
      addChecklistItem(cache, cl.warning(`빈 TSV — ${name}`));
      continue;
    }

    // Identify columns
    const header   = rows[0];
    const fieldIdx = header.findIndex(h => h.trim() === 'Field');
    const typeIdx  = header.findIndex(h => h.trim() === 'Type');
    const metaIdx  = header.findIndex(h => h.trim() === 'Meta');

    if (fieldIdx === -1) {
      addChecklistItem(cache, cl.error(
        `'Field' 열 없음 — ${name} (헤더: [${header.map(h => h.trim()).join(', ')}])` +
        ' | preprocess.js의 TID 탐색 실패로 인한 결과일 수 있습니다.'
      ));
      continue;
    }
    if (typeIdx === -1) {
      addChecklistItem(cache, cl.error(
        `'Type' 열 없음 — ${name} (헤더: [${header.map(h => h.trim()).join(', ')}])` +
        ' | preprocess.js의 "자료형" 열 탐색 실패로 인한 결과일 수 있습니다.'
      ));
      continue;
    }
    if (metaIdx === -1) {
      addChecklistItem(cache, cl.info(
        `'Meta' 열 없음 — ${name}: PK/GK/FK 정보를 파악할 수 없습니다.` +
        ' | preprocess.js의 "값" 포함 열 탐색 실패로 인한 결과일 수 있습니다.'
      ));
    }

    const dataRows = rows.slice(1);
    if (dataRows.length === 0) {
      addChecklistItem(cache, cl.warning(`데이터 행 없음 — ${name}: 헤더만 존재합니다.`));
    }

    // Register table
    const table      = addTable(cache, tableName);
    const fieldSet   = new Set();
    const seenFields = new Set();
    let   hasPK      = false;

    for (let ri = 0; ri < dataRows.length; ri++) {
      const row   = dataRows[ri];
      const field = (row[fieldIdx] ?? '').trim();
      const type  = (row[typeIdx]  ?? '').trim();
      const meta  = metaIdx !== -1 ? (row[metaIdx] ?? '').trim() : '';

      if (!field) {
        addChecklistItem(cache, cl.warning(
          `빈 Field — ${name} 데이터 ${ri + 1}행: 건너뜁니다.`
        ));
        continue;
      }

      if (seenFields.has(field)) {
        addChecklistItem(cache, cl.warning(
          `중복 Field — ${name} [${field}]: 같은 이름이 이미 존재합니다. 두 번째 항목을 건너뜁니다.`
        ));
        continue;
      }
      seenFields.add(field);
      fieldSet.add(field);

      // Extract PK / GK / FK flags from Meta tokens
      const tokens = meta.split(',').map(t => t.trim()).filter(Boolean);
      const keys   = [];
      if (tokens.includes('PK')) { keys.push('PK'); hasPK = true; }
      if (tokens.includes('GK')) keys.push('GK');
      if (tokens.includes('FK')) keys.push('FK');

      // Suspicious: PK and FK simultaneously (regulator should prevent this, but verify)
      if (keys.includes('PK') && keys.includes('FK')) {
        addChecklistItem(cache, cl.suspicious(
          `PK이면서 FK — ${name} [${field}]: 의도된 설계인지 확인이 필요합니다.`
        ));
      }

      addColumn(table, field, type, keys);
    }

    if (!hasPK) {
      addChecklistItem(cache, cl.info(
        `PK 없음 — 테이블 '${tableName}' (${name})`
      ));
    }

    tableInfo[tableName] = { fieldSet, dataRows, fieldIdx, metaIdx, name };
  }

  // ── Second pass: resolve FK references ───────────────────────────────────
  for (const [tableName, { dataRows, fieldIdx, metaIdx, name }] of Object.entries(tableInfo)) {
    if (metaIdx === -1) continue;

    const table = cache.tables[tableName];

    for (const row of dataRows) {
      const field = (row[fieldIdx] ?? '').trim();
      const meta  = (row[metaIdx]  ?? '').trim();

      if (!field) continue;

      const tokens = meta.split(',').map(t => t.trim()).filter(Boolean);
      if (!tokens.includes('FK')) continue;

      const words = tokens.filter(t => t !== 'FK');

      // ── FK 참조어 없음 ─────────────────────────────────────────────────
      if (words.length === 0) {
        addChecklistItem(cache, cl.suspicious(
          `FK 참조어 없음 — ${name} [${field}]: Meta에 'FK'만 있고 참조 단어가 없습니다.`
        ));
        continue;
      }

      // ── 테이블명 일치 단어 탐색 ────────────────────────────────────────
      const tableMatches = words.filter(w => tableInfo[w]);

      if (tableMatches.length === 0) {
        addChecklistItem(cache, cl.suspicious(
          `FK 테이블 미발견 — ${name} [${field}]: 단어(${words.join(', ')}) 중 일치하는 테이블이 없습니다.`
        ));
        continue;
      }
      if (tableMatches.length > 1) {
        addChecklistItem(cache, cl.warning(
          `FK 테이블 후보 복수 — ${name} [${field}]: (${tableMatches.join(', ')}) 중 첫 번째 '${tableMatches[0]}'을 사용합니다.`
        ));
      }

      const refTable  = tableMatches[0];
      const remaining = words.filter(w => w !== refTable);

      // ── 참조 테이블의 필드명 일치 단어 탐색 ───────────────────────────
      const fieldMatches = remaining.filter(w => tableInfo[refTable].fieldSet.has(w));

      if (fieldMatches.length === 0) {
        const hint = remaining.length === 0
          ? '참조 테이블명 이후 남은 단어가 없습니다.'
          : `단어(${remaining.join(', ')}) 중 '${refTable}'의 필드와 일치하는 것이 없습니다.`;
        addChecklistItem(cache, cl.suspicious(
          `FK 필드 미발견 — ${name} [${field}] → '${refTable}': ${hint}`
        ));
        continue;
      }
      if (fieldMatches.length > 1) {
        addChecklistItem(cache, cl.warning(
          `FK 필드 후보 복수 — ${name} [${field}] → '${refTable}': (${fieldMatches.join(', ')}) 중 첫 번째 '${fieldMatches[0]}'을 사용합니다.`
        ));
      }

      const refField = fieldMatches[0];

      if (refTable === tableName) {
        addChecklistItem(cache, cl.info(
          `FK 자기참조 — ${name} [${field}]: 같은 테이블 '${tableName}'의 '${refField}'를 참조합니다.`
        ));
      }

      addForeignKey(table, field, refTable, refField);
    }
  }

  return cache;
}

module.exports = { analyze };
