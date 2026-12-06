// Export the repo's DS-6 (A1) train/test sets to ml/dataset/ds6_*.jsonl. Run: npx tsx ml/export_ds6.mts
import { writeFileSync } from 'node:fs';
import { DS6_TRAIN, DS6_TEST } from '../apps/api/src/modules/ai/a1/ds6.ts';

const dump = (name: string, rows: readonly { text: string; category: string; priority: string; urgent: boolean }[]) =>
  writeFileSync(
    new URL(`./dataset/${name}.jsonl`, import.meta.url),
    rows
      .map((r) => JSON.stringify({ text: r.text, category: r.category, high: r.priority === 'high', urgent: r.urgent, src: 'ds6' }))
      .join('\n') + '\n',
  );
dump('ds6_train', DS6_TRAIN);
dump('ds6_test', DS6_TEST);
console.log(DS6_TRAIN.length, DS6_TEST.length);
