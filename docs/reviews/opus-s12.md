# Review — AMN S12 (đặt tiện ích: S12-1…3) (Claude opus-architect, 06/11/2026)

**Scope:** diff so với `origin/main`: `db/migrations/20261106180000_amn_amenity.sql`; `apps/api/src/modules/amn/{booking,amenity}.service.ts`,
`residency-ended.handler.ts`, `amn-jobs.service.ts`, `amn.common.ts`, `amn.idempotency.ts`, `amn.rules.ts`, `amn.controller.ts`
(các route POST), `amn.dto.ts` (dòng 140–170); tên ca kiểm thử + ca đệm/đua đóng bảo trì trong `apps/api/test/amn/amenity.test.ts`;
`docs/plan/handoff-s12.md`. Đối chiếu: `seq-02-amenity-booking.puml`, DBML `amenity*` (dòng 1248–1318), api-contract §2 (Ngữ cảnh căn),
§5 (Idempotency bắt buộc), §8.11, §9.3; SRS FR-AMN-01…09; process-catalog BR-793/794/797/798, EX-793/794; `auth/policy/grants.ts`,
`policy.service.ts` (`residentScope`, `STAFF_SCOPE`); `res/people/residency-end.service.ts` (`markEnded`, `closeIfDue`).
**Branch + commit SHA reviewed:** `claude/s12-amenity@7e228e8fd5ac4dffdb9850325e1f732574f4b25a`. Nhánh đã có thêm
`2660d6b` (chore: sinh lại `apps/web/src/api/schema.ts`, sửa 5 dòng test); mã nguồn AMN không đổi giữa hai commit.
**Test:** `npx vitest run --root apps/api test/amn` trên cây làm việc `2660d6b`: 1 file, 24/24 pass (88 s).
**Not reviewed:** `openapi.json`, `platform/db/schema.ts`, `apps/web/src/api/schema.ts` (sinh tự động); `sequence-detailed-v0.1.md` §2 #02
(dùng seq-02 thay thế); thân phần lớn test; `IdempotencyService` của platform (coi như đã review ở slice trước); trạng thái CI. Dừng sớm theo
yêu cầu coordinator.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| AMN-01 | Medium | `amn/amn.idempotency.ts:25`; `amn/amn.controller.ts:131-145` (`required: false`) | `POST /amenity-bookings` chạy bình thường khi **thiếu** `Idempotency-Key`. api-contract §5 (dòng 89) liệt kê endpoint này là **Bắt buộc, thiếu key ⇒ 400**; seq-02 vẽ key ở mọi lần đặt. Kịch bản: PWA mạng chập chờn gửi lại → hai lượt đặt cùng căn ở hai slot/hai lần trong sức chứa, tốn 2 quota. | FACT (đọc mã + contract); PAY làm đúng: `pay/queue.service.ts:124`, `reminder.service.ts:122` | Trong `book`: `if (req.idempotencyKey === undefined) throw badField('Idempotency-Key','required')` (400); `@ApiHeader(... required: true)`; thêm test thiếu key ⇒ 400. Các POST khác của AMN giữ tùy chọn. |
| AMN-02 | Medium | `amn/booking.service.ts:267-276` | Khi người gọi có nhiều quan hệ hiệu lực trên cùng căn, mã **chọn id nhỏ nhất**. api-contract §2 "Ngữ cảnh căn" yêu cầu 422 `RESIDENCY_AMBIGUOUS` (client gửi `residency_id`, máy chủ kiểm thuộc người gọi), "không mặc định". Hệ quả thêm: handler hủy theo `residency_id` (`residency-ended.handler.ts:308`), nên nếu quan hệ được chọn kết thúc trong khi quan hệ kia còn hiệu lực, lượt đặt vẫn bị hủy. | FACT (contract dòng 34); TKT/RES đã làm đúng: `tkt/ticket.service.ts:195`, `res/vehicle/vehicle.service.ts:493` | Thêm `residency_id?` vào `CreateBookingDto`; >1 quan hệ hiệu lực và không gửi ⇒ 422 `RESIDENCY_AMBIGUOUS`; có gửi ⇒ kiểm thuộc người gọi + đúng căn + hiệu lực. Dùng lại helper của TKT nếu có. |
| AMN-03 | Medium | `amn/booking.service.ts:172-173`, `:264`; `amn/amenity.service.ts:338`, `:356-361`; test `amenity.test.ts:368` | Đệm áp **hai phía** (`[start-đệm, end+đệm)`, đúng DBML) nhưng lưới slot bước `slot_minutes` **bỏ qua đệm**. Với mọi `buffer_minutes > 0`, hai slot liền kề trên lưới không bao giờ cùng đặt được (test khẳng định: đặt 18:00 thì 19:00 bị 409, chỉ 20:00 được) ⇒ tiện ích có đệm mất ~½ số slot, availability hiện slot kề là "hết". Khoảng cách thực tế bắt buộc = 2 × đệm, khác BR-794 "thời gian đệm **giữa** slot". Không gây đặt chồng (an toàn), nhưng sai nghiệp vụ và khó bảo vệ trong demo. | FACT (đọc mã + test); DBML `blocked_range` note = FACT; ý nghĩa BR-794 = ASSUMPTION | Mặc định (cần CR tài liệu, xem Needs the user): `blocked_range = [start, end + đệm)` (một phía) và bước lưới = `slot_minutes + buffer_minutes` ở cả `checkWindow` và `availability`. Phương án không cần CR: giữ hai phía nhưng bước lưới = `slot_minutes + 2×buffer_minutes` và ghi rõ "đệm mỗi phía". Sửa test dòng 368–369 theo phương án chọn. |
| AMN-04 | Medium | `amn/booking.service.ts:150`, `:267-276` | Quan hệ chỉ được kiểm **hiệu lực hôm nay**, không kiểm ngày của lượt đặt. Người thuê có `valid_to = 30/11` (đã biết trước) đặt được slot 05/12; `ResidencyEnded` chỉ phát khi job đóng quan hệ (sau `valid_to`, `residency-end.service.ts:205-206`), nên slot/chỗ/quota bị giữ tới lúc đó rồi mới bị hủy; người khác bị 409 trong khoảng ấy. FR-AMN-02 ghi "quan hệ hiệu lực". | FACT (đọc mã) | Sau khi chọn quan hệ: nếu `validTo !== null && localDate(start) > validTo` ⇒ 422 `VALIDATION` (`start_at`, `after_residency_end`). Thêm test. Handler giữ nguyên làm lưới an toàn. |
| AMN-05 | Low | `amn/residency-ended.handler.ts:291-329`; brief `handoff-s12.md` "Thông báo hủy lượt do … hết cư trú" | Handler hủy lượt nhưng **không thông báo**, trong khi FR-AMN-08 ghi "hủy lượt tương lai, **thông báo**, trả quota" cho cả hai nguyên nhân và brief nói có `announce`. (EX-794 chỉ ghi "Hủy lượt tương lai".) | FACT | Gọi `notify.announce` phạm vi căn (giống `amenity.service.ts:288-296`, `createdBy` cần tác nhân hệ thống — nếu port không cho null thì ghi DEFER + lý do trong PR và sửa brief). |
| AMN-06 | Low | `amn/booking.service.ts:326-334`; `grants.ts` `amenity_booking.cancel_own\|RESIDENT` | `cancel_own` kiểm theo **căn**: mọi cư dân hiệu lực của căn hủy được lượt do người khác cùng căn đặt. seq-02 ghi `authorize(owner, …)`. Có thể chấp nhận vì quota theo căn (AF-027 mặc định), nhưng là quy tắc chưa xác nhận. | FACT (policy `residentScope` không có PERSON_OWNED cho action này) | Mặc định: giữ theo căn (nhất quán quota theo căn) và ghi rõ trong PR; nếu người dùng muốn "chỉ người đặt": so `created_by = actor.userId`. |
| AMN-07 | Low | `amn/booking.service.ts:193`; `amn/amenity.service.ts:382` | Sức chứa đặt dùng `least(slot_load.capacity, rule.capacity)`, availability dùng `rule.capacity - booked`. Nếu phiên bản rule mới **tăng** sức chứa cho ngày đã có hàng `amenity_slot_load`, availability báo còn chỗ nhưng đặt bị 409 `CAPACITY_FULL`. Tương tự, rule mới đổi `mode`/lưới cho ngày đã có lượt: lượt slot và lượt sức chứa (hoặc ô lưới cũ/mới lệch nhau) không chặn nhau. | FACT (đọc mã); tần suất thấp (rule chỉ hiệu lực từ hôm nay trở đi) | Availability dùng cùng công thức `least(load.capacity, rule.capacity)`; hoặc khi thêm rule, cập nhật `capacity` của các hàng load tương lai. Ghi giới hạn đổi mode/lưới vào PR (follow-up). |
| AMN-08 | Low | `amn/booking.service.ts:344`; `amn/amenity.service.ts:162` | `cancel_before_minutes` null ⇒ hạn hủy = 0 (hủy được tới sát giờ, luôn trả quota). SRS FR-AMN-05 / BR-798 có giá trị giữ chỗ ((2 giờ)). Giá trị lấy từ cấu hình là đúng; chỉ có mặc định khác tài liệu. | FACT | Mặc định 120 khi tạo rule nếu không gửi (DTO/`addRule`), hoặc ghi rõ "null = không hạn" trong mô tả API. |
| AMN-09 | Low | `amn/booking.service.ts:151-170`; DBML `amenity_rule` | BR-794 có "1 lượt chờ cùng lúc" (giữ chỗ) nhưng không được cài, và DBML không có cột cho nó. | FACT (BR-794 process-catalog dòng 870) | Không tự thêm cột; ghi vào mục ASK của PR (cần người dùng xác nhận ý nghĩa và có cài trong MVP không). |
| AMN-10 | Low | `amn/booking.service.ts:150`, `:271` | `residencyOf` đọc quan hệ qua `ResidencyReader` trên **kết nối pool khác** trong khi giao dịch đặt đang giữ khóa amenity + advisory. Đúng về ngữ nghĩa (đọc sau khi có khóa nên thấy quan hệ đã commit kết thúc), nhưng mỗi lượt đặt dùng 2 kết nối; khi pool cạn có thể treo chờ lẫn nhau. | FACT (đọc mã); rủi ro tải = ASSUMPTION | Chấp nhận cho 2 tòa; hoặc đọc `residency` bằng `tx.db` (cùng giao dịch). |

**Đã kiểm, không có vấn đề (FACT, đọc mã trừ khi ghi khác):**
- **EXCLUDE slot:** `amenity_booking_no_overlap` trên `blocked_range` đã gồm đệm, chỉ áp `slot_exclusive AND status IN (requested, confirmed)`; `btree_gist` có từ `20261030150000`; 23P01 ⇒ 409 `SLOT_TAKEN`. Hủy/đóng/hết cư trú đổi `status` nên slot được giải phóng.
- **Sức chứa:** `INSERT … ON CONFLICT DO NOTHING` rồi `UPDATE … WHERE booked + n <= …` (READ COMMITTED re-check), CHECK `booked BETWEEN 0 AND capacity` làm lưới an toàn; n = 1 + khách.
- **Quota:** đếm sau `pg_advisory_xact_lock(hashtextextended('amn.quota:<unit>'))`, snapshot câu lệnh mới nên thấy lượt đã commit; cửa sổ tuần ISO/tháng tính theo giờ VN (+7 cố định, không DST); số lượt/kỳ lấy từ rule hiệu lực theo ngày của lượt.
- **Hủy CAS:** `UPDATE … WHERE status IN (requested, confirmed) RETURNING` rồi mới `releaseSeats`; hủy lặp/đồng thời trả chỗ đúng một lần (test `:564`). Lượt quá hạn ⇒ 422 `CANCEL_WINDOW_PASSED` đúng seq-02.
- **Khóa/deadlock:** đặt = amenity `FOR SHARE` → advisory(unit) → `amenity_slot_load`; đóng bảo trì = amenity `FOR UPDATE` → các booking `ORDER BY id FOR UPDATE` → `releaseSeats` theo thứ tự (amenity, slot); handler = advisory(unit) → booking `ORDER BY id FOR UPDATE` → `releaseSeats` có thứ tự; job dùng `SKIP LOCKED`. Không tìm thấy chu trình chờ. (ASSUMPTION: giao dịch RES phát `ResidencyEnded` chỉ giữ khóa hàng `residency`/approval, mà luồng đặt không lấy.) Đặt đua với đóng bảo trì: hoặc bị quét hoặc nhận `AMENITY_CLOSED` (test `:640`).
- **Race kết thúc cư trú:** nếu đặt giữ advisory trước, handler (chạy trong giao dịch RES) chờ rồi quét lượt vừa commit (`start_at >= max(ngày sau valid_to, now)`); nếu RES giữ trước, luồng đặt đọc lại quan hệ sau khóa và nhận 404. Lỗ hổng duy nhất còn lại là AMN-04 (ngày tương lai).
- **Idempotency:** claim trong cùng giao dịch, endpoint chuẩn hóa có id, body băm; replay trả phản hồi cũ, khác body ⇒ 422 (test `:537`). Lỗi nghiệp vụ rollback cả claim.
- **Phạm vi quyền:** `book` kiểm `apartment` theo căn + tòa của tiện ích (khác tòa ⇒ 404, NT-C7); ngoài phạm vi ⇒ 404 (NT-C1, `policy.service.ts` `out_of_scope`); `amenity.configure` chỉ SYSADMIN; tiện ích chung (building null) chỉ BQL_HEAD global đóng được (fail closed); danh sách: BQL thấy `debt_warning`, HC chỉ thấy `requested`, cư dân chỉ căn mình.
- **PII:** audit chỉ có id, trạng thái, số khách, tên tiện ích; DTO không có người đặt/`residency_id`; `reason` đóng bảo trì chỉ vào nội dung thông báo.
- **Không phí/cọc:** không có cột phí/cọc/phạt (test `:348`); nợ chỉ sinh `staff_alert booking_debt_warning`, không chặn. Không route mở cửa/thiết bị (FR-AMN-09).

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| AMN-01 | ACCEPT | Đọc api-contract §5; booking bắt buộc key | `idempotent(..., required=true)` cho đặt chỗ → 400; test AMN-01 |
| AMN-02 | ACCEPT | api-contract §2; mẫu TKT | 422 `RESIDENCY_AMBIGUOUS`, nhận `residency_id` tùy chọn; test AMN-02 |
| AMN-03 | ACCEPT (phương án không CR) | Giữ DBML `[start-đệm,end+đệm)` | Lưới = slot + 2×đệm ở `checkWindow` và availability; test sửa. Phương án một phía cần CR: để người dùng quyết |
| AMN-04 | ACCEPT | Lượt đặt sau valid_to phải bị chặn | `residencyOf` kiểm hiệu lực ở ngày của lượt đặt |
| AMN-05 | DEFER | Thông báo cho người đã hết cư trú không còn người nhận hợp lệ | Chỉ audit; ghi trong PR |
| AMN-06 | DEFER | Mặc định theo căn, khớp quota theo căn (AF-027) | Chờ người dùng |
| AMN-07 | DEFER | Rule đổi sức chứa giữa chừng là ca hiếm | Ghi PR |
| AMN-08 | DEFER | SRS giữ chỗ 2 giờ; cấu hình qua `cancel_before_minutes` của rule | Ghi PR: nhập 120 khi cấu hình |
| AMN-09 | DEFER | DBML không có cột; chờ người dùng | Không cài MVP |
| AMN-10 | DEFER | Đúng về mặt khóa; chỉ tốn kết nối | Không đổi |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| AMN-01 | YES | `booking.service.ts:110-118` gọi `idempotent(..., true)`; `amn.idempotency.ts:27-31` ném 400 `BAD_REQUEST` (field `Idempotency-Key`); test `amenity.test.ts:477`. Còn Low: `amn.controller.ts:134` vẫn `@ApiHeader(required: false)` nên OpenAPI lệch contract; sửa `required: true` + `npm run openapi`/`api:client` khi tiện. |
| AMN-02 | YES | DTO `residency_id?` (`amn.dto.ts:157-163`, `@Matches(ID)`); `residencyOf` (`booking.service.ts:285-311`) lọc theo `actor.personId` + căn + hiệu lực ⇒ id lạ/không thuộc người gọi ⇒ 404, >1 quan hệ không gửi ⇒ 422 `RESIDENCY_AMBIGUOUS`; test `:487` phủ cả 3 nhánh. |
| AMN-03 | YES | Phương án không CR: `pitch = slot + 2×đệm` ở `checkWindow` (`booking.service.ts:277`) và availability (`amenity.service.ts:339-340`); `blocked_range` vẫn hai phía đúng DBML; test `:368-369` (19:00 ⇒ 422 lệch lưới, 19:30 ⇒ 201). Ý nghĩa đệm (một phía + CR) vẫn chờ người dùng (Needs the user). |
| AMN-04 | YES (mã) | `residencyOf` lọc thêm `isEffectiveResidency(r, localDate(start))` (`booking.service.ts:294`, `amn.common.ts:118-122`) ⇒ lượt sau `valid_to` bị chặn. Khác gợi ý: trả 404 thay vì 422 `after_residency_end` (an toàn, kém rõ cho người dùng). Còn Low: test `:487` mang tên AMN-04 nhưng **không** có ca `valid_to` nào; nên thêm một ca. |
| AMN-05 | DEFER chấp nhận | Lý do chưa trọn (người cùng căn còn hiệu lực vẫn có thể nhận) nhưng là Low; brief/PR phải ghi rõ "chỉ audit, chưa thông báo" để không lệch FR-AMN-08 ngầm. |
| AMN-06 | DEFER chấp nhận | Giữ theo căn; chờ người dùng (Needs the user). |
| AMN-07 | DEFER chấp nhận | Ghi giới hạn vào PR. |
| AMN-08 | DEFER chấp nhận | Ghi PR: nhập 120 khi cấu hình. |
| AMN-09 | DEFER chấp nhận | Chờ người dùng; không cài MVP. |
| AMN-10 | DEFER chấp nhận | Chấp nhận cho 2 tòa. |

## Needs the user
- **AMN-03 (ý nghĩa đệm, chạm DBML baseline):** mặc định = CR tài liệu: `blocked_range = [start, end + đệm)` và bước lưới = slot + đệm. Phương án không CR: giữ hai phía, bước lưới = slot + 2×đệm.
- **AMN-06 (ai được hủy):** mặc định = mọi cư dân hiệu lực của căn (nhất quán quota theo căn, AF-027/AQ-12).
- **AMN-09 (BR-794 "1 lượt chờ cùng lúc"):** mặc định = không cài trong MVP, ghi DEFER cho tới khi người dùng xác nhận.
- Các ASK sẵn có trong brief (đơn vị quota, endpoint no-show, endpoint từ chối) không đổi.

## Checkpoint
Done: review S12 tại `7e228e8`, 24/24 test pass. Kết quả: 0 High, 4 Medium (AMN-01…04), 6 Low. Medium không chặn tính đúng đắn
đồng thời (không đặt chồng, không vượt sức chứa/quota), nhưng AMN-01/02 lệch api-contract và AMN-03/04 sai nghiệp vụ; nên sửa
trước merge (D-110: không còn Medium mở). Next: tác giả trả lời từng dòng, reviewer re-check.
