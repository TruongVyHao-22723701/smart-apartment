# Review — L0A-13 tổng hợp PoC (Claude, 31/10/2026)

**Scope:** PR #63 "docs(poc): summarize l0a poc results" (T08-L0A-13): `docs/poc/poc-results-v0.1.md`, `docs/plan/STATE.md` (một dòng). Đối chiếu brief `docs/handoff/codex/slice-00-l0a.md` §6 (T08-L0A-13) và §8, queue `docs/handoff/codex/queue-l0a.md` §3.4b, `research/decision-log.md` (D-097, D-101…D-105), `package.json` gốc và của `apps/api`, `apps/web`, `compose.yaml`, CR-003.
**Branch + commit SHA reviewed:** `codex/l0a-13-poc-summary@8b07172` (base `main@b26b3d9`). Số dòng dưới đây theo tệp tại 8b07172.
**Not reviewed:** không chạy lại test/DB/CI cục bộ; không mở log từng bước của CI run 41176127446 (chỉ kiểm kết luận run); không kiểm lại số đo của các PR cũ (#28…#41) ngoài số test của #60.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Đã kiểm, không có lỗi (FACT, 31/10/2026)

- 15 task L0A đều có dòng bằng chứng (dòng 143-159); tiêu đề và trạng thái MERGED của #22, #24, #28, #31, #34, #38, #39, #40, #41, #42, #48, #49, #51, #52, #53, #56, #57, #58, #60, #61, #62 khớp task được gán (`gh pr view`).
- D-104 có trên `main` (decision-log dòng 112): chấp nhận nghiệm thu NT-A2 theo kiểm mẫu review #57, không tuyên bố rà đủ 1520 dòng, không đóng L0A. D-105 (dòng 113): seed `BQL_HEAD` global. Bản PR mô tả đúng cả hai.
- PoC-2: pg-boss không đạt, dùng `SKIP LOCKED` tự dựng, D-097 Q1 ghi nhận; đúng brief §8 ("đã chọn dự phòng và ghi decision-log").
- Không còn hướng dẫn đặt `AUTHZ_ALLOW_MISSING_FIXTURE`: chỉ dòng 23 nêu cờ đã gỡ ở #58; dòng 51 và 180 dặn không đặt cờ.
- Không chỗ nào ghi L0A đã đóng (dòng 4, 7, 23, 195, 246; dòng STATE mới).
- Lệnh TASK-009 khớp script trên `main`: `lint`, `typecheck`, `format:check`, `deps:check`, `build`, `openapi:check`, `test`, `test:authz`, `db:reset`, `db:migrate`, `db:types:check`, `env:init`; `apps/api` và `apps/web` dùng `vitest run` nên lọc `-- job-queue` hợp lệ; service `db` có trong `compose.yaml` (`postgres:17.10-bookworm`); `.nvmrc` = 22.23.2; `db/seed/verify-deterministic.mjs`, `tests/authz/compare_fixture.py`, các tệp test, ảnh 375/1280 px đều có.
- CI run 41176127446 là `push` trên `main`, `success`, headSha `b26b3d9` (= `origin/main` hiện tại). Số test #60 (API 141/141, web 40/40) khớp thân PR #60.
- CR-C (chữ 422 ở brief L0A-8/api §10.1) và CR-L (L14-04 `ticket.close`) được ghi là lệch cần CR, không sửa `docs/design/**`. STATE chỉ thêm một dòng, đúng phạm vi queue §3.4b.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| L13-01 | Medium | `docs/poc/poc-results-v0.1.md:113-139` (bảng bàn giao) | Thiếu ba việc L0A-9 đã hoãn: (a) dọn tệp tải lên chưa gắn (PROPOSAL 24 giờ, làm ở lát có job retention); (b) máy chủ không xóa EXIF (ngoài SRS, chủ ý không làm), là giới hạn riêng tư cần ghi rõ; (c) giới hạn 5/10 MB chưa đo với ảnh điện thoại thật (D-103 ghi UNKNOWN). Dòng 139 chỉ nói nối ImagePicker. Thiếu (a) thì tệp mồ côi bị quên khi lên lát nghiệp vụ. | FACT: STATE `main` dòng 12 ("Hoãn: dọn tệp chưa gắn (PROPOSAL 24 giờ, lát có job retention), xóa EXIF (ngoài SRS, không làm)"); CR-003 dòng 149-150; D-103 ghi chú "Con số 5/10 MB chưa đo ảnh điện thoại thật (UNKNOWN)". | Thêm 3 hàng: (a) "Dọn `file_object` chưa gắn sau 24 giờ (PROPOSAL)" → lát có job retention (S13 hoặc consumer đầu của FILE); (b) "Không xóa EXIF (ngoài SRS, CR-003/security §10); muốn xóa phải có CR yêu cầu" → ghi nhận; (c) "Đo 5/10 MB với ảnh điện thoại thật" → `L0B-8` hoặc consumer ảnh đầu tiên. |
| L13-02 | Low | `docs/poc/poc-results-v0.1.md:3, 17, 46, 192, 197-199` | Tiêu đề dòng 3 ghi "ĐÃ DUYỆT KẾT LUẬN (D-097)", còn ô PoC-3 ghi "ĐẠT cổng L0A". Kết luận ĐẠT của PoC-3 chưa được người dùng chốt: D-097 Q1 chỉ nói "PoC-3 chỉ chốt sau L0A-14"; D-104 chỉ chấp nhận cách nghiệm thu NT-A2. Dòng 7 có ghi "PROPOSAL tổng hợp", nhưng người đọc bảng tóm tắt dễ hiểu là đã duyệt. | FACT: decision-log D-097, D-104 (dòng 105, 112). | Ghi "(PROPOSAL, chờ người dùng chốt cùng Q7)" vào ô PoC-3 dòng 17 và dòng 46; thêm "chốt PoC-3 ĐẠT" vào hàng điều kiện dòng 192 và đoạn đề xuất quyết định dòng 197-199. |
| L13-03 | Low | `docs/poc/poc-results-v0.1.md:39`, bảng bàn giao | "Lệch một phần D-080, plan §14 cần người dùng chấp nhận" là câu có từ #42 (dòng 37 trên `main`). D-097 Q1 đã chấp nhận PoC-2 kèm câu này, nên tình trạng "chờ chấp nhận" giờ không rõ. Benchmark ~1.000 căn cũng chưa có hàng riêng trong bảng bàn giao (chỉ có L4-18/L4-19). | FACT: D-097 Q1 "chấp nhận kết luận PoC-1, 2, 4, 7"; ASSUMPTION: người dùng duyệt Q1 với văn bản đó. | Mặc định: đổi thành "đã chấp nhận cùng PoC-2 ở D-097 Q1; số đo làm ở `S06-4`" và thêm hàng bàn giao "Benchmark chunk 10/50/100 với ~1.000 căn" → `S06-4`. Nếu tác giả cho rằng D-097 chưa bao gồm việc này thì đưa vào danh sách Q7. |
| L13-04 | Low | `docs/poc/poc-results-v0.1.md:161-163, 189-195, 247` | Văn bản nói bảng re-check của #57 cho các sửa Low ở #61 còn trống, nhưng bảng điều kiện đóng L0A không có bước này. Theo D-092/D-094, re-check là bước của chu trình review; nếu bỏ ra ngoài bảng thì Q7 có thể được trình khi vòng review chưa đóng. | FACT: `docs/reviews/claude-l0a-14.md:81` "PR #61 trả lời các Low vẫn cần reviewer re-check"; D-104 "không thay thế re-check các sửa lỗi Low ở PR #61". | Thêm hàng "Re-check Low L0A-14 (#61) trong `claude-l0a-14.md`" → reviewer (Claude/opus) điền trước khi trình Q7. Không phải điều kiện của brief §8, chỉ là bước nên làm trước. |
| L13-05 | Low | `docs/poc/poc-results-v0.1.md:23, 157, 191` | Các câu "bản cập nhật cuối này chưa merge" sẽ sai ngay khi PR merge vì không có số PR. | FACT: văn bản tự tham chiếu, không ghi số PR. | Ghi "PR #63" thay cho "PR chứa bản cập nhật cuối này"; giữ nhãn trạng thái theo ngày 31/10/2026. |
| L13-06 | Low (Info) | `docs/poc/poc-results-v0.1.md:167` | Brief §6 giao L0A-13 bổ sung lệnh build/test vào `AGENTS.md` Tooling; queue §3.4b thu hẹp phạm vi chỉ còn `docs/poc/**` và STATE. `AGENTS.md` Tooling trên `main` đã có các lệnh đó, nên đầu ra này đã có sẵn, nhưng PR không nói rõ. | FACT: brief dòng 343-344; queue dòng 136; `AGENTS.md` mục Tooling. | Thêm một câu: "Đầu ra AGENTS Tooling của brief đã có trên `main`; PR này không sửa AGENTS theo queue §3.4b." |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| L13-01 | ACCEPT | Đối chiếu STATE `main` dòng 12, CR-003 dòng 149-150 và D-103: ba mục hoãn L0A-9 đúng là thiếu trong bảng bàn giao. | Thêm 3 hàng bàn giao: dọn `file_object` chưa gắn sau 24 giờ (PROPOSAL) → `S13`/consumer FILE đầu; không xóa EXIF → ghi nhận, cần CR nếu muốn; đo 5/10 MB ảnh điện thoại thật → `L0B-8`/consumer ảnh đầu. |
| L13-02 | ACCEPT | D-097 Q1 chỉ nói PoC-3 chốt sau L0A-14; D-104 chỉ chấp nhận cách nghiệm thu NT-A2. | Ô PoC-3 (bảng tóm tắt và mục PoC-3) ghi "PROPOSAL, chờ người dùng chốt cùng Q7"; hàng điều kiện PoC và đoạn đề xuất quyết định thêm "chốt PoC-3 ĐẠT". |
| L13-03 | ACCEPT | D-097 Q1 chấp nhận PoC-2 với văn bản có câu lệch D-080. | Đổi thành "đã chấp nhận cùng PoC-2 ở D-097 Q1; số đo làm ở `S06-4`"; thêm hàng bàn giao benchmark ~1.000 căn → `S06-4`. |
| L13-04 | ACCEPT | Re-check Low #61 đã điền trong `docs/reviews/claude-l0a-14.md` (PR #65, đã merge). | Sửa đoạn sau bảng 15 task; thêm hàng "Re-check Low L0A-14 (#61)" vào bảng điều kiện, trạng thái đã xong. |
| L13-05 | ACCEPT | Văn bản tự tham chiếu không có số PR. | Ghi "PR #63" ở ba chỗ. |
| L13-06 | ACCEPT | `AGENTS.md` Tooling trên `main` đã có các lệnh build/test. | Thêm một câu ở mục lệnh kiểm TASK-009. |

Ghi chú: Claude sửa thay Codex theo yêu cầu người dùng (31/10/2026, "hãy hoàn thiện và đóng LOA"); Codex chưa trả lời review. Cùng lượt sửa hai câu lỗi thời ở `tests/authz/fixtures/README.md` (NT-A2 và seed BQL global đã chốt D-104/D-105). L14-04 (CR-L) đã có ở bảng lệch và bảng bàn giao, không đổi.

## Re-check (reviewer, after fixes)
**Re-checked at:** `codex/l0a-13-poc-summary@16bc2c4` (commit sửa `16bc2c4`, sau merge `origin/main` `9f00923` gồm #64/#65), ngày 31/10/2026. Số dòng theo tệp tại 16bc2c4.

| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| L13-01 | YES | `poc-results-v0.1.md:140-142` có đủ 3 hàng: dọn `file_object` 24 giờ (PROPOSAL) → `S13`/consumer FILE đầu; không xóa EXIF → ghi nhận, cần CR (khớp security §10 dòng 275 "không nén hay xóa EXIF" và CR-003 dòng 149); 5/10 MB chưa đo ảnh thật (D-103 UNKNOWN) → `L0B-8`/consumer ảnh đầu. |
| L13-02 | YES | Ô PoC-3 dòng 17 và mục PoC-3 dòng 46 ghi "PROPOSAL, chờ người dùng chốt cùng Q7"; dòng 196 và 202-204 thêm "chốt PoC-3 ĐẠT". Tiêu đề dòng 3 giữ nhãn D-097 (lịch sử), dòng 4 vẫn ghi "PoC-3 chốt sau L0A-14" và dòng 7 ghi PROPOSAL, nên không còn đọc nhầm là đã duyệt. |
| L13-03 | YES | Dòng 39 ghi "đã chấp nhận cùng PoC-2 ở D-097 Q1"; hàng bàn giao benchmark ~1.000 căn → `S06-4` ở dòng 143 (khớp plan SQ-3 `S06-4`). Ghi chú nhỏ: dòng 39 lặp hai lần "S06-4", chỉ là câu chữ. |
| L13-04 | YES | Dòng 165-167 và hàng điều kiện dòng 199 dẫn re-check L14-01…04 ở `docs/reviews/claude-l0a-14.md` mục "Kiểm lại" (dòng 54-67), PR #65 MERGED 31/10/2026 (`gh pr view 65`). Còn sót: Checkpoint dòng 252 vẫn ghi "Re-check Low của reviewer không tự được điền sau merge #61" (xem L13-07). |
| L13-05 | YES | "PR #63" ở dòng 23, 161, 195; không còn câu "chưa merge" tự tham chiếu. |
| L13-06 | YES | Dòng 172 thêm câu "Đầu ra AGENTS Tooling của brief §6 đã có sẵn trên `main`"; không sửa `AGENTS.md`. |
| README fixture | YES | `tests/authz/fixtures/README.md:49-50` và `:95` khớp D-104 (chấp nhận NT-A2 theo kiểm mẫu #57) và D-105 (seed `BQL_HEAD` global), đều thuộc PR #62 (`4d02f05`); không tuyên bố rà đủ 1520 dòng, không đóng L0A. Đóng nhận xét lỗi thời ở `claude-l0a-14.md:64`, `:100`. |
| L13-07 (mới) | Low, đã sửa ở 92eb791 (Claude thay Codex) | `poc-results-v0.1.md:252` (Checkpoint, Câu hỏi mở) còn câu lỗi thời về re-check #61, mâu thuẫn dòng 165-167/199. Đề nghị đổi thành "Re-check Low #61 đã xong (`claude-l0a-14.md`, PR #65)". Không chặn merge. |

Kiểm thêm: không chỗ nào ghi L0A đã đóng (dòng 4, 7, 23, 191, 200, 251-253); không gắn nhãn APPROVED mới (dòng 5, 96, 137, 251 chỉ nói không đổi APPROVED); diff 16bc2c4 chỉ chạm `docs/poc/`, review này và README fixture.

## Needs the user

- **Q7, đóng L0A:** không thuộc PR này. Sau khi #63 merge và CI `main` xanh, người dùng quyết định. Mặc định đề xuất: đóng L0A sau khi sửa L13-01, re-check xong #61 (L13-04), và chốt PoC-3 ĐẠT cùng lúc (L13-02).
- **CR tài liệu cho CR-C (422) và CR-L (`ticket.close` → `ticket.update`):** cần người dùng duyệt vì đụng nội dung APPROVED. Mặc định: gộp vào một PR CR nhỏ sau khi đóng L0A, trước S01.

## Checkpoint

- **Đã xong:** review PR #63 tại 8b07172. Kiểm 15 task và số PR, D-104/D-105, CI `main`, lệnh TASK-009 so với `package.json`, cờ fixture và nhãn đóng L0A.
- **Quyết định:** không có; reviewer không sửa tài liệu được review.
- **Câu hỏi mở:** Q7, CR-C/CR-L (mục trên).
- **Bước tiếp:** tác giả trả lời L13-01…06 trong tệp này; sửa L13-01 trước merge; reviewer re-check.
- **Re-check (31/10/2026, `codex/l0a-13-poc-summary@16bc2c4`):** L13-01…06 YES; README khớp D-104/D-105; 0 High/Medium mở; một Low mới L13-07 (Checkpoint dòng 252 lỗi thời), không chặn merge.
- **Kết luận:** CHẤP NHẬN CÓ SỬA. Không có High; một Medium (L13-01) cần sửa trước merge; các Low có thể sửa cùng lượt.
