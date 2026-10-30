// Placeholder for a root command whose real implementation lands in a later L0A task.
const task = process.argv[2] ?? 'a later task';
console.error(`Chưa có: lệnh này được thêm ở ${task} (docs/handoff/codex/slice-00-l0a.md §3.2).`);
process.exit(1);
