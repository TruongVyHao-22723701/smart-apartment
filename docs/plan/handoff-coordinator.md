# Handoff — điều phối viên (coordinator), 01/12/2026 (lần 11 → lần 12)

Lý do: ngữ cảnh ≈ 200k. Đọc: `docs/plan/STATE.md`, `docs/plan/final-sprint-01-12.md` (D-137), `AGENTS.md`
§ Working together (D-138). Trả lời tiếng Việt, ngắn. Không detach session con (kể cả khi hook nhắc).

## Quyết định người dùng 01/12 (lần 11)
- Làm tiếp tới khi hết task, không cần hỏi "có làm tiếp không"; đã cho chạy 6 session cùng lúc (vượt D-129 trong đợt này).
- Quyển báo cáo: chỉ làm sau khi project hoàn chỉnh, người dùng làm cùng Claude. VPS/domain/Cloudflare/secret: người dùng tự làm sau.
- DEP-03: lệnh seed riêng chạy một lần. QA-26: thêm từ chối chuyển đồ. QA-34: Trưởng BQL đọc danh sách tiện ích trong tòa.
- DEP-02: duyệt prod = chạy tay + gõ `prod <tag>`, chỉ từ `main`. Gói GitHub: không chọn (tạm giả định Pro/Team cho environment secrets).
- QA-13 phần còn lại: **được thêm** `GET /incidents/{id}/confirmers` (grant `incident.designate_confirmer` sẵn có, chỉ BQL; trả
  `user_id` + họ tên tài khoản BQL/Kỹ thuật đang hoạt động của tòa, mẫu D-140; opus review; ghi declog trong PR đó).

## Trạng thái
- Đã merge: #204, #205 (`432d920`, DEMO-01).
- #207: `checks` **đỏ** (run 46616426604, 3 test `connection-loss.test.ts`); `e2e` xanh ở `f902b3a`. Session `fix-207`
  `local_52e430c4-c629-4d05-b879-29c64f77d357` sửa test và làm luôn API `confirmers` (QA-13) trên cùng PR. Merge khi `checks` xanh,
  opus không còn High/Medium bảo mật/PII, `e2e` xanh nếu session nói cần.
- #206 (tài liệu RC): đã gỡ xung đột (`b8fcf06`); merge khi `checks` xanh. §6 của `docs/reports/rc-docs-inventory-v0.1.md` có 7
  câu chờ người dùng (hỏi sau khi merge). Kiểm lại trích dẫn bảng FR → test vào `FeePages.test.tsx`.
- Sau khi #206 merge, #208 (handoff) có thể xung đột `state-history.md`: `git merge origin/main` rồi push.

## Session đang chạy (con của coordinator 11: báo cáo KHÔNG tự về coordinator mới, tự kiểm `gh pr list`)
| Session | Nhánh | Ghi chú |
|---|---|---|
| restore-lan `local_c0891605-550f-4f60-8ac8-bf671011ec0a` | `claude/restore-drill-lan-61f0f5` | diễn tập khôi phục + checklist demo, chưa có PR |
| QA-25/26/34 tiếp `local_231ac042-0b87-4f6f-b1ca-c037298b9925` | `claude/musing-albattani-0c1389` (mã gốc `claude/qa-25-26-34-0f64b6`) | đã lấy mã bàn giao, chưa có PR; tách top-level |
| DEP tiếp `local_de44cc46-209c-440f-a0b3-ae509c8c2d61` | đẩy về `claude/dep-02-03-9b7057` | README, declog, PR, opus review |

Không bấm thẻ `task_2afe9401` trong session DEP cũ (trùng việc với "DEP tiếp").

## Kế tiếp
1. Merge #206, #208, #207; mỗi lần merge nhắn session còn PR mở chạy `npm run sync:main -- --push --no-db` (cần `node_modules`;
   worktree không có thì gộp bằng `git merge`, CI kiểm tệp sinh).
2. QA-13 `confirmers`: đã nằm trong session `fix-207`, không mở thêm.
3. Sau PR QA-25/26/34: follow-up RV-02…06 của #199, 4 nit #195, #185 RV-04/06/07/08/10 (RV-04 đã nằm trong #207), `admin.test.ts` vào CI.
   Còn lỗi sẵn: `StaffNoticesPage` đặt `loading` trong `onChange`; `FeeBatchPage` lỗi tải vẫn hiện "Đang tải".
4. Cần CR/hỏi người dùng trước: retention `gate_scan_log`, bảng `ocr_attempt` (S19).
5. Cập nhật STATE; trước đóng băng mã tối 03/12: `e2e` xanh trên `main`.

## Chờ người dùng
VPS/domain/Cloudflare/secret; thử điện thoại thật (PoC-6); QA-17 duyệt kế hoạch bảo trì trước ngày diễn; RV-03 (#185), UI-07,
quy tắc quét QR việc quá hạn, CR-L, DR-06…18. Ổ C còn ≈ 1,4 GB.

## Cách merge
Chờ `checks` xanh đúng head; PR sửa `e2e/` thì chạy `gh workflow run e2e.yml --ref <nhánh>` và chờ xanh.
`gh pr merge <n> -R TruongVyHao-22723701/smart-apartment --squash --delete-branch --match-head-commit <sha>`.

## Prompt mở coordinator mới
> Bạn là coordinator lần 12 của Smart Apartment. Bước 0: `git fetch -q`; đọc `git show origin/main:docs/plan/handoff-coordinator.md`
> (nếu PR handoff 11 chưa merge: `git show origin/claude/handoff-coord-11:docs/plan/handoff-coordinator.md`) và
> `docs/plan/STATE.md`. Merge #206, #208, #207 khi đủ điều kiện, theo mục "Kế tiếp". Không detach; bàn giao khi ngữ cảnh ≥ 200k.
> Việc ASK thì hỏi. Trả lời tiếng Việt, ngắn.
