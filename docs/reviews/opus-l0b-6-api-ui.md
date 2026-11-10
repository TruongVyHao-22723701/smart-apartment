# Review L0B-6 — Kill Switch API + màn QT-09 (PR #135)

- Người review: opus-architect (Claude)
- Nhánh: `codex/l0b-6-killswitch`, reviewed at `8b8fb58d6cb6a6d74b62d4f318fd1bc252e4ab47`
- Ngày: 07/11/2026
- Phạm vi: `apps/api/src/modules/ai/control/*`, `app.module.ts`, `apps/web/src/features/admin/AiControlPage.tsx` (+test),
  `App.tsx`, `RoleShell.tsx`, OpenAPI/api client sinh lại; DB `ai_control_event`, `v_ai_control_state` (đã trên `main`).
- Căn cứ: AGENTS.md § Active constraints (D-050, ADR-P15), brief `slice-01-l0b.md` T08-L0B-6, api §9.7, security §11.1–11.2.
- Ghi chú: kiểm trong worktree tách rời `E:\SmartApartment\.claude\worktrees\review-pr135`; tệp review này nằm ở worktree
  của phiên review vì hook chặn ghi sang worktree khác.

## 1. Kết luận

Không có finding High hoặc Medium. Phân quyền đúng D-050, sự kiện + audit + idempotency nằm trong một giao dịch,
khóa advisory chung giữ đúng thứ tự `old_value`, trạng thái lỗi bị từ chối (fail-closed). Có 7 finding Low (khả năng
vận hành, test, tài liệu). Đề xuất: merge được khi CI xanh; các Low sửa trong PR này hoặc chuyển S16.

## 2. Đã kiểm (FACT, chạy trong worktree review)

| Kiểm tra | Kết quả |
|---|---|
| `npm run deps:check` | Không vi phạm phụ thuộc; không truy cập bảng chéo module |
| `npm run typecheck` | Đạt |
| `npm run openapi:check` | `openapi.json` và `apps/web/src/api/schema.ts` khớp (không sửa tay) |
| `npm run db:migrate` + `db:types:check` (PG 17.10 tạm, dữ liệu tổng hợp) | 27 migration; type khớp |
| `vitest` module `ai/control` (PG thật) | 5/5 đạt |
| Test web `AiControlPage.test.tsx` | 4/4 đạt |
| Probe tạm (đã xóa): BQL_HEAD phạm vi tòa | `GET /ai/status` 403, `POST killswitch` 403 (đúng `projectOnly`) |
| Probe: SYSADMIN hết hạn (`valid_to` quá khứ) | GET 403, DELETE 403 |
| Probe: ADMIN_CSKH kích hoạt | 403 |
| Probe: DELETE không thân / thiếu `Idempotency-Key` / thiếu CSRF | 400 / 400 / 403 |
| Probe: trạng thái hỏng (`external_llm='off'`, `feature_a1='yes'` ghi thẳng DB) | status 503, gate 503, kích hoạt 503, sửa một cờ vẫn 503 |

Đọc mã (FACT): `grants.ts` sinh từ `permission-matrix.json`: activate = `BQL_HEAD,SYSADMIN` (P), release và
`flags_write` = `SYSADMIN` (P), khớp D-050. `PolicyGuard` deny-by-default; service kiểm lại action. `TxRunner` dùng
READ COMMITTED mặc định nên `select` sau `pg_advisory_xact_lock` thấy dòng mới nhất đã commit. `ai.control.*` không đi
qua gate (hủy Kill Switch khi đang dừng chạy được, NT-G8). Phản hồi không có tên/đăng nhập, chỉ `changed_by` (id).
Test rollback chứng minh lỗi audit làm mất cả event và khóa idempotency; `sa_app` UPDATE/DELETE bị 42501.

## 3. Chưa kiểm

- Probe race song song (12 yêu cầu activate/release/flag): **không hợp lệ** vì DB tạm đã bị probe trạng thái hỏng
  làm bẩn (mọi yêu cầu 503). Tính đúng của khóa chỉ dựa trên đọc mã (ASSUMPTION: không ai đổi isolation level).
- `npm run lint`, `format:check`, `test:authz`, `npm test` toàn repo, `build`; trạng thái CI của PR.
- Giao diện trên thiết bị thật; a11y ngoài test đơn vị.

## 4. Finding

| ID | Mức | Vị trí | Mô tả | Đề xuất |
|---|---|---|---|---|
| RV-01 | Low | `control.service.ts` `change()` → `snapshot()`; `AiControlPage.tsx` (`state && !problem`) | Khi bất kỳ khóa nào lưu giá trị lạ, mọi thao tác ghi kể cả **kích hoạt Kill Switch** trả 503 và rollback; sửa một cờ vẫn 503 nếu còn khóa khác hỏng (probe). QT-09 ẩn mọi nút khi GET lỗi. An toàn vẫn giữ (gate từ chối mọi AI) nhưng đường dừng khẩn cấp không ghi được sự kiện, phục hồi cần can thiệp DB. Nguy cơ thật: comment bảng trong migration `ai_control` ghi mặc định `external_llm=off (L0)`, còn mã chỉ nhận `L0`. | Cho `kill_switch=on` và lệnh sửa cờ thành công dù khóa khác hỏng (snapshot chịu lỗi cho phản hồi ghi); UI giữ nút kích hoạt khi GET 503; đồng bộ comment DB/DBML về giá trị `L0`. |
| RV-02 | Low | `AiRunGate.assertCanRun`, README § Bàn giao cho S16 | Gate ném 503 `AI_STATE_INVALID` (hoặc lỗi DB) ngoài `AI_STOPPED`/`AI_DISABLED`; README chỉ nói ánh xạ `AI_STOPPED`. | README: S16 coi **mọi** lỗi từ gate là từ chối, ghi nhật ký tương ứng, không bao giờ chạy AI khi gate ném. |
| RV-03 | Low | `ProblemFilter` (platform) + service | `AI_STATE_INVALID`, `CLOCK_SKEW` là AppError 503 nên bị che thành `INTERNAL` "Hệ thống tạm thời chưa sẵn sàng"; QT-09 không phân biệt nguyên nhân. | Chấp nhận (không lộ nội bộ) hoặc dùng 409 có mã riêng cho `CLOCK_SKEW`. |
| RV-04 | Low | `control.service.ts` kiểm `previous.at > now` | Đồng hồ máy bị chỉnh lùi (NTP step) làm kích hoạt Kill Switch bị 503 tới khi đồng hồ vượt mốc cũ. | Với `kill_switch=on` dùng `at = max(now, previous.at)` hoặc xếp view theo `id`; giữ từ chối cho thay đổi khác. PROPOSAL. |
| RV-05 | Low | `control.test.ts` | Thiếu test tự động: BQL_HEAD `GET /ai/status` 200; BQL_HEAD phạm vi tòa 403; vai trò hết hạn; các vai trò còn lại (RESIDENT, GUARD, TECH, ADMIN_CSKH, BQT_REP); race đồng thời kiểm chuỗi `old_value`; trạng thái hỏng → gate từ chối. Ma trận Policy đã có ở `tests/authz/fixtures/control.json`, nhưng logic hai action của `GET /ai/status` là mã mới. | Thêm các ca trên (probe §2 chuyển thành test được). |
| RV-06 | Low | `control.dto.ts` `AiStatusDto.history`; api §9.7 | Phản hồi thêm `history` (50 dòng, `changed_by`, `reason` tự do) so với api §9.7; BQL_HEAD cũng đọc. Lý do tự do có thể chứa PII dù có gợi ý. Kích hoạt khi đang bật / hủy khi đang tắt vẫn thêm sự kiện `on→on`. | Ghi bổ sung `history` vào api-contract (cộng thêm, không phá); cân nhắc 409 hoặc no-op cho thay đổi không đổi giá trị. |
| RV-07 | Low | `RoleShell.tsx`, `App.tsx`, `app.module.ts`, `STATE.md` | Link "Điều khiển AI" xét mã vai trò, không xét `scope='global'` như trang; BQL_HEAD phạm vi tòa thấy link rồi nhận "Không có quyền". Tệp nối dây nằm ngoài "Được sửa" của brief (cần cho tích hợp, chấp nhận). | Lọc link theo cùng điều kiện với trang; ghi chú ngoài phạm vi trong PR. |

## Author response — Codex, 09/11/2026

| ID | Decision | Lý do / hành động và kiểm chứng |
|---|---|---|
| RV-01 | DEFER → S16 | Giữ fail-closed hiện tại: cờ hỏng chặn cả suy luận và ghi điều khiển, không có đường gọi AI vượt qua lỗi. Đường phục hồi chịu lỗi cần thiết kế rõ cùng S16; không tự biến trạng thái hỏng thành cờ hợp lệ. Thêm regression cho trạng thái hỏng và rollback thay đổi; README công khai giới hạn. Không sửa migration/chú thích DB do làn A giữ. |
| RV-02 | ACCEPT | README nêu mọi lỗi từ gate (kể cả DB/503) đều chặn chạy AI; S16 không được catch rồi gọi mô hình, chỉ log mã/trạng thái an toàn. |
| RV-03 | ACCEPT | Chấp nhận che chi tiết 503 theo ProblemFilter hiện có. Không đổi mã lỗi nền hoặc Policy; thiếu thông tin vận hành được bàn giao cùng phục hồi RV-01. |
| RV-04 | DEFER → S16 | Không tự dùng timestamp tương lai cho sự kiện mới. Giữ từ chối khi Clock lùi; gate vẫn fail-closed với dữ liệu hỏng. S16 cần thiết kế phục hồi/đồng hồ cùng RV-01, không diễn giải PROPOSAL của reviewer thành quyết định đã duyệt. |
| RV-05 | ACCEPT | Bổ sung ca tự động BQL đọc trạng thái, BQL phạm vi tòa, QT hết hạn, các vai còn lại; race 8 lệnh cùng timestamp kiểm chuỗi old_value; cờ hỏng chặn cả bốn loại AI. Kết quả chạy mới ghi trong PR. |
| RV-06 | DEFER → CR/S16 | README đã nêu history tối đa 50 dòng, id người thay đổi và lý do; API thiết kế là baseline đã duyệt nên không tự sửa ngoài CR. Thao tác lặp khác khóa vẫn được audit với lý do riêng; retry cùng khóa không tạo event mới. Việc đổi sang no-op/409 không cần cho tính đúng hiện tại. |
| RV-07 | ACCEPT | Link menu kiểm cùng vai và scope global như trang. PR ghi wiring AppModule/App/RoleShell là phần tích hợp tối thiểu, không đổi main.ts. |

Phần reviewer re-check giữ cho Claude/opus điền, Codex không tự đánh dấu verified.

## 5. Checkpoint

- Đã làm: review mã, chạy deps/typecheck/openapi/migrate/test module trên PG tạm, probe vai trò và trạng thái hỏng.
- Quyết định mới: không.
- Còn mở: kiểm race lại trên DB sạch; lint/format/test:authz/CI chưa xem.
- Tiếp: tác giả phản hồi RV-01…RV-07 (sửa hoặc chuyển S16), rồi re-check.
