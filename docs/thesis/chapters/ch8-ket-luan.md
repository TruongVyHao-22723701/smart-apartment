<!--
Dàn ý Chương 8 (W3, THESIS-01). Mục tiêu 3–4 trang, khoảng 850–1.150 từ chữ.
Nguồn số liệu: w3-facts.md mục E, F, I; docs/analysis/business-domain-and-boundary-v0.1.md §16 (H-01…H-12);
docs/reports/fr-test-matrix-v0.1.md (bản nháp 01/12); docs/reports/online-test-0512.md; ops/deploy/README.md §0.
- Mở đầu: nối từ chương 7, nêu việc của chương.
- Kết quả đạt được
  - Kết quả theo mục tiêu (bảng tab:ket-qua: mục tiêu, kết quả, bằng chứng)
  - Kết quả đo được và mức tin cậy (kiểm thử online, QA, AI, khôi phục; nhãn dữ liệu tổng hợp)
- Việc chưa làm được (chưa đo, chưa làm, chưa thử thật)
- Hạn chế (nhóm: nguồn nghiệp vụ, pháp lý, dữ liệu, đánh giá, kỹ thuật; H-01…H-12)
- Hướng phát triển (thứ tự ưu tiên và điều kiện)
- Câu cuối: nhận định cụ thể về kết quả.
-->

# Kết luận

Chương 7 đã đối chiếu hệ thống với yêu cầu bằng bảng FR → test, các kịch bản DEMO, kiểm thử trên môi trường online và bốn bộ đánh giá AI. Chương này tổng kết kết quả theo mục tiêu đặt ra ở chương 1, nêu những việc chưa làm được và các hạn chế của nguồn, dữ liệu và phép đo, rồi đề xuất hướng phát triển theo thứ tự ưu tiên.

## Kết quả đạt được

### Kết quả theo mục tiêu

Hệ thống Smart Apartment chạy trực tuyến trên dữ liệu tổng hợp, mã nguồn đóng băng lúc 18 giờ ngày 05/12/2026. Phía API có 12 module nghiệp vụ, lược đồ cơ sở dữ liệu có 78 bảng trong DBML và 54 tệp migration SQL. Kế hoạch gồm 22 lát; lát S20 (mô phỏng IoT, FR-SIM-01 đến FR-SIM-04) bị cắt theo D-117, nên nhóm hoàn thành 21 lát gồm L0A, L0B và S01 đến S19 qua 251 pull request đã merge.

Nhìn theo từng nhóm mục tiêu, kết quả và bằng chứng được tóm tắt ở [@tab:ket-qua].

Bảng: Đối chiếu mục tiêu với kết quả {#tab:ket-qua}

| Nhóm mục tiêu | Kết quả | Bằng chứng |
|---|---|---|
| Phân tích và mô hình hóa | SRS có 146 FR; mô hình UML, ERD và thiết kế qua Gate 1 đến Gate 4 | Chương 3, 4 |
| Hiện thực chức năng | 142 FR còn lại sau khi cắt 4 FR-SIM đều có mã; 82 có test đủ, 57 mới một phần, 3 chưa có test | Bảng FR → test (bản nháp 01/12), chương 7 |
| Phân quyền | Ma trận quyền độc lập NT-A đạt 58/58 ca | Chương 7 |
| AI cục bộ | A1 macro-F1 0,839 (baseline từ khóa 0,407); A3 recall 1,00, precision 0,75; OCR khớp 97/100 | Chương 5, 7 |
| Triển khai online | Staging và prod chạy cùng một image; rollback theo tag; khôi phục thử prod đạt 2 lần | Chương 6, 7 |

### Kết quả đo được và mức tin cậy

Kiểm thử online ngày 05/12/2026 chạy 15 luồng bằng Playwright: 9 luồng Đạt, 6 luồng Đạt có lưu ý và không luồng nào Lỗi. Thời gian trả lời của API nằm trong khoảng 100 đến 420 ms, và không lệnh gọi sai vai nào thành công trong 38 lệnh được thử. Đợt QA ngày 03/12 ghi 50 phát hiện, và đến ngày 05/12 không còn phát hiện mức Chặn, Cao hay Vừa nào do mã; mục Cao còn mở (QA-49) là việc chuẩn bị dữ liệu demo.

Các số này có mức tin cậy khác nhau. Bộ A1, A2 do một thành viên tự soạn, chuỗi dữ liệu của A3 do nhóm sinh với seed cố định và OCR chấm trên ảnh tổng hợp, nên chúng cho thấy mã chạy đúng thiết kế, còn hiệu quả với dữ liệu thật chưa được biết. Riêng A2, tìm kiếm toàn văn đạt Recall@5 là 0,8333, chưa hơn baseline từ khóa (1,0), nên nhóm không tuyên bố cải thiện truy xuất.

## Việc chưa làm được

Một số phép đo trong kế hoạch chưa thực hiện. Buổi thử SUS với 5 người (D-136 Q11) chưa diễn ra và phép đo thao tác tay làm baseline chưa có, nên D-156 ghi cả hai là hạn chế. Các ngưỡng SC-431 và SC-432 vẫn là giá trị giữ chỗ, và hiệu năng phát hành phí cho 1000 căn chưa đo lại trên mã cuối; phép đo online chỉ gồm 59 phiếu trong 7,7 giây, không có tải đồng thời.

Một số chức năng được cắt hoặc hoãn có chủ đích. S20 bị cắt từ ngày 05/11 (D-117). Thanh toán SePay Live bị hoãn nên cả hai môi trường đang dùng `PAYMENT_PROVIDER=mock` (D-123); thiết kế VietQR và webhook đã có, nhưng chưa chạy sandbox hay Live. MFA/TOTP không làm (D-136 Q12), còn LLM ngoài mặc định tắt và chỉ được dùng với dữ liệu tổng hợp đã che (D-122).

Phần còn lại là những việc cần thiết bị hoặc người dùng thật mà nhóm chưa có. Cài PWA, camera quét QR trên iPhone và Android (PoC-6 ghi NOT RUN), Web Push và OCR trên ảnh thực địa đều chưa thử. Trên VPS, lệnh `rollback` của workflow và chế độ SSL Full (strict) chưa có ghi nhận chạy thử, và hệ thống chưa pilot với ban quản lý hay cư dân thật.

## Hạn chế

Các hạn chế chia thành năm nhóm. Nhóm thứ nhất là nguồn nghiệp vụ: quy trình hiện hành chỉ có từ khảo sát một phía của ban quản lý (H-01), khảo sát thiếu phần phản ánh và sửa chữa nên luồng này là thiết kế đề xuất (H-02), vài mặc định chưa kiểm với ban quản lý (H-05), thẩm quyền ban quản trị và quy tắc tiện ích là cấu hình giả định (H-10), và một số nguồn chỉ đọc được một phần (H-11, H-12).

Nhóm thứ hai là pháp lý. Phụ lục liệt kê 13 văn bản, nhưng nhóm chưa đọc toàn văn và chưa xác nhận hiệu lực trên `vbpl.vn`, vì vậy quyển không tuyên bố hệ thống tuân thủ văn bản nào (H-03, H-04, D-156). Thời hạn lưu 12 tháng là tham số cấu hình, và quyền yêu cầu xóa dữ liệu chưa có đường xử lý khi nhật ký chỉ cho thêm.

Nhóm thứ ba là dữ liệu. Toàn bộ dữ liệu là tổng hợp, gồm 120 căn trong 2 tòa (2 × 10 tầng × 6 căn) và không có cư dân thật (H-06, H-09). Nhóm thứ tư là đánh giá: hiệu quả quy trình chỉ đo trên mô phỏng, không phải trước và sau tại một ban quản lý (H-07); các bộ AI tự soạn đã nêu ở trên.

Nhóm thứ năm là kỹ thuật. IoT chỉ giả lập, mã QR không chứng minh người quét có mặt, và hệ thống không tích hợp camera giám sát, barrier, BMS hay cổng thanh toán thật (H-08). Toàn bộ chạy trên một VPS, không có bản sao dự phòng, và chưa có ghi nhận kéo bản sao lưu ra ngoài VPS. Với A3, căn trống là nguồn cảnh báo giả chính.

## Hướng phát triển

Ưu tiên thứ nhất là pilot với một ban quản lý thật, vì việc này giải quyết nhiều hạn chế cùng lúc: dữ liệu thật, quy trình thực tế, buổi thử SUS và phép đo baseline. Điều kiện là cư dân đồng ý dùng dữ liệu, nhóm đối chiếu toàn văn các văn bản ở phụ lục pháp lý và ban quản lý chấp thuận phạm vi pilot.

Ưu tiên thứ hai là nghiệm thu trên thiết bị thật: cài PWA, quét QR trên iPhone và Android, Web Push, rồi SePay sandbox trước Live. Việc này cần thiết bị, tài khoản nhà cung cấp và một lần chạy rollback thật trên VPS; chỉ sau đó mới nên bật cờ OCR và Web Push.

Ưu tiên thứ ba là đánh giá lại AI trên dữ liệu thật hoặc ảnh thực địa, với điều kiện dữ liệu được phép dùng và đã che thông tin cá nhân (D-022). Kết quả quyết định có giữ ngưỡng A1 hiện tại, thay tìm kiếm toàn văn của A2 và chấp nhận cảnh báo giả của A3 hay không.

Sau ba việc trên mới nên cân nhắc các hạng mục tốn kém hơn, gồm MFA cho vai quản trị, sao lưu ngoài VPS và bản sao dự phòng, tích hợp IoT hoặc camera thật (phần S20 đã cắt), nhiều tòa hay nhiều dự án, ứng dụng native và LLM ngoài có kiểm soát theo D-122, mỗi hạng mục chỉ khi pilot cho thấy nhu cầu.

Kết quả của nhóm là một hệ thống 12 module đã chạy được trên staging và prod, kiểm thử bằng 58 ca phân quyền và 15 luồng online, nhưng mức dùng được với cư dân thật vẫn chưa được chứng minh vì chưa có thiết bị thật, buổi thử SUS và dữ liệu ngoài bộ tổng hợp.
