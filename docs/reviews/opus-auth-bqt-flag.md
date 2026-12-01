# Review — nhánh `claude/auth-bqt-flag` (khóa BQT theo cấu hình, D-134 (5))

- Người review: opus-architect (read-only). Đã review: thay đổi chưa commit trên `claude/auth-bqt-flag`, base `main` b7d1ec0, ngày 13/11/2026.
- Phạm vi: `platform/approval/bqt-switch.ts`, `approval-config.ts`, `auth/policy/types.ts` (`SwitchBqtStepFlag`),
  `default-approval-settings.ts`, `approval.module.ts`, `auth.module.ts`, `app.module.ts`, migration
  `20261113180000_auth_bqt_step_config.sql`, `test/auth/bqt-step.test.ts`. Không chạy test (DB dùng chung đang bận).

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
- M1: sửa (người dùng chọn mặc định, 13/11/2026): bước BQT đã tạo vẫn quyết định được khi công tắc tắt; công tắc chỉ chặn TẠO bước 2 (`ApprovalSettingsPort.bqtStepEnabled`). Code: `OpenBqtStepFlag` (auth/policy/types.ts) thay `SwitchBqtStepFlag`, Policy không đóng `*_bqt`. Bước 7 security §3 vẫn đúng ở nghĩa "bước BQT chỉ tồn tại khi bật lúc tạo"; ô `D (nếu bật)` (security §5.2) nay hiểu là bật lúc tạo bước. Test: `bqt-step.test.ts` (Policy luôn mở, settings theo công tắc, cache); `test/mnt` dùng cờ mở như production: BQT_REP duyệt kế hoạch khi công tắc tắt ⇒ 403 (action `maintenance_plan.approve` của bước 1), khi bật mà bước 1 chưa xong ⇒ 403; `test/cfg/config-write` (cờ thật) BQT_REP duyệt đề nghị bước 1 ⇒ 403. Lô phí/thay thế/điều chỉnh: chặn bằng trạng thái đối tượng và `ApprovalPort` (opus re-check bên dưới).

## Re-check M1 (opus, 13/11/2026)
- Phạm vi: nhánh `claude/auth-bqt-flag` (HEAD 27bd376), chỉ đọc code; không chạy test/DB.
- Kết luận: **M1 đã giải quyết**; M2 hết tác dụng (Policy không còn đọc công tắc). Không có High/Medium mới. **Không chặn merge.**

### Đã kiểm: mọi `*_bqt` cần một bước 2 PENDING
- Chốt chung: `pg-approval.service.ts:191` (chỉ `pending`, `APPROVAL_NOT_PENDING`) và `:200` (vai trò người duyệt phải chứa `step_role`).
  Không có bước 2 thì BQT_REP không có hàng nào để quyết định.
- Lô phí: `fee/batch.service.ts:717` (status `pending_bqt`) + `:721` `pendingStep(…, 2)`; trả về `:765-781` (khớp `step_role`,
  chỉ `review` được rút) ⇒ BQT_REP gặp bước 1 (vai trò BQL) thì nhận `FORBIDDEN_STEP`.
- Thay thế thông báo: `fee/replacement.service.ts:447`, `:452`; trả về `:483-492`, cùng quy tắc.
- Điều chỉnh: `pay/adjustment.service.ts:563-565` (bước pending thấp nhất), `:619` (`approve_bqt` chỉ khi bước 2 là bước hiện tại).
- Kế hoạch bảo trì: `mnt/plan.service.ts:234-245` và `:256-263` (bước từ phê duyệt pending, `!pending` ⇒ lỗi).
- Đề nghị cấu hình: `cfg/change-request.service.ts:158-168` (action theo `step_role` của bước pending).
- `grants.ts` chỉ có 4 action `_bqt` (dòng 28, 69, 75, 106), đều đi qua các chốt trên. `@RequireAction('fee_notice.approve_bqt')`
  ở `fee.controller.ts:179`, `:359` còn bị chốt trong service.

### Danh sách
- `read_for_approval` không kết thúc bằng `_bqt` nên trước đây công tắc cũng không đóng nó. Danh sách không đổi: lô `batch.service.ts:173-186`
  (dùng `read`/`read_for_approval`, lọc `pending_bqt|approved|issued`), thông báo `notice.service.ts:190`, điều chỉnh
  `adjustment.service.ts:851-886` (`approve_bqt` cũng bị gắn `bqtOnly`, lọc từng hàng), tệp `pay.files.ts:67`. Không thấy lộ thêm.

### Low
- L-R1: `tests/authz/harness/policy.test.ts:143-151` vẫn khẳng định Policy từ chối `bqt_step_disabled` với cờ mặc định (đóng), còn
  production dùng `OpenBqtStepFlag`. Test vẫn qua nhưng kiểm một cấu hình không chạy thật. Đề xuất: đổi thành kiểm `OpenBqtStepFlag` ⇒ allow,
  hoặc ghi rõ "chỉ là cờ mặc định của harness". Nhánh `policy.service.ts:64`, `:88` giờ chỉ dùng cho harness.
- L-R2: tên `describe` ở `apps/api/test/auth/bqt-step.test.ts:45` còn nhắc `SwitchBqtStepFlag` (class đã bỏ).
- L-R3: lỗi đọc ⇒ `BqtSwitch` trả `false` ⇒ tạo chuỗi chỉ một bước (giám sát ít hơn), chỉ có log. Rủi ro thấp: lỗi DB thường làm hỏng luôn
  giao dịch tạo. Cache 5 s chỉ ảnh hưởng việc tạo: bước tạo theo giá trị cũ vẫn quyết định được ⇒ vô hại.
- Chưa kiểm (ASSUMPTION): lời văn security §3 bước 7, `permission-matrix.json`/api-contract về "công tắc chặn `*_bqt`"; fixture NT-A
  (`tests/authz/fixtures/*.json`) chạy với cờ nào. Tác giả nên grep và cập nhật trước khi merge nếu có câu nào nói Policy đóng `*_bqt`.

### Checkpoint
Done: re-check M1. Quyết định: không. Next: tác giả xử lý L-R1, L-R2 (tùy), rà lời văn tài liệu; merge khi CI xanh.

## Author response — re-check M1
- L-R2: sửa (tên `describe`). L-R1: giữ; `tests/authz/harness/policy.test.ts` kiểm cờ mặc định đóng của harness (lớp `ClosedBqtStepFlag` còn tồn tại), không phải cấu hình production.
- L-R3: chấp nhận; lỗi đọc công tắc ⇒ chuỗi một bước, có log (ghi nhận).

## Re-check 2 (opus, 13/11/2026, head 5382e58)
- Phạm vi: đọc mã, không chạy test. `mnt` plan và đề nghị cấu hình: BQT_REP không quyết định được khi chưa có bước 2 (hành động theo bước đang chờ, chốt `pending` + `step_role`). Xác minh OK. `BqtSwitch`: tắt khi chưa gắn/lỗi, gắn một lần, một thể hiện, cache chỉ đáp án tốt, tầng sạch.
- **H1 (High):** `PgApprovalService.create` thêm bước 2 BQT_REP cho MỌI loại đối tượng khi công tắc bật. Residency, vehicle, khóa kỳ đồng hồ chỉ xong khi `chainApproved`, BQT_REP không có action cho các luồng đó ⇒ kẹt vĩnh viễn (khóa kỳ chặn lập hóa đơn); mtr correction/replacement, thông báo, đính chính phí để lại bước 2 mồ côi ⇒ tạo mới 409 `APPROVAL_PENDING`. Trước PR này không lộ vì công tắc luôn tắt.
- Low: lời văn cũ trong `bqt-switch.ts`, `approval-config.ts`, migration, `security-design` §5.2, `ui-flows` UF-T2; `policy.test.ts:143-151` giữ (harness).

## Author response — re-check 2
- H1: sửa. `CreateApprovalRequest.bqtEligible?` (mặc định false); `PgApprovalService.create` chỉ thêm bước 2 khi `bqtEligible === true` và công tắc bật. Đặt `bqtEligible: true` ở đúng 5 luồng có action `*_bqt`: đề nghị cấu hình, lô phí, thay thế thông báo phí, điều chỉnh (2 chỗ tạo), kế hoạch bảo trì. Test mới `test/platform/approval/approval.test.ts` (bật công tắc, `bqtEligible:false` ⇒ một bước, chuỗi hoàn tất); các test hiện có của 5 luồng vẫn qua.
- Low: sửa lời văn ở 5 nơi trên; giữ `policy.test.ts` (L-R1).
- Kiểm cục bộ (DB riêng, tuần tự): `typecheck`, `lint`, `format:check`, `deps:check`, `test:authz` (58) PASS; vitest `platform/approval` 20, `auth/bqt-step` 7, `mnt/maintenance` 17, `cfg` 18, `fee/batch` 7, `fee/replacement` 9, `fee/correction` 13, `pay/adjustment` 14, `pay/payer-link` 12 PASS. Chưa chạy lại cục bộ: `npm test` toàn bộ, `build` (CI là cổng).

## Re-check H1 (opus, head 025e8d2)
- Chỉ đọc mã. **H1 đã giải quyết; không có High/Medium mới.**
- Bước 2 chỉ tạo khi `bqtEligible === true` và công tắc bật. 16 chỗ gọi `approvals.create`: 6 chỗ (5 luồng) đặt cờ, đều có đường quyết định bước 2; 10 chỗ còn lại không đặt. `cancelPending` còn lại ở `mnt/asset`, `mtr/change`, `pay/payer-link` không còn chạy tới, vô hại.
- Sau adbcdcc: `test/mtr/meter-changes.test.ts` sửa kỳ vọng còn một dòng duyệt (D-077: BQL tự duyệt danh mục đồng hồ, không có bước BQT).
- Low: chưa có test chốt tập 6 chỗ đặt cờ; chú thích cũ ở `policy.service.ts` bước 7.

## Author response — re-check H1
- Chú thích `policy.service.ts`: sửa. Test chốt tập chỗ đặt cờ: không thêm (cận ngày bảo vệ; mỗi luồng có test riêng), ghi nhận.
