// npm run backup / restore:check — runs the POSIX scripts from a dev machine (Windows needs Git Bash).
// Node built-ins only. Usage: node ops/backup/run.mjs <backup|restore-check|restore|status> [args]
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SCRIPTS = new Set(['backup', 'restore-check', 'restore', 'status']);
const [name, ...args] = process.argv.slice(2);
if (!SCRIPTS.has(name ?? '')) {
  console.error(`usage: node ops/backup/run.mjs <${[...SCRIPTS].join('|')}> [args]`);
  process.exit(2);
}

function findSh() {
  if (process.platform !== 'win32') return 'sh';
  const roots = [
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.LOCALAPPDATA && `${process.env.LOCALAPPDATA}\\Programs`,
  ];
  for (const root of roots.filter(Boolean)) {
    const candidate = `${root}\\Git\\bin\\sh.exe`;
    if (existsSync(candidate)) return candidate;
  }
  return 'sh';
}

const script = fileURLToPath(new URL(`./${name}.sh`, import.meta.url));
const result = spawnSync(findSh(), [script, ...args], { stdio: 'inherit' });
if (result.error) {
  console.error(
    `cannot run sh: ${result.error.message}. Install Git for Windows (Git Bash) or use WSL.`,
  );
  process.exit(2);
}
process.exit(result.status ?? 1);
