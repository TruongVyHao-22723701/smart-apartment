# Handoff — điều phối viên (coordinator), 01/12/2026 (lần 8)

Đọc trước: `docs/plan/STATE.md`, `docs/plan/final-sprint-01-12.md` (lịch 01–04/12, D-137), `AGENTS.md` § Working together
(Merge hygiene D-138). Trả lời tiếng Việt, ngắn. Người dùng cho coordinator **tự điều phối**: tự merge, tự giao việc,
tự sửa conflict/lỗi qua session sở hữu PR; chỉ dừng ở ASK (bảo mật/PII, gói, chi phí, quy tắc nghiệp vụ chưa rõ).
Không detach session con (memory người dùng). Mỗi session: Sonnet; high cho mã nghiệp vụ/FE, medium cho sửa nhỏ/conflict;
đặt effort bằng `set_session_effort` (session con do session khác tự mở thường ở medium — kiểm và nâng).

## Cách merge
- `bash scripts/pr_automerge.sh <PR...>` chạy nền: merge khi `checks` SUCCESS trên head và MERGEABLE; thoát sau mỗi merge,
  khi CI đỏ, khi conflict (để coordinator được báo). Chạy lại sau mỗi lần thoát.
- Sau mỗi merge: nhắn mọi session có PR mở chạy `npm run sync:main -- --push`.
- Không nhắn session `git reset --hard` khi worktree của nó có thể đã bị gỡ (lệnh sẽ chạm checkout chính).

## Đã merge 01/12
#183 (D-137), #179 (BQT M1), #184 (S14-3), #185 (S17 FAQ, thay #180 đã đóng), #186 (S13 UI báo cáo, thay #177), #188 (D-138).
Việc cần làm: đóng #177 (superseded by #186).

## Đang mở / đang làm (session id để SendMessage)
| Việc | PR / nhánh | Session | Ghi chú |
|---|---|---|---|
| S16-2 A1 gợi ý ticket | #181 | `local_c4a58527-fcf7-4976-96d2-d3a5948943d4` | conflict + migration trùng `20261201090000` với #185 → sync:main |
| Gợi ý đội (FR-AI-01) | #187 (dựng trên #181) | cùng session | merge SAU #181 |
| S14-4 + S15-1 | `claude/s14-4-s15-1` | `local_51333ba0-ee0f-4789-a27e-0e1a4d16c073` | WIP 4b09fbe; 2 migration mốc tròn cần đổi tên |
| FE ghi thu/công nợ/đóng sổ/hoàn tiền | `claude/fe-pay-screens` | `local_ab00f4de-7d7f-4cff-8eea-e61034dc1649` | chưa PR |
| FE nhân viên/căn/nhà thầu/thông báo | `claude/fe-admin-screens` | `local_ef7f1398-98e1-4239-ac8c-80da4d8f0fb3` | chưa PR |
| FE tiện ích/chốt bảo vệ/hỏi đáp/bất thường | `claude/fe-resident-screens` | `local_4d520c30-3f3a-4c31-96f7-b67a2cd7de1b` | mới mở |
| STATE + handoff này | #190 | coordinator | tự merge |

## Kế tiếp (theo final-sprint)
Web Push (D-135) · S19 OCR (hỏi người dùng trước khi tải bộ ảnh) · DEP-02/03 khi người dùng có VPS + Cloudflare + secret
(chiều 01/12) · QA Playwright mỗi DEMO một spec (03/12) · RC 04/12 (sao lưu + diễn tập khôi phục, tài liệu).
Follow-up đã ghi: #185 RV-04/06/07/08/10, `admin.test.ts` chưa chạy trong CI; #181 RV-03 → #187.

## Chờ người dùng
VPS/domain/Cloudflare/secret; PoC-6 điện thoại thật; xác nhận RV-03 (#185: cho phép hỏi nội quy chung có "căn hộ"/"cư dân")
và UI-07; bộ ảnh S19.

## Prompt mở coordinator mới
> Bạn là coordinator của Smart Apartment (Opus hoặc Sonnet high). Bước 0: `git fetch -q && git pull`; đọc
> `docs/plan/handoff-coordinator.md`, `docs/plan/STATE.md`, `docs/plan/final-sprint-01-12.md`. Chạy `gh pr list`, rồi
> `ListAgents`/`list_sessions` để thấy các session đang chạy (id trong bảng trên). Tự điều phối theo handoff: merge bằng
> `scripts/pr_automerge.sh`, giao việc kế tiếp khi có session rảnh, không detach. Bàn giao khi ngữ cảnh ≥ 200k.
