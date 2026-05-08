# Example: python scheme_sanitizer.py "C:\Repos\ProjectVER_Table\Data"
"""
scheme_sanitizer.py
Usage: python scheme_sanitizer.py <folder_path>

Scans all xlsx files in the given folder (non-recursive) and collects sheet names
containing 'scheme' or 'schema'. Writes results to scheme_sanitizer_result.txt
in the same directory as this script.

Output format per line:
    absolute_path:sheet1/sheet2/...   (matching sheets found)
    absolute_path:all1/all2/...       (no match — falls back to all sheet names)
"""

import sys
import os
from pathlib import Path
import openpyxl


def main():
    if len(sys.argv) < 2:
        print("Usage: python scheme_sanitizer.py <folder_path>")
        sys.exit(1)

    folder_path = sys.argv[1]

    if not os.path.isdir(folder_path):
        print(f"Error: '{folder_path}' is not a valid directory")
        sys.exit(1)

    xlsx_files = sorted(Path(folder_path).glob("*.xlsx"))

    if not xlsx_files:
        print("No xlsx files found.")
        sys.exit(0)

    result_file = Path(__file__).parent / "scheme_sanitizer_result.txt"
    lines = []

    for xlsx_path in xlsx_files:
        abs_path = str(xlsx_path.resolve())
        try:
            wb = openpyxl.load_workbook(abs_path, read_only=True, data_only=True)
            all_sheets = wb.sheetnames
            schema_sheets = [
                name for name in all_sheets
                if "scheme" in name.lower() or "schema" in name.lower() or "shcema" in name.lower()
            ]
            wb.close()
        except Exception as e:
            print(f"Warning: Could not read '{abs_path}': {e}")
            all_sheets = []
            schema_sheets = []

        sheets_str = "/".join(schema_sheets) if schema_sheets else "/".join(all_sheets)
        lines.append(f"{abs_path}:{sheets_str}")

    with open(result_file, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))

    print(f"Done. {len(xlsx_files)} file(s) processed.")
    print(f"Results written to: {result_file}")


if __name__ == "__main__":
    main()
