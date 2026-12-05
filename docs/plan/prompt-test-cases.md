# PROMPT — Bộ test case cho báo cáo khóa luận

Cách dùng: mở session Claude Code mới ở thư mục gốc repo, **model Opus 5.5, effort high**, nhánh mới tách từ
`main` (`claude/test-cases`), worktree riêng. Gõ: "Đọc E:\SmartApartment\docs\plan\prompt-test-cases.md và thực hiện."
Lưu ý: tối 04/12 có thêm SePay (`prompt-pay-sepay.md`) và RAG/soạn thông báo (`prompt-ai-rag-notice.md`) đang được code
song song; khi các PR đó merge, bổ sung test case cho chúng (đọc mục "Kiểm chứng" của hai prompt).

---

## 0. Vai trò, mục tiêu, giới hạn

Đóng vai **QA Lead / Test Analyst**. Lập **bộ test case chi tiết** cho Smart Apartment, đủ để đưa vào chương
Kiểm thử của báo cáo khóa luận, truy vết được đến FR trong SRS, và có **kết quả thực tế có bằng chứng**.

- Task này chỉ viết tài liệu: **không sửa code, test, seed, SRS, ADR**. Lỗi tìm được thì ghi vào tài liệu, không tự sửa.
- **Không bịa kết quả.** "Kết quả thực tế" và "Trạng thái" chỉ được điền khi có bằng chứng (mục 4). Chưa có
  bằng chứng thì để `Chưa chạy`. Đây là yêu cầu liêm chính học thuật, không có ngoại lệ.
- Không chạy bộ test cục bộ (D-137): kết quả tự động lấy từ CI (`gh run list/view`, job `checks` và `e2e` trên `main`).
- Viết tiếng Việt; giữ ID, tên file, tên kỹ thuật bằng tiếng Anh. Nhãn FACT / ASSUMPTION theo `AGENTS.md`.
- Nghiệp vụ SRS chưa rõ thì ghi vào mục "Câu hỏi mở", không tự quyết.

## 1. Nguồn (đọc có chọn lọc)

- `docs/requirements/srs-v0.1.md`: FR và Acceptance Criteria theo từng module. File lớn, nên giao `haiku-scout`
  trích danh sách `FR-id | tên | AC` theo module rồi làm việc trên bản trích.
- `docs/analysis/success-criteria-v0.1.md` (SC), `docs/analysis/process-catalog-v0.1.md` (quy trình P-xx).
- Test tự động đã có: `apps/api/test/**` (auth, res, fee, pay, ai, platform, db…), `tests/authz/**` (ma trận
  phân quyền NT-A), `apps/web/src/**/*.test.ts*`, `e2e/*.spec.ts`, `e2e/demo/demo-01…08.spec.ts`.
- Lỗi đã biết: `docs/plan/qa-findings-0312.md`. Phạm vi bị cắt: S20 / FR-SIM-01…04 (D-117), ghi "Ngoài phạm vi".
- Tài khoản và dữ liệu demo: seed trong `db/seed/**` (chỉ dữ liệu tổng hợp, không ghi mật khẩu vào tài liệu).

Quy mô tham khảo: khoảng 150 FR trong 16 nhóm (AI 16, AMN 9, AUD 7, AUTH 7, CFG 2, EMG 5, FEE 11, MNT 9, MTR 9,
NTF 8, OCR 3, PAY 18, QR 12, RES 16, TKT 10; SIM 4 đã cắt).

## 2. Mẫu test case (bắt buộc)

Mỗi module một bảng, theo đúng các cột sau:

| Mã TC | FR  | Tên test case | Loại | Ưu tiên | Tiền điều kiện | Các bước | Dữ liệu kiểm thử | Kết quả mong đợi | Kết quả thực tế | Trạng thái | Hình thức | Bằng chứng |
| ----- | --- | ------------- | ---- | ------- | -------------- | -------- | ---------------- | ---------------- | --------------- | ---------- | --------- | ---------- |

- **Mã TC:** `TC-<MODULE>-<số 3 chữ số>`, ví dụ `TC-PAY-001`.
- **Loại:** Chức năng · Biên · Lỗi/ngoại lệ · Phân quyền · Bảo mật · Giao diện.
- **Ưu tiên:** Cao / Trung bình / Thấp (Cao = tiền, phân quyền, dữ liệu cá nhân, luồng demo chính).
- **Các bước:** đánh số, mỗi bước một hành động người dùng có thể làm lại được.
- **Trạng thái:** `Pass` · `Fail` · `Blocked` · `Chưa chạy` · `Ngoài phạm vi`.
- **Hình thức:** `Tự động` (ghi tên file test) hoặc `Thủ công`.
- **Bằng chứng:** `Tự động` ghi `đường/dẫn.spec.ts › tên test` + run CI (số run, commit); `Thủ công` ghi tên
  ảnh chụp trong `docs/testing/evidence/` và ngày chạy.

Mỗi FR có tối thiểu: 1 TC luồng chính, và với FR có điều kiện, thêm TC biên hoặc lỗi. FR có ràng buộc vai
trò thì thêm TC phân quyền (vai trò không được phép bị từ chối).

## 3. Phân công

1. **Opus (session này) tự thiết kế TC cho các vùng rủi ro cao:** PAY, FEE (công nợ, đối soát, trùng tham chiếu,
   làm tròn tiền), AUTH và phân quyền (ma trận vai trò), RES (maker ≠ approver, D-072), TKT (vòng đời trạng thái,
   chuyển trạng thái sai), MNT, AI (kill switch, D-050; không gửi PII ra ngoài, D-022).
2. **Các module còn lại** (AMN, AUD, CFG, EMG, MTR, NTF, OCR, QR) giao cho `sonnet-engineer`, mỗi agent một nhóm
   module riêng, tự làm đúng mẫu mục 2. Opus duyệt lại, sửa chỗ thiếu biên/lỗi/phân quyền.
3. **Ánh xạ sang test tự động:** với mỗi TC, tìm test đã có phủ nó (`haiku-scout` hoặc `sonnet-engineer` grep
   theo FR-id, endpoint, tên test). Có thì Hình thức = Tự động, không có thì Thủ công.

## 4. Lấy kết quả thực tế

- **Tự động:** lấy run CI mới nhất trên `main` của `checks` và `e2e` (`gh run list --branch main`, `gh run view
<id> --log` khi cần tên test). Test xanh → `Pass`; đỏ → `Fail` kèm trích lỗi; test chập chờn ghi rõ.
- **Thủ công:** **không tự đánh Pass.** Xuất danh sách TC thủ công (ưu tiên Cao trước) thành checklist trong
  `docs/testing/manual-run-checklist.md` để người dùng hoặc session bấm demo thực hiện trên web, rồi điền kết
  quả và ảnh. Nếu session này có trình duyệt và môi trường chạy được, có thể tự chạy TC thủ công, chụp ảnh
  bằng chứng, ghi ngày giờ; không chạy được thì để `Chưa chạy`.
- TC nào `Fail`: ghi mã lỗi (đối chiếu `qa-findings-0312.md`, lỗi mới đặt `BUG-xxx`) và mức độ.

## 5. Đầu ra

1. `docs/testing/test-cases-v0.1.md`:
   - §1 Phạm vi, môi trường (commit, ngày, trình duyệt, thiết bị), chiến lược kiểm thử (đơn vị, API, phân quyền, e2e, thủ công).
   - §2 Bảng test case theo module (mẫu mục 2).
   - §3 **Ma trận truy vết FR → TC** (mỗi FR, kể cả FR không có TC thì ghi lý do).
   - §4 **Tổng hợp**: số TC theo module × trạng thái, tỷ lệ Pass, độ phủ FR (%), tỷ lệ tự động/thủ công.
   - §5 Danh sách lỗi tìm được (mã, TC, mức độ, trạng thái sửa).
   - §6 Câu hỏi mở và hạn chế (ghi trung thực: dữ liệu tổng hợp, chưa thử thiết bị thật nếu chưa làm…).
2. `docs/testing/manual-run-checklist.md` (mục 4).
3. (Tùy chọn, nếu người dùng yêu cầu) bản Excel `docs/testing/test-cases-v0.1.xlsx` cùng nội dung, để dán vào báo cáo.

Trước khi báo xong: `python .claude/skills/doc-trace-lint/scripts/trace_lint.py docs` phải 0 ERROR (mọi FR-id
trích dẫn phải tồn tại; ô đầu bảng là `TC-…`, không phải FR-id). Mở PR chỉ gồm tài liệu, điền đủ template;
cập nhật `docs/plan/STATE.md` (Next) và một dòng `docs/plan/state-history.md` §1; chạy `session-retro`.

## 6. Checkpoint cuối

Báo ngắn trong chat: số TC, số Pass/Fail/Chưa chạy, độ phủ FR, lỗi mức Cao mới phát hiện, và việc người dùng
cần làm tiếp (chạy checklist thủ công).
