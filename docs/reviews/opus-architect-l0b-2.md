# Review — T08-L0B-2 lập lịch theo slot (Claude / opus-architect, 31/10/2026)

**Scope:** PR #68. `apps/api/src/platform/jobs/job-scheduler.ts`, `job-worker.ts`, `jobs.module.ts`,
`apps/api/src/main.ts` (phần khởi động), `apps/api/test/platform/jobs/job-scheduler.test.ts`; ngữ cảnh
`pg-job-queue.ts`, `cron-slot.ts`, `clock/clock.ts`, `db/db.module.ts`, `platform.module.ts`, `app.module.ts`,
`test/platform/jobs/job-queue.test.ts`; vòng đời đóng của `@nestjs/core` 12.1.3 trong `node_modules`.
Đối chiếu brief `docs/handoff/codex/slice-01-l0b.md` §3, §4.2, §6 (T08-L0B-2), `docs/design/sequence-detailed-v0.1.md` §3
và dòng SEQ-F5 (§4), `docs/poc/poc-results-v0.1.md` (L4-18).
**Branch + commit SHA reviewed:** `claude/l0b-2-scheduler@d7f76bb`.
**Not reviewed:** không tự chạy `typecheck`/`lint`/`build`/`npm test` toàn bộ (dựa vào phần Validation của PR, SOURCE CLAIM);
không xét HTTP server đóng sau pool (có từ trước, ngoài PR).
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

**Đã kiểm (FACT, 31/10/2026):**
- `npx vitest run test/platform/jobs` trong worktree: 2 tệp, 33/33 PASS; có `TimeoutOverflowWarning: 10512000000 does not fit into a 32-bit signed integer` (xem L2-02).
- Probe tạm (tệp test tạm trong worktree, đã xóa ngay sau khi chạy, không commit): tắt `onModuleDestroy` của `JobWorker`/`JobScheduler`
  rồi dựng đúng kịch bản test tắt ứng dụng (1 job, handler 300 ms) ⇒ job vẫn `done`. Với 2 job cùng lô:
  không hook ⇒ `done,running`; có hook ⇒ `done,done` (close 641 ms). Thứ tự gọi khi `app.close()`: `worker > scheduler > pool.end`.
- SEQ-F5 (đúng ngữ nghĩa): slot = `cronSlot(now − offset)` theo `Asia/Ho_Chi_Minh`; `dedupe_key = cron:<kind>:<slot>` (≤ 72 ký tự < 150);
  `ON CONFLICT DO NOTHING` cho tick trùng/tiến trình thứ hai/slot `done`; chỉ tính slot hiện tại nên chỉ bù slot cuối; offset 02:00 đổi
  ngày đúng lúc 02:00. Năm test nghiệm thu khớp bảng trong PR.
- Phạm vi: diff chỉ 5 tệp (`platform/jobs/**`, `main.ts` phần khởi động, test); không đổi `package.json`/lockfile; không thêm gói (brief §4.2).
- Log không PII: chỉ `kind` (hằng trong mã), `slot` (nhãn giờ) và `safeError` (tên lớp + mã lỗi).
- L4-18: `main.ts` khởi động worker khi **chưa có handler** ⇒ `runOnce` trả 0, không mở giao dịch; scheduler rỗng không chạm DB;
  reaper 1 giao dịch (2 `UPDATE`) mỗi 15 s; heartbeat chỉ chạy khi có job (lease mặc định 60 s ⇒ 20 s/job). Kết luận: **chưa cần pool riêng**
  ở L0B-2, không phải điểm dừng-hỏi. Xem lại khi đăng ký handler dài đầu tiên hoặc ở `S06-4` như bàn giao.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| L2-01 | Medium | `apps/api/test/platform/jobs/job-scheduler.test.ts:173-212` | Test "closing the app stops the worker and the scheduler cleanly" không chứng minh nghiệm thu "dừng ứng dụng ⇒ worker dừng sạch". Với 1 job đang chạy, `pool.end()` của `pg` chờ client đang mượn nên job vẫn `done` dù không có hook; khẳng định "job đến hạn vẫn `queued`" cũng đạt khi không có hook vì pool đã đóng làm `claim` lỗi. Test sẽ không bắt được hồi quy nếu bỏ `onModuleDestroy` hoặc đảo thứ tự hủy. | FACT: probe tắt hai hook ⇒ kịch bản 1 job vẫn `done`. FACT: 2 job cùng lô, không hook ⇒ job thứ hai `running` (treo tới hết lease); có hook ⇒ cả hai `done`. Mã hiện tại đúng; chỉ bằng chứng thiếu. | Đổi test sang 2 job cùng lô (`batch ≥ 2`, handler chờ) và khẳng định cả hai `done` sau `close()`; thêm khẳng định thứ tự (bọc `onModuleDestroy` và `PG_POOL.end`, mong `worker`/`scheduler` trước `pool.end`). Cùng lúc khóa được L2-05. |
| L2-02 | Low | `job-worker.ts:68-74`; test `:191` | `setInterval(…, Math.max(leaseMs / 3, 1))` tràn khi `leaseMs/3 > 2^31−1` ms (lease > ~74,5 ngày): Node đặt về 1 ms. Lease 365 ngày trong test làm heartbeat chạy **mỗi 1 ms** suốt 300 ms handler: hàng trăm giao dịch xếp hàng trên pool 10 kết nối dùng chung và tranh khóa dòng job với `complete` — chính là rủi ro L4-18, chỉ là trong test. | FACT: cảnh báo `10512000000` = 365·24·3 600 000/3 khi chạy test. FACT: Node giới hạn delay 32 bit. ASSUMPTION: trên CI chậm có thể làm test chậm/giòn (chưa quan sát). | Test: lease 7 ngày (đủ xa đồng hồ giả của `job-queue.test.ts`, heartbeat ~2,3 ngày). Worker: kẹp `Math.min(leaseMs / 3, 2_147_483_647)` hoặc từ chối `leaseMs` quá lớn trong `configure`. |
| L2-03 | Low | `job-scheduler.test.ts:98-112` | Test "a slot already done" claim bằng lease 60 s theo đồng hồ giả 03:00:10 rồi `complete` ở giao dịch sau. `reapExpired` là toàn cục; `job-queue.test.ts` chạy song song với đồng hồ đã tiến nhiều giờ (`BACKOFF_PAST`, `LEASE`) có thể trả job này về `queued` giữa hai giao dịch ⇒ `JobLeaseLostError`, test đỏ ngẫu nhiên. PR đã xử lý đúng kiểu này cho test tắt ứng dụng nhưng chưa cho test này. | FACT: `reapExpired` không lọc theo `kind`; `job-queue.test.ts:208,213` tiến đồng hồ. ASSUMPTION: cửa sổ vài ms nên hiếm. | Dùng lease dài như L2-02, hoặc đánh dấu `done` bằng `owner` SQL thay cho claim/complete. Dài hạn (không gấp): tách cấu hình Vitest để các tệp test job không chạy song song, hoặc cho `reapExpired` nhận `kinds` trong test. |
| L2-04 | Low | `job-worker.ts:76-79, 114-119` | `stop()` chờ **cả lô** đã claim (mặc định 5 job tuần tự) và không có giới hạn thời gian; heartbeat gọi kiểu `void` không được chờ (lỗi bị nuốt sau khi pool đóng). Với handler dài (chunk phát hành phí ở `S06-4`) thời gian tắt có thể vượt thời gian ân hạn của bộ quản lý tiến trình ⇒ SIGKILL ⇒ job còn `running` tới hết lease (được reaper xử lý, handler idempotent nên không mất đúng đắn). | FACT: probe 2 job ⇒ close 641 ms ≈ 2 × 300 ms. ASSUMPTION: thời gian ân hạn container mặc định ~10 s (chưa có Compose cho API, L0B-10 còn chặn). | Không chặn. Đề xuất (PROPOSAL): trong vòng `for` kiểm `this.running` và dừng sau job hiện tại; job chưa chạy để lại cho lease/reaper hoặc trả về `queued`. Ghi vào bàn giao `S06-4`. |
| L2-05 | Low | `jobs.module.ts:10-17`, `main.ts:23` | Thứ tự "worker/scheduler dừng trước khi pool đóng" dựa vào chi tiết vòng đời Nest 12: module `@Global` (`DbModule`, `PlatformModule`) có `distance = MAX_VALUE` và bị hủy **sau cùng**; `JobsModule` không global nên hủy trước. Nếu sau này `JobsModule` thành `@Global` (cùng nhóm MAX với `DbModule`) hoặc `DbModule` bỏ `@Global`, thứ tự có thể đảo mà không test nào báo (xem L2-01). | FACT: `@nestjs/core` 12.1.3 `nest-application-context.js` `callDestroyHook` đảo thứ tự theo distance; `injector/container.js` đặt global = `Number.MAX_VALUE`. FACT: probe ghi `worker > scheduler > pool.end`. | Khẳng định thứ tự trong test (L2-01) và một dòng chú thích ở `JobsModule`: "không đặt `@Global`; dừng trước `DbModule`". |
| L2-06 | Low | `apps/api/test/platform/jobs/job-queue.test.ts:77` (ngoài diff) | `stop()` đổi thành `async`, nhưng `afterAll` cũ vẫn gọi `worker.stop();` không `await`. Hiện vô hại (tệp này không gọi `start()`), nhưng là promise trôi. | FACT: đọc mã. | `await worker.stop();` (sửa một dòng; tệp test, cùng phạm vi jobs). |
| L2-07 | Low | `main.ts:25` | `workerId = api-<pid>`: trong container tiến trình Node thường là PID 1 nên hai bản chạy chồng lúc deploy cùng tên `api-1`. Không ảnh hưởng đúng đắn (`locked_by` có thêm `gen_random_uuid()`), chỉ khó chẩn đoán. | FACT: `pg-job-queue.ts` ghép `workerId`, dấu `:` và `gen_random_uuid()` vào `locked_by`. ASSUMPTION: image tương lai chạy Node là PID 1. | Tùy chọn: `${os.hostname()}-${pid}` cắt 20 ký tự. Có thể để L0B-10. |
| L2-08 | Low | sequence-detailed §4 dòng SEQ-F5; bàn giao `L0B-5` | Ghi chú bàn giao, không phải lỗi PR: chống chạy lại slot dựa vào dòng job của **slot hiện tại** còn trong `job_queue`. Nếu retention/dọn job xóa dòng `done`/`failed`/`dead` của slot đang hiện hành thì scheduler enqueue lại. Ngoài ra slot `failed`/`dead` không được thử lại trong cùng slot (job ngày chờ tới hôm sau). | FACT: `dueSlot` chỉ tính slot hiện tại; `enqueue` dùng `ON CONFLICT (dedupe_key)`. | `L0B-5`: chỉ xóa dòng `cron:*` khi slot đã qua (ít nhất hết một chu kỳ). Ghi hành vi `failed`/`dead` trong mô tả lịch hoặc runbook. |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| L2-01 | ACCEPT | Đúng: test cũ 1 job vẫn đạt khi bỏ hook. Kiểm: tạm đổi `stop()` không chờ lô ⇒ test mới đỏ (job thứ hai `running`), khôi phục ⇒ xanh. | Test đổi thành 2 job cùng lô (handler 200 ms) + ghi thứ tự hủy bằng cách bọc `onModuleDestroy` và `PG_POOL.end`: `pool` luôn cuối; worker/scheduler thứ tự tùy (scheduler thường xong trước). Bỏ khẳng định yếu "job đến hạn vẫn `queued`". |
| L2-02 | ACCEPT | FACT: cảnh báo `TimeoutOverflowWarning` khi chạy test cũ; hết sau sửa. | `job-worker.ts`: kẹp khoảng heartbeat `MAX_TIMER_MS = 2^31−1`. Test: `LONG_LEASE` = 7 ngày. |
| L2-03 | ACCEPT | Cùng nguyên nhân với test tắt ứng dụng (reaper toàn cục, đồng hồ giả khác). | Claim trong test "slot already done" dùng `LONG_LEASE`. Tách cấu hình Vitest: không làm (ngoài phạm vi). |
| L2-04 | DEFER → `S06-4` | Đúng nhưng chưa có handler dài; thay đổi hành vi dừng giữa lô nên quyết khi có chunk phát hành phí. | Bàn giao `S06-4`: dừng sau job hiện tại, giới hạn thời gian tắt cùng thời gian ân hạn container (L0B-10). |
| L2-05 | ACCEPT | FACT (reviewer, Nest 12.1.3): module global hủy sau cùng. | Chú thích ở `JobsModule` ("giữ không global"); thứ tự được khẳng định trong test L2-01. |
| L2-06 | ACCEPT | Đọc mã. | `job-queue.test.ts`: `await worker.stop()`. |
| L2-07 | DEFER → `L0B-10` | Không ảnh hưởng đúng đắn (`locked_by` có UUID); image/PID chỉ rõ khi có Dockerfile (L0B-10 còn chặn). | Đổi sang `hostname-pid` khi làm L0B-10. |
| L2-08 | DEFER → `L0B-5` | Đúng: chống trùng dựa vào dòng job của slot hiện hành. | Brief L0B-5: chỉ xóa dòng `cron:*` khi slot đã qua ít nhất một chu kỳ; ghi trong runbook rằng slot `failed`/`dead` chỉ chạy lại ở slot sau. |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| L2-01 | YES | `949507a`: test 2 job cùng lô, cả hai `done`; `order` ghi tên sau khi `onModuleDestroy` xong, `pool` phải cuối ⇒ chứng minh vòng lặp dừng xong trước `pool.end`. Khớp probe của reviewer (không hook ⇒ `done,running`). Tác giả báo đã tạm bỏ chờ lô ⇒ đỏ (SOURCE CLAIM, khớp FACT probe). Bỏ khẳng định "vẫn `queued`" là hợp lý (không phân biệt được). |
| L2-02 | YES | `job-worker.ts`: `Math.min(Math.max(leaseMs / 3, 1), MAX_TIMER_MS)`; test dùng `LONG_LEASE` 7 ngày. Chạy lại `vitest run test/platform/jobs`: 33/33, không còn `TimeoutOverflowWarning` (FACT, 31/10/2026). |
| L2-03 | YES | Claim trong "a slot already done" dùng `LONG_LEASE`. Không tách cấu hình Vitest: chấp nhận (phần dài hạn, không gấp). |
| L2-04 | DEFER chấp nhận | Chưa có handler dài; ghi bàn giao `S06-4` (dừng sau job hiện tại, giới hạn thời gian tắt theo thời gian ân hạn container L0B-10). |
| L2-05 | YES | Chú thích "Keep this module non-global" ở `jobs.module.ts`; thứ tự `pool` cuối được khẳng định trong test L2-01. |
| L2-06 | YES | `job-queue.test.ts:77` thành `await worker.stop();`. |
| L2-07 | DEFER chấp nhận | Chỉ ảnh hưởng chẩn đoán; làm cùng Dockerfile ở `L0B-10`. |
| L2-08 | DEFER chấp nhận | Ghi vào brief/runbook `L0B-5`; người làm L0B-5 cần thấy dòng này (đề xuất nhắc trong PR L0B-5). |

## Needs the user
Không có. L4-18 (pool riêng cho worker) **chưa cần** ở L0B-2 (lý do ở phần "Đã kiểm"); giữ mốc `S06-4`. Không chạm APPROVED,
bảo mật/riêng tư, chi phí hay phạm vi. Người dùng merge (D-106).

## Checkpoint
- Done (vòng 1): review `d7f76bb`; chạy test jobs (33/33) và probe tạm về thứ tự tắt (đã xóa).
- Done (re-check, 31/10/2026): kiểm `git diff d7f76bb..949507a` (`job-worker.ts`, `jobs.module.ts`, hai tệp test); `vitest run test/platform/jobs` 33/33, không cảnh báo tràn timer.
- Kết quả: L2-01, L2-02, L2-03, L2-05, L2-06 đã sửa (YES); L2-04 → `S06-4`, L2-07 → `L0B-10`, L2-08 → `L0B-5` hoãn, reviewer chấp nhận.
- Decisions: không có quyết định mới; L4-18 không kích hoạt.
- Open: không còn High/Medium mở. Còn 3 Low hoãn có chủ đích.
- Next: người dùng merge PR #68 (D-106); khi làm `L0B-5`, `S06-4`, `L0B-10` mang theo L2-08, L2-04, L2-07.
