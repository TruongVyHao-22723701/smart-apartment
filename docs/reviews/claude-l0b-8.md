# Review — L0B-8 trang thử QR PoC-6 (Claude, 06/11/2026)

**Scope:** PR #127 — `native.ts`, `results.ts`, đăng ký route/menu (`App.tsx`, `RoleShell.tsx`), tóm tắt test và báo cáo PoC. **Branch + commit SHA reviewed:** `codex/l0b-8-qr-poc@31a1e0b46fab0e3152665631f887533f0daac09c`.
**Not reviewed:** `QrPocPage.tsx` từng dòng và test (chỉ đọc mô tả PR + CI xanh); camera thật (thuộc người dùng).
**Rule:** không sửa tài liệu APPROVED.

## Findings
| ID | Severity | Location | Finding | Evidence | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Low | `results.ts` resultsCsv | Chống công thức chỉ bắt `= + - @` ở đầu; bỏ sót ký tự đầu là TAB/CR. | FACT (đọc diff) | Thêm `\t` `\r` vào regex khi tiện; không chặn merge. |
| RV-02 | Low | `App.tsx` route `/dev/qr-poc` | Route đặt ngoài nhánh yêu cầu đăng nhập; chặn vai trò dựa vào bên trong trang. | FACT; PR báo test QT vào được, cư dân bị chặn | Xác nhận trang chuyển hướng khi chưa đăng nhập; không chặn merge. |

Không có High/Medium. `native.ts`: chỉ dùng BarcodeDetector gốc, không CDN/gói mới, hủy/timeout đúng, giới hạn 4096 ký tự, dừng stream. Đúng D-101 Q2 (không cài `zxing-wasm`).

## Author response
| ID | Decision | Reason | Action |
|---|---|---|---|
| RV-01 | | | |
| RV-02 | | | |

## Re-check
| ID | Verified fixed? | Note |
|---|---|---|
| RV-01 | | |
| RV-02 | | |

## Needs the user
Thử trên iPhone/Android thật (PoC-6) vẫn NOT RUN; cổng PoC-6/S14-3 chưa đóng.

## Checkpoint
Done: review, không High/Medium. Next: merge #127 khi CI xanh trên head (đã xanh: checks + chromium).
