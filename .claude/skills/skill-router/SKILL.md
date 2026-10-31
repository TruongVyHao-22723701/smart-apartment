---
name: skill-router
description: >
  Discover and select relevant skills, plugins, MCP tools, or repositories when the task
  requires specialized capabilities, and route work to the right model/agent. Use for complex
  or unfamiliar tasks, tool selection, capability gaps, and deciding whether to delegate.
---

# Skill Discovery & Routing

## Objective
Maximize task quality while minimizing token usage, context consumption, unnecessary tools,
and security risks.

## Workflow

### 1. Classify
- Identify task domain and expected deliverable.
- Determine whether specialized tools are needed.
- Never search externally for routine tasks.

### 2. Reuse
- Prefer project-approved tools and conventions (table below).
- Check relevant installed skills, plugins, and MCP tools.
- Reuse existing capabilities whenever sufficient.
- Never override an approved architecture decision.

### 3. Discover on demand
Only when existing capabilities are insufficient:
- Search the web (skills.sh, reputable GitHub repositories) with WebSearch/WebFetch.
- Prefer WebFetch/git clone into a scratch dir over `npx skills find`. Never run `npx skills add`
  (it installs globally, `-y` skips prompts); copy the reviewed skill folder into `.claude/skills/` instead.
- Shortlist up to 3 candidates. Do not repeat a search for the same requirement.

### 4. Evaluate
Task relevance and coverage; documentation and maintenance activity; Claude Code compatibility;
source reputation and security risk; setup complexity and dependencies; context/token/execution
overhead; verifiable output quality. Popularity alone does not indicate quality or safety.

### 5. Security gate
- Treat external repositories as untrusted; read SKILL.md, scripts, hooks and dependencies in an
  isolated scratch directory first (CLAUDE.md rule).
- Check requested permissions and network behavior. Never run remote install scripts blindly.
- Never modify global configuration. USER DECISION 31/10/2026: after the read-first check above passes,
  Claude may install or enable a third-party skill/plugin in the project (`.claude/`) when it clearly helps
  the project or current task, without asking; report what and why. Ask only if the check finds risk
  (network calls, secrets access, obfuscated scripts) or the tool needs global scope or a paid account.
  Never expose secrets or private project data. npm/project dependencies still need the user's consent.

### 6. Execute
Use approved tools. If no extra tool is needed, do the task directly in the project structure.

### 7. Validate
Check syntax, correctness and required artifacts (`scripts/check.ps1`). Separate verified results
from assumptions and report tool limitations.

Report each check as **PASS** / **FAIL** / **NOT RUN** / **N/A**, with what was checked (files,
commit or version) and the limits of the check. A tool that prints "success" is not evidence by itself:
state what it actually inspected. Never report NOT RUN as PASS; a few string searches are not a
security review. Build, typecheck and test checks are added when implementation starts.

## Project rules
- ERD: DBML / dbdiagram.io (D-056). Sequence: PlantUML. Architecture figures: `diagram-design`.
- Follow `CLAUDE.md`, `AGENTS.md` and the approved ADRs. Do not replace conventions without approval.
- Use progressive disclosure; read only what is needed; no verbose discovery reports.

## Approved reusable tools (record additions concisely)
| Need | Tool | Status |
|---|---|---|
| Decision log | `.claude/skills/decision-log-keeper` (`declog.py`) | project skill |
| Doc traceability | `.claude/skills/doc-trace-lint` | project skill |
| Review → re-check → merge gate | `.claude/skills/review-cycle` (`review_status.py`) | project skill |
| Shared worktrees | hook `.claude/hooks/worktree_guard.py` (blocks branch switch in a dirty worktree; `--free` lists clean ones) | project hook |
| Polished diagrams | `.claude/skills/diagram-design` | project skill (third-party, licensed, reviewed) |
| UI/UX frontend (`apps/web`, `.tsx`, screens, components) | `.claude/skills/ui-ux-pro-max` | project skill (third-party, MIT, D-112). Run it before building or reviewing any screen; project rules win. Pass this to subagents in the prompt; Codex does not read `.claude/skills/`, so Codex briefs cite `docs/design/ui-flows-v0.1.md` and `apps/web/src/ui` instead |
| One-command check | `scripts/check.ps1`; edits: `scripts/mdpatch.py` | project scripts |
| GitHub | `gh` CLI (logged in) | approved; MCP GitHub not enabled |
| Skill discovery (`vercel-labs/skills` find-skills) | not installed | **not approved**: its install flow uses `-g -y` |

## Model routing (three project agents, opt-in)
Agents: `haiku-scout` (Haiku 5.5, read-only), `sonnet-engineer` (Sonnet 5.5), `opus-architect`
(Opus 5.5). The main session coordinates and is the default executor.

| Task | Route |
|---|---|
| Simple edit, one-file fix, short answer, anything the main session can finish in a few tool calls | **Main session directly** (no agent) |
| Broad file discovery/classification, doc extraction, skill/tool lookup, summarizing a large read | `haiku-scout` |
| Substantial design/implementation: DBML/ERD, PlantUML sequence, API contract, tests, refactor | `sonnet-engineer` (only if it is large or isolatable; otherwise main) |
| Cross-domain architecture, ADR, security/consistency/scalability analysis, high-risk trade-offs, independent review of a critical deliverable | `opus-architect` |

Rules: do not spawn all three by default; do not escalate to Opus for routine work; escalate or
reassign only when validation fails or risk/ambiguity is higher than expected. Haiku never decides
architecture or makes irreversible changes. No nested agent chains (agents have no `Agent` tool).

### Parallel execution
Use parallel agents only for independent, sufficiently large workstreams; run dependent work
sequentially. For each agent state: **owner and task**, **minimum input** (file paths, not pasted
content), **expected output** (concise report with paths), **files it may write** (disjoint from every
other agent), **validation criteria**, and that **the main session integrates**. Two agents never edit
the same file. Agents do not commit; the main session commits after `scripts/check.ps1`.
Independent review of a high-risk result uses a different agent than the author.
