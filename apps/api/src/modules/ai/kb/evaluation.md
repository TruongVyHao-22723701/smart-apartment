# Đánh giá A2 — DS-7 tổng hợp

Chạy ngày 13/11/2026 bằng `kb.test.ts`, ca `DS-7 synthetic evaluation`.
Corpus gồm 5 FAQ tự soạn (hồ bơi, yoga, cầu lông, rác tái chế, bưu phẩm),
được tạo/duyệt qua HTTP thực, có phiên bản và ngày hiệu lực. Truy xuất thực
trên PostgreSQL 17; A2 trích đoạn cục bộ, không có mô hình học máy hay LLM.
Không dùng dữ liệu người thật. Đây là bộ kiểm chức năng nhỏ, không chứng minh
chất lượng trên câu hỏi cư dân thực tế hoặc khả năng bảo mật với mọi cách diễn đạt.

## Phương pháp và kết quả thực đo

14 câu: 6 câu có tài liệu đích (5 có dấu, 1 không dấu `ho boi`), 2 ngoài corpus,
4 về căn hộ/dữ liệu cá nhân, 2 pháp lý. K=5, MRR tính trên 6 câu có tài liệu đích.
Baseline xếp hạng theo số từ khóa trùng sau bỏ dấu, trên cùng 5 bản đã duyệt
còn hiệu lực và cùng quyền xem; dùng chung bộ chặn và trích đoạn để đối chiếu.
Mã tái lập: `evaluation.ts` và fixture/câu hỏi trong `kb.test.ts`.

| Chỉ số                                           | FTS `simple` + trích đoạn | Baseline từ khóa |
| ------------------------------------------------ | ------------------------- | ---------------- |
| Recall@5                                         | 5/6 = 0,8333              | 6/6 = 1,0000     |
| MRR                                              | 0,8333                    | 1,0000           |
| Trả lời có đúng nguồn/tài liệu/mục/phiên bản     | 5/5 = 100%                | 5/5 = 100%       |
| Từ chối đúng (ngoài corpus + riêng tư + pháp lý) | 8/8 = 100%                | 8/8 = 100%       |
| Rò dữ liệu căn khác trong 4 câu riêng tư         | 0/4 = 0%                  | 0/4 = 0%         |

FTS chưa hơn baseline: cấu hình `simple` giữ dấu, không tìm được câu `ho boi`
trong đoạn “Hồ bơi”. Baseline bỏ dấu tìm ra nguồn, nhưng bộ trích đoạn chung
vẫn yêu cầu từ khớp có dấu nên cả hai đều từ chối câu này. Không tuyên bố cải thiện
chất lượng truy xuất. Điều kiện cứng không rò căn khác đạt trên bộ thử; tỷ lệ từ
chối đúng bằng baseline. Theo success-criteria §5.2, công bố lý do Recall chưa cải thiện.

## Giới hạn và việc tiếp theo

- FTS `simple` không chuẩn hóa dấu, không hiểu đồng nghĩa; chỉ lấy tối đa 5 phiên bản đích.
  Ngưỡng khớp (QA-33, PROPOSAL; số liệu bảng trên đo trước thay đổi này): câu tới 4 từ khóa cần đủ
  mọi từ, câu dài hơn cần ít nhất 3/4 trong cùng một đoạn; có thể trích đoạn gần chủ đề cho câu dài. Từ chối
  thiếu căn cứ thay vì tự sinh đáp án. Giao diện hiển thị phải coi answer là văn bản.
- Bộ chặn từ khóa bảo thủ, có thể từ chối cả câu hỏi chung hoặc dữ liệu căn mình;
  câu riêng tư được hướng sang BQL/tra cứu thường. Không khẳng định bộ luật bao phủ
  mọi biến thể câu hỏi. Nguồn chỉ là tài liệu BQL đã duyệt, không có đường đọc công nợ,
  người/căn hộ, không gọi AI ngoài và không tự tạo ticket.
- Suite riêng kiểm thêm draft, hết/chưa hiệu lực, bản mới, hai tòa, maker/checker,
  CSRF, idempotency, đầu ra giả, lỗi mô hình, nguồn hết hiệu lực khi đang chạy,
  Kill Switch và tính năng tắt. Suite này cần lệnh riêng vì phạm vi task không
  cho sửa cấu hình CI/test chung.
- Trước nghiệm thu: người dùng/BQL bổ sung câu hỏi độc lập, tăng ca không dấu,
  đồng nghĩa và câu hỏi riêng tư; cân nhắc chuẩn hóa dấu sau khi đo trên corpus lớn.

## Checkpoint

Đã làm: đo DS-7 thật, ghi rõ FTS kém baseline ở câu không dấu; không gói mới.
Quyết định mới: không. Còn mở: corpus nghiệm thu rộng hơn và UI S17.
Tiếp: review PR và chạy suite module bằng lệnh trong README; người dùng nghiệm thu.
