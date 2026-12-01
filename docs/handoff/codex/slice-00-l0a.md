# Slice 00 — `L0A`: nền tối thiểu để bắt đầu an toàn (TASK-009)

**Trạng thái:** APPROVED 30/10/2026 (D-089): người dùng duyệt brief, danh sách gói mục 4.1–4.4 và mặc định Q1–Q4.
Thành viên (D-090): A = Trương Vỹ Hào, B = Nguyễn Nhật Minh Quang.
**Căn cứ:**
- `docs/plan/implementation-plan-v0.1.md` (Gate 4 APPROVED, D-085): §5.1, §5.3, §5.4, §7, §8.4, §9, §10.
- D-086 và D-088: gỡ D-002 cho `T08-L0A-1…15`.
- D-087: đồng ý dùng Compose và GitHub Actions.
- `AGENTS.md` § Active constraints.

**Người đọc:** agent implement (mặc định Codex) và người review (mặc định Claude), cùng Task Owner A/B.
Agent chỉ đọc những tài liệu nêu trong brief, không cần đọc `research/`.

## 1. Mục tiêu lát

Lát này dựng nền dùng chung mà mọi lát nghiệp vụ `S01…S20` cần:
- khung monorepo, Compose và CI;
- migration và vai DB;
- nền L0 và hàng đợi;
- xác thực, Policy và approval;
- validation, OpenAPI và client FE;
- module FILE, khung FE, nền giao diện, seed nền.

Lát cũng chạy các PoC-1…4, PoC-7 và phần build của PoC-5 để chấp nhận hoặc thay các lựa chọn kỹ thuật có điều kiện (D-080, D-084).

| Phạm vi | Có trong `L0A` | Không có (ở lát khác) |
|---|---|---|
| Yêu cầu chính | FR-AUTH-01/02/04/06 (phần nền), FR-AUTH-05 (kiểm chứng NT-D4 khi có action), FR-AUD-01/02 (nền audit), NFR-01/02/03/05 (phần nền) | Quản trị tài khoản FR-AUTH-07 (`L0B-1`); lập lịch, rate limit, backup, retention, Kill Switch, PWA, QR (`L0B`) |
| Bảng nghiệp vụ | Chỉ bảng nền: vai DB, `audit_log`, `idempotency_key`, `user_account`, `auth_session`, `role_assignment`, `approval_request`, `file_object`, bảng hàng đợi, mốc `project`/`building` (DN-2). Tên đúng theo DBML | Bảng của RES, CFG, MTR, FEE, PAY… (từ `S01`) |
| Phát hành | — | Dockerfile, image, workflow phát hành (`L0B-10`, cần đồng ý riêng) |

## 2. Tài liệu cần đọc (chỉ các mục nêu)

| Tài liệu | Mục | Dùng cho task |
|---|---|---|
| `docs/architecture/architecture-decision-v0.1.md` | §6 (ADR-P01…P15) | tất cả |
| `docs/design/data-model-v0.1.md` | §5.5 (idempotency), §6/§6A (module DAG, cơ chế A/B/C, luật CI), §7 (vai DB, GRANT), §10, §12.1 | L0A-2, -3, -4, -12 |
| `docs/design/dbml/*.dbml` | bảng nền liệt kê ở mục 1 | L0A-2…-9 |
| `docs/design/security-design-v0.1.md` | §3–§6, §8–§10, §12, §14 (NT-A, B7, D, E1/E3, F, J), §16.1 | L0A-5, -6, -7, -9, -14 |
| `docs/design/permission-matrix.json` | toàn bộ (chỉ đọc) | L0A-6, -14 |
| `docs/requirements/srs-v0.1.md` | §3 ma trận quyền; AC của FR nêu ở mục 1 | L0A-5, -6, -14 |
| `docs/design/api-contract-v0.1.md` | §2, §3 (định dạng lỗi), §5, §7, §8.1, §8.15–§8.17, §10.1 | L0A-3, -5, -8, -9 |
| `docs/design/sequence-detailed-v0.1.md` | §2 (bất biến), §3 (hàng đợi, SQ-1) | L0A-3, -4 |
| `docs/design/ui-flows-v0.1.md` | §1–§3, §5 | L0A-10, -15 |
| `docs/design/gate3-closure-v0.1.md` | §3 (sáu lựa chọn có điều kiện) | L0A-2, -4, -6, -8, -10, -13 |
| `docs/analysis/success-criteria-v0.1.md` | §7 (DS-1) | L0A-11 |

## 3. Quy ước chung (PROPOSAL, chốt khi người dùng duyệt brief)

### 3.1. Cấu trúc repo

Dùng npm workspaces có sẵn trong npm, nên không cần cài thêm trình quản lý gói như pnpm hay yarn.

| Đường dẫn | Nội dung | Chủ (plan §8.4) |
|---|---|---|
| `package.json`, `package-lock.json`, `.nvmrc`, `tsconfig.base.json`, `eslint.config.mjs`, `.prettierrc` | gốc workspace và cấu hình chung | A |
| `apps/api/` | NestJS; `src/platform/` (L0), `src/auth/`, `src/files/`, `src/modules/<module>/` (lát sau) | A (lõi); B (`files`) |
| `apps/web/` | React + Vite + Tailwind; `src/app/` (shell), `src/ui/` (component dùng chung), `src/api/` (client sinh tự động), `src/features/<module>/` (lát sau) | B |
| `db/migrations/` | migration SQL-first; tên `<UTC yyyymmddHHMMss>_<module>_<mô-tả>.sql` | A |
| `db/roles/` | script tạo vai `sa_owner`, `sa_app`, `sa_retention`, `sa_report`, `sa_backup` | A |
| `db/seed/` | seed nền và reset; dữ liệu tổng hợp (D-022) | B |
| `tests/authz/` | fixture kỳ vọng NT-A (`L0A-14`) và harness (`L0A-6`) | B (fixture), A (harness) |
| `compose.yaml`, `.env.example` | Compose cho dev; chỉ có tệp biến mẫu, không có `.env` thật | A |
| `.github/workflows/ci.yml` | CI (`L0A-12`) | A |
| `docs/poc/poc-results-v0.1.md` | kết quả PoC (`L0A-13`) | A |

### 3.2. Runtime và lệnh

- **Node ≥ 22.22.2 (dòng 22 LTS), ghi trong `.nvmrc` và `engines`.**
  - FACT (máy người dùng, 30/10/2026): Node 22.18.0, npm 10.9.3, Docker 27.1.1. Vì vậy **cần nâng Node** trước `L0A-1`.
  - Lý do: theo registry npm (30/10/2026), `react-router` 8.4.0 cần Node ≥ 22.22.0 và `jsdom` 30.1.3 cần ^22.22.2.
- **PostgreSQL 17** chạy qua Compose. CI dùng service container `postgres:17`.
- Lệnh gốc mà `L0A-1` phải tạo. Các task sau giữ nguyên tên lệnh:

| Lệnh | Làm gì |
|---|---|
| `npm ci` | cài đúng theo lockfile |
| `docker compose up -d db` / `docker compose up` | chỉ chạy DB / chạy DB + api + web |
| `npm run lint` · `npm run typecheck` · `npm run format:check` | ESLint · `tsc --noEmit` mọi workspace · Prettier |
| `npm test` | unit + tích hợp; test tích hợp cần `DATABASE_URL` trỏ tới PG thật |
| `npm run db:migrate` · `npm run db:reset` | migration xuôi bằng `sa_owner` · xóa DB dev, migrate, seed (tất định) |
| `npm run seed` | seed nền |
| `npm run deps:check` | luật phụ thuộc module (từ `L0A-3`) |
| `npm run openapi` · `npm run api:client` | sinh `openapi.json` · sinh client FE có kiểu (từ `L0A-8`) |
| `npm run test:authz` | harness NT-A (từ `L0A-6`) |
| `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1` | doc lint, decision-log, quét secret (đã có) |

- **Compose:** dịch vụ `api` và `web` dùng image `node` chính thức, gắn mã nguồn bằng bind mount và chạy lệnh dev.
  Không viết Dockerfile vì Dockerfile thuộc `L0B-10` và cần đồng ý riêng.
- **Cấu hình:**
  - qua biến môi trường;
  - `.env.example` chỉ chứa giá trị giả;
  - mật khẩu vai DB dev được sinh khi `db:reset` hoặc lấy từ biến môi trường, không commit.

### 3.3. Nhánh, commit, PR

- Mỗi task dùng một worktree và một nhánh `codex/l0a-<n>-<chủ-đề>`, ví dụ `codex/l0a-1-skeleton`.
- Commit theo `type(scope): ...`.
- PR theo `.github/pull_request_template.md`, đủ mọi mục, kể cả "Tried and dropped" và "Constraint delta".
- Claude review trong worktree riêng, ghi kết quả vào `docs/reviews/claude-l0a-<n>.md` (ghi nhánh và SHA). Người dùng merge.
- Theo plan §8.4:
  - chỉ một PR có migration ở trạng thái sẵn sàng merge tại một thời điểm;
  - không sửa migration đã merge;
  - `L0A-8` không chạy song song với PR khác đụng khởi động `apps/api`.

## 4. Danh sách gói xin đồng ý (ASK — người dùng duyệt trước `L0A-1`)

**Quy tắc ghim (PROPOSAL):**
- Ghim phiên bản chính xác, không dùng `^` hay `~`.
- Commit `package-lock.json`. CI chạy `npm ci`.
- Chỉ chọn bản phát hành ít nhất 14 ngày trước ngày duyệt. Mốc ở đây là ≤ 16/10/2026.
- Nguồn: FACT tra registry npm ngày 30/10/2026 (phiên bản, ngày phát hành, giấy phép, `engines`, `peerDependencies`).

Agent **không cài gói ngoài danh sách**, kể cả gói phụ trợ nhỏ.
- Cần gói khác thì dừng, ghi lý do, và xin thêm ở PR hoặc trong chat.
- Đổi bản vá trong cùng dòng (ví dụ 12.1.3 → 12.1.5) cũng ghi vào PR.

### 4.1. Backend (`apps/api`)

| Gói | Bản ghim | Ngày | Giấy phép | Dùng cho | Task / PoC |
|---|---|---|---|---|---|
| `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express`, `@nestjs/testing` | 12.1.3 | 12/10/2026 | MIT | khung NestJS (ADR-P02) | L0A-1 |
| `@nestjs/cli` (dev) | 12.0.8 | 28/09/2026 | MIT | build/dev | L0A-1 |
| `reflect-metadata` | 0.2.2 | 29/03/2024 | Apache-2.0 | yêu cầu của NestJS | L0A-1 |
| `rxjs` | 7.8.2 | 22/02/2025 | Apache-2.0 | yêu cầu của NestJS | L0A-1 |
| `pg` + `@types/pg` (dev) | 8.23.1 / 8.23.1 | 30/09/2026 / 17/08/2026 | MIT | driver PostgreSQL | L0A-2, PoC-1 |
| `kysely` | 0.29.6 | 16/09/2026 | MIT | lớp truy vấn có kiểu mỏng | L0A-2, PoC-1 |
| `kysely-codegen` (dev) | 0.20.0 | 16/02/2026 | MIT | sinh kiểu từ lược đồ DB | L0A-2, PoC-1 |
| `node-pg-migrate` | 9.0.0 | 17/07/2026 | MIT | chạy migration SQL-first có phiên bản (peer `pg` < 9 khớp) | L0A-2, PoC-1 |
| `pg-boss` | 12.38.0 | 13/10/2026 | MIT | hàng đợi sau `JobQueuePort` (chỉ trong PoC-2 đến khi đạt) | L0A-4, PoC-2 |
| `argon2` | 0.45.1 | 21/07/2026 | MIT | băm mật khẩu argon2id (PROPOSAL; gói native có bản dựng sẵn) | L0A-5, PoC-3 |
| `class-validator` | 0.15.1 | 26/02/2026 | MIT | kiểm tra đầu vào | L0A-8, PoC-4 |
| `class-transformer` | 0.5.1 | 22/11/2021 | MIT | chuyển DTO (bản cuối từ 2021: rủi ro bảo trì, ghi vào PoC-4) | L0A-8, PoC-4 |
| `@nestjs/swagger` | 12.0.2 | 23/09/2026 | MIT | sinh OpenAPI | L0A-8, PoC-4 |
| `nestjs-pino` + `pino` + `pino-http` | 5.3.1 / 10.4.0 / 11.0.0 | 02/10/2026 / 02/10/2026 / 04/10/2025 | MIT | log có cấu trúc kèm request id, che PII | L0A-1, L0A-3 |
| `helmet` | 8.3.0 | 12/07/2026 | MIT | header bảo mật cơ bản | L0A-5 |
| `cookie-parser` + `@types/cookie-parser` (dev) | 1.4.7 / 1.4.10 | 08/10/2024 / 24/10/2025 | MIT | đọc cookie phiên `__Host-` | L0A-5 |
| `supertest` + `@types/supertest` (dev) | 7.3.1 / 7.2.1 | 02/10/2026 / 14/07/2026 | MIT | test tích hợp HTTP | L0A-1…9 |
| `unplugin-swc` + `@swc/core` (dev) | 2.0.0 / 1.16.18 | 21/09/2026 / 11/10/2026 | MIT / Apache-2.0 | cho Vitest biên dịch decorator NestJS (esbuild không phát `emitDecoratorMetadata`) | L0A-1 |

Không cần gói cho phiên, CSRF và Policy: ba phần này tự lắp theo PoC-3 và security §6.
Vì vậy brief không xin `express-session`, `csrf-csrf` hay `@nestjs/authentication`.

### 4.2. Frontend (`apps/web`)

| Gói | Bản ghim | Ngày | Giấy phép | Dùng cho | Task / PoC |
|---|---|---|---|---|---|
| `react`, `react-dom` | 19.3.1 | 14/10/2026 | MIT | UI (ADR-P01) | L0A-10 |
| `@types/react`, `@types/react-dom` (dev) | 19.3.0 | 09/09/2026 | MIT | kiểu | L0A-10 |
| `react-router` | 8.4.0 | 15/09/2026 | MIT | điều hướng, shell theo vai trò (cần Node ≥ 22.22) | L0A-10 |
| `vite` (dev) | 8.3.4 | 08/10/2026 | MIT | build (PoC-5) | L0A-1, L0A-10 |
| `@vitejs/plugin-react` (dev) | 6.1.2 | 05/10/2026 | MIT | build React | L0A-1, PoC-5 |
| `tailwindcss` + `@tailwindcss/vite` (dev) | 4.3.3 | 16/07/2026 | MIT | CSS (ADR-P01) | L0A-1, L0A-15 |
| `openapi-typescript` (dev) + `openapi-fetch` | 7.13.0 / 0.17.0 | 11/02/2026 | MIT | sinh kiểu và client có kiểu từ `openapi.json` | L0A-8, L0A-10 |
| `jsdom` + `@testing-library/react` + `@testing-library/dom` (dev) | 30.1.3 / 16.3.3 / 10.4.2 | 15/10/2026 / 27/08/2026 / 13/09/2026 | MIT | test component | L0A-10, L0A-15 |

### 4.3. Công cụ chung (dev, gốc repo)

| Gói | Bản ghim | Ngày | Giấy phép | Dùng cho |
|---|---|---|---|---|
| `typescript` | **6.0.3** | 16/04/2026 | Apache-2.0 | kiểu. **Không dùng 7.x**: `typescript-eslint` có peer `<6.1.0` và `@nestjs/swagger` có peer `^5.5 \|\| ^6` (FACT, registry 30/10/2026) |
| `@types/node` | 22.20.5 | (dòng 22) | MIT | khớp runtime Node 22 |
| `vitest` | 5.0.5 | 15/10/2026 | MIT | test runner chung cho api và web |
| `eslint` + `typescript-eslint` | 10.12.0 / 8.71.2 | 02/10/2026 / 12/10/2026 | MIT | lint |
| `prettier` | 3.9.10 | 10/10/2026 | MIT | định dạng |
| `dependency-cruiser` | 18.6.0 | 11/10/2026 | MIT | luật phụ thuộc module (data-model §6A, PoC-7) |

### 4.4. Ngoài npm

| Hạng mục | Đề xuất | Ghi chú |
|---|---|---|
| Image Docker | `postgres:17` và `node:22` (biến thể `bookworm-slim`). Lúc cài, ghim theo minor hoặc digest và ghi vào PR | chỉ dùng trong Compose và CI, không build image |
| GitHub Actions | `actions/checkout` v7.0.1 (20/07/2026), `actions/setup-node` v7.1.0 (08/10/2026); ghim theo SHA commit của tag | repo private: hạn mức phút miễn phí UNKNOWN (AS-06); nếu không dùng được thì chạy CI cục bộ và ghi bằng chứng vào PR |

### 4.5. Không xin ở đợt này (xin khi tới task tương ứng)

| Gói / công cụ | Khi nào | Lý do |
|---|---|---|
| `@playwright/test` (1.64.1, Apache-2.0) và trình duyệt của nó | `L0B-13` (E2E DEMO) | E2E chạy lại được trong CI. Playwright MCP chỉ là công cụ tùy chọn để agent thăm dò, không thay test trong CI |
| `vite-plugin-pwa` | `L0B-7` | PWA không thuộc `L0A` |
| `zxing-wasm` | `L0B-8` (PoC-6) | QR không thuộc `L0A` |
| Dự phòng PoC: `zod` (PoC-4), `bcrypt` (PoC-3; nên ưu tiên `node:crypto` scrypt vì không cần gói) | chỉ khi PoC tương ứng không đạt | cần đồng ý mới |
| `@testcontainers/postgresql`, Redis, ORM đầy đủ (Prisma/Drizzle/TypeORM) | không | Compose/CI đã có PG; Redis bị cấm (`AGENTS.md`); ORM đầy đủ chỉ xét khi PoC-1 cần |

## 5. Thứ tự và làn

Đồ thị phụ thuộc ở plan §5.4.
- **Làn A** (Thành viên A, một agent tuần tự): `L0A-1 → 12 → 2 → (3, 5) → 4 → 6 → 7 → 8 → 13`.
- **Làn B** chạy song song, mỗi task ở tệp riêng:
  - `L0A-14` sau `L0A-1`;
  - `L0A-9` và `L0A-11` sau `L0A-6`;
  - `L0A-10` sau `L0A-5` và `L0A-8`;
  - `L0A-15` sau `L0A-10`.
- Trên toàn dự án, tối đa 2 worktree implement cùng lúc (plan §8.4).

## 6. Từng task

Mọi task đều phải đạt điều kiện chung ở mục 7 và cổng merge PR ở plan §10.1.

**Lệnh kiểm tra chung:** `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `scripts/check.ps1`.
Kể từ `L0A-12`, cùng các lệnh này chạy trên CI và CI phải xanh.

**Chữ viết tắt trong bảng:**
- "Được sửa": các tệp trong phạm vi task. Tệp khác chỉ được đọc.
- "Dừng và hỏi": các tình huống ngoài điều kiện dừng chung ở mục 7.

### T08-L0A-1 — Khung monorepo, Compose, `/health`, `/ready`

| | |
|---|---|
| Mục tiêu | Có workspace gốc, `apps/api` (NestJS) và `apps/web` (Vite + React + Tailwind), `compose.yaml` với PG 17 + api + web, `/health` (sống) và `/ready` (DB kết nối được), log JSON không PII, lệnh ở 3.2 (chỗ chưa có nội dung để là stub chạy được) |
| Được sửa | các tệp gốc ở 3.1, `apps/api/**`, `apps/web/**`, `compose.yaml`, `.env.example`, `.gitignore` (thêm `node_modules`, `dist`, `.env`) |
| Nghiệm thu (test) | (1) `docker compose up` chạy được 3 dịch vụ trên máy người; (2) test tích hợp: `/ready` trả 200 khi DB sẵn và 503 khi DB dừng; `/health` luôn 200; (3) một test mẫu cho web; (4) log request có `request_id`, không có header `cookie`/`authorization`; (5) `.env` thật không được commit (`check.ps1` đạt) |
| Báo cáo thêm trong PR | môi trường của agent (Docker, Node, PG chạy được hay không: AS-05); nếu agent không chạy được Docker thì ghi rõ, test DB chạy ở máy người |
| Dừng và hỏi | `npm ci` cần gói ngoài mục 4; cần Dockerfile để Compose chạy |

### T08-L0A-12 — CI tối thiểu

| | |
|---|---|
| Mục tiêu | Workflow chạy trên PR và push `main`: `npm ci`, lint, typecheck, format check, test với service `postgres:17`, migration xuôi trên DB sạch (khi `L0A-2` có migration, bước này đã sẵn chỗ), `scripts/check.ps1` (runner Windows, hoặc job riêng gọi `pwsh`) |
| Được sửa | `.github/workflows/ci.yml`; script npm liên quan ở `package.json` |
| Nghiệm thu | CI xanh trên PR này; một commit thử làm lỗi lint/test thì CI đỏ (ghi link run trong PR rồi bỏ commit đó); action ghim theo SHA; không dùng secret |
| Sau đó | Thêm bước `deps:check` (cùng `L0A-3`) và `test:authz` (cùng `L0A-6`) trong PR của task đó |
| Dừng và hỏi | Actions không chạy được trên repo private (AS-06); cần secret |

### T08-L0A-2 — Migration SQL-first, vai DB, chỉ-thêm (PoC-1) · rủi ro cao, + opus

| | |
|---|---|
| Mục tiêu | Chạy migration bằng `node-pg-migrate` với tệp `.sql`; script tạo 5 vai DB và GRANT/REVOKE theo data-model §7; trigger chặn UPDATE/DELETE trên bảng chỉ-thêm (`audit_log`, và khung dùng lại được cho `ledger_entry`/`payment_txn` ở `S06`); bảng mốc `project`, `building` (DN-2); `kysely-codegen` sinh kiểu |
| PoC-1 (plan §5.3) | Trong schema dùng một lần `poc_*` (xóa sau PoC, không merge bảng thật): `EXCLUDE` chồng slot, `EXCLUDE` chủ sở hữu chồng ngày, GRANT. Insert vi phạm ⇒ đúng mã lỗi ràng buộc; `sa_app` UPDATE/DELETE bảng chỉ-thêm ⇒ lỗi quyền (NT-E1); vai cao UPDATE ⇒ lỗi trigger (NT-E3); kiểu sinh ra khớp lược đồ; so dump trước/sau = 0 lệch |
| Được sửa | `db/migrations/**`, `db/roles/**`, `apps/api/src/platform/db/**`, script `db:*` |
| Nghiệm thu | Test tích hợp NT-E1, NT-E3 trên PG thật; `db:reset` chạy hai lần liên tiếp cho cùng kết quả; runtime api kết nối bằng `sa_app` (không có quyền DDL); kết quả PoC-1 ghi vào phần mô tả PR |
| Dừng và hỏi | Bảng nền cần lệch DBML; `kysely`/`node-pg-migrate` không làm được `EXCLUDE` ⇒ ghi lại, chọn dự phòng (`pg` + repository viết tay có kiểu) và báo trước khi đổi |

### T08-L0A-3 — Nền L0 (PoC-7)

| | |
|---|---|
| Mục tiêu | `TxContext` (một giao dịch xuyên service); `AuditService` (`audit_log` chỉ-thêm, giá trị PII ghi `{"changed":true}`); `Idempotency` (khóa gắn người dùng + endpoint chuẩn hóa kèm id + hash nội dung, AF-023); bus sự kiện đồng bộ (cơ chế B); cổng `Clock` (Asia/Ho_Chi_Minh, giả lập giờ trong test); bộ lọc lỗi theo api §3; luật phụ thuộc module (`dependency-cruiser`) |
| PoC-7 | Hai module giả gọi nhau qua service nhận `TxContext`; bơm lỗi ở cuối luồng ⇒ không còn dòng nào trong cả hai module và trong audit; thêm import ngược hoặc SQL chéo bảng ⇒ `deps:check` đỏ |
| Được sửa | `apps/api/src/platform/**` (trừ `jobs`, `approval`), migration cho `idempotency_key` và `audit_log` nếu chưa có ở `L0A-2`, cấu hình `dependency-cruiser`, bước CI `deps:check` |
| Nghiệm thu | NT-J1…J6 đạt (NT-J6 ở mức DB); test lỗi trả đúng khung api §3; test `Clock` qua mốc 00:00 giờ Việt Nam |
| Dừng và hỏi | Codex re-check AF-023 có kết luận khác NT-J1…J6 |

### T08-L0A-5 — Xác thực và phiên

| | |
|---|---|
| Mục tiêu | Tài khoản cá nhân; đăng nhập, đăng xuất, `GET /auth/me` (api §8.1); phiên phía máy chủ trong `auth_session`: mã ≥ 128 bit, DB chỉ lưu SHA-256; cookie `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`; CSRF theo phiên qua header và kiểm `Origin`/`Sec-Fetch-Site`; khóa tạm theo security §6; argon2id |
| Được sửa | `apps/api/src/auth/**` (trừ `policy`), migration của bảng AUTH |
| Nghiệm thu | NT-F1…F7 đạt; phiên bị thu hồi và khóa tạm vẫn còn sau khởi động lại api (NT-F2, test khởi động lại thật); thông báo lỗi khi sai tên và khi sai mật khẩu giống nhau, thời gian phản hồi gần nhau; ghi tham số argon2id trong PR |
| Giữ chỗ | Hạn phiên (30 phút idle / 12 giờ tuyệt đối), số lần sai (5) và thời gian khóa (15 phút) là giá trị **giữ chỗ** theo security §6: đọc từ cấu hình, không viết cứng |
| Dừng và hỏi | Cần MFA/TOTP (chưa duyệt); cần quy trình email đặt lại mật khẩu (SEC-02) |

### T08-L0A-4 — Hàng đợi (PoC-2)

| | |
|---|---|
| Mục tiêu | `JobQueuePort`, worker, reaper, `GET /jobs/{id}` (api §8.17); bản cài đặt pg-boss **sau** cổng |
| PoC-2 (plan §5.3) | Schema hàng đợi tạo bằng vai migration; runtime chạy dưới `sa_app` với `migrate:false` (không DDL); enqueue và complete trong cùng giao dịch nghiệp vụ, có kiểm lease (rollback ⇒ không có job, không hoàn tất); kill worker ⇒ job được nhận lại sau lease; hoàn tất trễ bị từ chối; `dedupe_key` vẫn chặn trùng sau khi job `done`; khử trùng theo slot cron; job cha chỉ `done` khi mọi job con `done`; payload chỉ chứa id. Benchmark chunk: dựng khung ở đây, số đo thật ở `S06-4` |
| Không đạt | Tự dựng `SKIP LOCKED` trên `job_queue` theo DBML (sequence §3) sau cùng cổng; gỡ `pg-boss` |
| Được sửa | `apps/api/src/platform/jobs/**`, migration của hàng đợi |
| Nghiệm thu | Mọi điều kiện PoC-2 có test tự động trên PG thật |
| Dừng và hỏi | PoC-2 đạt với pg-boss ⇒ bảng `job_queue` của DBML không còn dùng: **không sửa DBML**; ghi DN-4 vào `L0A-13` để trình CR |

### T08-L0A-14 — Fixture kỳ vọng NT-A (làn B)

| | |
|---|---|
| Mục tiêu | Tệp fixture (JSON hoặc CSV) liệt kê mọi cặp (vai trò, action) với kỳ vọng cho phép/chặn và phạm vi, viết **từ SRS §3**; dùng `permission-matrix.json` chỉ để lấy danh sách action và đối chiếu |
| Được sửa | `tests/authz/fixtures/**`, một script đối chiếu chỉ đọc |
| Nghiệm thu | Số cặp khớp số sinh tự động (security §14.1); script liệt kê các cặp mà fixture và `permission-matrix.json` khác nhau; **người rà từng hàng khác nhau** và ghi kết luận trong PR (NT-A2); fixture không import mã Policy |
| Dừng và hỏi | SRS §3 và `permission-matrix.json` mâu thuẫn ⇒ lập danh sách, không tự chọn |

### T08-L0A-6 — Policy, Guard, harness NT-A (PoC-3) · rủi ro cao, + opus

| | |
|---|---|
| Mục tiêu | Policy deny-by-default + Guard NestJS; phạm vi theo tòa; hiển thị PII theo vai trò (security §9); `PolicyPort` và `ResidencyReader` (giao diện + stub); harness đọc fixture `L0A-14`; ghi `authz.denied` (AF-024) |
| PoC-3 | NT-A chạy hết các cặp, 0 ca bị chặn lọt qua; NT-F1…F7 vẫn đạt; quan hệ cư trú theo ngày (hết quyền từ 00:00 ngày sau `valid_to`) kiểm qua stub, chạy lại với bản thật ở `S01-2`. **Không đạt ⇒ chặn đóng `L0A`** |
| Được sửa | `apps/api/src/auth/policy/**`, `tests/authz/harness/**`, bước CI `test:authz` |
| Nghiệm thu | NT-A1…A3, NT-B3, NT-B5 (với tài nguyên giả), NT-D4 (cơ chế); cổng `test:authz` chạy trên CI |
| Dừng và hỏi | Một action cần quan hệ sở hữu chưa có trong security §4 |

### T08-L0A-7 — `approval_request` và tách người lập / người duyệt

| | |
|---|---|
| Mục tiêu | Bảng `approval_request` và service dùng chung (D-082); kiểm tách quyền; audit `separation_disabled` |
| Được sửa | `apps/api/src/platform/approval/**`, migration của bảng |
| Nghiệm thu | NT-D1…D3 với loại yêu cầu giả |

### T08-L0A-8 — Validation, OpenAPI, client FE (PoC-4)

| | |
|---|---|
| Mục tiêu | `ValidationPipe` toàn cục (whitelist, `forbidNonWhitelisted`); ánh xạ lỗi kiểm tra đầu vào sang 400 `BAD_REQUEST` theo api §3 (D-160; 422 chỉ cho quy tắc nghiệp vụ); sinh `openapi.json` từ mã; `openapi-typescript` + `openapi-fetch` sinh client có kiểu vào `apps/web/src/api/` |
| PoC-4 | 3 endpoint stub (ghi thu, quét QR, đặt tiện ích) **chỉ ở nhánh PoC, không merge**: OpenAPI sinh ra lệch 0 trường so với api §8/§9 (đường dẫn, tham số, mã lỗi); lỗi 400 đúng định dạng |
| Được sửa | khởi động `apps/api` (`main.ts`, pipe, filter), script `openapi`/`api:client`, `apps/web/src/api/**` (chỉ mã sinh tự động) |
| Nghiệm thu | Test 400 trên endpoint thật đã có (`/auth/*`); client sinh ra qua được typecheck; CI kiểm mã sinh ra không lệch với `openapi.json` |
| Dừng và hỏi | `class-validator` không diễn đạt được ràng buộc của api §9 ⇒ báo, xét dự phòng Zod (cần đồng ý gói) |

### T08-L0A-9 — Module FILE (làn B)

| | |
|---|---|
| Mục tiêu | Tải lên/tải xuống qua kiểm quyền đối tượng (api §8.15); giới hạn loại tệp (kiểm magic bytes, không tin `Content-Type`) và kích thước (security §10); lưu ở thư mục ngoài web root; quy tắc gắn id tham chiếu (AF-014) |
| Được sửa | `apps/api/src/files/**`, migration của `file_object`, volume trong Compose |
| Nghiệm thu | NT-B7; tệp sai loại hoặc quá cỡ ⇒ 422; tải xuống không có quyền ⇒ 404 |
| Ghi chú | Upload multipart dùng `multer` đi kèm `@nestjs/platform-express`, không cài riêng |

### T08-L0A-10 — Khung FE (PoC-5, phần build) (làn B)

| | |
|---|---|
| Mục tiêu | Màn hình đăng nhập; chọn shell theo vai trò (ui-flows §2); client API sinh ở `L0A-8`; ánh xạ lỗi (ui-flows §5); xử lý CSRF header; 401 ⇒ về đăng nhập |
| PoC-5 | `vite build` chạy trên Node ≥ 22.22.2; Tailwind hoạt động trong bản build |
| Được sửa | `apps/web/src/app/**`, `apps/web/src/features/auth/**`, cấu hình Vite |
| Nghiệm thu | Test component: đăng nhập thành công/thất bại, shell đúng vai trò, 403/404/422 hiển thị đúng; build production đạt |

### T08-L0A-11 — Seed nền và reset (làn B)

| | |
|---|---|
| Mục tiêu | DS-1 (success-criteria §7): 2 tòa, tài khoản mọi vai trò, kể cả nhân viên chỉ thuộc một tòa; nhãn "dữ liệu tổng hợp"; reset tất định |
| Được sửa | `db/seed/**`, script `seed` |
| Nghiệm thu | `db:reset` hai lần ⇒ dump giống nhau; không có tên, số điện thoại hay email trông như thật (dùng miền `example.test`); mật khẩu seed sinh ngẫu nhiên khi reset và in ra một lần ở console dev, không commit |

### T08-L0A-15 — Nền giao diện dùng chung (làn B)

| | |
|---|---|
| Mục tiêu | Token Tailwind; component form, bảng, phân trang, hộp thoại, tải ảnh, nhập lý do; trạng thái tải/lỗi/rỗng; định dạng VND và ngày giờ Asia/Ho_Chi_Minh; bố cục mobile/desktop; tiếng Việt có dấu; truy cập cơ bản (nhãn, focus, bàn phím); trang mẫu dùng mọi component |
| Được sửa | `apps/web/src/ui/**`, trang mẫu |
| Nghiệm thu | Test định dạng VND/ngày; test component cơ bản; trang mẫu chạy ở 375 px và 1280 px (ảnh chụp trong PR) |

### T08-L0A-13 — Tổng hợp PoC, đóng `L0A`

| | |
|---|---|
| Mục tiêu | `docs/poc/poc-results-v0.1.md`: mỗi PoC ghi đạt/không đạt kèm số đo và lệnh tái lập, dự phòng nếu có; đề xuất decision-log; danh sách lệch thiết kế cần CR (DN-4 nếu pg-boss đạt); bổ sung lệnh build/test và quy ước mã vào `AGENTS.md` (mục Tooling, không tạo `AGENTS.md` thứ hai) |
| Được sửa | `docs/poc/**`, `AGENTS.md` (chỉ mục Tooling), `docs/plan/STATE.md`; decision-log chỉ qua `declog.py` |
| Nghiệm thu | Điều kiện đóng `L0A` ở mục 8; `trace_lint` 0 ERROR |

## 7. Điều kiện chung và điều kiện dừng

- **Chỉ sửa tệp trong phạm vi task.** Không sửa `docs/design/*`, `permission-matrix.json`, SRS hay ADR. Lệch thiết kế thì dừng và đề xuất CR.
- **Dữ liệu và bí mật:**
  - không có PII thật, `.env`, secret hay API key;
  - log không chứa mật khẩu, mã phiên, cookie hay PII;
  - test chỉ dùng dữ liệu tổng hợp (D-022).
- **Gói:** không cài gói ngoài mục 4. Không thêm Redis, Kafka, Kubernetes, microservices hay MQTT. Không viết Dockerfile hoặc workflow phát hành.
- **Mục chưa duyệt:** không cài như đã quyết, gồm MFA/TOTP, LLM, Payload Approval Policy, Web Push, RPO/RTO.
- **Test DB:** test tiền, quyền và đồng thời chạy trên PostgreSQL thật, không dùng mock DB.
- **Dừng và hỏi (kèm mặc định đề xuất)** khi gặp:
  - mục ASK: MVP, bảo mật/riêng tư, chi phí, quy tắc nghiệp vụ chưa xác minh;
  - PoC không đạt;
  - cần gói mới;
  - môi trường không chạy được Docker hoặc PG;
  - mâu thuẫn giữa các tài liệu nguồn.
- **Kết thúc task:** PR đủ mục; checkpoint (đã xong, quyết định, câu hỏi mở, bước tiếp); một dòng trong `docs/plan/STATE.md`.

## 8. Điều kiện đóng `L0A` (cổng bắt đầu lát nghiệp vụ, plan §5.4)

Có thể đóng `L0A` khi đủ các điều kiện sau:
- đủ 15 task đã merge;
- PoC-1…4, PoC-7 và phần build của PoC-5 có kết quả đạt, hoặc đã chọn dự phòng và ghi decision-log;
- CI xanh trên `main`;
- `db:reset` chạy lặp lại được;
- người dùng xác nhận đóng `L0A`.

## 9. Câu hỏi cho người dùng (đã trả lời 30/10/2026: Q1–Q4 theo mặc định, D-089; Q5 xem D-090)

| # | Câu hỏi | Mặc định đề xuất |
|---|---|---|
| Q1 | Duyệt danh sách gói ở mục 4.1–4.4 và quy tắc ghim (bản chính xác, ≥ 14 ngày, lockfile)? | Duyệt nguyên danh sách |
| Q2 | Nâng Node trên máy lên ≥ 22.22.2 (hiện 22.18.0)? | Nâng (cài dòng 22 LTS mới nhất). Phương án khác: giữ 22.18 và hạ `react-router` xuống 7.18.5, thay `jsdom` bằng bản hợp Node cũ |
| Q3 | Cấu trúc thư mục và tên lệnh ở 3.1–3.2? | Duyệt |
| Q4 | Argon2id cho băm mật khẩu (security §6 chưa chọn thuật toán)? | argon2id; dự phòng `node:crypto` scrypt (không cần gói) |
| Q5 | Ai là Thành viên A và Thành viên B (AS-01)? | Đã trả lời (D-090): A = Trương Vỹ Hào, B = Nguyễn Nhật Minh Quang (gán làn mặc định, đổi được) |

## 10. Checkpoint

- **Đã xong:** brief cho `T08-L0A-1…15`, gồm:
  - mục tiêu, tệp được sửa, nghiệm thu dạng test, lệnh kiểm tra, điều kiện dừng;
  - danh sách gói có phiên bản, ngày phát hành và giấy phép tra từ registry npm ngày 30/10/2026.
- **Phát hiện khi tra registry:**
  - `typescript` 7.x không dùng được với `typescript-eslint` và `@nestjs/swagger` hiện hành, nên ghim 6.0.3;
  - `react-router` 8.x và `jsdom` 30.x cần Node ≥ 22.22, nên máy hiện tại cần nâng Node;
  - `class-transformer` không có bản mới từ 2021: rủi ro bảo trì, ghi vào PoC-4;
  - Vitest cần `unplugin-swc` để chạy decorator NestJS.
- **Quyết định:** không có quyết định mới. Mọi nội dung là PROPOSAL chờ người dùng duyệt.
  Danh sách gói chưa được đồng ý, nên chưa cài gói và chưa viết mã.
- **Câu hỏi mở:** Q1–Q5 ở mục 9. Ngoài ra còn các ASK ở plan §14 dòng 10 mục (d)–(f) (U1, DN-1…DN-4, mặc định §2.3).
  Các mục này duyệt trước lát tương ứng, không chặn `L0A`, trừ DN-2 cho `L0A-2`.
- **Bước tiếp:** người dùng trả lời Q1–Q5 → ghi decision-log → Codex làm `T08-L0A-1` theo brief.
- **Cập nhật 30/10/2026:** người dùng duyệt (D-089, D-090). Trước `T08-L0A-1`: nâng Node trên máy lên ≥ 22.22.2.
