# Review — nhánh `claude/auth-bqt-flag` (khóa BQT theo cấu hình, D-134 (5))

- Người review: opus-architect (read-only). Đã review: thay đổi chưa commit trên `claude/auth-bqt-flag`, base `main` b7d1ec0, ngày 13/11/2026.
- Phạm vi: `platform/approval/bqt-switch.ts`, `approval-config.ts`, `auth/policy/types.ts` (`SwitchBqtStepFlag`),
  `default-approval-settings.ts`, `approval.module.ts`, `auth.module.ts`, `app.module.ts`, migration
  `20261113160000_auth_bqt_step_config.sql`, `test/auth/bqt-step.test.ts`. Không chạy test (DB dùng chung đang bận).

## Kết luận
Hướng thiết kế (một nguồn `BqtSwitch`, app gắn reader, mặc định tắt khi lỗi) đúng và deps sạch. Có **2 Medium phải sửa trước khi merge**
(M1, M2), 1 Medium nên sửa (M3), 1 Medium thiếu test (M4). Không có High.

## Medium

### M1. Tắt BQT khi còn bước 2 đang chờ làm kẹt đề nghị vĩnh viễn (rủi ro mới do thay đổi này)
- Tệp: `auth/policy/policy.service.ts:64` (cổng `*_bqt`), `modules/cfg/change-request.service.ts:166-169` (bước đang chờ = `BQT_REP` ⇒
  action `config.fee.approve_bqt`), `:230-239` (mỗi khóa/tòa chỉ một đề nghị `pending`), `pg-approval.service.ts:118` (bước 2 được tạo khi bật).
- Kịch bản: khóa đang bật ⇒ đề nghị X tạo 2 bước. Một đề nghị đặt `approval.bqt_step_enabled=false` được duyệt, có hiệu lực ngày D.
  Từ ngày D, `enabled()` = false ⇒ mọi `*_bqt` bị từ chối, nên BQT **không duyệt và cũng không từ chối được** bước 2 của X (từ chối cũng qua
  `decide` với action `_bqt`). X kẹt `pending` mãi mãi; kiểm tra trùng ở `:230-239` chặn luôn mọi đề nghị mới cho khóa/tòa đó; không có
  đường hủy/rút đề nghị (đã grep, không có `cancel`/`withdraw`). Quy tắc D-062 (EFFECTIVE_DATE_PAST, `:183`) bắt "từ chối rồi đề nghị lại",
  nhưng không ai từ chối được. Trước thay đổi này không xảy ra vì bước 2 không bao giờ được tạo.
- Đề xuất (PROPOSAL): bước BQT đã được tạo khi khóa bật là bằng chứng hợp lệ. Mặc định khuyến nghị: Policy chỉ dùng công tắc để chặn
  *tạo mới* bước 2 (đã có ở `pg-approval.service.ts:118`); với `decide` một bước `BQT_REP` đã tồn tại thì không chặn bằng công tắc (vai
  `BQT_REP` + phạm vi tòa vẫn kiểm như cũ). Cách tối thiểu nếu muốn giữ cổng ở Policy: khi áp dụng giá trị `false` cho khóa này, từ chối (409)
  nếu còn `approval_request` `pending` có `step_role = 'BQT_REP'`, và bắt `effective_from` = hôm nay (không thì đề nghị tạo giữa ngày duyệt và
  ngày hiệu lực vẫn kẹt). Cần người dùng chọn; mặc định = cách thứ nhất.

### M2. Cờ Policy (cấp dự án) và settings duyệt (cấp tòa) có thể lệch nhau
- Tệp: `approval-config.ts:19` truyền `buildingId`; `pg-config.reader.ts:39-44` ưu tiên bản ghi cấp tòa; `types.ts:132` gọi `isOn(t, null)`.
- Kịch bản: có bản ghi `config_value` cấp tòa `true` cho khóa (không qua API vì `change-request.service.ts:412` chặn khóa cấp dự án, nhưng
  qua seed/migration/SQL tay vẫn được, DB không có ràng buộc). Khi đó settings tạo bước 2 cho tòa đó, Policy (đọc cấp dự án = tắt) từ chối
  `*_bqt` ⇒ kẹt như M1. Ngược lại: dự án bật, tòa `false` ⇒ Policy mở `_bqt` nhưng không tạo bước 2 (vô hại). Test
  `bqt-step.test.ts:134-177` còn **ghi nhận đúng trạng thái lệch này là hành vi mong muốn**, trái với chú thích "two can never disagree"
  (`bqt-switch.ts:11`).
- Sửa: khóa là `scope_level='project'` ⇒ `readBqtStep` luôn đọc `null` (bỏ tham số tòa hoặc bỏ qua nó), cả hai đường dùng cùng câu hỏi. Sửa
  test: giá trị cấp tòa phải bị bỏ qua.

### M3. `SwitchBqtStepFlag.enabled()` mở giao dịch lồng (kết nối thứ hai) bên trong giao dịch đang mở
- Tệp: `types.ts:132`; gọi từ `change-request.service.ts:168-169` bên trong `this.tx.run` đang giữ khóa `FOR UPDATE` (`:154-157`).
- Mỗi `decide` bước BQT tốn thêm 2 giao dịch (authorizeAction + scopeFor), mỗi cái một kết nối pool trong khi kết nối ngoài vẫn giữ. Pool
  `pg` mặc định max 10, `connectionTimeoutMillis: 2000` (`platform/db/db.module.ts:25`): với ≥10 yêu cầu đồng thời như vậy, lấy kết nối
  trong hết hạn sau 2 s ⇒ `.catch(() => false)` ⇒ từ chối `bqt_step_disabled` (sai lý do, lỗi hạ tầng bị che thành từ chối nghiệp vụ), sau đó
  `enforcer.refuse` lại mở thêm một giao dịch ghi audit (`enforcer.ts:97`) cũng có thể hỏng ⇒ 500. Không deadlock khóa hàng (đọc
  `config_value`, không đụng hàng bị khóa), nhưng là đói pool có giới hạn thời gian. Tải đồ án thấp nên khả năng thấp; mẫu lồng giao dịch đã có
  sẵn ở `refuse`, thay đổi này nhân nó lên.
- Đề xuất: cache trong bộ nhớ theo ngày nghiệp vụ, TTL ngắn (30–60 s) trong `SwitchBqtStepFlag` (hoặc `BqtSwitch` cho đường Policy), xóa cache
  khi CFG áp dụng khóa này; ghi log cảnh báo khi rơi vào nhánh fail-closed (hiện nuốt lỗi im lặng ở `types.ts:132` và `bqt-switch.ts:25`).

### M4. Thiếu test chứng minh cờ Policy thực sự được gắn
- `bqt-step.test.ts:179-181` chỉ khẳng định `false`, cũng là kết quả khi chưa gắn reader ⇒ không phát hiện được lỗi DI (ví dụ hai thể hiện
  `BqtSwitch`). Thêm: `expect(app.get(BqtSwitch))` là cùng thể hiện mà settings và flag dùng, hoặc gắn reader giả qua `app.get(BqtSwitch)` rồi
  kiểm `flag.enabled()` = true và `PolicyService.decide(BQT_REP, 'config.fee.approve_bqt')` = allow / tắt = `bqt_step_disabled`. Thêm test kịch
  bản M1 (bước 2 tạo khi bật, sau đó tắt) sau khi chọn cách sửa.

## Low (ghi nhận, không chặn)
- `BqtSwitch.bind` là public và ghi đè được nhiều lần (`bqt-switch.ts:17`): module bất kỳ có thể `bind(() => true)`. Nên chỉ cho gắn một lần
  (gắn lần hai ⇒ throw).
- `auth/policy/types.ts` nay chứa lớp `@Injectable` có DI; nên tách ra tệp riêng (`bqt-flag.ts`).

## Đã kiểm, ổn
- Phê duyệt cấu hình: khóa `requires_approval=true`; người duyệt bước 1 là `BQL_HEAD` (`change-request.service.ts:37`), maker ≠ checker
  (`:170`). Khi BQT đang bật, đề nghị tắt cần thêm bước BQT ⇒ không hạ cấp đơn phương được qua API. Bật BQT là thêm kiểm soát, không nâng quyền.
  Đường ghi `config_value` trong mã chỉ có `change-request.service.ts`. ASSUMPTION: D-018 cho phép BQL_HEAD duyệt việc bật (chưa kiểm SRS).
- Giá trị sai kiểu (`text`) ⇒ `typed()` ném ⇒ `BqtSwitch` trả `false` (fail closed), có test.
- Ngày nghiệp vụ: reader dùng `clock.today()` mỗi lần gọi, Policy cũng dùng `Clock` ⇒ đúng quy ước, không có `new Date()`.
- Phụ thuộc: `platform` không import CFG/auth; `auth` → `platform` (L1→L0); `approval-config.ts` ở tầng app. `BqtSwitch` chỉ được cung cấp ở
  `ApprovalModule`, chỉ `PlatformModule` (@Global) import ⇒ một thể hiện.
- Migration xếp sau migration mới nhất trên `main` (`20261113140000`).

## Checkpoint
Done: review. Quyết định cần người dùng: cách sửa M1 (mặc định: bước BQT đã tồn tại thì được quyết định dù công tắc tắt). Next: tác giả sửa
M1–M4, opus re-check (thay đổi auth/Policy bắt buộc opus review theo D-118).

## Author response
- M2: sửa. Reader luôn đọc cấp dự án (`building null`); settings bỏ qua tòa; test: hàng cấp tòa lạc không mở bước BQT.
- M3: sửa. `BqtSwitch` giữ đáp án tốt 5 giây (theo `Clock`), lỗi không cache, có log; `bind` chỉ một lần (Low).
- M4: sửa. Test dương/âm cho `PolicyService` với `SwitchBqtStepFlag` (bật/tắt/chưa gắn/lỗi) và test cache.
- M1: CHƯA sửa, chờ người dùng (ASK bảo mật). Tắt công tắc khi đã có bước 2 treo làm kẹt đề nghị vì Policy từ chối mọi `*_bqt`. Mặc định đề xuất của reviewer: công tắc chỉ chặn TẠO bước 2 mới, bước đã có vẫn quyết định được (đổi security §3 bước 7, cần opus re-check). Cho tới đó: chỉ bật khi chấp nhận không tắt lại, hoặc tắt khi không còn bước 2 treo.
