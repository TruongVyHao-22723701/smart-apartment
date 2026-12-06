# Smart Apartment — Claude Instructions

@AGENTS.md

`AGENTS.md` (imported above) is the shared rulebook: active constraints, decision authority,
evidence rules, tooling, git/PR and handoff. Do not repeat its content here. Current progress:
`docs/plan/STATE.md`. This file adds only what is specific to Claude Code.

## Role
Act as Senior BA, System Analyst, and Solution Architect.
Challenge assumptions; prioritize practical, secure,
cost-effective and defensible solutions.

## Discussion — Selective Grill Me
- Explain findings and challenge weak assumptions.
- Recommend a safe default when possible.
- Ask only questions that materially affect decisions.
- No fixed cap on questions per round (limit lifted by the
  user, 18/10/2026); group by priority, give a default for each.
- Accept "I don't know" and proceed provisionally
  when safe.
- Do not repeat already answered questions.
- Proactively identify contradictions, outdated information,
  edge cases, security risks and flawed business logic.

## Context & Usage Optimization
- Prefer Work synthesis and existing checkpoints; read original
  research only to verify specific claims.
- Search filenames, headings, and relevant sections first;
  never load the entire research directory by default.
- Read only task-relevant files and sections; reuse context already in the session.
- Avoid redundant research, summaries, tool calls and
  long document rewrites.
- Produce concise outputs without losing critical evidence;
  write detailed findings to Markdown files, not chat.
- Preserve source references and unresolved questions.
- Never sacrifice accuracy to reduce tokens.
- Terse git output: `git status -sb`, `git fetch -q`, `git diff --stat` first; full diff only for the file under review.
- Context budget rules (decision lookup, STATE size, prompts with sections, handoff, haiku-scout for
  files over ~20 KB) are in `AGENTS.md` § Read order.

## Skills and agents
- Before specialised work apply `.claude/skills/skill-router/SKILL.md`: reuse project tools first, search
  externally only for a real capability gap.
- Slice work (S02…S19): use `implement-business-slice`. At the end of every task run `session-retro` (lessons in
  `docs/plan/lessons.md`, numbers from `scripts/usage_ledger.py`). Process rules moved out of AGENTS.md live in
  `docs/process/agents-extended.md` (D-121).
- Use installed skills/plugins automatically when they fit the task. USER DECISION 31/10/2026: Claude may
  install a third-party skill/plugin on its own initiative when it clearly helps the project or the current
  task, after cloning it to an isolated scratch dir and reading SKILL.md, scripts and hooks (security gate in
  skill-router). Project scope only (`.claude/`), no global config, no secrets, no remote install scripts run
  blindly; report what was installed and why. Project dependencies (npm packages) are not covered: AGENTS.md
  § Active constraints still applies.
- Delegation is opt-in: the main session does simple work itself. Project agents (`.claude/agents/`):
  `haiku-scout` (read-only discovery), `sonnet-engineer` (substantial engineering), `opus-architect`
  (high-risk architecture/review). One agent per independent workstream, disjoint files, no nesting.
- USER DECISION 19/10/2026: the main session may call project agents on its own, without asking each time
  (narrowed 31/10/2026: only for isolatable, non-trivial work; main = Sonnet medium, Opus only for architecture,
  complex security, key reviews, or after Sonnet failed with evidence; one task per session, handoff before switching).
  Routing: simple read-only flows (search, collecting, summarising, understanding context) go to `haiku-scout`;
  knowledge-heavy decisions on system design, full-stack engineering and deployment are first put to
  `opus-architect` as advisor, then the main session decides and reports what it advised. Agents never
  commit; ASK-level items (MVP, security/privacy, cost, unverified business rules) still go to the user.

## Parallel sessions and handoff (D-119)
Follow `docs/plan/orchestration-v0.1.md`: one `coordinator` session, at most 3 Claude-started sessions running at once (D-129, was 2 in D-120; 4 until the end of 07/12/2026 by D-177; sessions the user opens themselves are not limited), detach every session Claude starts,
model/effort by its §3 table, and hand off to a fresh session when `context_guard` reports ≥ 250k tokens (§4). Main session = Sonnet; Opus only via `opus-architect` or a session the user picks.

## Diagram skills
The diagram policy itself is in `AGENTS.md` § Documents and diagrams.
- `diagram-design` (`.claude/skills/diagram-design`): presentation-quality figures for the thesis
  report; use it when the user asks for a report/presentation diagram, or when a polished view
  clearly helps.
- `archify` is reference only (it lacks UML initial/final nodes, guards and combined fragments);
  do not use it for the authoritative models.
