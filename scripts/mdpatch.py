#!/usr/bin/env python3
"""Atomic Markdown patcher driven by a JSON spec (avoids shell-quoting problems).

Usage:  python scripts/mdpatch.py FILE SPEC.json [--dry-run]

SPEC.json = list of operations applied in order, all-or-nothing (nothing is written if any fails):
  {"op": "replace",      "old": "exact text", "new": "text"}            # old must occur exactly once
  {"op": "replace_line", "prefix": "| ADR-P02 |", "new": "full line"}   # exactly one line starts with prefix
  {"op": "insert_after", "prefix": "| F-25 |", "new": "line(s)"}        # after the single line starting with prefix
  {"op": "insert_before","heading": "## 12. ", "new": "text"}           # before the single line starting with heading
  {"op": "append",       "new": "text"}                                 # end of file
"""
import io
import json
import re
import sys


def lines_matching(text, prefix):
    return list(re.finditer(r'^' + re.escape(prefix) + r'.*(\n|$)', text, re.M))


def apply(text, op):
    kind = op['op']
    new = op.get('new', '')
    if kind == 'replace':
        n = text.count(op['old'])
        if n != 1:
            raise ValueError('replace: "%s" found %d times (need 1)' % (op['old'][:60], n))
        return text.replace(op['old'], new)
    if kind in ('replace_line', 'insert_after', 'insert_before'):
        key = op.get('prefix') or op.get('heading')
        m = lines_matching(text, key)
        if len(m) != 1:
            raise ValueError('%s: prefix "%s" matches %d lines (need 1)' % (kind, key[:60], len(m)))
        m = m[0]
        if kind == 'replace_line':
            return text[:m.start()] + new.rstrip('\n') + '\n' + text[m.end():]
        if kind == 'insert_after':
            end = m.end() if m.group(0).endswith('\n') else m.end()
            sep = '' if m.group(0).endswith('\n') else '\n'
            return text[:end] + sep + new.rstrip('\n') + '\n' + text[end:]
        return text[:m.start()] + new.rstrip('\n') + '\n' + text[m.start():]
    if kind == 'append':
        return text.rstrip('\n') + '\n' + new.rstrip('\n') + '\n'
    raise ValueError('unknown op: %s' % kind)


def main(argv):
    if len(argv) < 3:
        print(__doc__)
        return 2
    path, spec_path = argv[1], argv[2]
    dry = '--dry-run' in argv
    with io.open(path, encoding='utf-8', newline='') as f:
        text = f.read()
    crlf = '\r\n' in text
    text = text.replace('\r\n', '\n')
    with io.open(spec_path, encoding='utf-8') as f:
        ops = json.load(f)
    for i, op in enumerate(ops, 1):
        try:
            text = apply(text, op)
        except (KeyError, ValueError) as e:
            print('FAILED at op %d: %s (nothing written)' % (i, e))
            return 1
    if dry:
        print('OK (dry run): %d ops would apply to %s' % (len(ops), path))
        return 0
    with io.open(path, 'w', encoding='utf-8', newline='') as f:
        f.write(text.replace('\n', '\r\n') if crlf else text)
    print('OK: %d ops applied to %s' % (len(ops), path))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
