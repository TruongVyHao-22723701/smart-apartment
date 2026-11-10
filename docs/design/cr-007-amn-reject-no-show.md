# CR-007 — AMN: từ chối lượt `requested` và ghi `no_show`

**Trạng thái:** ĐÃ DUYỆT theo D-127 (3), người dùng ủy quyền coordinator, 06/11/2026. Áp vào api-contract §8.11, security-design §5.2, permission-matrix, fr-design-matrix.
**Đánh số:** CR-006 đã dành cho PAY (`target_receivable_id`); grep `CR-007` = 0 kết quả trước khi tạo.
**Gốc:** PR #126 (S12), `docs/reviews/opus-s12.md` "Needs the user"; brief `docs/plan/handoff-s12.md`.

## 1. Vấn đề
| Nguồn | Nội dung | Nhãn |
|---|---|---|
| DBML/migration `booking_status` | có sẵn `rejected`, `no_show`; `sa_app` đã có `UPDATE(status, quota_consumed, cancelled_at, cancel_reason)` | FACT |
| api-contract §8.11 | chỉ có `approve`, `cancel`; không có đường ghi `rejected`/`no_show` | FACT |
| SRS FR-AMN-05 | "no-show ghi nhận, … không khóa" | APPROVED |
| Yêu cầu: FR-AMN-03 | duyệt tay; từ chối là nhánh hiển nhiên của duyệt, hiện chỉ chờ job hủy `not_approved` khi qua giờ | ASSUMPTION |

## 2. Thay đổi
| # | Thay đổi | Chi tiết |
|---|---|---|
| C1 | `POST /amenity-bookings/{id}/reject` | Quyền mới `amenity_booking.reject` (HC, cùng vai với `approve`, phạm vi tòa của lượt). `requested` → `rejected`, `quota_consumed=false`, `cancelled_at=now`, `cancel_reason='rejected'`, trả chỗ (chế độ sức chứa), nhả EXCLUDE nhờ `status`. Trạng thái khác ⇒ 409 `STATE_CONFLICT`. Idempotency-Key tùy chọn (như `approve`). Audit `amenity.reject`. |
| C2 | `POST /amenity-bookings/{id}/no-show` | Quyền mới `amenity_booking.mark_no_show` (HC, phạm vi tòa). Chỉ từ `confirmed`/`completed` và `start_at <= now` ⇒ `no_show`; chưa tới giờ hoặc trạng thái khác ⇒ 409. **Giữ `quota_consumed=true`** (không hoàn quota), không trả chỗ (đã qua giờ). Audit `amenity.no_show`. |
| C3 | Không đổi | Quota theo căn, lưới slot + 2×đệm, đệm hai phía (D-127 (2)(4)); không SRS/DBML/migration; không khóa tài khoản (FR-AMN-05). |
| C4 | Tài liệu | api-contract §8.11 (2 dòng), security-design §5.2 (hàng Đặt tiện ích), permission-matrix.json (HC), fr-design-matrix (FR-AMN-03, 05). |

**Chưa làm (giữ ASK):** nhắc khi no-show vượt ngưỡng ((3 lần/quý), FR-AMN-05) — ngưỡng chưa có cột cấu hình; thông báo cho cư dân khi bị từ chối (chỉ audit + trạng thái trong danh sách).

**Checkpoint:** done = CR + mã; open = ngưỡng nhắc no-show; next = coordinator duyệt PR.
