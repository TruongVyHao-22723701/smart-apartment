# Sequence mức thành phần — v0.1 (TASK-007 #4)

**Trạng thái:** DRAFT, không phải Gate 3 · **Ngày:** 30/10/2026 · **Nhánh:** `claude/design-sequence` · **Phụ thuộc:** `data-model-v0.1.md` (§5, §6, §15), `security-design-v0.1.md` (§3, §7, §11), `api-contract-v0.1.md` (§5, §9).
Nguồn PlantUML (có thẩm quyền): `docs/design/puml/seq-01…08`. Chưa render SVG (xem §10). Không thêm yêu cầu mới; chỗ lệch ghi ở §9.

Người tham gia chung: Client (PWA) → Controller → **Policy** (9 bước, security §3) → Service của module NestJS → PostgreSQL → `JobQueuePort` / Worker → AI Gateway. Mọi tác dụng phụ tài chính, audit và ghi job nằm **cùng một giao dịch DB** (NFR-05).

## 1. Danh mục sequence

| # | Tệp | Mục đích | FR / NFR / SC | Đợt |
|---|---|---|---|---|
| 01 | `seq-01-qr-scan-two-step.puml` | Quét QR hai bước: `check` không tác dụng phụ, rồi `admit`/`deny`; giảm lượt nguyên tử | FR-QR-07/08/09/11 · NFR-03/05 · SC-203, SC-421 | theo SRS |
| 02 | `seq-02-amenity-booking.puml` | Đặt tiện ích: slot (`EXCLUDE`) và sức chứa (`UPDATE` có điều kiện), quota/tuần | FR-AMN-02…07 · SC-407 | theo SRS |
| 03 | `seq-03-payment-receipt-dup-vs-replay.puml` | Ghi thu: phát lại kỹ thuật tách khỏi trùng nghiệp vụ; phân bổ nợ cũ nhất trước | FR-PAY-01…06 · NFR-05 · SC-422 | theo SRS |
| 04 | `seq-04-payment-reversal-move.puml` | Đảo/chuyển giao dịch sai căn (maker-checker, hai căn khóa tăng dần) | FR-PAY-11…17 · EX-405 | theo SRS |
| 05 | `seq-05-meter-correction-approve.puml` | Duyệt đính chính chỉ số dưới khóa tiền chung theo căn | FR-MTR-01/02/07/08/09, FR-PAY-12 · D-063/068/077, REV1-03 | theo SRS |
| 06 | `seq-06-fee-batch-issue-job.puml` | Phát hành lô kỳ × tòa qua job cha/con | FR-FEE-07/08/09 · EX-302 · NFR-05 | theo SRS |
| 07 | `seq-07-outbox-notification.puml` | Outbox → thông báo idempotent | FR-NTF-02…05 · NFR-05 | theo SRS |
| 08 | `seq-08-ai-gateway-killswitch.puml` | Luồng AI qua Gateway + điều khiển Kill Switch | FR-AI-02/03/08/09 · ADR-P06/P15 · D-050, D-022 | theo SRS |

Cột FR khớp dòng `' Trace:` trong `.puml` (nguồn truy vết có thẩm quyền, gate3-closure §4); `scripts/fr_matrix.py --check` báo lỗi khi lệch (FR-EMG-01 chỉ được nhắc trong thân seq-08, không nằm ở Trace nên không ở index). Liên kết sequence là truy vết, không chứng minh đạt toàn bộ AC của FR. Mã FR/SC/EX trong các `.puml` được tác giả sơ đồ grep lại trong SRS/`success-criteria` (SC-421 chỉ có ở `success-criteria-v0.1.md`). "Đợt" không đổi so với SRS; tài liệu này không cắt phạm vi.

## 2. Bất biến và ca kiểm thử theo sequence

| # | Bất biến | Ca kiểm thử (chạy trên PostgreSQL thật) |
|---|---|---|
| 01 | `check` không ghi gì. Mỗi lần quét có **đúng một** dòng `gate_scan_log`. Lượt không âm; `deny` và chiều ra không trừ lượt. | N luồng admit cùng pass còn k lượt ⇒ k `allowed`, N−k `denied_no_uses`, N dòng log. QR hợp lệ + `deny` ⇒ lượt giữ nguyên, một dòng `denied_by_guard`. `check` nhiều lần ⇒ lượt không đổi. Retry cùng `Idempotency-Key` ⇒ không dòng thứ hai. |
| 02 | Slot không chồng (kể cả đệm); `booked ≤ capacity`; hủy trả đúng quota. | N người đặt cùng slot ⇒ 1 thành công, còn lại 409 `SLOT_TAKEN`. Sức chứa 10: đặt song song 6+5 ⇒ một bị 409 `CAPACITY_FULL`. Vượt quota song song ⇒ từ chối. |
| 03 | Cùng key + cùng nội dung ⇒ phản hồi cũ, không bản ghi; khác key + trùng nghiệp vụ ⇒ 409, chỉ ghi khi `confirm_duplicate`; `−Σallocation + Σcredit_in = amount` (data-model §5.4). | Gửi lại cùng key ⇒ không dòng mới. Cùng key khác hash ⇒ 422. Khác key cùng (căn, tiền, tham chiếu, ngày) ⇒ 409, xác nhận ⇒ lưu `duplicate_confirmed_by`. Kill giữa chừng ⇒ đủ hoặc không có gì. Hai thu đồng thời cùng căn ⇒ phân bổ tuần tự. |
| 04 | Sổ cái chỉ-thêm; tổng dòng đảo = −tổng dòng gốc; đảo và ghi lại cùng giao dịch; người duyệt ≠ người đề nghị khi bật tách quyền. | Duyệt chuyển căn ⇒ căn cũ về 0, căn mới đủ; tự duyệt ⇒ 403 `SEPARATION_OF_DUTIES`; hai chuyển đồng thời qua cặp căn đảo ngược ⇒ không deadlock (khóa tăng dần); đảo giao dịch có `credit_in` đã bị `credit_apply` tiêu ⇒ 409 `CREDIT_ALREADY_APPLIED`, không ghi gì (AF-009, data-model §5.3.1). |
| 05 | Đọc lại số đã ghi **sau khi** giữ khóa căn; chênh = tiền đúng − tiền đã ghi; không UPDATE điểm đọc gốc. | Hai đính chính của hai đồng hồ cùng căn/kỳ duyệt đồng thời ⇒ tổng 11 m³ ⇒ 120.000 (không phải 110.000). Duyệt hai lần cùng key ⇒ không ghi trùng. |
| 06 | Chạy lại không nhân đôi (`UNIQUE(unit_id, period_id)` một phần + `dedupe_key`); giữ khóa kỳ ngắn, không giữ khóa hàng nghìn căn trong một giao dịch. | Chạy hai lần ⇒ không nhân đôi. Kill worker giữa chunk ⇒ lease hết hạn, chunk chạy lại. Ghi thu song song với phát hành ⇒ không deadlock (đặt `lock_timeout`). Căn thiếu reading ⇒ `missing_reading`; thiếu diện tích ⇒ bị chặn (EX-302). |
| 07 | Job ghi cùng giao dịch nghiệp vụ (rollback ⇒ không job); payload không PII; `notice_delivery UNIQUE(announcement_id, residency_id, channel)`. | Hai worker cùng một job ⇒ một xử lý. Retry sau lỗi gửi ⇒ không gửi trùng. |
| 08 | Kill Switch chặn `ai.run.*`, không chặn `ai.control.*`; Policy kiểm quyền **trước** khi dựng ngữ cảnh; không PII/ảnh ra ngoài (D-022); mỗi đổi trạng thái = `ai_control_event` + audit cùng giao dịch. | Kích hoạt ⇒ yêu cầu AI trả `ai_stopped` + `refused_kill_switch`, nghiệp vụ thủ công chạy. Kích hoạt bởi SYSADMIN/BQL_HEAD được, hủy bởi BQL_HEAD ⇒ 403. A2 hỏi căn khác ⇒ không truy xuất. Ca khẩn không đi qua AI. |

## 3. Lựa chọn kỹ thuật: hàng đợi/outbox trong PostgreSQL (PROPOSAL — chốt ở Gate 3)

**Khuyến nghị (PROPOSAL, sửa theo review Codex SQ-1, 30/10/2026):** **chưa chốt tự dựng.** Giữ cổng nội bộ `JobQueuePort` (`enqueue(tx, …)`, `claim`, `complete`, `fail`), làm **PoC pg-boss** (tách migration khỏi runtime) trước khi quyết; chỉ nếu PoC không đạt quyền tối thiểu hoặc hợp đồng giao dịch thì dùng bộ poll tối thiểu tự dựng trên `job_queue` đã có trong DBML. Nguồn: `opus-architect` (30/10/2026) nghiêng về tự dựng; Codex phản biện rằng căn cứ chưa đủ — phiên chính chấp nhận phản biện. **Chưa phải APPROVED**; không thêm Redis hay đổi ADR.

| Tiêu chí (options §11.2) | Tự dựng `SKIP LOCKED` | pg-boss |
|---|---|---|
| Không Redis; ghi job cùng giao dịch nghiệp vụ | Đạt (`INSERT` trong giao dịch) | Đạt theo README (tạo job trong giao dịch có sẵn) — SOURCE CLAIM |
| Idempotent, không tuyên bố exactly-once | `dedupe_key` + consumer idempotent | README không ghi exactly-once (FACT, đọc 30/10/2026) |
| Backoff, giới hạn lần, lỗi nhìn thấy | Tự viết (vài trăm dòng — ước lượng) | Có sẵn |
| Cron (FR-NTF/MNT) | Tự viết (tick mỗi phút, `ON CONFLICT DO NOTHING`) | Có sẵn |
| Rủi ro người bảo trì (F-27) | Không phụ thuộc | "Một người bảo trì" (FACT, README) |
| Phù hợp DBML/vai trò DB (`sa_app` không DDL) | Khớp bảng đã thiết kế | Schema riêng `pgboss` mặc định; tài liệu chính thức có `migrate:false`, `createSchema:false` và CLI migrate riêng (SOURCE CLAIM, đọc 30/10/2026). **UNKNOWN:** chạy được với vai `sa_app` không DDL hay không — cần PoC |
| Adapter ORM | Không cần | Drizzle/Knex/Kysely/Prisma, không có TypeORM; ORM chưa chốt |
| Yêu cầu runtime | — | PG ≥ 13, Node ≥ 22.12 (khớp môi trường) |

**Cơ chế (PROPOSAL):**
- Claim: `UPDATE job_queue SET status='running', attempts=attempts+1, locked_by, locked_until=now()+lease WHERE id IN (SELECT id … WHERE status='queued' AND run_at<=now() ORDER BY run_at,id LIMIT n FOR UPDATE SKIP LOCKED) RETURNING *`; dùng `now()` của DB. Vẫn cần `SKIP LOCKED` dù một instance (worker song song, hai container chồng lúc deploy).
- Hoàn tất: `UPDATE … SET status='done' WHERE id=? AND locked_by=me AND status='running'` trong **cùng giao dịch** với ghi nghiệp vụ; 0 hàng ⇒ mất lease ⇒ rollback.
- Lease theo `kind`, heartbeat mỗi lease/3; reaper trả job hết lease về `queued` hoặc `dead`; `attempts` tăng lúc claim nên job làm worker chết lặp vẫn bị giới hạn.
- Backoff `min(30s·2^(n−1), 1h) + jitter`; `last_error` đã làm sạch, không PII; `dead` = hết lần thử.
- Cron: lịch trong code, múi giờ Asia/Ho_Chi_Minh; `dedupe_key='cron:<kind>:<slot>'`; máy ngừng thì chỉ bù slot gần nhất.
- `retention.sweep` chạy bằng kết nối `sa_retention` riêng (`sa_app` không xóa được `gate_scan_log`).
- Phát hành lô: job **cha** (khóa lô `(period, building)`) tạo job **con** theo chunk ~50 căn, `unit_id` tăng dần, `dedupe_key=fee.generate:{batch}:{version}:{chunk}`; con lấy khóa lô **shared** rồi khóa từng căn tăng dần; hủy lô/đóng kỳ lấy khóa lô **exclusive**. Khớp thứ tự khóa data-model §6 (lô → căn → đồng hồ). Một giao dịch lớn bị loại vì giữ khóa hàng nghìn căn và chặn ghi thu.

**Bằng chứng / UNKNOWN:** README pg-boss đọc 30/10/2026 (FACT cho các ý trên). **UNKNOWN:** hành vi tạo schema/quyền DDL của pg-boss, thời gian chunk 50 căn với ~1.000 căn dữ liệu tổng hợp, kích thước chunk tối ưu. Cả hai cần thử nghiệm trước khi chốt.

## 4. Phát hiện cho tài liệu đã duyệt/nháp trước (rev.3, 30/10/2026: đã xử lý ở bản nháp, cột "Xử lý rev.3")

| Id | Vị trí | Vấn đề | Đề xuất | Xử lý rev.3 (PROPOSAL) |
|---|---|---|---|---|
| SEQ-F1 | data-model §6 "Phát hành kỳ: một job" | Lệch với thiết kế job cha/con theo chunk | Sửa ở rev sau (cần người dùng đồng ý) | data-model §6 viết lại: job cha/con theo chunk ~50 căn, `parent_job_id` |
| SEQ-F2 | DBML `fee_batch.status` | Dùng `notice_status`, không có trạng thái "đang phát hành"/bộ đếm tiến độ ⇒ lô nửa chừng không nhìn thấy | Thêm trạng thái hoặc bảng tiến độ | DBML: enum `batch_issue_state`, `fee_batch.issue_state/issue_job_id`; tiến độ cộng dồn từ `job_queue.result` của con (không thêm bảng) |
| SEQ-F3 | DBML `job_queue` | Thiếu chỉ mục reaper `(locked_until) WHERE status='running'`, thiếu `updated_at/finished_at`, không có cột kết quả (seq-06 tạm ghi vào `payload`) | Thêm cột/chỉ mục | DBML: `parent_job_id`, `updated_at`, `finished_at`, `result`, `ix_job_reaper`; seq-06/07 ghi `result` thay `payload` |
| SEQ-F4 | `job_status` có `failed` và `dead` | Chưa rõ ngữ nghĩa | Đề xuất: `failed` = lỗi nghiệp vụ không thử lại, `dead` = hết lần thử | Ghi chú `job_queue.status` (DBML) + data-model §6 |
| SEQ-F5 | `dedupe_key UNIQUE` toàn cục | Dọn job `done` sẽ xóa luôn chống trùng; job định kỳ cần slot trong key | Key chứa slot/kỳ; không xóa dòng `done` trước thời hạn khử trùng | Quy ước `dedupe_key` trong DBML + data-model §6 |
| SEQ-F6 | `adjustment` (DBML) | Không có cột nối hai giao dịch `move_payment` | seq-04 nối qua `ledger_entry.adjustment_id` + `approval_request`; xác nhận | Đã đủ, không thêm cột; ghi chú ở `adjustment` (DBML); chờ Codex xác nhận |

## 5. Truy vết tổng hợp

| Nguồn | Sequence |
|---|---|
| INV-10, INV-11 (data-model §6) | 01, 02, 05 |
| INV-6, INV-7 (sổ cái chỉ-thêm) | 03, 04, 05, 06 |
| Yêu cầu FR-PAY-06 / api-contract §5 | 03 (và mọi endpoint bắt buộc `Idempotency-Key`: 01, 02, 04, 05, 06) |
| Policy 9 bước (security §3) | mọi sequence (bước 7 ở 04, 05; bước 2 ở 08) |
| ADR-P07 (hàng đợi trong DB) | 03, 06, 07 |
| ADR-P06/P15, D-050 | 08 |

Phủ toàn bộ FR (SRS rev.1: 146 FR) là việc của Gate 3 (workflow §7.5-2); tài liệu này chỉ truy vết các luồng rủi ro cao.

## 6. Quy tắc trình bày
Mỗi sơ đồ: `' Trace:` ở dòng đầu, `BEGIN`/`COMMIT` đánh dấu ranh giới giao dịch, nhãn tiếng Việt, id ASCII; không dùng tên action ngoài `permission-matrix.json` (đã đối chiếu `gate.scan`, `amenity_booking.create`, `payment.record`, `adjustment.*`, `meter_reading_correction.approve`, `fee_notice.approve`, `ai.control.*`; `ai.run.*` là thao tác của Gateway, không phải action vai trò — security §5).

## 7. Điều chưa chắc / suy ra trong sơ đồ
1. Mã lỗi `EVIDENCE_REQUIRED`, `RATE_LIMITED`, và 409 khi lô chưa duyệt: rev.3 đã đưa vào api-contract §3 (`RATE_LIMITED` đã có sẵn; 409 đặt tên `BATCH_NOT_APPROVED`, PROPOSAL).
2. Seq-06: cả job cha lẫn con lấy khóa lô shared; cha tạo job con chứ không xử lý căn.
3. Seq-05: participant "Phiên duyệt B" khai báo muộn để minh họa hai phiên đồng thời; có thể phải chuyển lên đầu khi render.
4. `FR-EMG-01` (seq-08) lấy từ security §11.2, đã có trong SRS.

## 8. Mục chưa duyệt (không đưa vào như yêu cầu)
External LLM ngoài L0, Payload Approval Policy, PayloadGuard (chỉ điểm chừa), Web Push (seq-07 chỉ ghi chú), RPO/RTO, MFA, khóa QR theo số lần quét sai (RV-02 — seq-01 chỉ đếm/giới hạn tốc độ, không tự khóa pass), FR riêng cho Kill Switch.

## 9. Open Questions (kèm mặc định)

| # | Câu hỏi | Mặc định đề xuất |
|---|---|---|
| SQ-1 | Tự dựng hay pg-boss? | Giữ `JobQueuePort`; PoC pg-boss trước (migration bằng vai riêng, runtime không DDL, enqueue/complete cùng giao dịch nghiệp vụ, kill/reclaim, stale completion). PoC đã chạy ở L0A (xem kết quả bên dưới), gói bên thứ ba đã được người dùng đồng ý. Chỉ khi PoC không đạt mới tự dựng tối thiểu. **Kết quả (PoC-2, D-097 Q1, CR-003 A1):** pg-boss không đạt; đã tự dựng `SKIP LOCKED` trên `job_queue` đúng DBML |
| SQ-2 | Sửa DBML cho SEQ-F2/F3 và data-model §6 (SEQ-F1) | **Đã xử lý rev.3** (DBML, view sinh lại, parse 7 tệp OK, data-model §6/§15A, api §3/§8.17/§9.6); chờ Codex re-check |
| SQ-3 | Cỡ chunk phát hành lô | 50 căn, đo lại trên dữ liệu tổng hợp |
| SQ-4 | `failed` vs `dead` | **Đã xử lý rev.3** như SEQ-F4 |
| SQ-5 | Mã lỗi suy ra ở §7.1 | **Đã xử lý rev.3**: thêm vào api-contract §3 |

## 10. Kiểm tra
- PlantUML: 8/8 `-checkonly` và render SVG/PNG thành công (Java 17.0.8 tại `C:/Program Files/Java/jdk-17`, PATH mặc định là Java 8; PlantUML MIT 1.2026.9; chạy ngoài repo, đầu ra ở `E:/CodexScratch/author-render/`). Codex đã kiểm độc lập bản trước sửa; đã xem PNG seq-05/06/08 sau sửa, các sơ đồ còn lại chưa xem. Cú pháp đúng không chứng minh đúng nghiệp vụ; bố cục in A4 chưa xác nhận. Chưa kiểm PostgreSQL đồng thời/PoC pg-boss/benchmark chunk (NOT RUN).
- `check.ps1` và `trace_lint`: xem PR.

## 12. Sửa theo review Codex (30/10/2026, snapshot e7a10dc)
8 finding SQ-RV-01…08 đều ACCEPT và đã sửa trong `.puml`; trả lời từng finding ở `docs/reviews/codex-task-007-sequence.md`. Thay đổi chính: (01) job con phát hành đúng bản `fee_notice` đã duyệt (id/version/hash), không INSERT mới; (02) Policy xét action thật của endpoint, Gateway ánh xạ sang `ai.run.*`; (03) mọi nhánh từ chối/rollback dùng `break`; (04) đính chính tính lại mọi kỳ bị ảnh hưởng; (05) đọc lại nghi trùng dưới khóa; (06) delivery có trạng thái, retry được; (07) hủy là CAS, hoàn counter một lần; (08) publisher là HC. Idempotency chiếm key trong giao dịch nghiệp vụ (PROPOSAL).
Rev.3: đã có `parent_job_id`/trạng thái tổng hợp job cha (SEQ-F1…F3) và `max_delivery_attempts` (khóa cấu hình, mặc định 5). Còn OPEN: `receivable_id` đích của bút toán điều chỉnh đính chính; người nhận thông báo chụp lúc publish (mặc định theo DBML, chưa có quy tắc duyệt); n = 1 + guests ở đặt chỗ (giả định); AF-009 đã xử lý rev.4 (data-model §5.3.1); lease cần định nghĩa `locked_by` duy nhất theo lần claim/fencing trước khi chốt tự dựng.

## 11. Checkpoint
- **Done:** 8 sơ đồ nguồn, bất biến/ca kiểm thử, lựa chọn hàng đợi (PROPOSAL), danh sách phát hiện SEQ-F1…F6.
- **Decisions:** không có quyết định APPROVED mới; ghi `add-log` về đề xuất hàng đợi.
- **Open:** SQ-1…SQ-5; PoC pg-boss; benchmark chunk (10/50/100); Codex re-check SQ-RV-01…08; `parent_job_id`/trạng thái tổng hợp job cha; AF-009 (đã xử lý rev.4).
- **Next:** Codex re-check theo `docs/reviews/codex-task-007-sequence.md`; người dùng quyết SQ-1 sau PoC và SQ-2; #5 `ui-flows` chỉ khi người dùng ra lệnh.
