# L0B-6 — Điều khiển AI

Theo brief `slice-01-l0b.md` mục T08-L0B-6, SRS FR-AI-16 và API §9.7.
`AiControlModule.register(auth)` đăng ký bốn endpoint; QT-09 ở `/admin/ai`.
Các thao tác ghi cần lý do và `Idempotency-Key`. Event chỉ-thêm, audit và
phản hồi idempotency dùng cùng transaction; khóa chung giữ đúng thứ tự và
`old_value` khi nhiều người cùng đổi cờ. Clock lùi sau event hiện hành bị từ
chối để view không bỏ qua thay đổi vừa ghi. Không sửa Policy lõi hoặc DB.

`GET /ai/status` thêm `history` gồm tối đa 50 thay đổi gần nhất, chỉ đọc;
không trả tên đăng nhập/cá nhân. Các mặc định lấy từ security §11.1. Cờ dùng
`on`/`off`; External LLM chỉ nhận `L0` theo brief, giá trị khác trả
`NOT_APPROVED`. Các chỗ chừa provider/ngân sách không có giao diện ghi.

## Bàn giao cho S16

Import `AiRunGate` từ module này, kiểm Policy của action người dùng trước,
rồi gọi `assertCanRun('a1' | 'a2' | 'a3' | 'ocr')` ngay trước mỗi lần chạy AI.
Gate đọc DB mỗi lần, không cache. Không gắn gate vào `ai.control.*` hoặc
nghiệp vụ thủ công. `AI_STOPPED` phải được S16 ghi vào nhật ký sử dụng với
trạng thái `refused_kill_switch`; phần sinh `ai_usage_log`/nhà cung cấp nằm
ở S16, không phải task này. Gate không hủy yêu cầu đã chạy trước khi bật
Kill Switch; nó chặn yêu cầu vào mới sau khi thay đổi đã commit.

Mọi lỗi từ gate đều là từ chối chạy AI, gồm lỗi DB và trạng thái cờ hỏng;
S16 không được bắt lỗi rồi tiếp tục gọi mô hình. Chỉ log mã/trạng thái an
toàn, không log payload hay thông tin kết nối. Với cờ hỏng, cả đường điều
khiển hiện từ chối; phục hồi có kiểm soát là việc S16 cần thiết kế thêm.

## Kiểm tra

Sau `npm ci`, khởi tạo DB riêng, chạy `npm run db:migrate`, sau đó:

```text
npx vitest run --config apps/api/src/modules/ai/control/vitest.config.mts
npm run test -w apps/web -- src/features/admin/AiControlPage.test.tsx
npm run openapi
npm run api:client
```

Test API bắt buộc PostgreSQL thật, không skip khi thiếu DATABASE_URL. Dữ liệu
thử là tổng hợp. Kiểm NT-G2/G6/G7/G8/G9, endpoint giả cho bốn loại AI của
NT-G1, đường thủ công vẫn hoạt động, event/audit cùng giao dịch, rollback,
idempotency và DB từ chối UPDATE/DELETE. Nhật ký sử dụng S16 chưa nghiệm thu.

## Checkpoint

- Đã làm: API, gate dùng chung, QT-09 và kiểm thử trong phạm vi task.
- Quyết định mới: không có; không thêm gói/migration, không bật LLM ngoài.
- Còn mở: kết quả chạy và giới hạn thực tế ghi tại PR; cần review độc lập
  Claude + opus theo brief; hiệu năng/thiết bị thật chưa được đo.
- Tiếp: nối gate và nhật ký sử dụng trong S16; Codex không merge PR.
