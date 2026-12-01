# Review — S16-2 A1 gợi ý ticket (reviewer: Claude opus-architect, 13/11/2026)

**Scope:** diff `origin/main...HEAD` của PR #181: Policy/authz, AI Gateway và `payload-guard.ts`, migration `ai_suggestion`, BR-753, FE `TicketDetail.tsx`.
**Branch + commit SHA reviewed:** `claude/s16-2-ticket-suggest-v2@4668602`.
**Not reviewed:** không chạy test; chỉ đọc diff và các tệp chính.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Medium | `ai/a1/suggestion.service.ts` `forTicket` | Gợi ý đã lưu vẫn được trả khi Kill Switch bật | FACT: api-contract (Kill Switch ⇒ gợi ý A1 trả 403 `AI_STOPPED`) | Kiểm Kill Switch trước khi trả dòng đã lưu |
| RV-02 | Medium | `web/features/tkt/TicketDetail.tsx` | "Dùng gợi ý" ghi mã vào ô chữ tự do; cặp gợi ý/quyết định lệch (BR-755) | FACT: mã nguồn | `SelectField` theo `CATEGORY_LABEL` |
| RV-03 | Medium | FR-AI-01 | Chưa gợi ý đội xử lý (thiết kế đã bỏ, SRS yêu cầu) | FACT: SRS và api-contract | Ghi ASK |
| RV-04 | Low | `suggestion.service.ts` `decide` | Tra id trước khi kiểm vai: cư dân dò được id (404/403) | FACT | `authorizeAction` trước |
| RV-05 | Low | `ai/a1` khởi động | Huấn luyện ở request đầu chặn event loop | FACT sai: `AiA1Module.onModuleInit` đã huấn luyện sẵn | Không cần |
| RV-06 | Low | `suggestion.service.ts` `generate` | Lần chạy dưới ngưỡng ghi hai dòng usage | FACT | Gộp trạng thái |
| RV-07 | Low | `GET .../ai-suggestions` | GET có tác dụng phụ (lưu dòng, cảnh báo; cảnh báo đã dedupe) | FACT | Theo dõi |
| RV-08 | Low | migration `ai_suggestion` | Thiếu CHECK `ml_local` phải có `confidence` | FACT | Thêm CHECK ở migration sau |
| RV-09 | Low | FE `recordDecision` | Nhóm dài hơn 40 ký tự làm mất cặp đánh giá | FACT | Hết khi RV-02 sửa (trừ giá trị cũ) |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT | Đúng hợp đồng API | `AiGateway.assertNotStopped`, thêm ca test; `a1-suggest` + `gateway` 26/26 PASS |
| RV-02 | ACCEPT | Đọc mã | Ô chọn, giữ giá trị cũ ngoài danh sách; `TicketPage.test.tsx` 14/14 PASS |
| RV-03 | DEFER | DBML không có cột đội; cần người dùng quyết | ASK trong PR, mặc định hoãn |
| RV-04 | ACCEPT | Đọc mã | `authorizeAction` đầu `decide`; typecheck PASS, test API để CI |
| RV-05 | REJECT | `a1.module.ts` gọi `a1Model()` ở `onModuleInit` | Không |
| RV-06 | DEFER | Chỉ ảnh hưởng số đếm | Sau bảo vệ |
| RV-07 | DEFER | Ảnh hưởng nhỏ, đúng thiết kế đã chọn | Không |
| RV-08 | DEFER | Mã luôn ghi `confidence` cho `ml_local` | Sau bảo vệ |
| RV-09 | DEFER | Phần còn lại chỉ với giá trị chữ tự do cũ | Không |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | YES | Reviewed at `claude/optimistic-villani-ca6f69` 32f0ea2. `forTicket` gọi `AiGateway.assertNotStopped('a1')` khi đã có dòng `ml_local`/quyết định ⇒ 403 `AI_STOPPED` + ghi `refused_kill_switch`; cờ tắt/trạng thái lỗi không chặn đọc dòng đã lưu. Có ca test mới. Dòng baseline của ticket đã đóng vẫn trả khi Kill Switch bật: chấp nhận được vì đó là luật từ khóa, không phải AI. |
| RV-02 | YES | 32f0ea2. Ô "Nhóm sự cố" giờ là `SelectField` theo `CATEGORY_LABEL` (9 mã, trùng `CATEGORIES` của DS-6), giữ giá trị cũ ngoài danh sách; "Dùng gợi ý" chọn đúng mã. Đồng thời khép RV-09 với dữ liệu mới. |
| RV-04 | YES | 32f0ea2. `decide` gọi `authorizeAction` trước khi kiểm id và tra DB ⇒ người không có quyền luôn nhận 403, không dò được id. |

## Needs the user
Mặc định: 9 nhóm ticket giữ chỗ (giữ, PROPOSAL); ngưỡng 0,5 (giữ); Kill Switch với gợi ý đã lưu ⇒ 403 (đã làm); gợi ý đội của FR-AI-01 (hoãn).

## Checkpoint
Done: 0 High, 3 Medium; RV-01, RV-02, RV-04 đã sửa. Open: RV-03 chờ người dùng; re-check. Next: CI xanh rồi merge theo D-110.
