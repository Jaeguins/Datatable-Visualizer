# Viewer UI 구현 계획

> **참조**: AGENTS.md 전체, Assignments.md [A][B]  
> **목표**: `viewer/src/`를 스크래치에서 완전한 DB 스키마 시각화 웹앱으로 구현  
> **빌드 결과물**: `viewer/dist/` → Chrome `file://`로 직접 실행

---

## 1. 폴더/파일 구조 (목표 상태)

```
viewer/src/
├── App.jsx                        # 루트 컴포넌트, 전역 상태 관리
├── main.jsx                       # 엔트리 (기존 유지)
├── components/
│   ├── Toolbar.jsx                # 상단 고정 툴바 (경로 인풋 + 버튼 2개)
│   ├── Canvas.jsx                 # pan/zoom 컨테이너
│   ├── SchemaBox.jsx              # 테이블 박스 (드래그 이동·리사이즈)
│   ├── ColumnRow.jsx              # 컬럼 한 행 (PK/FK/GK 뱃지)
│   ├── ConnectionLines.jsx        # SVG FK 연결선 오버레이
│   ├── ChecklistPanel.jsx         # 도킹 가능 체크리스트 패널
│   └── PathFinder.jsx             # 경로 탐색 UI (출발/도착 + 필터)
├── hooks/
│   ├── useCacheFile.js            # 캐시 로드·저장 로직
│   ├── usePanZoom.js              # 캔버스 pan/zoom 상태
│   └── usePathFinder.js           # 경로 탐색 알고리즘 실행
├── utils/
│   ├── autoLayout.js              # 초기 자동 배치 (겹침 없는 배열)
│   └── graphSearch.js             # Yen's K-최단경로 (Dijkstra 기반)
└── styles/
    ├── theme.css                  # 색상·폰트 CSS 변수 (어두운 테마)
    └── index.css                  # 전역 리셋
```

기존 `App.css`, `assets/` 폴더는 구현 중 삭제.

---

## 2. 전역 상태 설계

App.jsx에서 관리하며 props로 내려보냄 (외부 상태 라이브러리 불필요).

```js
{
  // 로드된 캐시 원본 (null = 미로드)
  cacheData: null,

  // 툴바 경로 인풋 값 (표시용, 직접 편집 가능)
  filePath: '',

  // 캔버스 뷰포트
  viewport: { x: 0, y: 0, scale: 1.0 },

  // 테이블 박스 위치/너비 (cacheData.visual에서 초기화)
  visual: { [tableName]: { x, y, width } },

  // 선택된 테이블 이름 집합 (다중 선택 지원)
  selectedTables: new Set(),

  // 체크리스트 숨김 상태 (cacheData.checklist에서 초기화)
  checklist: [{ id, level, message, hidden }],

  // 체크리스트 패널 도킹
  checklistDock: 'bottom',     // 'bottom' | 'right'
  checklistSize: 200,          // px

  // Path Finder 하이라이팅 결과 (발견된 모든 경로 위의 테이블·간선)
  highlightedTables: new Set(),
  highlightedEdges: new Set(),  // `${fromTable}.${col}→${toTable}.${refCol}` 형식
}
```

---

## 3. 컴포넌트 명세

### 3.1 Toolbar

`file://` 환경에서는 경로로 직접 파일 로드가 불가능하므로, 파일 열기는 `showOpenFilePicker` 단일 경로로 통일한다.

```
┌─────────────────────────────────────────────────────┐
│  [ 경로 텍스트 인풋 (flex-grow, 표시/편집용) ] [열기] [저장] │
└─────────────────────────────────────────────────────┘
```

| 요소 | 동작 상세 |
|------|----------|
| **경로 인풋** | 초기값: `localStorage['lastCacheFile']` (없으면 빈 문자열). 사용자가 편집할 수 있으나, 값 자체로 파일을 로드하지는 않음 (표시·기록 전용) |
| **열기** | `showOpenFilePicker({ types: [{ accept: { 'application/json': ['.json'] } }] })` 호출. 선택 성공 시 파싱 → cacheData 업데이트 → 경로 인풋 업데이트 → `localStorage['lastCacheFile']` 저장 |
| **저장** | 현재 `visual`, `viewerState`, `checklist[].hidden` 반영한 JSON을 Blob으로 만들어 `<a download>` 클릭 트리거 |

### 3.2 Canvas

- `position: relative`, `overflow: hidden`, Toolbar 하단부터 체크리스트 패널 상단까지 채움
- 내부에 `transform: translate(x, y) scale(scale)` 적용되는 inner div
- **pan**: 박스 위가 아닌 빈 배경 영역에서 마우스 드래그 → viewport.x/y 변경
- **zoom**: 휠 이벤트 → viewport.scale 변경 (마우스 커서 위치 기준)
- SchemaBox 목록 + ConnectionLines를 inner div 안에 렌더링

### 3.3 SchemaBox

```
┌──────────────────────────┨  ←← 우측 테두리: resize handle
│ 테이블명 (헤더)           ┃     (cursor: ew-resize, width: 6px hit area)
├──┬───────────────────────┨
│🔑│ int : id              ┃
│🔗│ int : user_id         ┃  ←← hull 영역 (헤더 + 컬럼 전체, resize handle 제외)
│  │ str : name            ┃
└──┴───────────────────────┘
```

**히트 영역 분리**:

| 영역 | 마우스 동작 | cursor |
|------|------------|--------|
| hull (박스 전체, resize handle 제외) | 드래그 → **이동** | `grab` / `grabbing` |
| 우측 테두리 (6px) | 드래그 → **리사이즈** | `ew-resize` |

**이동 (hull drag)**:
- mousedown → document mousemove delta(dx, dy) → visual[table].x, y 업데이트
- 다중 선택 시 (selectedTables에 포함): 선택된 **모든** 박스에 동일한 dx, dy 적용

**리사이즈 (border drag)**:
- mousedown 시 드래그 대상 박스의 `startWidth` 기록
- document mousemove delta(dx) → 드래그 대상 `newWidth = startWidth + dx`
- 다중 선택 시: 선택된 **모든** 박스에 동일한 `dx`를 각각의 `startWidth_i`에 더해 일괄 적용
  - 결과: 각 박스가 자신의 원래 너비 기준으로 같은 양만큼 늘어남/줄어듦
- 최소 width: 120px

**선택 상태**:
- 박스 클릭(hull) → 해당 박스 단독 선택 (selectedTables 교체)
- Ctrl+클릭 → selectedTables에 추가/제거
- 캔버스 빈 공간 클릭 → 선택 해제
- 선택된 박스: 테두리 강조색 표시

**기타**:
- 컬럼 목록: 사전 오름차순 정렬 (`name` 기준)
- Path Finder 하이라이팅 시: 선택 강조와 별개로 하이라이트색 테두리 추가

### 3.4 ColumnRow

- 표기 포맷: `타입 : 컬럼명`
- `keys` 배열 기반 아이콘 표시:
  - PK: 열쇠 아이콘 (SVG)
  - FK: 링크 아이콘 (SVG)
  - GK: 그룹 아이콘 (SVG)
- 여러 키 동시 표시 가능 (PK+FK 조합 등)

### 3.5 ConnectionLines

- Canvas inner div와 같은 좌표계 내 SVG (pointer-events: none)
- FK마다 선 하나: 출발점 = 참조 테이블 우측, 도착점 = 피참조 테이블 좌측
- 박스 좌표 + 컬럼 인덱스로 y 위치 계산
- 하이라이팅: highlightedEdges에 포함된 간선은 강조색으로 렌더링
- 선 스타일: cubic bezier curve (수평 방향 제어점)

### 3.6 ChecklistPanel

- `checklistDock === 'bottom'`이면 하단 고정 (height = checklistSize px)
- `checklistDock === 'right'`이면 우측 고정 (width = checklistSize px)
- 도킹 전환 버튼: `bottom ↔ right`
- 크기 조절: 내부 상단(bottom 도킹) 또는 좌측(right 도킹) 경계선 드래그
- 헤더에 숨김 항목 표시/숨김 토글 버튼
- 항목 행: 레벨 뱃지 + 메시지 + 체크박스 (체크 → hidden = true)
- `checklistShowHidden === false`이면 hidden 항목 렌더링 제외

| 레벨 | 뱃지 색상 |
|------|----------|
| Error | 빨강 |
| Warning | 주황 |
| Suspicious | 노랑 |
| Info | 파랑 |

### 3.7 PathFinder

캔버스 위에 떠 있는 패널 (우측 상단 고정, 드래그 가능).

```
[ 출발 테이블 ▼ ]  →  [ 도착 테이블 ▼ ]  [탐색]
─────────────────────────────────────────────
방향: ◉ 정방향  ○ 역방향  ○ 양방향
속성 필터: [키 인풋] = [값 인풋]  [+추가]
─────────────────────────────────────────────
결과: 경로 N개 발견 (최대 M개)  [초기화]
```

- 탐색 버튼 클릭 → `usePathFinder` 훅 호출 → 발견된 **모든 경로** 위의 테이블·간선을 highlightedTables/Edges에 합산
- 초기화 버튼 → 하이라이팅 전부 해제
- 결과 표시: 발견된 경로 수와 최대 제한값(pathFinderMaxPaths) 함께 표시

---

## 4. 유틸리티

### 4.1 autoLayout.js

**입력**: `tables` (캐시의 테이블 맵), `visual` (x/y/width가 모두 0인 초기 상태)  
**출력**: 겹침 없는 `{ [tableName]: { x, y, width } }` 맵

알고리즘:
1. FK 참조 관계를 방향 그래프로 구성
2. 위상 정렬(Topological Sort)로 레이어 분류 (참조받는 쪽이 왼쪽)
3. 레이어별 세로 균등 배치, 레이어 간 가로 간격 240px
4. 같은 레이어 내 테이블 간 세로 간격 32px

**트리거 조건**: cacheData 로드 시 `visual` 내 모든 테이블이 x=0, y=0이면 자동 실행

### 4.2 graphSearch.js

**함수**: `findPaths(tables, fromTable, toTable, options)`

```js
// options
{
  direction: 'forward' | 'backward' | 'both',
  attributeFilters: [{ key, value }],  // FK.attributes 조건 (AND)
  maxPaths: 50                          // viewerState.pathFinderMaxPaths에서 전달
}
// return: Array<Array<Edge>>  (경로 배열, 각 경로는 간선 배열, 길이 오름차순)
```

**알고리즘: Yen's K-Shortest Paths (Dijkstra 기반)**

- 모든 간선 가중치 = 1 (비가중 그래프)
- Yen's 알고리즘으로 최단 경로부터 순서대로 최대 `maxPaths`개까지 열거
- `direction` 필터: `forward`이면 FK→PK/GK 방향 간선만, `backward`이면 역방향만, `both`이면 양방향
- `attributeFilters`: 각 간선의 `FK.attributes` 대상으로 AND 조건 적용
- 결과는 길이(hop 수) 오름차순으로 반환
- 사이클 내 재방문 방지 (visited 집합으로 루프 차단)

**하이라이팅 적용**: 반환된 모든 경로의 테이블과 간선을 합산해 하이라이팅

---

## 5. Hooks

### 5.1 useCacheFile

```js
const { loadFile, saveFile } = useCacheFile({ onLoad, onError })
```

- `loadFile()`: `showOpenFilePicker` 호출 → FileSystemFileHandle → JSON 파싱 → `onLoad(cacheData, path)` 콜백
- `saveFile(cacheData)`: JSON stringify → Blob → `<a download>` 클릭

### 5.2 usePanZoom

```js
const { viewport, panHandlers, zoomHandlers } = usePanZoom(initialViewport)
```

- `panHandlers`: Canvas 배경 영역(박스 바깥)에 부착할 마우스 이벤트 핸들러 맵
- `zoomHandlers`: Canvas 전체에 부착할 wheel 이벤트 핸들러 맵

### 5.3 usePathFinder

```js
const { search, reset, highlightedTables, highlightedEdges } = usePathFinder(tables, maxPaths)
```

- `search(from, to, options)`: graphSearch.js 호출 → 모든 경로의 테이블·간선 합산 → 상태 업데이트
- `reset()`: 하이라이팅 초기화

---

## 6. 기술 제약 및 결정 사항

### 6.1 `file://` 환경에서 파일 직접 로드 불가

브라우저 보안 정책상 `fetch('file:///...')` 또는 XHR로 로컬 파일 직접 접근 불가.

**결정**: File System Access API (`showOpenFilePicker`)만 사용. 툴바 버튼은 "열기" 하나로 통합.  
경로 텍스트 인풋은 로드 후 경로 표시 및 다음 실행 시 참고용으로만 사용.

### 6.2 외부 패키지 최소화

추가 패키지 없이 구현:

| 기능 | 구현 방식 |
|------|----------|
| 드래그 (이동·리사이즈) | 순수 mousedown/mousemove/mouseup 이벤트 |
| SVG 연결선 | 직접 좌표 계산 |
| 상태 관리 | props drilling (규모 충분) |

### 6.3 시각 테마

- 배경: `#1a1a2e` (어두운 네이비)
- 박스 바디: `#16213e`, 헤더: `#0f3460`
- FK 연결선: `#e94560`
- 텍스트: `#eaeaea`
- Path Finder 하이라이팅: `#f5a623` (주황)
- 선택 강조: `#4a9eff` (파랑)
- PTC Building Blocks DB Schema Diagram 스타일 참고

---

## 7. 구현 단계 (Phase)

각 Phase는 독립적으로 할당 가능한 작업 단위.

### Phase 1 — 뼈대 + 캐시 로드
**목표**: 캐시 JSON을 로드하고 콘솔에 출력될 때까지
- App.jsx 전역 상태 구조 세팅
- Toolbar.jsx UI (버튼 동작 없이 렌더만)
- useCacheFile 훅 구현 (loadFile: showOpenFilePicker)
- 열기 버튼 연결
- 로드 성공 시 localStorage 저장, 경로 인풋 업데이트
- 테마 CSS 변수 정의 (theme.css)

**완료 기준**: 파일 선택 → cacheData 상태에 파싱된 JSON이 담김

---

### Phase 2 — 스키마 박스
**목표**: 테이블 박스 정적 렌더링
- Canvas.jsx (transform inner div, 아직 pan/zoom 없음)
- SchemaBox.jsx (박스 레이아웃, 컬럼 목록, PK/FK/GK 아이콘)
- ColumnRow.jsx
- autoLayout.js 구현 + 적용 (visual이 초기값이면 자동 배치)
- visual 상태로 박스 위치 렌더링

**완료 기준**: 캐시 로드 시 테이블 박스들이 화면에 배치됨

---

### Phase 3 — 연결선
**목표**: FK 관계 선 렌더링
- ConnectionLines.jsx (SVG, bezier curve)
- 박스 좌표 + 컬럼 index로 선 시작/끝 점 계산
- 참조측 우측 출발 / 피참조측 좌측 수신

**완료 기준**: FK 있는 테이블 간 연결선이 올바르게 그려짐

---

### Phase 4 — 드래그 이동·리사이즈 + Pan/Zoom
**목표**: 박스 이동·리사이즈, 다중 선택, 캔버스 pan/zoom
- SchemaBox hull drag → 이동 (단독 및 다중 선택)
- SchemaBox 우측 테두리 drag → 리사이즈 (단독 및 다중 선택, delta 일괄 적용)
- Ctrl+클릭 다중 선택 / 빈 공간 클릭 해제
- visual 상태 실시간 업데이트 → 연결선 따라 이동
- usePanZoom 훅 구현
- 캔버스 배경 드래그 → pan
- 마우스 휠 → zoom (커서 위치 기준)

**완료 기준**: 박스 이동·리사이즈 (단독/다중) + 캔버스 pan/zoom 동작

---

### Phase 5 — 저장 기능
**목표**: 현재 상태를 cache.json으로 다운로드
- useCacheFile saveFile 구현
- 저장 버튼 연결
- visual + viewerState + checklist[].hidden 반영

**완료 기준**: 저장 버튼 → JSON 다운로드 → 재로드 시 위치 복원

---

### Phase 6 — 체크리스트 패널
**목표**: 도킹 체크리스트 패널
- ChecklistPanel.jsx (bottom/right 도킹, 크기 드래그 조절)
- ChecklistItem.jsx (레벨 뱃지, 체크박스 → hidden)
- 숨김 표시 토글
- checklistDock/checklistSize 상태 변경 → viewerState 반영

**완료 기준**: 체크리스트 표시, 숨김/도킹 전환, 크기 조절 동작

---

### Phase 7 — Path Finder
**목표**: 테이블 간 참조 경로 탐색 + 하이라이팅
- graphSearch.js (Yen's K-Shortest, 방향·속성 필터)
- usePathFinder 훅
- PathFinder.jsx UI (테이블 선택, 방향, 속성 필터, 탐색/초기화, 결과 수 표시)
- 탐색 결과 → SchemaBox/ConnectionLines 하이라이팅 (모든 경로 합산)

**완료 기준**: 두 테이블 선택 후 탐색 → 발견된 모든 경로 상의 박스·선 강조

---

## 8. 미결 사항

없음. (C/D/E 모두 결정 완료)
