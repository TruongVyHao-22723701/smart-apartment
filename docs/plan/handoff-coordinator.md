# Handoff — điều phối viên (coordinator), 01/12/2026 (lần 9)

Lý do bàn giao: người dùng hết giới hạn 5h, chuyển sang account khác. Đọc trước: `docs/plan/STATE.md`,
`docs/plan/final-sprint-01-12.md` (D-137), `AGENTS.md` § Working together (D-138). Trả lời tiếng Việt, ngắn.
Người dùng cho coordinator **tự điều phối**: tự merge (D-110/D-137), tự giao việc, chỉ dừng ở ASK. Không detach session con.
Mỗi session: Sonnet; effort high cho mã nghiệp vụ/FE, medium cho sửa nhỏ/conflict (kiểm bằng `get_session`, session mở
từ thẻ thường ở medium → `set_session_effort`, người dùng phải bấm Allow). Session nào chạm ngưỡng 250k tự bàn giao.

## Cách merge
- `bash scripts/pr_watch.sh <PR...>` chạy nền: merge khi `checks` SUCCESS + MERGEABLE, **bỏ qua PR đang conflict**
  (khác `pr_automerge.sh` thoát ngay khi gặp conflict); thoát sau mỗi merge hoặc khi CI đỏ. Chạy lại sau mỗi lần thoát.
- Sau mỗi merge: nhắn session còn PR mở chạy `npm run sync:main -- --push` (nhánh có upstream khác tên thì
  `npm run sync:main` rồi `git push origin HEAD:<nhánh PR>`).
- PR dựng trên nhánh của PR khác: khi PR nền merge + xóa nhánh, GitHub **đóng** PR con (không đổi base được) → mở PR mới.
- PR có e2e chạy tay (workflow e2e): chờ e2e xanh trên đúng head rồi mới merge.
- Coordinator mở session bằng thẻ (`own_initiative`) khi lượt do sự kiện/tin nhắn session khởi động; chỉ `user_asked` khi
  người dùng vừa gõ yêu cầu.

## Đã merge 01/12 (lần 9)
#190 STATE · #181 S16-2 A1 · #191 FE admin · #194 D-139 (S19 ảnh tổng hợp) · #189 FE thu/công nợ · #193 gợi ý đội (thay #187)
· #192 FE cư dân · #197 S19 OCR (97/100 trên ảnh tổng hợp) · #196 Web Push (D-135, mặc định tắt) · #198 e2e DEMO-01…08 + sửa web.

## Đang mở (cả hai CONFLICTING sau #198 → sync main trước)
| PR | Nhánh | Còn lại | Handoff trên nhánh |
|---|---|---|---|
| #195 S14-4 + S15-1 QR | `claude/s14-4-s15-1` | Sửa finding Quan trọng: người được giao tự cấp mã QR rồi tự quét. Chốt: không đổi grant; `issue()` 403 nếu actor là assignee WO bảo trì còn mở của thiết bị; lưu `asset_qr.created_by` (sửa migration chưa merge `20261201095031_mnt_asset_qr.sql`), `scan()` từ chối mã do actor cấp; test. 4 nit → follow-up. CI xanh ở 6ad0fb2 nhưng KHÔNG merge trước khi sửa. | `docs/plan/handoff-s15-1-qr-issue.md` |
| #199 QA-11 + QA-02 (auth) | `claude/fix-demo-blockers` | Opus đã review, RV-01 đã sửa (8b94581), còn chờ opus re-check + CI. Auth ⇒ opus không còn High trước merge (D-137). | `docs/plan/handoff-fix-demo-blockers.md` (nếu session kịp ghi) |
| #200 handoff này | `claude/handoff-coord-9` | merge khi CI xanh | — |

Session cũ (account trước) đã được yêu cầu push WIP rồi dừng; kiểm `git log origin/<nhánh>` trước khi giao lại.

## Quyết định trong lần 9
- D-139: S19 dùng ảnh đồng hồ tổng hợp tự sinh; có thể thêm bộ công khai sau khi kiểm giấy phép; báo cáo ghi "chưa đánh
  giá trên ảnh thực địa".
- QR checklist (theo D-081 AQ-10): bắt quét QR chỉ cho WO bảo trì có thiết bị; WO sửa chữa từ ticket không cần.
- Việc bảo trì quá hạn: quét được trong giờ ca của ngày sau `due_date`, vẫn đúng người + thiết bị (PROPOSAL theo D-081,
  "ca" = khung giờ; chưa ghi declog — ghi nếu người dùng xác nhận).

## Kế tiếp
1. Giao lại #195 và #199 (session mới, Sonnet high), merge khi xanh; #199 cần opus re-check xong.
2. QA tiếp: kiểm `docs/plan/qa-findings-0312.md` (QA-16, QA-28 chờ #195; QA-11/QA-02 ở #199) và spec DEMO nào còn
   `fixme`/thiếu. Session "QA tiếp" lần trước bị người dùng xóa trước khi chạy — hỏi người dùng có mở lại không.
3. DEP-02/03 khi người dùng có VPS + domain + Cloudflare + secret (khóa VAPID Web Push tạo trên VPS); nếu không: demo LAN.
4. Đóng băng mã tối 03/12; RC 04/12: sao lưu + diễn tập khôi phục, tài liệu (phụ lục pháp lý, bảng FR → test, báo cáo).
5. Cập nhật `docs/plan/STATE.md` (vẫn ghi 13/11, đã cũ) + một dòng `state-history.md`.
Follow-up đã ghi: #185 RV-04/06/07/08/10; `admin.test.ts` chưa chạy trong CI; 4 nit #195; retention `gate_scan_log`;
S19 bảng `ocr_attempt` (cần CR).

## Chờ người dùng
VPS/domain/Cloudflare/secret; PoC-6 điện thoại thật (QR, Web Push); xác nhận RV-03 (#185) và UI-07; xác nhận quy tắc
việc quá hạn ở trên.

## Prompt mở coordinator mới
> Bạn là coordinator lần 10 của Smart Apartment. Bước 0: `git fetch -q && git pull`; đọc `docs/plan/handoff-coordinator.md`
> (nếu PR #200 chưa merge: `git show origin/claude/handoff-coord-9:docs/plan/handoff-coordinator.md`), `docs/plan/STATE.md`,
> `docs/plan/final-sprint-01-12.md`. Chạy `gh pr list`; merge bằng `bash scripts/pr_watch.sh <PR...>` chạy nền; giao lại
> #195, #199 theo bảng; không detach; bàn giao khi ngữ cảnh ≥ 200k. Trả lời tiếng Việt, ngắn.
