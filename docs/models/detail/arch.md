# Sơ đồ kiến trúc: component và deployment (DIAG-C, mô tả hiện trạng)

Vẽ theo mã, `ops/` và workflow trên `main` ngày 05/12/2026. Phụ thuộc module lấy từ lệnh `import` thật trong
`apps/api/src`; quy tắc lớp ở `scripts/deps/modules.cjs`, kiểm bằng `npm run deps:check` (đạt ngày 05/12: 352 module,
1666 phụ thuộc, không truy cập bảng chéo module). Nguồn PlantUML: `docs/models/puml/detail/arch/`; ảnh PNG cùng tên ở
`docs/diagrams/detail/png/`. Sơ đồ không ghi IP, tên miền, secret hay tài khoản. Các hình AR-01…AR-08 giữ nguyên.

## 1. Component

### 1.1. Tổng thể

![Component tổng thể](../../diagrams/detail/svg/arch-component.svg)

Trình duyệt chạy giao diện React theo vai trò và gọi một API REST cùng origin; API NestJS là một tiến trình, gồm cả
job worker và scheduler; dữ liệu nằm trong một PostgreSQL và một volume tệp.

### 1.2. Phụ thuộc giữa các module

![Phụ thuộc module](../../diagrams/detail/svg/arch-component-modules.svg)

Module chỉ import xuống lớp thấp hơn qua `index.ts`; hai cạnh ngang được phép là `mnt → tkt` và `ntf → res`.

| Module (lớp) | Phụ trách | Nhóm bảng DBML |
|---|---|---|
| `platform` (L0) | giao dịch, audit, phê duyệt, idempotency, job, event bus, retention | platform |
| `auth` (L1) | tài khoản, phiên, Policy | iam |
| `files` (L1) | tệp và đính kèm | files |
| `res`, `cfg`, `ntf` (L2) | cư trú và xe; cấu hình; thông báo và Web Push | space, people, vehicle; config; notify |
| `mtr`, `pay`, `tkt`, `mnt`, `qr`, `amn` (L3) | chỉ số; thu tiền; phản ánh; bảo trì; ra vào; tiện ích | metering, payment, ticket, maintenance, access, amenity |
| `fee` (L4) | đợt phí và thông báo phí | fee |
| `ai`, `ops` (L5) | AI cục bộ; báo cáo và nhật ký | ai; (đọc view báo cáo) |

Chiều phụ thuộc ngược được đảo ở composition root (`apps/api/src/app.module.ts` và các adapter cạnh nó), nên module lớp
thấp không import lớp cao:

| Cổng (bên khai báo) | Bên hiện thực hoặc cấp | Nơi nối |
|---|---|---|
| `FileScopePort` (files) | dùng `PolicyPort` của auth | `files-scope.ts` |
| `BqtSwitch` (platform) | `ConfigReader` của cfg | `approval-config.ts` |
| `OcrGate` (mtr) | `AiRunGate` của ai/control | `ocr-gate.ts` |
| `BookingPeriodSource`, `PeriodCloseStore` (pay) | bộ đọc và đóng kỳ của mtr | `pay-period.ts` |
| `VehicleLimitSource` (res/vehicle) | cfg | `vehicle-limit.ts` |
| `ResidencyReader` (auth) | `PgResidencyReader` của res/people | `app.module.ts` |
| `DebtSummaryReader` (platform) | `PgDebtSummaryReader` của pay; amn dùng | module pay |
| `LocalAiProvider` (ai/gateway) | `A1LocalAi` (ai/a1), `LocalFaq` (ai/kb) | `app.module.ts`, module kb |

Giao tiếp không qua import: sự kiện `ResidencyEnded` do res/people phát qua event bus trong giao dịch; các module đăng ký
vào registry của files, pay (`NoticeFactsRegistry`, fee đăng ký) và retention.

### 1.3. Nhóm AI

![Component AI](../../diagrams/detail/svg/arch-component-ai.svg)

Mọi lượt chạy AI đi qua cờ và kill switch của `ai/control`; chỉ có bộ xử lý cục bộ.

## 2. Deployment

### 2.1. Môi trường online

![Deployment](../../diagrams/detail/svg/arch-deploy.svg)

Một VPS chạy ba Compose project: edge Caddy là cổng host 443 duy nhất của Docker; `sa-prod` và `sa-staging` cùng một
tệp compose, mỗi stack có DB, volume và mạng edge riêng. Cổng SSH dành cho deploy nằm ngoài hình này (xem 2.2).

### 2.2. Phát hành

![Phát hành](../../diagrams/detail/svg/arch-deploy-cd.svg)

Image build trên GitHub Actions, đẩy lên GHCR theo tag `sha-<12>`; deploy chạy tay từ `main`, VPS không tự build.

### 2.3. Sao lưu và khôi phục

![Sao lưu](../../diagrams/detail/svg/arch-deploy-backup.svg)

Sao lưu hằng ngày bằng timer systemd và ngay trước deploy prod; bản ngoài VPS chép tay.

## 3. Truy vết

| Hình | Căn cứ | Mã hoặc cấu hình |
|---|---|---|
| Hình `arch-component*` | ADR-P01, ADR-P02, ADR-P07, D-022, D-050, D-135 | `apps/api/src`, `apps/web/src`, `scripts/deps/modules.cjs` |
| Hình `arch-deploy` | ADR-P09, D-116, CR-005 | `ops/deploy/compose.app.yaml`, `ops/deploy/edge/`, `Dockerfile` |
| Hình `arch-deploy-cd` | ADR-P11, D-141 | `.github/workflows/{ci,e2e,images,deploy}.yml`, `ops/deploy/deploy.sh` |
| Hình `arch-deploy-backup` | D-098 | `ops/backup/` |

## 4. Lệch so với ADR và tài liệu (hình vẽ theo mã)

1. ADR-P01 ghi worker "cùng image, lệnh khởi động khác"; mã chạy `JobWorker` và `JobScheduler` trong tiến trình `api`
   (`apps/api/src/main.ts`), compose không có service worker.
2. ADR-P09 vẫn ghi baseline là máy của nhóm, VPS tùy chọn; hiện trạng là VPS sau Cloudflare (D-116). CR-005 ghi rõ
   không sửa ADR.
3. D-122 duyệt Gemini làm LLM ngoài tùy chọn (mặc định tắt); mã chưa có adapter, cờ `external_llm` chỉ nhận `L0`.
4. ADR-P05 mô tả IoT ingest và simulator; không có module `sim` (S20 đã cắt, D-117).
5. ADR-P08 nêu quét QR bằng thư viện JS; mã chỉ dùng `BarcodeDetector` của trình duyệt, máy không hỗ trợ thì nhập mã
   tay (FR-QR-03). `zxing-wasm` chưa thêm (chờ PoC-6), dù chú thích CSP trong `ops/deploy/Caddyfile.app` có nhắc.
6. `ops/deploy/README.md` §0 vẫn ghi "chưa chạy thử" VPS thật; `docs/plan/STATE.md` ghi đã deploy staging và prod ngày
   05/12.

## 5. Checkpoint

- Xong: 6 hình (3 component, 3 deployment), render SVG và PNG bằng PlantUML 1.2026.9, soát ảnh.
- Quyết định: không đổi ADR; các điểm ở §4 là ghi nhận hiện trạng.
- Mở: có cập nhật ADR-P01, P05, P08, P09 và README deploy theo hiện trạng hay không (PROPOSAL: một PR docs sau phản biện
  hoặc nêu miệng khi trình bày).
- Tiếp: gộp vào PR sơ đồ DIAG-C để coordinator merge.
