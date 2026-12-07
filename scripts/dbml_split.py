"""Tách smart-apartment.dbml thành các hình theo module (dẫn xuất, không sửa tay).
Chạy: python scripts/dbml_split.py   -> docs/design/dbml/views/*.dbml
Bảng ngoài hình (đích của khóa ngoại đi ra) xuất hiện dạng tham chiếu (khóa chính + cột nối); bỏ qua quan hệ tới user_account, file_object."""
import re, pathlib
SRC = pathlib.Path('docs/design/dbml/smart-apartment.dbml')
OUT = pathlib.Path('docs/design/dbml/views'); OUT.mkdir(exist_ok=True)
SKIP = {'user_account', 'file_object'}
VIEWS = {
 'v1-space-people-iam': ['space', 'people', 'iam', 'vehicle'],
 'v2-config-metering-fee': ['config', 'metering', 'fee'],
 'v3-payment': ['payment'],
 'v4-ticket-maintenance': ['ticket', 'maintenance'],
 'v5-access-notify-amenity': ['access', 'notify', 'amenity'],
 'v6-ai-sim-platform': ['ai', 'platform', 'files', 'analytics'],  # nhóm sim đã bỏ (S20 cắt, D-117); giữ tên tệp
}
lines = SRC.read_text(encoding='utf8').split('\n')
tables, enums, i = {}, {}, 0
while i < len(lines):
    m = re.match(r'(Table|Enum) (\w+)', lines[i])
    if m:
        j = i
        while lines[j] != '}': j += 1
        (tables if m.group(1) == 'Table' else enums)[m.group(2)] = lines[i:j + 1]
        i = j
    i += 1
# cột có thể là một tên hoặc khóa ghép "(unit_id, building_id)"
refs = [re.match(r'Ref: (\w+)\.(\([^)]*\)|\w+) ([<>-]) (\w+)\.(\([^)]*\)|\w+)', l).groups() for l in lines if l.startswith('Ref:')]
groups = {}
for m in re.finditer(r'^TableGroup (\w+) \{\n(.*?)\n\}', '\n'.join(lines), re.M | re.S):
    groups[m.group(1)] = m.group(2).split()
head = [l for l in lines if l.startswith('Project')][0:0]
for name, gs in VIEWS.items():
    inview = [t for g in gs for t in groups[g]]
    rs = [r for r in refs if (r[0] in inview or r[3] in inview) and not ({r[0], r[3]} & SKIP) or
          (r[0] in inview and r[3] in inview)]
    rs = [r for r in rs if r[0] in inview]  # chỉ quan hệ đi ra; tránh kéo bảng hình khác vào
    rs = [r for r in rs if not ({r[0], r[3]} & SKIP - set(inview))]
    stubs = {}
    for a, ac, op, b, bc in rs:
        for t, c in ((a, ac), (b, bc)):
            if t not in inview: stubs.setdefault(t, set()).update(re.findall(r'\w+', c))
    out = [f'// Hình {name} - SINH TỰ ĐỘNG từ smart-apartment.dbml bằng scripts/dbml_split.py. Không sửa tay.', '']
    body = []
    for t in inview: body += tables[t] + ['']
    for t, cs in stubs.items():
        cols = ['id'] + sorted(c for c in cs if c != 'id')
        body += [f'Table {t} [headercolor: #888888] {{'] + [f'  {c} bigint' + (' [pk]' if c == 'id' else '') for c in cols] + ["  Note: 'tham chiếu - bảng thuộc hình khác'", '}', '']
    txt = '\n'.join(body)
    used = [e for e in enums if re.search(r'\b%s\b' % e, txt.replace('Enum ' + e, ''))]
    for e in used: out += enums[e] + ['']
    out += body
    out += [f'Ref: {a}.{ac} {op} {b}.{bc}' for a, ac, op, b, bc in rs] + ['']
    out.append('TableGroup %s {' % name.split('-', 1)[1].replace('-', '_'))
    out += ['  ' + t for t in inview] + ['}']
    (OUT / f'{name}.dbml').write_text('\n'.join(out) + '\n', encoding='utf8', newline='\n')
    print(name, len(inview), 'bảng,', len(stubs), 'tham chiếu,', len(rs), 'quan hệ')
