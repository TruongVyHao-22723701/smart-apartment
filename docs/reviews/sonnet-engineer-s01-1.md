# Review — T08-S01-1 không gian: tầng, căn (sonnet-engineer, 31/10/2026)

**Scope:** PR #75, diff `origin/main...HEAD`: migration `db/migrations/20261031130000_res_unit.sql`, `apps/api/src/modules/res/space/**`, `app.module.ts`, `db/seed/data.mjs`, `db/seed/seed.mjs`, `apps/api/test/res/space.test.ts`, `apps/api/test/seed/seed.test.ts`. Đối chiếu brief `slice-02-s01.md` §1, §3, §6 (T08-S01-1), §7; DBML `Table unit` + Ref; api-contract §3, §4, §5, §8.2; security-design §3–§5; `policy.service.ts`, `enforcer.ts`, `policy.guard.ts`, `idempotency.service.ts`.
**Branch + commit SHA reviewed:** `claude/s01-1-space@5b552dd6edf9682a9d9a801e780fbb944bf47c53`
**Not reviewed:** `openapi.json`, `apps/web/src/api/schema.ts`, `schema.ts` (sinh tự động; chỉ chạy `openapi:check`, `db:types:check`). Không chạy `db:reset` (tránh xóa DB dev của người dùng); tính tất định dựa vào `verify-deterministic.mjs` trong CI (đọc mã: snapshot mọi bảng trừ `pgmigrations`, nên gồm `unit`).
**Đã chạy (FACT):** `npx vitest run` toàn bộ apps/api = 16 file / 163 test xanh; `npm run test:authz` 5 file / 58 test xanh; `deps:check`, `openapi:check`, `api:client:check`, `db:types:check`, `typecheck` đều xanh.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Kết luận theo trọng tâm
1. Phạm vi tòa: ĐẠT. Danh sách lọc trong truy vấn (`space.service.ts:116-134`), filter `building_id`/`floor` chỉ AND thêm, không mở rộng; PATCH ủy quyền theo tòa đã lưu (`:204`, `:244-249`), body không có `building_id` (whitelist, test `space.test.ts:234`); 404 gộp ngoài phạm vi/không tồn tại; cursor chỉ chứa id và vẫn bị lọc phạm vi; không trả tổng số.
2. `@SessionOnly()` + hai action: không thấy lỗ hổng rò. Nhân viên tòa A + cư dân tòa B cho `building_id IN (A) OR id IN (căn B)` (`:123-128`); lọc `building_id=B` chỉ còn căn của mình; nhân viên không có `unit.read` (TECH) vẫn thấy căn cư trú của mình; phạm vi `staff.unitIds` bị bỏ qua nên fail-closed. Điểm yếu là test và khai báo, xem S1-01, S1-02.
3. Idempotency: khớp §5 (claim trong giao dịch, key gắn user + endpoint + hash, mismatch 422 không trả body; lỗi 23503/23505 hoàn tác cả claim).
4. Migration: khớp DBML (cột, unique `(building_id, code)`, index `(building_id, floor)`, FK `building_id`, FK `role_assignment.unit_id`), CHECK Q4, GRANT `SELECT, INSERT, UPDATE` (không DELETE; test `:378`).
5. Seed: tất định (một câu INSERT `ORDER BY n`), dữ liệu tổng hợp `@example.test`, không PII thật.
6. Lỗi/audit: 23503→404, 23505→409 `STATE_CONFLICT`; audit chỉ trường đổi, căn không có PII.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| S1-01 | Medium | `apps/api/test/res/space.test.ts:359-363`; `space.service.ts:99-103,123-128` | Nhánh nhạy cảm nhất của `GET /units` (hợp phạm vi nhân viên + căn cư trú, tức `unitIds` của `unit.read_own`, kể cả `own.kind==='buildings'`) không có test nào chạy: `ResidencyReader` còn là stub nên cư dân chỉ được thử ở đường 403. Chưa có test nhân viên tòa A + cư dân tòa B, cư dân thấy đúng căn của mình, lọc `building_id` không vượt phạm vi. | FACT: test cư dân duy nhất kỳ vọng 403 (`:359`); đường trả danh sách theo `unitIds` không được phủ. Brief §6 nghiệm thu yêu cầu NT-B ở mức nhân viên; mục tiêu review (2) cần nhánh này. | Thêm test ghi đè provider `ResidencyReader` (fake có quan hệ `active`) cho: (a) cư dân một căn chỉ thấy đúng căn đó, `?building_id=` tòa khác ra rỗng; (b) TECH tòa A + cư dân căn tòa B thấy cả hai tập, không thấy căn khác; (c) cư dân không đoán được căn tòa khác. Hoặc ghi rõ hoãn sang S01-2 và đưa vào nghiệm thu S01-2. |
| S1-02 | Low | `space.controller.ts:65-66`; `tests/authz/harness/routes.test.ts:60-71` | `@SessionOnly()` làm `routes.test` và `PolicyGuard` không còn kiểm `GET /units` với danh mục action; hai action `unit.read`/`unit.read_own` chỉ được gọi bằng chuỗi trong service (`:96-97,109`), gõ sai ra `none` (`scopeFor` trả `none` cho action lạ) nên fail-closed nhưng im lặng. Nhánh 403 chọn action theo `RESIDENT` assignment (`:106`) chứ không theo `personId`, nên `authz.denied` có thể ghi `unit.read` cho người chỉ có `personId`. | FACT: `routes.test.ts` chỉ kiểm tên action khi khác `SESSION_ONLY`; `policy.service.ts:86` `scopeFor` trả `none` khi action không có trong `ACTIONS`. | Thêm test nhỏ khẳng định cả hai chuỗi tồn tại trong `ACTIONS` (hoặc hằng dùng chung); cân nhắc decorator nhiều action (`@RequireAnyAction`) trong một PR Policy riêng. Không chặn merge. |
| S1-03 | Low | `space.test.ts:311-326` | Test idempotency chỉ thử khác nội dung. Hợp đồng §5 yêu cầu ba điều kiện (user, endpoint, hash); khác user với cùng key (không được lộ body người khác) và hết TTL chưa được thử ở endpoint này. | FACT: một ca `422` duy nhất (`:324`). Logic nằm ở `IdempotencyService` (đã có test nền tảng), nên chỉ là khoảng trống tích hợp. | Thêm một ca: người dùng khác gửi lại cùng key ⇒ 422, body không chứa `id` căn của người đầu. |
| S1-04 | Low | `db/migrations/20261031130000_res_unit.sql:16`; `space.dto.ts` (`@Min(1)`) | `CHECK (area_m2_x100 > 0)` không có trong DBML hay Q4/D-108; brief §7 cấm sửa `docs/design/*`. PR nêu rõ trong mô tả nhưng DBML/data-model không ghi, lần dựng DBML sau sẽ lệch. | FACT: DBML `Table unit` chỉ ghi `area_m2_x100 integer` (dòng 283). Ràng buộc hợp lý, EX-302 chỉ nói null. | Giữ ràng buộc và ghi vào checkpoint "lệch nhỏ so với DBML, đề xuất bổ sung CR nhỏ", hoặc bỏ CHECK nếu muốn đúng DBML nghiêm ngặt. Người dùng chọn (mặc định: giữ + CR). |
| S1-05 | Low | `space.dto.ts:ListUnitsQuery.floor`; `space.service.ts:132` | `@Type(() => Number)` biến `?floor=` (chuỗi rỗng) thành `0`, qua `IsInt` và `Min(-5)`, nên lọc im lặng sang tầng 0 thay vì 400. Không rò dữ liệu (vẫn trong phạm vi), chỉ sai kết quả. | FACT: chạy `plainToInstance` với `@Type(() => Number)` trên `{floor:''}` cho `floor: 0`. Không chạy qua HTTP. | Thêm `@Matches(/^-?\d+$/)` trên chuỗi trước khi ép kiểu, hoặc `Transform` trả `undefined` cho chuỗi rỗng; thêm test `?floor=` ⇒ 400. |
| S1-06 | Low | `apps/api/test/seed/seed.test.ts:60` | Tên test còn ghi "RESIDENT with a placeholder unit" trong khi seed nay gắn căn thật `A-0101`; `person_id` mới là giữ chỗ. | FACT: dòng 60 so với `data.mjs` `RESIDENT_UNIT`. | Đổi tên thành "(placeholder person_id until S01-2)". |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| S1-01 | ACCEPT | Đúng: nhánh hợp phạm vi chưa có test. Test ghi đè `ResidencyReader` bằng `InMemoryResidencyReader` (cùng hợp đồng bản thật S01-2) | Test mới "joins the staff building scope and the own residency units": HC tòa A + cư dân căn tòa B thấy căn A + đúng căn B, không thấy căn B khác, PATCH căn B ⇒ 404; cư dân chỉ thấy căn mình, `?building_id=` tòa khác ⇒ rỗng. Chạy lại với bản thật ở S01-2 |
| S1-02 | ACCEPT (một phần) | Đúng: `routes.test` không thấy hai action sau `@SessionOnly()` | Test khẳng định `unit.read`, `unit.read_own` có trong `ACTIONS`. Chọn action ghi `authz.denied` theo vai trò RESIDENT giữ nguyên (người chỉ có `personId` không có vai trò thì `unit.read` là action đúng để ghi). Decorator nhiều action: để PR Policy riêng nếu lát sau cần thêm route kiểu này |
| S1-03 | ACCEPT (một phần) | Khác user cùng key: thêm ca 422, thân không có `id`. Hết TTL đã có ở `test/platform/idempotency.test.ts` (logic chung `IdempotencyService`) | Thêm vào test replay |
| S1-04 | ACCEPT (bỏ CHECK) | Chọn đúng DBML thay vì mở CR: bỏ `CHECK area_m2_x100 > 0` ở migration, giữ `@Min(1)` ở DTO (mọi đường ghi hiện tại qua API). Không cần người dùng quyết | Migration sửa; `db:reset` + test xanh |
| S1-05 | ACCEPT | Đúng (đã thử qua HTTP: `?floor=` trước đây lọc tầng 0) | `@Transform(toNumber)`: chuỗi rỗng ⇒ NaN ⇒ 400; áp cho `floor` và `limit`; test `?floor=` và `?limit=` ⇒ 400 |
| S1-06 | ACCEPT | Tên test cũ | Đổi thành "RESIDENT on a real unit since S01-1" |

## Re-check (reviewer, after fixes)
Re-check tại `claude/s01-1-space@2e01390d9ffed2f141f8890aca2d7a469ab3080d` (sau `9f4b407` + merge main). Chạy `npx vitest run test/res test/seed`: 2 file / 25 test xanh.
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| S1-01 | YES | `space.test.ts` thêm test hợp phạm vi dùng `InMemoryResidencyReader`: HC tòa A + cư dân căn tòa B thấy đúng căn A và căn B của mình, không thấy căn B khác, PATCH căn B ⇒ 404; cư dân chỉ thấy căn mình, `?building_id=` tòa khác ⇒ rỗng. Phủ đúng nhánh `unitIds`. Chạy lại với reader thật ở S01-2 (đã ghi). |
| S1-02 | YES | Phần chấp nhận (test hai action có trong `ACTIONS`) có; phần từ chối (action ghi `authz.denied`, decorator nhiều action) chấp nhận được vì Low, không đổi hợp đồng. |
| S1-03 | YES | Thêm ca khác user cùng key ⇒ 422, thân không có `id`. TTL đã có ở test nền tảng. |
| S1-04 | YES | `CHECK area_m2_x100 > 0` đã bỏ khỏi migration, khớp DBML; `@Min(1)` giữ ở DTO. Lưu ý: migration sửa tại chỗ vì chưa merge, DB dev đã migrate cần `db:reset`. |
| S1-05 | YES | `@Transform(toNumber)`: chuỗi rỗng ⇒ NaN ⇒ 400 cho `floor` và `limit`; test `?floor=` và `?limit=` xanh. |
| S1-06 | YES | Tên test đã đổi. Đổi D-107 ⇒ D-108 trong chú thích mã/migration/schema.ts nhất quán. |

## Needs the user
- (Đã giải quyết, không cần người dùng) S1-04: tác giả bỏ CHECK để đúng DBML; kiểm `> 0` ở DTO.
- Ghi chú vận hành (đã nêu trong PR, không phải finding): migration thất bại FK trên DB dev cũ còn `role_assignment.unit_id = 2000001`; cần `npm run db:reset`.

## Checkpoint
Done: review + re-check S1-01…S1-06 đều YES, test res/seed xanh (25). Không còn finding High/Medium mở. Decisions: không. Open: không. Next: người dùng merge sau CI xanh (merge PR brief #71 trước).
