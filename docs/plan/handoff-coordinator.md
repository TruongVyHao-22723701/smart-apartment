# Handoff — điều phối viên (coordinator), 13/11/2026 (lần 7, sang tài khoản khác)

Vai trò/quy tắc: `docs/plan/orchestration-v0.1.md` §3-§4; merge theo D-110 (CI xanh trên đúng head, không còn High/Medium mở, migration timestamp sau mới nhất trên main, đọc mục "Next / open questions" của PR). Trả lời tiếng Việt, ngắn. Không force push (AGENTS.md); nhánh đã rebase thì push sang nhánh `-v2`. Không detach session; không cron/wake_when_done; người dùng nhắn "tiếp tục" cho từng vòng. Bàn giao ở 200k. Người dùng cho vượt trần 3 session khi họ yêu cầu. Ổ C: gần đầy (~3 GB); worktree mới cần `npm ci` + DB riêng (xem `docs/plan/lessons.md`).

**Test chậm:** KHÔNG chạy cả bộ API cục bộ (lessons #37: nhiều vitest cùng DB → `Hook timed out`). Chỉ chạy nhóm tệp liên quan, tuần tự `--no-file-parallelism`; CI là cổng. Không chạy hai vitest cùng lúc.

## Quyết định mới
D-133 (tự cài gói), D-134 (mặc định ASK PAY), D-135 (Web Push tối thiểu), **D-136** (người dùng chấp nhận Q1–Q12 của `docs/plan/fable-review-13-11.md` §4; A09 đã đóng). Hệ quả D-136: mốc G1 18/11 (chưa VPS → demo LAN; chưa ≥100 ảnh → cắt S19 bằng CR; chưa PoC-6 iPhone → quét Android, iPhone nhập tay), G2 25/11 đóng băng tính năng; cắt theo thứ tự OCR → SePay live → Web Push; FE chỉ phủ đường đi DEMO-01…08; RC 02/12.
Người dùng đã đồng ý M1: bước BQT đã tạo vẫn hoàn tất được khi công tắc tắt, công tắc chỉ chặn tạo mới (D-134).

## Đã merge hôm nay
#174 PAY (hoàn tiền, FIFO, evidence), #175 (S13 Low, QR idempotency, CSP demo, `receivable.read_own`), #176 (S18-1 A3), #178 (handoff 6). Trước đó #170–#173.

## PR mở (13/11, tất cả session đã dừng)
- **#179** `claude/auth-bqt-flag` (M1 + M2–M4 của PAY, BQT_REP quyết định bước đã tạo khi tắt công tắc): `checks` ĐỎ (chưa rõ lý do, xem log CI), mã M1 mới viết, **chưa typecheck/test**. Head 5382e58 (đã đẩy cả WIP test/review). Việc: worktree mới từ nhánh, `npm ci`, DB riêng, sửa lỗi import/kiểu test Policy, chạy typecheck/lint/format/`deps:check`/`test:authz` + nhóm test auth/platform/fee/mnt/pay; xác minh BQT_REP gọi `*_bqt` khi chưa có bước 2 bị chặn bởi trạng thái đối tượng cho cả mnt plan và config change (fee/adjustment đã xác minh); cập nhật mô tả PR + `docs/reviews/opus-auth-bqt-flag.md`; **opus-architect review lại** (auth/Policy, D-118); ghi chú cũ: `pay-hardening-handoff.md` trong thư mục ghi chú chung.
- **#181** `claude/s16-2-ticket-suggest-v2` (S16-2 A1 gợi ý ticket BE+FE; nhánh cũ `claude/s16-2-ticket-suggest` chứa lịch sử trước rebase, bỏ): CI chưa xong lúc ghi. Chưa có opus review (đụng Policy/AI). Mục ASK có mặc định: 9 nhóm ticket giữ chỗ (`ds6.ts`), ngưỡng 0,5, ca khẩn = ticket báo khẩn/ưu tiên urgent/có hồ sơ sự cố, A1 chạy khi điều phối viên mở ticket, chưa gợi ý đội, Kill Switch bật → 403 `AI_STOPPED`. Test đã chạy: ai+tkt 91/92 (1 ca 503 do máy tải; chạy riêng 50/50), FE 21/21; chưa chạy `npm test`, `test:authz`, `build`.
- **#180** `codex/s17-faq` (S17-1/2 FAQ/KB, migration `20261113160000_ai_kb.sql`, sửa `app.module.ts`): CI xanh. Codex ghi "không merge" trong task của họ; Claude review rồi mới merge theo D-110. Điểm cần kiểm: D-022, authz `ai.faq.ask`, bộ chặn PII, suite KB nằm trong module nhưng CI chung chỉ chạy `apps/api/test` (kiểm CI có thật sự chạy; nếu không, nối vào cấu hình). Hạn chế: FTS yếu với câu không dấu, DS-7 chỉ 14 câu. Review đã giao cho opus-architect nhưng bị dừng do limit, chưa có kết quả.
- **#177** `codex/s13-reports-ui` (UI báo cáo + nhật ký, chỉ thêm tệp trong `apps/web/src/features/ops`, chưa nối route/menu): CI xanh. Cần review (sonnet-engineer): dữ liệu mẫu cứng, hiển thị theo vai, endpoint đúng, không lệch phạm vi; rồi một bước tích hợp nối `opsRoutes` + menu RoleShell. Review bị dừng, chưa có kết quả.
- **Chưa PR:** S14-3 nhánh `claude/s14-3-gate-scan` (đã push, head f74e6e8, worktree `adoring-poitras-c4b34a` sạch): chốt quét QR hai bước + bảo vệ gate; chờ lượt chạy test sạch (`vitest run --no-file-parallelism test/qr`) rồi mở PR; dùng `implement-business-slice`, review opus nếu đụng Policy.

## PR #175 UI-07 (cần người dùng xác nhận)
Mã QR khách/shipper dựng lại được trong 24 giờ khi gửi lại cùng Idempotency-Key. Mặc định đã áp dụng: chấp nhận. Chặt hơn: replay không trả mã. Cập nhật UI-07/UI-18 trong `ui-flows` sau khi chốt. Follow-up Low: RV-02/03 (khóa con HKDF, kiểm `token_hash` khi replay, 409 khi lệch).

## Việc kế tiếp (theo D-136, ưu tiên tuần 1: 13–19/11)
1. Hoàn tất/merge #179, #181, #180, #177, S14-3 (xem trên).
2. Gỡ chặn online: DEP-02/DEP-03 sau khi người dùng mua VPS/tên miền/Cloudflare (trước 15/11; hạn cứng G1 18/11).
3. Khi S14-3 merge: S14-4 (nhập bù, báo cáo lượt QR, DEMO-04), S15-1 (QR thiết bị trong MNT).
4. Đợt FE theo kịch bản DEMO-01…08 (~20 màn: ghi thu KE-04/05, công nợ, đóng sổ, hoàn tiền, tiện ích, chốt bảo vệ, hỏi đáp, bất thường, báo cáo; danh sách nhân viên/căn, UI nhà thầu, chọn tòa bảo trì, thông báo cư dân), 2 session song song. Sau đó **session QA** (trình duyệt tích hợp + `@playwright/test` mỗi DEMO một spec có quay video; vòng 1 sau các PR lớn, vòng 2 sau FE, vòng 3 tuần nghiệm thu).
5. Đo NFR-08 trên staging; sao lưu ngoài VPS + diễn tập khôi phục; S13-3 nghiệm thu (người dùng chạy); Web Push (D-135) nếu kịp trước G2.
6. S19: bộ ảnh (100–200 ảnh có giấy phép), OCR là ứng viên cắt đầu tiên; hỏi trước khi tải tệp.
7. Tài liệu: phụ lục pháp lý một trang (A09 đã đóng), bảng giả định nghiệp vụ tiền (D-127/128/134), CR-A (`REFUND_UNIT_HAS_DEBT` trong `api-contract` §9.4a), quyển báo cáo từ 20/11, bảng FR → test.
8. Backlog: `docs/plan/backlog-open-items-13-11.md` (82 mục, chưa đối chiếu main).
9. Lưu trữ worktree/session cũ để có chỗ đĩa; đề nghị bật `auto_archive_on_pr_close`.

## Chờ người dùng
UI-07 (mặc định chấp nhận); PoC-6 iPhone/Android (14–16/11); DEP-02 VPS/domain/Cloudflare (trước 15/11); CR-002; CR-006 trước PAY-01; SePay (hoãn theo Q4); ngân sách AI; `npm audit` 3 Moderate (mặc định chấp nhận) và bỏ `wasm-unsafe-eval` khỏi CSP (mặc định bỏ); gỡ SQL Server/SSMS + pagefile sang E:; S19 ảnh; nơi giữ bản sao lưu ngoài VPS; kiểm đề cương xem có bắt buộc app mobile (hiện Responsive Web/PWA, ADR-P01).

## Session (tài khoản cũ, đã dừng; không chuyển sang tài khoản mới)
pay-m1-finish (#179), s16-2-cont (#181), s14-3-cont (S14-3), auth-ops-fixes (#175 đã merge), pay-hardening (#174 đã merge), s18-1-anomaly (#176 đã merge). Mở session mới theo nhánh trên ở tài khoản mới.

## Prompt mở coordinator mới (dán ở tài khoản mới)
> Bạn là delivery coordinator mới của Smart Apartment. Trả lời tiếng Việt, ngắn. Bước 0: `git fetch -q`; đọc `docs/plan/handoff-coordinator.md`, rồi `docs/plan/orchestration-v0.1.md` §3-§4 và `docs/plan/STATE.md`. Chạy `gh pr list --state open`, làm một vòng theo "Việc kế tiếp": theo dõi và merge PR theo D-110. Session mới: không detach, đặt model/effort, prompt dặn báo cáo cuối ≤ 400 ký tự mở đầu bằng link PR. Hỏi người dùng các mục "Chờ người dùng" một lần có mặc định. Người dùng nhắn "tiếp tục" cho từng vòng; không cron, không wake_when_done. Bàn giao khi ngữ cảnh chạm 200k.

## Prompt mở session làm tiếp (Sonnet; model/effort ghi kèm)
- **#179 (Sonnet high):** "Hoàn tất PR #179 (nhánh `claude/auth-bqt-flag`, head 5382e58): làm theo mục #179 trong `docs/plan/handoff-coordinator.md` và ghi chú `pay-hardening-handoff.md` (nếu có). Không merge; gọi opus-architect review phần auth/Policy. Báo cáo ≤ 400 ký tự mở đầu bằng link PR."
- **#181 (Sonnet medium):** "Theo dõi PR #181 (S16-2): chờ CI, sửa lỗi CI nếu có (chạy chỉ `test/ai test/tkt`), gọi opus-architect review Policy/AI, cập nhật mô tả PR với mục ASK. Không merge."
- **Review #180 (Opus qua `opus-architect`) và #177 (Sonnet):** theo mục PR tương ứng ở trên; viết kết quả vào `docs/reviews/`.
- **S14-3 (Sonnet high):** "Mở PR cho nhánh `claude/s14-3-gate-scan` (S14-3): worktree mới từ nhánh, `npm ci`, DB riêng, chạy `vitest run --no-file-parallelism test/qr` + typecheck/lint/`deps:check`/`test:authz`, PR đúng template."
- **FE đợt 1 (Sonnet high, 2 session, sau khi #179/#181 merge):** "Màn ghi thu/công nợ/đóng sổ (DEMO-01, 06)" và "Màn tiện ích/chốt bảo vệ/hỏi đáp (DEMO-04, 05, 08)"; đọc `docs/design/ui-flows-v0.1.md`, `docs/design/ui-motion-direction-v0.1.md` §8, consult `.claude/skills/ui-ux-pro-max`; chỉ phủ đường đi DEMO (D-136).
- **QA (Sonnet medium):** trình duyệt tích hợp + `@playwright/test`, từng vai, mỗi DEMO một spec có video.
