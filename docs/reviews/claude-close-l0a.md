# Review — đóng L0A và bắt đầu L0B, PR #66 (Claude, 31/10/2026)

**Scope:** PR #66 "docs(plan): close l0a and start l0b": `research/decision-log.md` (D-106 + dòng nhật ký), `AGENTS.md` § Active constraints và § Parallel implementation, `docs/plan/STATE.md`, `docs/handoff/codex/queue-l0b.md` (mới), `docs/handoff/codex/queue-l0a.md` (trạng thái lưu trữ), `docs/poc/poc-results-v0.1.md`. Đối chiếu brief `docs/handoff/codex/slice-01-l0b.md` §3–§9 (APPROVED, D-101), D-092, D-094, D-097, D-101, plan §8.4, `docs/reviews/claude-l0a-13.md`.
**Branch + commit SHA reviewed:** `claude/close-l0a@e65ca34` (base `main@accfa2a`, sau merge #63). Số dòng theo tệp tại e65ca34.
**Not reviewed:** không chạy build/test ứng dụng (PR chỉ sửa tài liệu). CI `checks` của PR đang chạy lúc review (IN_PROGRESS), chưa xác nhận xanh.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Đã kiểm, không có lỗi

- D-106: nhãn `USER DECISION (31/10/2026)`, nguồn trích đúng câu người dùng. Nội dung khớp bảng tóm tắt `poc-results` dòng 15-21 và đề xuất Q7 (dòng 196, 202-204). Điều kiện Q7 của D-097 đều đã có: đủ 15 task (dòng 147-163), cờ fixture đã gỡ (#58), `db:reset` chạy trong CI. CI `main` sau #63 xanh: FACT, `gh run list`, run 41180353600, `accfa2a`, success.
- D-092 ghi "Thay AS-02 … cho riêng L0A", còn D-094 là "Chạy L0A không người trực". Vì vậy việc D-106 ghi hai quyết định này hết hiệu lực là đúng phạm vi, không phải đổi APPROVED. AS-02 (người dùng merge) áp lại, khớp D-101 và AGENTS dòng 39-42.
- Hàng việc `queue-l0b`: các điều kiện "Bắt đầu khi" khớp brief §5.1. Làn và chặng khớp §5.2. WIP khớp plan §8.4 (mỗi người ≤ 1 task đang implement và ≤ 1 PR đang review). L0B-1 có opus (D-101 Q11). PR do người dùng merge. `L0B-10` vẫn bị chặn. Gói theo §4.1. Đã ghi đủ tệp nóng (`compose.yaml`, chuỗi migration, khởi động `apps/api`).
- `declog.py check`: 0 lỗi. `trace_lint.py docs`: 0 ERROR.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| CL-01 | Medium | `AGENTS.md:31-33` | Ràng buộc về **phiên bản** gói bị nới mà không ghi lại. Bản cũ ghi "Only the packages and **pinned versions** in the brief §4.1–4.4". D-092 cũng có dòng dừng "packages or **versions** outside D-089 (including the Multer bump)". Bản mới chỉ còn "Any other package … need the user's consent", nên việc nâng bản một gói đã có (ví dụ `npm audit fix` ở `L0B-12`) không còn là mục ASK rõ ràng ở nguồn ràng buộc duy nhất. | FACT: diff `AGENTS.md`. Brief §4 ("Quy tắc ghim giữ như L0A") và §6 L0B-12 ("Bản vá cần gói/phiên bản ngoài danh sách") vẫn chặn, nhưng AGENTS là nguồn chung cho cả hai agent. | Sửa thành "Packages and pinned versions: … Any other package **or version change** (including `npm audit fix`), Dockerfiles …". |
| CL-02 | Medium | `docs/handoff/codex/queue-l0b.md:78, 99` (kế thừa brief §6 L0B-1, L0B-7) | Ô "Được sửa" thiếu các tệp đăng ký bắt buộc. Theo cấu trúc hiện tại, `l0b-1` phải thêm controller vào `apps/api/src/auth/auth.module.ts` (dòng 26 `controllers: [AuthController]`) và route/menu vào `apps/web/src/App.tsx` / `apps/web/src/app/RoleShell.tsx`. `l0b-7` phải sửa `apps/web/index.html` (link manifest) và `apps/web/src/main.tsx` (đăng ký SW); thư mục `apps/web/public/` chưa có. Codex chạy theo vòng lặp không chờ, nên sẽ hoặc sửa ngoài phạm vi, hoặc dừng ngay ở task đầu. `App.tsx`/`RoleShell.tsx` lại bị cả `l0b-1` lẫn `l0b-7` sửa. | FACT: `ls`/`grep` trong worktree. Bảng đường dẫn ở brief §3 là PROPOSAL, nên queue được làm rõ mà không đổi nội dung APPROVED. | Thêm vào "Được sửa": `l0b-1`: `auth.module.ts` (chỉ đăng ký), `App.tsx`, `RoleShell.tsx` (chỉ route/menu QT-01/02). `l0b-7`: `apps/web/index.html`, `apps/web/src/main.tsx`. Ghi `App.tsx`/`RoleShell.tsx` và `app.module.ts`/`auth.module.ts` vào danh sách tệp nóng (một PR tại một thời điểm). |
| CL-03 | Low | `AGENTS.md:40-42` (phần D-092/D-094 bị xóa) | Câu "No force push, no repo-setting changes" chỉ nằm trong khối D-092/D-094, nên nay biến mất khỏi AGENTS. Không có chỗ nào khác giữ quy tắc này. | FACT: `grep -i "force\|repo setting"` trong AGENTS/CLAUDE/plan/brief L0A không có kết quả. | Thêm một dòng vào § Working together: "No force push, no repo-setting changes (branch protection, required checks) without the user." |
| CL-04 | Low | `docs/plan/STATE.md:20`; `queue-l0b.md:21` | "`L0B-2` → rồi lát `S01`" nhưng chưa nói mã `S01` cần brief riêng và người dùng gỡ D-002. AGENTS dòng 33 ghi "all code outside L0B still need the user's consent". | FACT: D-101 chỉ gỡ D-002 cho T08-L0B-*. | Ghi thêm "`S01` cần brief + người dùng duyệt trước khi code". |
| CL-05 | Low | `docs/poc/poc-results-v0.1.md:7, 23, 161, 195-198 (cột "Hành động tiếp"), 202-205, 251-252, 253` | Một số câu ở thì hiện tại vẫn nói L0A chưa đóng. Dòng 23: "PR #63 còn cần review/merge … và người dùng xác nhận đóng L0A". Dòng 7: "không đóng L0A". Dòng 202: "nếu người dùng duyệt Q7 …". Dòng 251-252: "L0A chưa đóng", "Câu hỏi mở: Q7". Dòng 253 nói "Các dòng Checkpoint **dưới đây** là hồ sơ trước khi đóng", nhưng các dòng cũ nằm **phía trên** (250-252), chỉ dòng 254 ở dưới. Tiêu đề dòng 3 đã gỡ được mâu thuẫn, nhưng mục tiêu "không còn mâu thuẫn" chưa đạt. | FACT: nội dung tệp tại e65ca34. | Dòng 23: thay câu cuối bằng "PR #63 đã merge; L0A đóng ở D-106". Dòng 7 và 202: thêm "(lịch sử, trước D-106)". Dòng 195-197: đổi cột "Hành động tiếp" thành "Xong". Dòng 253: đổi "dưới đây" thành "ở trên (Đã xong/Quyết định/Câu hỏi mở) và Bước tiếp". |
| CL-06 | Low | `docs/poc/poc-results-v0.1.md:197`; `research/decision-log.md:114` | D-106 ghi "CI main xanh", nhưng `poc-results` chỉ dẫn run 41176127446 (sau #62, trước #63) và vẫn ghi "Vẫn phải xanh trên main chứa bản tổng hợp sau merge". Nhận định đúng nhưng chưa dẫn bằng chứng. | FACT: run 41180353600 trên `accfa2a` (merge #63), conclusion success. | Thêm run 41180353600 vào hàng CI dòng 197 (và tùy chọn vào STATE dòng 2). |
| CL-07 | Low | `docs/poc/poc-results-v0.1.md:121` (không thuộc diff) | Bảng bàn giao ghi "`JobWorker` chưa khởi động trong `main.ts` → `S04`/`S06`". Brief §6 T08-L0B-2 (APPROVED) lại giao việc khởi động worker và scheduler trong `main.ts` cho `L0B-2`. | FACT: brief dòng 189. | Đổi đích thành `L0B-2`. Việc này khớp brief đã duyệt, không đổi kết luận PoC. |
| CL-08 | Low | `AGENTS.md:29-33, 36, 39` | (a) Khi bỏ câu "D-002 lifted for slice L0A", việc sửa lỗi trong mã L0A đã có (ngoài "Được sửa" của một task L0B) nay cần đồng ý. Điều này hợp lý nhưng chưa nói rõ. (b) Dòng 36 "(L0A closed first)" và dòng 39 "D-092 autonomy does not extend to L0B" trùng với mục mới ở dòng 40. Chỉ là văn phong. | FACT: diff. | (a) Xem "Needs the user" 2. (b) Tùy chọn: gộp dòng 39 vào dòng 40. |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| CL-01 | ACCEPT | Bản cũ ràng buộc cả phiên bản (D-089). | AGENTS: thêm "at their pinned versions" và "package or version change (including `npm audit fix`)". |
| CL-02 | ACCEPT | Kiểm tệp có thật: `auth.module.ts`, `App.tsx`, `app/RoleShell.tsx`, `index.html`, `main.tsx`. | queue-l0b §3.3/§3.5 thêm các tệp đăng ký (chỉ phần đăng ký); §2 thêm quy tắc tệp đăng ký dùng chung một PR tại một thời điểm. |
| CL-03 | ACCEPT | Câu chỉ còn trong D-092 đã bỏ. | AGENTS dòng "L0A autonomy expired" thêm "No force push, no repo-setting changes." |
| CL-04 | ACCEPT | Plan: lát S chưa gỡ D-002. | STATE và queue ghi S01 cần brief riêng và người dùng gỡ D-002; AGENTS Scope ghi tương tự. |
| CL-05 | ACCEPT (một phần) | Viết lại toàn bộ thì mất hồ sơ lịch sử. | Đổi nhãn dòng 7 thành hồ sơ trước khi đóng; dòng Checkpoint đóng L0A nói rõ các câu "chưa đóng" ở trên là hồ sơ, bỏ chữ "dưới đây" sai. |
| CL-06 | ACCEPT | `gh run view 41180353600`: success, headSha `accfa2a`. | Dẫn run trong poc-results (dòng đóng L0A) và thân PR #66. |
| CL-07 | ACCEPT | Brief L0B §6 `T08-L0B-2` giao khởi động worker/scheduler. | Bảng bàn giao: `L0B-2`, trước S04/S06. |
| CL-08 | DEFER | Văn phong, không đổi nghĩa. | Để lượt sửa tài liệu sau. |

## Re-check (reviewer, after fixes)
**Re-checked at:** `claude/close-l0a@f200466` (commit sửa `f200466`, sau `e65ca34`), ngày 31/10/2026. Số dòng theo tệp tại f200466.

| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| CL-01 | YES | `AGENTS.md:32-34`: "at their pinned versions", "Any other package or version change (including `npm audit fix`)". Ràng buộc về phiên bản đã trở lại. |
| CL-02 | YES | `queue-l0b.md:79` (l0b-1) thêm `auth.module.ts`, `App.tsx`, `app/RoleShell.tsx`, chỉ phần đăng ký. `queue-l0b.md:100` (l0b-7) thêm `apps/web/index.html`, `apps/web/src/main.tsx`. `queue-l0b.md:34` thêm quy tắc "tệp đăng ký dùng chung … một PR tại một thời điểm". `app.module.ts` không có trong danh sách, nhưng chỉ làn A (L0B-2) có thể sửa nó, nên chấp nhận. |
| CL-03 | YES | `AGENTS.md:43`: "No force push, no repo-setting changes." |
| CL-04 | YES | `STATE.md:20`, `queue-l0b.md:21` và `AGENTS.md:34` đều ghi S01 / mỗi lát S cần brief riêng và người dùng gỡ D-002. |
| CL-05 | NO (sửa một phần, còn Low, không chặn merge) | Đã sửa: dòng 7 có nhãn "hồ sơ trước khi đóng". Dòng 253 bỏ chữ "dưới đây" sai và nói rõ các câu "chưa đóng" ở trên là hồ sơ. Còn lại: dòng 23 vẫn ghi ở thì hiện tại "PR #63 còn cần review/merge … và người dùng xác nhận đóng L0A", ngay dưới bảng tóm tắt, không có nhãn lịch sử. Cột "Hành động tiếp" ở dòng 195-197 và đoạn "nếu người dùng duyệt Q7" ở dòng 202-205 cũng chưa có nhãn. Ghi chú ở dòng 253 nằm cuối tệp nên người đọc dòng 23 không thấy. Đề xuất (tùy chọn): thêm "(trước D-106)" vào câu cuối dòng 23 và vào tiêu đề đoạn dòng 202. Lý do giữ hồ sơ lịch sử của tác giả hợp lý. |
| CL-06 | YES | `poc-results:253` dẫn run 41180353600, success tại `accfa2a` (FACT, `gh run list` lúc review). Hàng CI dòng 197 vẫn chỉ dẫn run cũ, nhưng bằng chứng đã có trong tệp. |
| CL-07 | YES | `poc-results:121`: "`L0B-2` (brief L0B §6), trước `S04` / `S06`", khớp brief dòng 189. |
| CL-08 | YES (chấp nhận DEFER) | Chỉ là văn phong, không đổi nghĩa. Ý (a) chuyển thành "Needs the user" 2. |

## Needs the user
1. **Quyền tự động cho L0B.** Có cấp cho Claude quyền tự merge hoặc chạy không người trực ở L0B như D-092/D-094 không? Mặc định: **không**, giữ theo D-101 (người dùng merge mọi PR L0B).
2. **Sửa lỗi mã L0A sau khi đóng lát.** Mặc định: được sửa nếu lỗi nằm trong ô "Được sửa" của task L0B đang làm. Nếu nằm ngoài, dừng và hỏi.

## Checkpoint
- **Đã xong:** review PR #66 tại `claude/close-l0a@e65ca34`: 2 Medium (CL-01 nới phiên bản gói, CL-02 thiếu tệp đăng ký trong phạm vi queue) và 6 Low. Kiểm D-106 với `poc-results`, D-097 Q7, D-101 và CI `main` (run 41180353600 success).
- **Re-check tại `f200466`:** CL-01…04, 06, 07 YES. CL-08 chấp nhận DEFER. CL-05 NO vì mới sửa một phần (dòng 23, 195-197, 202-205 vẫn ở thì hiện tại; Low, không chặn merge). Không có finding High/Medium mới. `declog.py check` 0 lỗi.
- **Quyết định:** không ghi quyết định nào. Không sửa tệp được review.
- **Câu hỏi mở:** hai mục ở "Needs the user". Tác giả có thể sửa nốt CL-05 (tùy chọn).
- **Bước tiếp:** CI PR xanh → người dùng merge PR #66.
- **Tác giả (31/10/2026):** sửa nốt CL-05 dòng 23 và 202 của `poc-results` (nhãn "Trước D-106") sau re-check f200466.
