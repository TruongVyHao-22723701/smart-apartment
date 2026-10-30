## What and why
<!-- One or two sentences. Link the task (TASK-xxx), FR/SC ids and decision ids (D-xxx) it relies on. -->

## Tried and dropped
<!-- Approaches tried and why they were dropped, so the next agent does not retry them. "None" is fine. -->

## Constraint delta
<!-- "none", or each change to AGENTS.md § Active constraints with its D-xxx entry (same PR). -->
none

## Validation
<!-- Each check as PASS / FAIL / NOT RUN / N/A, with the command (e.g. scripts/check.ps1). -->

## Next / open questions
<!-- What the next agent or reviewer should do first; questions that need the user. -->

## Checklist
- [ ] No secrets, `.env`, real personal data or third-party bulk files
- [ ] Does not change anything APPROVED (or the user approved the change)
- [ ] Decisions/assumptions recorded via `decision-log-keeper` (`declog.py check` = 0 errors)
- [ ] `trace_lint.py docs` shows 0 ERROR (for document changes)
- [ ] D-022 respected (no PII or images sent to external AI)
- [ ] No application code, Dockerfiles or pipelines unless the user asked
