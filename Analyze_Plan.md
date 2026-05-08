# 분석 로직 확장성 설계 계획

> 소스 변경 없이 설계만 확정한 문서. 병렬 작업 단위 기준으로 분할됨.
>
> **확정 사항**: Q1 프로필명 `VER` / Q2 attributes = 문자열키 불리언 맵 / Q3 라이브러리 = `exceljs` (이미 설치됨)

---

## 1. 현황 요약

| 항목 | 상태 |
|------|------|
| `analyzer/index.js` | 완성 — config.ini 읽기 → 로직 동적 require → 캐시 저장 |
| `analyzer/utils/schema-builder.js` | 완성 — `makeCacheData`, `addTable`, `addColumn`, `addForeignKey` |
| `analyzer/utils/checklist.js` | 완성 — `error`, `warning`, `suspicious`, `info` |
| `analyzer/utils/xlsx-reader.js` | **없음** — 공용 xlsx 파싱 레이어 필요 |
| `analyzer/logics/` | **비어 있음** — 등록된 로직 없음 |
| xlsx 라이브러리 | `exceljs` v4.4.0 — `package.json` 정식 의존성, `node_modules/` 이미 설치됨 |

**포터빌리티**: `node_modules/`가 이미 커밋 상태이므로 별도 `npm install` 없이 실행 가능.  
`package.json`이 있으므로 클린 환경에서도 `npm install`로 복원 가능.

---

## 2. 확장성 설계 원칙

### 2-1. 로직은 독립 패키지

각 로직(`analyzer/logics/<프로필명>/`)은 하나의 독립 단위로, 다른 로직의 코드에 직접 의존하지 않는다.  
공통 기능은 **전부 `utils/`** 에 두고 로직이 require해 사용한다.

### 2-2. 파이프라인 스텝 분리

하나의 로직은 아래 스텝 순서로 동작한다. 각 스텝은 명확한 입력/출력 계약을 가진 함수다.

```
xlsxFiles[]
   │
   ▼ [Step 1] readSheets        ← utils/xlsx-reader.js (공용)
RawSheet[]   { filePath, sheetName, rows: string[][] }
   │
   ▼ [Step 2] parseSchema       ← logics/<프로필>/parser.js (프로필별)
RawTable[]   { tableName, columns: RawColumn[], fkHints: FKHint[] }
   │
   ▼ [Step 3] classifyKeys      ← logics/<프로필>/key-detector.js (프로필별)
             columns에 keys[] 확정
   │
   ▼ [Step 4] buildRelations    ← logics/<프로필>/relation-builder.js (프로필별)
FK[]         { column, refTable, refColumn, attributes: { [key]: boolean } }
   │
   ▼ [Step 5] runChecks         ← logics/<프로필>/checks.js (프로필별, utils 헬퍼 활용)
CheckItem[]  Error/Warning/Suspicious/Info
   │
   ▼ [Step 6] assembleCacheData ← utils/schema-builder.js (공용, 이미 완성)
CacheData    (AGENTS.md 정규 포맷)
```

### 2-3. utils는 순수 함수만

`utils/` 함수는 외부 상태(파일시스템, config)를 직접 건드리지 않는다.  
파일 I/O는 `index.js` 또는 로직 진입점이 담당한다.

---

## 3. 목표 디렉토리 구조

```
analyzer/
├── index.js                         # 변경 없음 (이미 완성)
├── utils/
│   ├── xlsx-reader.js               # [작업 A] 신규 — exceljs로 xlsx → RawSheet[]
│   ├── schema-builder.js            # 변경 없음
│   └── checklist.js                 # 변경 없음
└── logics/
    └── VER/                         # [작업 B] 신규 — 첫 번째 분석 프로필
        ├── index.js                 # analyze() 진입점, 스텝 조합
        ├── parser.js                # RawSheet[] → RawTable[]  (VER xlsx 포맷 파싱)
        ├── key-detector.js          # 컬럼 키 분류 (PK/FK/GK)
        ├── relation-builder.js      # FK 참조 관계 구성 + attributes 생성
        └── checks.js                # 체크리스트 항목 생성
```

`config.ini` → `logic = VER`

---

## 4. 인터페이스 명세

### 4-1. `utils/xlsx-reader.js`

```js
// readSheets(filePath: string): Promise<RawSheet[]>
// RawSheet = { filePath: string, sheetName: string, rows: string[][] }
//   rows[0] = 헤더행 포함. 모든 셀은 string으로 normalize (trim, null/undefined → "")
//   빈 행(모든 셀이 "" 인 행)은 제거
module.exports = { readSheets };
```

**exceljs 셀 값 → string 변환 규칙:**

| 셀 타입 | 처리 |
|---------|------|
| `null` / `undefined` | `""` |
| `string` | trim |
| `number` / `boolean` | `String()` |
| `Date` | `value.toISOString()` |
| `{ text: string }` (richText) | `.text` 추출 후 trim |
| `{ result: ... }` (formula) | `.result` 값으로 재귀 처리 |

**exceljs API 패턴:**

```js
const ExcelJS = require('exceljs');
async function readSheets(filePath) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  const sheets = [];
  wb.eachSheet(ws => {
    const rows = [];
    ws.eachRow(row => {
      // row.values는 1-인덱스; index 0은 null이므로 slice(1)
      rows.push(row.values.slice(1).map(cellToString));
    });
    sheets.push({ filePath, sheetName: ws.name, rows });
  });
  return sheets;
}
```

### 4-2. `logics/VER/index.js`

```js
// analyze(xlsxFiles: string[], config: object): Promise<CacheData>
// config.viewer → makeCacheData()의 viewerState 초기값으로 전달
module.exports = { analyze };
```

내부 흐름 (의사코드):

```js
async function analyze(xlsxFiles, config) {
  const cache = makeCacheData('VER', config.viewer);
  const rawSheets = (await Promise.all(xlsxFiles.map(readSheets))).flat();
  const rawTables = rawSheets.flatMap(sheet => parseSchema(sheet));

  for (const rt of rawTables) {
    const table = addTable(cache, rt.tableName);
    for (const col of rt.columns) {
      addColumn(table, col.name, col.type, col.keys);
    }
    for (const fk of buildRelations(rt)) {
      addForeignKey(table, fk.column, fk.refTable, fk.refColumn, fk.attributes);
    }
  }

  for (const item of runChecks(cache)) {
    addChecklistItem(cache, item);
  }
  return cache;
}
```

### 4-3. FK attributes 구조

```js
// { [attributeKey: string]: boolean }
// 예: { "isWeak": true, "isOptional": false }
// 속성 키/종류는 VER 로직 문서에서 정의
```

- `relation-builder.js`에서 fkHint 파싱 시 attributes 맵을 생성
- 뷰어의 Path Finder 필터링에서 이 맵을 기준으로 간선 포함/제외
- VER 프로필이 사용하는 속성 키 목록은 §5에서 정의

---

## 5. VER 로직 — xlsx 포맷 명세

> **[미정]** VER 프로필의 실제 xlsx 구조는 별도 확인 후 이 섹션을 채워야 한다.
> 아래는 참고용 예시 구조이며, 실제 파일과 다르면 `parser.js`만 수정하면 된다.

### 확정 필요 항목

| 항목 | 질문 |
|------|------|
| 시트 단위 | 시트 1개 = 테이블 1개인가? 아니면 파일 1개 = 테이블 1개? |
| 헤더행 | 컬럼 헤더가 몇 행에 있는가? |
| 컬럼 정보 위치 | 컬럼명/타입이 어느 열에 있는가? |
| 키 표기 방식 | PK/FK/GK를 어떤 형식으로 표기하는가? |
| FK 참조 표기 | 참조 테이블/컬럼을 어디에 어떤 형식으로 적는가? |
| attributes 후보 | FK 속성으로 넣을 불리언 플래그는 무엇인가? |

### 예시 (가정, 미확정)

| 컬럼명 | 타입 | 키 | 참조 |
|--------|------|----|------|
| user_id | int | PK | |
| group_id | int | FK | Group.group_id |
| username | varchar | | |

---

## 6. checks.js — 기본 체크 항목

VER 프로필 기준. parser.js 결과 기반으로 아래 항목을 검사한다.

| 레벨 | 조건 | 메시지 예시 |
|------|------|------------|
| Error | FK가 참조하는 테이블이 캐시에 없음 | `"[UserAccount.group_id] 참조 테이블 'Group'이 없습니다"` |
| Error | FK가 참조하는 컬럼이 해당 테이블에 없음 | `"[UserAccount.group_id → Group.group_id] 참조 컬럼 없음"` |
| Warning | PK 없는 테이블 | `"[Audit] PK 컬럼이 정의되지 않았습니다"` |
| Suspicious | 동일 컬럼명이 여러 테이블에 있으나 FK/GK로 연결 안 됨 | `"'status' 컬럼이 5개 테이블에 있으나 연결 없음"` |
| Info | 다른 테이블에서 참조되지 않는 고립 테이블 | `"[Log] 참조되지 않는 테이블"` |

---

## 7. 병렬 작업 분할

> 두 작업은 §4의 인터페이스를 계약으로 삼아 병렬 진행 가능.
> 작업 B는 작업 A의 stub(`() => []`) 사용 후 A 완료 시 교체하면 됨.

### [작업 A] `utils/xlsx-reader.js` 구현

- **범위**: `xlsx-reader.js` 파일 1개
- **라이브러리**: `exceljs` — `require('exceljs')` (이미 설치, node_modules 있음)
- **출력 계약**: `readSheets(filePath): Promise<RawSheet[]>` — §4-1 명세 준수
- **셀 normalize**: §4-1 변환 규칙 전부 처리
- **테스트**: `node -e "require('./utils/xlsx-reader').readSheets('경로.xlsx').then(JSON.stringify).then(console.log)"`

### [작업 B] `logics/VER/` 구현

- **범위**: `index.js`, `parser.js`, `key-detector.js`, `relation-builder.js`, `checks.js` (5개 파일)
- **라이브러리**: `utils/` 만 사용 (exceljs 직접 require 금지)
- **xlsx 포맷**: §5 확정 후 `parser.js` 작성 — 나머지 파일은 parser 출력 타입 기준으로 독립 구현 가능
- **attributes 타입**: `{ [key: string]: boolean }` — §4-3
- **출력 계약**: `analyze(xlsxFiles, config): Promise<CacheData>` — AGENTS.md 정규 포맷

---

## 8. 새 로직(프로필) 추가 시 절차

1. `analyzer/logics/<새프로필명>/` 폴더 생성
2. 위 5개 파일 구현 (`index.js` 포함)
3. `config.ini` → `logic = <새프로필명>` 변경
4. `AGENTS.md`의 `등록된 분석 로직` 섹션에 항목 추가
5. `Analyze_Plan.md` §5에 새 프로필 포맷 명세 추가

기존 VER 로직은 그대로 보존. 로직 간 코드 공유는 `utils/`를 통해서만.

---

## 9. 미결 사항

| # | 항목 | 반영 위치 |
|---|------|----------|
| **[미정]** | VER 프로필 xlsx 포맷 (시트 구조, 헤더 위치, 키 표기 방식) | §5 + `parser.js` |
| **[미정]** | VER FK attributes 키 목록 | §5 + `relation-builder.js` + AGENTS.md |
