// Evaluates the cases in argv[2] (JSON) with the real TypeScript rules and prints the results as JSON.
// Needs Node >= 22.18 (runs .ts directly). Used by check_rules_parity.py.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const rulesPath = resolve(process.argv[3]);
const { evaluatePoint, lossPct, baselineFlag } = await import(pathToFileURL(rulesPath).href);
const cases = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const cfg = { minPeriods: 6, windowPeriods: 12, zeroPeriods: 2, jumpFactor: 3.0, zscore: 3.0, lossPct: 20 };
const out = cases.points.map((c) => ({
  fired: evaluatePoint(c.history, c.current, cfg),
  baseline: baselineFlag(c.history, c.current),
}));
const loss = cases.loss.map((c) => lossPct(c));
process.stdout.write(JSON.stringify({ out, loss }));
