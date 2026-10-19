## What and why
<!-- One or two sentences. Link the task (TASK-xxx) and decision ids (D-xxx) it relies on. -->

## Checklist
- [ ] No secrets, `.env`, real personal data or third-party bulk files
- [ ] Does not change anything APPROVED (or the user approved the change)
- [ ] Decisions/assumptions recorded via `decision-log-keeper` (`declog.py check` = 0 errors)
- [ ] `trace_lint.py docs` shows 0 ERROR (for document changes)
- [ ] D-022 respected (no PII or images sent to external AI)
- [ ] Nothing from TASK-007 started unless the user asked

## Open questions for the reviewer
