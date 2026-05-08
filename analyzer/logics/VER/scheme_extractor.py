# Example: python scheme_extractor.py "C:\Repos\ProjectVER_Table\Tool\scheme_sanitizer_result.txt" "C:\Repos\ProjectVER_Table\Schema"
"""
scheme_extractor.py
Usage: python scheme_extractor.py <text_file_path> <output_folder>

Reads a text file produced by scheme_sanitizer.py (or in the same format),
extracts each listed sheet from its xlsx file, and saves it as a TSV file
in the specified output folder.

Input file format per line:
    absolute_xlsx_path:sheet1/sheet2/...
    absolute_xlsx_path:_    (skipped — no schema sheets)

Output TSV naming:
    {xlsx_stem}.tsv
"""

import sys
import os
from pathlib import Path
import openpyxl


def sheet_to_tsv(ws) -> str:
    rows = []
    for row in ws.iter_rows(values_only=True):
        rows.append("\t".join("" if cell is None else str(cell) for cell in row))
    return "\n".join(rows)


def main():
    if len(sys.argv) < 3:
        print("Usage: python scheme_extractor.py <text_file_path> <output_folder>")
        sys.exit(1)

    text_file = sys.argv[1]
    output_folder = sys.argv[2]

    if not os.path.isfile(text_file):
        print(f"Error: '{text_file}' is not a valid file")
        sys.exit(1)

    os.makedirs(output_folder, exist_ok=True)

    with open(text_file, "r", encoding="utf-8") as f:
        lines = [line.strip() for line in f if line.strip()]

    extracted = 0
    for line in lines:
        # rsplit from the right to correctly handle Windows drive-letter colons (C:\...)
        parts = line.rsplit(":", 1)
        if len(parts) != 2:
            print(f"Warning: Skipping malformed line: {line}")
            continue

        xlsx_path, sheets_str = parts

        if sheets_str == "_":
            print(f"Skip (no schema sheets): {xlsx_path}")
            continue

        if not os.path.isfile(xlsx_path):
            print(f"Warning: File not found: {xlsx_path}")
            continue

        sheet_names = sheets_str.split("/")
        xlsx_stem = Path(xlsx_path).stem

        try:
            wb = openpyxl.load_workbook(xlsx_path, read_only=True, data_only=True)
        except Exception as e:
            print(f"Warning: Could not open '{xlsx_path}': {e}")
            continue

        for sheet_name in sheet_names:
            if sheet_name not in wb.sheetnames:
                print(f"Warning: Sheet '{sheet_name}' not found in {xlsx_path}")
                continue

            ws = wb[sheet_name]
            tsv_content = sheet_to_tsv(ws)

            tsv_filename = f"{xlsx_stem}.tsv"
            tsv_path = Path(output_folder) / tsv_filename

            with open(tsv_path, "w", encoding="utf-8") as f:
                f.write(tsv_content)

            print(f"Extracted: {tsv_path}")
            extracted += 1

        wb.close()

    print(f"\nDone. {extracted} TSV file(s) created in: {output_folder}")


if __name__ == "__main__":
    main()
