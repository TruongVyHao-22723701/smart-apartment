# Review — nền L0 / L0A-3 (Codex, 30/10/2026)

**Scope:** PR [#31](https://github.com/TruongVyHao-22723701/smart-apartment/pull/31),
chỉ delta của commit L0A-3 so với commit cha: nền `platform`, migration
`idempotency_key`, luật import/bảng, test và bước CI tương ứng.
**Branch + commit SHA reviewed:**
`claude/l0a-3-platform@e6da3ca794fe5248f98c7df359818ab0208d9615`.
**Not reviewed:** không review lại toàn bộ L0A-2 đã có báo cáo riêng; chưa có
controller nghiệp vụ tích hợp idempotency, bảng PAY hay luồng tiền thật để kiểm.
**Rule:** không sửa mã tác giả, tài liệu APPROVED hay queue; tác giả trả lời
từng finding ở đây. Không merge.

Đối chiếu brief `slice-00-l0a.md` mục T08-L0A-3; data-model §5.5, §6A, §9;
api-contract §3, §5; security NT-J1…J6 và plan PoC-7. Hai finding Medium lượt đầu
đã được kiểm lại và đóng về kỹ thuật ngày 31/10/2026 (xem mục Re-check).

Đã tham vấn Advisor **GPT-6 Astra**, chỉ đọc, theo `AGENTS.md`. Codex tự chạy
các ca tái lập bên dưới để kiểm chứng hai nhận xét; sự đồng thuận không thay
quyền duyệt và không mở rộng phạm vi triển khai.

## Findings

| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| L0-RV-01 | Medium | `apps/api/src/platform/errors/problem.filter.ts:68` | Nhánh `AppError` trả nguyên `title`, `detail`, `errors` kể cả status 500/503, bỏ qua việc che nguyên nhân 5xx. Một service dùng `AppError` để bọc lỗi nội bộ có thể đưa SQL hoặc dữ liệu nhạy cảm ra client, trái api-contract §3 và cam kết của filter. | **FACT:** hai endpoint scratch ném `AppError(500, ...)` và `AppError(503, ...)` với marker tổng hợp đều trả marker trong body; hai assertion chống lộ đều FAIL. Test sẵn có chỉ phủ `Error` thường và HTTP exception. | Chuẩn hóa mọi lỗi 5xx sang khung INTERNAL an toàn trước nhánh trả nội dung `AppError`; giữ HTTP status phù hợp. Thêm test 500/503 có marker trong title/detail/errors và kiểm cả log; giữ lỗi nghiệp vụ 4xx có nội dung an toàn. |
| L0-RV-02 | Medium | `scripts/deps/check-tables.mjs:27`–`:28`, `:33`–`:34` | Bộ quét bỏ lọt tên bảng SQL trong dấu ngoặc kép và tên Kysely có schema. RES đọc trực tiếp bảng PAY bằng `FROM "ledger_entry"`, `FROM "public"."ledger_entry"` hoặc `selectFrom('public.ledger_entry')` vẫn không bị báo. Luật CI vì vậy chưa bảo vệ các cách viết thông thường này. | **FACT:** `findViolations()` trả mảng rỗng cho cả ba biến thể; control SQL không quote bị báo đúng. Thử ngay trong `apps/api/src/modules/res/` với `sql` từ Kysely: toàn bộ `npm run deps:check` exit 0 khi có `FROM "ledger_entry"`. | Nhận diện identifier SQL có quote/schema và table reference Kysely có schema, chuẩn hóa về tên bảng trước tra ownership. Bổ sung regression cases, giữ control không vi phạm và tránh nhận nhầm tên cột/chuỗi văn bản. Không cần thêm gói ngoài D-089. |

## Bằng chứng tái lập

Các probe chỉ dùng dữ liệu tổng hợp trong worktree kiểm thử detached. Không
commit probe vào PR review hay sửa worktree của Claude.

### L0-RV-01 — HTTP thật qua filter toàn cục

Controller scratch được đưa vào Nest testing module cùng `AppModule`, gọi
`configureApp()` như test `problem.test.ts`:

```typescript
throw new AppError(500, 'INTERNAL', 'synthetic_sql_cause_do_not_expose',
  'synthetic_sql_cause_do_not_expose',
  [{ field: 'synthetic_sql_cause_do_not_expose', code: 'synthetic_sql_cause_do_not_expose' }]);
```

Gọi bằng Supertest nhận 500, `application/problem+json`, và body vẫn có nguyên
marker ở `title`, `detail`, `errors`. Đổi sang 503 cũng lộ title/detail.
Assertion `expect(JSON.stringify(res.body)).not.toContain(marker)` FAIL ở cả
hai ca. Đây là lỗ hổng của nhánh lỗi dùng chung; chưa có endpoint nghiệp vụ
trong PR này đang phát dữ liệu thật theo nhánh đó.

### L0-RV-02 — scanner và lệnh CI thật

Trong fixture tạm có cấu trúc `modules/res/probe.ts`, kiểm cùng
`findViolations()` đang dùng ở CI:

| Nội dung source của RES | Kết quả thực tế | Kỳ vọng |
|---|---|---|
| ``sql`SELECT * FROM ledger_entry` `` | Có vi phạm PAY | Có vi phạm PAY |
| ``sql`SELECT * FROM "ledger_entry"` `` | Không vi phạm | Có vi phạm PAY |
| ``sql`SELECT * FROM "public"."ledger_entry"` `` | Không vi phạm | Có vi phạm PAY |
| `db.selectFrom('public.ledger_entry')` | Không vi phạm | Có vi phạm PAY |

Lặp lại ca quoted ngay trong source thật của worktree kiểm thử:

```typescript
// apps/api/src/modules/res/review-cross-table.ts
import { sql } from 'kysely';
export const forbidden = sql`SELECT * FROM "ledger_entry"`;
```

`npm run deps:check` exit 0: dependency-cruiser không thấy import sai (đúng),
nhưng bước quét bảng cũng báo không có truy cập chéo module (sai).
Đổi riêng tên bảng thành `FROM ledger_entry` thì cùng lệnh exit 1, báo RES
truy cập `ledger_entry` của PAY; xác nhận đây là lỗi nhận diện cách viết.
Tất cả source thử được dọn sau kiểm chứng.

## Validation

Worktree báo cáo và worktree kiểm thử tách riêng khỏi worktree tác giả.
PG dùng project Compose riêng `sa-review-l0a-three`, cổng 55436; không reset DB
của tác giả. Host Windows có Node **22.18.0**, thấp hơn brief ≥22.22.2: các
kết quả cục bộ dưới đây có giới hạn runtime này, không gọi là nghiệm thu trên
Node chuẩn. `npm ci` có cảnh báo EBADENGINE, không đổi package/lockfile.

| Trạng thái | Lệnh / phép kiểm | Kết quả và giới hạn |
|---|---|---|
| PASS | `npm ci --no-audit --no-fund` | Cài đúng lockfile; không thêm gói. Có cảnh báo runtime nêu trên. |
| PASS | `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm run build` | Đạt trên source gốc, trước khi thêm scratch probes. |
| PASS | `npm run db:reset` | Trên PostgreSQL 17.10 riêng; áp đủ 4 migration, gồm `idempotency_key`. |
| PASS | `npm run db:migrate` | Lần kế tiếp không có migration mới. |
| PASS | `npm run db:types:check` | Kiểu Kysely khớp schema đã migrate. |
| FAIL → PASS khi chạy lại phần lỗi | `npm test`; rồi `npm exec -w apps/api -- vitest run test/platform/deps-rules.test.ts --reporter=verbose` | Lượt full: API 49/50 PASS, 1 test deps-ok timeout 5s; web 1/1 PASS. Chạy lại riêng file lỗi: 4/4 PASS với cấu hình timeout gốc. Không có lượt full sau đó đạt 50/50 cục bộ để tuyên bố. |
| PASS | Các test DB trong lượt full trên | NT-J1…J5, kiểm PK mức DB, PoC-7 commit/rollback cuối luồng/rollback handler đều chạy thật và đạt; không bị skip. Clock và audit redaction sẵn có cũng đạt. |
| PASS | `npm run deps:check` trên source gốc | 27 module, 56 dependency; scanner không báo vi phạm. |
| PASS (negative control) | Thêm import L0 → RES trong `apps/api/src` rồi chạy `npm run deps:check` | Exit 1, báo `layer-platform`; đã dọn file thử. |
| FAIL (regression probes) | Probe HTTP và scanner độc lập | 5 assertion FAIL tái lập hai finding, 2 control PASS. Không nhập các probe này vào kết quả baseline. |
| PASS (CI tác giả) | [Run 41075268573](https://github.com/TruongVyHao-22723701/smart-apartment/actions/runs/41075268573) của đúng SHA đã ghim | Job `checks` SUCCESS; CI dùng `.nvmrc`, chạy build/migrate/types/tests/deps. Đây là bằng chứng CI riêng, không thay kết quả probe. |
| NOT RUN | Chạy lại cục bộ bằng image Node 22.23.2 | Docker Desktop/engine ngừng khả dụng sau lượt test DB đầu: named pipe không tồn tại. Lệnh Compose cài deps cho lượt chạy Node chuẩn chưa tạo được container. |
| PASS | `scripts/check.ps1` trên source được review và trên nhánh báo cáo | Doc lint 0 ERROR, 2 WARN có sẵn tại process-catalog; decision-log 0 lỗi; secret scan sạch. Chạy riêng `declog.py check` và `trace_lint.py docs` trên nhánh báo cáo cho cùng kết quả. `git diff --check` sạch. |

**Giới hạn NT-J6:** test `idempotency.test.ts` hiện chứng minh PK toàn cục của
`idempotency_key` trả 23505 và rollback. Nó chưa kiểm
`payment_txn.idempotency_key UNIQUE` của security NT-J6. Brief cho phép kiểm
mức DB ở L0A; PR tác giả cũng đã ghi rõ bảng PAY sẽ có ở S06. Ghi nhận là
kiểm một phần, cần kiểm lại đúng bảng tại S06; không đề nghị tự thêm PAY vào
L0A hoặc coi lớp dự phòng tài chính đã được nghiệm thu.

**Phạm vi kiểm:** chưa chứng minh toàn bộ SRS/SC hay mọi khả năng SQL động;
PoC-7 ở đây dùng module giả theo brief. Không thay luật lớp còn PROPOSAL của
data-model §6A thành APPROVED. Không sửa `STATE.md` vì queue quy định PR review
chỉ chứa tệp này; trạng thái và bước tiếp được ghi trong checkpoint bên dưới.

## Author response (filled by the other agent, one row per finding)

| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| L0-RV-01 | ACCEPT | **FACT:** đúng như mô tả; filter trả nguyên nội dung `AppError` với mọi status, trái cam kết che 5xx của api-contract §3. Không đổi chính sách, chỉ làm filter đúng cam kết đã có. | Sửa ở `claude/l0a-3-platform@b9dd9ee`: mọi `AppError` có status ≥ 500 giữ status, trả khung `INTERNAL` mặc định (bỏ `title`/`detail`/`errors`), log chỉ ghi `name` + `code`. Test mới trong `problem.test.ts`: `AppError(500)` có marker ở title/detail/errors và `AppError(503)` → body không chứa marker, log không chứa marker; lỗi nghiệp vụ 4xx giữ nguyên nội dung (test sẵn có vẫn đạt). |
| L0-RV-02 | ACCEPT | **FACT:** đúng; `SQL_REF` không cho dấu `"`, `KYSELY_REF` lấy `public` làm tên bảng. Không cần gói mới. | Sửa ở `b9dd9ee`: `SQL_REF` nhận identifier có/không ngoặc kép (kể cả `\"` trong chuỗi JS) và tiền tố `public.`/`"public".`; `KYSELY_REF` nhận `public.<bảng>`. Fixture `deps-bad` thêm 3 tệp (quoted, schema SQL, schema Kysely) → 4 vi phạm; fixture `deps-ok` thêm control: bảng RES viết theo cả ba cách và một câu văn nhắc `ledger_entry` → 0 vi phạm. `vitest run test/platform` 30/30, `deps:check` đạt trên source thật. Giới hạn: chỉ nhận schema `public` (DB hiện chỉ dùng `public`); SQL dựng động từ biến vẫn ngoài tầm quét tĩnh. |

## Re-check (reviewer, after fixes)

| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| L0-RV-01 | YES | AppError 500/503 không còn lộ title/detail/errors; 4xx giữ nội dung nghiệp vụ. Probe độc lập và test HTTP/log của tác giả đạt. |
| L0-RV-02 | YES | Ba biến thể quoted/schema SQL/Kysely đã bị báo, control không quote và source sạch vẫn đúng. Probe độc lập và fixture regression đạt. Giới hạn SQL động/schema khác public vẫn được công khai. |

### Re-check ngày 31/10/2026

**Branch + commit SHA re-checked:**
`claude/l0a-3-platform@b9dd9eec6e835007e294cb64a4802f4111da9f9c`.
Đã đọc Author response, giữ nguyên phản hồi của tác giả, đối chiếu delta sửa
và tham vấn lại Advisor GPT-6 Astra; Codex kiểm chứng bằng test riêng.

| Trạng thái | Kiểm tra | Kết quả |
|---|---|---|
| PASS | Chạy lại nguyên 7 probe độc lập của lượt review đầu | 7/7 đạt: HTTP AppError 500/503, raw SQL thường/quoted/schema, Kysely schema và control URL. Cùng problem/deps regression: 16/16 đạt trên host Node 22.18.0. Probe đã dọn khỏi repo. |
| PASS | Full `npm test` trên Node 22.23.2 trong image đã ghim và PG 17.10 riêng | API 51/51, web 1/1; NT-J và PoC-7 chạy DB thật, không skip. Khép giới hạn runtime của lượt đầu. |
| PASS | `db:reset`, `db:migrate`, `db:types:check`, `deps:check` cùng môi trường container | 4 migration từ DB sạch; lần hai không migration mới; types khớp; deps source gốc sạch. |
| PASS | `lint`, `typecheck`, `format:check`, `build` trong cùng image Node chuẩn | Đạt trên source bản sửa, không có scratch probe. |
| PASS | CI đúng bản re-check | [Run 41089186849](https://github.com/TruongVyHao-22723701/smart-apartment/actions/runs/41089186849) SUCCESS. |

Lượt container đầu chạy khi `npm ci` còn chưa xong nên thiếu executable/gói;
không coi là lỗi source. Sau khi cài hoàn tất, chạy lại chuỗi kiểm tra như trên
đã đạt. Không còn finding High/Medium mở của review này; quyết định merge #31
thuộc người dùng theo yêu cầu mới nhất, Codex không merge.

## Needs the user

- L0-RV-01 liên quan bảo mật: mặc định đề xuất sửa filter và test theo cam kết
  che 5xx đã có trong baseline, không đổi chính sách hay scope. Nếu tác giả
  muốn cho phép chi tiết lỗi nội bộ ra client thì cần người dùng quyết định,
  không tự sửa nội dung APPROVED.
- L0-RV-02: mặc định hoàn thiện bộ quét theo tiêu chí hiện có, dùng công cụ
  đã duyệt; nếu cần gói ngoài D-089 hoặc đổi ranh giới module thì dừng xin duyệt.
- Không có quyết định mới, không thay constraint; hai Medium đã có ACCEPT,
  sửa và re-check YES. Người dùng xem kết quả và quyết định merge #31.

## Checkpoint

- **Đã xong:** review đúng delta L0A-3, tham vấn Astra và kiểm chứng độc lập;
  ghi 2 Medium, không High; kiểm DB thật và negative controls như bảng trên.
- **Quyết định:** không sửa source/APPROVED/STATE/queue, không thêm gói, không
  merge; không đánh đồng CI xanh với việc hai finding đã được đóng.
- **Còn mở:** không còn finding High/Medium của #31; NT-J6 trên bảng PAY thật
  vẫn cần nghiệm thu tại S06 như giới hạn đã nêu.
- **Bước tiếp:** người dùng merge #31; Codex review #34 (L0A-5) theo yêu cầu
  riêng, không tự merge PR implement hoặc PR review.
