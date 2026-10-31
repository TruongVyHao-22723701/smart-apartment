# Fixture kỳ vọng NT-A2 — T08-L0A-14

18 tệp JSON, 145 action × 9 vai trò = 1305 cặp chuẩn; 216 ca ngoài phạm vi
bổ sung, tổng 1521 dòng. Mỗi dòng có nguồn ở `note`. Kỳ vọng viết độc lập từ
SRS §3 (số hàng tính từ “Hồ sơ căn hộ/cư dân”, bắt đầu 1) và security §5;
không import hoặc đọc mã Policy để viết kỳ vọng, không sinh quyền từ
`permission-matrix.json`. Ma trận chỉ dùng kiểm danh sách action và đối chiếu.
Script mở rộng bảng kỳ vọng thủ công không phải nguồn ma trận/Policy.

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
  404 theo security §3 bước 5–6; cấp project cần vai global (harness L0A-6).
- BQT giả định bước BQT bật theo D-018, như harness. BQT chỉ đọc tổng hợp
  và duyệt bước của mình; không suy rộng quyền sang action vận hành.
- Harness dùng tài nguyên/quan hệ giả lập. Quan hệ assignee/ca, maker-checker,
  trạng thái nghiệp vụ, trường PII và quan hệ RES thật không được chứng minh
  chỉ bởi fixture này; các consumer và NT chuyên biệt vẫn phải kiểm riêng.

## Khác nhau cần người rà

`python tests/authz/compare_fixture.py`: đủ 1305 cặp, 1521 dòng, không action
lạ, không thiếu cặp; 0 khác nhau so với quyền ma trận + phạm vi được script
diễn giải. Kết quả so ma trận không thay thế so với Policy.

| Cặp / ca                                | Kỳ vọng  | Policy thực tế | Nguồn / ý kiến                                                                                                                                                                                                                                                                                                                                                           |
| --------------------------------------- | -------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `RESIDENT` × `ai.faq.ask`, `other-unit` | deny 404 | allow          | Security §5.2 ghi phạm vi hàng FAQ “unit; project”; SRS FR-AI-09 cấm dữ liệu căn khác. Tuy nhiên SRS §3 ô FAQ chỉ ghi X và security §4 chỉ nói tài liệu đã duyệt, không dữ liệu căn khác. Resource U2 giả lập chưa biểu diễn nội dung câu hỏi hay tài liệu. Giữ nguyên ca đỏ để người rà xác định giới hạn Policy so với AI Gateway; không sửa kỳ vọng chỉ để test xanh. |

PR giữ **draft** vì còn ca đỏ trên; không coi PoC-3/L0A-14 đã đạt. Ca BQL
thu hồi QR cùng tòa / tòa khác và HC bị chặn đã có trong `qr.json` theo D-099.
Không đổi Policy/harness hoặc gỡ cờ fixture của CI.

## Chạy và đối chiếu

`python tests/authz/compare_fixture.py` chỉ đọc dữ liệu, in bảng mọi lệch,
exit 1 khi thiếu cặp, action lạ, dòng sai hoặc khác kỳ vọng. Có tùy chọn
`--fixtures`/`--matrix` để kiểm các control bên ngoài repo; không ghi file.
`npm run test:authz` chạy harness gốc, không đặt `AUTHZ_ALLOW_MISSING_FIXTURE`.
Kết quả kiểm thực tế và giới hạn môi trường được ghi trong PR.

## Checkpoint

- **Đã xong:** fixture độc lập đủ cặp và ca phạm vi, script so sánh chỉ đọc;
  xác minh D-099 và nêu rõ một lệch với Policy, chưa thay kỳ vọng cho khớp mã.
- **Quyết định:** không sửa APPROVED/Policy/harness/STATE/queue, không thêm gói.
- **Còn mở:** người rà kết luận ca FAQ ở trên, SEC-08(a)/(c) vẫn PROPOSAL.
- **Bước tiếp:** người rà từng lệch; sửa đúng tầng theo kết luận được duyệt,
  chạy lại NT-A rồi mới nghiệm thu PoC-3; Claude gỡ cờ CI ở PR riêng sau merge.
