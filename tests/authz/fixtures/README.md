# NT-A2 — chờ xác nhận SEC-08 trước khi viết kỳ vọng

**Trạng thái:** BLOCKED / DRAFT, chưa có fixture JSON và chưa hoàn tất
T08-L0A-14. Theo queue-l0a §3.2 và brief T08-L0A-14: khi SRS §3 mâu thuẫn
`permission-matrix.json`, lập danh sách trong PR, không tự chọn bên nào.

**Bản nguồn đã đối chiếu:**
`origin/main@824ce083ea68c57a3671ac4ac7ff6f6e5c879b52` (31/10/2026), trong worktree
`codex/l0a-14-authz-fixture`. Chưa đọc mã trong `apps/api/src/auth/policy/**`
để viết kỳ vọng; chưa sinh kỳ vọng từ ma trận.

## Khác nhau cần người rà

| Cặp | SRS §3 | Ma trận máy đọc | Nguồn liên quan / ý kiến |
|---|---|---|---|
| `BQL_HEAD` × `access_pass.revoke` | Hàng “Tạo QR khách/shipper”, cột Trưởng/phó BQL = `V`; ký hiệu `V` chỉ xem. Nếu chỉ theo hàng này thì không có quyền thu hồi. | `A[17][1]["BQL"]` chứa `access_pass.revoke` bên cạnh `access_pass.read`; ma trận cấp quyền thu hồi. | SRS FR-QR-06 lại ghi “Thu hồi QR (người tạo hoặc BQL)”. Security §5.2 nêu chính lệch này trong ghi chú “cần xác nhận, SEC-08”; §19 có mặc định BQL được revoke theo FR-QR-06. Chưa chọn allow/deny cho fixture. |

Đường dẫn nguồn (chỉ đọc):

- `docs/requirements/srs-v0.1.md`: §3, hàng QR khách; §4.9, FR-QR-06.
- `docs/design/security-design-v0.1.md`: §5.2, hàng QR khách và ghi chú
  SEC-08; §19, câu hỏi SEC-08.
- `docs/design/permission-matrix.json`: `A[17]` (chỉ số bắt đầu từ 0).
- `docs/poc/poc-results-v0.1.md`: Q1…Q8 đã chốt bởi D-097 không có SEC-08.

Đây là khác nhau giữa quyền theo nhóm và quyền thu hồi cụ thể, chưa phải
kết quả Policy chạy sai. Không có JSON kỳ vọng tạm để tránh biến một cách
hiểu chưa được xác nhận thành kết quả kiểm thử được chấp nhận. Bảng trên
là lệch đã xác minh trong bước đọc nguồn; chưa tuyên bố đã kiểm hết 1305 cặp.

## Đề xuất chờ người dùng xác nhận

Giữ quyền BQL thu hồi QR theo FR-QR-06; làm rõ ô BQL của hàng QR khách thành
“V + thu hồi theo FR-QR-06”, rồi dùng `allow` trong đúng phạm vi, thêm ca
`other-building` bị chặn theo security §5. Không mở rộng quyền cho Hành chính.
Đây chỉ là PROPOSAL; chưa sửa SRS, security, ma trận, Policy hay decision log.

Sau xác nhận, ghi quyết định qua `declog.py` và đồng bộ tài liệu baseline
trong phạm vi được người dùng cho phép; tiếp tục fixture độc lập và script
`tests/authz/compare_fixture.py` trên nhánh này. Không cài gói mới.

## Kiểm chứng và giới hạn

- PASS: Python thư viện chuẩn đọc JSON/SRS bằng UTF-8, assert ô BQL ở hàng
  QR khách là `V` và action `access_pass.revoke` có trong ma trận cho BQL.
- PASS: `scripts/check.ps1`, `declog.py check`, `trace_lint.py docs`:
  0 ERROR, 2 WARN có sẵn ở process-catalog; decision log 0 lỗi.
- FAIL (dự kiến): `node tests/authz/harness/preflight.mjs` không đặt cờ
  `AUTHZ_ALLOW_MISSING_FIXTURE`, exit 1 vì chưa có JSON. README không làm
  cổng NT-A chuyển xanh và không thay thế fixture.
- NOT RUN: `compare_fixture.py`, `npm run test:authz`, lint/format/test/build
  ứng dụng; fixture và script chưa viết do điều kiện dừng. Không coi L0A-14
  đã đạt; không gỡ cờ fixture trong CI.

## Checkpoint

- **Đã xong:** đọc nguồn và xác minh lệch SEC-08, ghi bằng chứng để người rà.
- **Quyết định:** chưa chọn kỳ vọng; không sửa APPROVED/Policy/harness/STATE/queue.
- **Còn mở:** xác nhận quyền BQL thu hồi QR khi hàng SRS §3 chỉ ghi `V`.
- **Bước tiếp:** người dùng xác nhận mặc định hoặc cách giải quyết khác;
  sau đó tiếp tục L0A-14, kiểm 1305 cặp và mở PR hoàn chỉnh. Không merge.
