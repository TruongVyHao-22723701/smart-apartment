# Implementation Kickoff Review v0.1

**Ngày:** 05/11/2026 · **Tác giả:** Claude (Opus 5.5) · **Nhãn chung:** PROPOSAL. Không thay đổi gì đã APPROVED.
**Cơ sở:** `main` @ `cedcc21`; plan `implementation-plan-v0.1.md` (Gate 4, D-085); SRS rev.1; ADR §6; security-design; ui-flows §9;
decision log (D-004, D-023, D-029, D-079, D-081, D-098, D-101, D-115, A07, A10); nghiên cứu web kiểm ngày 05/11/2026 (§C.4–C.6).

## 0. Tóm tắt điều hành

1. **Plan hiện tại đúng hướng và phủ đủ 146 FR** (plan §3.4: 0 thiếu/thừa/trùng), nhưng thiếu 6 thứ để đạt mục tiêu mới: lịch và
   năng lực nhóm, triển khai online, thanh toán thật, Android/mobile, đánh giá UX, chuẩn bị bảo vệ.
2. **Mục tiêu mới mâu thuẫn với văn bản đã duyệt:** SRS gọi hệ thống là "prototype học thuật" (srs:15, C-2, NFR-07) và loại thanh toán
   thật (srs:19, C-4, FR-PAY-07, BA-05). Cần **một CR gom** (CR-005, đề xuất), không sửa lặng lẽ. Nhãn "prototype" vốn chỉ là
   mặc định (D-023, A07), nên đổi khung là hợp lệ.
3. **Không có blocker cho việc code tiếp:** L0B và S01-4 đã được duyệt (D-101, D-108) và chạy được ngay. Blocker chỉ chặn các
   workstream **mới** (DEP, PAY-LIVE, MOB-Android, UXE): cần Decision Package §D.
4. **Khuyến nghị cốt lõi:** một VPS + Cloudflare, Caddy phục vụ SPA và `/api` **cùng origin** (giữ nguyên mô hình cookie/CSRF đã duyệt);
   VietQR + webhook SePay qua `PaymentProvider` adapter, sandbox trước, Live là demo có kiểm soát bằng tài khoản của nhóm;
   Android bằng **TWA** (cùng origin, không rẽ nhánh mã), iOS chỉ PWA.
5. **Ước lượng còn lại:** khoảng 130 điểm (S=1, M=2, L=4) tương đương **10–17 tuần**. Cần hạn bảo vệ để chốt đường cắt (DR-02).
6. **Task đầu tiên sau khi duyệt:** `DEP-01` (Dockerfile + image) → `DEP-02` (staging online). Trước khi duyệt: merge #84, #85, làm CR-004, L0B-4.

## A. Current State

### A.1 Tài liệu và quyết định

| Hạng mục | Trạng thái | Nguồn |
|---|---|---|
| SRS rev.1: 146 FR, 13 NFR, 9 vai | APPROVED (Gate 1) | D-036, D-078; dòng tổng srs:409 còn ghi 141 (cũ) |
| ADR-P01…P15: React/TS/Tailwind PWA; NestJS monolith; 1 PostgreSQL; Compose; GitHub Actions | APPROVED (Gate 2) | D-053 |
| Thiết kế (data model, DBML, API contract, security, sequence, ui-flows) | APPROVED (Gate 3) | D-084 |
| Plan 22 lát / 80 task / đợt 1–5, không cắt FR | APPROVED (Gate 4), thứ tự theo D-079 | D-085, D-079 |
| Hướng giao diện Direction B (motion) | USER DECISION | D-114 |
| Android: PWA + đóng gói Capacitor/TWA sau các lát chính | USER DECISION | D-115 |
| Khung "prototype", "VPS tùy chọn", thanh toán mô phỏng | Ghi trong SRS/ADR; "prototype" chỉ là **mặc định** | srs:15, ADR-P09, BA-05, D-023, A07 |
| Chưa duyệt: MFA/TOTP, LLM, Web Push, Payload Approval Policy, L0B-10 | NOT APPROVED | AGENTS.md § Active constraints |

### A.2 Mã nguồn (FACT, kiểm 05/11/2026)

| Phần | Đã có | Chưa có |
|---|---|---|
| Backend | auth (session, argon2, admin tài khoản), files, health/ready, platform (approval, audit, clock, Kysely, idempotency, pg job queue + scheduler, pino, rate limit, tx); module `res` (people, space, residency create/approve/reject/end + sweep) | 15/16 nhóm FR nghiệp vụ (FEE, MTR, PAY, TKT, EMG, MNT, QR, NTF, AMN, AUD, AI, OCR, SIM…) |
| DB | 10 migration; seed 2 tòa × 10 tầng × 6 căn + tài khoản demo | bảng của S02–S20 |
| Frontend | `/login`, `/`, `/admin/accounts`; thư viện UI 11 component + `tokens.css` | mọi màn hình nghiệp vụ; PWA (PR #84 mở); quét QR |
| Test | 22 file API, authz harness + 20 fixture, 5 file web | Playwright (PR #85 mở), test hiệu năng, bảo mật |
| Hạ tầng | `compose.yaml` (db, migrate, api, web; profile `demo` Caddy cho HTTPS LAN), `ops/https`, `ci.yml` đầy đủ cổng | Dockerfile, image, deploy, backup script, giám sát, môi trường online |

**Kết luận:** nền (L0A) vững; nghiệp vụ mới khoảng **10/146 FR** (S01-1…3). Khối lượng lớn còn ở phía trước.

### A.3 Độ phủ của plan

| Chủ đề | Trong plan | Ghi chú |
|---|---|---|
| FR → lát | Đủ 146 (§3.2–3.4, `fr_matrix.py --check`) | Không nhân bản ở đây |
| NFR → lát | Đủ (§10.4) | NFR-07 "không cam kết vận hành thật" sẽ đổi theo CR-005 |
| Critical path | §8.1: L0A → L0B-2 → S01 → S05 → S06 → S07-3 → S08 → S13 | Giữ nguyên |
| Lịch, giờ/tuần | **Không có** (R-06 UNKNOWN) | Thiếu nghiêm trọng nhất |
| Triển khai online, domain, Cloudflare | **Không có**; L0B-10 bị chặn | |
| Thanh toán thật, webhook | **Không có** (ngoài phạm vi theo SRS) | |
| Android/iOS | **Không có** brief (chỉ D-115) | |
| Đánh giá UX với người dùng | **Không có** | |
| Chuẩn bị bảo vệ | Chỉ DEMO-01…09, S13-3 | Thiếu kịch bản, gói bằng chứng |

## B. Gap Analysis

| Id | Khoảng trống | Nhóm | Xử lý đề xuất |
|---|---|---|---|
| G-01 | Không có hạn bảo vệ, giờ/tuần, nên không lập được lịch và đường cắt | Must fix before coding (workstream mới) | DR-02 |
| G-02 | Khung "prototype" và loại trừ thanh toán thật mâu thuẫn mục tiêu mới | Must fix before coding (workstream mới) | DR-01, CR-005 |
| G-03 | Chưa có đích triển khai, domain, quyền cho Dockerfile/release (L0B-10) | Must fix before coding (DEP) | DR-03, DR-04, DR-05 |
| G-04 | Quản lý secret production chưa định (hiện chỉ `.env` cục bộ) | Must fix before coding (DEP) | GitHub Environments secrets + `.env` trên VPS quyền 600; không secret trong repo |
| G-05 | Thiếu lịch kiểm thiết bị thật; HTTPS LAN (L0B-11) khó dùng | Must fix before coding | Staging online HTTPS thay demo LAN cho kiểm thiết bị |
| G-06 | Lỗ hổng quy tắc nghiệp vụ trong SRS sẽ còn xuất hiện ở từng lát (như S01-3) | During implementation | Mỗi brief có mục "quy tắc chưa rõ + mặc định", gom vào DR theo lát |
| G-07 | Trạng thái loading/empty/error và motion chưa có checklist theo màn hình | During implementation | Áp `ui-motion-direction-v0.1.md` §8 vào DoD mỗi lát |
| G-08 | Thanh toán thật: luồng, trạng thái, ngoại lệ, đối soát | During implementation (sau CR) | §C.5, workstream PAY-LIVE |
| G-09 | Dữ liệu demo nhất quán xuyên vai (đủ kỳ phí, công nợ, ticket…) | During implementation | Seed theo kịch bản, mở rộng ở mỗi lát (làn B) |
| G-10 | Lệch phiên bản Node (plan AS-05 ghi ≥ 22.12, AGENTS ghi ≥ 22.22.2); srs:409 ghi 141 FR | During implementation (AUTO) | Sửa ở plan rev.2 / khi áp CR-005 |
| G-11 | Giám sát, log tập trung, cảnh báo | Before release | Tối giản: `/health` `/ready` + uptime monitor + log pino xoay vòng |
| G-12 | Test hiệu năng, bảo mật (ASVS L0B-12), diễn tập khôi phục (S13-3) | Before release | Giữ trong plan, gắn mốc M4 |
| G-13 | Đánh giá UX với người dùng thử | Before release | Workstream UXE, DR-13 |
| G-14 | Runbook, tài liệu triển khai, kịch bản bảo vệ, mục hạn chế | Before release | Workstream REL |
| G-15 | Web Push, plugin native, iOS native, MFA, LLM ngoài | Optional | Giữ NOT APPROVED, xem DR-11, DR-12 |

## C. Revised Execution Roadmap

### C.1 Phase, mốc và workstream

Giữ nguyên thứ tự lát của plan §8. Chỉ chèn 5 workstream mới (PROPOSAL): **DEP** (online), **PAY-LIVE** (VietQR/SePay),
**MOB** (PWA → Android), **UXE** (đánh giá UX), **REL** (phát hành, bảo vệ).

| Phase | Nội dung | Mốc và tiêu chí nghiệm thu |
|---|---|---|
| P0 Foundation (còn lại) | L0B-4, 5, 6, 7 (#84), 8, 9, 11, 12 (một phần), 13 (#85); CR-004; **DEP-01…04** (cần DR-03/04/05) | **M0 — Online skeleton:** URL staging HTTPS qua Cloudflare; đăng nhập, quản trị tài khoản, màn hình RES; deploy thủ công từ Actions bằng image có version; backup đêm + restore thử; PWA cài được trên Android/iPhone thật |
| P1 Vertical slices đợt 1 | S01-4 → S02…S13 theo §8.1; làn A giữ critical path S05→S06→S07→S08; làn B S02, S03, S04, S09–S12 | **M1 — Thu phí end-to-end online** (sau S08): chỉ số → phí → thông báo phí → thu (mock adapter) → công nợ → biên lai, có audit. **M2 — Nghiệm thu đợt 1** (S13-3, DEMO-01…09 trên staging) |
| P1-PAY (song song, sau S07-3) | PAY-01 adapter SePay + webhook (sandbox); PAY-02 hàng ngoại lệ + đối soát; PAY-03 demo Live có kiểm soát | **M3 — Thanh toán QR thật:** chuyển khoản nhỏ từ tài khoản nhóm → webhook → gạch nợ tự động → biên lai, idempotent khi webhook lặp |
| P1b Đợt 2–5 | S14…S20 theo thứ tự cắt §13 nếu thiếu thời gian (S20, S19, S18…) | Từng lát qua DoD của plan |
| P2 Integration | Hành trình xuyên vai E2E; dữ liệu demo; hoàn thiện UX theo D-114; MOB-01 Android TWA; ma trận thiết bị thật | **M4 — Feature complete trên staging** |
| P3 Release | ASVS (L0B-12), test hiệu năng, diễn tập khôi phục (S13-3), **UXE-01** người dùng thử, sửa lỗi, RC freeze, REL-01…03 | **M5 — Release candidate production** + gói bảo vệ |

### C.2 Ước lượng (ASSUMPTION, cần hiệu chỉnh)

| Khối | Điểm (S=1, M=2, L=4, AS-04) | Ghi chú |
|---|---|---|
| L0B còn lại + S01-4 | ~14 | L0B-1, L0B-2 xong; #84, #85 chờ review |
| S02–S13 (đợt 1) | 64 | từ bảng §7 của plan |
| S14–S20 (đợt 2–5) | 22 | |
| DEP-01…04 | ~8 | gồm phần L0B-10 |
| PAY-01…03 | ~8 | ngoài plan, cần CR |
| MOB-01…02 | ~4 | TWA + ma trận thiết bị |
| UXE-01, REL-01…03 | ~8 | |
| **Tổng** | **~128–135** | |

Hiệu chỉnh từ dữ liệu thật: L0A (25 điểm) xong trong khoảng 2 ngày nhờ agent chạy không người trực; S01-1…3 (6 điểm) mất khoảng 5 ngày
vì có review opus và CR. Lát nghiệp vụ tiền (S06–S08) chậm hơn nền. Giả định **10–20 điểm/tuần** cho 2 người + agent, tức
**7–14 tuần phát triển + 2–3 tuần tích hợp, UX, phát hành = 10–17 tuần.** Nếu hạn bảo vệ ngắn hơn, cắt theo §13 (S20 trước).

### C.3 Song song và critical path

```mermaid
flowchart LR
  L0B[L0B còn lại + CR-004] --> M0((M0 online))
  DEP[DEP-01..04] --> M0
  M0 --> S05[S05] --> S06[S06] --> S07[S07] --> S08[S08] --> S13[S13] --> M2((M2))
  S08 --> M1((M1))
  B[Làn B: S02 S03 S04 S09-S12] --> S13
  S07 --> PAY[PAY-01..03] --> M3((M3))
  M2 --> W25[S14-S20] --> M4((M4))
  M2 --> MOB[MOB-01 TWA] --> M4
  M4 --> REL[UXE + REL + hardening] --> M5((M5 RC))
```

- **Critical path:** L0B/DEP → S05 → S06 → S07 → S08 → S13 → S14…S20 → hardening. PAY-LIVE **không** nằm trên critical path: nếu trễ,
  M1/M2 vẫn chạy bằng mock adapter đã có trong FR-PAY-07.
- **Song song an toàn:** làn A (migration, Policy, tiền) và làn B (FE, seed, E2E) theo plan §8.2; DEP do Claude giữ `ops/`, `.github/`,
  Dockerfile; PAY-LIVE chỉ chạm module `pay` sau khi S07-3 merge, một chủ duy nhất.

### C.4 Triển khai online: so sánh 3 phương án

| Tiêu chí | 1. Cloudflare Pages (React) + host riêng (NestJS + PG) | 2. **Một VPS + Cloudflare** (khuyến nghị) | 3. Cloud managed (Railway/Render/Fly) |
|---|---|---|---|
| Chi phí/tháng (FACT giá niêm yết 05/11/2026) | Pages free + VPS ~US$6–24 | VPS 2 vCPU/4 GB: DigitalOcean US$24, Hetzner CPX22 €19,99 (cần kiểm lại); VPS Việt Nam chưa kiểm | Fly: app 1 GB US$6,70 + Managed PG từ US$38; Railway Hobby US$5 + phí dùng PG (chưa kiểm) |
| Session/cookie đã duyệt (`__Host-`, SameSite=Lax, CSRF + Origin) | Khác origin, phải thêm CORS có credentials, sửa danh sách Origin, cookie gắn host API | **Giữ nguyên**: SPA và `/api` cùng origin qua Caddy | Giữ được nếu FE và API chung một dịch vụ; tách ra thì như phương án 1 |
| DB và vai DB (R-02: script tạo role) | Tùy host | Toàn quyền PostgreSQL trong Compose (giống CI) | PG managed có thể hạn chế `CREATE ROLE`; rủi ro với `db/roles` |
| CI/CD | 2 pipeline | 1 pipeline: build image → GHCR → deploy thủ công qua SSH → `migrate` → `up`; rollback = tag trước | Push-to-deploy dễ, nhưng khó khớp "manual approval + versioned image" của ADR |
| HTTPS, bảo vệ | Pages tự có; API cần TLS riêng | Cloudflare proxy (Full strict) + Caddy origin cert; WAF/rate limit cơ bản của Cloudflare | Nền tảng tự có |
| Webhook thanh toán | API công khai: được | `https://<domain>/api/payments/webhooks/sepay`: được | Được |
| Bảo trì | Hai nơi | Một nơi, cần tự vá OS (unattended-upgrades), firewall | Ít nhất, nhưng bị khóa nền tảng và chi phí PG cao |
| Khớp ADR-P09 | Lệch (tách FE) | **Khớp** ("VPS tùy chọn"), chỉ là chọn nhánh đã cho phép | Lệch Compose một máy |

**Khuyến nghị:** phương án 2. Chỉ một VPS chạy 2 Compose project `staging` và `prod` (DB riêng); backup `pg_dump` ra kho ngoài máy
(Cloudflare R2/Backblaze, giá chưa kiểm). Không thêm Kubernetes, replica hay máy thứ hai (D-098).

### C.5 Thanh toán QR thật: thiết kế adapter

**So sánh nhà cung cấp:**

| Tiêu chí | VietQR + SePay webhook (khuyến nghị) | VietQR + Casso | VNPAY-QR / cổng VNPAY |
|---|---|---|---|
| Điều kiện | Tài khoản ngân hàng thường liên kết SePay; tài khoản cá nhân dùng được hay không: **chưa kiểm** | Tương tự; chưa kiểm | Hợp đồng merchant (TmnCode/HashSecret), SOURCE CLAIM; không khả thi cho đồ án |
| Webhook | FACT: JSON có `id`, `transferType`, `transferAmount`, `content`, `code`, `referenceCode`…; header `Authorization: Apikey <KEY>`; trả 200 `{"success": true}`; retry tối đa 7 lần (1,1,2,3,5,8,13 phút); khuyên dedupe theo `id` | API key/OAuth2; chi tiết chưa kiểm | IPN có chữ ký `vnp_SecureHash`, SOURCE CLAIM |
| Sandbox | FACT: có chế độ thử | Chưa kiểm | Có sandbox (SOURCE CLAIM) |
| Ý nghĩa "đã trả" | Webhook báo **tiền đã ghi có vào tài khoản nhận** (biến động số dư); quyết toán = tức thì vì tiền vào thẳng tài khoản | Như SePay | Callback = giao dịch thành công; tiền **quyết toán T+n** về merchant theo hợp đồng |
| Phí | Chưa kiểm bảng giá | Chưa kiểm | Phí % giao dịch, chưa kiểm |

**Kiến trúc (PROPOSAL):**

```mermaid
flowchart LR
  R[Cư dân: chọn thông báo phí] --> I[payment_intent: số tiền + mã CK duy nhất + hạn]
  I --> Q[Hiển thị VietQR: ngân hàng, số TK, số tiền, nội dung = mã CK]
  Bank[Ngân hàng] --> SP[SePay] -->|POST + Apikey| W["Webhook /api/payments/webhooks/sepay"]
  W --> E[(provider_event UNIQUE provider + txn id)]
  E -->|job queue| M{Khớp mã + số TK + số tiền?}
  M -->|đúng| P[Ghi thu bởi actor hệ thống PAYMENT_GATEWAY → phân bổ công nợ → biên lai → audit → thông báo]
  M -->|lệch / thiếu / thừa / không mã| X[Hàng ngoại lệ cho Kế toán]
  J[Job đối soát hằng ngày] --> E
```

- **Adapter:** `PaymentProvider` với `MockProvider` (đã thuộc phạm vi FR-PAY-07, dùng cho test/E2E) và `SePayProvider`. Cờ `PAYMENT_PROVIDER = mock | sepay_sandbox | sepay_live`;
  `PAYMENT_LIVE` mặc định OFF, chỉ quản trị hệ thống bật, có audit (giống kill switch AI).
- **Webhook:** so header bằng constant-time; chỉ nhận `transferType = in` và đúng số tài khoản cấu hình; ghi sự kiện thô **trước**, trả 200 ngay
  (kể cả khi chưa khớp) để dừng retry; xử lý khớp qua pg job queue sẵn có; rate limit; log che số tài khoản và tên người chuyển.
- **Idempotency:** `UNIQUE(provider, provider_txn_id)`; một `payment_intent` chỉ khớp một lần; webhook lặp thì không làm gì.
- **Không tin client:** nút "Tôi đã chuyển" chỉ đổi giao diện sang "đang chờ xác nhận", không ghi thu.
- **Ngoại lệ:** thiếu/thừa tiền, sai hoặc không có mã, intent hết hạn, chuyển trùng. Kế toán xử lý tay theo quy tắc sẵn có (Dư có, đảo bút toán, D-081).
- **Đối soát:** job hằng ngày so sự kiện với danh sách giao dịch của nhà cung cấp (API danh sách giao dịch của SePay: **chưa kiểm**),
  hoặc dùng nhập sao kê thủ công đã có ở S07-2.
- **Live:** chỉ là demo có kiểm soát: tài khoản của nhóm, số tiền nhỏ, không cư dân thật. Khóa API nhập vào secret của môi trường,
  **không gửi qua chat**. Pháp lý: TT 17/2024/TT-NHNN sửa bởi TT 25/2025 (tên tài khoản khớp giấy tờ từ 01/03/2026) chỉ là SOURCE CLAIM,
  việc dùng tài khoản cá nhân để thu phí dịch vụ **chưa kiểm** trên vbpl.vn. Phải kiểm trước khi bật Live.
- **Gói mới:** vẽ mã QR ở frontend cần thư viện mã hóa QR (hoặc dùng ảnh `img.vietqr.io`, khi đó số tài khoản và số tiền đi qua bên thứ ba).
  Cần đồng ý gói theo AGENTS.md (DR-09).

### C.6 Mobile: audit và chiến lược

| Hạng mục | PLANNED | IMPLEMENTED | TESTED | Ghi chú |
|---|---|---|---|---|
| Responsive web | Có (ADR-P02/P08, ui-flows) | Một phần (UI lib, login, admin) | Unit | Màn hình nghiệp vụ: MISSING |
| PWA manifest + service worker (chỉ app shell) | Có (L0B-7, PoC-5, ui-flows §9) | PR #84 chưa merge | Chưa trên thiết bị | AC: ui-flows §9, UI-09 |
| Camera quét QR | Có (L0B-8/PoC-6, quét QR khách và thiết bị) | MISSING | MISSING | iPhone chưa kiểm (R-05); zxing-wasm dự phòng đã duyệt |
| Upload ảnh (chỉ số, phản ánh, bảo trì) | Có (FR) | `ImagePicker` + module files | Unit | Màn hình dùng: MISSING |
| Offline | Có (NFR-13: chỉ nhập bù cho bảo vệ) | MISSING | MISSING | Không ghi offline tổng quát (đúng thiết kế) |
| Thông báo trong app | Có (FR-NTF) | MISSING | MISSING | |
| Web Push | NOT APPROVED | MISSING | MISSING | DR-12 |
| Android APK | Chỉ hướng (D-115), chưa brief | MISSING | MISSING | DR-10 |
| iOS app | DEFERRED | MISSING | MISSING | DR-11 |
| Build/test/phát hành app | MISSING | MISSING | MISSING | MOB-01/02 |

**Vai cần giao diện mobile:** Cư dân (toàn bộ tự phục vụ, thanh toán QR), Bảo vệ (quét QR, khách, nhập bù), Kỹ thuật (work order, ảnh,
quét QR thiết bị, nhập chỉ số). Mobile là phụ cho Hành chính/CSKH và Trưởng/phó BQL (duyệt nhanh). Desktop/tablet cho Kế toán, Thủ quỹ,
Quản trị HT, BQT.

**Chiến lược (PROPOSAL):** một codebase React. Admin tối ưu desktop/tablet; các màn của 3 vai hiện trường là mobile-first.
Android: **TWA** tải chính origin online, nên cookie/CSRF giữ nguyên, không rẽ nhánh mã. Cần `assetlinks.json` trên domain, nên phụ thuộc M0.
Chỉ dùng Capacitor khi cần plugin native. Lưu ý: Capacitor đóng gói tĩnh chạy ở origin `https://localhost`, khác site với API, nên làm vỡ cookie
`SameSite=Lax`. Phải dùng `server.url` trỏ về site, hoặc thêm token cho mobile. Đây là phân tích, chưa kiểm thực tế. iOS: chỉ PWA "Thêm vào
màn hình chính". App native cần macOS + Xcode + tài khoản Apple Developer, không đáng cho đồ án.

### C.7 Điều phối agent

| Việc | Agent | Quy tắc |
|---|---|---|
| Critical path làn A (migration, Policy, tiền), DEP, tích hợp | Claude (Sonnet mặc định) | Một chủ cho chuỗi migration và `ops/`, `.github/` |
| Làn B: FE, seed, E2E, lát độc lập | Codex theo `queue-*.md` | Worktree riêng; không chạm tệp của làn A |
| Review rủi ro cao (S06–S08, PAY-LIVE, auth, DEP bảo mật) | opus-architect | Ghi `docs/reviews/`, merge theo D-110 |
| Đọc tệp > 20 KB, thu thập | haiku-scout | Chỉ trả tóm tắt |

**Checkpoint tích hợp:** mỗi lát chốt API contract trước (`openapi:check`, `api:client:check` trong CI đã chặn lệch FE/BE); FE dựng trên client
sinh ra và dữ liệu fixture, không thêm gói mock; mỗi PR deploy được lên staging (sau M0); handoff = PR template (đã có).

### C.8 Truy vết cho workstream mới

Không nhân bản ma trận FR (plan §3, `fr_matrix.py --check`). Chỉ thêm:

| Workstream | Gắn với | Ghi chú |
|---|---|---|
| DEP-01…04 | ADR-P09/P10, NFR-12 (D-098), L0B-4/L0B-10 | DEP-01/02 là phần L0B-10 |
| PAY-01…03 | Yêu cầu FR-PAY-01, FR-PAY-07 (sửa qua CR-005), BA-05, C-4 | FR mới đề xuất: "thanh toán QR có xác nhận tự động" |
| MOB-01…02 | ADR-P08, D-115, NFR-13, yêu cầu quét QR | |
| UXE-01 | Tiêu chí thành công (bổ sung SC khi áp CR-005) | |
| REL-01…03 | NFR-07 (sửa qua CR-005), DEMO-01…09 | |

### C.9 Kế hoạch nén 4 tuần (sau D-116: bảo vệ ≈ 05/12/2026, không cắt FR)

**Rủi ro (FACT từ số liệu):** còn ~130 điểm / 4 tuần = **~33 điểm/tuần**, gấp 2–3 lần ước lượng §C.2. Chỉ khả thi khi chạy 3–4 làn song song
liên tục và giảm vòng duyệt. Không cắt FR theo yêu cầu; nếu cuối tuần 2 S08 chưa merge thì người dùng phải chọn: trễ hay cắt theo §13.

| Tuần | Làn A: Claude, critical path | Làn B: Codex, FE/seed/E2E | Làn C/D: session Claude phụ, worktree riêng | Mốc |
|---|---|---|---|---|
| T1 (05–11/11) | DEP-01, DEP-02 (staging online); CR-004; L0B-4 | merge #84, #85; S01-4; L0B-8 QR | S02, S03, S04 (theo ranh giới module) | **M0** online |
| T2 (12–18/11) | S05 → S06 → S07 (opus review tiền) | FE cho S02–S07 | S09, S10, S11, S12 | **M1** thu phí end-to-end (mock) |
| T3 (19–25/11) | S08, S13; PAY-01/02 sandbox (nếu duyệt DR-06…09) | FE S08–S13; E2E hành trình xuyên vai | S14–S20 | **M2** nghiệm thu đợt 1 trên staging |
| T4 (26/11–02/12) | hardening, ASVS, diễn tập khôi phục, prod deploy, PAY-03 Live demo | sửa lỗi UX, MOB-01 TWA | UXE-01 nhanh (5 người), REL tài liệu và kịch bản bảo vệ | **M5** RC, đóng băng 02/12 |

**Điều kiện tăng tốc (cần người dùng):** (1) gỡ D-002 một lần cho S02…S20 theo plan đã duyệt, brief do Claude viết ngắn, không chờ duyệt từng
lát (ASK nghiệp vụ/bảo mật vẫn dừng); (2) Codex chạy liên tục theo queue; (3) opus chỉ review lát tiền, auth, PAY, DEP; lát khác Sonnet review;
(4) người dùng kiểm thiết bị thật ở M0, M2 và M5.

## D. One-Time Decision Package

**Trạng thái (02/12/2026):** DR-01…DR-05 duyệt ở D-116; DR-06…DR-08 ở D-123 (SePay sau đó hoãn, D-136 Q4); còn lại theo bảng "Trạng thái 02/12" ngay dưới bảng chính. **Còn chờ người dùng: DR-09, DR-16.**

Các mục đã APPROVED không hỏi lại. "Blocker" = chặn workstream nêu trong cột Impact. Hạn = mốc cần quyết.

| Id | Cần chốt | Phương án | Khuyến nghị | Impact | Blocker? | Hạn |
|---|---|---|---|---|---|---|
| DR-01 | Khung sản phẩm | (a) giữ prototype; (b) **"production-grade engineering, triển khai online, dữ liệu tổng hợp, sẵn sàng pilot"**; (c) vận hành thật với cư dân thật | (b): mở CR-005 sửa srs:15, C-2, NFR-07, ghi chọn nhánh VPS của ADR-P09. (c) kéo theo PII thật, mâu thuẫn D-022 và luật dữ liệu cá nhân | Scope +, tài liệu: 1 CR | Có (PAY, UXE, REL) | Trước DEP-02 |
| DR-02 | Hạn bảo vệ; giờ/tuần mỗi người | Ngày cụ thể | Cho ngày + số giờ để chốt lịch và đường cắt | Lịch, cắt lát | Có (lập lịch) | Ngay |
| DR-03 | Nơi host + trần ngân sách/tháng | §C.4 phương án 1/2/3 | Phương án 2, một VPS 2 vCPU/4 GB, trần ~US$25/tháng | Chi phí, kiến trúc | Có (DEP) | Ngay |
| DR-04 | Tên miền | Mua mới / dùng sẵn | Mua một domain, trỏ DNS về Cloudflare (người dùng mua và giữ tài khoản) | Chi phí nhỏ | Có (DEP-03, TWA) | Trước DEP-03 |
| DR-05 | Đồng ý L0B-10 + DEP | Dockerfile, build image, GHCR, workflow deploy thủ công qua SSH, rollback theo tag | Đồng ý; không auto-deploy prod; deploy bằng `workflow_dispatch` (environment reviewers trên repo private có thể cần gói trả phí: chưa kiểm) | Bảo mật CI | Có (DEP) | Ngay |
| DR-06 | Thanh toán thật vào phạm vi | (a) chỉ mock; (b) **sandbox + demo Live có kiểm soát**; (c) Live cho người dùng thật | (b), qua CR-005; Live chỉ bật sau khi kiểm pháp lý và người dùng duyệt riêng | Scope +8 điểm, bảo mật | Có (PAY) | Trước PAY-01 (sau S07-3) |
| DR-07 | Nhà cung cấp | SePay / Casso / VNPAY | SePay (tài liệu webhook và sandbox đã kiểm); VNPAY loại vì cần hợp đồng merchant | | Có (PAY-01) | Cùng DR-06 |
| DR-08 | Quy tắc ghi thu tự động | (a) **tự ghi khi khớp đúng, lệch vào hàng ngoại lệ**; (b) mọi giao dịch chờ Kế toán xác nhận | (a): actor hệ thống, có audit, đảo được theo D-081; ghi thu tay FR-PAY-01 giữ nguyên | Nghiệp vụ tiền | Có (PAY-02) | Cùng DR-06 |
| DR-09 | Gói mới cho QR thanh toán | Thư viện mã hóa QR (gói npm) / ảnh `img.vietqr.io` | Một gói mã hóa QR nhỏ, phiên bản pin (chọn khi viết brief PAY-01) | Gói, quyền riêng tư | Có (PAY-01) | Cùng DR-06 |
| DR-10 | Android | TWA / Capacitor `server.url` / Capacitor bundled | TWA sau M2 (D-115 giữ, chỉ chọn nhánh) | Effort ~2 điểm | Không | Trước MOB-01 |
| DR-11 | iOS | PWA / native | Chỉ PWA; ghi vào mục hạn chế | | Không | M2 |
| DR-12 | Web Push | Giữ NOT APPROVED / spike sau M0 | Giữ chưa duyệt; xem lại sau M2 nếu còn thời gian | Scope, gói | Không | M2 |
| DR-13 | Đánh giá UX | 5–8 người thử, kịch bản tác vụ, tỉ lệ hoàn thành, thời gian, SUS; phiếu đồng ý; tài khoản giả, không lưu PII | Đồng ý | +4 điểm | Không | Trước M4 |
| DR-14 | Giám sát | Tối giản / Prometheus+Grafana | Tối giản: `/health` `/ready`, uptime monitor ngoài, log pino xoay vòng, cảnh báo qua email | | Không | DEP-04 |
| DR-15 | Môi trường | 1 VPS chạy `staging` + `prod` / 2 VPS | 1 VPS, 2 Compose project, DB riêng | Chi phí | Không | DEP-02 |
| DR-16 | Kho backup ngoài máy | R2 / Backblaze / máy nhóm | Kho đối tượng ngoài máy, mã hóa trước khi đẩy (giá chưa kiểm) | NFR-12 | Không | DEP-04 |
| DR-17 | Các mục đang chờ | CR-C (422), CR-L (`ticket.close`), U1, DN-1…DN-4, AQ-08/AQ-12/SEC-10/DM-09 | Duyệt theo mặc định đã đề xuất trong từng tài liệu | Theo lát | Không (đến lát tương ứng) | Trước lát dùng |
| DR-18 | Plan rev.2 | Thêm §C vào plan (workstream, mốc, lịch) | Duyệt sau DR-01…05 | | Có (theo dõi tiến độ) | Sau DR-01…05 |

**Trạng thái 02/12 (DR-09…DR-18):**

| Mục | Trạng thái | Nguồn |
|---|---|---|
| Mục DR-09 | **Chờ người dùng** (đi cùng SePay đã hoãn) | D-136 Q4, D-158 |
| Mục DR-10 | Không làm TWA trước bảo vệ | D-158 |
| Mục DR-11 | Chỉ PWA | D-158 |
| Mục DR-12 | Đã bị thay: Web Push được duyệt | D-135, D-158 |
| Mục DR-13 | Buổi thử SUS chưa làm, ghi vào hạn chế | D-136 Q11, D-156 |
| Mục DR-14 | Giám sát tối giản | D-158 |
| Mục DR-15 | Một VPS, hai Compose project (đã nằm trong quyết định host) | D-116 |
| Mục DR-16 | **Chờ người dùng** (chi phí kho backup); D-136 Q8 đã nêu sao lưu kéo về máy nhóm có mã hóa | D-136, D-158 |
| Mục DR-17 | CR-L: CR-009. CR-C, U1, DN-1…DN-3, SEC-10: mã khớp, đã ghi (chữ 422 và data-model §6A chưa sửa). DN-4 không phát sinh; AQ-08 chốt ở D-124/D-134; AQ-12 ở D-127. DM-09/SEC-09: giữ mã, sửa tài liệu (Kế toán/Thủ quỹ phạm vi tòa thấy và gán hàng chờ của tòa mình; `global` thấy mọi tòa) | D-159, D-160, D-161 |
| Mục DR-18 | Được lịch nước rút thay | D-137, D-158 |

**Bạn cần cung cấp (ngoài chat, không gửi khóa qua chat):** tài khoản nhà cung cấp VPS, domain, Cloudflare, SePay do bạn tạo và giữ;
secret nhập trực tiếp vào GitHub Environments/VPS. Claude chỉ viết cấu hình và tài liệu hướng dẫn.

## E. Immediate Coding Plan

| Task | Mục tiêu | Tệp/module | Agent | Phụ thuộc | DoD và kiểm thử | Cần duyệt mới? |
|---|---|---|---|---|---|---|
| T08-L0B-7 (#84) | Merge PWA shell + banner offline | `apps/web` (manifest, SW) | Codex tác giả, Claude review | — | CI xanh; SW không cache `/api/*`; cài được ở Chrome desktop | Không |
| T08-L0B-13 (#85) | Merge nền Playwright E2E | `tests/e2e`, CI | Codex, Claude review | — | E2E đăng nhập và quản trị tài khoản chạy trong CI | Không |
| CR-004 | Buộc đổi mật khẩu lần đầu (D-107) | `apps/api/src/auth`, `apps/web/features/auth` | Claude (Sonnet) + opus review | — | Test API + authz + E2E; audit sự kiện | Không |
| T08-L0B-4 | Backup/restore `pg_dump` + thư mục tệp, kiểm sha256 | `ops/backup`, scripts | Claude (Sonnet) | — | Restore vào DB tạm thành công, có biên bản; tái dùng cho VPS | Không |
| T08-S01-4 | Màn hình RES làn B | `apps/web/features/res` | Codex | S01-3 (xong) | Test component + E2E; đạt checklist D-114 §8 | Không |
| DEP-01 (PROPOSAL) | Dockerfile api/web (multi-stage, non-root), build và push GHCR theo tag | `apps/*/Dockerfile`, `.github/workflows/release.yml` | Claude | DR-05 | Image chạy với `compose.prod.yaml` cục bộ; quét secret sạch | Có |
| DEP-02 (PROPOSAL) | VPS staging: hardening, Caddy cùng origin, Cloudflare Full strict, deploy `workflow_dispatch`, `migrate` trước `up`, rollback theo tag | `ops/deploy/`, `compose.prod.yaml`, runbook | Claude + opus review bảo mật | DR-03/04/05, DEP-01 | URL HTTPS chạy; deploy và rollback thử thành công; `/ready` xanh | Có |

**Thứ tự đề xuất:** ngay bây giờ chạy #84, #85 → CR-004 → L0B-4 (song song Codex làm S01-4). Sau khi duyệt DR-01…05 thì làm DEP-01 → DEP-02
để đạt M0 trước khi vào S05.

## F. Next Action

- **Plan có cần sửa?** Có, nhưng **cộng thêm, không sửa phần đã duyệt**: plan rev.2 thêm workstream DEP/PAY-LIVE/MOB/UXE/REL, mốc M0–M5,
  lịch theo DR-02; sửa lệch Node (AUTO). SRS và ADR chỉ đổi qua **CR-005** sau DR-01/DR-06.
- **Blocker cho Phase 0?** Không với phần đã duyệt (L0B, CR-004, S01-4). DEP bị chặn bởi DR-03, DR-04, DR-05.
- **Sau khi bạn duyệt Decision Package:** Claude viết CR-005 + plan rev.2 (một PR) và brief DEP, rồi làm **DEP-01** ngay.

## Checkpoint

- **Đã làm:** audit plan, SRS, mã nguồn, decision log; nghiên cứu SePay/VietQR/VNPAY/hosting/Capacitor (05/11/2026); lập review này.
- **Quyết định:** không có (mọi mục là PROPOSAL).
- **Câu hỏi mở:** DR-01…DR-18; pháp lý tài khoản cá nhân nhận tiền (chưa kiểm trên vbpl.vn); giá SePay, VPS Việt Nam, kho backup.
- **Bước tiếp:** người dùng trả lời DR-01…DR-05 (và DR-06…09 nếu muốn PAY-LIVE) → CR-005 + plan rev.2 → DEP-01.
