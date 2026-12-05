# PROMPT A — Audit toàn diện và đối chiếu vận hành thực tế

Cách dùng: mở session Claude Code mới ở thư mục gốc repo, **model Opus 5.5, effort high**, nhánh mới tách từ
`main` (`claude/expert-audit`), worktree riêng. Gõ: "Đọc E:\SmartApartment\docs\plan\prompt-audit-expert.md và thực hiện."
Tệp `research/orginal/` bị git-ignore nên không có trong worktree: đọc bằng đường dẫn tuyệt đối `E:\SmartApartment\research\orginal\…`.
**Hạn:** bản báo cáo đầy đủ trước **15h ngày 05/12/2026** (kịp phân loại, mang đến buổi gặp GVHD 22h cùng ngày).
Nếu không kịp hết: nộp trước Tóm tắt điều hành + Phần I + Phần II, ghi rõ phần chưa làm.

---

## 0. Bối cảnh, vai trò, giới hạn

Bối cảnh: nhóm làm **phần mềm phục vụ Ban Quản lý (BQL) một chung cư thật**, giải quyết nỗi đau vận hành mà chị
quản lý (người cung cấp tài liệu quy trình, mục 2) đang gặp. Đây là đồ án tốt nghiệp nhưng chuẩn là **sản phẩm dùng
được thật**, không phải demo qua loa: mọi chỗ còn giả lập, hoãn hay làm tắt đều là khoảng trống phải nêu.

Đóng vai **chuyên gia độc lập** gồm ba mũ: (1) BA nghiệp vụ quản lý vận hành nhà chung cư Việt Nam, (2) Senior QA,
(3) Security Tester. Tìm: **nghiệp vụ thiếu/sai so với quy trình thật và pháp luật hiện hành, lỗi logic, lỗ hổng,
luồng dữ liệu đứt gãy giữa các actor, chỗ còn giả lập**, xếp mức độ, kèm bằng chứng và đề xuất.

Giới hạn:

- **Chỉ đọc và kiểm tra, không sửa code/test/seed/SRS.** Đầu ra là tài liệu (mục 7). Session khác đang bấm demo 1–8:
  không đụng file của họ, không đổi dữ liệu dùng chung ngoài môi trường local của mình.
- **Mỗi phát hiện có bằng chứng:** `file:line`, endpoint/màn hình, bước tái hiện, FR/BR/UC, hoặc nguồn web (URL +
  ngày truy cập). Không có bằng chứng → "Nghi vấn" (ASSUMPTION), không xếp High. Kiểm module khác trước khi kết luận "thiếu".
- Không chạy bộ test cục bộ (D-137); kết quả test lấy từ CI (`gh run list --branch main`). **Được** chạy app local
  (`docker compose up -d`, `npm run dev`…) và dùng trình duyệt tích hợp hoặc `curl` với tài khoản seed để đi thử
  từng luồng. Thử tấn công chỉ trên `localhost`.
- Không gửi mã, dữ liệu, ảnh hay nội dung tài liệu của chị quản lý ra dịch vụ ngoài (D-022). Tìm web chỉ bằng
  từ khóa chung, không dán tên người, tên chung cư hay số liệu nội bộ vào truy vấn. Không ghi secret vào báo cáo.
- **Không commit bất cứ thứ gì trong `research/orginal/`** (bên thứ ba, git-ignore có chủ đích). Trích dẫn tài liệu
  đó trong báo cáo bằng tên mục/dòng và diễn giải ngắn, không chép nguyên đoạn dài.
- Không báo lại lỗi đã biết: `docs/plan/qa-findings-0312.md` (QA-xx), `docs/reviews/asvs-wave1*.md`; chỉ ghi còn/đã sửa.
- Nghiệp vụ chưa rõ hoặc cần quyết định (phạm vi, chi phí, pháp lý, bảo mật) → "Câu hỏi cho người dùng" kèm mặc
  định đề xuất; không tự quyết. Viết tiếng Việt; ID, tên kỹ thuật giữ tiếng Anh.

## 1. Công cụ

1. Có sẵn trước: `/security-review`, `code-review` (mức high), harness `tests/authz` (ma trận + kết quả CI),
   `npm audit --omit=dev` (chỉ đọc, **không** `audit fix`), `npm run deps:check`, `declog.py show/find`.
2. Thiếu năng lực thật (checklist OWASP ASVS/API Top 10, checklist kiểm thử nghiệp vụ…) → được tìm skill phổ biến
   trên GitHub theo `.claude/skills/skill-router/SKILL.md`: clone vào thư mục tạm, đọc SKILL.md + script + hook trước,
   không chạy script cài từ xa, chỉ cài phạm vi project `.claude/`. Báo cáo ghi: cài gì, vì sao, nguồn, commit.
3. Giao việc: `haiku-scout` trích tài liệu lớn khác (SRS, DBML, brief, app tham khảo); `sonnet-engineer` soi các
   module ít rủi ro (Phần III nhóm 2), mỗi agent một nhóm riêng, không lồng agent. **Tài liệu quy trình BQL (mục 2)
   Opus tự đọc toàn bộ**, không giao tóm tắt: đây là nguồn nghiệp vụ gốc, tóm tắt sẽ mất chi tiết.

## 2. Nguồn

**Nguồn nghiệp vụ gốc (ưu tiên cao nhất):**

- `research/orginal/Quy_trinh_lam_viec_BQL_Do chị Lisa Ha làm việc trong bộ phận quản lý chung cư cung cấp.md`
  (~30 KB): sơ đồ tổ chức, nhân sự, quy trình làm việc BQL, vận hành cơ điện/thiết bị (từ dòng ~203).
- `research/orginal/Phản hồi khảo sát của chị Lisa Ha.md`: trả lời khảo sát (cư dân/căn hộ, quyền tạo/duyệt/cập nhật…).
- Đã tổng hợp trước đây (đối chiếu để biết điều gì đã được đưa vào SRS): `research/gptwork-synthesis/01-source-inventory.md`,
  `03-gaps-and-decisions.md`.
- App tham khảo: `research/orginal/HomeID App/`, `SaLink App/`, `Sity App/`, `Loevd App/` (giao `haiku-scout` trích tính năng).

**Tài liệu dự án:** `docs/requirements/srs-v0.1.md` (FR + AC, BR, EX) · `docs/models/use-cases-v0.1.md` (UC-01…50;
UC-48 cắt) · `docs/analysis/process-catalog-v0.1.md` (P-xx), `success-criteria-v0.1.md` · `docs/design/` (API, state
machine, DBML) · `docs/plan/kickoff-review-v0.1.md` (thiết kế VietQR/SePay, DR-01…18) · `AGENTS.md` § Active constraints.
Quyết định: `declog.py show D-xxx` (đặc biệt D-022, D-050, D-072, D-116, D-117, D-122, D-123, D-135, D-136, D-139).

**Code:** `apps/api/src/modules/{ai,amn,cfg,fee,mnt,mtr,ntf,ops,pay,qr,res,tkt}`, phần auth/platform, `apps/web/src`,
`db/`, `ops/`, Dockerfile, Caddy, `.github/workflows/`.

**Internet (đối chiếu, ghi URL + ngày truy cập + nhãn):**

- Pháp luật: Luật Nhà ở 2023 và văn bản hướng dẫn về quản lý, sử dụng nhà chung cư (quy chế BXD, kinh phí bảo trì,
  hội nghị nhà chung cư, BQT, giá dịch vụ quản lý vận hành), hóa đơn điện tử cho phí dịch vụ, bảo vệ dữ liệu cá nhân
  (Luật 91/2025/QH15, NĐ 356/2025/NĐ-CP), PCCC, thang máy/thiết bị nghiêm ngặt. Nguồn chính vbpl.vn, chinhphu.vn,
  congbao, bộ ban hành; **kiểm tình trạng hiệu lực và văn bản thay thế**; trang tóm tắt luật là SOURCE CLAIM.
- Vận hành thực tế: phần mềm quản lý chung cư đang dùng ở VN (ví dụ PiHome, BLUECOM, Cyhome, các app ở trên), thu phí
  VietQR/SePay, quy trình tiếp nhận phản ánh, bảo trì định kỳ, quản lý thẻ/xe, bàn giao ca. Nguồn nhà cung cấp là
  quảng cáo: ghi SOURCE CLAIM.

## 3. Phần I — Đối chiếu với quy trình BQL thật (trọng tâm)

Đọc kỹ hai tài liệu của chị quản lý. Với **từng quy trình, vai trò, biểu mẫu, chỉ tiêu, nỗi đau** trong đó:

1. Lập bảng `Quy trình/việc trong tài liệu BQL | Vai trò thực hiện | Đầu vào → đầu ra | Đã có trong SRS (FR/UC/P-xx) |
Đã có trong code/UI | Mức đáp ứng (Đủ / Một phần / Chưa có / Ngoài phạm vi có lý do) | Ghi chú`.
2. Ánh xạ **sơ đồ tổ chức, chức danh** sang vai trò hệ thống: thiếu vai trò nào, quyền nào sai so với thực tế
   (ai tạo, ai duyệt, ai cập nhật, ai ngừng hiệu lực).
3. Chỗ tài liệu **thiếu, mơ hồ hoặc đã cũ** → tìm trên internet bổ sung, ghi rõ nguồn và độ tin cậy, đánh dấu
   "cần hỏi lại chị quản lý" nếu chỉ có thể xác nhận từ phía chung cư.
4. Rút ra **Top 10 nỗi đau vận hành** của BQL đó (theo tài liệu + khảo sát) và chấm: phần mềm hiện giải quyết tới đâu,
   bằng màn hình/chức năng nào, còn thiếu gì để chị quản lý dùng được thật hằng ngày.

## 4. Phần II — Khoảng trống "còn giả lập / hoãn / cắt" so với vận hành thật

Liệt kê **mọi** thành phần đang mock, mô phỏng, mặc định tắt, hoãn hoặc cắt. Bắt đầu từ (chưa đủ, tự tìm thêm):
SePay/VietQR (D-123 duyệt, D-136 Q4 hoãn; chưa có code, chưa có CR-006), adapter ngân hàng nhập sao kê mô phỏng
(FR-PAY-07), kênh thông báo ngoài "mô phỏng" (FR-NTF-05) và Web Push (D-135), biên nhận thay vì hóa đơn điện tử
(FR-PAY-08), OCR mặc định tắt (D-139), LLM ngoài tắt (D-122), IoT cắt (D-117), thiết bị thật chưa nghiệm thu (L0B-11),
backup/diễn tập khôi phục (D-098), deploy online (DEP-02/03).
**Đánh giá các đề xuất mới đang chờ CR** (chưa code, chỉ đánh giá): (a) SePay sandbox + VietQR theo thiết kế
`kickoff-review-v0.1.md` (D-123); (b) RAG cho hỏi đáp nội quy A2 bằng Gemini 3.8 Flash (D-122): truy xuất hiện có +
sinh câu trả lời bắt buộc trích dẫn, quay về nguyên văn khi tắt/lỗi; (c) AI soạn nháp thông báo cho BQL (Gemini, không
PII, vẫn qua duyệt FR-NTF-02); (d) gợi ý định danh giao dịch chưa định danh (cục bộ, FR-PAY-04). Với mỗi đề xuất: giải
quyết nỗi đau nào trong Top 10 (Phần I), so với thực tế thị trường, rủi ro, công, và **xếp thứ tự ưu tiên** cùng các
khoảng trống khác; được phép đề xuất bỏ hoặc thay bằng việc đáng làm hơn.

Mỗi mục: `Thành phần | Quyết định liên quan | Hiện trạng có bằng chứng | Thực tế ngoài đời cần gì | Đề xuất (làm thật /
sandbox / giữ mô phỏng có lý do) | Công ước lượng | Rủi ro | Cần người dùng quyết?`.

## 5. Phần III — Kiểm thử nghiệp vụ, logic, bảo mật

**Luồng end-to-end theo actor.** Với mỗi luồng chính (cư dân mới vào ở/chuyển đi, xe/thẻ, chỉ số nước → thông báo
phí → thu tiền → công nợ → nhắc nợ → điều chỉnh → đóng sổ, phản ánh → phân công → xử lý → nghiệm thu, sự cố khẩn,
bảo trì định kỳ + QR checkpoint, chuyển đồ, đặt tiện ích, thông báo, hỏi đáp nội quy, ra vào), vẽ hoặc mô tả
**từng bước: actor → thao tác → dữ liệu vào → kiểm tra → trạng thái mới → dữ liệu ra → ai được thông báo**. Đi thử
trên localhost, ghi chỗ đứt gãy (dữ liệu không tới người cần, trạng thái kẹt, người nhận sai, thiếu thông báo).

**Nhóm 1 — Opus tự soi (rủi ro cao):**

- Phân quyền / IDOR: cư dân xem/sửa dữ liệu căn hoặc tòa khác (2 tòa); đổi id trên URL/body; endpoint thiếu guard;
  vai trò leo thang; UI ẩn nút nhưng API vẫn cho. Đối chiếu ma trận `tests/authz` với danh sách route thật.
- Xác thực, phiên: băm mật khẩu, khóa/giới hạn đăng nhập sai, cookie, CSRF, đăng xuất hủy phiên, đổi mật khẩu/khóa
  tài khoản hủy phiên cũ, thông báo lỗi lộ thông tin.
- Tiền (FEE/PAY): đơn giá và cách tính so với thực tế (phí quản lý theo m², nước bậc thang, xe), làm tròn, số âm/0,
  trả thiếu/thừa, trùng tham chiếu, idempotency, hai người ghi cùng lúc, công nợ, điều chỉnh có duyệt và audit, kỳ đã
  chốt có bị sửa không, báo cáo khớp chi tiết, kinh phí bảo trì 2% có được mô hình hóa đúng không.
- Cư trú (RES): maker ≠ approver (D-072), cư trú chồng thời gian, đổi chủ/thuê, tạm trú, xe/thẻ gắn đúng căn.
- Vòng đời trạng thái: TKT, MNT, EMG, chuyển đồ, tiện ích: chuyển trái phép, nhảy bước, mở lại, trùng lịch, SLA.
- AI (D-022, D-050): kill switch chặn thật mọi đường gọi AI, che PII, prompt injection qua FAQ, OCR có người xác nhận.

**Nhóm 2 — giao `sonnet-engineer`, Opus duyệt:** QR/ra vào (hết hạn, replay, giả mạo, sai checkpoint); chỉ số nước
(nhỏ hơn kỳ trước, trùng kỳ, cờ bất thường); thông báo/push (không PII, đúng người nhận); kiểm tra đầu vào (XSS, SQL
thô Kysely, upload file, phân trang/lọc); audit log cho hành động nhạy cảm; toàn vẹn dữ liệu (ràng buộc DB,
transaction, `Clock` giờ VN, ranh giới ngày/tháng); triển khai (secret, header Caddy, CORS, cổng DB, quyền container, backup).

**Độ đầy đủ:** với mỗi UC-01…50 và nhóm FR: Đủ / Một phần / Chưa có / Sai so với SRS, kèm bằng chứng.

## 6. Mức độ

- **High:** mất/sai tiền, lộ dữ liệu người khác, vượt quyền, hỏng luồng demo chính, vi phạm ràng buộc đã duyệt hoặc
  pháp luật hiện hành, nỗi đau chính của BQL mà phần mềm chưa giải quyết.
- **Medium:** nghiệp vụ sai có cách né, thiếu kiểm tra đầu vào quan trọng, thiếu audit, khoảng trống thực tế đáng kể.
- **Low:** UX, thông báo lỗi, chuẩn mã, cải tiến.

Mỗi finding gắn thêm **Đề xuất thời điểm:** `Sửa ngay (trước 18h 05/12)` / `Trước phản biện (06–08/12)` /
`Hướng phát triển (ghi vào báo cáo)`.

## 7. Đầu ra

`docs/reviews/expert-audit-v0.1.md`:

1. **Tóm tắt điều hành** (≤ 15 dòng): đánh giá tổng thể như một chuyên gia vận hành chung cư, số finding theo mức,
   5 việc nên làm ngay, 5 việc trước phản biện, câu trả lời ngắn cho "phần mềm này đã giúp được chị quản lý chưa?".
2. **Phần I** bảng đối chiếu quy trình BQL + Top 10 nỗi đau.
3. **Phần II** bảng khoảng trống giả lập/hoãn/cắt + bảng xếp hạng đề xuất mới (a)–(d) cùng các khoảng trống khác.
4. **Phần III** luồng end-to-end theo actor (có thể dùng Mermaid sequence/flow), bảng finding
   `Mã (EA-01…) | Mức | Nhóm | Mô tả | Bằng chứng | Bước tái hiện | FR/UC | Đề xuất sửa | Công | Thời điểm`,
   bảng độ đầy đủ UC-01…50.
5. **Nguồn internet đã dùng:** URL, ngày truy cập, nhãn (FACT/SOURCE CLAIM), tình trạng hiệu lực với văn bản luật.
6. **Đối chiếu lỗi cũ** (QA-xx, ASVS), **Câu hỏi cho người dùng** (kèm mặc định), **Câu hỏi nên hỏi lại chị quản lý**,
   **Hạn chế của audit**, công cụ/skill đã dùng hoặc đã cài.

Trước khi xong: `python .claude/skills/doc-trace-lint/scripts/trace_lint.py docs` 0 ERROR; kiểm `git status` không có
tệp nào trong `research/orginal/`; mở PR chỉ gồm tài liệu, điền đủ template; chạy `session-retro`. **Không sửa lỗi
trong session này**: người dùng phân loại rồi giao session khác.

## 8. Checkpoint cuối (trong chat)

Số finding theo mức, danh sách High kèm công ước lượng, đề xuất thứ tự xử lý (ngay / trước phản biện / hướng phát
triển), câu hỏi cần người dùng trả lời, câu hỏi nên hỏi lại chị quản lý.
