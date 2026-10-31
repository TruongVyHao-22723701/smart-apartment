# Fixture kỳ vọng NT-A2 — T08-L0A-14

18 tệp JSON, 145 action × 9 vai trò = 1305 cặp chuẩn; 215 ca ngoài phạm vi
bổ sung, tổng 1520 dòng. Mỗi dòng có nguồn ở `note`. Kỳ vọng viết độc lập từ
SRS §3 (số hàng tính từ “Hồ sơ căn hộ/cư dân”, bắt đầu 1) và security §5;
không import hoặc đọc mã Policy để viết kỳ vọng, không sinh quyền từ
`permission-matrix.json`. Ma trận chỉ dùng kiểm danh sách action và đối chiếu.
Kết quả so ma trận bên dưới chỉ chứng minh fixture khớp ma trận và quy tắc
phạm vi. Vì grants của Policy cũng dùng ma trận, NT-A **không tự phát hiện
lỗi ánh xạ SRS → ma trận**; phần này cần người rà NT-A2. Không dùng một
script/bảng thủ công không có trong repo làm bằng chứng tái lập độc lập.

**Bản nguồn đối chiếu:**
`origin/main@824ce083ea68c57a3671ac4ac7ff6f6e5c879b52` (31/10/2026).
SEC-08(b) được người dùng xác nhận và ghi D-099 ở
[PR #50](https://github.com/TruongVyHao-22723701/smart-apartment/pull/50): BQL
thu hồi QR trong tòa mình, tòa khác bị chặn, HC không được thu hồi. Fixture
áp đúng xác nhận này; không sửa baseline của Claude. SEC-08(a)/(c) vẫn là
diễn giải PROPOSAL của security §5.2; ca tương ứng ghi nhãn trong `note`.

## Phạm vi ca kiểm

- Mỗi cặp có ca chuẩn `unit`, `building` hoặc `project`; vai trò không được
  cấp action bị chặn. SYSADMIN không mặc nhiên có quyền nghiệp vụ.
- Cặp được phép có ca `other-unit` (cư dân), `other-building` (staff) hoặc
  `building` cho action chỉ ở cấp project; ca ngoài phạm vi bị chặn. Status
  404 theo security §3 bước 5–6. 10 ca vai gắn tòa gọi action cấp project
  giữ 403 theo api-contract §3 + phạm vi project của ma trận, gắn nhãn
  **PROPOSAL L6-10** (cần vai global); không lấy harness/Policy làm nguồn.
  1089 ca không được cấp action, có đối tượng trong phạm vi hợp lệ, ghim
  `status: 403` theo api-contract §3; không còn nhận cả 403 lẫn 404.
  Ngoại lệ đã rà: `ai.faq.ask` không có đối tượng căn để tạo ca `other-unit`;
  FR-AI-09 kiểm ở dựng ngữ cảnh A2 (NT-G5, S17), không ở Policy (security §4).
- BQT giả định bước BQT bật theo D-018, như harness. BQT chỉ đọc tổng hợp
  và duyệt bước của mình; không suy rộng quyền sang action vận hành.
- Harness dùng tài nguyên/quan hệ giả lập. Quan hệ assignee/ca, maker-checker,
  trạng thái nghiệp vụ, trường PII và quan hệ RES thật không được chứng minh
  chỉ bởi fixture này; các consumer và NT chuyên biệt vẫn phải kiểm riêng.

## Khác nhau cần người rà

`python tests/authz/compare_fixture.py`: đủ 1305 cặp, 1520 dòng, không action
lạ, không thiếu cặp; 0 khác nhau so với quyền ma trận + phạm vi được script
diễn giải. Kết quả so ma trận không thay thế so với Policy.

Người rà NT-A2 cần đối chiếu: 216 dòng allow với SRS §3; 20 dòng PROPOSAL
SEC-08(a)/(c); 10 ca 403 cấp project (PROPOSAL L6-10); QR D-099 ở `qr.json`
(BQL cùng tòa/tòa khác, HC không được thu hồi); và việc bỏ ca
`RESIDENT × ai.faq.ask` other-unit. Review #57 đã đối chiếu mẫu; người dùng
đã chấp nhận NT-A2 theo kiểm mẫu đó (D-104) và chốt seed BQL global (D-105).

| Cặp / ca                                | Kết luận                                                              | Nguồn / ý kiến                                                                                                                                                                                                                                                                                                    |
| --------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RESIDENT` × `ai.faq.ask`, `other-unit` | Đã rà — ngoài phạm vi Policy; bỏ ca không tồn tại, giữ `unit → allow` | Security §4 không có đối tượng căn; api-contract §8.13: `POST /ai/faq/ask` không có id căn. FR-AI-09 vẫn kiểm tại dựng ngữ cảnh A2, NT-G5 bắt buộc ở S17. [Kết luận Claude trên #48](https://github.com/TruongVyHao-22723701/smart-apartment/pull/48#issuecomment-6538909954), Codex đã đối chiếu tài liệu nguồn. |

Ca BQL thu hồi QR cùng tòa / tòa khác và HC bị chặn đã có trong `qr.json`
theo D-099. Không đổi Policy/harness hoặc gỡ cờ fixture của CI. Việc bỏ ca
FAQ không nới quyền hay thay yêu cầu FR-AI-09; không coi fixture là bằng
chứng đã kiểm chống rò dữ liệu A2. Review toàn bộ PR vẫn cần thực hiện.

## Chạy và đối chiếu

`python tests/authz/compare_fixture.py` chỉ đọc dữ liệu, in bảng mọi lệch,
exit 1 khi thiếu cặp, action lạ, dòng sai hoặc khác kỳ vọng. Có tùy chọn
`--fixtures`/`--matrix` để kiểm các control bên ngoài repo; không ghi file.
Script cũng từ chối deny thiếu/sai status (403 trong phạm vi, 404 ngoài
phạm vi tòa/căn) và allow có status từ chối. Mã HTTP lấy từ tài liệu, không
suy ra từ phản hồi của Policy để thay kỳ vọng.
`npm run test:authz` chạy harness gốc, không đặt `AUTHZ_ALLOW_MISSING_FIXTURE`.
Kết quả kiểm thực tế và giới hạn môi trường được ghi trong PR.

**Kiểm lại sau kết luận FAQ (31/10/2026):** `compare_fixture.py` đủ 1305 cặp,
1520 dòng, 0 lệch/thiếu/lỗi; `npm run test:authz` đạt **58/58**, 5/5 tệp,
không đặt cờ bỏ fixture và đặt `CI=true` để thiếu DB phải thất bại. PG 17.10
riêng ở cổng 55441 đã reset và chạy 7 migration; không dùng DB chính.
Lint và format đạt; `scripts/check.ps1` đạt (doc 0 ERROR/2 WARN có sẵn,
decision-log 0 lỗi, secret scan sạch). Không chạy lại full test/build/typecheck
ứng dụng vì chỉ sửa fixture và README; CI và review toàn bộ PR vẫn cần đạt.

## Checkpoint

- **Đã xong:** fixture độc lập đủ cặp và ca phạm vi, script so sánh chỉ đọc;
  xác minh D-099; xử lý ca FAQ theo kết luận đã đối chiếu nguồn.
- **Quyết định:** không sửa APPROVED/Policy/harness/STATE/queue, không thêm gói.
- **Còn mở:** review toàn bộ PR; SEC-08(a)/(c) vẫn PROPOSAL; NT-G5 ở S17.
- **Bước tiếp:** cập nhật bằng chứng trong PR rồi chuyển khỏi draft;
  Claude review/re-check khi CI xanh trước merge và gỡ cờ CI
  ở PR riêng sau merge. Codex không tự nghiệm thu hay merge.

**Checkpoint trả lời review #57 (31/10/2026):** L14-01 sửa nguồn 10 ghi chú,
L14-02 ghim 1089 status 403, L14-03 ghi rõ giới hạn SRS → ma trận và danh sách
người rà. Không đổi allow/deny/phạm vi. L14-04 DEFER sang L0A-13: ví dụ
`ticket.close` không có trong ma trận là lệch tài liệu APPROVED cần CR;
không sửa security-design ở PR fixture. Tiếp: reviewer re-check Author response;
NT-A2 và seed global sau đó được người dùng chốt ở D-104/D-105 (PR #62).

**Kiểm thực tế sau sửa:** `compare_fixture.py` đủ 1305/1305 cặp, 1520 dòng,
0 lệch/thiếu/lỗi; đối chiếu Git xác nhận cả 1520 bộ role/action/scope/expected
không đổi. Ba control cố ý bỏ status/đổi 403 thành 404/đổi 404 thành 403 đều
bị script từ chối. `npm run test:authz` PASS 58/58, không bỏ fixture, `CI=true`,
PG 17.10 riêng cổng 55441. `format:check` PASS; `scripts/check.ps1` PASS
(doc 0 ERROR/2 WARN có sẵn, decision-log 0 lỗi, secret scan sạch).
