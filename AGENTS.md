# AGENTS.md — Datatable Visualizer 기술 명세

> **이 파일이 단일 기술 출처(Single Source of Truth)입니다.**
> CLAUDE.md를 포함한 모든 AI 에이전트 컨텍스트는 이 파일을 참조합니다.
> 새 분석 로직 추가 시 [등록된 분석 로직](#등록된-분석-로직) 섹션에 추가하세요.

---

## 아키텍처

### 두 영역의 분리

| 영역 | 역할 | 실행 환경 |
|------|------|-----------|
| **분석기 (Analyzer)** | .xlsx 읽기 → 스키마 추출 → 캐시 파일 생성 | Node.js CLI |
| **뷰어 (Viewer)** | 캐시 파일 읽기 → 스키마 다이어그램 시각화 | 정적 HTML (Chrome `file://`) |

- 뷰어는 서버 없이 Chrome에서 `file://`로 직접 실행
- 분석기만 파일시스템에 접근하며, 뷰어는 캐시 JSON만 읽음

### 폴더 구조

```
Datatable-Visualizer/
├── CLAUDE.md              # AI 에이전트 진입점 (이 파일 참조)
├── AGENTS.md              # 기술 명세 전체 (이 파일)
├── config.ini             # 런타임 설정
├── analyzer/              # Node.js CLI 분석기
│   ├── index.js           # 진입점 (config 읽기 → 로직 디스패치)
│   ├── logics/            # 명명된 분석 로직 (프로젝트별 확장)
│   └── utils/             # 공용 유틸리티
├── viewer/                # React 정적 웹앱
│   ├── src/
│   └── dist/              # 빌드 결과 — Chrome에서 직접 열기
├── cache/                 # 분석기가 출력하는 캐시 파일
└── docs/                  # 개발환경/사용환경 메뉴얼
```

---

## 설정 파일 (`config.ini`)

```ini
[analyzer]
logic   = default          ; 사용할 분석 로직 이름
xlsxDir = ./data           ; .xlsx 파일이 있는 폴더 경로
cacheDir = ./cache         ; 캐시 파일 출력 경로

[viewer]
cacheFile = ./cache/cache.json   ; 뷰어가 읽을 캐시 파일 경로
```

---

## 캐시 데이터 구조 (정규 포맷)

> 분석기의 모든 로직은 이 포맷의 JSON을 `cache/` 에 출력해야 합니다.
> 뷰어는 이 포맷만 읽습니다. 포맷 변경 시 반드시 이 섹션을 먼저 수정하세요.

```json
{
  "version": "1",
  "generatedAt": "<ISO 8601 timestamp>",
  "logicName": "<사용된 분석 로직 이름>",

  "tables": {
    "<테이블명>": {
      "columns": [
        {
          "name": "<컬럼명>",
          "type": "<타입>",
          "keys": []          // 조합 가능: "PK" | "FK" | "GK"
        }
      ],
      "foreignKeys": [
        {
          "column": "<이 테이블의 컬럼명>",
          "refTable": "<참조 테이블명>",
          "refColumn": "<참조 컬럼명>",
          "attributes": {}    // 분석 로직이 자유롭게 정의하는 속성 맵 (경로 필터링에 사용)
        }
      ]
    }
  },

  "visual": {
    "<테이블명>": {
      "x": 0,
      "y": 0,
      "width": 200
    }
  },

  "checklist": [
    {
      "id": "<unique string>",
      "level": "Error|Warning|Suspicious|Info",
      "message": "<내용>",
      "hidden": false
    }
  ]
}
```

### 키 종류 정의

| 키 | 의미 |
|----|------|
| **PK** | Primary Key — 해당 테이블의 기본 식별자 |
| **FK** | Foreign Key — 다른 테이블의 PK/GK를 참조 |
| **GK** | Group Key — 같은 값이면 같은 그룹 (동일 테이블 내) |

### 체크리스트 레벨 정의

| 레벨 | 의미 |
|------|------|
| **Error** | 툴 동작 자체가 성립 불가한 논리/정합성 문제 |
| **Warning** | 전체 동작에는 지장 없으나 예외처리된 부분적 문제 |
| **Suspicious** | 현재 툴에서는 문제없으나 데이터 오류가 의심되는 패턴 |
| **Info** | 의도된 상태일 수도 있는 패턴 |

---

## 시각화 명세

### 스키마 박스

- 테이블명 = 박스 제목
- 컬럼 표기: `타입 : 이름` 포맷, **사전 오름차순 정렬**
- PK / FK / GK는 행에 별도 구분 아이콘/표시 필요
- 박스 드래그 다중 선택 + 이동 가능
- 박스 위치/너비는 캐시 `visual` 섹션에 저장/복원

### 연결선 (FK → PK/GK)

- FK 컬럼에서 참조 대상(PK 또는 GK)으로 선을 그림
- **참조 측**: 우측에서 선 출발
- **피참조 측**: 좌측으로 선 수신

### 초기 자동 배치

- 참조 관계가 시각적으로 명확하도록 배치 (최대한 노력)
- **최소 조건**: 박스 간 겹침 없음

### 시각 테마

- DB 스키마 다이어그램 스타일 (어두운 배경, 컬럼 행 구분, 키 아이콘)
- 참고: PTC Building Blocks DB Schema Diagram 스타일

### 참조 경로 하이라이팅 (Path Finder)

두 테이블 스키마 간 도달 가능한 참조 경로를 찾아 시각적으로 하이라이팅하는 기능.

#### 동작

1. 출발 테이블과 도착 테이블을 각각 선택
2. 필터 조건을 설정한 뒤 경로 탐색 실행
3. 탐색된 경로 위의 테이블 박스와 연결선을 하이라이팅

#### 필터 조건

| 조건 | 설명 |
|------|------|
| **속성 필터** | FK의 `attributes` 맵 값 기준으로 경로에 포함할 간선 제한 |
| **참조 방향** | **정방향(Forward)**: FK → PK/GK 방향만 허용 |
|              | **역방향(Backward)**: PK/GK ← FK 방향만 허용 |
|              | **양방향(Both)**: 두 방향 모두 허용 |

#### FK `attributes` 필드

- 각 분석 로직이 자유롭게 속성 키-값을 정의
- 경로 필터링 시 특정 속성 키/값 일치 여부로 간선을 포함/제외
- 예: `{ "type": "ownership", "optional": false }`
- 속성 정의는 해당 분석 로직의 AGENTS.md 섹션에 문서화

### 체크리스트 패널 UI

- 위치: 페이지 하단 또는 우측에 도킹 (버튼으로 전환)
- 크기: 드래그로 조절
- 기본: 숨김 처리된 항목은 표시하지 않음
- 숨김 항목 표시/숨김 토글 버튼 별도 제공
- 체크박스 체크 → 항목 숨김, 숨김 여부는 캐시에 저장

---

## 분석 로직 작성 규칙

### 명명

- 고유한 **문자열 이름** 을 가짐 (영문 소문자 + 하이픈 권장)
- `config.ini`의 `logic` 항목으로 활성화
- `analyzer/logics/<이름>/` 폴더에 구현

### 진입점 인터페이스

```js
// analyzer/logics/<이름>/index.js
// analyze(xlsxFiles: string[], config: object): Promise<CacheData>
module.exports = { analyze };
```

### 공용 유틸리티 (`analyzer/utils/`)

| 파일 | 역할 |
|------|------|
| `xlsx-reader.js` | xlsx 파일 읽기 공통 함수 |
| `schema-builder.js` | 캐시 데이터 구조 생성 헬퍼 |
| `checklist.js` | Error/Warning/Suspicious/Info 항목 생성 헬퍼 |

---

## 등록된 분석 로직

> 현재 등록된 분석 로직 없음.

<!--
분석 로직 추가 시 아래 템플릿으로 섹션 추가:

## `<이름>` 로직

**활성화**: `config.ini` → `logic = <이름>`

### 개요
이 로직이 처리하는 xlsx 구조와 목적.

### 처리 흐름
1. xlsx 파일 목록 수집
2. 각 파일의 시트에서 스키마 추출
3. FK 참조 관계 파악
4. 체크리스트 항목 생성
5. 캐시 JSON 반환

### 특이사항
이 로직만의 특수 처리나 알려진 제약.
-->
