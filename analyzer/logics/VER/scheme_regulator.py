"""
scheme_regulator.py
Usage: python scheme_regulator.py <입력폴더_절대경로> <출력폴더_절대경로>

입력폴더의 모든 TSV 파일을 정규화하여 출력폴더에 저장.
처리 로그는 출력폴더/LastLog.log 에 기록.
"""

import sys
import csv
import re
from pathlib import Path
from datetime import datetime


# ── 유틸 ─────────────────────────────────────────────────────────────────────

def normalize(rows):
    """모든 행의 열 수를 최대 길이에 맞춰 빈 문자열로 패딩."""
    max_c = max((len(r) for r in rows), default=0)
    return [r + [""] * (max_c - len(r)) for r in rows]


def find_cell(rows, value):
    """rows에서 value를 가진 첫 번째 셀의 (행, 열) 인덱스를 반환."""
    for r_i, row in enumerate(rows):
        for c_i, cell in enumerate(row):
            if cell.strip() == value:
                return r_i, c_i
    return None, None


def find_col_by_header(header_row, name):
    """헤더 행에서 name 을 가진 열 인덱스를 반환."""
    for c_i, cell in enumerate(header_row):
        if cell.strip() == name:
            return c_i
    return None


def extract_english_words(text):
    return re.findall(r"[A-Za-z]+(?:_[A-Za-z]+)*", text)


CHAR_FILTER = re.compile(r"[^0-9A-Za-z,_]")


# ── 파일 단위 처리 ─────────────────────────────────────────────────────────────

def process_tsv(input_path: Path, output_path: Path):
    """
    단일 TSV 파일을 정규화한다.
    반환: (log_lines: list[str], success: bool)
    """
    logs = []

    def log(msg):
        logs.append(msg)

    log("=" * 60)
    log(f"파일     : {input_path.name}")
    log(f"시작     : {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")

    # ── [1] 읽기 ──────────────────────────────────────────────────────────────
    try:
        with open(input_path, encoding="utf-8-sig", newline="") as f:
            rows = [list(r) for r in csv.reader(f, delimiter="\t")]
    except Exception as e:
        log(f"[오류] 파일 읽기 실패: {e}")
        return logs, False

    rows = normalize(rows)
    log(f"[1] 읽기 완료: {len(rows)}행 × {len(rows[0]) if rows else 0}열")

    # ── [2] TID(기준 셀) 탐색 ─────────────────────────────────────────────────
    ref_r, ref_c = find_cell(rows, "TID")
    if ref_r is None:
        log("[오류] 'TID' 셀을 찾을 수 없습니다. 건너뜀.")
        return logs, False
    log(f"[2] 기준 셀 'TID': 행={ref_r}, 열={ref_c}")

    # ── [3] 헤더 행 확인 ──────────────────────────────────────────────────────
    header_r = ref_r - 1
    if header_r < 0:
        log("[오류] 기준 셀이 첫 번째 행 → 헤더 행 없음.")
        return logs, False
    log(f"[3] 헤더 행: {header_r}행")

    # ── [4] 헤더 위 행 제거 + 기준 셀 왼쪽 열 제거 ───────────────────────────
    rows = rows[header_r:]               # 헤더 행부터 아래만
    rows = [r[ref_c:] for r in rows]    # 기준 셀 열부터 오른쪽만
    rows = normalize(rows)
    log(f"[4] 상단 행/좌측 열 제거: {len(rows)}행 × {len(rows[0]) if rows else 0}열")

    # ── [5] 빈 행/열 제거 ─────────────────────────────────────────────────────
    rows = [r for r in rows if any(c.strip() for c in r)]
    rows = normalize(rows)

    if rows:
        nc = len(rows[0])
        keep_cols = [c for c in range(nc) if any(r[c].strip() for r in rows)]
        rows = [[r[c] for c in keep_cols] for r in rows]

    log(f"[5] 빈 행/열 제거: {len(rows)}행 × {len(rows[0]) if rows else 0}열")

    if not rows:
        log("[오류] 처리 후 데이터 없음.")
        return logs, False

    # ── TID 재탐색 (빈 열 제거로 인덱스가 달라질 수 있음) ────────────────────
    ref_r2, ref_c2 = find_cell(rows, "TID")
    if ref_r2 is None:
        log("[오류] 정규화 후 TID 셀을 찾을 수 없음.")
        return logs, False

    header_row = rows[0]
    tid_col       = ref_c2
    input_val_col = next((c for c, h in enumerate(header_row) if "값" in h.strip()), None)
    type_col      = find_col_by_header(header_row, "자료형")

    # ── [6-1] 열 위치 탐색 ────────────────────────────────────────────────────
    log(f"[6-1] 열 위치 — TID열: {tid_col}, 자료형: {type_col}, '값'포함열: {input_val_col}"
        + (f" ('{header_row[input_val_col].strip()}')" if input_val_col is not None else ""))

    if input_val_col is None:
        log("[경고] '값' 포함 열 없음 → [6-2]~[6-5] 건너뜀.")
    else:
        # ── [6-2] 기준행 → PK ─────────────────────────────────────────────────
        rows[ref_r2][input_val_col] = "PK"
        log(f"[6-2] 행{ref_r2:03d} (기준행): Meta → 'PK'")

        # ── [6-3] (임의.+) 패턴 → GK ─────────────────────────────────────────
        gk_rows = []
        for r_i in range(1, len(rows)):
            if r_i == ref_r2:
                continue
            v = rows[r_i][input_val_col].strip()
            if re.search(r"\(임의.+\)", v):
                rows[r_i][input_val_col] = "GK"
                log(f"[6-3]   행{r_i:03d}: '{v}' → 'GK'")
                gk_rows.append(r_i)
        log(f"[6-3] GK 변환 완료: {len(gk_rows)}행")

        # ── [6-4] 영어단어 추출 + FK 판별 ────────────────────────────────────
        gk_set = set(gk_rows)
        fk_count = 0
        for r_i in range(1, len(rows)):
            if r_i == ref_r2 or r_i in gk_set:
                continue
            raw = rows[r_i][input_val_col]
            words = extract_english_words(raw)
            if not words:
                rows[r_i][input_val_col] = ""
                log(f"[6-4]   행{r_i:03d}: 영어단어 없음 → ''")
                continue
            has_enum = any("enum" in w.lower() for w in words)
            joined = ",".join(words)
            if not has_enum:
                result = "FK," + joined
                fk_count += 1
                log(f"[6-4]   행{r_i:03d}: FK 추가: '{raw.strip()}' → '{result}'")
            else:
                result = joined
                log(f"[6-4]   행{r_i:03d}: Enum 포함, FK 미추가: '{raw.strip()}' → '{result}'")
            rows[r_i][input_val_col] = result
        log(f"[6-4] FK 추가 완료: {fk_count}행")

        # ── [6-5] 문자 필터링 (숫자/알파벳/','/'_' 외 제거) ──────────────────
        filtered_count = 0
        for r_i in range(1, len(rows)):
            raw = rows[r_i][input_val_col]
            cleaned = CHAR_FILTER.sub("", raw)
            if cleaned != raw:
                log(f"[6-5]   행{r_i:03d}: '{raw}' → '{cleaned}'")
                rows[r_i][input_val_col] = cleaned
                filtered_count += 1
        log(f"[6-5] 문자 필터링 완료: {filtered_count}행 변경")

    # ── [7] 열 필터링 + 헤더 이름 변경 ───────────────────────────────────────
    keep = sorted(c for c in {tid_col, type_col, input_val_col} if c is not None)
    keep_headers = [header_row[c] for c in keep if c < len(header_row)]
    log(f"[7] 유지 열: 인덱스={keep}, 원본 헤더={keep_headers}")

    rows = [[r[c] if c < len(r) else "" for c in keep] for r in rows]

    # 헤더 이름 변경: 기준 셀 열→Field, 자료형→Type, 값포함열→Meta
    field_pos = keep.index(tid_col)         if tid_col       in keep else None
    type_pos  = keep.index(type_col)        if type_col      in keep else None
    meta_pos  = keep.index(input_val_col)   if input_val_col in keep else None

    rename_map = {}
    if field_pos is not None: rename_map[field_pos] = "Field"
    if type_pos  is not None: rename_map[type_pos]  = "Type"
    if meta_pos  is not None: rename_map[meta_pos]  = "Meta"

    rows[0] = [rename_map.get(c, rows[0][c]) for c in range(len(rows[0]))]
    log(f"[7] 헤더 변경 후: {rows[0]}")

    # ── [7.5] Field 비거나 Field 외 전부 빈 행 제거 ──────────────────────────
    if field_pos is not None:
        before = len(rows)
        def keep_row(r_i, row):
            if r_i == 0:                              # 헤더 행은 유지
                return True
            field_empty = not row[field_pos].strip()
            others_all_empty = all(
                not row[c].strip()
                for c in range(len(row)) if c != field_pos
            )
            return not field_empty and not others_all_empty

        rows = [row for r_i, row in enumerate(rows) if keep_row(r_i, row)]
        removed = before - len(rows)
        log(f"[7.5] 무효 행 제거: {removed}행 삭제 → {len(rows)}행 남음")

    log(f"[8] 최종: {len(rows)}행 × {len(rows[0]) if rows else 0}열")

    # ── [9] 출력 ──────────────────────────────────────────────────────────────
    try:
        with open(output_path, "w", encoding="utf-8-sig", newline="") as f:
            csv.writer(f, delimiter="\t").writerows(rows)
        log(f"[9] 저장 완료: {output_path}")
    except Exception as e:
        log(f"[오류] 저장 실패: {e}")
        return logs, False

    log(f"종료     : {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    return logs, True


# ── 메인 ─────────────────────────────────────────────────────────────────────

def main():
    if len(sys.argv) != 3:
        print("사용법: python scheme_regulator.py <입력폴더_절대경로> <출력폴더_절대경로>")
        sys.exit(1)

    input_dir  = Path(sys.argv[1])
    output_dir = Path(sys.argv[2])

    if not input_dir.is_dir():
        print(f"오류: 입력 폴더가 존재하지 않습니다 — {input_dir}")
        sys.exit(1)

    output_dir.mkdir(parents=True, exist_ok=True)

    tsv_files = sorted(input_dir.glob("*.tsv"))

    all_logs = [
        f"scheme_regulator 실행: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}",
        f"입력 폴더 : {input_dir.resolve()}",
        f"출력 폴더 : {output_dir.resolve()}",
        f"TSV 파일  : {len(tsv_files)}개",
        "",
    ]

    ok = fail = 0
    for tsv in tsv_files:
        file_logs, success = process_tsv(tsv, output_dir / tsv.name)
        all_logs.extend(file_logs)
        all_logs.append("")
        if success:
            ok += 1
        else:
            fail += 1

    all_logs += [
        "=" * 60,
        f"결과: 성공 {ok}개 / 실패 {fail}개",
        f"종료: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}",
    ]

    log_path = output_dir / "LastLog.log"
    log_path.write_text("\n".join(all_logs), encoding="utf-8")

    print(f"완료 — 성공 {ok}개, 실패 {fail}개")
    print(f"로그 : {log_path}")


if __name__ == "__main__":
    main()
