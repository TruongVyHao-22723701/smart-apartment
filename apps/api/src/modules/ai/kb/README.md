# Brief S17 — FAQ có trích dẫn

## Phạm vi và căn cứ

T08-S17-1 rồi T08-S17-2; plan §6 S17, §7; SRS FR-AI-07…11;
success-criteria §5.2 (SC-303/305); API §8.13; DBML `kb_document`,
`kb_document_version`. Phụ thuộc S16-1 đã merge. Chỉ `ai/kb`, migration KB,
các tệp sinh tự động và import/đăng ký `KbModule` trong `app.module.ts`
(người dùng cho phép). Không sửa A1, anomaly, ticket. Không thêm gói.

## Hành vi và tiêu chí chấp nhận

- HC tạo tài liệu/phiên bản, chủ nội dung và ngày hiệu lực; BQL duyệt qua
  ApprovalPort. Phiên bản đã duyệt bất biến; sửa bằng phiên bản mới.
- Mọi thao tác dùng Policy, Clock, giao dịch, audit và idempotency chung.
  Danh sách/truy xuất lọc phạm vi trước xếp hạng/phân trang.
- Danh sách (RV-07(a), quyết 02/12): người có quyền `kb.*` phạm vi tòa xem thêm tài
  liệu toàn dự án đã duyệt hoặc hết hiệu lực, chỉ đọc; nháp toàn dự án chỉ phạm vi global.
- A2 qua Gateway và Kill Switch. Truy xuất PostgreSQL FTS `simple` + GIN,
  chỉ bản được duyệt còn hiệu lực, bản mới nhất đang hiệu lực của mỗi tài liệu.
  Trả đoạn nguyên văn cùng tài liệu/mục/phiên bản, không gọi dịch vụ ngoài.
- Từ chối bảo thủ câu pháp lý, căn hộ/dữ liệu cá nhân, thiếu căn cứ; hướng
  liên hệ BQL, không tự tạo ticket. NT-G5: không truy xuất dữ liệu căn khác.
- DS-7 tự soạn, ghi Recall@5, MRR, đúng nguồn, từ chối và rò căn khác;
  so với baseline từ khóa, công bố cỡ mẫu và giới hạn, không nhận là benchmark thực.

## Kiểm chứng

`npm run db:migrate`, `db:types`, `openapi`, `api:client`; `typecheck`,
`lint`, `format:check`, `deps:check`, `test:authz`, `build`, `scripts/check.ps1`.
Test module (DB riêng đã migrate; fixture tòa/căn riêng mỗi lượt chạy):
`npx vitest run --config apps/api/src/modules/ai/kb/vitest.config.mts`.
Test đặt trong module; CI chạy chúng ở bước riêng trên DB vừa reset:
`npm run test:modules --workspace @sa/api` (ai/control, rồi kb).

## Checkpoint

Đã làm: S17-1/2, migration, KB/A2, 24 ca kiểm module đạt, báo cáo DS-7
trong `evaluation.md`. Quyết định: tái sử dụng hạ tầng, không gói mới.
Còn mở: chất lượng câu không dấu và bộ câu hỏi nghiệm thu lớn hơn; UI ngoài
phạm vi backend này. Tiếp: review PR, chạy suite riêng và người dùng nghiệm thu.
