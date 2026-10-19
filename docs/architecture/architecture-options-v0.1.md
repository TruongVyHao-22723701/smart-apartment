# Phương án kiến trúc hệ thống — v0.1 (TASK-006)

**Trạng thái:** DRAFT — NOT APPROVED (tài liệu phân tích; **Gate 2 đã được phê duyệt qua [architecture-decision-v0.1](architecture-decision-v0.1.md), D-053, 19/10/2026**) · **Ngày:** 19/10/2026 · **Bản:** rev.5 (cùng ngày)
**Cơ sở cho phép:** D-040 (USER DECISION 19/10/2026: gỡ D-002 **chỉ** để đề xuất, phân tích, phản biện phương án; **chưa** chốt kiến trúc/stack, ERD vật lý, API chi tiết, sequence mức implementation, code). **Điều kiện tiên quyết đã kiểm:** Gate 1 APPROVED — D-036 (SRS v0.1 + bộ mô hình), D-039 (bản PlantUML) trong [decision-log](../../research/decision-log.md). **D-022 giữ nguyên, không bị sửa ở tài liệu này.**
**Đầu vào đã đọc (có chọn lọc):** decision-log · [SRS](../requirements/srs-v0.1.md) (§1, §3, §4.2/4.3/4.9–4.14, §5, §6, §8) · [success-criteria](../analysis/success-criteria-v0.1.md) (§3, §4) · [boundary](../analysis/business-domain-and-boundary-v0.1.md) (§8 ma trận tích hợp) · tài liệu kiến trúc tham khảo (D-006, **chỉ PROPOSAL**) · hai yêu cầu bổ sung của người dùng (19/10/2026): *NFR & DevOps readiness review* cho phương án React + TypeScript + Tailwind CSS + NestJS + PostgreSQL, và *phương án External LLM API qua AI Gateway*. Không đọc `research/orginal`.
**Nhãn:** FACT (đã kiểm chứng) · SOURCE CLAIM · ASSUMPTION · PROPOSAL · **PREFERENCE** (định hướng của bạn, chưa phê duyệt) · **UNKNOWN** (chưa có dữ kiện) · APPROVED DECISION (chỉ các D-xxx đã duyệt; **không có mục mới ở rev.4**). **Mọi nội dung dưới đây là PROPOSAL** trừ khi ghi khác. Tên công nghệ là **ứng viên**, chưa chọn.
**Sơ đồ:** dựng bằng skill `diagram-design` (skin mặc định, D-042) — nguồn HTML ở `docs/architecture/diagrams/`, SVG xuất ra `docs/diagrams/svg/`.

**Thay đổi so với rev.1:** (1) thêm phương án **B = React + TypeScript + Tailwind CSS + NestJS + PostgreSQL** (do người dùng đề xuất) và đặt cạnh phương án Python/Django (A); (2) phương án "dịch vụ AI Python tách riêng" của rev.1 chuyển thành **biến thể triển khai AI (V3, §6.7)**, không còn là phương án kiến trúc; (3) thêm §5 đánh giá NFR/DevOps theo ba mức MVP REQUIRED / SCALE-READY / DEFERRED; (4) thêm §6 phân tích LLM API / cục bộ / hybrid qua AI Gateway; (5) bảng chấm điểm tách theo **kịch bản mức thạo của nhóm** vì dữ kiện này chưa có; (6) sơ đồ làm lại bằng diagram-design.

**Thay đổi rev.3 (19/10/2026), chỉ các mục liên quan:** viết lại §2.4 (4 nhãn REJECTED/DEFERRED/CONDITIONAL/SELECTIVELY APPLIED; tách Microservices khỏi Event-driven; Redis theo kịch bản; Clean Architecture nguyên tắc ≠ nhiều tầng; MQTT theo mục tiêu học thuật; External LLM API là CONDITIONAL; điều kiện kích hoạt + tác động cho từng mục chưa triển khai); thêm DR-26 (định hướng web + app), F-23, R-12; cập nhật Q-A2, ADR-P04/P05/P08, F-12, F-15. **Không** thêm công nghệ nào vào MVP; các phần khác (§1, §4–§7 trừ các dòng nêu trên, §3 và sơ đồ) giữ nguyên, **sơ đồ AR-01/AR-02 chưa vẽ lại cho app** (Q-A2 đã chọn PWA nên chưa cần).

**Thay đổi rev.4 (19/10/2026) theo câu trả lời Q-A1…Q-A10 của bạn:** §10 viết lại (mỗi câu trả lời gắn nhãn PREFERENCE/ASSUMPTION/PROPOSAL/UNKNOWN, nêu bằng chứng còn thiếu); **gỡ** hai mặc định mà rev.2–3 tự đặt: "mặc định chọn B khi chưa biết kỹ năng" và "trần LLM US$10/tháng"; §4 chấm lại theo ưu tiên của bạn (maintainability, feasibility, development effort) và thêm §4.5 so sánh Django/NestJS theo từng hạng mục; §5.5.1 đánh giá MFA/TOTP; §5.7 ghi RPO 24 giờ/RTO 4 giờ là **mục tiêu ứng viên**; §6 siết chính sách dữ liệu ra ngoài (**ẩn danh đơn giản không đủ**, thêm Payload Approval Policy) và thêm §6.9 khung so sánh nhà cung cấp LLM; §7 viết lại: **chưa đủ bằng chứng để chọn A hay B**, đưa kế hoạch thu bằng chứng; thêm F-24, F-25, R-13, R-14. **Không** có APPROVED DECISION mới, **không** Gate 2, **không** TASK-007, **không** git init hay tạo mã/pipeline. Sơ đồ AR-07, AR-08 vẽ lại cho khớp chính sách mới.

**Thay đổi rev.5 (19/10/2026) theo "TASK-006 — GATE 2 ARCHITECTURE SELECTION" của bạn:** (1) ghi nhận **USER SELECTION: phương án B** (§7.0) — **chưa phải APPROVED DECISION**, chờ bạn xác nhận Architecture Decision; (2) Q-A1 chuyển **đã giải quyết cho mục đích chọn backend** (không còn chặn); (3) kiểm lại nhận định về xác thực NestJS và thư viện chính theo tài liệu chính thức/npm registry (**§4.6**): nhận định cũ "tự lắp từ Passport" **lỗi thời một phần** — đã có gói chính thức `@nestjs/authentication`/`@nestjs/authorization` nhưng **pre-1.0**; (4) phân loại ADR-P01…P15: hàm ý bởi B / cần duyệt riêng / giao TASK-007 (**§11.1**), ràng buộc và tiêu chí chọn ORM, hàng đợi, phiên (**§11.2**), danh sách ADR cần bạn xác nhận (**§11.3**); (5) thêm F-26, F-27, R-15. MFA, nhà cung cấp LLM, ngân sách, Payload Approval Policy và thay đổi ngoài SRS **giữ nguyên chưa duyệt**. Git local đã khởi tạo (chưa commit, chưa remote). Điểm số §4.3 giữ làm lịch sử, **không dùng** để chọn. **Không** TASK-007, **không** Gate 2 tự duyệt. **Cập nhật sau xác nhận ADR-P06/P15 (D-049):** AR-08 vẽ lại (hybrid), §6.2/§6.4 đồng bộ, nội dung ADR-P06/P15 ở [architecture-decision-v0.1](architecture-decision-v0.1.md).


> **Điểm chấm ở §4 là đánh giá chủ quan của người soạn (PROPOSAL), không phải dữ liệu thực nghiệm.** Không có phép đo hiệu năng, chi phí hay công sức thực tế nào trong tài liệu này. Ước tính chi phí ở §5.9 và §6.8 dựa trên giả định nêu rõ và nguồn thứ cấp chưa đối chiếu trang chính thức.

---

## 1. Architecture Drivers

### 1.1. Ràng buộc kỹ thuật, nhóm, chi phí, prototype

| ID | Driver | Nhãn · Nguồn | Hệ quả kiến trúc |
|---|---|---|---|
| DR-01 | Nhóm 2 người; thời gian còn lại chưa biết; không cắt phạm vi trừ khi người dùng yêu cầu | USER · D-029, D-013, SRS C-1 | Giảm số thành phần vận hành; ưu tiên khung ít keo dán; hai người phải hoán đổi được việc |
| DR-02 | Prototype học thuật; 2 tòa, dữ liệu tổng hợp; không cam kết vận hành thật | USER · D-004, D-023, SRS C-2, NFR-07 | Không cần HA/scale-out thực; cần khôi phục dữ liệu mẫu và demo ổn định |
| DR-03 | Chi phí phát triển và triển khai thấp | Yêu cầu TASK-006 | Phần mềm mã nguồn mở, chạy trên một máy; không dịch vụ trả phí bắt buộc |
| DR-04 | Phạm vi L1–L9, V1, U1, Q1–Q3, A1–A3, A4, IoT giả lập; 141 FR, 13 NFR | APPROVED · D-009…D-012, D-017, D-025, D-036 | Phải bao phủ mọi module; IoT/OCR là Đợt 4–5 nên **cắm thêm được** |
| DR-05 | Yêu cầu viết độc lập công nghệ; chưa chọn stack | USER · SRS C-8, D-006 (PROPOSAL) | Tài liệu này không đổi FR; stack chỉ là ứng viên |
| DR-06 | **Mức thạo thực tế của từng thành viên với từng ngôn ngữ/khung: UNKNOWN** | UNKNOWN — USER STATEMENT 19/10/2026 ("chưa có đánh giá chính xác") | **Không mặc định A hay B**; §4.5, §7 đưa kế hoạch thu bằng chứng |
| DR-07 | Máy phát triển quan sát được: Docker 27.1.1, Python 3.11.9, Node 22.18, PostgreSQL 17.0, JDK 17/11 | FACT (đo trên máy này, 19/10/2026) | **Không** suy ra kỹ năng nhóm hay máy của thành viên còn lại; chỉ cho thấy Docker Compose + PostgreSQL cục bộ khả thi |
| DR-08 | Bạn **ưu tiên nghiên cứu** React + TypeScript + Tailwind CSS (frontend) và Node.js/NestJS (backend); AI qua AI Gateway trong backend | PREFERENCE (19/10/2026) — chưa phải quyết định; **không** dùng làm căn cứ mặc định chọn B | Frontend React + TS + Tailwind áp dụng chung cho A và B; backend vẫn so sánh Django/NestJS cùng tiêu chí (§4.5) |
| DR-09 | Thư mục dự án **không phải kho git**, chưa có mã nguồn. Bạn định hướng **GitHub Private Repository**: git local trước, **kiểm secrets và dữ liệu nhạy cảm trước khi tạo remote hoặc push** | FACT (kiểm 19/10/2026) · PREFERENCE (Q-A9) | F-20, F-24; chưa tạo pipeline, chưa git init ở TASK-006 |

### 1.2. Nhóm yêu cầu chức năng định hình kiến trúc

| ID | Driver | Truy vết | Hệ quả |
|---|---|---|---|
| DR-10 | Nghiệp vụ lõi là CRUD + luồng duyệt + vòng đời trạng thái (14 ST) + sổ giao dịch + nhật ký | FR-FEE, PAY, TKT, MNT, NTF; ST-01…ST-14 (D-036) | CSDL quan hệ có giao dịch; không cần xử lý luồng dữ liệu lớn |
| DR-11 | Phân quyền = vai trò × phạm vi (tòa/căn) × **quan hệ cư trú hiệu lực theo thời gian**; kiểm phía máy chủ; BQT ≠ BQL | FR-AUTH-02/03/05, NFR-02, SC-109 | Một lớp chính sách trung tâm, kiểm thử theo ma trận quyền |
| DR-12 | Tham số nghiệp vụ có **ngày hiệu lực**; không hằng số cứng | FR-CFG-01/02, NFR-09 | Dịch vụ cấu hình dùng chung; truy vấn "tại ngày D" thống nhất |
| DR-13 | Tài chính **không xóa, chỉ đảo**; nhật ký **bất biến**; đính chính bằng bản ghi mới | FR-PAY-05, FR-AUD-01/07, NFR-05 | Bảng chỉ-thêm (append-only), quyền DB hạn chế UPDATE/DELETE |
| DR-14 | Đồng thời: giảm lượt QR và đặt tiện ích phải **nguyên tử**; ghi thu trùng cảnh báo | FR-QR-07, FR-AMN-04, SC-203/407/422 | Giao dịch + ràng buộc trong CSDL; một CSDL chính giản hóa |
| DR-15 | Việc nền: nhắc, sinh việc bảo trì theo lịch, outbox gửi tin có thử lại, dọn retention, chạy A3 | FR-NTF-05/06, FR-MNT, FR-AUD-06, FR-AI-12 | Bộ lập lịch + hàng đợi việc bền vững |
| DR-16 | Cư dân/bảo vệ dùng web trên điện thoại; quét QR bằng camera; không điều khiển thiết bị | FR-QR-09, D-010, SRS §1 | Web responsive/PWA; camera trình duyệt cần ngữ cảnh an toàn (HTTPS) — **F-02** |
| DR-17 | Tệp: ảnh đồng hồ/bằng chứng, đính kèm, xuất báo cáo cho Excel | FR-MTR, FR-NTF-07, FR-AUD-05 | Kho tệp cục bộ + xuất tệp; không đồng bộ hai chiều |

### 1.3. Thuộc tính chất lượng (ISO 25010 chọn lọc)

| ID | Thuộc tính | Truy vết | Mức quan trọng (PROPOSAL) |
|---|---|---|---|
| QA-01 | Bảo mật xác thực/phân quyền/dữ liệu | NFR-01, 02, 03; SC-109, 411 | Rất cao |
| QA-02 | Riêng tư PII | NFR-04; D-022; FR-AUTH-06, FR-AI-04, FR-NTF-04; SC-413/414 | Rất cao |
| QA-03 | Toàn vẹn dữ liệu, audit | NFR-05, 06; FR-AUD-01 | Cao |
| QA-04 | Khả năng kiểm thử | NFR-10; test song song | Cao |
| QA-05 | Dễ bảo trì, cấu hình | NFR-09 | Trung bình–cao |
| QA-06 | Hiệu năng (giữ chỗ): phát hành 1 kỳ ≤ 60 s, thao tác ≤ 2 s | NFR-08; SC-431/432 (ASSUMPTION) | Thấp (dữ liệu 2 tòa nhỏ) |
| QA-07 | Khả dụng/khôi phục demo; sao lưu | NFR-07, 12 | Trung bình |
| QA-08 | Triển khai được trên máy nhóm | NFR-07; DR-03 | Cao |
| QA-09 | Khả năng giải thích AI, lưu phiên bản mô hình | NFR-11; FR-AI-06 | Trung bình |
| QA-10 | Ngoại tuyến hạn chế (chỉ nhập bù) | NFR-13; FR-QR-10 | Thấp |

### 1.4. Tích hợp và riêng tư

| ID | Driver | Nhãn · Nguồn | Hệ quả |
|---|---|---|---|
| DR-20 | Mọi hệ ngoài là **mô phỏng**; không giả định API thật; thanh toán thật ngoài phạm vi | USER · D-012, D-014, BA-05, BA-07; boundary §8 | Cổng/adapter cho Payment, Message, IoT; ghi thu thủ công là đường chính |
| DR-21 | Không gửi PII cư dân ra dịch vụ AI bên ngoài (ẩn danh nếu cần); chưa chọn mô hình/hosting | USER · D-022; FR-AI-04 | AI mặc định không rời vùng tin cậy; đường ra Internet nếu có phải qua một cổng kiểm soát (§6) |
| DR-22 | AI không thay quyền người duyệt; luôn có baseline khi AI tắt/lỗi | FR-AI-01/02/03; BR-752 | AI sau một cổng có thể tắt; hệ thống không phụ thuộc AI |
| DR-23 | Luật bảo vệ dữ liệu cá nhân chưa chọn/đối chiếu | ASSUMPTION · A09, SRS C-6 | Không tuyên bố tuân thủ luật; tối thiểu hóa + gắn nhãn PII |
| DR-24 | IoT chỉ giả lập; dữ liệu gắn `nguồn = giả lập`; chống trùng theo định danh sự kiện | D-012; FR-SIM-01…04 | Điểm nhận sự kiện HTTP có khử trùng; không cần broker cho mô phỏng |
| DR-25 | Cho phép đánh giá External LLM API (OpenAI GPT, DeepSeek, Gemini) qua AI Gateway/Provider Adapter | USER (yêu cầu phân tích, 19/10/2026) | §6; **không** sửa D-022; gửi PII ra ngoài = quyết định mới cần duyệt (§6.6) |
| DR-26 | **Responsive Web + PWA dùng chung React/TypeScript**; giao diện tốt trên điện thoại; quét QR bằng camera khi phù hợp; thông báo trong ứng dụng; **Web Push là ứng viên cần kiểm thử**; giao diện theo quyền (cư dân, BQL, BQT, bảo vệ, kỹ thuật); **chưa yêu cầu React Native/native**. Tham chiếu các app cư dân trong research (HomeID, SaLink, Sity) | PREFERENCE (Q-A2, 19/10/2026); benchmark app là SOURCE CLAIM chưa kiểm chứng; SRS §1 (Gate 1) ghi "ứng dụng web/di động" | §2.4 H-12 (H-12a baseline; H-12b–d CONDITIONAL/DEFERRED); F-02, F-23, F-25 |
| DR-27 | Ưu tiên chất lượng tổng thể: **Production-minded, Prototype-sized, Scale-ready, Not Overengineered** | PREFERENCE (19/10/2026) | Ánh xạ ở §7 (bảng 4 ưu tiên); ba mức MVP REQUIRED / SCALE-READY / DEFERRED ở §5 |
| DR-28 | Hạ tầng demo: **Docker Compose trên máy nhóm** là baseline; VPS tùy chọn để demo online; **RAM/GPU chưa xác định, không giả định có GPU chuyên dụng**; hosting baseline 0 đồng | PREFERENCE (Q-A3, Q-A5) · UNKNOWN (phần cứng) | Mô hình sinh cục bộ lớn không là baseline (§6.3, §6.7) |
| DR-29 | External LLM API được phép **đưa vào Architecture Options**; mặc định không gửi PII hoặc dữ liệu nội bộ chưa được phép; chỉ xem xét **C0 hoặc payload đã kiểm tra và phê duyệt theo chính sách dữ liệu**; ẩn danh đơn giản **không đủ**; chức năng gọi ngoài **disabled** đến khi được duyệt; **ngân sách LLM chưa xác nhận** | PREFERENCE (Q-A4, Q-A5); D-022 APPROVED không đổi | §6.1, §6.6 (ND-1 siết lại), §6.5 (không đặt ngân sách) |

---

## 2. Candidate Architecture Options

Ba phương án khác nhau ở **công nghệ lõi và nơi đặt logic nghiệp vụ**. Phong cách kiến trúc (modular monolith, một PostgreSQL, Docker Compose một máy) của A và B **giống nhau**; khác ở ngôn ngữ, khung và mức "tự lắp ráp". Vị trí đặt AI là quyết định xuyên suốt, xem §6.

### 2.1. Phương án A — Python/Django modular monolith

| Mục | Mô tả |
|---|---|
| Phong cách | Một ứng dụng triển khai được (web process) + **worker cùng mã nguồn**; module hóa theo nhóm FR (Django apps); trong module dùng phân lớp đơn giản. Cổng/adapter **chỉ ở biên ngoài**: Payment, Message, IoT, AI, Files. Không DDD đầy đủ, không CQRS/event sourcing |
| Stack ứng viên | Python + Django + DRF + PostgreSQL; giao diện: **React + TypeScript + Tailwind CSS (theo ưu tiên của bạn, Q-A1/Q-A2)** — nên A là **backend Python + frontend TypeScript: hai ngôn ngữ, hai chuỗi công cụ**. Django templates + HTMX chỉ là phương án thay thế nếu bạn muốn một ngôn ngữ; hiện không phải ưu tiên |
| Ranh giới module | Residency · IAM+Policy · Config · Metering · Billing+Ledger · Service Ops · Access QR · Amenities · Notification · Reporting/Audit · AI Gateway · Adapter. **AR-04** |
| Lưu trữ | Một PostgreSQL, schema logic theo module, cột phạm vi tòa; bảng nhật ký/sổ giao dịch chỉ-thêm bằng quyền DB; tiền là số nguyên đồng; tệp ở volume cục bộ. Django có sẵn `ExclusionConstraint` cho PostgreSQL (chống chồng khoảng thời gian — liên quan FR-AMN-04): **SOURCE CLAIM có tài liệu** ([Django docs](https://docs.djangoproject.com/en/5.2/ref/contrib/postgres/constraints)) |
| Xác thực/phân quyền | Phiên có sẵn (DB-backed), mật khẩu băm có muối, khóa tạm cần bổ sung; **một lớp Policy** kiểm vai trò × phạm vi × quan hệ hiệu lực ở tầng service (quyền đối tượng DRF chỉ là lớp 1) |
| Tích hợp & mô phỏng | PaymentPort/MessagePort có bản mô phỏng; IoT simulator gửi HTTP kèm `event_id`; outbox trong DB; nhập/xuất CSV/Excel |
| AI | Qua AI Gateway (§6); hệ sinh thái Python thuận lợi cho bộ phân loại/OCR cục bộ nếu về sau cần |
| Triển khai | Docker Compose một máy (**AR-05**) |
| Ưu điểm | Nhiều "pin sẵn": xác thực, ORM, migration, giao diện quản trị cho cấu hình back-office; ít quyết định lắp ráp; ràng buộc DB mạnh có sẵn; hệ sinh thái AI/OCR cục bộ |
| Nhược điểm | Hai ngôn ngữ nếu dùng React (cả hai thành viên đều phải đụng cả hai); phụ thuộc mức thạo Python (Q-A1); admin site không thay giao diện nghiệp vụ theo vai trò |
| Chi phí / độ phức tạp | Chi phí chạy rất thấp (laptop; VPS tùy chọn). Độ phức tạp trung bình (do hai chuỗi công cụ). Công sức: thấp–trung bình (đánh giá tương đối) |

### 2.2. Phương án B — React + TypeScript + Tailwind CSS + NestJS + PostgreSQL (modular monolith)

| Mục | Mô tả |
|---|---|
| Phong cách | Một ứng dụng NestJS (web process) + **worker cùng image, lệnh khởi động khác**; mỗi module nghiệp vụ là một NestJS module, chỉ `exports` service công khai; React SPA tách riêng build tĩnh. Không microservices, không CQRS. Cổng/adapter chỉ ở biên ngoài như A |
| Stack ứng viên | **Một ngôn ngữ end-to-end (TypeScript)**: React + TypeScript + Tailwind CSS (công cụ build ứng viên: Vite — chưa xác minh) · NestJS · PostgreSQL 17. Lựa chọn **chưa chốt**: ORM/truy vấn (TypeORM / Prisma / Drizzle / Knex), thư viện phiên, hàng đợi trong PostgreSQL, thư viện kiểm tra đầu vào |
| Ranh giới module | Như A (AR-04); mỗi module = một NestJS module; quy tắc phụ thuộc kiểm bằng lint (§5.6) |
| Lưu trữ | Như A. **Lưu ý ORM:** ràng buộc loại trừ (chống chồng slot) và nhiều tính năng PostgreSQL nâng cao thường phải viết SQL thô trong migration; tài liệu Prisma hướng dẫn cách này cho các tính năng chưa biểu diễn được trong schema ([Prisma docs](https://www.prisma.io/docs/orm/v7/prisma-schema/data-model/unsupported-database-features) — **SOURCE CLAIM** tổng quát, không có trang riêng về exclusion constraint) |
| Xác thực/phân quyền | Phiên cookie phía máy chủ (lưu trong DB), Guard của NestJS là lớp 1, **Policy service** ở tầng service là lớp 2; giới hạn tốc độ bằng module throttler (mặc định lưu bộ nhớ từng tiến trình — F-18). **Hiện có gói chính thức `@nestjs/authentication` và `@nestjs/authorization` nhưng đều pre-1.0 (0.1.x) — xem §4.6, ADR-P04; chưa chọn** |
| Tích hợp & mô phỏng | Như A |
| AI | **AI Gateway là một NestJS module** (Provider Adapter): LLM API ngoài, runtime cục bộ tương thích, hoặc không dùng; **không mặc định cần dịch vụ Python** (§6) |
| Triển khai | Docker Compose một máy (AR-05); một image, hai lệnh (web, worker) |
| Ưu điểm | **Một ngôn ngữ cho cả hai thành viên**: kiểu dữ liệu/DTO có thể chia sẻ giữa giao diện và máy chủ; một chuỗi công cụ cho lint/test/CI; hệ thống module của NestJS khớp ranh giới module; Tailwind dựng giao diện nhanh |
| Nhược điểm | Phải **tự lắp ráp** nhiều phần (phiên, migration, hàng đợi, kiểm tra quyền đối tượng) — nhiều quyết định và keo dán; không có giao diện quản trị sẵn; hệ sinh thái ML/OCR cục bộ yếu hơn Python (giải bằng API ngoài, runtime cục bộ qua HTTP, hoặc biến thể V3); ràng buộc DB nâng cao cần SQL thô |
| Chi phí / độ phức tạp | Chi phí chạy rất thấp (như A). Độ phức tạp: trung bình (nhiều phần lắp ráp nhưng một ngôn ngữ). Công sức: trung bình (đánh giá tương đối) |

### 2.3. Phương án C — BaaS tự lưu trữ / hướng CSDL (RLS)

| Mục | Mô tả |
|---|---|
| Phong cách | Nền tảng BaaS dựng trên PostgreSQL: API tự sinh, xác thực có sẵn, **phân quyền bằng chính sách mức hàng (RLS)**, quy tắc nghiệp vụ trong hàm/trigger SQL và hàm biên; worker AI riêng |
| Stack ứng viên | BaaS tự lưu trữ trên PostgreSQL (ví dụ Supabase self-hosted) + hàm biên TS + worker Python + web client. Biến thể **bản đám mây** bị loại: PII nằm ở bên thứ ba, vị trí lưu trữ và luật chưa rõ (A09, D-022) |
| Ranh giới module / lưu trữ | Theo nhóm bảng/chính sách; logic phân tán giữa SQL, RLS và hàm biên (**AR-03**). Nhật ký bằng trigger; kho tệp của BaaS |
| Xác thực/phân quyền | JWT do BaaS cấp; RLS biểu diễn vai trò × phạm vi × quan hệ hiệu lực |
| AI | Worker Python đọc/ghi DB trực tiếp (khó cô lập PII hơn); bộ lọc egress trong worker |
| Ưu điểm | CRUD và quản trị dựng nhanh; xác thực có sẵn |
| Nhược điểm | Quy tắc phức tạp (phát hành phí, tách người lập–người duyệt, sổ giao dịch, ca đồng thời) khó viết/kiểm thử trong SQL và chính sách; RLS cấu hình sai là lỗ hổng im lặng; phụ thuộc nền tảng và nâng cấp; nhiều container tự vận hành |
| Chi phí / độ phức tạp | Chi phí chạy thấp; độ phức tạp vận hành trung bình, độ phức tạp logic cao ở luồng tài chính/duyệt |

### 2.4. Các lựa chọn chưa đưa vào MVP — phân loại, điều kiện kích hoạt, tác động (rev.3)

**Nguyên tắc (PROPOSAL, theo yêu cầu của bạn 19/10/2026):** *chưa cần ở quy mô hiện tại ≠ không phù hợp về lâu dài.* Mỗi lựa chọn dưới đây có (1) nhãn phân loại, (2) điều kiện kích hoạt, (3) tác động kiến trúc khi bổ sung, (4) "cửa mở" — biện pháp rẻ đã nằm trong thiết kế MVP để việc bổ sung sau không phải viết lại lõi. **Không công nghệ nào trong mục này được thêm vào MVP bởi tài liệu này**; mọi phạm vi, kiến trúc, stack vẫn DRAFT — NOT APPROVED cho đến Gate 2.

| Nhãn | Nghĩa |
|---|---|
| **REJECTED** | Xung đột với quyết định/yêu cầu **đã duyệt** (D-xxx, SRS). Chỉ mở lại bằng một quyết định mới của người dùng, không phải bằng đánh giá kỹ thuật. |
| **DEFERRED** | Chưa cần ở quy mô hiện tại; không vào MVP; xem lại khi điều kiện kích hoạt xảy ra. |
| **CONDITIONAL** | Có thể dùng nếu một điều kiện cụ thể **và** một quyết định của người dùng được thỏa; mặc định tắt/không dùng. |
| **SELECTIVELY APPLIED** | Một phần nguyên tắc/kỹ thuật **đã dùng** trong MVP (đã nằm ở §5 và §11); phần còn lại chưa. |

#### 2.4.0. Review đề xuất phân loại ban đầu của bạn

Đồng ý với phần lớn; điều chỉnh 7 điểm (lý do ghi rõ để bạn quyết):

| Mục | Đề xuất ban đầu | Review | Lý do |
|---|---|---|---|
| Event-driven nội bộ | CONDITIONAL | **Tách 5 thành phần**; domain events trong tiến trình và transactional outbox là **SELECTIVELY APPLIED** | Outbox đã là MVP REQUIRED (FR-NTF-05, ADR-P07). Riêng **nhật ký (FR-AUD-02) phải ghi đồng bộ trong cùng giao dịch**, không qua sự kiện bất đồng bộ (NFR-05, "đúng một bản ghi") |
| Full DDD | NOT RECOMMENDED FOR MVP | **Tách:** tactical DDD = SELECTIVELY APPLIED; full/strategic DDD = DEFERRED | Nhãn gốc không thuộc bộ 4 nhãn; Residency (quan hệ hiệu lực) và Ledger đã cần mô hình miền chặt |
| Clean Architecture | APPLY PRINCIPLES SELECTIVELY | **Tách nguyên tắc (SELECTIVELY APPLIED) và nhiều tầng đầy đủ (DEFERRED)** | Đồng ý hướng; chỉ chuẩn hóa nhãn và nêu rõ nguyên tắc nào dùng ngay |
| Native Mobile | DEFERRED | **CONDITIONAL**, tách theo mức đóng gói (PWA → đóng gói → React Native → native riêng) | Bạn vừa nêu định hướng **web + app** (DR-26) nên không thể coi là "hoãn vô điều kiện"; mức nào còn phụ thuộc tính năng cần có (H-12, Q-A2) |
| Database per Building | NOT RECOMMENDED FOR CURRENT SCOPE | **DEFERRED** (có điều kiện kích hoạt) | DEC01 (nhiều dự án/đơn vị vận hành) còn mở; hiện một BQL, báo cáo xuyên 2 tòa nên một DB là đúng |
| Redis | CONDITIONAL | Giữ CONDITIONAL, **làm rõ điều kiện** theo từng kịch bản (§2.4.2) | Nhiều bản sao sau **một** proxy chưa cần Redis; tránh kích hoạt sớm |
| Thiếu nhóm REJECTED | — | **Thêm 4 mục REJECTED** (H-16…H-19) | Chỉ những thứ xung đột quyết định đã duyệt mới nên là REJECTED; phần còn lại không bị loại tuyệt đối |

#### 2.4.1. Bảng phân loại

**Nhóm 1 — Triển khai, mở rộng, dữ liệu dùng chung**

| ID | Hướng | Nhãn | Điều kiện kích hoạt | Tác động kiến trúc khi bổ sung | Cửa mở đã có |
|---|---|---|---|---|---|
| H-01 | Microservices | **DEFERRED** | Một module cần triển khai/mở rộng/tài nguyên/bảo mật **độc lập được chứng minh bằng đo**; có người sở hữu từng dịch vụ; chu kỳ phát hành khác nhau | Ranh giới mạng + xác thực dịch vụ–dịch vụ; **mất giao dịch nguyên tử xuyên module** (phát hành phí, QR) → saga/bù trừ hoặc không tách; log/trace phân tán; phiên bản hợp đồng API. Ứng viên tách trước (ghép nối thấp): AI (V3), bộ gửi thông báo, IoT ingest. **Không** nên tách Finance/Residency/IAM | Façade module; cấm truy cập bảng chéo module; AI Gateway; outbox; kiểm phụ thuộc trong CI (§5.6) |
| H-02a | Domain/application events trong tiến trình | **SELECTIVELY APPLIED** | Mở rộng khi có nhiều phản ứng phụ độc lập (cập nhật báo cáo, thông báo) | Thêm bus nội bộ có kiểu; **không** dùng cho nhật ký (ghi đồng bộ cùng giao dịch) | Module phát sự kiện (AR-04) |
| H-02b | Transactional outbox | **SELECTIVELY APPLIED** (đã MVP REQUIRED) | Mở rộng khi có thêm loại tác dụng phụ (push, webhook, đồng bộ ngoài) | Thêm loại bản ghi + consumer; nhận việc bằng khóa hàng; khử trùng theo định danh (F-09) | ADR-P07; FR-NTF-05 |
| H-02c | Message broker (RabbitMQ/NATS/Redis Streams…) | **CONDITIONAL** | Consumer chạy tiến trình/host khác mà polling outbox không đáp ứng (độ trễ, fan-out nhiều người nhận, backpressure), hoặc sau khi tách dịch vụ (H-01) | Thêm hạ tầng + vận hành; chuyển sang giao nhận **at-least-once** nên mọi consumer phải idempotent (đã có `event_id`); outbox thành nguồn phát (relay) | Outbox + định danh sự kiện |
| H-02d | Event streaming/Kafka | **DEFERRED** | Cần phát lại lịch sử, nhiều consumer độc lập đọc cùng luồng, thông lượng lớn (ví dụ telemetry thiết bị thật) | Hạ tầng nặng; thiết kế lược đồ sự kiện có phiên bản, retention, thứ tự theo khóa | Phong bì sự kiện chuẩn hóa (§2.4.3) |
| H-02e | Event sourcing / CQRS | **DEFERRED** | Cần tái dựng trạng thái tại thời điểm bất kỳ cho nhiều loại đối tượng, hoặc tải đọc/ghi lệch rất lớn | Viết lại mô hình ghi/đọc; khó cho nhóm 2 người. Hiện **sổ chỉ-thêm + bút toán đảo + nhật ký bất biến** đã đáp ứng FR-PAY-05, FR-AUD-01 | ADR-P10 |
| H-03 | Kubernetes | **DEFERRED** | Cần điều phối nhiều host, tự phục hồi, rolling theo SLA, **và** có năng lực vận hành; hoặc nền tảng đích buộc dùng | Manifest/Helm, ingress, secret, lưu trữ có trạng thái (nên dùng PostgreSQL quản lý, không đặt DB trong cụm), observability bắt buộc. Bậc trung gian: Compose nhiều host hoặc dịch vụ container được quản lý | 12-factor; `/health`, `/ready`; image tag cố định; web không giữ trạng thái (§5.3–5.4) |
| H-04 | Nhiều máy/VPS | **DEFERRED** | Đo thấy một host không đủ (CPU/RAM/IO), hoặc cần tách DB vì rủi ro/sao lưu, hoặc có yêu cầu sẵn sàng | Cân bằng tải giữa host; DB qua mạng (TLS); kho tệp dùng chung (volume → object storage); kho đếm/phiên dùng chung; phân phối bí mật. **Bước rẻ nhất: tách PostgreSQL ra host riêng hoặc DB quản lý** | Cấu hình + dữ liệu portable (Compose + env; dump/restore; tệp qua giao diện lưu trữ) |
| H-05 | Cân bằng tải, nhiều bản sao web | **DEFERRED** (thiết kế SCALE-READY, §5.1) | Đo thời gian đáp ứng vượt NFR-08, hoặc cần triển khai không gián đoạn | Proxy nhiều upstream + health check; trạng thái dùng chung (xem H-06); kết nối WebSocket/SSE cần sticky hoặc pub/sub | Web không giữ trạng thái; phiên lưu DB; proxy cấu hình sẵn 1 upstream |
| H-06 | Redis | **CONDITIONAL** | Xem bảng chi tiết §2.4.2 | Xem §2.4.2 | Trừu tượng hóa kho đếm/phiên/hàng đợi (ADR-P13, ADR-P07) |
| H-07 | Serverless và dịch vụ quản lý (container PaaS, PostgreSQL quản lý) | **CONDITIONAL** | Cần demo công khai mà không tự vận hành; hoặc tách DB quản lý. Đánh giá theo 5 trục: bảo mật, dữ liệu, chi phí, tính di động, vận hành — **không loại chỉ vì là cloud** | Hàm serverless đòi stateless, giới hạn thời gian chạy (phát hành kỳ theo lô là việc dài → không hợp hàm), pooling kết nối DB, cold start, khác biệt môi trường dev; PaaS container ít tác động hơn. Dữ liệu hiện là tổng hợp (SRS C-2) nên D-022/A09 chưa bị chạm; **dữ liệu thật phải giải A09 trước** | Container hóa (§5.3); cấu hình qua env; không phụ thuộc dịch vụ riêng của nhà cung cấp |

**Nhóm 2 — Cấu trúc mã và dữ liệu**

| ID | Hướng | Nhãn | Điều kiện kích hoạt | Tác động kiến trúc khi bổ sung | Cửa mở đã có |
|---|---|---|---|---|---|
| H-08a | Tactical DDD (Residency quan hệ hiệu lực, Billing/Ledger, Policy) | **SELECTIVELY APPLIED** | Đã dùng cho hai miền có logic phức tạp | Mô hình miền tách khỏi mô hình lưu trữ **tại module đó** | Ranh giới module theo nghiệp vụ (AR-04) |
| H-08b | Full/strategic DDD (ánh xạ bounded context đầy đủ, ACL giữa mọi module) | **DEFERRED** | Số quy tắc/ngoại lệ vượt khả năng giữ trong service; nhiều đội | Thêm lớp ánh xạ giữa module, tài liệu ngữ cảnh | Glossary + domain model đã duyệt (D-036) |
| H-09a | Nguyên tắc Clean Architecture: miền không phụ thuộc hạ tầng; **hàm thuần** cho tính phí, truy vấn hiệu lực, quyết định Policy (test không cần DB); port ở biên ngoài (Payment/Message/IoT/AI/Files); use case = service theo hành động | **SELECTIVELY APPLIED** | Đã dùng; chỉ tạo abstraction khi có lý do rõ (biên ngoài hoặc logic cần test riêng) | — | ADR-P05, ADR-P06 |
| H-09b | Clean Architecture **nhiều tầng đầy đủ** (entities/use cases/adapters/frameworks, ánh xạ mỗi tầng, DTO nhiều lớp cho mọi module) | **DEFERRED**; **không** áp cho module CRUD | Nhiều cơ chế giao tiếp dùng chung use case (web + app + batch + sự kiện), logic module vượt ngưỡng, hoặc cần đổi khung | Thêm lớp use case + ánh xạ **chỉ ở module phức tạp**; tăng mã khuôn | Nguyên tắc H-09a |
| H-10 | CSDL riêng cho mỗi module | **DEFERRED** | Cần quyền sở hữu dữ liệu và triển khai độc lập ở mức dịch vụ | Bỏ join/giao dịch xuyên module; báo cáo phải tổng hợp; đồng bộ dữ liệu | Schema logic theo module; cấm truy cập chéo bảng |
| H-11 | CSDL riêng cho mỗi tòa | **DEFERRED** | Yêu cầu cô lập pháp lý/quản trị mạnh giữa tòa/dự án (đa dự án, đơn vị vận hành khác nhau — DEC01 còn mở), hoặc scoping không chứng minh được đủ | Định tuyến kết nối theo tòa; migration nhiều DB; báo cáo xuyên tòa phải tổng hợp. **Bước thay thế rẻ hơn:** schema theo tòa, hoặc RLS làm lớp phòng thủ thứ hai (CONDITIONAL, F-03) | Mọi bảng có phạm vi tòa; lớp truy cập dữ liệu có phạm vi |

**Nhóm 3 — Ứng dụng cho người dùng (định hướng web + app, DR-26)**

| ID | Hướng | Nhãn | Điều kiện kích hoạt | Tác động kiến trúc khi bổ sung | Cửa mở đã có |
|---|---|---|---|---|---|
| H-12a | PWA (web responsive, cài lên màn hình chính) | **Baseline — PREFERENCE của bạn (Q-A2)**; chưa APPROVED | — | Giới hạn đã biết: Web Push trên iOS (≥16.4) chỉ hoạt động khi đã cài lên màn hình chính ([ví dụ tài liệu nhà cung cấp](https://documentation.onesignal.com/docs/web-push-for-ios)); `BarcodeDetector` không có trên iOS ([caniuse](https://caniuse.com/mdn-api_barcodedetector)) nên cần thư viện giải mã QR; camera cần HTTPS (F-02); ngoại tuyến chỉ nhập bù (NFR-13) | API REST JSON tách khỏi giao diện |
| H-12b | Đóng gói WebView quanh cùng mã web (ví dụ Capacitor) | **CONDITIONAL** | Cần push gốc ổn định (thông báo khẩn FR-EMG, nhắc nợ), camera gốc cho QR trên iOS, phân phối qua cửa hàng ứng dụng, **và** kiểm thử PWA cho thấy không đáp ứng; **bạn chưa yêu cầu** (Q-A2) | Dùng lại gần toàn bộ giao diện; thêm build/ký/phân phối ứng dụng, plugin gốc, dịch vụ push (FCM/APNs) là **hệ ngoài mới** → qua MessagePort mô phỏng (E-02, D-014) | Xem dưới bảng |
| H-12c | React Native (ứng viên: Expo) | **CONDITIONAL** | Giao diện gốc/hiệu năng/trải nghiệm vượt khả năng WebView và đủ năng lực nhóm | Chia sẻ TypeScript, kiểu, client API; **không** chia sẻ giao diện DOM/Tailwind web → hai mã giao diện | Một ngôn ngữ nếu chọn stack B |
| H-12d | App native riêng iOS/Android | **DEFERRED** | Yêu cầu nền tảng đặc thù không đáp ứng được bằng H-12b/c | Hai mã nguồn mới; không phù hợp nhóm 2 người nếu không cắt phạm vi khác (D-013) | — |

*Cửa mở cho H-12b–c (đã/ nên có ngay trong thiết kế API, không thêm công nghệ):* (a) API không phụ thuộc cookie để **quyết định quyền** — Policy chạy phía máy chủ, phiên có thể bổ sung **token (truy cập + làm mới, thu hồi được)** cho client gốc, khác với ADR-P04 hiện chọn cookie; (b) phiên bản API tương thích ngược (app đã cài không cập nhật cùng lúc với máy chủ); (c) MessagePort có kênh "push" mô phỏng; (d) hợp đồng API có thể mô tả bằng OpenAPI để sinh client kiểu (hợp đồng chi tiết thuộc TASK-007).
*Bằng chứng từ research (không đọc toàn bộ `orginal`, chỉ tìm từ khóa ở S09/S10/S11 và synthesis):* HomeID, SaLink, Sity là benchmark **SOURCE CLAIM**, chưa kiểm chứng; chúng nêu đăng nhập sinh trắc học (Sity slide 6, ưu tiên P2), nút cảnh báo khẩn cấp và ngoại tuyến "cần xác minh" (Sity), kênh push trong S08 — **không có yêu cầu nào đã được xác nhận mà chỉ native mới làm được**. Phạm vi chức năng của app cư dân vẫn là SRS Gate 1 (SRS §1: "ứng dụng web/di động"; FR không nêu native).

**Nhóm 4 — IoT và AI**

| ID | Hướng | Nhãn | Điều kiện kích hoạt | Tác động kiến trúc khi bổ sung | Cửa mở đã có |
|---|---|---|---|---|---|
| H-13 | MQTT broker | **CONDITIONAL** | Xem §2.4.3 | Xem §2.4.3 | IoT Ingest Port trung lập giao vận (§2.4.3) |
| H-14 | Dịch vụ AI Python riêng (V3) | **CONDITIONAL** | Cần mô hình Python tự huấn luyện, OCR cục bộ hoặc khối lượng AI cần cô lập tài nguyên; **không bắt buộc** cho OpenAI/DeepSeek/Gemini API | Thêm hợp đồng lõi ↔ AI (chỉ văn bản đã tối thiểu hóa), quyền DB tách (AI không đọc bảng PII), thêm container, chế độ suy giảm khi AI lỗi | AI Gateway/AiPort (§6.4) |
| H-15 | External LLM API (OpenAI GPT / DeepSeek / Gemini) | **CONDITIONAL — ứng viên khả thi** | ND-1 (chỉ C0 hoặc payload đã phê duyệt theo chính sách dữ liệu; ẩn danh đơn giản không đủ) **và** ND-4 (nhà cung cấp + trần ngân sách) được bạn duyệt; kiểm điều khoản dữ liệu nhà cung cấp; kiểm soát §6.5 đủ | Provider adapter trong AI Gateway, bí mật API phía máy chủ, quy tắc egress, hạn mức token, ghi log sử dụng. **D-022 không đổi** | AI Gateway; mặc định tắt (§6) |

**Nhóm 5 — REJECTED (xung đột quyết định/yêu cầu đã duyệt)**

| ID | Hướng | Nhãn | Căn cứ | Mở lại bằng |
|---|---|---|---|---|
| H-16 | Gửi **PII hoặc ảnh cư dân** ra dịch vụ AI bên ngoài (ND-2, ND-3) | **REJECTED** | D-022; FR-AI-04 | Quyết định mới của người dùng + giải A09 + thỏa thuận xử lý dữ liệu; **không** nằm trong TASK-006 |
| H-17 | Để AI/LLM **quyết định hoặc tự thực hiện** thao tác về tiền, quyền ra vào, quyền truy cập, nâng mức ưu tiên ca khẩn | **REJECTED** | SRS §1 nguyên tắc 4; FR-AI-01, FR-AI-03; D-036 | Quyết định mới |
| H-18 | Điều khiển thiết bị vật lý (barrier, khóa, thang máy) và CCTV/ANPR | **REJECTED** | D-010, D-012, D-017; SRS C-3 | Quyết định mới |
| H-19 | Cho phép sửa/xóa nhật ký và giao dịch đã ghi (quyền DB không hạn chế UPDATE/DELETE) | **REJECTED** | FR-AUD-01, FR-PAY-05 | Quyết định mới |

#### 2.4.2. Redis — đánh giá theo kịch bản

Redis là **CONDITIONAL**, không phải "không cần": mỗi kịch bản dưới đây có mốc kích hoạt riêng.

| Kịch bản | Cần Redis? | Cách xử lý **không** Redis ở MVP | Điều kiện kích hoạt Redis |
|---|---|---|---|
| Một host, một bản sao web + worker | Không | Phiên, bộ đếm, hàng đợi trong PostgreSQL/tiến trình | — |
| Nhiều bản sao web trên cùng host sau **một** reverse proxy | Chưa | Phiên lưu DB; **giới hạn tốc độ đặt ở proxy** (một điểm đếm chung nên đúng toàn cục); nhận việc bằng khóa hàng; một-worker-chạy-lịch bằng khóa tư vấn của PostgreSQL | Đọc phiên làm DB nóng (cần đo) |
| Nhiều host hoặc nhiều proxy | Có thể | Bộ đếm trong DB (tải thấp) | **Giới hạn tốc độ phân tán** cần kho dùng chung, hoặc thu hồi phiên tức thời trên nhiều host |
| Bộ nhớ đệm đọc nặng (báo cáo công nợ) | Chưa | Chỉ mục, view vật chất hóa, cache trong tiến trình có TTL | Nhiều bản sao cần cache chung nhất quán |
| Thông báo thời gian thực (WebSocket/SSE) tới nhiều bản sao — liên quan app/PWA | Có thể | Polling hoặc `LISTEN/NOTIFY` của PostgreSQL | Fan-out nhiều bản sao/host (pub/sub, streams) |
| Khóa phân tán | Không | Khóa tư vấn PostgreSQL | — |

**Tác động khi thêm:** thêm container + cấu hình lưu trữ (chấp nhận mất hay bền vững), mạng nội bộ, bí mật, giám sát; **chế độ lỗi phải quyết định cho từng việc** (giới hạn tốc độ đăng nhập: fail-closed hay rơi về bộ đếm DB). Redis chỉ giữ dữ liệu phái sinh/tạm: **nguồn sự thật nghiệp vụ vẫn là PostgreSQL**, riêng **giảm lượt QR (FR-QR-07), đặt tiện ích (FR-AMN-04) và ghi thu không được chỉ nằm trong Redis**. Cửa mở: `CounterStore`/`SessionStore`/`Queue` trừu tượng hóa (ADR-P13, ADR-P07) để thay bằng adapter Redis không đổi nghiệp vụ.

#### 2.4.3. MQTT — theo mục tiêu học thuật của IoT simulator

IoT chỉ giả lập (D-012) và là Đợt 5, **cắt đầu tiên** nếu thiếu thời gian (D-013, success-criteria §2.5). Bạn đã định hướng (Q-A8, **PREFERENCE**): HTTP simulator + `event_id` là baseline; MQTT là **optional experiment** nếu cần chứng minh giao thức IoT trong đồ án; không bắt buộc broker ở MVP. Chưa có tiêu chí đánh giá của khoa (D-029) nên mục tiêu học thuật cụ thể vẫn là **ASSUMPTION**.

| Mục tiêu học thuật | HTTP simulator (mặc định) | MQTT adapter (CONDITIONAL) |
|---|---|---|
| Khử trùng theo định danh (FR-SIM-02) | Trùng do thử lại của simulator — đủ để minh họa | Giao QoS 1 vốn là *at-least-once* nên **trùng xảy ra tự nhiên** ([man page Mosquitto](https://manpages.opensuse.org/Tumbleweed/mosquitto/mqtt.7.en.html): DUP chỉ là gợi ý, nên khử trùng bằng định danh ứng dụng) |
| Thiết bị im lặng ≠ bình thường (FR-SIM-04) | Heartbeat có hạn chờ | Last Will + keepalive cho cơ chế "mất kết nối bất thường" sẵn có |
| Dữ liệu lặp/trễ/mất (FR-SIM-01) | Mô phỏng được | Mô phỏng được |
| Gần thiết bị thật (ý tưởng ESP32/MQTT hoãn sau MVP — tài liệu tham khảo, **PROPOSAL** D-006) | Giữ phong bì sự kiện; đổi adapter khi có thiết bị | Gần thực tế hơn |
| Chi phí | Không thêm thành phần | Một broker (ví dụ Mosquitto) + xác thực/ACL/TLS + subscriber + thiết kế topic + test; **thêm một miền lỗi** |

**Đề xuất:** thiết kế **IoT Ingest Port trung lập giao vận** với phong bì sự kiện `{event_id, device_id, thời điểm thiết bị, thời điểm nhận, nguồn = giả lập, payload}`; **adapter HTTP là mặc định**, adapter MQTT là CONDITIONAL. **Điều kiện kích hoạt:** bạn/giảng viên coi trình diễn giao thức là mục tiêu luận văn, hoặc Đợt 5 còn thời gian sau Đợt 1–4, hoặc có thiết bị thật. **Tác động khi thêm:** 1 container broker + 1 adapter ở worker; **lõi không đổi** nếu port đã có; bảo mật: ACL theo thiết bị, TLS, thông tin xác thực riêng cho từng thiết bị, giám sát broker. Việc thêm MQTT là quyết định của bạn (Q-A8), không tự vào MVP.

#### 2.4.4. Vấn đề NFR mới và liên hệ với các lựa chọn hoãn

Chi tiết từng khả năng ở §5; bảng này chỉ ghi **vấn đề mới lộ ra** và lựa chọn hoãn liên quan.

| Chủ đề | MVP (tham chiếu) | Vấn đề mới | Lựa chọn hoãn liên quan | Kích hoạt khi |
|---|---|---|---|---|
| CI/CD | §5.2: kiểm tra mỗi PR, triển khai thủ công | Chưa có kho git (F-20); nếu có app thì cần thêm pipeline build/ký ứng dụng | Tự động triển khai, staging, registry (H-04) | Có nhiều môi trường hoặc nhiều người triển khai |
| Docker | §5.3: multi-stage, Compose | Build app gốc cần chuỗi công cụ riêng (chỉ nếu chọn H-12b/c) | H-03 Kubernetes | Nhiều host (H-04) |
| Rollback | §5.4: tag + mở rộng/co lại | **App đã cài không lùi cùng máy chủ** → API phải tương thích ngược | Blue/green, canary | Cần triển khai không gián đoạn |
| Cân bằng tải | §5.1: proxy một upstream | WebSocket/SSE (thông báo thời gian thực) cần sticky hoặc pub/sub | H-05, H-06 | Đo vượt NFR-08 hoặc cần HA |
| Độ tin cậy | §5.7: sao lưu, outbox, idempotency | Outbox nhiều worker cần nhận việc nguyên tử (F-09); push gửi lỗi cần thử lại + trạng thái (FR-NTF-05) | H-02c broker | Consumer tách tiến trình/host |
| Bảo trì | §5.6: ranh giới module + lint | Nhiều client (web + app) → cần hợp đồng API có phiên bản và sinh client kiểu | H-09b Clean nhiều tầng; H-01 | Logic module vượt ngưỡng hoặc nhiều đội |

#### 2.4.5. Lộ trình tiến hóa minh họa (không cam kết)

Compose một host (MVP) → *(nếu xác nhận)* app đóng gói trên cùng API (H-12b) → nhiều bản sao web sau một proxy (H-05) → tách hoặc dùng PostgreSQL quản lý (H-04) → Redis khi nhiều proxy/pub-sub (H-06) → tách dịch vụ AI (H-14) → broker khi consumer tách (H-02c) → Kubernetes/microservices chỉ khi có **nhiều host và nhiều đội** (H-03, H-01). Mỗi bước chỉ làm khi điều kiện ở bảng 2.4.1 xảy ra và được bạn duyệt.

---

## 3. Sơ đồ kiến trúc (diagram-design; HTML nguồn `docs/architecture/diagrams/`, SVG `docs/diagrams/svg/`)

Dựng bằng skill `diagram-design` theo yêu cầu người dùng (D-042), skin mặc định, tuân quy tắc nối đường trực giao và ngân sách ≤ 9 nút/sơ đồ. **Không có** ERD vật lý, API hay sequence mức implementation (thuộc TASK-007), và **không có** pipeline hay cấu hình Docker (chỉ sơ đồ ý niệm).

### 3.1. AR-01 — Ngữ cảnh hệ thống (chung mọi phương án)
![ar-01](../diagrams/svg/ar-01.svg)

### 3.2. AR-02 — Container của phương án A và B
![ar-02](../diagrams/svg/ar-02.svg)

### 3.3. AR-03 — Container của phương án C
![ar-03](../diagrams/svg/ar-03.svg)

### 3.4. AR-04 — Ranh giới module (A và B)
![ar-04](../diagrams/svg/ar-04.svg)

### 3.5. AR-05 — Triển khai demo (Docker Compose một máy)
![ar-05](../diagrams/svg/ar-05.svg)

### 3.6. AR-06 — CI/CD, triển khai có phiên bản và rollback
![ar-06](../diagrams/svg/ar-06.svg)

### 3.7. AR-07 — Luồng dữ liệu, ranh giới tin cậy và egress AI
![ar-07](../diagrams/svg/ar-07.svg)

### 3.8. AR-08 — AI Gateway hybrid: AI cục bộ, External LLM, ML tương lai (vẽ lại ở rev.5)
![ar-08](../diagrams/svg/ar-08.svg)

---

## 4. Architecture Decision Analysis

### 4.1. Trọng số và thang điểm (PROPOSAL — chủ quan)

Thang 1–5, **5 = tốt nhất** (với "độ phức tạp" và "công sức", 5 = ít nhất). Trọng số do người soạn đề xuất, tổng 100; người dùng có thể đổi. Hai tiêu chí **phụ thuộc mức thạo của nhóm** (công sức, phù hợp nhóm) được chấm riêng theo kịch bản ở §4.2 vì mức thạo là **UNKNOWN** (DR-06). **Rev.4:** thêm bộ trọng số W2 phản ánh ưu tiên bạn nêu (maintainability 15, feasibility = bao phủ 10 + tích hợp 14, development effort 18; bảo mật 12, độ phức tạp 8, chi phí 5, kiểm thử 8, phù hợp nhóm 10); W1 là bộ rev.2.

| Tiêu chí | Trọng số | A | B | C | Giải thích điểm (tóm tắt) |
|---|---|---|---|---|---|
| Bao phủ yêu cầu (FR/NFR) | 15 | 5 | 5 | 3 | A, B bao phủ đủ; C khó biểu diễn duyệt tách người, sổ giao dịch, nguyên tử nhiều bước bằng SQL/RLS |
| Bảo mật và bảo vệ PII | 15 | 4 | 4 | 3 | A, B cô lập bằng Policy + AI Gateway + quyền DB; C: RLS sai cấu hình, worker đọc DB trực tiếp |
| Dễ bảo trì | 10 | 4 | 4 | 3 | B: một ngôn ngữ, module NestJS; A: khung có quy ước chặt, nhưng hai chuỗi công cụ (frontend React + TypeScript là ưu tiên của bạn); C: logic ba nơi |
| Độ phức tạp (5 = thấp) | 10 | 3 | 3 | 3 | A: hai ngôn ngữ/chuỗi công cụ; B: nhiều phần tự lắp ráp; C: nhiều container + ba nơi chứa logic |
| Công sức phát triển (5 = thấp) | 15 | theo kịch bản | theo kịch bản | theo kịch bản | Xem §4.2 |
| Chi phí hosting/vận hành | 5 | 5 | 5 | 4 | Cả ba tự lưu trữ trên một máy; C nhiều container hơn |
| Khả năng kiểm thử | 10 | 4 | 4 | 3 | A, B: test tích hợp với PostgreSQL thật; C: test chính sách RLS khó |
| Khả thi tích hợp (AI, IoT giả lập, adapter) | 10 | 4 | 4 | 3 | **rev.4: A hạ 5 → 4** vì không giả định GPU (Q-A3) và AI chủ yếu qua gateway/API nên lợi thế ML cục bộ của Python thu hẹp; C: qua hàm biên/worker |
| Phù hợp nhóm 2 người | 10 | theo kịch bản | theo kịch bản | theo kịch bản | Xem §4.2 |

### 4.2. Kịch bản mức thạo của nhóm (mức thạo = UNKNOWN; kịch bản chỉ để xem độ nhạy)

| Kịch bản | Mô tả | Công sức / phù hợp nhóm (A) | (B) | (C) |
|---|---|---|---|---|
| N1 | **Trung tính kỹ năng:** A ít keo dán hơn (khung có sẵn xác thực, migration, ràng buộc), B tiết kiệm chuyển đổi ngôn ngữ | 4 / — | 3 / — | 3 / — |
| N2 | **Trung tính kỹ năng:** chi phí chuyển đổi giữa hai ngôn ngữ nặng hơn chi phí lắp ráp | 3 / — | 4 / — | 3 / — |
| S1 | Nhóm thạo TypeScript/React hơn Python | 3 / 2 | 4 / 5 | 3 / 3 |
| S2 | Nhóm thạo Python hơn TypeScript (React vẫn phải học ở mức đủ dùng) | 5 / 4 | 2 / 2 | 2 / 2 |
| S3 | Ngang nhau ở từng ngôn ngữ | 4 / 3 | 3 / 4 | 3 / 3 |

Ở N1, N2 tiêu chí "phù hợp nhóm" bị **bỏ khỏi tổng** (không có dữ kiện). N1 và N2 là hai cách đọc đối lập của **cùng một nhận định chủ quan** (chi phí lắp ráp so với chi phí chuyển ngôn ngữ), nên chúng cho biết biên độ của sự không chắc chắn.

### 4.3. Tổng điểm có trọng số theo kịch bản (đã tính bằng script, PROPOSAL)

| Kịch bản | W1: A | W1: B | W1: C | W2: A | W2: B | W2: C |
|---|---|---|---|---|---|---|
| N1 — A ít keo dán | **4,11** | 3,94 | 3,06 | **4,08** | 3,88 | 3,06 |
| N2 — chuyển ngôn ngữ nặng | 3,94 | **4,11** | 3,06 | 3,88 | **4,08** | 3,06 |
| S1 — TS/React mạnh hơn | 3,75 | **4,20** | 3,05 | 3,69 | **4,17** | 3,05 |
| S2 — Python mạnh hơn | **4,25** | 3,60 | 2,80 | **4,25** | 3,51 | 2,77 |
| S3 — ngang nhau | **4,00** | 3,95 | 3,05 | **3,97** | 3,89 | 3,05 |

Độ nhạy (W2; gấp đôi bảo mật, gấp đôi maintainability, gấp đôi công sức): **dấu của chênh lệch A–B không đổi** trong từng kịch bản; riêng "công sức gấp đôi" làm khoảng cách rộng hơn (N1: A 4,06 / B 3,73; N2: A 3,73 / B 4,06; S2: A 4,36 / B 3,28).

**Cách đọc (trung thực):**
1. Ở các kịch bản **trung tính** (N1, N2) và **ngang nhau** (S3), A và B chênh ≤ 0,23 và **đổi chiều giữa N1 và N2**: không đủ cơ sở để chọn.
2. Chỉ khi biết kỹ năng (S1 hoặc S2) chênh lệch mới lớn (0,5–0,7) và nghiêng về stack mà nhóm thạo hơn. **Mức thạo là biến quyết định, và đang UNKNOWN.**
3. **C đứng cuối ở mọi kịch bản.**
4. Điểm "bao phủ" của A, B bằng nhau vì cả hai đáp ứng được FR; khác biệt nằm ở công sức và rủi ro, không ở khả năng.

**Hạn chế:** (1) điểm do một người chấm; (2) chưa đo giờ công thật; (3) chưa phản ánh đường cong học khung mới (NestJS cần hiểu DI/decorator; Django có quy ước chặt hơn).

### 4.4. Đánh đổi chính

| Đánh đổi | A (Django) | B (NestJS) | C (BaaS) |
|---|---|---|---|
| Số ngôn ngữ | 2 nếu React (1 nếu HTMX) | 1 | 3 (SQL + TS + Python) |
| Số quyết định tự lắp ráp | Ít (khung quy ước chặt) | Nhiều (phiên, ORM, migration, hàng đợi) | Vừa (cấu hình nền tảng) |
| Ràng buộc DB nâng cao | Có sẵn `ExclusionConstraint` | SQL thô trong migration | Trong SQL/RLS |
| ML/OCR cục bộ | Tự nhiên (Python) | API ngoài / runtime HTTP / V3 | Worker Python |
| Giao diện quản trị sẵn | Có (cho back-office cấu hình) | Không | Có (bảng điều khiển BaaS) nhưng không phải giao diện nghiệp vụ |

### 4.5. So sánh Django và NestJS theo ưu tiên của bạn (maintainability, feasibility, development effort)

Cùng tiêu chí cho cả hai; **không** phụ thuộc kỹ năng. "Có sẵn" = thành phần chính thức của khung; "Bên thứ ba" = gói ngoài khung (cần chọn, kiểm bảo trì); "Tự dựng" = viết keo dán. Phần lớn nhãn "có sẵn" dưới đây là **kiến thức phổ biến, chưa dẫn nguồn**; chỗ có nguồn thì ghi nguồn.

| Hạng mục (liên quan FR/NFR) | Django (A) | NestJS (B) | Ghi chú / nhãn |
|---|---|---|---|
| Phiên, đăng nhập, băm mật khẩu (NFR-01) | Có sẵn (khung trưởng thành) | **Gói chính thức `@nestjs/authentication` 0.1.x** (phiên phía máy chủ, scrypt, JWT/refresh, TOTP) — **pre-1.0, mới phát hành 29/09/2026**; hoặc tự lắp từ gói bên thứ ba | **Sửa ở rev.5** (trước đó ghi "tự lắp"): xem §4.6. Khóa tạm sai liên tiếp: gói chính thức có (2FA 5 lần); khóa lưu DB qua các lần khởi động vẫn cần kiểm |
| MFA/TOTP (Q-A6) | Bên thứ ba (django-otp: TOTP RFC 6238 + mã dự phòng; một trang tổng hợp nêu **bảo trì chậm — cần kiểm repo**) | Bên thứ ba (otplib: TOTP RFC 6238, tương thích ứng dụng xác thực) | SOURCE CLAIM thứ cấp ([django-otp](https://tessl.io/registry/tessl/pypi-django-otp), [otplib](https://npmjs.com/package/otplib)); thư viện chưa chạy thử; **khả thi tương đương**. **Rev.5:** NestJS còn có TOTP trong gói chính thức (§4.6) |
| Migration CSDL | Có sẵn | Tùy ORM chọn (thêm một quyết định) | |
| Chống chồng lịch (FR-AMN-04) | `ExclusionConstraint` có sẵn ([Django docs](https://docs.djangoproject.com/en/5.2/ref/contrib/postgres/constraints)) — **FACT** | SQL thô trong migration; Prisma hướng dẫn cách này cho tính năng chưa hỗ trợ ([Prisma docs](https://www.prisma.io/docs/orm/v7/prisma-schema/data-model/unsupported-database-features)); ORM khác chưa kiểm | A nhẹ công hơn; B khả thi |
| Việc nền/hàng đợi **không Redis** (FR-NTF-05, ADR-P07) | Django 6 có API Tasks nhưng backend có sẵn **chỉ cho dev/test**; chạy thật cần backend bên thứ ba + tiến trình worker ([Django docs](https://django.readthedocs.io/en/6.0.x/topics/tasks.html)) | `@nestjs/bullmq` chính thức **dựa trên Redis** ([NestJS docs](https://docs.nestjs.com/techniques/queues)); thay thế dựa PostgreSQL: pg-boss (SKIP LOCKED, cron, tạo job trong giao dịch; **tuyên bố "exactly-once" của README chưa kiểm — không dựa vào**) ([npm](https://npmjs.com/package/pg-boss)) | **Cả hai đều cần chọn thư viện hoặc tự dựng bộ poll outbox** (`FOR UPDATE SKIP LOCKED`); đường mặc định của NestJS kéo theo Redis nên phải chủ động tránh (Redis vẫn CONDITIONAL) |
| Giao diện back-office (cấu hình biểu phí, tiện ích) | Django admin có sẵn — **nhưng đi thẳng vào model, bỏ qua Policy ứng dụng**; nếu dùng phải giới hạn cho Quản trị + MFA | Không có; phải dựng trong React | Rủi ro bảo mật của admin ghi ở F-03 |
| Chia sẻ kiểu dữ liệu frontend–backend | Qua OpenAPI + sinh client (hai ngôn ngữ) | Dùng chung kiểu/DTO TypeScript hoặc OpenAPI | B giảm lệch hợp đồng |
| PWA, quét QR, Web Push phía giao diện | Như nhau (React + TS) | Như nhau | Phía máy chủ Web Push cần VAPID + thư viện (chưa kiểm cho cả hai) |
| AI Gateway/adapter HTTP | Tương đương | Tương đương | SDK nhà cung cấp chưa kiểm |
| ML/OCR cục bộ (Đợt 3–4, không GPU) | Thư viện Python nếu cần | Qua V3 hoặc gọi API; thư viện Node chưa kiểm | Ít quan trọng khi AI chủ yếu qua gateway/quy tắc |
| Kiểm thử tích hợp với PostgreSQL thật | Test runner có sẵn | Jest + công cụ HTTP test (ứng viên) | Tương đương |
| Ràng buộc kiến trúc/maintainability | Khung quy ước chặt; dễ "fat model" nên cần quy tắc service layer | Module + DI rõ; ranh giới giữ bằng lint | Cả hai cần kiểm phụ thuộc trong CI |
| Số ngôn ngữ/chuỗi công cụ | **2** (Python + TypeScript) vì frontend React + TS | **1** | Khác biệt cấu trúc rõ nhất |

**Kết luận §4.5 (PROPOSAL):** về **feasibility** A và B ngang nhau (mọi hạng mục khó đều làm được ở cả hai). Về **development effort** A tiết kiệm keo dán backend (phiên, migration, ràng buộc), B tiết kiệm chuyển đổi ngôn ngữ. Về **maintainability** hai bên ngang nhau nếu kiểm phụ thuộc trong CI. **Không có hạng mục nào loại được một trong hai stack.** Quyết định thực chất phụ thuộc kỹ năng (UNKNOWN) và kết quả thu bằng chứng ở §7.

### 4.6. Kiểm tra lại nhận định NestJS và thư viện chính theo tài liệu chính thức (19/10/2026)

Nguồn: trang tài liệu NestJS và **npm registry** (đọc qua công cụ trích xuất; **FACT ở mức "tài liệu/registry nói như vậy"**, chưa chạy thử mã, chưa đọc nguyên văn từng dòng). Mục tiêu: sửa nhận định cũ, **không** chọn thư viện (việc của TASK-007).

| Mục | Kết quả kiểm | Nhãn | Tác động |
|---|---|---|---|
| NestJS lõi | `@nestjs/core` dist-tag `latest` = 12.1.3; `legacy` = 11.2.7 ([registry](https://registry.npmjs.org/@nestjs/core)) | FACT (registry) | Dùng dòng 12 |
| Xác thực chính thức | Tài liệu mô tả gói `@nestjs/authentication`: phiên cookie phía máy chủ (token băm, `HttpOnly`/`Secure`/`SameSite=Lax`), băm mật khẩu scrypt (`node:crypto`), JWT + refresh xoay vòng, TOTP (bí mật mã hóa, mã dự phòng băm, khóa sau 5 lần sai), kho dữ liệu qua giao diện (`SessionStore`…; ví dụ PostgreSQL với Drizzle và TypeORM); bộ nhớ trong bị từ chối khi `NODE_ENV=production` ([docs](https://docs.nestjs.com/security/authentication)) | FACT (docs) | **Nhận định cũ "tự lắp từ Passport" lỗi thời một phần.** Bài hướng dẫn không nhắc Passport |
| Mức trưởng thành gói xác thực | Phiên bản **0.1.1** (12/10/2026), bản đầu 0.0.1 ngày 29/09/2026, MIT; peer `@nestjs/core ^12`; Node ≥ 20.19 ([registry](https://registry.npmjs.org/@nestjs/authentication)) | FACT (registry) | **Pre-1.0, chưa đầy 3 tuần tuổi:** API có thể đổi, chưa có lịch sử bảo mật. Không đủ bằng chứng để gọi là sẵn sàng sản xuất — **rủi ro R-15** |
| Phân quyền chính thức | `@nestjs/authorization` 0.1.0 (08/10/2026): policy theo lớp (`@Policy()`, `can()`/`authorize()`, `@Can()`), guard toàn cục **từ chối mặc định** ([docs](https://docs.nestjs.com/security/authorization), [registry](https://registry.npmjs.org/@nestjs/authorization)) | FACT (docs, registry) | Có thể là nơi đặt Policy; **Policy nghiệp vụ (vai trò × phạm vi × quan hệ cư trú hiệu lực) vẫn do ta viết** và phải qua ma trận quyền SC-109. Cũng pre-1.0 |
| Giới hạn tốc độ | `@nestjs/throttler` 6.7.1 (peer tới Nest 12; Node ^20.19 / ^22.12 / ≥24); lưu bộ nhớ trong theo mặc định, môi trường phân tán dùng kho Redis cộng đồng ([docs](https://docs.nestjs.com/security/rate-limiting), [registry](https://registry.npmjs.org/@nestjs/throttler/latest)) | FACT (docs, registry) | Xác nhận F-18: chỉ đúng với **một bản sao**. "Mỗi tiến trình đếm riêng" là suy ra, trang không nói thẳng |
| Hàng đợi chính thức | Bull/BullMQ **dùng Redis**, trang không nêu lựa chọn khác ([docs](https://docs.nestjs.com/techniques/queues)) | FACT (docs) | Xác nhận: không dùng hàng đợi chính thức nếu chưa có Redis (DEFERRED) |
| pg-boss (hàng đợi trên PostgreSQL) | README: cần PostgreSQL ≥ 13, Node ≥ 22.12, dựa trên `SKIP LOCKED`; **"maintained by one person"** ([GitHub](https://github.com/timgit/pg-boss)); phiên bản/ngày phát hành chưa xác minh | SOURCE CLAIM (README) | Khả thi trên PostgreSQL 17 và Node 22.18 của máy dev; rủi ro người bảo trì đơn lẻ. Phương án tự dựng poll outbox vẫn mở |
| ORM và ràng buộc loại trừ (FR-AMN-04) | Trang ràng buộc của Drizzle liệt kê default/not null/unique/check/PK/FK/index, **không** có EXCLUDE ([docs](https://orm.drizzle.team/docs/indexes-constraints)); Prisma: SQL thô cho tính năng chưa hỗ trợ (§7, SOURCE CLAIM tổng quát); **TypeORM: chưa kiểm được** (trang không truy cập được) | SOURCE CLAIM / UNKNOWN | Dự kiến **SQL thô trong migration** cho ràng buộc chống chồng slot với mọi ORM; chọn ORM ở TASK-007 (§11.2) |
| Môi trường | Máy dev: Node 22.18 (FACT, đã ghi) đáp ứng yêu cầu Node ≥ 22.12 của pg-boss và ≥ 20.19 của gói NestJS; image sản xuất phải ghim phiên bản Node | FACT + ASSUMPTION | Ghi vào ràng buộc TASK-007 |

**Hệ quả cho so sánh Django/NestJS (không chấm lại, bạn không yêu cầu):** ở hạng mục xác thực, NestJS **ít lắp ráp hơn** nhận định cũ nhưng **non trẻ hơn**; Django có phiên/băm mật khẩu trong khung đã trưởng thành. Điều này nằm trong rủi ro bạn đã chấp nhận (học framework, công lắp ráp); nó **không đổi** lựa chọn B của bạn nhưng đổi **nội dung rủi ro** (thêm "gói xác thực chính thức còn pre-1.0").

---

## 5. NFR & DevOps Readiness Review

Phạm vi: đánh giá phương án **B (NestJS)** và so với **A (Django)** trên cùng tiêu chí; C chỉ ghi chú khi khác biệt đáng kể. Ba mức:

- **MVP REQUIRED** — triển khai thật để demo/kiểm thử.
- **SCALE-READY** — thiết kế sẵn khả năng mở rộng nhưng **chưa** dựng hạ tầng phức tạp.
- **DEFERRED** — chỉ làm khi có nhu cầu hoặc được phê duyệt.

**Không mặc định** Kubernetes, Redis, Kafka, microservices hay nhiều VPS. Tên thư viện/công cụ bên dưới là **ứng viên, chưa xác minh phiên bản/giấy phép** trừ khi có liên kết nguồn. **Không** tạo mã, pipeline hay cấu hình Docker ở TASK-006; mọi mục là mô tả khả năng cần có. Không mục nào tạo yêu cầu mới được coi là đã duyệt.

### 5.1. Scalability & Load Balancing

Tải dự kiến (ASSUMPTION — SRS không nêu số căn): 2 tòa; đỉnh tải là phát hành kỳ phí (lô), giờ cao điểm quét QR tại chốt, hỏi đáp A2. NFR-08 (≤ 60 s phát hành kỳ, ≤ 2 s thao tác) đang là giữ chỗ.

| Hạng mục | Mức | B (NestJS) | A (Django) | Truy vết |
|---|---|---|---|---|
| Mở rộng dọc (tăng CPU/RAM máy demo) | MVP REQUIRED | Đủ cho 2 tòa; chưa đo | Tương đương | NFR-08, SC-431 |
| API không giữ trạng thái người dùng trong bộ nhớ tiến trình; phiên lưu DB; tệp qua giao diện lưu trữ | SCALE-READY (thiết kế ngay, chưa chạy nhiều bản sao) | Controller/service không giữ state; phiên lưu PostgreSQL | Phiên DB có sẵn | DR-02 |
| Trạng thái dùng chung giữa các bản sao (phiên, bộ đếm giới hạn tốc độ, nhận việc, khóa lịch) | SCALE-READY | Phiên → DB; nhận việc → khóa hàng; "một worker chạy lịch" → khóa tư vấn của PostgreSQL; bộ đếm giới hạn tốc độ **chỉ trong tiến trình** ở MVP (F-18) | Tương đương (cache tùy chọn) | F-18 |
| Cân bằng tải (reverse proxy nhiều upstream) | SCALE-READY | Proxy cấu hình sẵn 1 upstream; thêm bản sao sau proxy cùng máy là thao tác cấu hình | Tương đương | — |
| Nhiều bản sao web + nhiều máy | **DEFERRED** | Không cần ở quy mô này | Tương đương | — |
| Nút cổ chai DB: phát hành kỳ theo lô, QR giảm lượt nguyên tử, hàng đợi + FTS cùng DB | MVP REQUIRED: chỉ mục cho truy vấn nóng (tòa, kỳ, căn), phân trang, giới hạn kích thước xuất báo cáo, lô ghi trong giao dịch; **kiểm tải nhỏ trước demo** theo SC-431 | Kết nối qua pool kích thước nhỏ | Tương đương | NFR-05, 08 |
| Pgbouncer, bản sao đọc, phân vùng bảng, cache Redis, CDN | **DEFERRED** | — | — | — |

**Đánh giá:** B và A đều đáp ứng NFR-08 ở mức demo nếu làm đủ các mục MVP; không có khác biệt kiến trúc đáng kể. Chưa có số đo (ASSUMPTION).

### 5.2. CI/CD (GitHub Actions)

Tiền đề: DR-09 (hiện chưa có kho git/mã nguồn; giả định dùng GitHub — Q-A9). Hạn mức: tài liệu GitHub nêu gói Free có **2.000 phút/tháng** cho GitHub Actions ([GitHub Docs](https://docs.github.com/en/get-started/learning-about-github/githubs-plans)) — **SOURCE CLAIM**; cách tính với kho riêng tư chưa kiểm.

| Hạng mục | Mức | B (NestJS) | A (Django) | Truy vết |
|---|---|---|---|---|
| Kiểm tra trên mỗi PR: cài đặt, lint, kiểm kiểu, test đơn vị + tích hợp với PostgreSQL (service container), chạy migration từ DB trống, test ma trận quyền và test đồng thời | MVP REQUIRED | ESLint + `tsc` + Jest (ứng viên) | Ruff/mypy tùy chọn + trình chạy test của Django/pytest (ứng viên) | NFR-10, SC-109, 203, 407 |
| Kiểm tra bảo mật: audit phụ thuộc, quét bí mật | MVP REQUIRED | `npm audit` (ứng viên) | `pip-audit` (ứng viên) | NFR-03, NFR-04 |
| SAST (CodeQL), Dependabot, quét ảnh image | SCALE-READY | Có thể bật sau | Tương đương | NFR-03 |
| Build image có tag theo mã băm commit | MVP REQUIRED (build cục bộ hoặc trong CI) | Multi-stage (§5.3) | Tương đương | §5.4 |
| Đẩy image lên registry (ví dụ GHCR) | SCALE-READY | Demo trên một máy có thể không cần | Tương đương | — |
| Cổng triển khai: required status checks + review chéo của người còn lại (nhóm 2 người) trước khi merge (**cưỡng chế bằng GitHub phụ thuộc gói tài khoản — chưa kiểm, RV-06; nếu thiếu thì kiểm tra thủ công có ghi nhận hạn chế, không gọi là cổng cưỡng chế**); **triển khai demo là thao tác thủ công có xác nhận** | MVP REQUIRED | Tương đương | Tương đương | — |
| Tự động triển khai từ `main`, môi trường staging, canary | **DEFERRED** | — | — | — |

**Đánh giá:** hai phương án tương đương; B có lợi nhờ một chuỗi công cụ TypeScript cho cả giao diện và máy chủ (một cache phụ thuộc, một bước lint/test); A cần hai chuỗi (Python + TypeScript nếu dùng React).

### 5.3. Containerization

| Hạng mục | Mức | B (NestJS) | A (Django) | Truy vết |
|---|---|---|---|---|
| Docker multi-stage: stage build (có công cụ dev) tách khỏi stage chạy (chỉ phụ thuộc production, người dùng không phải root, không có công cụ build) | MVP REQUIRED | Giao diện React build tĩnh; backend build ra JS; image chạy chỉ cài phụ thuộc production | Giao diện build tĩnh; image Python gọn | NFR-03 |
| Docker Compose cho demo: proxy, app (web + worker cùng image), db, volume, kiểm tra sức khỏe; công cụ simulator/seed/backup chạy theo yêu cầu (profile) | MVP REQUIRED | AR-05 | Tương đương | NFR-07, 12 |
| Cấu hình và bí mật qua biến môi trường; không đưa vào image hay kho mã; có mẫu `.env.example` | MVP REQUIRED | Tương đương | Tương đương | NFR-03, NFR-04 |
| Quét ảnh, SBOM, ký image | SCALE-READY / DEFERRED | — | — | — |
| Kubernetes, Swarm | **DEFERRED** (không đề xuất) | — | — | — |

### 5.4. Deployment & Rollback

Sơ đồ **AR-06** (§3.6).

| Hạng mục | Mức | Ghi chú | Truy vết |
|---|---|---|---|
| Image có phiên bản: tag theo mã băm commit/semver; **không dùng `latest`** trong cấu hình demo | MVP REQUIRED | Giữ ít nhất hai tag gần nhất trên máy | — |
| Health check: liveness (`/health`: tiến trình sống) và readiness (`/ready`: DB truy cập được, phiên bản migration đúng kỳ vọng) | MVP REQUIRED | Compose chờ DB sẵn sàng trước khi chạy app | — |
| Rollback: triển khai lại tag trước bằng một thao tác | MVP REQUIRED | Chạy tập lệnh smoke sau khi lùi | — |
| Tương thích migration: **mở rộng/co lại** (thêm cột nullable → backfill → chuyển đọc/ghi → xóa ở bản sau); migration chỉ đi tới; **sao lưu trước khi migrate**; không đổi tên/xóa cột trong cùng bản phát hành với mã dùng nó | MVP REQUIRED | Bản mã cũ phải chạy được trên DB đã migrate: đó là điều kiện để rollback mã không cần lùi DB; lùi DB bằng khôi phục sao lưu là đường cuối | NFR-05, 12 |
| Chạy migration như một bước riêng trước khi khởi động app | SCALE-READY | Tránh hai bản sao cùng migrate | — |
| Smoke test sau triển khai (gọi vài endpoint cốt lõi) | SCALE-READY | Có thể làm tay ở MVP | — |
| Blue/green, rolling, canary, tự động lùi | **DEFERRED** | Demo chấp nhận gián đoạn ngắn | — |
| Cờ tính năng bằng cấu hình (tắt AI, tắt kênh ngoài) | MVP REQUIRED | Khớp FR-AI-02 | FR-AI-02 |

### 5.5. Rate Limiting & Security

| Hạng mục | Mức | B (NestJS) | A (Django) | Truy vết |
|---|---|---|---|---|
| Đăng nhập: giới hạn theo (tài khoản, IP), khóa tạm khi sai liên tiếp, thông báo lỗi chung (chống dò tài khoản), mật khẩu băm có muối. **Bộ đếm khóa lưu trong DB, không chỉ trong bộ nhớ** (để không mất khi khởi động lại) | MVP REQUIRED | Throttler + bảng đếm trong DB (ứng viên) | Gói/biện pháp tương đương (ứng viên) | NFR-01, SR-03 |
| API chung: giới hạn theo người dùng và IP, kích thước body/tệp tải lên, phân trang tối đa, giới hạn xuất báo cáo | MVP REQUIRED (trong tiến trình) | `@nestjs/throttler` mặc định lưu bộ nhớ từng tiến trình: **chỉ đúng với một bản sao** ([NestJS docs](https://docs.nestjs.com/security/rate-limiting): bộ nhớ trong; môi trường phân tán dùng kho Redis cộng đồng) | Tương đương | NFR-03 |
| Kho đếm dùng chung khi nhiều bản sao; giới hạn ở tầng proxy | SCALE-READY | Trừu tượng hóa kho đếm; cấu hình giới hạn ở proxy | Tương đương | F-18 |
| Redis làm kho đếm/cache | **DEFERRED** | — | — | — |
| **QR:** mã ngẫu nhiên khó đoán, tra cứu phía máy chủ (FR-QR-01); giới hạn quét theo bảo vệ, theo mã QR và theo IP; phản hồi đồng nhất khi mã không tồn tại; [**PROPOSAL, chưa phải yêu cầu**: khóa tạm mã khi sai nhiều lần — phải làm rõ lỗi nào được tính, chiều vào/ra (FR-QR-08: chiều ra không khóa), thời hạn và quyền mở khóa trước khi thành yêu cầu; không tự đặt giá trị]; hạn mức 5 QR/căn (FR-QR-04); ghi nhật ký quét thất bại; giảm lượt nguyên tử (FR-QR-07) | MVP REQUIRED | Tương đương | Tương đương | FR-QR-01…07, 11; SC-203, 208 |
| Chống lạm dụng AI: hạn mức theo người dùng/ngày và theo tháng toàn hệ thống (§6.5) | MVP REQUIRED | AI Gateway | AI Gateway | FR-AI-04 |
| Chống tràn thông báo/outbox, giới hạn tạo tệp | SCALE-READY | — | — | — |
| **RBAC + phạm vi:** deny-by-default; Policy ở tầng service; mọi truy vấn kèm phạm vi (tòa/căn/quan hệ hiệu lực) qua một lớp truy cập dữ liệu có phạm vi; kiểm quyền không chỉ ở controller; ma trận kiểm thử "được/bị chặn" (SC-109) | MVP REQUIRED | Guard (lớp 1) + Policy service (lớp 2) | Quyền DRF/đối tượng (lớp 1) + Policy service (lớp 2) | NFR-02; FR-AUTH-02/03/05 |
| Header an toàn, CORS chặt, CSRF cho phiên cookie, CSP | MVP REQUIRED | Công cụ cho Nest/Express (ứng viên) | Middleware có sẵn | NFR-03 |
| WAF, CAPTCHA | **DEFERRED** | — | — | SR-03 |
| **MFA/TOTP cho Quản trị và Kế toán** (ưu tiên của bạn, Q-A6) | **MVP REQUIRED nếu bạn duyệt như yêu cầu mới** — SRS hiện **chưa có** MFA; đánh giá ở §5.5.1 | Gói TOTP bên thứ ba + quy trình khôi phục | Gói TOTP bên thứ ba + quy trình khôi phục | NFR-01 (mở rộng — cần change request) |

### 5.5.1. MFA/TOTP — đánh giá khả thi trong MVP (Q-A6, PREFERENCE)

| Mục | Đánh giá |
|---|---|
| Nhãn | **PREFERENCE** (bạn ưu tiên). **Không phải yêu cầu của SRS Gate 1**: NFR-01 không nêu MFA ⇒ thêm MFA là yêu cầu mới, cần change request/quyết định của bạn; tài liệu này chưa coi là đã duyệt |
| Phạm vi đề xuất | Quản trị hệ thống và Kế toán (bạn nêu). **Câu hỏi mở (không chặn):** có mở rộng tới Thủ quỹ, Trưởng/phó BQL và BQT (những vai duyệt hoặc ghi nhận tiền) không |
| Khả thi | TOTP (RFC 6238) có gói cho cả hai khung (django-otp; otplib) — **SOURCE CLAIM thứ cấp**, chưa chạy thử. Công sức tương đối **thấp–trung bình** (đánh giá chủ quan) |
| Thành phần cần có | Đăng ký thiết bị (mã QR cấp phát bí mật), xác minh khi đăng nhập, **mã dự phòng dùng một lần**, giới hạn số lần thử, **bảo vệ bí mật TOTP khi lưu** (khóa ứng dụng, không lưu rõ), cửa sổ lệch đồng hồ, nhật ký sự kiện (FR-AUD), quy trình khôi phục khi mất thiết bị |
| Rủi ro riêng của nhóm 2 người | **Tự khóa chính mình** khi mất thiết bị: cần mã dự phòng lưu ngoại tuyến và quy trình để người quản trị còn lại đặt lại (có nhật ký) |
| Nếu MVP **chưa** triển khai MFA | **Rủi ro còn lại phải ghi rõ:** chiếm được tài khoản đặc quyền thì thay đổi được cấu hình/phát hành phí (không sửa được sổ cái và nhật ký). **Biện pháp thay thế (không đồng nghĩa an toàn):** mật khẩu mạnh + khóa tạm (NFR-01), phiên ngắn và đăng xuất khi nhàn rỗi, tách người lập–người duyệt (FR-AUTH-04), giới hạn truy cập quản trị theo mạng/proxy trong demo, cảnh báo đăng nhập bất thường qua nhật ký, không dùng tài khoản dùng chung, dữ liệu demo là tổng hợp |
| Lưu ý Django admin | Nếu A dùng admin cho back-office thì **bắt buộc** MFA + giới hạn Quản trị, vì admin bỏ qua Policy ứng dụng |

### 5.6. Maintainability

| Hạng mục | Mức | B (NestJS) | A (Django) | Truy vết |
|---|---|---|---|---|
| Ranh giới module: chỉ lộ giao diện dịch vụ; **quy tắc phụ thuộc kiểm tự động trong CI** (không vòng, không truy cập bảng của module khác) | MVP REQUIRED | NestJS module + công cụ kiểm phụ thuộc (ứng viên: dependency-cruiser/eslint boundaries) | Django app + công cụ kiểm import (ứng viên: import-linter) | NFR-09; F-07 |
| Quy tắc phụ thuộc đề xuất: IAM → Residency; Finance → Config, Notification; Ops → Notification; QR → Ops; Notification không import module nghiệp vụ | MVP REQUIRED | AR-04 | AR-04 | — |
| Ghi log có cấu trúc, mã tương quan yêu cầu, không PII (§5.8) | MVP REQUIRED | Tương đương | Tương đương | NFR-03 |
| Kiểm thử: đơn vị + tích hợp (PostgreSQL thật) + ma trận quyền + đồng thời; tên test chứa mã FR | MVP REQUIRED | Jest (ứng viên) | Test runner có sẵn/pytest | NFR-10 |
| Migration có phiên bản trong kho mã | MVP REQUIRED | Phụ thuộc ORM đã chọn; ràng buộc loại trừ và trigger cần SQL thô | `ExclusionConstraint` có sẵn trong Django | FR-AMN-04; F-21 |
| Sinh tài liệu OpenAPI từ mã | SCALE-READY (khả năng; hợp đồng API thuộc TASK-007) | Có công cụ cho Nest (ứng viên) | Có công cụ cho DRF (ứng viên) | — |
| Giao diện công khai của module (façade) + sự kiện nội bộ có kiểu để sau này tách | SCALE-READY | Tương đương | Tương đương | — |
| Tách module thành dịch vụ riêng | **DEFERRED** | — | — | — |

### 5.7. Reliability & Recovery

| Hạng mục | Mức | Ghi chú | Truy vết |
|---|---|---|---|
| Sao lưu: `pg_dump` theo lịch + trước mỗi migrate; sao lưu volume tệp; **diễn tập khôi phục** vào DB tạm trước khi demo | MVP REQUIRED | **Mục tiêu ứng viên do bạn nêu: RPO 24 giờ, RTO 4 giờ (PREFERENCE, không phải cam kết).** Sao lưu hằng ngày + trước migrate về lý thuyết phù hợp RPO 24 giờ; **RTO chỉ biết sau khi diễn tập khôi phục và đo thời gian — hiện chưa có số đo** | NFR-12, NFR-07 |
| Lưu nhật ký WAL / khôi phục theo thời điểm | SCALE-READY → DEFERRED | Chỉ khi cần RPO nhỏ hơn 24 giờ | — |
| Thử lại có kiểm soát: outbox gửi tin lùi cấp số nhân, giới hạn lần, trạng thái "Gửi lỗi" (FR-NTF-05); gọi AI thử lại tối đa 1–2 lần, có jitter, chỉ lỗi tạm thời | MVP REQUIRED | AI không ghi dữ liệu nghiệp vụ nên thử lại an toàn | FR-NTF-05, FR-AI-02 |
| **Idempotency:** ghi thu có **khóa chống phát lại kỹ thuật** (chống bấm đúp/gửi lại cùng một yêu cầu) **tách khỏi phát hiện trùng nghiệp vụ**: cùng căn/số tiền/thời điểm/tham chiếu → **cảnh báo, cần người xác nhận rồi vẫn ghi được** (FR-PAY-06, SC-422, EX-404); đảo và ghi lại đúng căn là luồng hợp lệ (FR-PAY-15). **Không** đặt ràng buộc duy nhất cứng trên tham chiếu nghiệp vụ (cần change request nếu muốn cấm tuyệt đối); `event_id` cho IoT (FR-SIM-02); khử trùng thông báo; nhận việc theo khóa bản ghi | MVP REQUIRED | Khóa idempotency cho POST tài chính: SCALE-READY | SC-422; FR-SIM-02 |
| Xử lý lỗi: ranh giới giao dịch rõ; tắt êm khi nhận SIGTERM (hoàn tất việc đang chạy); thời hạn chờ cho mọi lời gọi ra ngoài; cầu dao đơn giản cho nhà cung cấp AI | MVP REQUIRED (cầu dao đơn giản); thư viện cầu dao đầy đủ: SCALE-READY | — | NFR-05 |
| Dữ liệu mẫu nạp lại được để khôi phục trạng thái đầu kịch bản | MVP REQUIRED | Tập lệnh seed DS-1…DS-9 | NFR-07 |
| HA, sao chép, đa vùng | **DEFERRED** | — | — |

### 5.8. Observability

| Hạng mục | Mức | Ghi chú | Truy vết |
|---|---|---|---|
| Log có cấu trúc (JSON): mức, mã tương quan, mã người dùng (không PII), kết quả; **bộ lọc PII/mật khẩu** trước khi ghi; xoay vòng log của container | MVP REQUIRED | Log ứng dụng ≠ nhật ký nghiệp vụ | NFR-03 |
| `/health` và `/ready` | MVP REQUIRED | §5.4 | — |
| Nhật ký nghiệp vụ (FR-AUD) tách khỏi log ứng dụng | MVP REQUIRED | Append-only, đọc theo quyền | FR-AUD-01/02 |
| Chỉ số tối thiểu: số việc nền lỗi, độ trễ outbox, tình trạng DB, tiêu thụ token AI — lấy bằng truy vấn nội bộ/tập lệnh | MVP REQUIRED (nội bộ) | Nếu đưa lên giao diện người dùng thì là FR mới cần duyệt, **không** coi là đã có | — |
| Điểm cuối `/metrics` dạng Prometheus, gắn OpenTelemetry | SCALE-READY | — | — |
| Prometheus + Grafana + Loki, theo dõi vết phân tán, cảnh báo tự động | **DEFERRED** | Demo dùng danh sách kiểm tra tay | — |

### 5.9. Chi phí vận hành ước tính (kèm giả định)

Đơn vị USD/tháng; **không quy đổi VND** (tỷ giá ngoài phạm vi). Tất cả là **ASSUMPTION**, chưa khảo giá nhà cung cấp.

| Kịch bản | Thành phần | Giả định | Ước tính/tháng |
|---|---|---|---|
| K1 — laptop nhóm (khuyến nghị cho demo) | Hosting 0; CI nằm trong hạn mức miễn phí; AI ngoài **tắt** | Không dịch vụ trả phí | ≈ 0 |
| K2 — demo trực tuyến | 1 VPS nhỏ (khoảng 2 vCPU/4 GB) + tên miền + AI ngoài bật theo mô hình §6.8 | VPS 10–25; tên miền 1–2; AI 1–14 (mô hình token) | ≈ 12–41 |
| K3 — mở rộng (chỉ tham chiếu, **DEFERRED**) | 2+ VPS hoặc DB quản lý + registry + giám sát | Không có nhu cầu đã chứng minh | Không ước tính |

Chi phí vận hành bằng công sức (giờ/tuần) không ước tính được khi chưa biết mức thạo (Q-A1). Rủi ro chi phí lớn nhất là **lạm dụng gọi AI**, giảm bằng hạn mức cứng (§6.5), không phải hạ tầng. **Ngân sách LLM chưa được xác nhận (Q-A5)**: phần AI ở K2 chỉ minh họa độ lớn, không phải trần đề xuất.

### 5.10. Tổng hợp A so với B trên tiêu chí vận hành

| Tiêu chí | A (Django) | B (NestJS) | Khác biệt đáng kể? |
|---|---|---|---|
| Scalability, LB | Tương đương | Tương đương | Không |
| CI/CD | Hai chuỗi công cụ nếu dùng React | Một chuỗi TypeScript | Nhỏ, nghiêng B |
| Containerization | Tương đương | Tương đương | Không |
| Deployment/rollback | Migration và `ExclusionConstraint` có sẵn | Migration phụ thuộc ORM; cần SQL thô cho ràng buộc nâng cao | Nhỏ, nghiêng A |
| Rate limiting/security | Tự lắp ráp ít hơn | Tự lắp ráp nhiều hơn (phiên, khóa tạm); throttler mặc định theo tiến trình | Nhỏ, nghiêng A |
| Maintainability | Quy ước khung chặt | Module hệ thống rõ + kiểu chia sẻ | Hòa |
| Reliability | Tương đương | Tương đương | Không |
| Observability | Tương đương | Tương đương | Không |
| Mức thạo của nhóm | Chưa biết | Chưa biết | **Quyết định** (Q-A1) |

**Kết luận §5:** về NFR/DevOps, B **đáp ứng đủ** ở mức MVP REQUIRED và có thể SCALE-READY mà không cần Kubernetes/Redis/Kafka/nhiều VPS. B tốn thêm công lắp ráp so với A; bù lại có một ngôn ngữ end-to-end. Sự khác biệt về NFR giữa A và B nhỏ; **mức thạo của nhóm quyết định hơn** (§4.3).

---

## 6. AI: LLM API, cục bộ hay hybrid (qua AI Gateway)

### 6.1. Phân loại dữ liệu và điều kiện gửi ra ngoài (PROPOSAL — theo chỉ đạo Q-A4)

| Lớp | Nội dung | Ví dụ | Được gửi ra LLM API ngoài? |
|---|---|---|---|
| C0 | Tài liệu chung cư được phép công khai/sử dụng, **không chứa dữ liệu cá nhân**, đã duyệt | Nội quy, quy chế, FAQ **đã duyệt và còn hiệu lực** (FR-AI-07, FR-AI-10) | **Có thể**, chỉ khi tính năng được bật **và** payload thuộc lược đồ đã phê duyệt |
| C1 | **Dữ liệu nội bộ chưa được cho phép**, kể cả đã tổng hợp hoặc bỏ định danh | Chỉ số nước đã bỏ định danh căn, thống kê vận hành, nội dung phản ánh đã lọc | **Không**, trừ khi có phê duyệt riêng theo chính sách dữ liệu |
| C2 | **PII** hoặc dữ liệu gắn với người/căn hộ | Tên, SĐT, biển số, mã căn gắn tên, nội dung phản ánh thô, ảnh liên quan cư dân | **Không** (D-022, FR-AI-04) |
| C3 | Bí mật hệ thống, tài chính theo căn, thông tin xác thực | Công nợ theo căn, khóa API, mật khẩu | **Không** |

**Theo chỉ đạo của bạn (Q-A4, 19/10/2026, PREFERENCE):** mặc định **không** gửi PII hoặc dữ liệu nội bộ chưa được cho phép; chỉ xem xét C0 hoặc **payload đã được kiểm tra và phê duyệt theo chính sách dữ liệu**; **ẩn danh đơn giản không đủ để được phép gửi**; chức năng gọi ngoài ở trạng thái **disabled** cho đến khi được duyệt. **Hệ quả thiết kế:** ẩn danh/redaction chỉ là lớp **phát hiện và chặn** (phòng thủ nhiều lớp), **không phải căn cứ cho phép gửi**. Quyền gửi chỉ có khi (1) dữ liệu thuộc lớp được phép và (2) tồn tại một **Payload Approval Policy**: mỗi tính năng có lược đồ payload được phê duyệt (danh sách trường cho phép, giới hạn kích thước, nguồn dữ liệu), kiểm tự động trước khi gửi và có thể chặn. **Policy này chưa tồn tại và chưa được phê duyệt** — cần định nghĩa (ND-1).

**Các mức được phép gửi ra ngoài (PROPOSAL):**

| Mức | Cho phép | Trạng thái |
|---|---|---|
| L0 | Không gửi gì (mặc định) | **Mặc định** |
| L1 | Chỉ tài liệu C0 đã duyệt (ví dụ nhúng vector, tóm tắt tài liệu công khai, sinh bộ câu hỏi kiểm thử **tổng hợp**); **không có văn bản của cư dân** | Cần ND-1 + ND-4 |
| L2 | C0 + văn bản của cư dân (câu hỏi A2) thuộc payload đã phê duyệt | Cần phê duyệt chính sách dữ liệu riêng; **chưa đủ bằng chứng** rằng chính sách khả thi |

Dữ liệu demo là **tổng hợp** (SRS C-2) nên rủi ro thực tế trong demo thấp, nhưng kiến trúc phải giữ nguyên chính sách như thể dữ liệu thật.

### 6.2. Tính năng nào dùng LLM, tính năng nào dùng quy tắc/thuật toán cục bộ

| Tính năng | Quy tắc / thuật toán cục bộ | LLM API (qua gateway) | Mô hình cục bộ | Đề xuất (PROPOSAL) |
|---|---|---|---|---|
| A1 phân loại phản ánh (FR-AI-01…06) | Baseline từ khóa (Rule-based) **bắt buộc** (FR-AI-02); bộ phân loại truyền thống nhẹ là **ML** (cần dữ liệu có nhãn; **chưa có**, không phải baseline) | Văn bản phản ánh là C1/C2 tự do: **không bật ở MVP**; chỉ xem xét ở L2 sau khi chính sách dữ liệu được duyệt. Rủi ro: văn bản tự do có thể chứa PII | Không giả định GPU (Q-A3): mô hình nhỏ/bộ phân loại nhẹ cục bộ | **Baseline quy tắc**; bộ phân loại ML chỉ là thí nghiệm so sánh khi có bộ nhãn (xem architecture-decision §1.7); LLM ngoài không bật; người quyết định (FR-AI-01); ca khẩn **không** qua AI (FR-AI-03) |
| A2 hỏi đáp có trích dẫn (FR-AI-07…11) | Truy xuất từ khóa/FTS và **từ chối khi thiếu căn cứ** (quy tắc ngưỡng) chạy cục bộ trước khi gọi mô hình; bộ phát hiện câu hỏi pháp lý/thông tin căn khác (FR-AI-09, FR-AI-11) | Sinh câu trả lời từ đoạn C0 rất phù hợp, **nhưng câu hỏi của cư dân là văn bản tự do ⇒ thuộc L2**; chưa được phê duyệt thì không gửi | Không giả định GPU: mô hình sinh lớn cục bộ không là baseline | **Mặc định: truy xuất có trích dẫn dạng trích đoạn (extractive) không cần LLM sinh** — vẫn đáp FR-AI-08 (trích dẫn nguồn, từ chối khi thiếu căn cứ); LLM sinh câu trả lời chỉ khi L2 được duyệt |
| A3 bất thường chỉ số nước (FR-AI-12…15) | **Chỉ quy tắc cứng + thống kê** (trung bình trượt/z-score); số liệu cần kiểm toán được | **Không nên dùng**: kết quả số, cần lặp lại và giải thích | Không cần | **Chỉ cục bộ, không LLM**; văn bản giải thích (nếu có) sinh bằng mẫu cố định |
| OCR đồng hồ A4 (FR-OCR-01…03, Đợt 4) | Nhập tay luôn dùng được (FR-OCR-02) | Mô hình thị giác ngoài cần gửi **ảnh** — FR-AI-04 cấm gửi ảnh cư dân; ảnh đồng hồ có thể lộ nhãn căn/cư dân | OCR cục bộ khả thi | **DEFERRED đến Đợt 4**; ưu tiên cục bộ; gửi ảnh ra ngoài (kể cả cắt chỉ vùng số) = quyết định mới (ND-3) |
| Các việc **không** được giao cho LLM | Tính phí/công nợ, quyết định quét QR, kiểm quyền, duyệt/phát hành, nâng ưu tiên ca khẩn | — | — | Luôn là quy tắc nghiệp vụ tất định (FR-FEE, FR-QR, FR-AUTH, FR-AI-03) |

### 6.3. So sánh ba hướng

| Tiêu chí | LLM API ngoài | AI cục bộ | Hybrid (khuyến nghị đề xuất) |
|---|---|---|---|
| Kiểm soát PII | Phụ thuộc bộ lọc egress và chính sách nhà cung cấp; rủi ro còn lại (F-01) | Cao nhất (không rời máy) | Cao: quy tắc/tìm kiếm cục bộ; chỉ C0 hoặc payload đã phê duyệt ra ngoài khi được bật |
| Chất lượng tiếng Việt | Thường tốt hơn mô hình nhỏ cục bộ (**chưa kiểm** trên dữ liệu dự án) | Phụ thuộc mô hình và phần cứng (**chưa kiểm**) | Đo bằng chính bộ đánh giá SC-301…305 để chọn |
| Chi phí | Theo token; §6.8 | Phần cứng sẵn có; điện/thời gian | Thấp: phần lớn việc không gọi mô hình |
| Phần cứng | Không cần | **Chưa biết; không giả định GPU (Q-A3)** — mô hình lớn cục bộ không là baseline | Không cần mặc định |
| Độ ổn định khi demo | Cần Internet; nhà cung cấp có thể lỗi/giới hạn | Không cần Internet | Có đường rơi về baseline khi mạng/nhà cung cấp lỗi |
| Tái lập/đánh giá (NFR-11) | Mô hình có thể bị đổi/ngừng; phải ghim phiên bản và lưu | Ghim được | Ghim và lưu phiên bản ở gateway |
| Điều khoản dữ liệu nhà cung cấp, vị trí máy chủ | **Cần kiểm trước khi bật** (lưu giữ dữ liệu, huấn luyện, quyền tài phán); chưa kiểm | Không áp dụng | Chỉ C0/payload đã phê duyệt ra ngoài nên rủi ro thấp hơn nhưng vẫn cần kiểm |
| Công sức | Thấp–trung bình (adapter + kiểm soát) | Trung bình–cao (chạy và tinh chỉnh mô hình) | Trung bình (adapter hai nhánh) |

**Đề xuất:** **hybrid, ưu tiên tất định** (rules/FTS trước, mô hình sau, LLM ngoài chỉ khi được duyệt). Không mặc định Python AI Service, không tự huấn luyện mô hình. Chọn nhà cung cấp (OpenAI GPT / DeepSeek / Gemini) là quyết định riêng (Q-A10); adapter cho phép đổi nhà cung cấp mà không đổi nghiệp vụ.

### 6.4. AI Gateway / Provider Adapter (module trong NestJS hoặc Django app)

Sơ đồ **AR-08** (§3.8) và **AR-07** (§3.7). Thành phần (mức kiến trúc, không phải thiết kế chi tiết):

| Thành phần | Trách nhiệm |
|---|---|
| KillSwitch + Router (rev.5) | **Global AI Kill Switch** (mặc định không kích hoạt, ưu tiên cao nhất) rồi định tuyến theo cờ tính năng giữa **AI cục bộ** (mặc định bật), **External LLM** (mặc định tắt, L0) và **ML Worker Port** (chưa triển khai). External lỗi/quá hạn mức chỉ làm nhánh ngoài rơi về cục bộ (architecture-decision §1.4) |
| ProviderAdapter | Giao diện chung (sinh văn bản, nhúng vector, kiểm tra sức khỏe) với các triển khai: OpenAI, Gemini, DeepSeek, runtime cục bộ tương thích; "none" = chỉ baseline |
| Policy + DataClassifier | Mỗi tính năng khai báo lớp dữ liệu tối đa được phép (C0, hoặc payload đã được phê duyệt theo chính sách dữ liệu); cờ bật/tắt theo tính năng và theo nhánh; **External LLM mặc định tắt (L0), AI cục bộ mặc định bật** |
| PayloadGuard (thay "Redactor" ở rev.2) | Kiểm payload theo **lược đồ đã phê duyệt** (danh sách trường cho phép, giới hạn kích thước, nguồn dữ liệu) và **phát hiện + chặn** PII bằng thực thể đã biết (tên người báo, mã căn, SĐT, biển số lấy từ hồ sơ) cùng biểu thức chính quy. **Không thay thế phê duyệt chính sách**; **rủi ro còn lại** với văn bản tự do (F-01) |
| BudgetGuard + RateLimiter | Hạn mức token theo yêu cầu, theo người dùng/ngày, toàn hệ thống/tháng; giới hạn tốc độ theo người dùng/tính năng |
| Resilience | Thời hạn chờ, thử lại có giới hạn, cầu dao đơn giản, rơi về baseline/từ chối |
| OutputValidator | Kiểm lược đồ JSON, kiểm trích dẫn (phải thuộc đoạn đã truy xuất, đúng phiên bản tài liệu), ngưỡng tin cậy, tối đa một lần sửa |
| UsageLogger | Ghi tính năng, nhà cung cấp, **mô hình + phiên bản**, token vào/ra, chi phí ước tính, độ trễ, kết quả; **không ghi nội dung theo mặc định** |
| PromptRegistry | Prompt có phiên bản; lưu cặp (gợi ý, quyết định của người) cho đánh giá (FR-AI-06) |

### 6.5. Kiểm soát (PROPOSAL)

| Chủ đề | Biện pháp đề xuất | Mức (§5) |
|---|---|---|
| **Bảo vệ khóa API** | Khóa chỉ ở phía máy chủ (biến môi trường/kho bí mật), không bao giờ gửi xuống trình duyệt, không ghi log, không lưu trong DB hay kho mã; khóa riêng cho demo với hạn mức đặt ngay tại nhà cung cấp; xoay vòng khi nghi lộ | MVP REQUIRED |
| **Rate limiting** | Theo người dùng/tính năng/toàn hệ thống; đếm trong DB (không chỉ bộ nhớ) | MVP REQUIRED |
| **Timeout** | Giá trị giữ chỗ 10–20 giây cho lời gọi sinh; cấu hình theo tính năng | MVP REQUIRED |
| **Retry** | Tối đa 1–2 lần, lùi cấp số nhân có jitter, chỉ với 429/5xx/hết thời hạn; AI không có tác dụng phụ nên thử lại an toàn | MVP REQUIRED |
| **Fallback** | Baseline từ khóa (A1), từ chối có hướng dẫn chuyển BQL (A2), không gợi ý khi dưới ngưỡng (FR-AI-05); chuỗi nhà cung cấp phụ là tùy chọn | MVP REQUIRED |
| **Token budget** | Tối đa token vào/ra mỗi yêu cầu; hạn mức theo người dùng/ngày; **ngưỡng cứng theo tháng — giá trị do bạn đặt khi duyệt; hiện chưa có, tài liệu không tự đặt ngân sách** (Q-A5); hỗ trợ quota, budget và theo dõi sử dụng; cảnh báo ở 80% hạn mức; vượt thì tắt AI ngoài, hệ thống vẫn chạy bằng baseline | MVP REQUIRED |
| **Usage logging** | Siêu dữ liệu (tính năng, mô hình + phiên bản, token, chi phí, độ trễ, trạng thái, băm yêu cầu); nội dung chỉ ghi khi gỡ lỗi, đã kiểm theo chính sách dữ liệu, lưu ngắn (SR-06, A09) | MVP REQUIRED |
| **Kiểm soát chi phí** | Mô hình nhỏ làm mặc định; truy xuất/từ chối cục bộ trước khi gọi; lô cho A1; bộ nhớ đệm câu trả lời chỉ cho nội dung C0 và theo phạm vi quyền | MVP REQUIRED (hạn mức) / SCALE-READY (cache) |
| **Xác thực đầu ra có cấu trúc** | Lược đồ JSON; trích dẫn phải tham chiếu mã đoạn thật và phiên bản tài liệu; không đáp nếu không có trích dẫn hợp lệ (FR-AI-08); một lần sửa tối đa rồi rơi về từ chối | MVP REQUIRED |
| **Chống prompt injection** | Tách lệnh hệ thống khỏi dữ liệu; đưa câu hỏi và đoạn truy xuất vào dưới dạng **dữ liệu có dấu phân cách**, không phải chỉ dẫn; LLM **không có công cụ/quyền ghi**, đầu ra không bao giờ được thực thi; kiểm phạm vi quyền (FR-AI-09) **trước** khi dựng ngữ cảnh; không đưa bí mật hoặc dữ liệu người khác vào ngữ cảnh; tài liệu FAQ đi qua quy trình duyệt (FR-AI-10); bộ ca kiểm thử injection nằm trong đánh giá (SC-303) | MVP REQUIRED |

### 6.6. D-022 và các quyết định mới cần phê duyệt (**chưa áp dụng, không sửa D-022**)

| ID đề xuất | Nội dung | Trạng thái | Mặc định cho đến khi duyệt |
|---|---|---|---|
| ND-1 | Cho phép gửi tới LLM API ngoài **chỉ** (i) tài liệu C0 và (ii) payload thuộc lược đồ **đã được phê duyệt theo chính sách dữ liệu**. **Ẩn danh đơn giản không đủ**; văn bản tự do của cư dân không thuộc payload được duyệt mặc định. Cần định nghĩa **Payload Approval Policy** rồi mới phê duyệt | PROPOSED — cần phê duyệt; **chưa đủ bằng chứng** rằng chính sách khả thi | **Tắt (disabled)**; AI chạy bằng baseline/cục bộ |
| ND-2 | Gửi **bất kỳ PII** tới API ngoài (ví dụ văn bản phản ánh thô có tên/SĐT/căn hộ) | **Không đề xuất.** Nếu muốn làm: quyết định mới, cần cơ sở pháp lý (A09 chưa giải), thỏa thuận xử lý dữ liệu với nhà cung cấp | Cấm theo D-022 |
| ND-3 | Gửi **ảnh** (OCR đồng hồ, kể cả cắt vùng số) tới dịch vụ ngoài | PROPOSED — để quyết ở Đợt 4 (FR-OCR-03) | Cấm theo FR-AI-04; dùng OCR cục bộ/nhập tay |
| ND-4 | Chọn nhà cung cấp (OpenAI / DeepSeek / Gemini hoặc cục bộ) và **trần ngân sách hằng tháng** (chưa có; không tự đặt) | PROPOSED | Chưa chọn nhà cung cấp; chưa có ngân sách; so sánh theo §6.9 |

Điều kiện chung trước khi bật bất kỳ nhà cung cấp ngoài nào: đối chiếu điều khoản lưu giữ/huấn luyện dữ liệu, vị trí máy chủ và quyền tài phán (**chưa kiểm**; các nhà cung cấp khác nhau), dùng khóa và cấu hình tắt huấn luyện nếu có.

### 6.7. Các biến thể triển khai AI

| Biến thể | Mô tả | Khi nào dùng |
|---|---|---|
| V1 — Gateway trong ứng dụng → LLM API ngoài | Adapter gọi nhà cung cấp qua HTTPS; chỉ C0/payload đã phê duyệt | Sau khi ND-1, ND-4 được duyệt; mặc định disabled |
| V2 — Gateway → runtime cục bộ tương thích (gọi qua HTTP) | Mô hình chạy trên máy nhóm; không rời máy | Chỉ khi có phần cứng phù hợp (hiện **không giả định GPU**, Q-A3); hoặc làm đường rơi dự phòng nhẹ |
| V3 — Dịch vụ Python riêng | Một mã nguồn Python cho mô hình tự huấn luyện/OCR cục bộ | **Chỉ khi** bộ phân loại tự huấn luyện hoặc OCR cục bộ thực sự cần; không phải mặc định |

**Khuyến nghị:** bắt đầu bằng **không có nhà cung cấp ngoài** (baseline + FTS + A3 thuần thuật toán) ở Đợt 1–2; ở Đợt 3, nếu ND-1/ND-4 được duyệt, thêm V1 cho A2 (và A1 tùy chọn); V2 khi phần cứng cho phép; V3 chỉ khi bằng chứng đánh giá cho thấy cần. Nếu L2 chưa được duyệt, A2 chạy chế độ truy xuất trích đoạn (§6.2).

### 6.8. Ước tính chi phí token (giả định, chưa đo)

| Giả định | Giá trị |
|---|---|
| A1: số phản ánh/tháng × (vào, ra) | 300 × (700, 150) token → 0,21 M vào, 0,045 M ra |
| A2: số câu hỏi/tháng × (vào, ra) | 1.000 × (4.000, 400) token → 4,0 M vào, 0,4 M ra |
| Tổng | ≈ 4,21 M token vào, 0,445 M token ra mỗi tháng |
| Khoảng giá bao trùm (**SOURCE CLAIM thứ cấp, 2026, các mô hình khác nhau, chưa đối chiếu trang chính thức**) | Vào 0,14–2,00; ra 0,28–12 (USD/1 triệu token) — tham khảo: [DeepSeek](https://developer.puter.com/tutorials/deepseek-api-pricing/), [Gemini](https://hashnode.com/blog/gemini-api-pricing-2026), [OpenAI mini](https://pricepertoken.com/pricing-page/model/openai-gpt-5.4-mini) |
| Kết quả | ≈ **US$0,7 đến US$14 / tháng** (thấp: 4,21×0,14 + 0,445×0,28; cao: 4,21×2 + 0,445×12) |
| Độ nhạy | Khối lượng gấp 10 → khoảng US$7–140; **vì vậy cần trần cứng theo tháng** |

Giá, tên mô hình và hạn mức miễn phí thay đổi nhanh; các nguồn thứ cấp còn mâu thuẫn nhau. **Phải xem trang giá chính thức của nhà cung cấp trước khi đặt ngân sách.** **Ngân sách LLM chưa được xác nhận (Q-A5); bảng trên chỉ minh họa độ lớn, không phải trần đề xuất.**

### 6.9. Khung so sánh nhà cung cấp LLM (Q-A10) — **chưa chọn**

Chưa chốt GPT, DeepSeek hay Gemini. AI Gateway/Provider Adapter trong backend cho phép thay nhà cung cấp. Trước khi chọn cần so sánh theo năm tiêu chí của bạn; **toàn bộ dữ kiện bên dưới hiện là UNKNOWN**. Chỉ dùng **tài liệu C0 và dữ liệu tổng hợp** để thử; không dùng dữ liệu thật.

| Tiêu chí | Cách thu bằng chứng | Hiện có gì |
|---|---|---|
| Chất lượng tiếng Việt | Bộ câu hỏi tổng hợp sinh từ tài liệu C0; chấm theo SC-303 (độ chính xác trích dẫn, từ chối đúng) trên cùng bộ cho mọi nhà cung cấp | UNKNOWN (chưa đo) |
| Chi phí | Đơn giá **chính thức** × khối lượng giả định (§6.8), có tính bộ nhớ đệm | Chỉ nguồn thứ cấp mâu thuẫn; UNKNOWN |
| Privacy | Điều khoản lưu giữ/huấn luyện dữ liệu, vùng lưu trữ, tùy chọn không lưu, thỏa thuận xử lý dữ liệu | Chưa đọc điều khoản; UNKNOWN |
| Latency | Đo p50/p95 từ máy demo/VPS (liên hệ timeout §6.5) | UNKNOWN |
| Tính khả thi | SDK/REST, đầu ra có cấu trúc (JSON schema), giới hạn tốc độ, khả dụng từ Việt Nam, ghim phiên bản mô hình | UNKNOWN |

Kết luận: **chưa chọn**; làm adapter trung lập; quyết định sau khi có số liệu (ND-4).

---

## 7. Recommended Option (PROPOSAL — chưa phải quyết định)

### 7.0. Lựa chọn của người dùng tại Gate 2 (19/10/2026) — **USER SELECTION, chưa APPROVED DECISION**

Bạn chọn **phương án B** sau khi xem tài liệu. Nội dung bạn nêu: Frontend React + TypeScript + Tailwind CSS (Responsive Web/PWA); Backend Node.js + NestJS (modular monolith); một PostgreSQL; AI Gateway/Provider Adapter, External LLM chỉ bật sau khi duyệt theo chính sách dữ liệu và tuân thủ D-022; Docker Compose trên một máy; GitHub Actions, image có phiên bản, duyệt triển khai thủ công và rollback; thiết kế scale-ready, Redis/Kafka/Kubernetes/Microservices vẫn DEFERRED/CONDITIONAL. Bạn **không** yêu cầu chấm mức thạo hay spike, và **chấp nhận rủi ro học NestJS và công lắp ráp**.

- Quyết định này **thay** kế hoạch thu bằng chứng và quy tắc "≥ 3/5" bên dưới (giữ làm lịch sử, **không thực hiện**). Q-A1 đã giải quyết cho mục đích chọn backend; mức thạo vẫn **UNKNOWN** và là rủi ro ghi nhận (R-11, R-15).
- Điểm số §4.3 **không** là căn cứ của lựa chọn; tài liệu không viết lại nó thành "B thắng".
- Nhãn: **USER SELECTION** (định hướng đã nêu rõ). Chuyển thành APPROVED DECISION chỉ khi bạn xác nhận Architecture Decision (§11.3, §13.2).
- Các quyết định **chưa** được bao hàm trong lựa chọn: xem §11.1.

**Về phong cách kiến trúc (không phụ thuộc mức thạo):** modular monolith, một PostgreSQL, AI sau AI Gateway có thể tắt (mặc định không có nhà cung cấp ngoài), triển khai Docker Compose trên một máy, CI/CD thủ công có cổng, không Kubernetes/Redis/Kafka/microservices/nhiều VPS. Áp dụng cho cả A và B.

**[Lịch sử rev.4 — đã được §7.0 thay thế] Về công nghệ — chưa đủ bằng chứng để chọn A hay B.**

| Dữ kiện | Nhãn |
|---|---|
| Mức thạo của từng thành viên | **UNKNOWN** (Q-A1) |
| Bạn ưu tiên nghiên cứu React + TypeScript + Tailwind (frontend) và Node.js/NestJS (backend) | **PREFERENCE** — không dùng làm căn cứ mặc định |
| Bạn yêu cầu **không** mặc định ưu tiên B khi chưa rõ kỹ năng; tiếp tục so sánh Django và NestJS theo cùng tiêu chí | PREFERENCE — đã áp dụng ở §4.5; **rev.2–3 từng đặt mặc định "S3 → B": đã gỡ** |
| Kết quả §4.3, §4.5: A và B ngang nhau ở kịch bản trung tính; thứ hạng đổi chiều theo một nhận định chủ quan và theo kỹ năng | PROPOSAL (chủ quan) |

**Tách quyết định cho gọn:**
- **Frontend: React + TypeScript + Tailwind CSS** — bạn đã nêu trong lựa chọn B (USER SELECTION); xác nhận chính thức ở Architecture Decision.
- **Backend: NestJS (B)** — **USER SELECTION** (§7.0); Django (A) không chọn.

**[Không thực hiện theo yêu cầu của bạn — §7.0] Kế hoạch thu bằng chứng (PROPOSAL; không thuộc TASK-006):**
1. *Tự đánh giá kỹ năng* từng người (thang 1–5; TypeScript, React, NestJS, Python, Django, PostgreSQL, Docker, Git/CI) — nhanh, không cần mã; **hoặc**
2. *Spike có giới hạn thời gian* (mã bỏ đi) cho **cả hai** backend trên năm điểm khó: (a) quan hệ cư trú hiệu lực + Policy + test ma trận quyền; (b) ràng buộc chống chồng slot; (c) phiên + TOTP; (d) outbox/hàng đợi trong PostgreSQL không Redis; (e) AI Gateway giả lập + PWA quét QR qua HTTPS. Đề nghị giới hạn ≤ 2 ngày mỗi stack (**ASSUMPTION**, chỉnh theo thời gian thực của nhóm); ghi giờ công, số quyết định thư viện, lượng keo dán. **Tiêu chí quyết định đặt trước, đúng thứ tự ưu tiên của bạn: maintainability, feasibility, development effort.**

**[Không áp dụng — §7.0] Quy tắc quyết định đề xuất nếu không làm spike (PROPOSAL):** chọn backend mà **cả hai** thành viên tự đánh giá ≥ 3/5; nếu cả hai backend đều đạt hoặc đều không đạt thì **không có mặc định — quay lại spike**.

**C không được đề xuất** ở mọi kịch bản (điểm thấp nhất, rủi ro phân quyền/logic tài chính).

**Về phong cách kiến trúc (không phụ thuộc backend):** modular monolith, một PostgreSQL, AI Gateway với **AI cục bộ bật và External LLM tắt mặc định (L0)**, triển khai Docker Compose trên máy nhóm, CI/CD thủ công có cổng, không Kubernetes/Redis/Kafka/microservices/nhiều VPS. Áp dụng cho A và B. Ánh xạ với ưu tiên của bạn:

| Ưu tiên (DR-27) | Thể hiện trong thiết kế |
|---|---|
| Production-minded | Giao dịch nguyên tử, bất biến nhật ký/sổ, phân quyền phía máy chủ, sao lưu + diễn tập khôi phục, log không PII, health check, rollback bằng tag, CI có cổng |
| Prototype-sized | Một máy, một PostgreSQL, một tiến trình web + worker, mô phỏng thay hệ ngoài, hosting 0 đồng |
| Scale-ready | Web không giữ trạng thái, phiên/đếm trừu tượng hóa, proxy sẵn một upstream, port/adapter ở biên, cửa mở ở §2.4 |
| Not Overengineered | Không K8s/Redis/Kafka/microservices/MQTT bắt buộc/DDD đầy đủ; abstraction chỉ ở biên ngoài |

**Điều kiện để khuyến nghị đứng vững:**
1. Backend B do bạn chọn (§7.0); rủi ro học NestJS, công lắp ráp và gói xác thực pre-1.0 được ghi nhận (R-11, R-15) — không còn điều kiện "phải có bằng chứng kỹ năng".
2. AI Gateway được giữ làm đường cắt: đổi nhà cung cấp, thêm runtime cục bộ hoặc tách V3 mà không viết lại lõi.
3. Payload Approval Policy (ND-1) được định nghĩa và phê duyệt **trước** khi bật bất kỳ lời gọi ngoài nào; trước đó A2 chạy chế độ trích đoạn.
4. F-02 (HTTPS cho camera) và F-25 (Web Push) có thử nghiệm trước Đợt 2.

**Giả định/trade-off còn cần xác minh:**

| Mục | Trạng thái | Cách xác minh |
|---|---|---|
| Camera trình duyệt cần ngữ cảnh an toàn (HTTPS hoặc localhost) | **FACT** — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/navigator/mediaDevices.getUserMedia) | Demo điện thoại qua LAN cần HTTPS (F-02) |
| `BarcodeDetector` không dùng được trên iOS/Firefox | **FACT** (tra cứu 19/10/2026: [caniuse](https://caniuse.com/mdn-api_barcodedetector)); cần thư viện giải mã QR JS | PoC quét QR trên điện thoại thật |
| pgvector hỗ trợ PostgreSQL 17 | **SOURCE CLAIM** có bằng chứng: [EDB](https://www.enterprisedb.com/docs/pg_extensions/pgvector/compatibility/); chưa chạy thử | Kiểm khi dựng image; chỉ cần nếu dùng embedding cho A2 |
| Django có `ExclusionConstraint` cho PostgreSQL | **FACT** — [Django docs](https://docs.djangoproject.com/en/5.2/ref/contrib/postgres/constraints) | — |
| ORM của B cần SQL thô cho ràng buộc loại trừ | **SOURCE CLAIM** tổng quát — [Prisma docs](https://www.prisma.io/docs/orm/v7/prisma-schema/data-model/unsupported-database-features); ORM khác chưa kiểm | Chọn ORM ở ADR-P02 và thử ràng buộc chống chồng slot |
| Throttler của NestJS mặc định lưu bộ nhớ trong; phân tán cần kho Redis cộng đồng | **FACT** (docs, 19/10/2026) — [NestJS docs](https://docs.nestjs.com/security/rate-limiting); "đếm riêng từng tiến trình" là suy ra | Kiểm hành vi khi chọn thư viện |
| Bull/BullMQ của NestJS cần Redis (**FACT**, docs 19/10/2026); Django 6 Tasks chỉ có backend dev/test (SOURCE CLAIM) | [NestJS docs](https://docs.nestjs.com/techniques/queues), [Django docs](https://django.readthedocs.io/en/6.0.x/topics/tasks.html) | Chọn thư viện hàng đợi hoặc tự dựng poll outbox (ADR-P07) |
| Web Push trên iOS chỉ sau khi cài PWA lên màn hình chính | **SOURCE CLAIM** — tài liệu nhà cung cấp ([OneSignal](https://documentation.onesignal.com/docs/web-push-for-ios)); chưa có tài liệu WebKit chính thức trong kết quả tìm | Ma trận kiểm thử Android/iOS/desktop (F-25) |
| MQTT QoS 1 là *at-least-once*, DUP chỉ là gợi ý | **SOURCE CLAIM** — [man page Mosquitto](https://manpages.opensuse.org/Tumbleweed/mosquitto/mqtt.7.en.html) | Khử trùng theo định danh ứng dụng (FR-SIM-02) |
| GitHub Free có 2.000 phút Actions/tháng | **SOURCE CLAIM** — [GitHub Docs](https://docs.github.com/en/get-started/learning-about-github/githubs-plans); cách tính kho riêng tư chưa kiểm | Q-A9 |
| FTS tiếng Việt trong PostgreSQL đủ cho A2 | **ASSUMPTION** | Đánh giá ở Đợt 3 (NFR-11) |
| Phần cứng chạy mô hình cục bộ; chi phí VPS/LLM | **UNKNOWN** — Q-A3: không giả định GPU; Q-A5: ngân sách LLM chưa xác nhận | Trang giá chính thức; đo trên máy nhóm |
| Hiệu năng phát hành 1 kỳ ≤ 60 s | **ASSUMPTION**, không đo | SC-431 ở Đợt 1 |

---

## 8. Architecture Review

### 8.1. Kiểm tra theo hạng mục (áp cho phương án khuyến nghị — A/B cùng phong cách)

| Hạng mục | Kết quả | Ghi chú |
|---|---|---|
| Nhất quán với SRS/Business Domain | Đạt có lưu ý | Không thêm/đổi FR. SRS §1 ghi "ứng dụng web/di động" — hiểu là web responsive/PWA (Q-A2) |
| Ghép nối module, tách mối quan tâm | Có rủi ro | Residency là trung tâm phụ thuộc (F-07); quy tắc phụ thuộc kiểm tự động |
| Ranh giới bảo mật, phân quyền | Có rủi ro | F-03; Policy + ma trận quyền (SC-109) |
| Nhất quán dữ liệu, audit, xử lý lỗi | Đạt có lưu ý | Một CSDL + giao dịch; bất biến bằng quyền DB (F-05); outbox cần khử trùng (F-09) |
| Khả thi AI/IoT | Đạt có điều kiện | F-01, F-16, F-17; IoT bằng HTTP + `event_id` đủ |
| Kiến trúc thừa/phụ thuộc không cần | Đạt | Không broker/Redis/microservices/Python AI service mặc định |
| Khả thi triển khai | Đạt có điều kiện | Docker Compose; PostgreSQL cục bộ đã có (FACT máy dev); HTTPS cho camera (F-02); chưa có kho git (F-20) |
| NFR/DevOps (§5) | Đạt ở mức MVP REQUIRED | Các mục SCALE-READY/DEFERRED không cản trở demo |

### 8.2. Findings theo mức độ

**Cao**

| ID | Finding | Tác động | Giảm thiểu đề xuất |
|---|---|---|---|
| F-01 | Bộ lọc PII ở egress không bảo đảm tuyệt đối với văn bản tự do | Vi phạm D-022/FR-AI-04 nếu dùng LLM ngoài | Mặc định **không gọi ngoài**; nếu bật: chỉ C0 hoặc payload đã phê duyệt theo chính sách dữ liệu (**ẩn danh đơn giản không đủ**), PayloadGuard phát hiện + chặn, test FR-AI-04; ND-1 |
| F-02 | Quét QR bằng camera điện thoại cần HTTPS (hoặc localhost); iOS không có `BarcodeDetector` | Demo Đợt 2 (DEMO-04) có thể không chạy qua LAN | Quyết định HTTPS ở ADR-P08/P09; thư viện giải mã QR JS; PoC sớm |
| F-03 | Phân quyền vai trò × phạm vi × quan hệ hiệu lực là logic xuyên suốt phức tạp nhất; kiểm rải rác sẽ lọt | Lộ dữ liệu căn khác (FR-AUTH-03) | Policy trung tâm; lớp truy cập dữ liệu có phạm vi; ma trận kiểm thử; thiết kế chi tiết ở TASK-007 |
| F-04 | Mức thạo thực tế của nhóm với từng ngôn ngữ/khung chưa biết; quyết định A vs B phụ thuộc | Có thể chọn sai stack làm chậm cả dự án | Q-A1 = UNKNOWN: kế hoạch thu bằng chứng ở §7 (tự đánh giá hoặc spike) — không mặc định |
| F-16 | Prompt injection và đầu ra LLM không tin cậy (A2 là chức năng cư dân dùng trực tiếp) | Bịa trích dẫn, lộ dữ liệu căn khác, bị dẫn dắt trả lời pháp lý | Mục 6.5: tách dữ liệu/chỉ dẫn, không công cụ, kiểm trích dẫn, kiểm quyền trước khi dựng ngữ cảnh, bộ ca kiểm thử injection |
| F-23 | Định hướng app: **PWA dùng chung React/TS (PREFERENCE)**; khả năng của PWA (Web Push, quét QR trên iOS, ngoại tuyến) **chưa đủ bằng chứng** | Demo Đợt 2 và thông báo khẩn có thể không đạt trên iOS; mở rộng sang native sau này làm đổi xác thực (cookie → thêm token), push, phiên bản API | Ma trận kiểm thử PWA trước Đợt 2; API không phụ thuộc cookie để quyết định quyền, có phiên bản; RN/native giữ CONDITIONAL; vẽ lại AR-01/AR-02 chỉ khi bạn yêu cầu app đóng gói/gốc |

**Trung bình**

| ID | Finding | Giảm thiểu đề xuất |
|---|---|---|
| F-05 | Bất biến nhật ký/sổ giao dịch được bảo đảm bằng ứng dụng + quyền DB; chủ sở hữu DB vẫn sửa được | Chấp nhận cho prototype, nêu trong hạn chế luận văn; chuỗi băm không đề xuất bây giờ (thừa) |
| F-06 | Một thể hiện, không HA; mất máy demo = mất dữ liệu nếu không sao lưu | Backup/restore + seed lại, **diễn tập khôi phục** (§5.7) |
| F-07 | Quy ước ranh giới module dễ bị phá (truy cập chéo bảng) | Kiểm phụ thuộc tự động trong CI (§5.6) |
| F-08 | Nếu dùng ML cục bộ trong A: thư viện/mô hình nặng chung mã nguồn | Chạy trong worker; nhóm phụ thuộc tùy chọn; gateway cho phép tách V3 |
| F-09 | Worker/outbox có thể xử lý trùng khi khởi động lại | Khóa xử lý theo bản ghi + định danh bất biến; thiết kế ở TASK-007 |
| F-10 | Quy mô 141 FR vs nhóm 2 người, thời gian chưa biết | Kiến trúc chỉ giảm công; không tự cắt phạm vi (D-013); lập kế hoạch lát cắt ở TASK-009 |
| F-11 | Ngày hiệu lực (cấu hình, quan hệ cư trú) xuất hiện ở mọi module; truy vấn "tại ngày D" không nhất quán sinh sai số tiền | Tiện ích dùng chung cho truy vấn hiệu lực; test theo SC-117 |
| F-17 | Điều khoản dữ liệu, vị trí máy chủ, quyền tài phán và giá của nhà cung cấp LLM chưa kiểm; chi phí có thể tăng do lạm dụng | Kiểm trước khi bật (ND-4); hạn mức cứng; tắt ngoài mặc định |
| F-18 | Bộ đếm giới hạn tốc độ/khóa tạm chỉ trong bộ nhớ sẽ mất khi khởi động lại và sai khi nhiều bản sao | Khóa tạm lưu DB; kho đếm trừu tượng hóa; Redis để DEFERRED |
| F-19 | Rollback mã không an toàn nếu migration phá tương thích | Mở rộng/co lại; sao lưu trước migrate; khôi phục là đường cuối (§5.4) |
| F-22 | (B) Phải tự lắp ráp nhiều phần (phiên, ORM/migration, hàng đợi, kiểm quyền đối tượng) | Chốt sớm bộ phụ thuộc ở ADR-P02, dùng bộ khởi tạo/mẫu thống nhất; so với A có sẵn nhiều phần |
| F-24 | Thư mục dự án chứa `research/orginal`. **Quan sát theo tên tệp, chưa đọc nội dung:** có tệp phản hồi khảo sát mang tên người và tài liệu benchmark của bên thứ ba. Có thể chứa **dữ liệu cá nhân thật** hoặc tài liệu có bản quyền; SRS NFR-04 / SC-414 yêu cầu không có dữ liệu cá nhân thật trong repo | Trước khi git init/push: quét bí mật + PII (tên, SĐT, email) cho **toàn bộ** thư mục (gồm `.claude/`, `.archify/`); quyết định có đưa `research/orginal` vào repo hay không (**đề xuất mặc định: loại bằng .gitignore, giữ bản synthesis**); chỉ tạo remote Private sau khi sạch |
| F-25 | Web Push đi qua dịch vụ đẩy của bên thứ ba (nền tảng/trình duyệt); iOS chỉ sau khi cài PWA; độ tin cậy cần kiểm. SRS nguyên tắc 5 và FR-NTF-04 cấm gửi thông tin nợ qua kênh không kiểm soát; FR-NTF-05 chỉ nêu kênh ngoài **mô phỏng** | Nội dung push **không chứa PII/nợ** (chỉ "có thông báo mới", nội dung lấy trong ứng dụng sau xác thực); coi Web Push là thử nghiệm kỹ thuật, không thay FR-NTF-05; ma trận Android/iOS/desktop; dùng thật cần bạn duyệt |
| F-26 | Nhận định rev.2–4 "xác thực NestJS phải tự lắp từ Passport/thư viện phiên" **lỗi thời một phần**: đã có `@nestjs/authentication`/`@nestjs/authorization` (§4.6) — nhưng **0.1.x, pre-1.0, ra mắt 29/09/2026** — **Tác động:** Dùng hay không đều rủi ro: tự lắp tốn công; gói mới có thể đổi API/chưa có lịch sử bảo mật | Sửa §4.5; chọn ở TASK-007 theo tiêu chí §11.2; ghim phiên bản; ma trận quyền SC-109 là cổng bất kể chọn gì |
| F-27 | pg-boss (ứng viên hàng đợi trong PostgreSQL) do README ghi **một người bảo trì**; ORM: Drizzle không ghi EXCLUDE, TypeORM chưa kiểm — **Tác động:** Khóa vào thư viện kém bền hoặc thiếu tính năng cần cho FR-AMN-04 | Đặt hàng đợi sau cổng nội bộ (đổi được sang BullMQ/Redis khi có điều kiện kích hoạt §2.4); thử ràng buộc chống chồng slot bằng SQL thô trước khi chốt ORM (§11.2) |

**Thấp**

| ID | Finding | Ghi chú |
|---|---|---|
| F-12 | MQTT/Kafka/Redis chưa cần ở MVP (không có nghĩa là không phù hợp lâu dài) | Phân loại và điều kiện kích hoạt ở §2.4 (MQTT, Redis: CONDITIONAL; Kafka: DEFERRED) |
| F-13 | Chất lượng tiếng Việt của FTS/embedding/phân loại/LLM chưa kiểm | Đánh giá ở Đợt 3 (NFR-11) |
| F-14 | Tính sẵn có của pgvector trong image PostgreSQL chọn | Kiểm khi dựng môi trường |
| F-15 | SRS dùng cụm "web/di động"; người dùng định hướng web + app (DR-26) nhưng mức đóng gói chưa rõ | Q-A2; xem F-23 |
| F-20 | Chưa có kho git/mã nguồn; CI cần kho và nền tảng lưu trữ | Q-A9 (PREFERENCE: GitHub Private, git local trước, kiểm secrets trước khi tạo remote/push); chưa git init, chưa pipeline ở TASK-006 |
| F-21 | (B) Ràng buộc loại trừ (chống chồng slot) cần SQL thô tùy ORM; (A) có sẵn | Chọn ORM ở ADR-P02, thử sớm với FR-AMN-04 |

---

## 9. Architecture Risks chưa giải quyết (tổng hợp)

| ID | Rủi ro | Mức | Liên kết | Chủ xử lý |
|---|---|---|---|---|
| R-01 | Chọn sai ngôn ngữ so với kỹ năng nhóm làm chậm toàn dự án | Cao | F-04, Q-A1 | Người dùng (Gate 2) |
| R-02 | Rò PII qua AI ngoài hoặc qua nhật ký/xuất báo cáo | Cao | F-01, ADR-P06, NFR-03/04 | TASK-007 (security design) |
| R-03 | Demo QR trên điện thoại thất bại do HTTPS/giải mã | Cao | F-02 | PoC Đợt 2 |
| R-04 | Lỗi phân quyền theo quan hệ hiệu lực | Cao | F-03 | TASK-007 + test ma trận |
| R-05 | Quy mô phạm vi vượt năng lực nhóm | Trung bình | F-10, D-013 | Người dùng + TASK-009 |
| R-06 | Mất/hỏng dữ liệu demo | Trung bình | F-06 | Thiết lập ở Đợt 1 |
| R-07 | AI tiếng Việt kém chất lượng ở A1/A2 | Trung bình | F-13 | Đợt 3 |
| R-08 | Mô hình cục bộ không chạy nổi trên máy demo | Trung bình | Q-A3 | Q-A3, ADR-P06 |
| R-09 | Chi phí LLM tăng do lạm dụng/vòng lặp | Trung bình | F-17, ADR-P15 | Hạn mức cứng ở gateway |
| R-10 | Prompt injection làm A2 trả lời sai/lộ dữ liệu | Cao | F-16 | ADR-P15, bộ đánh giá SC-303 |
| R-11 | (B) Công lắp ráp lớn và đường cong học NestJS làm chậm Đợt 1 — **người dùng đã chấp nhận (Gate 2, §7.0)** | Trung bình | F-22 | ADR-P02; theo dõi ở TASK-007 |
| R-12 | Mở rộng phạm vi app sang đóng gói/native (nếu sau này yêu cầu) làm tăng công sức vượt năng lực nhóm 2 người | Trung bình | F-23, H-12 | Người dùng (khi có yêu cầu) |
| R-13 | MFA không được triển khai ở MVP → chiếm tài khoản đặc quyền (Quản trị, Kế toán) | Trung bình | §5.5.1 | Người dùng (change request SRS) + TASK-007 |
| R-14 | Đẩy nhầm dữ liệu nhạy cảm/bản quyền (research) lên remote | Trung bình | F-24 | Quét trước khi git init/push |
| R-15 | (B) Gói xác thực/phân quyền chính thức NestJS còn pre-1.0 (0.1.x), hoặc phải tự lắp nếu không dùng | Trung bình | F-26, §4.6 | TASK-007 chọn theo §11.2; người dùng đã chấp nhận rủi ro học framework (§7.0) |

---

## 10. Open Questions — câu trả lời của bạn và trạng thái (19/10/2026)

Nhãn: **PREFERENCE** = định hướng của bạn, chưa phê duyệt · **UNKNOWN** = chưa có dữ kiện · **ASSUMPTION** = giả định của người soạn · **PROPOSAL** = đề xuất · **APPROVED DECISION** = chỉ các D-xxx đã duyệt. **Không có APPROVED DECISION mới ở bản này.** D-022 giữ nguyên.

| ID | Trả lời của bạn (tóm tắt) | Nhãn | Cách tài liệu áp dụng | Bằng chứng còn thiếu | Chặn chọn kiến trúc/stack? |
|---|---|---|---|---|---|
| Q-A1 | **Đã giải quyết cho mục đích chọn backend** (Gate 2, 19/10/2026): bạn chọn B, không yêu cầu chấm mức thạo hay spike, chấp nhận rủi ro học NestJS và công lắp ráp | USER SELECTION · mức thạo vẫn UNKNOWN (rủi ro, không chặn) | §7.0; R-11, R-15 | Không còn bằng chứng bắt buộc | **Không** — đã giải quyết |
| Q-A2 | Responsive Web + PWA dùng chung React/TS; camera quét QR khi phù hợp; thông báo trong ứng dụng; Web Push là ứng viên cần kiểm thử; giao diện theo quyền; chưa React Native/native | PREFERENCE | DR-26; H-12a baseline, H-12b–d CONDITIONAL/DEFERRED; ADR-P08 | Web Push và quét QR trên iOS chưa kiểm (F-02, F-25) | Không |
| Q-A3 | Docker Compose trên máy nhóm; VPS tùy chọn; RAM/GPU chưa xác định; không giả định GPU | PREFERENCE · UNKNOWN (phần cứng) | DR-28; ADR-P09; §6.3, §6.7: mô hình lớn cục bộ không là baseline | RAM/CPU cụ thể | Không |
| Q-A4 | Cho phép đưa External LLM vào Options; mặc định không gửi PII/dữ liệu nội bộ chưa phép; chỉ C0 hoặc payload đã kiểm tra và phê duyệt; ẩn danh đơn giản không đủ; disabled đến khi duyệt | PREFERENCE; D-022 (APPROVED) không đổi | §6.1, §6.6 (ND-1 siết), §6.2 (A2 mặc định trích đoạn); AR-07, AR-08 | Payload Approval Policy chưa có và chưa được phê duyệt | Không (ảnh hưởng thiết kế A2, không ảnh hưởng chọn stack) |
| Q-A5 | Hosting baseline 0 đồng; ưu tiên miễn phí/chi phí thấp; ngân sách LLM chưa xác nhận; không tự duyệt 10 USD/tháng; thiết kế hỗ trợ quota, budget, theo dõi sử dụng | PREFERENCE · UNKNOWN (ngân sách LLM) | §6.5, §6.8 chỉ minh họa; ADR-P15 | Trần LLM; giá chính thức | Không |
| Q-A6 | Ưu tiên MFA/TOTP cho Quản trị và Kế toán; đánh giá khả thi trong MVP; nếu chưa làm phải ghi rủi ro và biện pháp thay thế | PREFERENCE | §5.5.1; ADR-P04 | MFA là **yêu cầu mới ngoài SRS Gate 1** (cần change request); gói TOTP chưa chạy thử | Không |
| Q-A7 | Chưa có yêu cầu vận hành thực; đề xuất tạm RPO 24 giờ, RTO 4 giờ (ứng viên, không phải cam kết); yêu cầu backup/restore test | PROPOSAL (do bạn nêu) | §5.7; NFR-12 vẫn giữ chỗ | Kết quả restore test | Không |
| Q-A8 | HTTP simulator + `event_id` là baseline; MQTT là optional experiment; không bắt buộc broker | PREFERENCE | §2.4.3; ADR-P05 | Mục tiêu học thuật chưa xác nhận (chưa có rubric, D-029) | Không |
| Q-A9 | GitHub Private Repository; git local trước; kiểm secrets và dữ liệu nhạy cảm trước khi tạo remote/push | PREFERENCE | DR-09; ADR-P11; F-20, F-24 | Quét repo **chưa thực hiện** (chưa git init); quyết định đưa/loại `research/orginal` | Không |
| Q-A10 | Chưa chốt GPT/DeepSeek/Gemini; AI Gateway/Provider Adapter trong backend; so sánh chất lượng tiếng Việt, chi phí, privacy, latency, tính khả thi trước khi chọn | PREFERENCE (adapter) · UNKNOWN (nhà cung cấp) | §6.9 | Toàn bộ số liệu so sánh | Không |

### 10.1. Chỉ những quyết định còn ảnh hưởng lớn đến chọn kiến trúc/stack

1. ~~Backend Django hay NestJS~~ — **đã giải quyết**: bạn chọn B (§7.0). Không còn chặn Gate 2.
2. **Xác nhận Architecture Decision**: phong cách kiến trúc chung, các ADR cần duyệt riêng (§11.3). Tài liệu không tự duyệt.

**Ghi nhận, không chặn Gate 2 (xử lý ở Đợt 3 hoặc TASK-007):** Payload Approval Policy (ND-1) · MFA có thành yêu cầu SRS không · ngân sách và nhà cung cấp LLM (ND-4) · quét repo và việc đưa `research/orginal` vào repo · Web Push và QR trên iOS.

---

## 11. Proposed ADRs (trạng thái: **PROPOSED** — chưa APPROVED)

| ID | Quyết định cần chốt | Phương án xét | Đề xuất | Hệ quả / điều kiện | Cần người dùng |
|---|---|---|---|---|---|
| ADR-P01 | Phong cách kiến trúc | Modular monolith / BaaS; microservices (loại) | **Modular monolith** (A hoặc B) | Một CSDL, giao dịch nguyên tử; ranh giới module kiểm bằng lint | Chọn A/B/C (Gate 2) |
| ADR-P02 | Ngôn ngữ, khung, ORM, giao diện | Frontend: React + TS + Tailwind. Backend: A Django · **B NestJS** · C BaaS | **Phương án B (USER SELECTION, Gate 2)**: React + TypeScript + Tailwind, Node.js + NestJS (dòng 12). **ORM, thư viện kiểm tra đầu vào, công cụ build giao cho TASK-007** theo §11.2 | Rủi ro học NestJS/lắp ráp được chấp nhận (R-11, R-15); thử ràng buộc chống chồng slot trước khi chốt ORM | Xác nhận ở Architecture Decision |
| ADR-P03 | Lưu trữ | PostgreSQL một DB nhiều schema; DB theo module (loại); BaaS | **PostgreSQL một DB**; schema logic theo module; tiền số nguyên đồng; tệp ở volume | Nhật ký/sổ chỉ-thêm bằng quyền DB; không ERD ở tài liệu này | — |
| ADR-P04 | Xác thực & phân quyền | Phiên cookie / JWT; Policy trung tâm / RLS; MFA | **Phiên cookie phía máy chủ + Policy trung tâm** ở tầng service; lớp truy cập dữ liệu có phạm vi; **MFA/TOTP cho Quản trị và Kế toán là PREFERENCE** (§5.5.1; cần change request SRS; nếu chưa làm thì ghi rủi ro + biện pháp thay thế). Nếu sau này có app đóng gói/gốc (H-12b/c): bổ sung token thu hồi được; Policy không đổi | Ma trận quyền kiểm thử (SC-109); khóa tạm lưu DB; quy trình khôi phục MFA | Q-A6 |
| ADR-P05 | Tích hợp và mô phỏng | Port/adapter + HTTP `event_id`; MQTT/broker | **IoT Ingest Port trung lập giao vận; adapter HTTP mặc định**; khử trùng theo `event_id`; **MQTT = CONDITIONAL** (§2.4.3) | Không broker ở MVP; thay mô phỏng bằng thật hoặc thêm MQTT chỉ đổi/thêm adapter | Q-A8 |
| ADR-P06 | Vị trí đặt AI và PII | LLM API / cục bộ / hybrid; V1/V2/V3; L0–L2 | **Hybrid ưu tiên tất định qua AI Gateway**; **AI cục bộ bật mặc định; External LLM tắt (L0); Kill Switch toàn cục; ML Worker không loại khỏi kiến trúc tương lai nhưng chưa triển khai (USER CONFIRMED 19/10/2026; xem architecture-decision §1)**; A2 mặc định trích đoạn; ND-1 (Payload Approval Policy), ND-4 chờ duyệt; chưa chọn nhà cung cấp (§6.9) | Test FR-AI-04; lưu phiên bản mô hình (NFR-11); D-022 không đổi; không giả định GPU | Q-A4, Q-A5, Q-A10 |
| ADR-P07 | Việc nền và thông báo | Hàng đợi trong PostgreSQL + worker / Redis / bộ lập lịch trong tiến trình | **Hàng đợi trong DB + worker**; outbox cho gửi tin | Không thêm Redis; khử trùng khi chạy lại (F-09) | — |
| ADR-P08 | Phân phối phía người dùng | PWA / đóng gói quanh mã web / React Native / native riêng (H-12) | **Responsive Web + PWA dùng chung React/TS** (PREFERENCE, Q-A2); thư viện JS giải mã QR; Web Push = ứng viên cần kiểm thử; RN/native chưa yêu cầu (CONDITIONAL/DEFERRED) | HTTPS cho camera (F-02); Web Push iOS cần cài lên màn hình chính, payload không chứa PII (F-25); ngoại tuyến chỉ nhập bù (NFR-13) | — (đã trả lời; xác nhận ở Gate 2) |
| ADR-P09 | Triển khai và containerization | Docker Compose một máy / VPS / đám mây / Kubernetes (loại) | **Docker Compose** trên máy nhóm (baseline); VPS tùy chọn; multi-stage; proxy TLS; seed + backup/restore. **Mục tiêu ứng viên RPO 24 giờ / RTO 4 giờ, phải kiểm bằng restore test** | Không HA; PoC HTTPS qua LAN/đường hầm | Q-A3, Q-A7 |
| ADR-P10 | Nhật ký, bất biến, log ứng dụng | Append-only bằng quyền DB / chuỗi băm | **Append-only bằng quyền DB**; log ứng dụng không chứa PII/mật khẩu | Chuỗi băm không làm bây giờ (F-05) | — |
| ADR-P11 | CI/CD và cổng phát hành | GitHub Actions / không CI | **GitHub Actions** trên **GitHub Private** (PREFERENCE): kiểm tra mỗi PR; required checks + review chéo; triển khai thủ công. Git local trước; quét secrets/PII trước khi tạo remote/push | Chưa có kho git (F-20); F-24; hạn mức miễn phí cần kiểm | Q-A9 (đã trả lời) |
| ADR-P12 | Phát hành, rollback, migration | Mở rộng/co lại / lùi migration | **Image có tag cố định**; **mở rộng/co lại**; sao lưu trước migrate; rollback = tag trước | Bản mã cũ chạy được trên DB đã migrate | — |
| ADR-P13 | Giới hạn tốc độ và chống lạm dụng | Trong tiến trình / kho dùng chung (Redis) | **Trong tiến trình + khóa tạm lưu DB** ở MVP; kho đếm trừu tượng; proxy giới hạn là SCALE-READY | Chỉ đúng với một bản sao (F-18) | — |
| ADR-P14 | Observability | Log JSON + health / Prometheus-Grafana-Loki | **Log JSON + `/health` + `/ready`** ở MVP; `/metrics` SCALE-READY; stack quan sát DEFERRED | Log không PII | — |
| ADR-P15 | Kiểm soát AI Gateway | Hạn mức/khóa/xác thực/injection | Các biện pháp ở §6.5 làm điều kiện bắt buộc trước khi bật bất kỳ nhà cung cấp ngoài nào; **hạn mức tháng do bạn đặt khi duyệt** (chưa có) | External LLM tắt/fallback khi vượt hạn mức (AI cục bộ vẫn chạy); hỗ trợ quota/budget/theo dõi sử dụng | Q-A5 |

### 11.1. Phân loại sau lựa chọn B (Gate 2)

Ba nhóm: **HÀM Ý** = nằm trong lựa chọn của bạn (vẫn cần ghi vào Architecture Decision, không cần hỏi lại) · **DUYỆT RIÊNG** = lựa chọn B không bao hàm, có tác động lớn · **TASK-007** = chi tiết triển khai, chỉ nêu ràng buộc + tiêu chí.

| ADR | Nhóm | Phần được bao hàm bởi B | Phần còn cần duyệt riêng / giao TASK-007 |
|---|---|---|---|
| P01 Modular monolith | HÀM Ý | Bạn nêu "Modular Monolith"; microservices DEFERRED | Quy tắc phụ thuộc kiểm bằng lint → TASK-007 |
| P02 Stack | HÀM Ý + TASK-007 | React + TS + Tailwind, NestJS, PostgreSQL | ORM, kiểm tra đầu vào, công cụ build → TASK-007 (§11.2) |
| P03 Lưu trữ | HÀM Ý một phần + DUYỆT RIÊNG | "Một cơ sở dữ liệu chính" | Schema logic theo module, tiền số nguyên đồng, tệp ở volume, **bất biến nhật ký/sổ bằng quyền DB** (ảnh hưởng toàn dữ liệu tài chính/audit) → xác nhận |
| P04 Xác thực & phân quyền | **DUYỆT RIÊNG** | Không (B không nêu phiên hay JWT) | Phiên cookie phía máy chủ + Policy trung tâm; lựa chọn gói (§4.6) → TASK-007; **MFA/TOTP giữ chưa duyệt** (cần change request SRS) |
| P05 IoT port + HTTP `event_id` | DUYỆT RIÊNG (nhẹ) | Không; Q-A8 là PREFERENCE | MQTT = CONDITIONAL; HTTP adapter mặc định |
| P06 AI Gateway | HÀM Ý một phần | AI Gateway/Provider Adapter; External LLM chỉ bật sau khi duyệt; tuân thủ D-022 | **Chưa duyệt:** Payload Approval Policy (ND-1), nhà cung cấp, ngân sách (ND-4); mặc định L0: External LLM tắt, AI cục bộ vẫn hoạt động (§11.4) |
| P07 Việc nền | HÀM Ý (hệ quả) + TASK-007 | Redis DEFERRED ⇒ hàng đợi trong DB + worker | Thư viện hàng đợi hoặc poll outbox tự dựng → TASK-007 (§11.2) |
| P08 PWA | HÀM Ý | Responsive Web/PWA | Web Push, quét QR trên iOS: kiểm thử (F-02, F-25) |
| P09 Docker Compose | HÀM Ý | Docker Compose một máy | RPO 24 giờ/RTO 4 giờ **chỉ là mục tiêu ứng viên**, cần restore test |
| P10 Nhật ký bất biến | DUYỆT RIÊNG | Không | Append-only bằng quyền DB (gộp với P03) |
| P11 CI/CD | HÀM Ý + TASK-007 | GitHub Actions, image có phiên bản, duyệt triển khai thủ công, rollback | Required checks, review chéo, GitHub Private (PREFERENCE Q-A9), quét secrets trước push → TASK-007 |
| P12 Phát hành/rollback | HÀM Ý một phần | Image có phiên bản, rollback | Chiến lược migration mở rộng/co lại, sao lưu trước migrate → TASK-007 |
| P13 Giới hạn tốc độ | DUYỆT RIÊNG (nhẹ) | Redis DEFERRED ⇒ trong tiến trình | **Ràng buộc: chỉ đúng với một bản sao (F-18)**; thêm Redis khi đạt điều kiện kích hoạt §2.4.2 |
| P14 Observability | TASK-007 | — | Log JSON + `/health` + `/ready`; mức thấp, đảo ngược được |
| P15 Kiểm soát AI | DUYỆT RIÊNG (điều kiện bật) | Một phần ("chỉ bật sau khi duyệt") | Các kiểm soát §6.5 là điều kiện bắt buộc trước khi bật bất kỳ lời gọi ngoài; hạn mức do bạn đặt |

### 11.2. Ràng buộc kiến trúc và tiêu chí chọn cho TASK-007 (PROPOSAL; không chọn thư viện ở đây)

| Chủ đề | Ràng buộc kiến trúc (bắt buộc với mọi lựa chọn) | Tiêu chí chọn | Bằng chứng đang có |
|---|---|---|---|
| ORM / truy vấn | Migration có phiên bản trên PostgreSQL 17; **thoát được sang SQL thô** (ràng buộc loại trừ chống chồng slot, unique một phần, check, quyền DB cho bảng chỉ-thêm); ranh giới giao dịch tường minh, **ghi audit cùng giao dịch**; không để ORM tự quyết quyền truy cập dữ liệu (Policy ở tầng service); test chạy trên PostgreSQL thật | An toàn kiểu; hỗ trợ migration kiểm được trong CI; mức hoạt động của dự án; đường cong học cho 2 người; không khóa mất lối SQL thô | Drizzle: trang ràng buộc không có EXCLUDE; Prisma: SQL thô cho tính năng chưa hỗ trợ (SOURCE CLAIM); TypeORM: **UNKNOWN**; Knex: chưa kiểm. **Cổng chấp nhận:** migration tạo được ràng buộc chống chồng slot và có test vi phạm |
| Hàng đợi / outbox | **Không Redis**; việc được ghi **cùng giao dịch** với dữ liệu nghiệp vụ; xử lý idempotent (khử trùng, **không dựa tuyên bố "exactly-once"**); thử lại lùi cấp số nhân, giới hạn lần, trạng thái lỗi nhìn thấy được; đặt sau cổng nội bộ để đổi sang BullMQ/Redis khi có điều kiện kích hoạt | Dùng `SKIP LOCKED`; lập lịch (cron) cho FR-NTF/MNT; công bảo trì; rủi ro người bảo trì; tự dựng poll outbox là phương án hợp lệ | Bull/BullMQ cần Redis (FACT); pg-boss: PG ≥ 13, Node ≥ 22.12, một người bảo trì (SOURCE CLAIM) |
| Phiên / xác thực | Phiên **thu hồi được** lưu trong PostgreSQL; băm mật khẩu bằng thuật toán chậm hiện hành; khóa tạm sai liên tiếp **sống sót qua khởi động lại** (không chỉ trong bộ nhớ); cookie `HttpOnly`/`Secure`/`SameSite`; token ngoài cookie chỉ khi có app đóng gói/gốc; hỗ trợ MFA sau này mà không đổi mô hình | Dùng gói chính thức (0.1.x) hay tự lắp: so theo ghi chú phát hành, lịch sử bảo mật, chất lượng test, khả năng thay thế; **ghim phiên bản** | §4.6: gói chính thức pre-1.0, bản đầu 29/09/2026 |
| Phân quyền | Policy trung tâm theo vai trò × phạm vi (tòa) × quan hệ cư trú hiệu lực; **từ chối mặc định**; ma trận quyền kiểm thử (SC-109) là cổng CI | Có thể đặt trên `@nestjs/authorization` hoặc tự viết service; chọn theo khả năng biểu diễn phạm vi theo ngày hiệu lực | §4.6: `@nestjs/authorization` 0.1.0 |
| Kiểm tra đầu vào / hợp đồng API | Kiểm tra mọi đầu vào ở biên; lỗi trả về không lộ chi tiết nội bộ; hợp đồng có thể mô tả bằng OpenAPI | Chia sẻ kiểu với frontend; chi phí học | Chưa kiểm |
| Môi trường chạy | Node và NestJS ghim phiên bản trong image; PostgreSQL 17; Node ≥ 22.12 (đáp ứng bởi máy dev 22.18) | — | §4.6 |

### 11.3. ADR còn cần bạn xác nhận trước khi lập Architecture Decision chính thức

Chỉ các mục DUYỆT RIÊNG có tác động lớn (còn lại đi theo B hoặc giao TASK-007):

1. **ADR-P04** — phiên cookie phía máy chủ + Policy trung tâm, từ chối mặc định (không phải JWT-only). *Mặc định đề xuất: đồng ý.*
2. **ADR-P03/P10** — nhật ký và sổ **chỉ-thêm bằng quyền DB**; tiền là số nguyên đồng; schema logic theo module trong một DB. *Mặc định: đồng ý.*
3. **ADR-P13** — ràng buộc "một bản sao" cho giới hạn tốc độ/khóa tạm cho đến khi có điều kiện kích hoạt Redis. *Mặc định: đồng ý.*
4. **ADR-P05** — IoT: cổng nhập trung lập giao vận, HTTP + `event_id` là baseline, MQTT CONDITIONAL. *Mặc định: đồng ý (Q-A8).*
5. **ADR-P06/P15** — AI Gateway mặc định **L0: External LLM tắt, AI cục bộ vẫn chạy (§11.4)**; mọi lời gọi ngoài cần duyệt riêng sau khi có Payload Approval Policy. *Mặc định: đồng ý; không bật gì.*
6. **Xác nhận chung** — các mục HÀM Ý ở §11.1 được ghi vào Architecture Decision như đã bao hàm trong B.

**Giữ chưa duyệt (không nằm trong Architecture Decision lần này):** MFA/TOTP (change request SRS) · nhà cung cấp LLM · ngân sách LLM · Payload Approval Policy (ND-1) · mọi thay đổi yêu cầu ngoài SRS · RPO/RTO (chỉ là ứng viên) · Web Push.

### 11.4. Xác nhận của người dùng với §11.3 (19/10/2026) — USER CONFIRMATION, chưa phải Architecture Decision

| ADR | Phản hồi | Nội dung bạn nêu (đã ghi nhận) |
|---|---|---|
| P04 | Đồng ý | Cookie `HttpOnly`, `Secure`, `SameSite`, **bảo vệ CSRF**; Policy kiểm tra quyền theo vai trò, tòa/căn và quan hệ cư trú hiệu lực |
| P03/P10 | Đồng ý | DB roles phân quyền rõ; ứng dụng chỉ có quyền thêm với nhật ký/sổ cái; **bút toán sai phải đảo, không sửa bản cũ** |
| P13 | Đồng ý | MVP một API instance; giới hạn API trong tiến trình; **khóa tài khoản khi đăng nhập sai phải lưu DB** |
| P05 | Đồng ý | HTTP simulator + `event_id` chống xử lý trùng; MQTT tùy chọn, không triển khai mặc định |
| P06/P15 | Đồng ý có làm rõ → **đã xác nhận bảng trạng thái AI kèm 9 điều chỉnh (D-049)** | Mặc định không gửi dữ liệu tới LLM API bên ngoài; phân biệt với tắt AI cục bộ; Kill Switch ưu tiên cao nhất; lỗi External chỉ fallback nhánh ngoài; L1/L2 và ranh giới tin cậy; phân biệt Rule/Extractive/ML/Generative; Hybrid mở rộng (Python ML Worker không bắt buộc ở MVP, không loại khỏi tương lai); TASK-007 thiết kế flag/audit/fallback; đánh giá Python ML riêng cho A1/A3/OCR. **Nội dung đầy đủ: [architecture-decision-v0.1](architecture-decision-v0.1.md) §1–§2** |

**Làm rõ trạng thái AI (USER CONFIRMED 19/10/2026, D-049; bản đầy đủ và các điều chỉnh ở architecture-decision §1.2–§1.4):**

| Trạng thái | Ý nghĩa | Mặc định? |
|---|---|---|
| **AI cục bộ BẬT** | Quy tắc tất định và xử lý trong hệ thống: A1 gợi ý phân loại theo quy tắc, A3 (không dùng LLM), A2 chế độ trích đoạn từ tài liệu được phép; mọi thứ nằm trong ranh giới tin cậy, không gửi gì ra ngoài | **Có** |
| **External LLM TẮT (L0)** | Provider Adapter không có nhà cung cấp ngoài được cấu hình/bật; PayloadGuard chặn mọi lời gọi ra ngoài; không phải "tắt AI" | **Có** |
| External LLM BẬT (L1/L2) | Chỉ sau khi có Payload Approval Policy, nhà cung cấp, ngân sách được duyệt riêng; chỉ C0 hoặc payload đã phê duyệt (D-022) | Không |
| **Công tắc AI toàn cục TẮT** (kill switch) | Tắt cả AI cục bộ lẫn External LLM; hệ thống quay về xử lý thủ công (thao tác riêng theo quyền D-050, ví dụ khi có sự cố nghiêm trọng; **hết quota hoặc lỗi External LLM KHÔNG kích hoạt Kill Switch**, chỉ làm nhánh ngoài fallback về AI cục bộ) | Không (chỉ khi cần) |

Hệ quả: cần **hai cờ cấu hình độc lập** — "AI cục bộ" và "External LLM" — cộng một kill switch; nhật ký sử dụng ghi trạng thái nào đang áp dụng. Chi tiết cấu hình thuộc TASK-007.

**Điều kiện còn lại trước Architecture Decision:** (a) ~~bảng trạng thái AI~~ **đã xác nhận (D-049)**; (b) bạn xác nhận các mục HÀM Ý ở §11.1 được ghi vào Architecture Decision như đã bao hàm trong B. Các mục "Giữ chưa duyệt" ở §11.3 **không đổi**.

---

## 12. Truy vết driver → kiến trúc

| NFR / FR | Thành phần kiến trúc đáp ứng (A hoặc B) |
|---|---|
| Yêu cầu: NFR-01, 02 | IAM + Policy (AR-04); phiên phía máy chủ; khóa tạm lưu DB (§5.5); MFA/TOTP là đề xuất mở rộng (§5.5.1, chưa là yêu cầu) |
| Yêu cầu: NFR-03 | TLS ở proxy (AR-05); log không PII (§5.8); kiểm đầu vào; audit phụ thuộc, quét bí mật (§5.2) |
| Yêu cầu: NFR-04, FR-AI-04, FR-AUTH-06 | Ranh giới TB (AR-07), AI Gateway + PayloadGuard (AR-08, §6.4); lọc PII theo vai trò ở phản hồi |
| Yêu cầu: NFR-05, FR-QR-07, FR-AMN-04 | Giao dịch + ràng buộc trong một PostgreSQL (ADR-P03); ràng buộc loại trừ (F-21) |
| Yêu cầu: NFR-06 | Tiền số nguyên đồng; múi giờ cấu hình ở tầng ứng dụng |
| Yêu cầu: NFR-07, 12 | Docker Compose + seed + backup/restore + diễn tập khôi phục (AR-05, §5.7) |
| Yêu cầu: NFR-08 | Mở rộng dọc đủ cho 2 tòa; kiểm tải nhỏ (§5.1) |
| Yêu cầu: NFR-09, FR-CFG | Config có hiệu lực theo ngày (AR-04); Payment/Message/IoT/AI qua port |
| Yêu cầu: NFR-10 | CI chạy test tích hợp song song, ma trận quyền (§5.2) |
| Yêu cầu: NFR-11, FR-AI-06 | UsageLogger + PromptRegistry lưu gợi ý + phiên bản mô hình (§6.4) |
| Yêu cầu: NFR-13, FR-QR-10 | Chỉ nhập bù; không đồng bộ ngoại tuyến (ADR-P08) |
| Yêu cầu: FR-NTF-05/06, FR-MNT, FR-AUD-06 | Outbox + Scheduler (ADR-P07) |
| Yêu cầu: FR-SIM-01…04 | IoT ingest khử trùng `event_id` (ADR-P05) |
| Yêu cầu: FR-AUD-01/02/07, FR-PAY-05 | Audit/Ledger chỉ-thêm (ADR-P10) |
| Yêu cầu: FR-AI-01…15 | AI Gateway + quy tắc cục bộ (§6.2); A3 không dùng LLM |
| Yêu cầu: FR-QR-01…12 | Kiểm soát QR (§5.5) |

Mọi NFR-01…13 đều có ít nhất một thành phần ở trên. Không phát sinh yêu cầu mới; các đề xuất ADR và ND là PROPOSAL.

---

## 13. Checkpoint và Gate 2

### 13.1. Checkpoint TASK-006 (rev.4)

- *Đã xong:* drivers (DR/QA), 3 phương án (A Django, B NestJS theo đề xuất của bạn, C BaaS) + 8 hướng bị loại có lý do, 8 sơ đồ diagram-design (AR-01…AR-08; self-check đạt, kiểm hình học tự động đạt), ma trận so sánh theo 5 kịch bản mức thạo + độ nhạy (rev.4), đánh giá NFR/DevOps 8 khả năng theo MVP/SCALE-READY/DEFERRED kèm chi phí, phân tích LLM API/cục bộ/hybrid + AI Gateway + kiểm soát + ND-1…ND-4, khuyến nghị có điều kiện, 25 findings (F-24, F-25 thêm ở rev.4), 14 rủi ro, Q-A1…Q-A10 (đã có câu trả lời, xem §10), ADR-P01…P15.
- *Quyết định:* D-042 (dùng diagram-design) ghi riêng; **rev.5: USER SELECTION phương án B (D-046) — chưa APPROVED DECISION.** **D-022 không đổi.**
- *Chờ:* ~~backend Django hay NestJS~~ **đã giải quyết (D-046)**. Chờ bạn xác nhận các ADR ở §11.3 để lập Architecture Decision. Không chặn: Payload Approval Policy (ND-1), MFA có thành yêu cầu SRS không, ngân sách/nhà cung cấp LLM.
- *rev.3 (§2.4):* đã phân loại lại 19 hướng chưa triển khai (H-01…H-19; một số tách dòng a–e, tổng 28 dòng) theo 4 nhãn, kèm điều kiện kích hoạt, tác động và cửa mở; **không** thêm công nghệ vào MVP; D-022 không đổi; sơ đồ chưa vẽ lại cho app (chỉ khi bạn yêu cầu app đóng gói/gốc). Q-A2 đã được trả lời ở rev.4 (PWA).
- *rev.4 (câu trả lời Q-A1…Q-A10):* §10 gắn nhãn PREFERENCE/UNKNOWN/PROPOSAL; **gỡ** mặc định "S3 → B" và trần LLM US$10; §4.5 so sánh Django/NestJS (ngang nhau ở kịch bản trung tính); §5.5.1 MFA; §5.7 RPO 24 giờ/RTO 4 giờ là ứng viên; §6 siết dữ liệu ra ngoài (ẩn danh đơn giản không đủ; Payload Approval Policy; A2 mặc định trích đoạn); §6.9; F-24, F-25; AR-07, AR-08 vẽ lại. **Không** có APPROVED DECISION mới, không Gate 2, không TASK-007, không git init.
- *rev.5 (Gate 2 selection):* §7.0 ghi lựa chọn B; Q-A1 giải quyết; §4.6 kiểm lại thư viện theo tài liệu chính thức (nhận định xác thực NestJS sửa; gói chính thức pre-1.0); §11.1–11.3 phân loại ADR, ràng buộc/tiêu chí TASK-007, ADR cần xác nhận; F-26, F-27, R-15. Git local đã khởi tạo (**chưa commit, chưa remote**; `research/orginal/` tạm loại trong `.gitignore` chờ quyết định, F-24). **Không** TASK-007, **không** Gate 2 tự duyệt.
- *Bước tiếp:* sau khi chọn, soạn `architecture-decision-v0.1.md` (APPROVED chỉ khi có xác nhận), rồi TASK-007. **Không** làm ERD, API, sequence chi tiết, pipeline, Docker, code ở bước này.

### 13.2. Gate 2 — danh sách cho người dùng (rev.5)

- [x] **Backend:** bạn chọn B (USER SELECTION, D-046); không chấm kỹ năng, không spike; chấp nhận rủi ro học NestJS và công lắp ráp.
- [x] Q-A1 giải quyết cho mục đích chọn backend.
- [x] Nhận định xác thực NestJS và thư viện chính đã kiểm lại theo tài liệu chính thức (§4.6).
- [x] Xác nhận ADR cần duyệt riêng P04, P03/P10, P13, P05, P06/P15 (§11.3): **bạn đã đồng ý, P06/P15 kèm làm rõ** (§11.4).
- [x] Xác nhận bảng trạng thái AI và 9 điều chỉnh (§11.4, D-049): ADR-P06/P15 đã cập nhật trong architecture-decision-v0.1 §1–§2.
- [x] Xác nhận các mục HÀM Ý ở §11.1 sẽ ghi vào Architecture Decision (USER CONFIRMED 19/10/2026, D-051).
- [x] Quyền Kill Switch (D-050).
- [x] Giữ chưa duyệt (bạn đã nêu ở lệnh Gate 2): MFA, nhà cung cấp LLM, ngân sách, Payload Approval Policy, thay đổi ngoài SRS.
- [ ] **CÒN THIẾU 1:** xác nhận các PREFERENCE ở §10 (Q-A2…Q-A10) là định hướng làm việc (chưa là APPROVED) — bạn chưa nói rõ; riêng Q-A4/Q-A8/Q-A10 đã được hấp thụ bởi D-048/D-049.
- [x] Soạn đủ các ADR còn lại P01…P05, P07…P14 vào architecture-decision-v0.1 §5 (DRAFT; D-052). RPO/RTO giữ làm mục tiêu ứng viên.
- [x] RPO/RTO giữ là mục tiêu ứng viên (D-052).
- [ ] **CÒN THIẾU 4:** hai thay đổi ngoài SRS cần change request nếu muốn thành yêu cầu: MFA/TOTP (NFR-01) và quyền/audit Kill Switch (không có FR).
- [ ] **CÒN THIẾU 5:** quyết định `research/orginal` (loại khỏi repo hay giữ) và commit đầu tiên sau khi bạn xem danh sách tệp (F-24). Git local đã khởi tạo; chưa remote.
- [x] **Gate 2 APPROVED** (D-053, 19/10/2026) sau khi người dùng đọc bản đầy đủ. TASK-007 chỉ bắt đầu khi người dùng ra lệnh.
