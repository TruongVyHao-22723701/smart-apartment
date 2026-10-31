"""NT-A2: chỉ đọc fixture và ma trận để đối chiếu; không import/sửa Policy."""

import argparse
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
ROLES = {
    'RES': 'RESIDENT',
    'HC': 'ADMIN_CSKH',
    'BQL': 'BQL_HEAD',
    'KT': 'ACCOUNTANT',
    'TQ': 'TREASURER',
    'KY': 'TECH',
    'BV': 'GUARD',
    'QT': 'SYSADMIN',
    'BQT': 'BQT_REP',
}
SCOPES = {'project', 'building', 'other-building', 'unit', 'other-unit'}


def read_json(path):
    return json.loads(path.read_text(encoding='utf-8'))


def compare(fixtures, matrix_path):
    grants = {}
    project_only = {}
    for scope, by_role in read_json(matrix_path)['A']:
        for abbr, actions in by_role.items():
            role = ROLES[abbr]
            for action in actions:
                grants.setdefault(action, set()).add(role)
                is_project = scope.strip() == 'project'
                if action in project_only and project_only[action] != is_project:
                    raise ValueError(f'Action có hai phạm vi: {action}')
                project_only[action] = is_project

    seen = set()
    rows = 0
    errors = []
    differences = []
    scenarios = {}
    for path in sorted(fixtures.rglob('*.json')):
        data = read_json(path)
        if not isinstance(data, list):
            errors.append(f'{path}: cần mảng JSON')
            continue
        for index, row in enumerate(data):
            rows += 1
            where = f'{path.name}#{index}'
            if not isinstance(row, dict):
                errors.append(f'{where}: dòng phải là object')
                continue
            role, action, scope, expected = (row.get(k) for k in ('role', 'action', 'scope', 'expected'))
            if (role not in ROLES.values() or not isinstance(action, str)
                    or scope not in SCOPES or expected not in {'allow', 'deny'}
                    or not isinstance(row.get('note'), str) or not row['note'].strip()
                    or ('status' in row and row['status'] not in (403, 404))):
                errors.append(f'{where}: vai trò/phạm vi/kỳ vọng/nguồn/status không hợp lệ')
                continue
            if action not in grants:
                errors.append(f'{where}: action lạ {action}')
                continue
            scenario = (role, action, scope)
            outcome = (expected, row.get('status'))
            if scenario in scenarios and scenarios[scenario] != outcome:
                errors.append(f'{where}: kỳ vọng xung đột cho {scenario}')
            scenarios[scenario] = outcome
            # api-contract §3: thiếu action trong phạm vi = 403; sai tòa/căn = 404.
            # Ca building của action project giữ PROPOSAL L6-10 (nguồn trong note).
            if expected == 'deny':
                expected_status = 404 if scope in {'other-building', 'other-unit'} else 403
                if row.get('status') != expected_status:
                    errors.append(f'{where}: deny cần status {expected_status}, nhận {row.get("status")}')
            elif 'status' in row:
                errors.append(f'{where}: allow không được có status từ chối')
            # Ca ngoài phạm vi là ca bổ sung, không được che mất cặp chuẩn còn thiếu.
            if scope in {'project', 'building', 'unit'}:
                seen.add((role, action))
            permitted = role in grants[action]
            if scope in {'other-building', 'other-unit'}:
                permitted = False  # vai B1 / quan hệ U1, tài nguyên ở B2 / U2
            if project_only[action] and scope != 'project':
                permitted = False
            matrix_expected = 'allow' if permitted else 'deny'
            if expected != matrix_expected:
                differences.append((role, action, scope, expected, matrix_expected, row['note']))

    missing = {(role, action) for role in ROLES.values() for action in grants} - seen
    print(f'Action: {len(grants)}; vai trò: {len(ROLES)}; cặp chuẩn: {len(seen)}/{len(grants) * len(ROLES)}; dòng: {rows}')
    print('Vai trò không có action trong A được coi là deny; ca ngoài phạm vi theo security §3/§5.')
    for role, action in sorted(missing):
        print(f'THIẾU | {role} | {action}')
    for error in errors:
        print(f'LỖI | {error}')
    print('| Vai trò | Action | Scope | Fixture | Ma trận + phạm vi | Nguồn fixture |')
    print('|---|---|---|---|---|---|')
    for difference in sorted(differences):
        print('| ' + ' | '.join(difference) + ' |')
    print(f'Khác nhau: {len(differences)}; thiếu: {len(missing)}; lỗi: {len(errors)}')
    return 1 if missing or errors or differences else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fixtures', type=Path, default=ROOT / 'tests/authz/fixtures')
    parser.add_argument('--matrix', type=Path, default=ROOT / 'docs/design/permission-matrix.json')
    args = parser.parse_args()
    try:
        return compare(args.fixtures, args.matrix)
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(f'LỖI | {error}')
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
