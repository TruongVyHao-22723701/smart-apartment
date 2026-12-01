# Remap test line citations in the RC matrix after test files moved: run from a worktree root.
# usage: python remap.py [base-ref]   (base = ref whose test files the matrix currently cites)
import re, subprocess, sys, difflib, os
base = sys.argv[1] if len(sys.argv) > 1 else 'origin/main'
M = 'docs/reports/fr-test-matrix-v0.1.md'
roots = {'A': 'apps/api/test', 'W': 'apps/web/src/features'}
s = open(M, encoding='utf-8', newline='').read()
cache = {}
def mapping(path):
    if path not in cache:
        old = subprocess.run(['git', 'show', f'{base}:{path}'], capture_output=True)
        if old.returncode or not os.path.exists(path):
            cache[path] = None
        else:
            a = old.stdout.decode('utf-8').splitlines()
            b = open(path, encoding='utf-8').read().splitlines()
            m = {}
            for i, j, n in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks():
                for k in range(n):
                    m[i + k + 1] = j + k + 1
            cache[path] = m
    return cache[path]
changed = []
def rep(g):
    k, f, n = g.group(1), g.group(2), int(g.group(3))
    m = mapping(f'{roots[k]}/{f}')
    if m is None: return g.group(0)
    if n not in m:
        print('UNMAPPED', g.group(0)); return g.group(0)
    if m[n] != n: changed.append((g.group(0), m[n]))
    return f'`{k}/{f}:{m[n]}`'
s = re.sub(r'`([AW])/([^`:]+):(\d+)`', rep, s)
open(M, 'w', encoding='utf-8', newline='').write(s)
for c in changed: print(c[0], '->', c[1])
print(len(changed), 'citations moved')
