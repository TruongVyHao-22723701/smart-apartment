# Báo cáo lệch OpenAPI ↔ api-contract §8 — đợt 1 (T08-L0B-9)

**Ngày:** 10/11/2026. **Nhánh:** `claude/l0b-9-openapi-drift` (cắt từ `origin/main` 465b2b9). **Công cụ:** `node scripts/openapi_drift.mjs`
(`npm run openapi:drift`; test `node --test scripts/openapi_drift.test.mjs`; bước CI chỉ báo cáo, không làm đỏ build).
**Phạm vi:** đường dẫn + phương thức (tên tham số `{id}`/`{rid}` bỏ qua) và mã trạng thái lỗi/202 mà cột "Mô tả" §8 nêu rõ (vd `403 FORBIDDEN`).
Bảng §8 không liệt kê mã lỗi theo từng dòng nên kiểm mã chỉ phủ 2/202 dòng; mã lỗi chi tiết thuộc §3/§9 và test từng lát.
**Không sửa tài liệu thiết kế:** mọi lệch cần sửa api-contract ghi ở §3 dưới dạng đề nghị CR.

## 1. Kết quả tổng

| | Số |
|---|---|
| Endpoint trong api §8 (parse bảng) | 202 (tiêu đề §8 ghi 200; hai dòng chênh do rev.4, xem CR-A) |
| Endpoint trong `apps/api/openapi.json` | 157 |
| Khớp | 148 |
| Thiếu trong mã | 54 |
| Thừa so với api §8 | 9 |
| Lệch mã trạng thái | 0 |

## 2. Thiếu trong mã (54), theo lát

| Nhóm | Endpoint | Ghi chú |
|---|---|---|
| S08-3/4/5 (PAY) | `POST /units/{id}/refund-requests`; `POST /meter-reading-corrections`, `GET /meter-reading-corrections`, `GET …/{id}`, `POST …/{id}/approve`; `POST /billing-periods/{id}/reconciliation`, `POST /billing-periods/{id}/close` | chưa làm (S08) |
| S05 `meter-changes` | `POST/GET /meter-changes`, `POST /meter-changes/{id}/approve` | chưa làm theo thiết kế: chờ chủ bảng `asset_change`, đồng hồ nền nạp bằng seed (brief S05, AF-021). **Việc còn nợ của đợt 1** |
| S07/S01 payer + nợ | `POST /payments/{id}/payer-links`, `GET /payer-links`, `GET /payer-links/{id}`, `POST /payer-links/{id}/verify`, `GET /units/{id}/debt-history` | **Không có lát nào ghi nhận đã làm.** Plan S07 liệt kê bảng `payment_payer_link`; brief S01 chuyển `debt-history` cho S07. Cần coordinator quyết: giao S07-bổ sung hoặc CR hoãn (FR-RES-07) |
| S13 | `GET /audit-logs`, `POST /audit-logs/{id}/corrections`, `GET /reports/{name}`, `POST /reports/{name}/export` | chưa làm (S13) |
| L0B-e | `POST /retention/run` | chưa làm (PR #142 chờ merge) |
| S14 (đợt 2) | `access-passes` ×3, `move-requests` ×3, `gate/scans/check`, `gate/scans`, `gate/backfill`, `gate/scan-logs`, `gates`, `gate-changes` ×3 | ngoài đợt 1 |
| S15 (đợt 2) | `POST /assets/{id}/qr`, `POST /asset-scans`, `POST /asset-scans/manual` | ngoài đợt 1 |
| S16–S18 (đợt 3) | `tickets/{id}/ai-suggestions`, `ai-suggestions/{id}/decision`, `ai/faq/ask`, `kb/documents` ×3, `anomaly-flags` ×2, `ai/a3/run`, `ai/status`, `ai/control/killswitch` ×2, `ai/control/flags/{key}` | ngoài đợt 1 |
| S19 (đợt 4) | `POST /ocr/attempts`, `POST /ocr/attempts/{id}/confirm` | ngoài đợt 1 |
| S20 (cắt, D-117) | `POST /iot/events`, `GET /iot/devices` | cắt |

Tổng: 7 (S08) + 3 (meter-changes) + 5 (payer/debt) + 5 (S13 4 + retention 1) + 14 (S14) + 3 (S15) + 13 (S16–18) + 2 (S19) + 2 (S20) = 54.

**Kết luận đợt 1:** mọi endpoint của S01–S07, S09–S12 (kể cả FEE, TKT, EMG, MNT, NTF, AMN, CFG, AUTH, FILE, Vận hành, Việc nền) khớp §8, trừ hai khoảng trống ở dòng "S05 `meter-changes`" và "S07/S01 payer + nợ" trên.

## 3. Thừa so với api §8 (9) — đề nghị CR (không tự sửa)

Các endpoint đọc/hành động phụ do lát thêm để hoàn thiện UI/luồng; cần bổ sung vào api §8 qua một CR "đồng bộ danh mục".

| Endpoint trong mã | Lát | Đề nghị |
|---|---|---|
| `POST /announcements/{id}/reject` | S04 | CR-A: thêm dòng §8.10 (từ chối thông báo chờ duyệt) |
| `GET /statement-imports/{id}` | S07-3 | CR-A: thêm §8.6 |
| `GET /units/{id}/receipts` | S07 | CR-A: thêm §8.6 (cư dân xem biên nhận của căn) |
| `GET /fee-batches`, `GET /fee-batches/{id}`, `GET /fee-batches/{id}/blocked-units` | S06-3/4 | CR-A: thêm §8.5 (danh sách/chi tiết lô, căn bị chặn) |
| `POST /fee-notices/{id}/cancel` | S08-2 | CR-A: §9.6a mô tả thay thế; thêm dòng §8.5 |
| `GET /incidents/{id}`, `POST /incidents/{id}/reopen` | S10 | CR-A: thêm §8.7 |

CR-A cũng nên đính chính tổng "200 endpoint" ở đầu §8 (parse được 202 dòng bảng).

## 4. Checkpoint
- Xong: script + test (3 ca) + bước CI chỉ báo cáo + báo cáo này.
- Quyết định: so khớp bỏ tên tham số; mã trạng thái chỉ kiểm khi §8 nêu rõ; không dùng `haiku-scout` vì bảng §8 đọc trực tiếp bằng regex.
- Mở: (1) `meter-changes` và payer-links/`debt-history` chưa có chủ — coordinator chọn lát nhận; (2) CR-A đồng bộ danh mục §8 (9 dòng thừa); (3) `openapi:drift` chuyển sang `--strict` khi S08/S13 xong.
- Tiếp: Task 2 (T08-L0B-12 rà ASVS).
