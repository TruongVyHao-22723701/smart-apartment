# Phản biện độc lập toàn đề tài — 13/11/2026

**Người rà:** Claude (vai Senior BA + Solution Architect + giảng viên chấm). **Trạng thái:** PROPOSAL, chỉ đọc và phân tích; không sửa mã, không commit, không đổi tài liệu APPROVED.
**Phiên bản rà:** `main` tại `b7d1ec0` (sau PR #173), 2 PR mở (#174, #175), nhánh `claude/s16-2-ticket-suggest`, `claude/s18-1-anomaly`. Còn 22 ngày đến bảo vệ (≈ 05/12), 19 ngày đến đóng băng RC (02/12).
**Cách làm:** 5 lượt `haiku-scout` đọc tệp lớn (SRS, tiêu chí, kế hoạch, ADR, thiết kế bảo mật, review, mã); các phát hiện dưới đây đã được tự đối chiếu lại bằng tệp:dòng, trừ chỗ ghi "chưa tự kiểm". Pháp lý kiểm trên chinhphu.vn ngày 13/11/2026.
**Công** tính bằng ngày công có agent hỗ trợ. **Loại:** AUTO / PROPOSE / ASK theo `AGENTS.md`.

## 1. Mười phát hiện quan trọng nhất

| # | Phát hiện | Bằng chứng | Mức | Đề xuất | Công | Loại |
|---|---|---|---|---|---|---|
| T1 | **Chưa có môi trường online nào.** Mốc M0 (05–11/11) đã trượt; chưa có workflow deploy; CSP, IP thật sau Cloudflare, timer sao lưu, cài PWA qua HTTPS thật đều chưa từng chạy. Khung đề tài (D-116) là "triển khai online". | `kickoff-review-v0.1.md:242-256`; `STATE.md:8,12`; `ops/deploy/README.md:53,58`; `.github/workflows/` chỉ có `ci`, `e2e`, `images` | Cao | Người dùng mua VPS + tên miền + Cloudflare trước 15/11; DEP-02 ngay sau đó. Hạn cứng 18/11: chưa có thì demo trên LAN (profile `demo`) và ghi là hạn chế | 2 (agent) + 0,5 (người) | ASK (chi phí) |
| T2 | **Giao diện tụt xa API.** Web có khoảng 20 route; chỉ 18 trong khoảng 90 mã màn hình của `ui-flows` xuất hiện trong mã web (ước lượng theo mã định danh). Không có màn ghi thu, công nợ, đóng sổ, hoàn tiền, đặt tiện ích, báo cáo, chốt bảo vệ, hỏi đáp. DEMO-01, 04, 05, 06, 08 chưa trình diễn trọn được qua giao diện. | `apps/web/src/App.tsx:39-131`; `apps/web/src/features/` (12 thư mục, không có `pay`, `amn`, `ops`); `openapi-drift-wave1.md:9-18` (157 endpoint lúc 10/11); backlog dòng 24 | Cao | Đợt FE **theo kịch bản DEMO** (khoảng 20 màn trên đường đi của DEMO-01…08), 2 session song song. Phần còn lại ghi rõ "có API + kiểm thử, chưa có màn hình" | 8–10 | PROPOSE |
| T3 | **Chuỗi việc chờ người dùng chặn ba lát.** PoC-6 trên điện thoại thật chưa chạy → chặn S14-3 → S14-4 → S15-1 → DEMO-03/04. S19-1 (100–200 ảnh có quyền dùng) chưa bắt đầu dù kế hoạch ghi "bắt đầu sớm". S13-3 (nghiệm thu, diễn tập khôi phục) do người chạy. | `poc-06-qr-v0.1.md:3,58-64`; `implementation-plan-v0.1.md:669,672,674,680` | Cao | Lịch việc của người dùng ở §3; PoC-6 chỉ mất khoảng 2 giờ, nên làm trong 14–16/11 | 1,5 (người) | ASK |
| T4 | **"Không cắt FR" (D-116) không còn khớp khối lượng.** Ngoài S14-3…S19 còn: SePay sandbox + CR-006 (D-123), Web Push (D-135), 82 việc mở, đợt FE, nghiệm thu, quyển báo cáo. | D-116, D-123, D-135; `backlog-open-items-13-11.md:3`; `handoff-coordinator.md:20-29` | Cao | Đặt hai mốc cắt có điều kiện (G1 18/11, G2 25/11, xem §3). Thứ tự cắt: OCR (S19) → SePay live → Web Push → màn hình ngoài DEMO | 0 | ASK |
| T5 | **Bằng chứng nghiệm thu gần như chưa có.** Chưa có thư mục `docs/evaluation/`; E2E chỉ 3 spec (đăng nhập, PWA, cư trú); NFR-08 (≤ 60 s, ≤ 2 s) chưa có số đo dù đã có khung bench; chưa diễn tập khôi phục; tài liệu tiêu chí vẫn ghi DRAFT. | `implementation-plan-v0.1.md:669`; `e2e/*.spec.ts`; `srs-v0.1.md:341`; `apps/api/test/fee/issue-bench.test.ts:9-21`; `poc-results-v0.1.md:39`; `success-criteria-v0.1.md:3` | Cao | Mỗi DEMO một spec Playwright có quay video (vừa là hồi quy, vừa là phương án dự phòng khi demo lỗi); chạy bench trên staging; biên bản S13-3 | 4–5 | PROPOSE |
| T6 | **Tính "thông minh" dễ bị hỏi vặn.** A1 là TF-IDF + hồi quy logistic trên 306 câu do một người soạn (thử 90 câu, 10 câu mỗi nhóm); A2 là truy xuất toàn văn không sinh câu trả lời, chất lượng FTS tiếng Việt còn UNKNOWN; A3 là quy tắc + z-score; trên `main` mới có Gateway và baseline từ khóa; OCR chưa bắt đầu. | `a1-evaluation-v0.1.md` trên nhánh S16-2 (mục Dữ liệu, §6); `success-criteria-v0.1.md:170-200`; `implementation-plan-v0.1.md:540`; `apps/api/src/modules/ai/` | Trung–Cao | Trình bày là "hỗ trợ quyết định có kiểm soát" (người quyết định cuối, Kill Switch, không gửi PII ra ngoài), không gọi là AI mạnh. Bổ sung: khoảng tin cậy bootstrap, ma trận nhầm lẫn, thành viên thứ hai gán nhãn lại tập thử (Cohen kappa), đường cong học | 1,5 | PROPOSE |
| T7 | **Căn cứ pháp lý chưa đưa vào SRS.** SRS không trích văn bản nào; C-6 và A09 vẫn ghi "chưa chọn luật" dù audit đã xác định từ 19/10. | `srs-v0.1.md:359`; `docs/audit/01-findings.md:169`; `02-traceability.md:116,118` | Trung | Phụ lục pháp lý một trang (bảng ở §2.A) và đóng A09 qua decision log; vẫn ghi "không tuyên bố tuân thủ" | 1 | PROPOSE + ASK (đóng A09) |
| T8 | **Quy tắc tiền do coordinator chốt theo ủy quyền chung.** D-127, D-128, D-134 quyết FIFO nợ cũ, hoàn tiền, hoãn thông báo, bộ mặc định cấu hình, mở khóa bước BQT; nhãn ghi AUTO/PROPOSE trong khi `AGENTS.md` xếp quy tắc nghiệp vụ chưa kiểm chứng và thay đổi Policy vào ASK / opus review. | D-127, D-128, D-134; `AGENTS.md` § Decisions; D-118 (opus cho mọi thay đổi auth/Policy) | Trung | Gom thành một bảng "giả định nghiệp vụ" (PROPOSAL) để người dùng xác nhận một lần và đưa vào quyển; D-134 (5) phải qua opus review trước khi merge | 0,5 | ASK |
| T9 | **RPO 24 giờ chưa đạt thực chất.** Bản sao lưu nằm cùng VPS; sao chép ra ngoài là thao tác tay của người dùng; chưa có giám sát sống/chết. | D-098; `ops/backup/README.md:76-83`; `opus-dep-01.md:31,63` (RV-04 DEFER); DR-14, DR-16 còn mở | Trung | Tự động kéo bản sao về một nơi ngoài VPS mỗi ngày (có mã hóa), thêm kiểm tra uptime; diễn tập khôi phục ghi biên bản | 0,75 | ASK (tài khoản/kho) |
| T10 | **Chưa thấy kế hoạch cho quyển báo cáo, slide và phân công hai thành viên.** Trong repo không có bản thảo báo cáo; lịch sử commit chỉ có một tác giả người (288 + 52 commit, hai tên của cùng một người). Hội đồng sẽ hỏi ai làm gì và phần nào do AI viết. | `kickoff-review-v0.1.md:61,80` (G-14 chưa có task); `git shortlog -sn` | Cao | Bắt đầu viết từ 20/11 bằng tài liệu sẵn có; một mục "Phương pháp làm việc có AI hỗ trợ" (decision log, review chéo, cổng CI) nêu trung thực; mỗi thành viên chuẩn bị giải thích 3–4 luồng lõi | 6–8 (người) | ASK |

**Điểm mạnh nên giữ và đưa vào bài bảo vệ** (đã thấy trong mã): Policy từ chối mặc định + ma trận NT-A 1305 cặp trong CI; sổ cái chỉ-thêm (`sa_make_append_only`), đảo bút toán; idempotency kiểm đủ người dùng + endpoint + băm yêu cầu (`idempotency.service.ts:80-82`); chống chồng bằng `EXCLUDE`, khóa tư vấn, `lock_timeout` ánh xạ 409/503; khoảng 50 tệp review, phần lớn có trả lời và kiểm lại; nhật ký quyết định D-001…D-135.

## 2. Bảng đầy đủ A–F

### A. Đề tài và phạm vi

| ID | Phát hiện và bằng chứng | Mức | Đề xuất | Công | Loại |
|---|---|---|---|---|---|
| A1 | Mục tiêu "tối ưu quy trình" chỉ đo trên mô phỏng, baseline là bảng tính tự dựng (`success-criteria-v0.1.md:204-218`). Chưa có số đo nào. | Trung | Đo 3 tác vụ (nhập chỉ số, ghi thu, báo cáo nợ): số bước, thời gian, lỗi bị chặn; hai thành viên, 3 lần mỗi người | 0,5 | PROPOSE |
| A2 | Ngưỡng AI chưa có số: A1 "không thấp hơn baseline", A2 dùng Recall@K nhưng K chưa định nghĩa, A3 không có ngưỡng (`success-criteria-v0.1.md:170-190`, T-01). | Trung | Chốt K = 3; ghi ngưỡng trước khi chạy tập thử, không chỉnh theo kết quả | 0,25 | PROPOSE |
| A3 | NFR mơ hồ: NFR-02, 04, 05, 07, 09, 10, 11, 13 không có ngưỡng đo; NFR-01 "5 lần sai" lệch với SR-03 "cấu hình, chốt ở thiết kế" (`srs-v0.1.md:334,394`); NFR-07 còn trích D-004 đã bị thay (`srs-v0.1.md:340`). | Thấp | CR tài liệu gộp: mỗi NFR một cách kiểm (test, rà mã hoặc "không đo") | 0,5 | PROPOSE |
| A4 | U1 (tiện ích) là đợt 1 trong SRS nhưng tiêu chí ghi "tạm xếp sau V1" và nhắc "U1 hoàn chỉnh" ở đợt 2 (`srs-v0.1.md:17`; `success-criteria-v0.1.md:32,54`). | Thấp | Sửa một câu trong tiêu chí khi duyệt tài liệu này | 0,1 | PROPOSE |
| A5 | OCR (FR-OCR-01…03, SC-404) phụ thuộc bộ ảnh có quyền dùng; chưa có ảnh nào. | Trung | Quyết trước 18/11: tự chụp ≥ 100 ảnh hoặc cắt bằng CR như S20 | 2 nếu làm | ASK |
| A6 | Pháp lý (kiểm 13/11/2026). FACT: Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 ban hành 26/06/2025, hiệu lực 01/01/2026 ([chinhphu.vn](https://vanban.chinhphu.vn/?pageid=27160&docid=214590&classid=1&typegroupid=3)); Thông tư 145/2025/TT-BTC về định giá nước sạch ban hành 31/12/2025, hiệu lực 15/02/2026 ([chinhphu.vn](https://vanban.chinhphu.vn/?docid=216468&pageid=27160)). Theo trang chỉ mục chính thống, chưa mở toàn văn: Nghị định 356/2025/NĐ-CP hiệu lực 01/01/2026 ([chinhphu.vn](https://vanban.chinhphu.vn/?pageid=27160&docid=216387)); Thông tư 05/2024/TT-BXD hiệu lực 01/08/2024 đã được sửa bởi Thông tư 32/2025/TT-BXD (10/11/2025) và hợp nhất tại 21/VBHN-BXD ([moc.gov.vn](https://moc.gov.vn/pl/pages/ChiTietVanBan.aspx?vID=420&TypeVB=1)). | Trung | Điều 29–30 Quy chế (cách tính phí quản lý vận hành) và Điều 151–152 Luật Nhà ở 27/2023/QH15 hiện chỉ dẫn qua nguồn thứ cấp (`02-traceability.md:116,126`): đọc lại trên bản hợp nhất, giữ nhãn SOURCE CLAIM cho đến khi đọc xong | 0,5 | PROPOSE |
| A7 | Hệ thống lưu nhật ký chỉ-thêm trong khi luật mới có quyền yêu cầu xóa; chưa có đường xử lý (AF-028, AQ-11 còn mở). | Trung | Ghi là hạn chế + hướng ẩn danh hóa `person`; không làm mã trước bảo vệ | 0,25 | ASK (đã có mặc định ở AQ-11) |

### B. Lỗ hổng suy luận và giả định

| ID | Phát hiện và bằng chứng | Mức | Đề xuất | Công | Loại |
|---|---|---|---|---|---|
| B1 | "Production-grade" nhưng không có MFA, không sao lưu ngoài máy, một VPS, không giám sát, không thử tải, không người dùng thật. | Trung | Đổi cách nói: "kỹ thuật theo chuẩn production, sẵn sàng thí điểm trên dữ liệu tổng hợp"; thêm bảng "đã có / chưa có so với vận hành thật" | 0,25 | PROPOSE |
| B2 | D-134 (1) FIFO theo hạn nợ cũ nhất và (4) hoàn tiền chỉ khi hết nợ là lựa chọn hợp lý nhưng chưa có căn cứ nghiệp vụ hay pháp lý; (3) áp bộ mặc định cấu hình "tiền" không qua người dùng. | Trung | Xem T8; ghi nhãn PROPOSAL trong api-contract và quyển | 0,5 | ASK |
| B3 | Đúng trên giấy, chưa đúng khi chạy: `handoff-coordinator.md:29` đặt mặc định **bỏ** `wasm-unsafe-eval` khỏi CSP, nhưng phương án quét trên iPhone là `zxing-wasm` (D-101) vì Safari chưa hỗ trợ `BarcodeDetector` (SOURCE CLAIM: MDN; PoC-6 sẽ xác nhận). | Trung | Không bỏ chỉ thị này trước khi có kết quả PoC-6 trên iPhone | 0 | AUTO |
| B4 | Backlog 82 việc do scout quét từ mô tả PR, chưa đối chiếu `main`; PR #175 đã chỉ ra mục Cao 11 và một phần mục 13, 15 thực ra xong rồi. | Trung | Một lượt phân loại: phải sửa trước bảo vệ / ghi hạn chế / không làm | 0,5 | AUTO |
| B5 | Tài liệu lệch thực tế: `STATE.md:11,14` còn ghi chờ DR-06…18 và đồng ý L0B-10 (đã có D-116, D-123, D-135); ADR, security, ui-flows còn ghi Web Push chưa duyệt (`ui-flows-v0.1.md:494`); `AGENTS.md` ghi "FR cho kill switch" chưa duyệt trong khi SRS đã có FR-AI-16 (`srs-v0.1.md:314`). | Thấp | Một PR đồng bộ tài liệu ở tuần cuối (cùng CR-A) | 0,5 | PROPOSE |
| B6 | Review thiết kế cũ còn cột kiểm lại "NO" (SQ-RV-01…08, G3-RV-01…03, AF-023) và TC8 của Gate 3 ghi "CHƯA" (`codex-task-007-sequence.md:123-130`; `gate3-closure-v0.1.md:20,140`), dù mã đã xử lý ít nhất AF-023. | Thấp | Một bảng đóng: mỗi mục trỏ tới test hoặc PR đã giải quyết | 0,5 | AUTO |

### C. Kiến trúc và bảo mật

| ID | Phát hiện và bằng chứng | Mức | Đề xuất | Công | Loại |
|---|---|---|---|---|---|
| C1 | Kiến trúc monolith mô-đun + một PostgreSQL + Compose một máy **phù hợp** quy mô 2 tòa; không cần đổi. Rủi ro là tích hợp lần đầu trên VPS (T1), không phải thiết kế. | — | Giữ nguyên | 0 | — |
| C2 | Mã QR chuyển đồ và (trong #175) mã khách được suy ra bằng HMAC từ khóa ứng dụng dùng chung `AUTH_HASH_KEY`: đổi khóa làm mất mọi mã; lộ khóa thì giả được mã mà không cần DB (`qr.common.ts:83-89`; PR #175). | Thấp–Trung | Dẫn xuất khóa con riêng cho QR (HKDF theo mục đích); ghi vào mục rủi ro còn lại cùng "QR bị chụp lại" | 0,25 | PROPOSE |
| C3 | Quản trị hệ thống và kế toán không có MFA khi hệ thống ra internet (R-13, SEC-07). | Trung | Không làm TOTP trước bảo vệ; mật khẩu ngẫu nhiên + buộc đổi + giới hạn tốc độ đã có; nêu là hạn chế số 1 | 0 | ASK (giữ mặc định) |
| C4 | Bản sao lưu không mã hóa và chứa băm mật khẩu; khi kéo ra ngoài VPS cần mã hóa. | Thấp | Mã hóa tệp trước khi chuyển (gộp vào T9) | 0,1 | PROPOSE |
| C5 | Dữ liệu demo trên môi trường online chưa có cách nạp: seed bị chặn ngoài dev/CI (`ops/deploy/README.md:56-57`). Không có DEP-03 thì staging trống. | Cao | Lệnh nạp dữ liệu demo có cờ xác nhận, gồm nhiều kỳ lịch sử cho A3 và công nợ | 1 | PROPOSE |
| C6 | PWA + Web Push là đủ; **không cần ứng dụng native hay TWA** (DR-10). Web Push trên iPhone chỉ chạy khi đã cài PWA ra màn hình chính (SOURCE CLAIM: webkit.org, chưa kiểm lượt này) nên phải có trong kịch bản cài đặt. | Thấp | Làm Web Push sau DEP-02, giới hạn 1,5 ngày, có mốc cắt G2; bỏ DR-10 | 1,5 | PROPOSE |
| C7 | Khóa kỳ cho ba luồng (ghi thu, hàng chờ, phát hành) và quyền đọc chứng từ: review ghi đã sửa (`opus-s08-5.md`, `pay-payer-debt-opus.md:47-48`, #174). | — | Chưa tự kiểm bằng mã; coordinator xác nhận khi phân loại backlog (B4) | 0 | AUTO |
| C8 | Đếm `authz.denied` là best-effort trong bộ nhớ, mất khi khởi động lại (`security-design-v0.1.md:47`); giới hạn tốc độ một tiến trình (ADR-P13). | Thấp | Chấp nhận, ghi trong hạn chế | 0 | — |

### D. Kế hoạch và tiến độ

| ID | Phát hiện và bằng chứng | Mức | Đề xuất | Công | Loại |
|---|---|---|---|---|---|
| D1 | Backend vượt kế hoạch (S01–S13-2, S14-1/2, S16-1 đã merge; mốc S08 đạt sớm) nhưng mọi mốc cần người dùng đều trượt (T1, T3). | Cao | Ưu tiên việc của người trước việc của agent trong tuần này | — | ASK |
| D2 | SePay (D-123) cần CR-006 chưa tồn tại và tài khoản do người dùng tạo. | Trung | Hoãn: chỉ giữ thiết kế adapter + mock; làm sandbox nếu G2 còn dư | 0 hoặc 3 | ASK |
| D3 | S15-1 và S14-4 chờ thành phần quét của S14-3. | Trung | S14-3 làm ngay với nhập tay + camera Android/desktop, không chờ iPhone; phần iPhone bổ sung sau PoC-6 | 2 | PROPOSE |
| D4 | Việc Trung/Thấp của backlog (chế độ tối, biểu tượng, TWA, giao diện nhà thầu, nâng `node-pg-migrate`) không tăng điểm bảo vệ. | Thấp | Đóng băng, chuyển vào "hướng phát triển" | 0 | PROPOSE |
| D5 | Chưa có buổi thử với người dùng (DR-13 mở). | Trung | Một buổi 5 người, 3 tác vụ, thang SUS; ghi kết quả vào quyển | 1 | PROPOSE |

### E. Chất lượng bảo vệ

| ID | Hội đồng có thể hỏi | Hiện có | Cần thêm | Công |
|---|---|---|---|---|
| E1 | "Thông minh ở đâu, đo thế nào?" | Báo cáo A1 trung thực về giới hạn | T6; nói rõ kết luận chỉ đúng trên dữ liệu tự soạn | 1,5 |
| E2 | "Căn cứ pháp lý của phí, cư trú, dữ liệu cá nhân?" | Rải rác trong audit | Phụ lục A6 | 1 |
| E3 | "Kiểm thử gì, độ phủ bao nhiêu?" | 108 tệp test, NT-A, 3 spec E2E | Bảng FR → test → kết quả; E2E theo DEMO; số đo NFR-08 | 4–5 |
| E4 | "Triển khai thật chưa, mất dữ liệu thì sao?" | Script sao lưu, chưa chạy thật | T1, T9, biên bản khôi phục | 1 |
| E5 | "Hai bạn tự làm phần nào?" | Không có bằng chứng phân công | T10; mỗi người trình bày một nửa demo và trả lời mã phần mình | — |
| E6 | Kịch bản demo | 8 DEMO trong tiêu chí | Chọn 3 kịch bản chính 12 phút: DEMO-01 (một kỳ phí), DEMO-04 (QR tại chốt, trên điện thoại), DEMO-02 có A1; DEMO-06 và 08 để dự phòng câu hỏi; luôn có video quay sẵn | 1 |

Cách nêu hạn chế: một bảng duy nhất ở chương kết luận gồm dữ liệu tổng hợp, AI trên dữ liệu tự soạn, không MFA, một máy, RPO 24 giờ, thanh toán mô phỏng, màn hình chưa phủ hết API, chưa đối chiếu pháp lý đầy đủ. Nêu trước thì hội đồng ít hỏi vặn hơn.

### F. Quy trình Claude/Codex

| ID | Phát hiện và bằng chứng | Mức | Đề xuất | Loại |
|---|---|---|---|---|
| F1 | Ổ C còn 3,7 GB, ổ E còn 5 GB (97%); hơn 30 worktree (`git worktree list`). Hết đĩa đã làm hỏng hai session (`usage-analysis-13-11.md:23`). | Cao | Dọn worktree của nhánh đã merge ngay hôm nay; bật tự lưu trữ khi PR đóng | ASK (cài đặt) |
| F2 | Hơn 97% token là đọc lại ngữ cảnh; session Opus dài chiếm 37% một ngày (`usage-analysis-13-11.md:10-12`). | Trung | Áp đề xuất #4, #5 của tệp đó: tắt MCP không dùng; lát tiền chạy Sonnet + opus review; coordinator bàn giao ở 200k | ASK / PROPOSE |
| F3 | Lỗi lặp: trùng timestamp migration, xung đột tài liệu, `deps:check` đọc chuỗi thành tên bảng (`lessons.md:34,43,47`). | Thấp | Đã có kiểm trong `check.ps1`; từ 25/11 cấm migration mới trừ sửa lỗi | AUTO |
| F4 | Ba tuần cuối cần ít luồng hơn, không phải nhiều hơn. | Trung | Tối đa 2 session: một FE theo DEMO, một nghiệm thu + sửa lỗi; Codex làm S17 và giao diện báo cáo; không mở lát mới sau G2 | PROPOSE |

## 3. Kế hoạch ba tuần đề xuất

| Giai đoạn | Người dùng | Agent | Mốc và điều kiện cắt |
|---|---|---|---|
| **Tuần 1: 13–19/11** Online và gỡ chặn | Mua VPS, tên miền, Cloudflare, nhập secret (trước 15/11) · PoC-6 trên iPhone + Android · quyết OCR · trả lời §4 · dọn đĩa | DEP-02, DEP-03 · merge #174, #175 · S16-2, S18-1 · Codex: S17, giao diện báo cáo · FE đợt 1: ghi thu, công nợ, đóng sổ (DEMO-01, 06) · S14-3 không chờ iPhone · phân loại backlog | **G1 (18/11):** chưa có VPS → demo LAN, ghi hạn chế · chưa có ảnh → cắt S19 bằng CR · chưa có PoC-6 iPhone → quét trên Android, iPhone nhập tay |
| **Tuần 2: 20–26/11** Demo qua giao diện và bằng chứng | S13-3: chạy DEMO, ký biên bản (22–23/11) · gán nhãn chéo tập thử A1 · buổi thử 5 người · bắt đầu viết quyển | FE đợt 2: tiện ích, chốt bảo vệ, hỏi đáp, bất thường · S14-4, S15-1 · E2E theo DEMO có video · đo NFR-08 trên staging · sao lưu ngoài máy + diễn tập khôi phục · Web Push nếu kịp | **G2 (25/11): đóng băng tính năng.** Chưa xong: Web Push → giữ kênh mô phỏng · SePay → chỉ thiết kế · backlog Trung/Thấp → mục hạn chế |
| **Tuần 3: 27/11–05/12** Đóng băng và bảo vệ | Hoàn tất quyển, slide · tổng duyệt 2 lần (03–04/12) | Chỉ sửa lỗi từ nghiệm thu · đồng bộ tài liệu (CR-A, ADR, security, ui-flows, STATE, tiêu chí) · phụ lục pháp lý · bảng FR → test · **RC 02/12**: gắn tag, deploy prod, sao lưu, kiểm khôi phục | Không merge tính năng sau 02/12 · dự phòng demo: video + bản LAN |

## 4. Câu hỏi cần người dùng quyết

| # | Câu hỏi | Mặc định đề xuất |
|---|---|---|
| Q1 | Mua VPS + tên miền + Cloudflare trước 15/11? | Có; sau 18/11 chưa có thì demo LAN |
| Q2 | Cho phép hai mốc cắt G1, G2 (nới "không cắt FR" của D-116)? | Có, theo thứ tự OCR → SePay live → Web Push |
| Q3 | Giao diện chỉ phủ đường đi của DEMO-01…08 (khoảng 20 màn), phần còn lại ghi "API + kiểm thử"? | Có |
| Q4 | SePay (D-123) trước bảo vệ? | Hoãn; giữ thiết kế + mock |
| Q5 | Có tự chụp được ≥ 100 ảnh đồng hồ nước trước 18/11 không? | Không → cắt S19 bằng CR như S20 |
| Q6 | Xác nhận các mặc định tiền của D-127, D-128, D-134 là PROPOSAL được chấp nhận; D-134 (5) phải qua opus review? | Có |
| Q7 | Đóng A09: khung dữ liệu cá nhân là Luật 91/2025/QH15 + Nghị định 356/2025/NĐ-CP, không tuyên bố tuân thủ? | Có |
| Q8 | Nơi giữ bản sao lưu ngoài VPS và công cụ giám sát (DR-14, DR-16)? | Kéo về máy của nhóm theo lịch, có mã hóa; một dịch vụ kiểm uptime miễn phí |
| Q9 | Phân công trình bày giữa hai thành viên và mục công bố việc dùng AI trong quyển? | A: backend, dữ liệu, bảo mật · B: giao diện, QR, đánh giá AI, kiểm thử; có một mục phương pháp |
| Q10 | Áp đề xuất usage #4, #5 và dọn worktree, bật tự lưu trữ? | Có |
| Q11 | Buổi thử 5 người với thang SUS (DR-13)? | Có, trong 24–26/11 |
| Q12 | MFA cho tài khoản đặc quyền? | Không làm; ghi hạn chế |

## 5. Checkpoint

- **Đã xong:** rà A–F trên `main` `b7d1ec0`; kiểm 4 văn bản pháp lý trên nguồn chính thống; tệp này.
- **Chưa kiểm:** toàn văn Điều 29–30 Quy chế nhà chung cư, Điều 151–152 Luật Nhà ở, Nghị định 356/2025; C7 bằng mã; nội dung nhánh S18-1; số màn hình ở T2 là ước lượng theo mã định danh.
- **Quyết định:** không có; mọi mục là PROPOSAL chờ người dùng.
- **Bước tiếp:** người dùng trả lời §4; coordinator giao việc theo §3.
