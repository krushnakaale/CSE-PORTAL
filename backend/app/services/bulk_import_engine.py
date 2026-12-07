"""Common Spreadsheet Parsing, Validation, Formula-Safe Export & Dynamic Smart Template Engine."""

from __future__ import annotations

import csv
import io
import zipfile
from typing import Any

from fastapi import HTTPException
from openpyxl import Workbook, load_workbook
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

MAX_SPREADSHEET_BYTES = 5 * 1024 * 1024
MAX_UNZIP_BYTES = 25 * 1024 * 1024
MAX_ZIP_ENTRIES = 100
MAX_IMPORT_ROWS = 1000


def sanitize_spreadsheet_cell(value: Any) -> str:
    """Prevent CSV/Excel formula injection (OWASP CWE-1236) on exported strings."""
    s = '' if value is None else str(value)
    if s and s[0] in ('=', '+', '-', '@', '\t', '\r'):
        return f"'{s}"
    return s


def _cell_to_text(val: Any) -> str:
    """Convert spreadsheet cell values safely while preserving leading zeros cleanly."""
    if val is None:
        return ''
    if isinstance(val, bool):
        return 'TRUE' if val else 'FALSE'
    if isinstance(val, int):
        return str(val)
    if isinstance(val, float):
        if val.is_integer():
            return str(int(val))
        return str(val).strip()
    s = str(val).strip()
    if s.startswith('='):
        raise HTTPException(status_code=422, detail='Formula expressions starting with "=" are rejected for security.')
    if s.endswith('.0') and s[:-2].isdigit():
        return s[:-2]
    return s


def _validate_zip_safety(raw: bytes) -> None:
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as zf:
            infos = zf.infolist()
            if len(infos) > MAX_ZIP_ENTRIES:
                raise HTTPException(status_code=422, detail='Workbook archive exceeds allowed internal entry count.')
            total_uncompressed = sum(max(0, i.file_size) for i in infos)
            if total_uncompressed > MAX_UNZIP_BYTES:
                raise HTTPException(status_code=422, detail='Workbook uncompressed size exceeds security limit (25 MB).')
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f'Invalid or corrupted .xlsx workbook: {exc}') from exc


def parse_spreadsheet_upload(
    filename: str,
    raw: bytes,
    *,
    expected_data_sheet: str | None = None,
    max_rows: int = MAX_IMPORT_ROWS,
) -> list[dict[str, str]]:
    """Read CSV or XLSX data rows strictly from data sheet, preserving leading zeros & blocking Zip bombs."""
    if not raw or len(raw) > MAX_SPREADSHEET_BYTES:
        raise HTTPException(status_code=422, detail='Spreadsheet file must be non-empty and under 5 MB.')

    ext = (filename or '').lower().rsplit('.', 1)[-1]
    if ext == 'csv':
        text = raw.decode('utf-8-sig', errors='replace')
        reader = csv.DictReader(io.StringIO(text))
        rows: list[dict[str, str]] = []
        for row in reader:
            cleaned = {
                (k or '').strip().lower().replace(' ', '_'): _cell_to_text(v)
                for k, v in row.items()
                if k
            }
            if any(cleaned.values()):
                rows.append(cleaned)
            if len(rows) >= max_rows:
                break
        return rows

    if ext == 'xlsx':
        _validate_zip_safety(raw)
        wb = load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
        try:
            sheet_names = wb.sheetnames
            target_name = None
            if expected_data_sheet and expected_data_sheet in sheet_names:
                target_name = expected_data_sheet
            else:
                ignored = {'instructions', 'sample data', 'examples', '_lists'}
                target_name = next((s for s in sheet_names if s.strip().lower() not in ignored), sheet_names[0] if sheet_names else None)
            if not target_name:
                raise HTTPException(status_code=422, detail='Workbook contains no readable worksheet.')
            ws = wb[target_name]
            iter_rows = ws.iter_rows(values_only=True)
            header_raw = next(iter_rows, None)
            if not header_raw:
                return []
            headers = [str(h or '').strip().lower().replace(' ', '_') for h in header_raw]
            parsed: list[dict[str, str]] = []
            for r in iter_rows:
                row_dict = {
                    headers[i]: _cell_to_text(r[i] if i < len(r) else '')
                    for i in range(len(headers))
                    if headers[i]
                }
                if any(row_dict.values()):
                    parsed.append(row_dict)
                if len(parsed) >= max_rows:
                    break
            return parsed
        finally:
            wb.close()

    raise HTTPException(status_code=422, detail='Only .csv or .xlsx spreadsheets are supported.')


def build_export_bytes(headers: list[str], rows: list[list[Any]], *, fmt: str = 'csv', sheet_title: str = 'Export') -> bytes:
    """Export formula-injection-sanitized records cleanly to CSV or styled XLSX."""
    safe_rows = [[sanitize_spreadsheet_cell(cell) for cell in row] for row in rows]
    if fmt == 'csv':
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(headers)
        writer.writerows(safe_rows)
        return buf.getvalue().encode('utf-8-sig')

    wb = Workbook()
    ws = wb.active
    ws.title = sheet_title[:31]
    header_fill = PatternFill('solid', fgColor='1E3A8A')
    header_font = Font(bold=True, color='FFFFFF', size=10)
    ws.append(headers)
    for col_idx in range(1, len(headers) + 1):
        c = ws.cell(row=1, column=col_idx)
        c.fill = header_fill
        c.font = header_font
    for r in safe_rows:
        ws.append(r)
    for r_idx in range(2, len(safe_rows) + 2):
        for c_idx in range(1, len(headers) + 1):
            ws.cell(row=r_idx, column=c_idx).number_format = '@'
    ws.freeze_panes = 'A2'
    ws.auto_filter.ref = f'A1:{get_column_letter(len(headers))}{max(2, len(safe_rows) + 1)}'
    for i, h in enumerate(headers, start=1):
        max_len = max([len(str(h))] + [len(str(sr[i - 1])) for sr in safe_rows[:50]])
        ws.column_dimensions[get_column_letter(i)].width = min(42, max(16, max_len + 4))
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def _template_spec(import_type: str, db) -> dict[str, Any]:
    """Assemble exact columns, dynamic MongoDB dropdowns & prompt fictional sample datasets."""
    sems = [str(s['number']) for s in db.semesters.find({'number': {'$in': [3, 4, 5, 6, 7, 8]}, 'active': True}, {'number': 1}).sort('number', 1)] or ['3', '4', '5', '6', '7', '8']
    div_docs = list(db.divisions.find({'active': True}, {'_id': 0, 'code': 1, 'batches': 1}).sort('code', 1))
    divisions = [d['code'] for d in div_docs] or ['A', 'B']
    batches = sorted({b for d in div_docs for b in (d.get('batches') or [])}) or ['A1', 'A2', 'A3', 'B1', 'B2', 'B3']
    designations = [d['name'] for d in db.designations.find({'active': True}, {'_id': 0, 'name': 1}).sort('order', 1)] or [
        'Professor',
        'Associate Professor',
        'Assistant Professor',
        'Lecturer',
        'Visiting Faculty',
    ]
    subj_docs = list(db.subjects.find({}, {'_id': 0, 'code': 1, 'semester': 1}).sort([('semester', 1), ('code', 1)]))
    subject_codes = [s['code'] for s in subj_docs] or ['CS301', 'CS401', 'CS501', 'CS601', 'CS701']
    teaching_types = ['Theory', 'Practical', 'Tutorial']

    if import_type == 'student':
        return {
            'filename_base': 'Student_Registration',
            'sheet_name': 'Students',
            'headers': ['enrollment_id', 'name', 'email', 'phone', 'div', 'roll_number'],
            'comments': {
                'enrollment_id': 'Mandatory. Preserved as text (Username). Example: TBCS25116',
                'name': 'Mandatory. Full student name.',
                'email': 'Mandatory. Valid institutional/registered email for OTP activation.',
                'phone': 'Mandatory. 10-digit or international mobile number.',
                'div': f'Required when using Per-Row division mode ({", ".join(divisions)}).',
                'roll_number': 'Optional. Stored as text to preserve leading zeros (e.g. 01). Unique per class.',
            },
            'widths': [18, 24, 28, 16, 12, 14],
            'text_cols': [1, 4, 5, 6],
            'dropdowns': {5: ('Divisions', divisions)},
            'samples': [
                ['TBCS25116', 'Demo Student 01', 'student01@example.com', '9000000001', 'A', '01'],
                ['TBCS25117', 'Demo Student 02', 'student02@example.com', '9000000002', 'A', '02'],
                ['TBCS25118', 'Demo Student 03', 'student03@example.com', '9000000003', 'B', '01'],
                ['TBCS25119', 'Demo Student 04', 'student04@example.com', '9000000004', 'B', '02'],
                ['TBCS25120', 'Demo Student 05', 'student05@example.com', '9000000005', 'C' if 'C' in divisions else divisions[-1], ''],
            ],
            'instructions': [
                ['Sheet Purpose', 'Data entry sheet "Students" for Second Year (Sem 3-4), Third Year (Sem 5-6), and Final Year (Sem 7-8).'],
                ['Academic Mapping', 'Select Academic Session and Semester (3-8) in Step 1 of the Bulk Import Wizard before uploading.'],
                ['Account Rules', 'Username = enrollment_id, Role = student, Initial Status = Pending Activation.'],
                ['Leading Zeros', 'Columns enrollment_id, phone, division, and roll_number are pre-formatted as Text (@) to preserve leading zeros.'],
                ['Sample Sheet Notice', 'Fictional records in "Sample Data" are for reference only and are NEVER imported from that tab.'],
            ],
        }

    if import_type == 'faculty':
        return {
            'filename_base': 'Faculty_Registration',
            'sheet_name': 'Faculty',
            'headers': ['faculty_id', 'name', 'email', 'phone', 'designation'],
            'comments': {
                'faculty_id': 'Mandatory. Unique Faculty ID (becomes login Username). Example: AT000001',
                'name': 'Mandatory. Full faculty name.',
                'email': 'Mandatory. Valid institutional/registered email for OTP activation.',
                'phone': 'Mandatory. 10-digit or international mobile number.',
                'designation': f'Mandatory in per-row mode. Allowed: {", ".join(designations)}.',
            },
            'widths': [16, 24, 28, 16, 24],
            'text_cols': [1, 4],
            'dropdowns': {5: ('Designations', designations)},
            'samples': [
                ['AT000001', 'Demo Faculty 01', 'faculty01@example.com', '9000000011', 'Professor'],
                ['AT000002', 'Demo Faculty 02', 'faculty02@example.com', '9000000012', 'Associate Professor'],
                ['AT000003', 'Demo Faculty 03', 'faculty03@example.com', '9000000013', 'Assistant Professor'],
                ['AT000004', 'Demo Faculty 04', 'faculty04@example.com', '9000000014', 'Assistant Professor'],
                ['AT000005', 'Demo Faculty 05', 'faculty05@example.com', '9000000015', 'Lecturer'],
            ],
            'instructions': [
                ['Sheet Purpose', 'Bulk faculty registration sheet "Faculty". Role is always assigned automatically as faculty.'],
                ['Designation Mode', 'Read per-row from Excel OR override all rows with one designation selected in Wizard Step 1.'],
                ['Identity Independence', 'Create ONE account per Faculty ID; teaching assignments belong separately in Faculty_Teaching_Allocation.'],
                ['Security', 'Accounts start as Pending Activation with NO default password; faculty verify via OTP and choose their own Argon2id password.'],
            ],
        }

    # Dynamically pick sample subject codes matching configured Sem 3..8 subjects
    by_sem: dict[str, str] = {}
    for s in subj_docs:
        sem_str = str(s.get('semester', ''))
        for num, rom in (('3', 'III'), ('4', 'IV'), ('5', 'V'), ('6', 'VI'), ('7', 'VII'), ('8', 'VIII')):
            if rom in sem_str or num in sem_str:
                by_sem.setdefault(num, s['code'])
    c3 = by_sem.get('3', subject_codes[0] if subject_codes else 'CS301')
    c4 = by_sem.get('4', subject_codes[1] if len(subject_codes) > 1 else 'CS401')
    c5 = by_sem.get('5', subject_codes[2] if len(subject_codes) > 2 else 'CS501')
    c6 = by_sem.get('6', subject_codes[3] if len(subject_codes) > 3 else 'CS601')
    c7 = by_sem.get('7', subject_codes[4] if len(subject_codes) > 4 else 'CS701')

    div0 = divisions[0]
    div1 = divisions[1] if len(divisions) > 1 else divisions[0]
    div0_batches = (div_docs[0].get('batches') or []) if div_docs else ['A1', 'A2']
    div1_batches = (div_docs[1].get('batches') or []) if len(div_docs) > 1 else div0_batches
    return {
        'filename_base': 'Faculty_Teaching_Allocation',
        'sheet_name': 'Teaching Allocations',
        'headers': ['faculty_id', 'semester', 'division', 'subject_code', 'type', 'batch'],
        'comments': {
            'faculty_id': 'Mandatory. Existing faculty_id from Users / Faculty Directory.',
            'semester': 'Mandatory. Active semesters 3 through 8 only.',
            'division': f'Mandatory. Active division ({", ".join(divisions)}).',
            'subject_code': 'Mandatory. Subject code configured for selected semester.',
            'type': 'Mandatory. Theory, Practical, or Tutorial.',
            'batch': f'Required when Practical/Tutorial specifies a lab batch ({", ".join(batches)}).',
        },
        'widths': [16, 12, 12, 16, 14, 12],
        'text_cols': [1, 2, 3, 4, 6],
        'dropdowns': {
            2: ('Semesters', sems),
            3: ('Divisions', divisions),
            4: ('Subjects', subject_codes),
            5: ('TeachingTypes', teaching_types),
            6: ('Batches', batches),
        },
        'samples': [
            ['AT000001', '3', div0, c3, 'Theory', ''],
            ['AT000001', '3', div1, c3, 'Theory', ''],
            ['AT000002', '4', div1, c4, 'Practical', div1_batches[0] if div1_batches else 'B1'],
            ['AT000002', '4', div1, c4, 'Practical', div1_batches[1] if len(div1_batches) > 1 else (div1_batches[0] if div1_batches else 'B2')],
            ['AT000003', '5', div0, c5, 'Theory', ''],
            ['AT000004', '6', div1, c6, 'Theory', ''],
            ['AT000005', '7', div0, c7, 'Practical', div0_batches[0] if div0_batches else 'A1'],
        ],
        'instructions': [
            ['Sheet Purpose', 'Bulk teaching allocations across Semesters 3–8 in "Teaching Allocations".'],
            ['Multi-Row Faculty', 'One Faculty ID may span multiple rows for different subjects, divisions, or practical batches.'],
            ['Subject Validation', 'Every subject_code is verified against its semester and academic session in MongoDB.'],
        ],
    }


def build_smart_template(import_type: str, db, *, fmt: str = 'xlsx', filled: bool = False) -> tuple[bytes, str, str]:
    """Generate dynamic .xlsx (styled multi-sheet with dropdown validation) or .csv template."""
    spec = _template_spec(import_type, db)
    ext = 'csv' if fmt == 'csv' else 'xlsx'
    suffix = '_Sample' if filled else ''
    filename = f"{spec['filename_base']}{suffix}.{ext}"
    headers: list[str] = spec['headers']

    if fmt == 'csv':
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(headers)
        if filled:
            for row in spec['samples']:
                writer.writerow([str(c) for c in row])
        return buf.getvalue().encode('utf-8-sig'), filename, 'text/csv; charset=utf-8'

    wb = Workbook()
    ws = wb.active
    ws.title = spec['sheet_name'][:31]

    header_fill = PatternFill('solid', fgColor='1E3A8A')
    header_font = Font(bold=True, color='FFFFFF', size=11)
    sample_fill = PatternFill('solid', fgColor='EFF6FF')

    ws.append(headers)
    for col_idx, h in enumerate(headers, start=1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal='left', vertical='center')
        note = spec['comments'].get(h)
        if note:
            cell.comment = Comment(note, 'CSE-PORTAL')
        ws.column_dimensions[get_column_letter(col_idx)].width = spec['widths'][col_idx - 1]

    ws.freeze_panes = 'A2'
    max_data_row = 250
    ws.auto_filter.ref = f'A1:{get_column_letter(len(headers))}{max_data_row}'

    if filled:
        for row in spec['samples']:
            ws.append([str(c) for c in row])

    # Pre-format ID, phone, and roll_number columns strictly as Text (@) to preserve leading zeros
    for r_idx in range(2, max_data_row + 1):
        for col_idx in spec['text_cols']:
            c = ws.cell(row=r_idx, column=col_idx)
            c.number_format = '@'

    # Hidden _Lists sheet for dynamic Excel dropdown DataValidation
    lists_ws = wb.create_sheet('_Lists')
    lists_ws.sheet_state = 'hidden'
    dropdown_col_idx = 1
    for target_col, (list_name, values) in spec['dropdowns'].items():
        if not values:
            continue
        col_letter = get_column_letter(dropdown_col_idx)
        lists_ws.cell(row=1, column=dropdown_col_idx, value=list_name)
        for v_idx, v in enumerate(values, start=2):
            lists_ws.cell(row=v_idx, column=dropdown_col_idx, value=str(v)).number_format = '@'
        end_row = len(values) + 1
        dv = DataValidation(
            type='list',
            formula1=f"='_Lists'!${col_letter}$2:${col_letter}${end_row}",
            allow_blank=True,
        )
        target_letter = get_column_letter(target_col)
        dv.add(f'{target_letter}2:{target_letter}{max_data_row}')
        ws.add_data_validation(dv)
        dropdown_col_idx += 1

    # Dedicated Sample Data Sheet (reference examples; never imported when blank tab is used)
    sample_ws = wb.create_sheet('Sample Data')
    sample_ws.append(headers)
    for col_idx in range(1, len(headers) + 1):
        sc = sample_ws.cell(row=1, column=col_idx)
        sc.fill = header_fill
        sc.font = header_font
        sample_ws.column_dimensions[get_column_letter(col_idx)].width = spec['widths'][col_idx - 1]
    for row in spec['samples']:
        sample_ws.append([str(c) for c in row])
    for r_idx in range(2, len(spec['samples']) + 2):
        for col_idx in range(1, len(headers) + 1):
            c = sample_ws.cell(row=r_idx, column=col_idx)
            c.fill = sample_fill
            c.number_format = '@'

    # Dedicated Instructions Sheet
    inst_ws = wb.create_sheet('Instructions')
    inst_ws.append(['Rule / Section', 'Description'])
    inst_ws.cell(row=1, column=1).fill = header_fill
    inst_ws.cell(row=1, column=1).font = header_font
    inst_ws.cell(row=1, column=2).fill = header_fill
    inst_ws.cell(row=1, column=2).font = header_font
    for row in spec['instructions']:
        inst_ws.append(row)
    inst_ws.column_dimensions['A'].width = 24
    inst_ws.column_dimensions['B'].width = 96

    out = io.BytesIO()
    wb.save(out)
    return (
        out.getvalue(),
        filename,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
