# Review — T08-S16-1 AI Gateway (Claude opus-architect, 10/11/2026)

**Scope:** `apps/api/src/modules/ai/gateway/*.ts` (8 tệp), `db/migrations/20261110130000_ai_usage_log.sql`, diff `apps/api/src/app.module.ts`,
`apps/api/test/ai/gateway.test.ts`, `apps/api/test/ai/guard-baseline.test.ts`; đối chiếu `apps/api/src/modules/ai/control/control.service.ts`
(`AiRunGate`, `snapshot`), security-design §11.1–11.3 và bảng NT-G, `docs/design/puml/seq-08-ai-gateway-killswitch.puml`,
`docs/handoff/codex/slice-17-s16.md` §1.
**Branch + commit SHA reviewed:** `claude/s16-1-ai-gateway@c8f4e63` + thay đổi chưa commit trong worktree (nhánh chậm `origin/main` 1 commit
`d48110a`, chỉ thêm dòng D-131 vào decision-log; mục `research/decision-log.md` trong `git diff origin/main --stat` là do chậm nhánh, không phải thay đổi của PR này).
**Not reviewed:** không chạy test DB (không có PG trong phiên review); `schema.ts` (tệp sinh); kết quả SC-111 (chạy lại `test/tkt/incidents.test.ts`
khi Kill Switch bật/tắt), brief yêu cầu đưa vào PR nhưng chưa có; cấu hình `deps:check` cho TKT ↛ `ai`.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

**Kết luận chung (FACT, đọc mã):** thứ tự trong `AiGateway.run` khớp security §11.2 / seq-08: Policy (`authorizeAction`) → `AiRunGate.assertCanRun`
(Kill Switch trước cờ, đọc trạng thái đã commit mỗi lần gọi) → `loadContext` → ca khẩn → định tuyến → mô hình cục bộ có timeout. Mọi lỗi gate khác
`AI_STOPPED`/`AI_DISABLED` (DB lỗi, `AI_STATE_INVALID`) đều ném lại, không gọi mô hình. Không có mã egress trong module; `ai.control.*` không đi qua Gateway
nên không bị chặn. `AiUsageLogger.record` không bao giờ ném. Không tìm thấy đường bỏ qua Policy/Kill Switch ⇒ **0 High**.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Medium | `gateway.service.ts:47-50`, `types.ts:40-44` | Gateway không ràng buộc `action` ↔ `feature`. seq-08 ghi "Gateway ánh xạ action đã ALLOW sang ai.run.a1/a2/a3/ocr" (ticket.triage→a1, ai.faq.ask→a2, a3 job→a3, meter_reading.record→ocr). Hiện người gọi truyền cặp tùy ý: một action rộng hơn mà cư dân được phép (vd. `ticket.create`) có thể kích hoạt A1/A3/OCR. Chính test dùng `ticket.triage` cho cả 4 tính năng (`gateway.test.ts:74,253`). | FACT (mã + seq-08 note); kịch bản lạm dụng là ASSUMPTION về người gọi tương lai (S16-2+). | Thêm bảng hằng `FEATURE_ACTIONS: Record<AiFeature, readonly string[]>` theo seq-08; `run` từ chối (lỗi lập trình, 500/403) nếu `action` không thuộc `feature`; sửa test để mỗi tính năng dùng action đúng và thêm ca lệch cặp ⇒ từ chối, không gọi mô hình. |
| RV-02 | Medium | `payload-guard.ts:56-76` | Bỏ qua cấu trúc: `Map`, `Set`, instance lớp, `SharedArrayBuffer` đi vào nhánh `typeof object` → `Object.entries` = `[]` ⇒ không phát hiện gì (vd. `{text: new Map([['p','0912345678']])}` với schema đã duyệt ⇒ `ok:true`). Đối tượng có `toJSON` (hoặc getter) bị kiểm khác với nội dung sẽ được tuần tự hóa khi gửi đi. Khi D-122 bật nhánh ngoài, allowlist khóa không bắt được giá trị nằm trong Map dưới khóa đã duyệt. Hôm nay vô hại vì `no_approved_schema` luôn chặn. | FACT (đọc mã: `Object.entries(new Map())` rỗng; `toJSON` không được gọi). | Chỉ chấp nhận plain object (`Object.getPrototypeOf(v) === Object.prototype \|\| null`) và mảng; mọi kiểu khác ⇒ `unapproved_field`. Kiểm trên bản chuẩn hóa `JSON.parse(JSON.stringify(x))` và chính bản đó là thứ được gửi (inspect-what-you-send). Test cho Map/Set/class/toJSON. |
| RV-03 | Medium | `payload-guard.ts:32,87` | `EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/` có độ phức tạp O(n²) trên chuỗi dài không khoảng trắng: đo được ~250 ms cho 8 000 ký tự `a`, ~300 ms cho 8 000 chữ số (Node, regex sao chép nguyên văn). Ngân sách guard là `MAX_NODES 2000 × MAX_STRING 8000` và `too_large` không dừng quét ⇒ một payload có thể chặn event loop vài phút. Chạy đồng bộ trong `run` ngay khi có người gọi dùng `branch:'external'`. | FACT (đo bằng `node` trên bản sao regex, 10/11/2026); khả năng tiếp cận phụ thuộc người gọi tương lai (ASSUMPTION). | Dùng lượng từ có giới hạn (`[^\s@]{1,64}@[^\s@.]{1,63}(?:\.[^\s@.]{1,63})+`) hoặc tách token theo khoảng trắng/độ dài trước khi khớp; thêm ngân sách tổng ký tự (vd. 32 KB) rồi dừng với `too_large`; vì guard chỉ chặn, có thể dừng sớm khi đã có lý do chặn. Thêm test thời gian (< 50 ms cho 8 KB). |
| RV-04 | Medium | `usage-log.service.ts:49-51`; `gateway.test.ts` (thiếu) | Bất biến brief §1 "Ghi lỗi không làm đổi kết quả từ chối/fallback" không có test: chưa có ca nào làm INSERT `ai_usage_log` thất bại rồi khẳng định vẫn `AI_STOPPED` 403 / vẫn `fallback`. Cũng chưa có ca lỗi DB thật ở gate (chỉ có cờ hỏng ⇒ 503). | FACT (đọc test). | Unit test với `TxRunner` giả ném lỗi: Kill Switch ⇒ vẫn ném `AI_STOPPED`; mô hình lỗi ⇒ vẫn `fallback`; log chỉ chứa mã lỗi an toàn. Thêm ca `AiRunGate` ném lỗi không phải `AppError` ⇒ ném lại, `stub.calls===0`. |
| RV-05 | Low | `gateway.service.ts:52-100` | Race Kill Switch: gate chỉ kiểm một lần ở cổng; nếu kích hoạt trong lúc `loadContext`/suy luận (≤ `localTimeoutMs` 5 s) thì kết quả vẫn trả `ok` và ghi `status=ok` sau thời điểm kích hoạt. Đúng với seq-08 (chỉ kiểm ở cổng) nên không phải lỗi thiết kế. | FACT (mã); tác động nhỏ với mô hình cục bộ. | Kiểm lại gate (một SELECT) sau `infer`, trước khi trả `ok`; nếu đã dừng ⇒ ghi `refused_kill_switch`, trả `AI_STOPPED`. Bắt buộc trước khi có nhánh ngoài (độ trễ lớn hơn). |
| RV-06 | Low | `gateway.service.ts:63-67` | Hợp đồng hỗn hợp: cờ tắt ⇒ trả `skipped`, nhưng Kill Switch ⇒ ném 403 và trạng thái hỏng/DB ⇒ ném 503. Người gọi nhúng AI vào một nghiệp vụ (vd. tạo ticket) mà quên bắt lỗi sẽ làm hỏng nghiệp vụ, trái FR-AI-02 / §11.2 "nghiệp vụ thủ công tiếp tục". Hiện chưa có người gọi. | FACT (mã); rủi ro là ASSUMPTION về S16-2. | Ghi rõ trong JSDoc của `run`; S16-2 chỉ gọi Gateway từ endpoint AI riêng (đúng seq-08) hoặc bọc bằng helper `runOrManual` ánh xạ mọi lỗi sang đường thủ công; thêm test SC-111. |
| RV-07 | Low | `payload-guard.ts:31-39` | Lỗ dò PII (đã đo): NFD `"căn hộ 502"`, SĐT chữ số toàn chiều rộng, `"(091) 234-5678"`, CCCD có khoảng trắng `"0012 0300 1234"`, mã căn không gạch `"A0101"`, `"P.1203"` đều **không** bị bắt; không dò họ tên. Base64url (`-_`) và base64 có tiền tố chứa `:` lọt `LONG_BASE64`. Không gây rò hôm nay (luôn `no_approved_schema`). | FACT (probe `node`). | `normalize('NFKC')` + bỏ dấu trước khi khớp; cho phép `()` trong SĐT; CCCD có dấu cách; mã căn `[A-Z]{1,2}[.\-\s]?\d{3,4}`; ghi rõ trong mã rằng dò tên/địa chỉ không khả thi nên allowlist lược đồ là kiểm soát chính (ADR-P15 #4). |
| RV-08 | Low | `gateway.service.ts:77-85` | Kết quả `guard.inspect` bị bỏ qua và luôn ghi `blocked_by_guard`; không có gì trong mã buộc `verdict.ok` trước một lời gọi ngoài tương lai. `inspect` ném (getter/Proxy) ⇒ 500 thay vì tiếp tục nhánh cục bộ. | FACT. | Giữ biến `verdict`; viết nhánh ngoài thành `if (!verdict.ok \|\| externalLevel === 'L0') { log; } else { throw new Error('external branch not implemented') }`; bọc `inspect` trong try ⇒ coi như chặn. |
| RV-09 | Low | `usage-log.service.ts:36-45`, migration `:7-26` | Siêu dữ liệu từ provider không được kẹp: `modelName` > 100 ký tự, token âm, `latencyMs` NaN, hoặc `String(undefined)` khi actor hệ thống (job A3) không có `userId` ⇒ INSERT lỗi CHECK/kiểu ⇒ bị nuốt ⇒ mất dòng nhật ký NFR-11 trong im lặng. | FACT (CHECK/varchar trong migration); actor hệ thống không có userId là ASSUMPTION. | Cắt `modelName/modelVersion`, `Math.max(0, …)` và `Number.isFinite` cho số; `requestedBy` null khi không phải user. Migration, grants (`SELECT, INSERT` cho `sa_app`) và `sa_make_append_only` đều đúng. |
| RV-10 | Low | `gateway.test.ts:343-363`, `guard-baseline.test.ts:85-96` | NT-G3 yếu: spy `http.request`/`https.request` được tạo nhưng không khẳng định; chú thích nhắc "static test below" nhưng test đó ở tệp khác. Quét tĩnh bỏ sót `require('http')`, `import('node:https')`, `node:http2`, `child_process`, `WebSocket`, và chỉ quét thư mục `gateway/` trong khi `LocalAiProvider` thật (S16-2) có thể nằm ngoài. | FACT. | Mở rộng regex (require/dynamic import/http2/child_process/WebSocket/XMLHttpRequest) và quét mọi tệp cài `LocalAiProvider`; trong test HTTP, khẳng định spy `https.request` không được gọi (supertest chỉ dùng `http`). |
| RV-11 | Low | `gateway.test.ts:239`, `:388-402` | `not.toContain('payload')` luôn đúng vì câu SELECT chỉ lấy cột đã nêu (test giả). Test chỉ-thêm phụ thuộc thứ tự (cần dòng từ test trước) và chỉ chứng minh grant của `sa_app`, không chứng minh trigger. | FACT. | Khẳng định danh sách cột của `ai_usage_log` qua `information_schema.columns` bằng một allowlist; tự chèn một dòng trong test chỉ-thêm; thêm một ca với `OWNER_DATABASE_URL` mong lỗi trigger. |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | | | |
| RV-02 | | | |
| RV-03 | | | |
| RV-04 | | | |
| RV-05 | | | |
| RV-06 | | | |
| RV-07 | | | |
| RV-08 | | | |
| RV-09 | | | |
| RV-10 | | | |
| RV-11 | | | |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | | |
| RV-02 | | |
| RV-03 | | |
| RV-04 | | |

## Needs the user
- Không có mục nào chạm quyết định APPROVED. Bảng ánh xạ action↔tính năng (RV-01) lấy nguyên từ seq-08, không phải luật nghiệp vụ mới.
- ASK đã biết (không phải từ review này): danh sách nhóm ticket/từ khẩn (baseline đang là PROPOSAL giữ chỗ); mô hình cục bộ S16-2.
  Mặc định: giữ placeholder, không chặn S16-1.

## Checkpoint
Done: review độc lập S16-1 — 0 High, 4 Medium (RV-01…04), 7 Low (RV-05…11). Decisions: không có. Open: kết quả SC-111 chưa có trong PR;
test DB chưa được reviewer chạy. Next: tác giả sửa RV-01…RV-04 (nên làm cả RV-05, RV-08 trước S16-2), rồi re-check.
