# Handoff — điều phối viên (coordinator), 01/12/2026 (lần 10 → lần 11)

Lý do bàn giao: người dùng quay lại account 1. Đọc trước: `docs/plan/STATE.md`,
`docs/plan/final-sprint-01-12.md` (D-137), `AGENTS.md` § Working together (D-138). Trả lời tiếng Việt, ngắn.
Người dùng cho coordinator **tự điều phối**: tự merge (D-110/D-137), tự giao việc, chỉ dừng ở ASK. Không detach
session con (kể cả khi hook `detach-reminder` nhắc).

## Đã xong ở lần 10
| PR | Nội dung | Commit trên `main` |
|---|---|---|
| #200 | handoff lần 9 + `scripts/pr_watch.sh` | `891e0e7` |
| #195 | S14-4 + S15-1 QR (session khác merge) | `70dac38` |
| #199 | QA-11, QA-02, auth (session khác merge) | `c56bff3` |
| #201 | STATE sau #198 | `36ddf44` |
| #202 | QA-24, QA-30/31 (seed tiện ích, hỏi đáp cho dev/CI), QA-19 | `457cd67` |
| #203 | QA-12: CSKH chọn Kỹ thuật theo họ tên (D-140, opus không High/Medium) | `534d109` |

Người dùng đồng ý QA-12 và QA-19 ngày 01/12. Spec DEMO-01…08 đủ, không có `fixme`/`skip`. QA không còn lỗi chặn demo.

## Đang mở
- #204 (`claude/state-coord-10b`): STATE, state-history và handoff này. Merge khi `checks` xanh.
- Không còn session con nào đang chạy ("QA đợt 2", "QA đợt 3", "Kết nối GitHub project" đã dừng).

## Cần kiểm ngay
- `e2e` trên `main` tại `534d109` (run 46609820687) **đỏ** ở DEMO-01, `demo-01.spec.ts:130`, không thấy nút
  `Xem lô #1` (21/22 đạt). Đã cho chạy lại job lỗi ngày 01/12, **chưa có kết quả**; `ci` cùng commit lúc đó còn chạy.
- Lỗi này lặp nhiều lần (xem `docs/plan/lessons.md`; cả ở #202, chạy lại thì đạt). Nên sửa trước khi đóng băng mã
  (PROPOSAL: tìm cuộc đua khi tải danh sách lô ở `FeeBatchPage.tsx` hoặc cho spec chờ đúng dữ liệu; chưa điều tra).

## Còn task (đến RC 04/12)
| # | Việc | Phụ thuộc |
|---|---|---|
| 1 | Sửa lỗi chập chờn DEMO-01 | không |
| 2 | Diễn tập khôi phục sao lưu một lần, lưu biên bản (`ops/backup/README.md` §5, `restore-check.sh`); chưa thấy biên bản | không (máy dev) |
| 3 | Tài liệu RC: phụ lục pháp lý, bảng FR → test, quyển báo cáo; chưa rà phần nào đã có | người dùng duyệt |
| 4 | DEP-02: viết workflow deploy SSH, dựng VPS (`ops/deploy/README.md`) | VPS, domain, Cloudflare, secret |
| 5 | DEP-03: cách nạp dữ liệu tổng hợp lên online (seed bị chặn ngoài dev/CI) | người dùng chốt |
| 6 | Demo LAN nếu chưa có VPS (`ops/https/README.md`); chưa chạy thử trong lần 10 | không |
| 7 | QA-17: lập và duyệt kế hoạch bảo trì trước ngày diễn, hiệu lực ngày diễn | trước buổi demo |
| 8 | QA mức Vừa: QA-09, 13, 25, 26, 33, 34 (không chặn; 25/26/34 đụng quyền hoặc nghiệp vụ → ASK) | người dùng muốn làm |

Mốc: đóng băng mã tối 03/12 · RC 04/12 · bảo vệ ≈ 05/12.
Follow-up: RV-02…06 của #199 (`docs/reviews/opus-pr199-demo-blockers.md`); 4 nit #195; #185 RV-04/06/07/08/10;
`admin.test.ts` chưa chạy trong CI; retention `gate_scan_log`; S19 bảng `ocr_attempt` (cần CR).

## Chờ người dùng
- VPS + domain + Cloudflare + secret (khóa VAPID Web Push tạo trên VPS). Đã hỏi, chưa trả lời có chưa.
- Kiểm thiết bị thật (PoC-6, `L0B-11`): HTTPS, cài PWA, camera/QR Android và iPhone, Web Push.
- Xác nhận RV-03 (#185), UI-07; quy tắc quét QR cho việc bảo trì quá hạn (quét trong giờ ca ngày sau `due_date`,
  PROPOSAL theo D-081, chưa ghi declog); CR-L (`ticket.close`), DR-06…18.

## Cách merge
- Chờ `checks` xanh trên đúng head; PR có `e2e` chạy thì chờ `e2e` xanh. Dùng
  `gh pr merge <n> --squash --delete-branch --match-head-commit <sha>`.
- `scripts/pr_watch.sh` chỉ xem `checks` (không xem `e2e`) và thăm dò `gh`; chỉ dùng khi quy tắc phiên cho phép.
- Sau mỗi merge: nhắn session còn PR mở chạy `npm run sync:main -- --push` (không có DB: thêm `--no-db`).
- Session con: Sonnet; mở xong kiểm effort bằng `get_session` (thường ra medium → `set_session_effort` high).
- Worktree `quirky-ritchie-764eb0` và `lucid-bassi-8ee29e` chưa xóa được ("Directory not empty"), PR đã merge.

## Prompt mở coordinator mới
> Bạn là coordinator lần 11 của Smart Apartment. Bước 0: `git fetch -q`; đọc
> `git show origin/main:docs/plan/handoff-coordinator.md` (nếu PR #204 chưa merge:
> `git show origin/claude/state-coord-10b:docs/plan/handoff-coordinator.md`), `docs/plan/STATE.md`,
> `docs/plan/final-sprint-01-12.md`. Merge #204 khi xanh, kiểm `e2e` trên `main`, rồi làm bảng "Còn task".
> Không detach; bàn giao khi ngữ cảnh ≥ 200k. Việc ASK thì hỏi. Trả lời tiếng Việt, ngắn.
