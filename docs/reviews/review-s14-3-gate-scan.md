# Review — S14-3 quét hai bước tại chốt (Claude opus-architect, 13/11/2026)

**Scope:** `git diff origin/main...HEAD -- apps/api/src/modules/qr apps/api/test/qr` (`gate-scan.service.ts`, `gate.controller.ts`, `gate.service.ts`, `qr.dto.ts`, `qr.module.ts`, `gate-scan.test.ts` chỉ đọc tên ca và ca phân quyền); đối chiếu `qr.idempotency.ts`, `platform/ratelimit/*`, `auth/policy/enforcer.ts` §authorize, `auth/policy/grants.ts` (gate.scan/gate.deny), api-contract §5 dòng 89, §8 dòng 307–311, §9.2, srs FR-QR-08.
**Branch + commit SHA reviewed:** `claude/s14-3-gate-scan@196b496bcd74343beb9c45425b81141008b5a236` (worktree `beautiful-wilson-1217ed`, đã merge `main`).
**Not reviewed:** FE (`QrScanner`, `GateScanPage`) chỉ lướt; không chạy test (đang chạy nơi khác); không đọc `ResidencyHistoryReader.forUnit`, `QrSettings.enabled`, cấu hình `ValidationPipe`.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Kết luận nhanh

Không có High. Lõi đồng thời đúng (FACT, đọc mã): `UPDATE … SET remaining_uses = remaining_uses - 1 WHERE status='active' AND remaining_uses>0 AND valid_from<=now AND valid_until>now AND (gate_id IS NULL OR gate_id=?)` (`gate-scan.service.ts:200-211`); dưới READ COMMITTED, PostgreSQL chờ giao dịch đang giữ dòng, rồi đánh giá lại WHERE trên phiên bản mới (EvalPlanQual) ⇒ bên thua khớp 0 dòng; `find` sau đó (`:217`) là câu lệnh mới nên thấy trạng thái đã commit. Kiểm lại + UPDATE + insert log cùng một `tx.run` với khóa idempotency (`:137-148`). Log chỉ có `pass_id` hoặc `presented_hash`, thân idempotency gắn `hashToken` (`:134-136`), key bắt buộc (400). Bảo vệ ngoài tòa ⇒ 404 (enforcer S3; test `:551-552`); log `denied_gate` mã tòa khác không trỏ pass (`:173-175`). Grants: `gate.scan`, `gate.deny` chỉ GUARD (`grants.ts:85,88`). Cờ tắt ⇒ 409 ở cả hai bước, kiểm trong giao dịch.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Medium | `gate.controller.ts:60,78`; `rate-limit.service.ts:103-108`; `rate-limit.config.ts:50` | Giới hạn `qr_scan` gắn ở **cả** `check` và `decide`, cùng một bucket `qr_scan:u:<guard>:<gate>` (30/60 s). Trái với handoff ("chỉ bước check") và tên ca test `:590`. Hệ quả: (a) mỗi lượt quét tốn 2 ⇒ ~15 lượt hoàn chỉnh/phút/bảo vệ/chốt; (b) bộ chặn chạy **trước** phát lại idempotency, nên bảo vệ retry `decide` (mất phản hồi sau khi lượt đã bị trừ) có thể nhận 429 tới 60 s và không biết kết quả. | FACT (mã interceptor/service). Mức ảnh hưởng giờ cao điểm: ASSUMPTION. | Giữ giới hạn ở `decide` (nó cũng trả `reason`, bỏ giới hạn sẽ lách chống dò) nhưng tách bucket: `extra` = `decide:<gate>`; hoặc nâng `QR_SCAN`. Sửa handoff/test cho khớp. |
| RV-02 | Low | `gate-scan.service.ts:197-211, 280-289` | Điều kiện "người tạo còn hiệu lực cư trú" đọc qua `forUnit` ngoài khóa và **không** có trong WHERE của UPDATE ⇒ cư trú kết thúc commit giữa lần đọc và UPDATE vẫn cho qua 1 lượt (cửa sổ mili giây; quét `ResidencyEnded` đổi `status` thì UPDATE bắt được). | FACT (mã); xác suất thấp: ASSUMPTION. | Chấp nhận, ghi chú trong PR; hoặc thêm `EXISTS` cư trú vào WHERE nếu rẻ. |
| RV-03 | Low | `gate-scan.service.ts:278-279`; api §9.2 | Mã của tòa khác trả `reason:"gate"` ở `check` (khác `unknown`) ⇒ bảo vệ biết mã có tồn tại ở tòa khác. Contract liệt kê `gate` nên đúng hợp đồng; token entropy cao nên rủi ro dò thấp. | FACT. | Giữ; nêu trong PR như lựa chọn có chủ ý. |
| RV-04 | Low | `gate-scan.service.ts:128-133`; srs FR-QR-08; api §9.2 bảng | `deny` + chiều ra ⇒ 422 `VALIDATION/out_not_deniable`. §9.2 không nói về deny chiều ra; FR-QR-08 "ra chỉ ghi nhận, không khóa" ủng hộ cách hiểu này. Không mâu thuẫn "Bị từ chối không dùng 4xx" vì đây là lỗi đầu vào, không phải kết quả từ chối. | FACT (văn bản); diễn giải: PROPOSAL. | Ghi vào api §9.2 (một dòng) khi cập nhật hợp đồng ScanOutcomeDto. |
| RV-05 | Low | `qr.dto.ts:243-271`; api §9.2 mục 2 | Hợp đồng có `scanned_at` trong thân `POST /gate/scans`; DTO chưa nhận (để S14-4). Nếu `ValidationPipe` bật `forbidNonWhitelisted`, client theo hợp đồng nhận 400. | FACT (DTO); cấu hình pipe: ASSUMPTION (chưa đọc). | Kiểm cấu hình pipe; nếu cấm, thêm `scanned_at` `@IsOptional()` bị bỏ qua, hoặc ghi rõ trong PR. |
| RV-06 | Low | `gate-scan.service.ts:237-251` | Đọc `gate` và kiểm `active` trong giao dịch riêng trước `decide`; (a) cổng bị tắt giữa chừng vẫn ghi được; (b) retry cùng key sau khi cổng tắt nhận 409 thay vì kết quả cũ. | FACT. | Chấp nhận (hiếm); hoặc đọc lại cổng trong `decideIn`. |
| RV-07 | Low | `gate-scan.service.ts:136-145`; `qr.idempotency.ts:47-52` | Phản hồi lưu 24 h trong bảng idempotency có `guest_label` (PII giả lập). Giống mẫu các endpoint khác, không có mã thô. | FACT. | Không cần sửa; ghi chú. |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT | Đọc mã: cả hai bước dùng bucket `qr_scan:u:<guard>:<gate>`. | Bước `decide` dùng bucket riêng (`byGateDecide` → `decide:<gate>` trong `gate.controller.ts`); thêm khẳng định vào ca rate limit (decide vẫn qua khi bucket check cạn). Giới hạn trước replay idempotency giữ nguyên (30/phút riêng cho decide, đủ cho một chốt) |
| RV-02 | DEFER | Cửa sổ mili giây; chốt vẫn ghi nhật ký đúng thời điểm. | Ghi nhận; nếu cần siết thì thêm điều kiện cư trú vào WHERE ở S14-4 |
| RV-03 | REJECT | Đúng hợp đồng §9.2 (liệt kê `gate`); mã có entropy cao. | Không đổi |
| RV-04 | ACCEPT (giữ 422) | FR-QR-08 "ra chỉ ghi nhận". | Giữ 422; dòng bổ sung api §9.2 cần CR, nêu trong PR (không sửa tài liệu APPROVED) |
| RV-05 | DEFER | `createValidationPipe` có `whitelist` + `forbidNonWhitelisted` (`validation.ts:45-46`): client gửi `scanned_at` nhận 400. | Để S14-4 (nhập bù, `scanned_at`); ghi trong PR; FE hiện tại không gửi trường này |
| RV-06 | DEFER | Hiếm, vô hại (cổng tắt giữa chừng). | Ghi nhận cho S14-4 |
| RV-07 | REJECT | Giống mẫu các endpoint idempotency khác, dữ liệu giả lập, không có mã thô. | Không đổi |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | YES | Reviewer đọc `4f5081f`: `decide` dùng `byGateDecide` ⇒ bucket `qr_scan:u:<guard>:decide:<gate>`, tách khỏi bucket `check`; ca rate limit khẳng định `decide` không 429 khi bucket `check` cạn. Theo tác giả, `gate-scan.test.ts` 20/20, `test/qr` + `test:authz` exit 0 (reviewer không chạy lại). Giới hạn vẫn đặt trước bước phát lại idempotency: chấp nhận vì `decide` có hạn mức 30/phút riêng. |

## Needs the user
- Không có mục ASK bắt buộc. RV-04 là diễn giải FR-QR-08 (mặc định: giữ 422, ghi vào api §9.2 khi cập nhật hợp đồng).

## Checkpoint
Done: review BE S14-3 tại `196b496`. Decisions: không. Re-check RV-01 tại `4f5081f`: đã sửa, không còn High/Medium mở. Open: RV-05 (Low; pipe đã kiểm, hoãn S14-4). Next: tác giả hoàn tất PR; RV-02…RV-07 là Low.
