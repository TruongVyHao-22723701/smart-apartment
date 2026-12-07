<!--
Dàn ý Chương 7. Mở đầu nối chương 6.
- Phương pháp đánh giá: tầng kiểm thử; môi trường và quy tắc ghi kết quả
- Kịch bản kiểm thử: 30 ca tiêu biểu theo bốn nhóm nghiệp vụ
- Mức đáp ứng yêu cầu: chức năng, phân quyền, phi chức năng
- Kiểm thử trên bản trực tuyến và lỗi còn mở
- Đánh giá AI: phân loại, hỏi đáp, bất thường chỉ số nước, đọc chỉ số từ ảnh
- Thảo luận: đối chiếu mục tiêu, điểm mạnh, điểm yếu, giới hạn của phép đánh giá
- Tiểu kết
-->

# Đánh giá và thảo luận

Chương 6 đã trình bày cách hệ thống được hiện thực và triển khai lên máy chủ trực tuyến. Chương này đánh giá hệ thống đó qua kịch bản kiểm thử, mức đáp ứng yêu cầu, kết quả trên bản trực tuyến và các phép đo cho chức năng trí tuệ nhân tạo (AI). Mọi kết quả đều thu được trên dữ liệu tổng hợp, chưa có ban quản lý hay cư dân thật sử dụng hệ thống.

## Phương pháp đánh giá

### Các tầng kiểm thử

Nhóm kiểm thử theo nhiều tầng để lỗi được phát hiện ở nơi rẻ nhất. Quy tắc tính toán được kiểm ở mức đơn vị, còn nghiệp vụ và quyền được kiểm qua giao diện lập trình ứng dụng (API) với cơ sở dữ liệu thật. Các luồng trọn vẹn được chạy trên trình duyệt bằng công cụ Playwright [@ref:playwright]. [@tab:tang-kiem-thu] tóm tắt các tầng và thời điểm chạy.

Bảng: Các tầng kiểm thử {#tab:tang-kiem-thu}
| Tầng | Nội dung kiểm | Khi chạy |
|---|---|---|
| Đơn vị | Tính phí, làm tròn, quy tắc phát hiện bất thường, tách chữ số từ ảnh | Mỗi đề nghị thay đổi mã |
| Tích hợp API | Nghiệp vụ, ràng buộc dữ liệu, giao dịch đồng thời trên PostgreSQL | Mỗi đề nghị thay đổi mã |
| Phân quyền | Cặp vai trò và hành động, phạm vi tòa và căn hộ | Mỗi đề nghị thay đổi mã |
| Thành phần giao diện | Màn hình và biểu mẫu với API giả lập | Mỗi đề nghị thay đổi mã |
| Đầu cuối | Chín kịch bản trình diễn trên trình duyệt Chromium | Khi mã vào nhánh chính |
| Thủ công trực tuyến | Duyệt menu theo vai, chạy lại kịch bản, gọi API sai vai | Trên máy chủ thử nghiệm |

Bốn tầng đầu là điều kiện bắt buộc trước khi một thay đổi được hợp nhất. Tầng đầu cuối tốn thời gian hơn nên chạy sau khi hợp nhất. Tầng thủ công được thực hiện ngày 05/12/2026 để kiểm những điều mà môi trường tự động không có, như tên miền thật, chứng chỉ và lớp proxy phía trước máy chủ.

### Môi trường và quy tắc ghi kết quả

Kiểm thử tự động chạy trên dịch vụ tích hợp liên tục (CI) với cơ sở dữ liệu được tạo mới và nạp dữ liệu tổng hợp của hai tòa. Kiểm thử thủ công chạy trên môi trường thử nghiệm trực tuyến, dùng trình duyệt Chromium do Playwright điều khiển. Màn hình của cư dân và bảo vệ được xem ở khổ điện thoại 390 điểm ảnh, các vai còn lại ở khổ máy tính. Bản trực tuyến lúc kiểm cũ hơn một chút so với mã chạy trên CI, do mã trên CI có thêm vài sửa lỗi và tài liệu. Cũng trong ngày 05/12/2026, nhóm chạy tay thêm 14 ca ưu tiên cao trên một bản chạy thử dựng trên máy phát triển từ cùng mã nguồn với CI, với dữ liệu tổng hợp. Ở lượt này, người kiểm đăng nhập bằng tài khoản của từng vai, gửi yêu cầu tới máy chủ bằng chính phiên đăng nhập đó, rồi đối chiếu cơ sở dữ liệu và màn hình.

Một ca chỉ được ghi «Đạt» khi có bằng chứng, tức là bộ kiểm thử tự động tương ứng chạy thành công ngày 05/12/2026 hoặc có biên bản chạy thủ công. Ca chưa có bằng chứng được ghi «Chưa chạy». Với ca tự động, «Đạt» cho biết khẳng định trong mã kiểm thử đúng, và chưa phải là nghiệm thu của người dùng.

## Kịch bản kiểm thử

Từ bộ ca kiểm thử đầy đủ ở phụ lục, nhóm chọn 30 ca tiêu biểu để trình bày trong chương này. Mỗi vai có ít nhất một ca, ưu tiên các luồng liên quan đến tiền, quyền truy cập, dữ liệu cá nhân và chín kịch bản trình diễn. Kết quả là 29 ca đạt, một ca chưa chạy và không ca nào thất bại. Cột kết quả thực tế ghi thêm cách kiểm, trong đó «tự động» là kiểm bằng CI, «trực tuyến» là chạy tay trên máy chủ thử nghiệm và «cục bộ» là chạy tay trên bản chạy thử ở máy phát triển.

### Tài khoản, phân quyền và cư dân

Nhóm ca đầu tiên kiểm đăng nhập, phạm vi dữ liệu, tách người lập với người duyệt và quan hệ cư trú, vốn là nguồn cấp và thu hồi quyền của cư dân ([@tab:tc-quyen]).

Bảng: Kịch bản kiểm thử tài khoản, phân quyền và cư dân {#tab:tc-quyen}
| Mã TC | Chức năng | Điều kiện trước | Các bước | Dữ liệu | Kết quả mong đợi | Kết quả thực tế | Trạng thái |
|---|---|---|---|---|---|---|---|
| TC-AUTH-201 | Đổi mật khẩu lần đầu | Tài khoản dùng mật khẩu tạm | Đăng nhập; mở nghiệp vụ; đổi mật khẩu; đăng nhập lại | Tài khoản tổng hợp | Buộc đổi; nghiệp vụ bị chặn khi chưa đổi | Đúng (trực tuyến) | Đạt |
| TC-AUTH-202 | Ma trận vai và thao tác | Mỗi vai có tài khoản | Gọi từng cặp vai, thao tác; gọi sai vai trực tuyến | Ma trận quyền | Chỉ thao tác được phép thành công | Đúng; mọi lệnh sai vai bị chặn (tự động, trực tuyến) | Đạt |
| TC-AUTH-203 | Cô lập dữ liệu căn hộ | Cư dân ở căn A | Sửa đường dẫn xem phiếu, phản ánh căn B; tạo phản ánh cho B | Hai căn cùng tòa | Báo không tồn tại, không lộ dữ liệu | Đúng (tự động, trực tuyến, cục bộ) | Đạt |
| TC-AUTH-204 | Tách người lập và duyệt | Căn có phiếu đã phát hành | Kế toán lập điều chỉnh, tự duyệt; trưởng ban duyệt | Một phiếu phí | Tự duyệt bị chặn; công nợ đổi sau khi duyệt | Đúng (tự động, trực tuyến) | Đạt |
| TC-RES-201 | Lập và duyệt cư trú | Đã có cá nhân, căn hộ | Hành chính lập, tự duyệt; từ chối thiếu lý do; trưởng ban duyệt | Người thuê mới | Chỉ duyệt hợp lệ mới cấp quyền | Đúng (tự động) | Đạt |
| TC-RES-202 | Kết thúc cư trú | Người thuê có mã QR, xe, lượt đặt | Ghi ngày kết thúc; xem trong ngày và hôm sau | Một quan hệ thuê | Hết quyền từ 0 giờ hôm sau; giữ lịch sử | Đúng từng phần; chưa có kịch bản gộp (tự động, trực tuyến) | Đạt |

### Chỉ số, phí và thanh toán

Nhóm ca thứ hai đi theo dòng tiền, từ ghi chỉ số ([@tab:tc-phi]) đến thu tiền và đối soát ([@tab:tc-thanh-toan]). Thanh toán bằng mã VietQR được chạy với nhà cung cấp giả lập, chưa có giao dịch ngân hàng thật.

Bảng: Kịch bản kiểm thử chỉ số và thông báo phí {#tab:tc-phi}
| Mã TC | Chức năng | Điều kiện trước | Các bước | Dữ liệu | Kết quả mong đợi | Kết quả thực tế | Trạng thái |
|---|---|---|---|---|---|---|---|
| TC-MTR-201 | Ghi chỉ số có ảnh | Kỳ đang mở | Lưu thiếu ảnh; thêm ảnh rồi lưu | Một đồng hồ nước | Thiếu ảnh bị chặn; có ảnh lưu được | Đúng (tự động, trực tuyến) | Đạt |
| TC-OCR-201 | Gợi ý chỉ số từ ảnh | Chức năng đang bật | Chụp ảnh; lưu khi chưa xác nhận; xác nhận; tắt rồi nhập tay | 100 ảnh tổng hợp | Phải xác nhận; nhập tay vẫn dùng được | Đúng; khớp 97/100 ảnh (tự động) | Đạt |
| TC-FEE-201 | Tính phí xe và nước | Đã cấu hình biểu giá | Lập dự thảo cho một căn; so với tính tay | 2 ô tô, 1 xe máy, 25,5 m³ | Phí xe 2.520.000 đ; tiền nước khớp | Đúng (tự động) | Đạt |
| TC-FEE-202 | Duyệt và phát hành lô phí | Có biểu giá, chỉ số | Lập, trình, duyệt, phát hành; sửa phiếu đã phát hành | Một tòa, một kỳ | Tạo công nợ; phiếu phát hành không sửa được | Đúng; trực tuyến 59 phiếu trong 7,7 giây, thiếu tiền nước do dữ liệu (tự động, trực tuyến) | Đạt |

Bảng: Kịch bản kiểm thử thu tiền và thanh toán {#tab:tc-thanh-toan}
| Mã TC | Chức năng | Điều kiện trước | Các bước | Dữ liệu | Kết quả mong đợi | Kết quả thực tế | Trạng thái |
|---|---|---|---|---|---|---|---|
| TC-PAY-201 | Ghi thu, cấp biên nhận | Căn nợ nhiều kỳ | Ghi số tiền nhỏ hơn nợ; xem biên nhận | Căn 0104 tòa A, 100.000 đ | Trừ nợ cũ trước; có biên nhận mới | Đúng (tự động, trực tuyến) | Đạt |
| TC-PAY-202 | Chặn dữ liệu thu sai | Thủ quỹ đã đăng nhập | Ghi thiếu tham chiếu; ngày tương lai; tiền âm hoặc 0 | Một căn còn nợ | Từ chối cả ba; công nợ không đổi | Đúng (tự động) | Đạt |
| TC-PAY-203 | Cảnh báo ghi trùng | Đã có một giao dịch | Ghi lại y hệt; đọc cảnh báo; xác nhận | Giao dịch tổng hợp | Chỉ ghi khi xác nhận | Đúng; lời cảnh báo còn chữ kỹ thuật (tự động) | Đạt |
| TC-PAY-204 | Thay thế phiếu phí | Một phiếu chưa thu, một đã thu | Lập bản thay thế; người khác duyệt; thử với phiếu đã thu | Hai phiếu | Thay được phiếu chưa thu; phiếu đã thu bị chặn | Đúng (tự động, trực tuyến) | Đạt |
| TC-PAY-205 | Thanh toán VietQR giả lập | Căn còn nợ | Tạo mã; báo đã chuyển; nhận báo có đủ | Phiếu 20.000 đ | Một phiếu thu; hết nợ; có thông báo | Đúng (tự động); trực tuyến mới đến bước báo đã chuyển | Đạt |
| TC-PAY-206 | Chuyển khoản thiếu | Có mã đang chờ | Giả lập báo có thiếu; xử lý ngoại lệ hai lần | 1.000 đ trên 20.000 đ | Vào hàng ngoại lệ; chỉ xử lý một lần | Đúng (tự động, trực tuyến) | Đạt |
| TC-PAY-207 | Bảo vệ thông báo ngân hàng | Đã đặt khóa bí mật | Gửi chữ ký sai; sai tài khoản; gửi lặp; gửi đồng thời | Gói tin tổng hợp | Từ chối hoặc bỏ qua; chỉ một phiếu thu | Đúng (tự động) | Đạt |
| TC-PAY-208 | Thanh toán qua SePay thật | Đã trỏ webhook, đặt khóa | Tạo mã; chuyển tiền thử; kiểm công nợ | 2.000 đến 20.000 đ | Tự gạch nợ, có biên nhận và nhật ký | Chưa có | Chưa chạy |

### Phản ánh, sự cố khẩn và trợ lý AI

Nhóm ca thứ ba ([@tab:tc-phan-anh]) kiểm vòng đời phản ánh và giới hạn đặt ra cho AI, gồm việc ca khẩn không phụ thuộc AI và công tắc dừng.

Bảng: Kịch bản kiểm thử phản ánh, sự cố khẩn và AI {#tab:tc-phan-anh}
| Mã TC | Chức năng | Điều kiện trước | Các bước | Dữ liệu | Kết quả mong đợi | Kết quả thực tế | Trạng thái |
|---|---|---|---|---|---|---|---|
| TC-TKT-201 | Gửi và phân loại phản ánh | AI đang bật | Cư dân gửi kèm ảnh; nhân viên xem gợi ý, quyết định | Vòi nước rò rỉ | Gợi ý có độ tin cậy, không tự đổi phản ánh | Đúng (tự động, trực tuyến) | Đạt |
| TC-TKT-202 | Xử lý, đóng, mở lại | Có phản ánh mới | Phân công; xử lý; mở lại trong hạn và quá hạn | Một phản ánh | Mở lại được trong hạn 7 ngày | Đúng; trạng thái ghi «Mở lại», khác tiêu chí «Đã phân công» (tự động, trực tuyến) | Đạt |
| TC-EMG-201 | Hồ sơ sự cố khẩn | AI đã tắt | Mở hồ sơ; ghi diễn biến; đóng trước và sau xác nhận phục hồi | Mất điện thang máy | Mở được; chỉ đóng sau xác nhận | Đúng (tự động, trực tuyến) | Đạt |
| TC-AI-201 | Công tắc dừng AI | AI đang chạy | Trưởng ban bật; gọi bốn chức năng; quản trị viên mở lại | Không cần | AI bị từ chối; làm tay vẫn chạy | Đúng (tự động, trực tuyến) | Đạt |
| TC-AI-202 | Chặn gửi dữ liệu cá nhân | AI ngoài đang tắt | Đưa nội dung có tên, số điện thoại, biển số qua cổng AI | Chuỗi giả lập | Nội dung có dữ liệu cá nhân bị chặn | Đúng ở bộ chặn; chưa kiểm riêng từng luồng gửi (tự động) | Đạt |
| TC-AI-203 | Hỏi đáp có trích nguồn | Có tài liệu đã duyệt | Hỏi trong tài liệu, ngoài tài liệu, nợ căn khác, pháp lý | Ba tài liệu tổng hợp | Trả lời kèm nguồn; ba câu sau bị từ chối | Đúng (tự động, trực tuyến) | Đạt |

### Bảo trì, mã QR, tiện ích và thông báo

Nhóm ca cuối ([@tab:tc-hien-truong]) gồm các chức năng gắn với hiện trường, sinh hoạt chung, thông báo và nhật ký.

Bảng: Kịch bản kiểm thử bảo trì, mã QR, tiện ích, nhật ký và thông báo {#tab:tc-hien-truong}
| Mã TC | Chức năng | Điều kiện trước | Các bước | Dữ liệu | Kết quả mong đợi | Kết quả thực tế | Trạng thái |
|---|---|---|---|---|---|---|---|
| TC-MNT-201 | Bảo trì bằng QR thiết bị | Việc đã giao, đã cấp mã | Đúng người quét; người khác, ngoài ca quét; nộp và xác nhận | Thiết bị tổng hợp | Chỉ đúng người trong ca mở được | Đúng; trực tuyến không đọc nhật ký từ chối (tự động, trực tuyến) | Đạt |
| TC-QR-201 | Mã QR khách | Cư dân còn cư trú | Tạo mã hai lượt; quét ba lần; từ chối; thu hồi | Một khách | Hết lượt, đã thu hồi bị chặn; từ chối cần lý do | Đúng; nhập chuỗi thay camera (tự động, trực tuyến) | Đạt |
| TC-QR-202 | Hai bảo vệ cùng xác nhận | Mã còn một lượt | Hai trình duyệt cùng bấm cho vào | Một mã QR | Chỉ một lượt thành công | Một thành công, một báo hết lượt (tự động) | Đạt |
| TC-AMN-201 | Đặt tiện ích | Hạn mức hai lượt mỗi tuần | Đặt; đặt trùng; vượt hạn mức; đóng bảo trì | Một tiện ích | Chặn trùng, vượt mức; hủy và báo khi đóng | Đúng (tự động, trực tuyến) | Đạt |
| TC-AUD-201 | Nhật ký chỉ ghi thêm | Đã có bản ghi | Thêm, sửa, xóa bằng tài khoản ứng dụng | Bản ghi nhật ký | Thêm được; sửa, xóa bị từ chối | Đúng (tự động) | Đạt |
| TC-NTF-201 | Thông báo chung | Tòa có cư dân | Soạn; gửi khi chưa duyệt; duyệt; cư dân mở | Một thông báo | Chỉ gửi sau duyệt; lưu trạng thái đọc | Đúng (tự động) | Đạt |

Tình huống hai bảo vệ ở ca TC-QR-202 đã được nêu ở Chương 5. Việc trừ lượt nằm trong một thao tác nguyên tử của cơ sở dữ liệu, nên yêu cầu đến sau đọc thấy mã đã hết lượt. Ca này chạy bằng kiểm thử tự động gửi hai yêu cầu đồng thời, chưa thử với hai người dùng hai điện thoại tại chốt.

## Mức đáp ứng yêu cầu

### Yêu cầu chức năng

Đặc tả có 151 yêu cầu chức năng, trong đó bốn yêu cầu mô phỏng thiết bị Internet vạn vật (IoT) được loại khỏi phạm vi. Cả 147 yêu cầu còn lại đều có ca kiểm thử. Trong số này, 96 yêu cầu đã được kiểm đủ mọi vế của tiêu chí chấp nhận và đạt, còn 146 yêu cầu có ít nhất một phần đạt. Mười hai yêu cầu được kiểm đủ nhờ lượt chạy tay ngày 05/12/2026, trong đó có yêu cầu về danh mục loại phí vốn chưa có kiểm thử tự động. Yêu cầu duy nhất chưa có vế nào được ghi đạt là rủi ro chụp lại mã QR, vốn được kiểm bằng rà soát tài liệu. Sáu yêu cầu của nhóm phân tích vận hành được thêm sau cùng và chưa nằm trong bảng truy vết này; kết quả đo của nhóm được trình bày ở mục phân tích trên dữ liệu giả lập vận hành.

![Mức kiểm chứng yêu cầu chức năng theo nhóm nghiệp vụ](../figures/w3/ch7-fr-coverage.svg){#fig:phu-fr}

[@fig:phu-fr] cho thấy mức kiểm chứng không đều giữa các nhóm. Bảo trì, tiện ích, sự cố khẩn, mã QR và AI có phần lớn yêu cầu được kiểm đủ. Cư dân, phản ánh, thông báo, nhật ký và cấu hình còn nhiều yêu cầu mới đạt một phần, thường vì một nhánh ngoại lệ hoặc một điều kiện phụ chưa có khẳng định riêng.

Phần chưa kiểm của một yêu cầu được ghi thành ca riêng ở trạng thái chưa chạy. Vì vậy một yêu cầu đạt một phần có thể đã được hiện thực đầy đủ, nhưng nhóm chưa chứng minh được điều đó.

### Kết quả kiểm thử phân quyền

Chương 4 đã đặt yêu cầu mỗi cặp vai trò và hành động là một ca kiểm thử có kỳ vọng viết độc lập với mã. Bộ kiểm thử này đạt trong lượt chạy CI ngày 05/12/2026, gồm cả trường hợp đối tượng nằm ngoài căn hộ hoặc tòa được giao. Lượt bị từ chối ở tầng chính sách cũng được kiểm là có ghi nhật ký. Trên môi trường thử nghiệm, 38 lệnh gọi sai vai đều không thành công; một lệnh trả lỗi dữ liệu không hợp lệ vì khâu kiểm đầu vào chạy trước khâu kiểm quyền.

Kết quả này có hai giới hạn. Kỳ vọng được viết từ bảng quyền trong đặc tả, nên nếu bảng quyền được chuyển sai thành ma trận hành động thì bộ kiểm thử không tự phát hiện được. Ở mức dữ liệu cụ thể, lượt chạy tay ngày 05/12/2026 đã bổ sung một phần bằng chứng. Cư dân không mở, sửa hay tạo được phản ánh của căn khác, không hủy được lượt đặt và không kết thúc được xe của căn khác. Bảo vệ không đọc được công nợ, còn tệp xuất báo cáo tuổi nợ chỉ có số liệu gộp theo tòa và kỳ. Trường hợp một cư dân có quan hệ với hai căn vẫn chưa được kiểm.

### Yêu cầu phi chức năng

Các yêu cầu phi chức năng ở Chương 3 được kiểm bằng nhiều cách, từ kiểm thử tự động đến rà soát mã. Về bảo mật, một đợt rà soát chọn lọc theo danh sách của OWASP [@ref:asvs] không ghi nhận phát hiện mức cao hay vừa, và kết quả này không phải là chứng nhận tuân thủ. [@tab:pcn] tổng hợp kết quả và phần còn thiếu.

Bảng: Kết quả kiểm yêu cầu phi chức năng {#tab:pcn}
| Yêu cầu | Đã kiểm được | Còn thiếu |
|---|---|---|
| Yêu cầu NFR-01, 02: xác thực, quyền | Mật khẩu băm, khóa tạm, phiên hết hạn; quyền kiểm ở máy chủ | Chưa có xác thực nhiều yếu tố |
| Yêu cầu NFR-03, 04: bảo mật, riêng tư | Chuyển sang HTTPS, có tiêu đề bảo mật; chỉ dùng dữ liệu tổng hợp | Chưa đối chiếu pháp lý đầy đủ |
| Yêu cầu NFR-05, 06: toàn vẹn, định dạng | Ghi thu, lượt QR chịu được thao tác đồng thời; tiền là số nguyên; giờ Việt Nam | Vài màn hình còn hiện mã nội bộ, ngày dạng quốc tế |
| Yêu cầu NFR-07, 12: vận hành, sao lưu | Hai môi trường trực tuyến, hẹn giờ sao lưu, khôi phục thử đạt | Chưa có ghi nhận chép bản sao ra ngoài máy chủ |
| Yêu cầu NFR-08: hiệu năng | Phản hồi API 100 đến 420 ms; phát hành 59 phiếu trong 7,7 giây | Chưa đo tải đồng thời; một số thao tác quá 2 giây |
| Yêu cầu NFR-09, 10: cấu hình, truy vết | Tham số nghiệp vụ để trong cấu hình; mọi yêu cầu trong phạm vi có ca kiểm | Nhiều yêu cầu mới đạt một phần |
| Yêu cầu NFR-11: minh bạch AI | Gợi ý có độ tin cậy, mô hình; câu trả lời có nguồn; ghi nhãn dữ liệu | Chưa có dữ liệu thật để đối chiếu |
| Yêu cầu NFR-13: mất mạng | Có chức năng nhập bù lượt ra vào | Chưa diễn tập tình huống mất mạng |

Về hiệu năng, không lệnh gọi API nào vượt 2 giây khi nhóm duyệt các màn hình bằng một người dùng. Tuy vậy, đăng nhập mất 2,3 đến 5 giây, một số màn hình mất đến 2,6 giây, và trang đăng nhập tải lần đầu mất 3,1 đến 4,6 giây ở khổ điện thoại. Ngưỡng 2 giây cho thao tác thường vì vậy mới đạt một phần. Các số đo này cũng chưa nói gì về hành vi của hệ thống khi nhiều người dùng cùng lúc.

Chương 5 hẹn trình bày kết quả diễn tập khôi phục. Ngày 01/12/2026, nhóm khôi phục một bản sao vào một hệ thống mới trên máy phát triển, với dữ liệu chỉ gồm vài trăm dòng và một tệp ảnh. Bước kiểm tra bản sao mất khoảng 50 giây, và lần khôi phục đạt mất 82 giây từ khi dừng dịch vụ đến khi mở lại được ảnh.

Lần khôi phục đầu tiên trong buổi đó không đạt vì quyền sở hữu tệp sai khiến ảnh không tải được. Nhóm sửa kịch bản khôi phục rồi chạy lại thành công, và một bản sao bị cố ý làm hỏng cũng bị từ chối. Trên môi trường chính thức, khôi phục thử sau triển khai đã đạt. Thời gian khôi phục khi mất hẳn máy chủ chưa được đo, nên mục tiêu 4 giờ mới được chứng minh cho phần chạy kịch bản.

## Kết quả kiểm thử trên bản trực tuyến

### Các luồng đã chạy

Đợt kiểm thử trực tuyến gồm 15 luồng, trong đó 9 luồng đạt, 6 luồng đạt có lưu ý và không luồng nào lỗi. Môi trường thử nghiệm được kiểm với tài khoản của mọi vai, còn môi trường chính thức chỉ được kiểm nhanh không đăng nhập. [@tab:truc-tuyen] gom các luồng theo nội dung.

Bảng: Kết quả kiểm thử trên bản trực tuyến {#tab:truc-tuyen}
| Nội dung | Kết quả | Lưu ý |
|---|---|---|
| Kết nối, tiêu đề bảo mật, ứng dụng cài được | Đạt | Chưa cài trên điện thoại thật |
| Đăng nhập, đổi mật khẩu, mở menu theo vai | Đạt, có lưu ý | Không lỗi máy chủ; còn lỗi hiển thị |
| Vòng phí và thu tiền | Đạt có lưu ý | Phiếu thiếu tiền nước do thiếu chỉ số |
| Phản ánh, bảo trì, mã QR, tiện ích, cư trú | Đạt, có lưu ý | Một bước đọc cơ sở dữ liệu bị bỏ |
| Hỏi đáp nội quy | Đạt | Cảnh báo bất thường chưa chạy do thiếu lịch sử |
| VietQR giả lập | Đạt | Chưa thử trả đủ trên bản trực tuyến |
| Gọi API sai vai | Đạt | Không lệnh nào thành công |

### Lỗi tìm được và lỗi còn mở

Ngoài đợt trực tuyến, nhóm bấm thử thủ công và đọc lại mã để tìm lỗi. Hai lỗi nghiêm trọng về chức năng đã được sửa: tổng nợ trên báo cáo tuổi nợ chỉ cộng trang đang xem, và phản ánh giao cho đơn vị ngoài bị kẹt vì không sinh phiếu công việc. Bản sửa của lỗi báo cáo chưa được bấm kiểm lại trên giao diện. Câu giữ chỗ chưa hoàn thiện trên trang chủ nhân viên cũng đã được sửa.

Lượt chạy tay 14 ca ưu tiên cao có 12 ca đạt, một ca lỗi mức thấp và một ca chưa kết luận. Ca lỗi liên quan đến thông báo phí bản thay thế. Cư dân nhận được thông báo rằng phiếu đã được thay thế và máy chủ có trả liên kết tới phiếu gốc, nhưng màn thông báo và màn công nợ không hiển thị liên kết đó. Ca chưa kết luận là hủy một thông báo đã có khoản thu. Lệnh hủy bị chặn vì thông báo thuộc một lô, nên nhánh chặn do đã thu vẫn chưa được chứng minh riêng. Thông điệp lỗi của lệnh này còn hiện mã yêu cầu. Cả hai lỗi được ghi để sửa sau, mã sản phẩm không đổi trong lượt kiểm này.

Các lỗi còn mở tại thời điểm viết chủ yếu ở giao diện. Màn tạo mã QR thiết bị chỉ hiện hình mà không hiện chuỗi để nhập tay khi thiếu camera. Thủ quỹ và quản trị hệ thống còn thấy mã số thay cho tên tòa ở một số màn hình. Một mã QR chuyển đồ chưa đến ngày hiệu lực bị báo là hết hạn, và một vài thông điệp còn dùng chữ kỹ thuật.

## Đánh giá các chức năng AI

Ba chức năng gợi ý phân loại, hỏi đáp và cảnh báo bất thường được so với một phương pháp đơn giản hơn trên cùng dữ liệu, gọi là phương pháp đối chứng (baseline). Đọc chỉ số từ ảnh chưa có baseline nhập tay. Các bộ dữ liệu đều do nhóm tự soạn hoặc tự sinh, nên kết quả chỉ có giá trị trong điều kiện đó và không dự báo chất lượng khi dùng thật.

### Gợi ý phân loại phản ánh

Bộ dữ liệu gồm các câu phản ánh tự soạn và tự gán nhãn, chia theo thời gian soạn thành tập học và tập thử 90 câu. Độ đo chính là macro-F1, tức trung bình điểm F1 của chín nhóm sự cố, trong đó F1 cân bằng giữa độ chính xác và độ phủ [@ref:sokolova]. Mô hình cục bộ đạt 0,839, cao hơn rõ so với baseline từ khóa, như [@tab:phan-loai] và [@fig:phan-loai] cho thấy.

Bảng: Kết quả gợi ý phân loại trên tập thử tổng hợp {#tab:phan-loai}
| Độ đo | Baseline từ khóa | Mô hình cục bộ |
|---|---|---|
| Macro-F1 chín nhóm | 0,407 | 0,839 |
| Tỉ lệ đúng nhóm | 32,2% | 84,4% |
| Độ phủ ca khẩn (15 ca) | 73,3% | 80,0% |
| Độ chính xác cảnh báo khẩn | 91,7% | 92,3% |
| Độ phủ mức ưu tiên cao | Không gợi ý | 56,5% |

![Điểm F1 theo nhóm sự cố và macro-F1 theo ngưỡng tin cậy](../figures/w3/ch7-phan-loai.svg){#fig:phan-loai}

Nhóm vệ sinh và nhóm «khác» có điểm thấp nhất trong các nhóm của mô hình. Khi đặt ngưỡng tin cậy cao, gợi ý đúng hơn nhưng xuất hiện ít hơn: ở ngưỡng 0,70, gợi ý đúng 97,7% nhưng chỉ có ở gần một nửa số câu. Ngưỡng là tham số cấu hình và nhóm không chỉnh nó theo tập thử.

Độ phủ ca khẩn 80% nghĩa là vẫn có ca khẩn không được cảnh báo. Vì thế hệ thống không dựa vào mô hình để xử lý khẩn cấp: người báo tự chọn được mức khẩn, và mô hình chỉ có thể thêm cảnh báo. Độ phủ mức ưu tiên cao 56,5% còn thấp, nên gợi ý ưu tiên chỉ nên xem là tham khảo.

### Hỏi đáp nội quy

Phép đo dùng năm bài hỏi đáp tự soạn và 14 câu hỏi, gồm câu có đáp án, câu ngoài tài liệu, câu về dữ liệu riêng và câu pháp lý. Recall@5 là tỉ lệ câu có tài liệu đúng nằm trong năm kết quả đầu. Thứ hạng nghịch đảo trung bình (Mean Reciprocal Rank, MRR) xét tài liệu đúng đứng ở vị trí nào. [@tab:hoi-dap] so tìm kiếm toàn văn đang dùng với baseline từ khóa bỏ dấu.

Bảng: Kết quả hỏi đáp nội quy trên bộ câu hỏi tổng hợp {#tab:hoi-dap}
| Độ đo | Tìm kiếm toàn văn | Baseline từ khóa |
|---|---|---|
| Recall@5 (6 câu) | 0,833 | 1,000 |
| MRR | 0,833 | 1,000 |
| Trả lời đúng nguồn (5 câu) | 100% | 100% |
| Từ chối đúng (8 câu) | 100% | 100% |
| Lộ dữ liệu căn khác (4 câu) | 0% | 0% |

Tìm kiếm toàn văn kém baseline ở đúng một câu gõ không dấu, vì cấu hình hiện tại giữ dấu tiếng Việt. Nhóm không kết luận rằng cách truy hồi đang dùng tốt hơn. Sau phép đo, quy tắc khớp từ khóa được siết chặt hơn và các số trong bảng chưa được đo lại. Mẫu 14 câu cũng quá nhỏ để khẳng định bộ lọc câu hỏi riêng tư bao phủ mọi cách diễn đạt.

### Cảnh báo bất thường chỉ số nước

Dữ liệu là chuỗi sinh ngẫu nhiên có kiểm soát cho 200 căn trong 24 kỳ, được chèn các sự cố tăng vọt, bằng không kéo dài và rò rỉ tăng dần. Căn bỏ trống và thay đồng hồ được gắn nhãn bình thường. Baseline chỉ cờ khi chỉ số tăng trên 200% so với kỳ trước. [@fig:bat-thuong] so hai phương pháp tại ngưỡng độ lệch chuẩn bằng 3.

![So sánh độ chính xác, độ phủ và cảnh báo giả của hai bộ phát hiện bất thường](../figures/w3/ch7-bat-thuong.svg){#fig:bat-thuong}

Phương pháp kết hợp quy tắc và thống kê phát hiện đủ 83 sự cố, trong khi baseline chỉ phát hiện 31. Đổi lại, độ chính xác giảm từ 1,00 xuống 0,75, tương đương khoảng 1,6 cảnh báo giả trên 100 lượt xét căn theo kỳ. Nguồn cảnh báo giả chính là căn bỏ trống. Nhóm chưa đặt ngưỡng định lượng cho mức cảnh báo giả chấp nhận được, và việc này cần ý kiến của người đi kiểm tra thực tế.

### Phân tích trên dữ liệu giả lập vận hành

Bộ dữ liệu giả lập mới có 120 căn, 24 kỳ và các sự cố đã chèn nhãn, nên cho phép đo kỹ hơn phép thử ở mục trước. Mọi số trong mục này lấy từ notebook phân tích [@ref:notebook-phan-tich] và chỉ mô tả hành vi trên dữ liệu giả lập, không suy ra thực tế.

Để minh họa, tháng 11 năm 2026 ở tòa A có đồng hồ tổng tăng 16,2% so với tháng trước và mức thất thoát nước nhảy từ 10,68% lên 23,27%, vượt ngưỡng 20%, trong khi tổng nước các căn gần như không đổi (giảm 0,16%). Phân tích theo căn khoanh vùng được căn A-0101 với 23,931 m³, cao hơn 76,5% so với kỳ trước, và gấp 1,60 lần trung vị của 57 căn hai phòng ngủ có ba đến bốn người. Quy tắc độ lệch chuẩn bắn cờ vì mức dùng cách trung bình 12 kỳ trước 9,52 độ lệch chuẩn. Cờ này đúng với nhãn đã chèn, và căn đối chứng A-0703 dù dùng nhiều (gấp 1,16 lần nhóm) không bị gắn cờ.

[@tab:ch7-luat-a3] so luật phát hiện với baseline «tăng gấp đôi kỳ trước» trên 2.160 lượt xét căn theo kỳ từ tháng 6 năm 2025, trong đó có 40 lượt dương tính thuộc 23 sự kiện.

Bảng: Chấm luật phát hiện bất thường trên nhãn chèn {#tab:ch7-luat-a3}
| Phương pháp | Độ chính xác | Độ phủ theo lượt | F1 | Độ phủ theo sự kiện |
|---|---|---|---|---|
| Luật của hệ thống | 0,676 | 0,575 | 0,622 | 0,87 |
| Baseline gấp đôi kỳ trước | 0,094 | 0,075 | 0,083 | 0,13 |

Nguồn: notebook phân tích, mục D2 [@ref:notebook-phan-tich]. Cỡ mẫu nhỏ nên bảng đọc như minh họa, không phải ước lượng chặt.

Với dự báo, nhóm chia theo thời gian: huấn luyện đến tháng 5 năm 2026, kiểm tra từ tháng 6 đến tháng 11. Sai số tuyệt đối trung bình của nước theo căn là 1,904 m³ với cách lặp lại kỳ trước, 1,996 m³ với cách lặp lại cùng kỳ năm trước, 1,828 m³ với mô hình hồi quy Ridge, và 1,703 m³ với mô hình dự báo nước đã có sẵn trong hệ thống. Chênh lệch giữa các phương pháp chỉ vài phần trăm vì nhiễu 8% được chèn vào dữ liệu chặn mức cải thiện tối đa. Với điện, sai số là 62,4 kWh (lặp lại kỳ trước), 49,3 kWh (cùng kỳ năm trước) và 52,1 kWh (Ridge). Theo từng tòa, phương pháp lặp lại cùng kỳ năm trước và cách cộng các căn cho kết quả tốt hơn mô hình dự báo trực tiếp ở tòa A.

Hai phép thử phụ cho thấy giới hạn của phân tích. Trên tập dữ liệu giá thuê công khai, chia theo tòa nhà và chấm một lần trên tập kiểm tra, mô hình tăng cường độ dốc có sai số 237 USD (R² 0,74) so với 404 USD (R² 0,31) của cách lấy trung vị theo bang; khi thêm một cột chứa chính giá niêm yết, R² lên 0,99, một ví dụ về rò rỉ thông tin. Phân cụm các hồ sơ tiêu thụ cho hệ số silhouette cao nhất ở hai cụm, nhưng cụm thứ hai chỉ có một căn ngoại lai, nên nhóm không tách cụm và ghi rõ trong notebook thay vì ép số cụm.

### Đọc chỉ số đồng hồ từ ảnh

Chức năng nhận dạng ký tự quang học (OCR) được đo trên 100 ảnh đồng hồ tổng hợp tách riêng với bộ ảnh dùng để chỉnh. Ảnh có xoay, mờ, nhiễu, tối và lóa. Kết quả khớp đúng toàn bộ chuỗi số ở 97 ảnh, hai ảnh cho gợi ý sai và một ảnh không có gợi ý, như [@fig:ocr] trình bày theo điều kiện ảnh.

![Tỉ lệ đọc đúng chỉ số theo loại đồng hồ và điều kiện ảnh](../figures/w3/ch7-ocr-eval.svg){#fig:ocr}

Một ảnh bị đọc thừa chữ số với độ tin cậy 87, trong khi trung vị của các ảnh đúng là 95. Khoảng cách này quá hẹp để dùng độ tin cậy thay cho người kiểm tra, nên bước xác nhận được giữ nguyên. Thời gian xử lý trung vị là 1,37 giây trên máy phát triển và chưa đại diện cho điện thoại. Cùng một bộ sinh ảnh được dùng cho cả chỉnh và chấm, nên tỉ lệ 97% có thể cao hơn thực tế.

## Thảo luận

### Đối chiếu với mục tiêu đề tài

Chương 1 đặt mục tiêu về phân tích, thiết kế, công nghệ và kết quả, trong đó nhóm kết quả có ba điều kiểm tra được. [@tab:muc-tieu] đối chiếu từng mục tiêu với bằng chứng của chương này và các chương trước.

Bảng: Đối chiếu mục tiêu đề tài với kết quả {#tab:muc-tieu}
| Mục tiêu | Mức đạt | Căn cứ |
|---|---|---|
| Phân tích và mô hình hóa | Đạt | Yêu cầu có tiêu chí chấp nhận và sơ đồ ở Chương 3, 4 |
| Kiến trúc gọn, quyền theo phạm vi, lưu vết | Đạt trong phạm vi đã kiểm | Kiểm thử phân quyền, nhật ký chỉ ghi thêm |
| Mã QR, VietQR, AI có phương án thủ công | Đạt một phần | Chưa thử camera thật và ngân hàng thật |
| Trọn vòng từ chỉ số nước đến báo cáo nợ | Đạt trong kiểm thử tự động | Bản trực tuyến thiếu tiền nước do dữ liệu |
| Yêu cầu truy vết đến kiểm thử | Đạt một phần | 147 yêu cầu có ca kiểm, 96 kiểm đủ mọi vế |
| Triển khai có phát hành, sao lưu, khôi phục | Đạt, còn mục chưa thử | Chưa có biên bản quay lui trên máy chủ thật |

Hai điều đã được nêu từ Chương 1 vẫn chưa đo. Nhóm chưa tổ chức đánh giá tính dễ dùng theo thang System Usability Scale (SUS) [@ref:sus] và chưa đo thời gian thao tác so với cách làm cũ. Thanh toán cũng chỉ chạy với nhà cung cấp giả lập. Vì vậy, quyển báo cáo không đưa ra nhận định nào về việc hệ thống giúp ban quản lý làm nhanh hơn hay dễ hơn.

### Điểm mạnh

Điểm mạnh đầu tiên là các quy tắc quan trọng được bảo vệ ở máy chủ và cơ sở dữ liệu. Người lập không tự duyệt, phiếu đã phát hành không sửa trực tiếp, giao dịch lặp không ghi hai lần và nhật ký không bị sửa bằng tài khoản ứng dụng. Các quy tắc này đều có ca kiểm thử chủ động thử vi phạm.

Điểm mạnh thứ hai là AI được đặt ở vị trí hỗ trợ. Cả bốn chức năng chạy cục bộ, có đường làm tay và chịu chung một công tắc dừng. Việc triển khai trực tuyến còn giúp phát hiện thiếu sót mà kiểm thử tự động không chạm tới, như dữ liệu mẫu thiếu chỉ số nước.

### Điểm yếu của hệ thống

Mã QR còn một rủi ro mà thiết kế chỉ giảm được một phần. Người chụp lại mã của khách vẫn có thể dùng nó khi mã còn hạn và còn lượt. Hạn ngắn, số lượt giới hạn, thu hồi ngay và quyết định của bảo vệ thu hẹp cơ hội đó, nhưng mã không chứng minh được người cầm điện thoại là người được mời. Việc quét bằng camera còn phụ thuộc trình duyệt và chưa được thử trên thiết bị thật.

Một số chức năng mới hoàn thiện một phần. Hệ thống cho tạo và sửa căn hộ nhưng chưa có API tạo dự án, tòa và tầng; cấu trúc này hiện được nạp từ dữ liệu khởi tạo. Việc ghi hoàn thành rà soát danh sách cư dân đã có ở API nhưng chưa có nút trên web. Cảnh báo bất thường chỉ chạy khi quản trị hệ thống bấm tay cho một kỳ đã khóa chỉ số, và chưa có ngoại lệ cho căn bỏ trống.

Ở phía AI, máy chủ không lưu số do OCR gợi ý hay độ tin cậy của nó. Bước xác nhận của người ghi chỉ được ép ở giao diện, còn máy chủ chỉ nhận nguồn nhập và kiểm chức năng có đang bật. Do vậy chưa thể đo tỉ lệ người sửa gợi ý khi vận hành. Đường dùng mô hình AI bên ngoài đang bị chặn hoàn toàn, nên hệ thống chưa có số liệu nào về phương án này.

### Giới hạn của phép đánh giá

Phần phân tích vận hành chịu cùng giới hạn và thêm vài điểm riêng. Dữ liệu giả lập do nhóm tự sinh với các tham số giả định, nên phép đo cho biết luật và mô hình chạy đúng thiết kế, không cho biết chúng đúng với tòa nhà thật. Chỉ có 23 sự kiện bất thường, nhiễu được chặn ở 8%, và điện chỉ là mô phỏng chưa đối chiếu với hóa đơn thật. Dự báo chưa vượt rõ cách lặp lại cùng kỳ năm trước ở mọi tòa.

Toàn bộ dữ liệu là tổng hợp và do chính nhóm tạo, nên người viết mã và người tạo dữ liệu có cùng giả định. Bảng truy vết từ yêu cầu đến kiểm thử mới được soát tay một phần, phần còn lại là đánh giá sơ bộ. Kết quả tự động được lấy theo kết quả chung của cả bộ, nhóm không đọc lại nhật ký từng ca.

Chưa có cư dân hay nhân viên ban quản lý thật dùng thử, chưa thử điện thoại thật, trình duyệt Safari trên iOS hay tải đồng thời. Kết quả trong chương chỉ áp dụng cho các tình huống và môi trường đã mô tả.

## Tiểu kết

Các luồng chính chạy được và các quy tắc bảo vệ tiền, quyền có bằng chứng kiểm thử, trong khi nhiều yêu cầu mới được kiểm một phần. Tính dễ dùng, thiết bị thật, thanh toán thật và dữ liệu thật chưa được đánh giá. Chương 8 tổng kết đề tài và đề xuất hướng xử lý các khoảng trống này.
