'use strict';
/**
 * Meta 정규화 유틸리티 (Node.js 공용)
 *
 * 브라우저 측 동일 로직: viewer/src/utils/xlsxAnalyzer.js normalizeMetaCell()
 * 변경 시 양쪽 동기화 필요.
 */

/**
 * 형식 정보 셀 원본값을 GK/FK 토큰 문자열로 정규화한다.
 * 입력: 시트 행5의 raw 셀 값
 * 출력: 'GK' | 'FK,<단어들>' | '<단어들>' | ''
 *   - (임의.+) 패턴 → 'GK'
 *   - 영어 단어 추출 후 'enum' 없으면 'FK,<단어들>'
 *   - 'enum' 포함이면 단어만 (FK 아님)
 *   - [^0-9A-Za-z,_] 문자 제거
 */
function normalizeMetaCell(raw) {
  const v = raw.trim();
  if (!v) return '';
  if (/\(임의.+\)/.test(v)) return 'GK';
  const words = v.match(/[A-Za-z]+(?:_[A-Za-z]+)*/g) ?? [];
  if (words.length === 0) return v.replace(/[^0-9A-Za-z,_]/g, '');
  const hasEnum = words.some(w => w.toLowerCase() === 'enum');
  const base    = hasEnum ? words.join(',') : 'FK,' + words.join(',');
  return base.replace(/[^0-9A-Za-z,_]/g, '');
}

module.exports = { normalizeMetaCell };
