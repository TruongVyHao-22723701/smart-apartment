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
| C2 | `POST /amenity-bookings/{id}/no-show` | Quyền mới `amenity_booking.mark_no_show` (HC, phạm vi tòa). Chỉ từ `confirmed`/`completed` và `start_at <= now` ⇒ `no_show` (chế độ sức chứa: chỗ đã tính cho khung giờ nên không trả, kể cả khi khung chưa kết thúc; chế độ slot: `status` đổi ra khỏi (requested, confirmed) nhả EXCLUDE, nên khoảng còn lại của slot đang diễn ra có thể được đặt lại, khác chế độ sức chứa); chưa tới giờ hoặc trạng thái khác ⇒ 409. **Giữ `quota_consumed=true`** (không hoàn quota), không trả chỗ (đã qua giờ). Audit `amenity.no_show`. |
| C3 | Không đổi | Quota theo căn, lưới slot + 2×đệm, đệm hai phía (D-127 (2)(4)); không SRS/DBML/migration; không khóa tài khoản (FR-AMN-05). |
| C4 | Tài liệu | api-contract §8.11 (2 dòng), security-design §5.2 (hàng Đặt tiện ích), permission-matrix.json (HC), fr-design-matrix (FR-AMN-03, 05). |

**Bổ sung C5 (nhắc no-show, FR-AMN-05):** cột `amenity_rule.noshow_threshold` ĐÃ có (mặc định 3 khi rỗng). Khi số `no_show` của căn tại tiện ích trong quý lịch (giờ VN) đạt ngưỡng, `staff_alert` loại mới `amenity_noshow_threshold` gửi HC của tòa, một lần mỗi căn/tiện ích/quý; không khóa, không thông báo cư dân. Cần migration thêm loại vào CHECK `staff_alert_kind_check` và dòng chú thích DBML `staff_alert.kind`.

**Chưa làm (giữ ASK):** thông báo cho cư dân khi bị từ chối (chỉ audit + trạng thái trong danh sách).

**Checkpoint:** done = CR + mã; open = ngưỡng nhắc no-show; next = coordinator duyệt PR.
