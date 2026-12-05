<!--
Dàn ý chương 3 (W1)
3.1 Tác nhân và vai trò: 3.1.1 Tác nhân có tài khoản; 3.1.2 Tác nhân bên ngoài và phân quyền
3.2 Quy trình nghiệp vụ: 3.2.1 Cư trú, chỉ số, xe và phí (P-01, P-02, P-15, P-03); 3.2.2 Thu tiền và điều chỉnh (P-04, P-05);
    3.2.3 Vận hành (P-06…P-10, P-16); 3.2.4 AI và giám sát (P-11…P-14)
3.3 Mô hình use case: 3.3.1 Tổng quan; 3.3.2 Các nhóm G1…G8
3.4 Đặc tả use case tiêu biểu: 3.4.1 UC-16; 3.4.2 UC-37; 3.4.3 UC-41
3.5 Yêu cầu chức năng: 3.5.1 Tổng hợp; 3.5.2 Lõi nghiệp vụ; 3.5.3 Vận hành; 3.5.4 AI và OCR
3.6 Yêu cầu phi chức năng: 3.6.1 Bảo mật, riêng tư, toàn vẹn; 3.6.2 Vận hành và kiểm chứng
3.7 Quy tắc nghiệp vụ và ngoại lệ chính: 3.7.1 Tiền và quyền; 3.7.2 Vận hành, QR, AI
3.8 Tiêu chí thành công và giới hạn: 3.8.1 Tiêu chí và kịch bản; 3.8.2 Lệch giữa mô hình và mã
Tiểu kết
Nguồn: SRS §3, §4, §5, §6; process-catalog; use-cases-v0.1 §3; success-criteria §2.1, §3; docs/models/detail/g1-g2.md §5, g6-g8.md §4.
-->

# Phân tích yêu cầu

Chương này chuyển nhu cầu vận hành ở Chương 1 thành yêu cầu có thể kiểm chứng. Nhóm trình bày tác nhân, mười sáu quy trình nghiệp vụ, mô hình use case, yêu cầu chức năng và phi chức năng, quy tắc nghiệp vụ, rồi tiêu chí thành công cùng những chỗ mô hình chưa khớp với mã đang chạy. Nguồn chính là bản đặc tả yêu cầu (SRS) đã được duyệt ở cổng thứ nhất và các sơ đồ vẽ theo mã trên nhánh chính.

## Tác nhân và vai trò

### Tác nhân có tài khoản

Hệ thống có mười hai nhóm tác nhân đăng nhập được, ký hiệu từ A-01 đến A-13 (không có A-11) như trong [@tab:tac-nhan]. Nhóm tác nhân đầu là cư dân, gồm chủ sở hữu, người thuê và thành viên ở cùng, đều bị giới hạn trong căn hộ và quan hệ cư trú còn hiệu lực. Các nhóm còn lại thuộc bộ máy vận hành và giám sát, mỗi nhóm giữ một phần của chuỗi thu phí, xử lý phản ánh và kiểm soát ra vào.

Bảng: Tác nhân có tài khoản và vai trò chính {#tab:tac-nhan}

| Mã | Tác nhân | Vai trò chính trong hệ thống |
|---|---|---|
| A-01 | Chủ sở hữu | Xem phí và công nợ của căn mình, gửi phản ánh, đăng ký xe, tạo QR khách, đặt tiện ích |
| A-02 | Người thuê | Như chủ sở hữu trong thời hạn quan hệ thuê còn hiệu lực |
| A-03 | Thành viên ở cùng | Do chủ hộ đăng ký, quyền theo quan hệ hiệu lực của căn |
| A-04 | Trưởng/phó BQL | Duyệt quan hệ cư trú, phát hành phí, điều chỉnh, kế hoạch bảo trì; xem báo cáo và nhật ký |
| A-05 | Hành chính, chăm sóc khách hàng | Lập hồ sơ cư dân, nhập hộ phản ánh, soạn và phát thông báo, quản lý tài liệu hỏi đáp |
| A-06 | Kế toán | Cấu hình biểu phí, lập thông báo phí, ghi thu, đề nghị điều chỉnh |
| A-07 | Thủ quỹ | Ghi nhận thu tiền, lập thông báo phí, đề nghị điều chỉnh |
| A-08 | Kỹ thuật, bảo trì | Ghi và kiểm tra chỉ số nước, xử lý work order, bảo trì, quét QR thiết bị, đóng cờ bất thường |
| A-09 | Bảo vệ | Quét và xác nhận QR tại chốt, báo sự cố khẩn, tra cứu xe và thẻ ở chế độ chỉ đọc |
| A-10 | Điều phối viên phản ánh | Phân loại, phân công ticket và quyết định cuối khi AI gợi ý; thực tế do A-05 kiêm |
| A-12 | Quản trị hệ thống | Quản lý tài khoản, vai trò, cấu hình, cờ AI; không mặc nhiên sửa nội dung nghiệp vụ |
| A-13 | BQT | Xem báo cáo tổng hợp và thực hiện bước duyệt nối tiếp ở các luồng được bật |

Nhóm A-11 (nhân viên vệ sinh, cảnh quan) không có use case riêng vì khảo sát chưa xác nhận họ cần tài khoản, việc của họ do BQL ghi hộ khi cần. Quan hệ giữa ba loại cư dân được vẽ ở [@fig:uc-g0], trong đó chủ sở hữu, người thuê và thành viên ở cùng đều là dạng riêng của tác nhân cư dân chung.

![Phân cấp tác nhân cư dân (G0)](../../diagrams/svg/uc-g0.svg){#fig:uc-g0}

### Tác nhân bên ngoài và phân quyền

Một số bên tham gia vận hành nhưng không đăng nhập. Khách, người giao hàng và đội chuyển đồ (X-01) chỉ cầm mã QR do cư dân hoặc BQL tạo. Chủ đầu tư (X-02) và các cơ quan nhà nước làm việc với BQL ngoài hệ thống, nhà cung cấp điện và nước chỉ cung cấp chỉ số tổng mà BQL nhập tay. Nhà thầu bảo trì hoặc thi công (X-04) nhận việc qua BQL, nên BQL nhập hộ biên bản và cập nhật tiến độ thay cho họ.

BQT được tách khỏi BQL ngay từ mô hình quyền. BQT có tài khoản để xem báo cáo tổng hợp và duyệt nối tiếp ở các luồng được bật, như phát hành phí, điều chỉnh và kế hoạch bảo trì. Theo FR-AUTH-05, BQT không sửa dữ liệu vận hành và không xem thông tin cá nhân chi tiết ngoài phạm vi duyệt (BR-784).

Quyền của từng vai trò được xác định theo ba chiều: vai trò, phạm vi tòa hoặc căn, và quan hệ cư trú đang hiệu lực. Ma trận đầy đủ nằm ở mục 3 của SRS với khoảng năm mươi hành động, mỗi hành động là một dòng riêng và không suy rộng thành quyền của cả nhóm. [@tab:ma-tran] tóm tắt tám hành động tiêu biểu, trong đó người lập và người duyệt luôn là hai người khác nhau khi tách quyền được bật (FR-AUTH-04).

Bảng: Trích ma trận quyền ở mức hành động {#tab:ma-tran}

| Hành động | Thực hiện | Duyệt | Xem |
|---|---|---|---|
| Lập quan hệ cư trú | A-05 | A-04 | A-06 |
| Ghi chỉ số nước | A-06, A-07, A-08 | A-08 kiểm lần hai, A-04 khóa kỳ | A-04 |
| Lập thông báo phí | A-06, A-07 | A-04, sau đó A-13 nếu bật | Cư dân căn đó, A-05, A-04 |
| Ghi thu và phiếu thu | A-06, A-07 | Không áp dụng | Cư dân căn đó xem công nợ |
| Điều chỉnh sau phát hành | A-06, A-07 đề nghị | A-04, sau đó A-13 nếu bật | Cư dân căn đó được thông báo |
| Quét QR tại chốt | A-09 | Không áp dụng | Không có |
| Kích hoạt công tắc ngắt AI | A-04, A-12 | Hủy chỉ do A-12 | Không có |
| Xem nhật ký | Không áp dụng | Không áp dụng | A-04, A-12, A-13 ở mức tổng hợp |

## Quy trình nghiệp vụ

### Cư trú, chỉ số, xe và phí

Mười sáu quy trình P-01 đến P-16 được xác lập từ danh mục quy trình của giai đoạn phân tích, mỗi quy trình có sơ đồ hoạt động nghiệp vụ chia làn theo tác nhân, vẽ bằng PlantUML. Nhóm đầu gồm bốn quy trình tạo ra dữ liệu đầu vào cho việc tính phí, và chúng nối với nhau thành một chuỗi: cư trú xác định ai ở căn nào, chỉ số nước và số xe cho biết phải tính gì, thông báo phí tổng hợp các khoản đó.

P-01 (khai báo và biến động cư trú, [@fig:bp01]) bắt đầu khi Hành chính lập quan hệ cư trú với ngày bắt đầu, và Trưởng/phó BQL duyệt, người lập khác người duyệt (FR-RES-02, FR-RES-03). Khi quan hệ kết thúc, hệ thống giữ lịch sử và tự thu hồi quyền ứng dụng, QR, xe, thẻ và lượt đặt tiện ích tương lai gắn với quan hệ đó (FR-RES-05). Nợ gắn với căn hộ, nên đổi chủ không làm đổi lịch sử nợ (FR-RES-07).

![Quy trình P-01 khai báo và biến động cư trú](../../diagrams/detail/png/bp-01.png){#fig:bp01}

P-02 (ghi chỉ số nước, [@fig:bp02]) yêu cầu nhân viên kỹ thuật nhập chỉ số kỳ kèm ảnh bắt buộc, rồi hệ thống tính tiêu thụ bằng chỉ số kỳ này trừ kỳ trước và chặn số giảm (FR-MTR-02). Ngoại lệ thay hoặc quay vòng đồng hồ phải ghi số cuối cũ, số đầu mới, lý do và được Trưởng/phó BQL duyệt. Người khác kiểm lần hai, sau đó kỳ được khóa; sai sót về sau sửa bằng bản đính chính, không sửa bản ghi gốc (FR-MTR-07).

![Quy trình P-02 ghi chỉ số nước](../../diagrams/detail/png/bp-02.png){#fig:bp02}

P-15 (đăng ký và ngừng xe, thẻ, [@fig:bp15]) cho cư dân đăng ký xe với loại xe, biển số và ngày hiệu lực, rồi Hành chính duyệt (FR-RES-11). Thẻ chỉ là bản ghi với các trạng thái cấp, khóa, mất, hết hiệu lực, hệ thống không đọc hay ghi thẻ vật lý (FR-RES-12). Số xe theo loại tại ngày chốt kỳ là đầu vào của phí gửi xe, còn bảo vệ chỉ tra cứu ở chế độ chỉ đọc (FR-RES-13, FR-RES-15).

![Quy trình P-15 đăng ký và ngừng xe, thẻ](../../diagrams/detail/png/bp-15.png){#fig:bp15}

P-03 (lập và phát hành thông báo phí, [@fig:bp03]) tổng hợp các nguồn trên. Kế toán hoặc Thủ quỹ lập dự thảo hàng loạt cho mọi căn của một kỳ, gồm phí quản lý theo diện tích, phí gửi xe theo số xe, tiền nước theo bậc giá và các khoản thủ công (FR-FEE-02 đến FR-FEE-05). Lô theo kỳ và tòa được kiểm tra, Trưởng/phó BQL duyệt, BQT duyệt nối tiếp khi luồng được bật, rồi phát hành khóa nội dung và gắn nhãn không phải hóa đơn thuế (FR-FEE-07, FR-FEE-11).

![Quy trình P-03 lập và phát hành thông báo phí](../../diagrams/detail/png/bp-03.png){#fig:bp03}

### Thu tiền và điều chỉnh

Hai quy trình tiếp theo xử lý tiền sau khi thông báo được phát hành, và cùng chịu một nguyên tắc: giao dịch tài chính không xóa, chỉ đảo.

P-04 (thu tiền và công nợ, [@fig:bp04]) cho phép Thủ quỹ hoặc Kế toán ghi nhận thu tiền mặt, chuyển khoản hoặc QR ngân hàng kèm chứng từ, và gạch nợ từng phần theo thứ tự nợ cũ trước (FR-PAY-01, FR-PAY-02). Giao dịch không định danh được vào hàng chờ, không tự gạch nợ cho đến khi có bằng chứng (FR-PAY-04). Cư dân cũng có thể tạo mã VietQR cho kỳ còn nợ, và webhook của nhà cung cấp tự ghi thu khi mã, số tiền và hạn đều khớp, trong khi chế độ mô phỏng là mặc định (FR-PAY-19 đến FR-PAY-21). Nhắc nợ chạy theo lịch cấu hình và hệ thống không cắt dịch vụ (FR-PAY-09).

![Quy trình P-04 thu tiền và công nợ](../../diagrams/detail/png/bp-04.png){#fig:bp04}

P-05 (điều chỉnh sau phát hành, [@fig:bp05]) bắt đầu từ đề nghị của Kế toán kèm lý do và chứng cứ, Trưởng/phó BQL duyệt rồi đến BQT nếu bật (FR-PAY-11, FR-PAY-13). Thông báo chưa có khoản thu được hủy và phát hành thay thế bằng bản mới liên kết với bản cũ, còn thông báo đã có thu không hủy được mà phải điều chỉnh bằng bút toán (FR-PAY-12). Sau khi kỳ đã đóng sổ, điều chỉnh được ghi vào kỳ chưa đóng sổ sớm nhất, và công nợ âm chuyển thành dư có (FR-PAY-14, FR-PAY-17).

![Quy trình P-05 điều chỉnh sau phát hành](../../diagrams/detail/png/bp-05.png){#fig:bp05}

### Vận hành

Nhóm này gồm sáu quy trình xử lý công việc hằng ngày của BQL, từ phản ánh và bảo trì đến thông báo, ra vào và tiện ích.

P-06 (phản ánh và sửa chữa, [@fig:bp06]) bắt đầu khi cư dân gửi phản ánh kèm vị trí và ảnh, hoặc Hành chính nhập hộ khi nhận cuộc gọi (FR-TKT-01). Điều phối viên phân loại phạm vi xử lý (nội bộ, bảo hành của chủ đầu tư hoặc nhà thầu, khu vực công cộng, không thuộc BQL), phân công và tạo work order cho Kỹ thuật (FR-TKT-02, FR-TKT-03). Ticket có hạn xử lý theo mức ưu tiên; cư dân từ chối kết quả thì ticket được mở lại trong hạn, còn khi không phản hồi sau hạn thì ticket tự đóng kèm ghi chú (FR-TKT-04 đến FR-TKT-06).

![Quy trình P-06 phản ánh và sửa chữa](../../diagrams/detail/png/bp-06.png){#fig:bp06}

P-07 (sự cố khẩn cấp, [@fig:bp07]) đi theo luồng riêng, không chờ phân loại bằng AI, và có người phụ trách ngay khi hồ sơ được tạo (FR-EMG-01, BR-711). Hồ sơ ghi nhật ký diễn biến gồm bước, thời điểm, người thực hiện và bằng chứng, và chỉ kết thúc khi người được chỉ định xác nhận đã phục hồi (FR-EMG-02). Kênh khẩn chính vẫn là điện thoại trực ngoài hệ thống, vì hệ thống không bảo đảm mọi cư dân nhận được thông báo (FR-EMG-04).

![Quy trình P-07 sự cố khẩn cấp](../../diagrams/detail/png/bp-07.png){#fig:bp07}

P-08 (bảo trì định kỳ và checklist, [@fig:bp08]) dùng danh mục thiết bị chung với chu kỳ và checklist là cấu hình. Đến hạn, hệ thống sinh công việc giao cho Kỹ thuật theo ca; người quét QR thiết bị phải được giao việc, đúng thiết bị và đúng ca, và checklist có mục ảnh bắt buộc (FR-MNT-03, FR-MNT-04, FR-QR-02). Mục không đạt tạo ticket liên kết, còn kế hoạch bảo trì do Kỹ thuật hoặc BQL lập và BQT duyệt nối tiếp khi bật (FR-MNT-06, FR-MNT-08).

![Quy trình P-08 bảo trì định kỳ và checklist QR](../../diagrams/detail/png/bp-08.png){#fig:bp08}

P-09 (thông báo theo phạm vi, [@fig:bp09]) cho Hành chính soạn thông báo gửi toàn dự án, theo tòa, tầng hoặc căn. Thông báo chung cần Trưởng/phó BQL duyệt, thông báo khẩn phát ngay, và hệ thống lưu riêng trạng thái gửi, nhận, đọc cho từng người nhận (FR-NTF-02, FR-NTF-03). Thông tin nợ chỉ đến người có quan hệ hiệu lực, còn lỗi gửi được ghi là "Gửi lỗi" và thử lại thay vì báo đã gửi (FR-NTF-04, FR-NTF-05).

![Quy trình P-09 thông báo theo phạm vi](../../diagrams/detail/png/bp-09.png){#fig:bp09}

P-10 (khách, shipper, chuyển đồ và thi công, [@fig:bp10]) bắt đầu bằng QR do cư dân tạo với hạn, số lượt và cổng, hoặc bằng yêu cầu chuyển đồ được BQL duyệt rồi cấp QR theo ngày, ca và cổng (FR-QR-04, FR-QR-05). Tại chốt, máy chủ kiểm tra mã còn hạn, còn lượt, đúng cổng và chưa thu hồi, và giảm lượt bằng giao dịch nguyên tử; chiều ra chỉ ghi nhận (FR-QR-07, FR-QR-08). Khi mất mạng, bảo vệ nhập bù có đánh dấu, và hệ thống không điều khiển barrier, khóa hay thang máy (FR-QR-09, FR-QR-10).

![Quy trình P-10 khách, shipper, chuyển đồ và thi công vào ra](../../diagrams/detail/png/bp-10.png){#fig:bp10}

P-16 (đặt tiện ích chung, [@fig:bp16]) dựa trên danh mục tiện ích cấu hình, gồm giờ mở, sức chứa và chế độ đặt. Khi cư dân đặt, máy chủ kiểm tra slot, sức chứa, quota, thời gian đệm và giờ mở, rồi xác nhận tự động và chống chồng lịch bằng giao dịch nguyên tử (FR-AMN-02 đến FR-AMN-04). Hệ thống không tính phí, cọc hay phạt hủy, và không chặn đặt vì nợ phí mà chỉ cảnh báo BQL (FR-AMN-06).

![Quy trình P-16 đặt tiện ích chung](../../diagrams/detail/png/bp-16.png){#fig:bp16}

### AI và giám sát

Bốn quy trình cuối thêm lớp AI và lớp giám sát lên lõi nghiệp vụ, với nguyên tắc AI chỉ gợi ý và người dùng quyết định.

P-11 (phân loại phản ánh, [@fig:bp11]) cho AI gợi ý nhóm sự cố, mức ưu tiên và đội xử lý kèm độ tin cậy, còn điều phối viên đưa quyết định cuối (FR-AI-01). Baseline từ khóa luôn sẵn sàng nên hệ thống chạy được khi AI tắt hoặc lỗi, và dưới ngưỡng tin cậy thì không đưa gợi ý (FR-AI-02, FR-AI-05). Gợi ý, độ tin cậy, phiên bản mô hình và quyết định của người đều được lưu để đánh giá sau này (FR-AI-06).

![Quy trình P-11 phân loại phản ánh bằng AI](../../diagrams/detail/png/bp-11.png){#fig:bp11}

P-12 (hỏi đáp nội quy có trích dẫn, [@fig:bp12]) chỉ truy xuất từ tài liệu đã duyệt và còn hiệu lực, có kiểm tra quyền xem (FR-AI-07). Câu trả lời kèm tài liệu, mục và phiên bản nguồn; khi thiếu căn cứ, hệ thống từ chối và chuyển cho người (FR-AI-08). Hệ thống không trả lời dữ liệu cá nhân hay công nợ của căn khác và không tư vấn pháp lý (FR-AI-09, FR-AI-11).

![Quy trình P-12 hỏi đáp nội quy có trích dẫn](../../diagrams/detail/png/bp-12.png){#fig:bp12}

P-13 (phát hiện bất thường chỉ số nước, [@fig:bp13]) kết hợp quy tắc cứng, như số giảm, tiêu thụ bằng không kéo dài và bước nhảy vượt ngưỡng, với thống kê trượt như z-score [@ref:chandola]. Căn thiếu lịch sử thì không được tính, và kết quả là cờ "cần kiểm tra", chưa phải kết luận rò rỉ (FR-AI-12, FR-AI-13). Kỹ thuật đóng cờ kèm kết luận đúng, sai hoặc không rõ, còn việc đối chiếu đồng hồ tổng với tổng nhánh cho cờ cấp tòa và tỷ lệ thất thoát (FR-AI-14).

![Quy trình P-13 phát hiện bất thường chỉ số nước](../../diagrams/detail/png/bp-13.png){#fig:bp13}

P-14 (nhật ký và báo cáo, [@fig:bp14]) ghi nhật ký bất biến gồm người, thời điểm, hành động, đối tượng, giá trị trước và sau, lý do; không có chức năng sửa hay xóa, sai thì bổ sung bản đính chính (FR-AUD-01, FR-AUD-07). Báo cáo gồm công nợ theo tuổi nợ, ticket quá hạn, chỉ số bất thường, bảo trì quá hạn, thất thoát nước và lượt QR, xuất được ra tệp cho Excel (FR-AUD-03, FR-AUD-05). BQT chỉ xem ở mức tổng hợp (FR-AUD-04).

![Quy trình P-14 nhật ký thao tác và báo cáo](../../diagrams/detail/png/bp-14.png){#fig:bp14}

## Mô hình use case

### Tổng quan

Từ các quy trình trên, nhóm rút ra năm mươi use case UC-01 đến UC-50, mỗi use case là mục tiêu của một tác nhân [@ref:larman]. Use case UC-48 (mô phỏng sự kiện thiết bị IoT) bị cắt theo quyết định D-117, nên phạm vi thực hiện còn bốn mươi chín use case. Mỗi use case được truy vết tới các yêu cầu chức năng và quy trình tương ứng trong bảng truy vết của bộ mô hình.

Để dễ đọc, các use case được chia thành tám nhóm G1 đến G8, thêm nhóm G0 cho phân cấp tác nhân cư dân. [@tab:nhom-uc] cho biết mỗi nhóm bao gồm khoảng use case nào, thuộc module yêu cầu chức năng nào và gắn với quy trình nào.

Bảng: Các nhóm use case, module yêu cầu và quy trình liên quan {#tab:nhom-uc}

| Nhóm | Nội dung | Use case | Module FR | Quy trình |
|---|---|---|---|---|
| G1 | Cư trú, căn hộ, xe và thẻ, tài khoản | UC-01 đến UC-10 | RES, AUTH | P-01, P-15 |
| G2 | Cấu hình, chỉ số nước, thông báo phí | UC-11 đến UC-19 | CFG, MTR, FEE | P-02, P-03 |
| G3 | Thu tiền, công nợ, điều chỉnh | UC-20 đến UC-25 | PAY | P-04, P-05 |
| G4 | Phản ánh, sửa chữa, sự cố khẩn | UC-26 đến UC-31 | TKT, EMG | P-06, P-07 |
| G5 | Bảo trì, QR thiết bị, ra vào | UC-32 đến UC-37 | MNT, QR | P-08, P-10 |
| G6 | Thông báo và đặt tiện ích | UC-38 đến UC-42 | NTF, AMN | P-09, P-16 |
| G7 | AI, OCR (UC-48 IoT đã cắt) | UC-43 đến UC-48 | AI, OCR, SIM | P-11, P-12, P-13, P-02 |
| G8 | Nhật ký và báo cáo | UC-49, UC-50 | AUD | P-14 |

### Các nhóm G1 đến G8

Mỗi nhóm có một sơ đồ use case riêng vẽ bằng PlantUML theo UML 2.5.1 [@ref:uml], trong đó tác nhân nằm ngoài ranh giới hệ thống và quan hệ mở rộng chỉ được dùng khi cần. G1 ([@fig:uc-g1]) gồm quản lý quan hệ cư trú, căn hộ, xe, thẻ và tài khoản, với Hành chính là tác nhân chính và Trưởng/phó BQL ở vai trò duyệt.

![Use case nhóm G1: cư trú, căn hộ, xe và thẻ, tài khoản](../../diagrams/svg/uc-g1.svg){#fig:uc-g1}

G2 ([@fig:uc-g2]) có cấu hình có ngày hiệu lực, nhập và khóa chỉ số nước, lập, duyệt và phát hành thông báo phí. UC-17 (BQT duyệt nối tiếp) mở rộng UC-16 và được dùng chung cho cả điều chỉnh và kế hoạch bảo trì.

![Use case nhóm G2: cấu hình, chỉ số nước, thông báo phí](../../diagrams/svg/uc-g2.svg){#fig:uc-g2}

G3 ([@fig:uc-g3]) gồm ghi thu, xử lý giao dịch chưa định danh, nhắc nợ, báo cáo công nợ và điều chỉnh. Tác nhân thời gian của hệ thống lên lịch nhắc nợ nhưng không cắt dịch vụ.

![Use case nhóm G3: thu tiền, công nợ, điều chỉnh](../../diagrams/svg/uc-g3.svg){#fig:uc-g3}

G4 ([@fig:uc-g4]) bao quanh vòng đời ticket từ khi cư dân gửi phản ánh đến khi xác nhận, mở lại hoặc tự đóng, cùng luồng riêng của sự cố khẩn do bảo vệ hoặc kỹ thuật báo.

![Use case nhóm G4: phản ánh, sửa chữa, sự cố khẩn](../../diagrams/svg/uc-g4.svg){#fig:uc-g4}

G5 ([@fig:uc-g5]) gom bảo trì định kỳ với QR thiết bị và toàn bộ luồng QR ra vào, từ cư dân tạo mã đến bảo vệ quét tại chốt.

![Use case nhóm G5: bảo trì, QR thiết bị, ra vào](../../diagrams/svg/uc-g5.svg){#fig:uc-g5}

G6 ([@fig:uc-g6]) gồm soạn, duyệt, nhận thông báo và đặt tiện ích, trong đó việc duyệt lượt đặt chỉ áp dụng cho tiện ích được cấu hình cần duyệt.

![Use case nhóm G6: thông báo và đặt tiện ích](../../diagrams/svg/uc-g6.svg){#fig:uc-g6}

G7 ([@fig:uc-g7]) có gợi ý phân loại phản ánh, hỏi đáp nội quy, quản lý tài liệu hỏi đáp, cờ bất thường và OCR đọc đồng hồ. Sơ đồ vẫn vẽ UC-48 cùng tác nhân mô phỏng, nhưng use case này đã bị cắt khỏi phạm vi.

![Use case nhóm G7: AI và OCR](../../diagrams/svg/uc-g7.svg){#fig:uc-g7}

G8 ([@fig:uc-g8]) nhỏ nhất, chỉ có xem nhật ký thao tác và xem, xuất báo cáo, kèm quản lý thời hạn lưu.

![Use case nhóm G8: nhật ký và báo cáo](../../diagrams/svg/uc-g8.svg){#fig:uc-g8}

## Đặc tả use case tiêu biểu

### UC-16: Kiểm tra và duyệt phát hành thông báo phí

Nhóm chọn ba use case có nhiều ràng buộc nhất để đặc tả đầy đủ, mỗi use case thuộc một nhóm nghiệp vụ khác nhau: phí, ra vào và tiện ích. UC-16 minh họa nguyên tắc người lập khác người duyệt, và nội dung được trình là nội dung được duyệt. [@tab:uc16] tóm tắt đặc tả, [@fig:uc16-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-16 {#tab:uc16}

| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Trưởng/phó BQL (A-04). Phụ: Kế toán hoặc Thủ quỹ (lập và trình), người kiểm, BQT khi luồng được bật |
| Tiền điều kiện | Lô dự thảo của một kỳ và một tòa ở trạng thái nháp, không rỗng, đã có hạn thanh toán |
| Luồng chính | 1. Người lập trình lô, hệ thống chốt dấu nội dung và tạo vòng duyệt. 2. Người kiểm xác nhận đã đối chiếu. 3. Trưởng/phó BQL duyệt lô. 4. Nếu BQT được bật, lô chờ BQT (UC-17), nếu không thì lô sẵn sàng phát hành (UC-18) |
| Luồng thay thế | Trả về: người duyệt nhập lý do, lô quay về dự thảo (EX-304) |
| Ngoại lệ | Lô không ở trạng thái nháp, rỗng hoặc thiếu hạn thanh toán thì không trình được. Người duyệt trùng người trình bị từ chối, người kiểm trùng người trình cũng bị từ chối khi tách quyền được bật. Nội dung lô đổi sau khi trình thì không duyệt được, lô phải trình lại |
| Hậu điều kiện | Lô ở trạng thái chờ BQT, sẵn sàng phát hành hoặc đã quay về dự thảo; mọi bước ghi nhật ký |
| Yêu cầu liên quan | FR-FEE-07, FR-AUTH-04; BR-307, BR-308 |

![Luồng hoạt động UC-16 kiểm tra và duyệt phát hành thông báo phí](../../diagrams/detail/png/uc-16-ad.png){#fig:uc16-ad}

Luồng này tạo ra hai bảo đảm cho dữ liệu tiền. Dấu nội dung chốt lúc trình giúp phát hiện mọi sửa đổi sau đó, nên một lô đã trình mà bị sửa phải trình lại từ đầu. Việc tách người lập, người kiểm và người duyệt ngăn một người tự thông qua thông báo phí do chính mình lập.

### UC-37: Quét và xác nhận tại chốt, nhập bù

UC-37 là điểm nhạy cảm nhất của lớp QR vì hai bảo vệ có thể quét cùng một mã gần như đồng thời. Yêu cầu quy định việc kiểm tra và giảm lượt diễn ra ở máy chủ, không dựa vào thiết bị của bảo vệ. [@tab:uc37] tóm tắt đặc tả và [@fig:uc37-sq] vẽ trình tự giữa bảo vệ và máy chủ.

Bảng: Đặc tả use case UC-37 {#tab:uc37}

| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Bảo vệ (A-09). Phụ: người mang QR (X-01) |
| Tiền điều kiện | Bảo vệ có quyền quét tại tòa, cổng đang hoạt động, QR còn bật |
| Luồng chính | 1. Bảo vệ chọn cổng và chiều vào hoặc ra, quét hoặc nhập mã. 2. Máy chủ kiểm tra mã nhưng chưa ghi hay trừ lượt, trả lý do, tên khách và căn. 3. Bảo vệ đối chiếu rồi bấm cho vào. 4. Máy chủ kiểm lại còn hạn, còn lượt, đúng cổng, chưa thu hồi, rồi trừ một lượt bằng một thao tác có điều kiện và ghi nhật ký |
| Luồng thay thế | Chiều ra chỉ ghi nhận, không trừ lượt, không chặn. Bảo vệ từ chối bắt buộc nhập lý do. Mất mạng thì nhập bù có đánh dấu "nhập bù" |
| Ngoại lệ | Mã hết hạn, hết lượt, sai cổng, đã thu hồi hoặc không tồn tại bị từ chối và ghi nhật ký. Hai bảo vệ cùng quét lượt cuối thì chỉ một người thành công (EX-741, EX-742) |
| Hậu điều kiện | Nhật ký ra vào có kết quả cho vào, từ chối hoặc ghi nhận ra; hệ thống không mở cửa, barrier hay thang máy |
| Yêu cầu liên quan | FR-QR-07 đến FR-QR-11; BR-741, BR-742, BR-746 |

![Trình tự UC-37 quét và xác nhận tại chốt](../../diagrams/detail/png/uc-37-sq.png){#fig:uc37-sq}

Việc tách hai bước kiểm tra và quyết định cho bảo vệ thời gian đối chiếu khách với tên và căn trước khi lượt bị tiêu hao. Lượt chỉ bị trừ ở bước quyết định, trong một câu lệnh có điều kiện nên hai chốt cùng lượt cuối không thể cùng thành công. Hệ thống dừng ở việc ghi nhận và hiển thị kết quả, còn việc mở cổng vẫn do con người hoặc thiết bị ngoài hệ thống thực hiện (D-010).

### UC-41: Đặt và hủy tiện ích

UC-41 thuộc nhóm nghiệp vụ được đưa vào phạm vi theo đính chính của người dùng ở giai đoạn phân tích, giới hạn ở tiện ích do chung cư quản lý. Use case có chuỗi kiểm tra trước khi lưu và hai quy tắc được chọn có chủ đích: không tính phí và không chặn vì nợ. [@tab:uc41] tóm tắt đặc tả và [@fig:uc41-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-41 {#tab:uc41}

| Mục | Nội dung |
|---|---|
| Tác nhân | Cư dân (A-01 đến A-03) |
| Tiền điều kiện | Cư dân có quan hệ cư trú hiệu lực; tiện ích có cấu hình và đang mở |
| Luồng chính | 1. Cư dân chọn tiện ích, ngày, khung giờ, số khách đi cùng. 2. Máy chủ kiểm tra tiện ích không đóng bảo trì, khung giờ nằm trong giờ mở và đúng lưới slot, quan hệ cư trú xác định được, quota của căn còn, sức chứa và slot còn trống. 3. Lượt đặt được lưu, tự xác nhận hoặc chờ duyệt nếu tiện ích cấu hình cần duyệt |
| Luồng thay thế | Hủy trước giờ cấu hình thì trả quota; vắng mặt được ghi nhận, vượt ngưỡng thì nhắc, không khóa (FR-AMN-05) |
| Ngoại lệ | Hết quota, hết chỗ, trùng slot, tiện ích đóng bảo trì hoặc quan hệ cư trú không rõ thì từ chối với mã lỗi riêng. Căn còn nợ phí vẫn đặt được, hệ thống chỉ cảnh báo BQL (EX-795) |
| Hậu điều kiện | Lượt đặt ở trạng thái xác nhận hoặc chờ duyệt; khi tiện ích đóng bảo trì thì các lượt tương lai bị hủy và quota được trả (FR-AMN-08) |
| Yêu cầu liên quan | FR-AMN-02 đến FR-AMN-07; BR-794 đến BR-798 |

![Luồng hoạt động UC-41 đặt và hủy tiện ích](../../diagrams/detail/png/uc-41-ad.png){#fig:uc41-ad}

Chống chồng lịch được thực hiện bằng giao dịch nguyên tử phía máy chủ nên hai cư dân đặt cùng khung giờ không thể cùng thành công (FR-AMN-04). Tiện ích không tính phí và không chặn theo công nợ theo quyết định D-025 của người dùng (BR-795, BR-796).

## Yêu cầu chức năng

### Tổng hợp theo module

SRS chọn lọc 147 yêu cầu chức năng trong phạm vi, chia thành mười lăm module, cộng bốn yêu cầu mô phỏng IoT (FR-SIM-01 đến FR-SIM-04) đã đánh dấu cắt theo D-117. Mỗi yêu cầu mô tả một hành vi kiểm chứng được, có đợt triển khai từ 1 đến 5, mức ưu tiên M (phải làm) hoặc S (nên làm), truy vết đến quy trình và quy tắc, và tiêu chí chấp nhận viết theo mẫu Given, When, Then. [@tab:fr-tong] liệt kê số yêu cầu theo module.

Bảng: Số yêu cầu chức năng theo module {#tab:fr-tong}

| Module | Số FR | Nội dung | Đợt |
|---|---|---|---|
| RES | 16 | Cư dân, căn hộ, quan hệ cư trú, xe và thẻ | 1 |
| AUTH | 7 | Tài khoản, vai trò, phân quyền, hiển thị PII | 1 |
| CFG | 2 | Cấu hình có ngày hiệu lực | 1 |
| FEE | 11 | Biểu phí, lập và duyệt thông báo phí | 1 |
| MTR | 9 | Chỉ số nước, khóa kỳ, đính chính | 1 |
| PAY | 23 | Thu tiền, công nợ, điều chỉnh, VietQR | 1 |
| TKT | 10 | Phản ánh và work order | 1 |
| EMG | 5 | Sự cố khẩn cấp | 1 |
| MNT | 9 | Tài sản và bảo trì định kỳ | 1 |
| QR | 12 | QR thiết bị, khách, chốt bảo vệ | 2 |
| NTF | 8 | Thông báo | 1 |
| AMN | 9 | Đặt tiện ích | 1 |
| AUD | 7 | Nhật ký và báo cáo | 1 |
| AI | 16 | A1, A2, A3, công tắc ngắt AI | 3 |
| OCR | 3 | Đọc chỉ số từ ảnh | 4 |
| SIM | 4 (cắt) | Mô phỏng IoT | 5 |

Về tổng thể có 116 yêu cầu ở đợt 1, 12 ở đợt 2, 16 ở đợt 3 và 3 ở đợt 4. Trong 147 yêu cầu, 103 có mức M và 44 có mức S. Cách xếp đợt cho phép giữ nguyên lõi nghiệp vụ khi cắt các lớp sau, như đã làm với IoT.

### Lõi nghiệp vụ

Nhóm lõi gồm cư trú, chỉ số, phí, thu tiền và điều chỉnh, tức vòng khép kín từ khai báo đến báo cáo nợ. [@tab:fr-loi] chọn các yêu cầu thể hiện rõ nhất những nguyên tắc ràng buộc của hệ thống.

Bảng: Yêu cầu chức năng tiêu biểu của lõi nghiệp vụ {#tab:fr-loi}

| Yêu cầu | Nội dung | Đợt, ưu tiên |
|---|---|---|
| Yêu cầu FR-RES-05 | Khi quan hệ cư trú kết thúc, tự thu hồi quyền ứng dụng, QR, xe, thẻ, lượt đặt tiện ích tương lai gắn với quan hệ đó | 1, M |
| Yêu cầu FR-AUTH-04 | Tách người lập và người duyệt trên cùng đối tượng | 1, M |
| Yêu cầu FR-CFG-01 | Mọi tham số nghiệp vụ là cấu hình có ngày hiệu lực | 1, M |
| Yêu cầu FR-MTR-02 | Tiêu thụ bằng kỳ này trừ kỳ trước, chặn số giảm | 1, M |
| Yêu cầu FR-FEE-07 | Kiểm tra và duyệt theo lô kỳ và tòa; BQT duyệt nối tiếp khi bật | 1, M |
| Yêu cầu FR-PAY-05 | Giao dịch đã ghi không sửa, không xóa; sai thì đảo hoặc điều chỉnh | 1, M |
| Yêu cầu FR-PAY-12 | Thông báo chưa có thu thì hủy và thay thế, đã có thu thì điều chỉnh | 1, M |
| Yêu cầu FR-PAY-21 | Tự ghi thu khi mã, số tiền, hạn và công nợ đều khớp | 1, S |

Ví dụ, tiêu chí chấp nhận của FR-MTR-02 nêu rằng khi kỳ trước là 120 và kỳ này nhập 110 không kèm lý do thì bị chặn (EX-201), nên có thể chuyển thẳng thành một ca kiểm thử.

### Vận hành

Nhóm vận hành gồm phản ánh, sự cố, bảo trì, QR, thông báo và tiện ích. Đặc điểm chung là nhiều trạng thái, nhiều tác nhân và nhiều điểm cần kiểm tra phía máy chủ. [@tab:fr-vh] liệt kê các yêu cầu tiêu biểu.

Bảng: Yêu cầu chức năng tiêu biểu của nhóm vận hành {#tab:fr-vh}

| Yêu cầu | Nội dung | Đợt, ưu tiên |
|---|---|---|
| Yêu cầu FR-TKT-04 | Vòng đời ticket có chờ vật tư và mở lại trong hạn khi cư dân không đạt | 1, M |
| Yêu cầu FR-EMG-01 | Ca khẩn đi luồng riêng, không phụ thuộc AI, có người phụ trách ngay | 1, M |
| Yêu cầu FR-MNT-04 | Checklist có mục ảnh bắt buộc, thiếu ảnh thì không nộp | 1, M |
| Yêu cầu FR-QR-07 | Kiểm tra còn hạn, còn lượt, đúng cổng, chưa thu hồi; giảm lượt nguyên tử | 2, M |
| Yêu cầu FR-QR-12 | Giảm rủi ro chụp lại QR bằng hạn ngắn, lượt và thu hồi; rủi ro còn lại được nêu trong báo cáo | 2, S |
| Yêu cầu FR-NTF-03 | Lưu riêng trạng thái gửi, nhận, đọc cho từng người nhận | 1, M |
| Yêu cầu FR-AMN-04 | Chống chồng lịch phía máy chủ bằng giao dịch nguyên tử | 1, M |
| Yêu cầu FR-AUD-01 | Nhật ký bất biến, không có chức năng sửa hay xóa | 1, M |

Yêu cầu FR-QR-12 cho thấy nhóm xem mã QR chụp lại là rủi ro có thật. Việc giảm rủi ro dựa vào hạn ngắn, số lượt và khả năng thu hồi ngay, không dựa vào việc ngăn chụp ảnh, và phần rủi ro còn lại được trình bày ở các chương đánh giá.

### AI và OCR

Nhóm này có mười chín yêu cầu và chịu các ràng buộc chặt nhất về quyền quyết định. Mọi yêu cầu của nhóm AI đều đặt người dùng ở vị trí quyết định cuối, và hệ thống phải chạy được khi AI tắt. [@tab:fr-ai] chọn tám yêu cầu thể hiện các ràng buộc đó.

Bảng: Yêu cầu chức năng tiêu biểu của AI và OCR {#tab:fr-ai}

| Yêu cầu | Nội dung | Đợt, ưu tiên |
|---|---|---|
| Yêu cầu FR-AI-01 | A1 gợi ý nhóm, mức ưu tiên, đội kèm độ tin cậy; điều phối viên quyết định cuối | 3, M |
| Yêu cầu FR-AI-02 | Baseline từ khóa luôn sẵn sàng; hệ thống chạy được khi AI tắt hoặc lỗi | 3, M |
| Yêu cầu FR-AI-04 | Không gửi PII hay ảnh cư dân ra dịch vụ ngoài | 3, M |
| Yêu cầu FR-AI-08 | A2 trả lời kèm trích dẫn, từ chối khi thiếu căn cứ và chuyển người | 3, M |
| Yêu cầu FR-AI-12 | A3 dùng quy tắc cứng và thống kê trên chỉ số nước; thiếu lịch sử thì không tính | 3, M |
| Yêu cầu FR-AI-13 | Kết quả là cờ cần kiểm tra, Kỹ thuật đóng cờ kèm kết luận | 3, M |
| Yêu cầu FR-AI-16 | Công tắc ngắt AI toàn cục: kích hoạt bởi Quản trị HT hoặc Trưởng/phó BQL, chỉ Quản trị HT hủy; có lý do và nhật ký | 3, M |
| Yêu cầu FR-OCR-01 | OCR đọc số từ ảnh đồng hồ, người xác nhận trước khi lưu | 4, M |

Ba yêu cầu OCR còn một điều kiện bật: chỉ bật khi có bộ ảnh có quyền sử dụng và đã kiểm kê giấy phép (FR-OCR-03). Kết quả đo AI và OCR trên dữ liệu tổng hợp được trình bày ở Chương 7.

## Yêu cầu phi chức năng

### Bảo mật, riêng tư và toàn vẹn

SRS nêu mười ba yêu cầu phi chức năng, chọn lọc theo mô hình chất lượng ISO/IEC 25010 [@ref:iso25010] và danh sách kiểm bảo mật OWASP ASVS [@ref:asvs]. Nhóm không tuyên bố đạt chứng nhận nào, mỗi yêu cầu chỉ kèm một tiêu chí chấp nhận và cách kiểm (kiểm thử, kịch bản hoặc rà soát). Sáu yêu cầu đầu liên quan đến bảo mật, riêng tư, toàn vẹn và định dạng dữ liệu ([@tab:nfr-bm]).

Bảng: Yêu cầu phi chức năng về bảo mật, riêng tư và toàn vẹn {#tab:nfr-bm}

| Yêu cầu | Nội dung rút gọn | Cách kiểm |
|---|---|---|
| Yêu cầu NFR-01 | Xác thực bằng danh tính riêng; mật khẩu lưu dạng băm có muối; khóa tạm khi sai liên tiếp; phiên hết hạn | Kiểm thử |
| Yêu cầu NFR-02 | Kiểm quyền phía máy chủ cho mọi thao tác, không dựa vào việc ẩn giao diện | Kiểm thử |
| Yêu cầu NFR-03 | Truyền dữ liệu mã hóa; dữ liệu nhạy cảm không vào nhật ký ứng dụng; kiểm tra đầu vào | Rà soát theo ASVS chọn lọc |
| Yêu cầu NFR-04 | Gắn nhãn PII, tối thiểu hóa, không dữ liệu cá nhân thật; khung Luật 91/2025/QH15 và Nghị định 356/2025/NĐ-CP, không tuyên bố tuân thủ | Rà soát và kiểm thử |
| Yêu cầu NFR-05 | Ghi thu, lượt QR và đặt chỗ theo giao dịch nguyên tử, không mất khi lỗi giữa chừng | Kiểm thử |
| Yêu cầu NFR-06 | Tiền là số nguyên đồng, múi giờ Asia/Ho_Chi_Minh, giao diện tiếng Việt có dấu | Kiểm thử |

NFR-04 chỉ nêu khung bảo vệ dữ liệu cá nhân mà nhóm chọn, gồm Luật Bảo vệ dữ liệu cá nhân [@ref:luat91] và Nghị định hướng dẫn [@ref:nd356]. Nhóm chưa đối chiếu toàn văn và không tuyên bố hệ thống tuân thủ (quyết định D-136, D-156). Cách làm cụ thể là dùng dữ liệu tổng hợp và hiển thị thông tin cá nhân theo vai trò (FR-AUTH-06).

### Vận hành và kiểm chứng

Bảy yêu cầu còn lại nói về cách hệ thống chạy, được bảo trì, sao lưu và kiểm thử ([@tab:nfr-vh]). Một số yêu cầu mang tính giữ chỗ và được ghi rõ là chỉ phục vụ trình diễn, như ngưỡng hiệu năng.

Bảng: Yêu cầu phi chức năng về vận hành và kiểm chứng {#tab:nfr-vh}

| Yêu cầu | Nội dung rút gọn | Cách kiểm |
|---|---|---|
| Yêu cầu NFR-07 | Chạy trực tuyến trên VPS thử nghiệm và chính thức với dữ liệu tổng hợp; khôi phục được dữ liệu mẫu; không cam kết mức dịch vụ (SLA) | Kiểm thử |
| Yêu cầu NFR-08 | Phát hành một kỳ cho mọi căn trong 60 giây, thao tác thường trong 2 giây, với dữ liệu hai tòa; số chỉ phục vụ trình diễn | Kiểm thử |
| Yêu cầu NFR-09 | Giá trị nghiệp vụ không gắn cứng; phụ thuộc ngoài qua giao diện chuẩn | Rà soát mã |
| Yêu cầu NFR-10 | Mỗi yêu cầu chức năng có kiểm thử truy vết; có bộ dữ liệu tổng hợp tham số hóa | Rà soát |
| Yêu cầu NFR-11 | AI kèm độ tin cậy và nguồn; lưu phiên bản mô hình; tách dữ liệu tổng hợp, công khai, thật khi đánh giá | Rà soát |
| Yêu cầu NFR-12 | Sao lưu PostgreSQL và thư mục tệp hằng ngày; RPO 24 giờ, RTO 4 giờ; diễn tập khôi phục | Kiểm thử |
| Yêu cầu NFR-13 | Mất mạng tại chốt hoặc hiện trường thì nhập bù thủ công; không cam kết đồng bộ tự động | Kịch bản |

RPO (Recovery Point Objective) là lượng dữ liệu tối đa chấp nhận mất, RTO (Recovery Time Objective) là thời gian khôi phục tối đa; hai giá trị này do người dùng quyết định (D-098) và phù hợp với hệ thống chạy trên một máy, không có bản sao dự phòng. Ngưỡng 60 giây và 2 giây trong NFR-08 là giá trị cấu hình giữ chỗ, chưa phải cam kết hiệu năng đo trên người dùng thật. Yêu cầu NFR-09 đòi hỏi mọi đơn giá, ngưỡng và hạn mức nằm trong cấu hình có ngày hiệu lực, không nằm trong mã, và đó là điều kiện để phí được tính đúng khi biểu phí đổi.

## Quy tắc nghiệp vụ và ngoại lệ chính

### Tiền và quyền

Quy tắc nghiệp vụ (BR) và ngoại lệ (EX) được xác lập cùng danh mục quy trình, mỗi quy tắc truy vết tới yêu cầu chức năng và tiêu chí thành công. Nhóm chọn mười bốn quy tắc và ngoại lệ có ảnh hưởng lớn nhất đến thiết kế, chia thành hai bảng. [@tab:br-tien] gồm các quy tắc về tiền, quyền và cư trú.

Bảng: Quy tắc và ngoại lệ về tiền, quyền và cư trú {#tab:br-tien}

| Mã | Nội dung | Hệ quả thiết kế |
|---|---|---|
| Quy tắc BR-201, ngoại lệ EX-201 | Tiêu thụ nước bằng kỳ này trừ kỳ trước; số giảm không rõ lý do bị chặn | Kiểm tra phía máy chủ; ngoại lệ thay đồng hồ có luồng duyệt riêng |
| Quy tắc BR-406 | Giao dịch đã ghi không xóa, không sửa; sai thì đảo hoặc điều chỉnh | Sổ ghi chỉ thêm, bút toán đảo |
| Quy tắc BR-501, BR-502 | Hủy thông báo khác điều chỉnh giao dịch; chỉ hủy khi chưa có thu | Hai nhánh xử lý riêng, bản thay thế liên kết bản cũ |
| Quy tắc BR-307, BR-308 | Lập, kiểm, duyệt phát hành do các vai khác nhau, BQT nối tiếp khi bật; người lập khác người duyệt | Tách quyền theo đối tượng |
| Quy tắc BR-106 | Hết quan hệ cư trú thì tự thu hồi quyền ứng dụng, QR, xe, thẻ | Thu hồi theo sự kiện kết thúc quan hệ |
| Quy tắc BR-405 | Giao dịch không định danh vào hàng chờ, không tự gạch nợ | Hàng chờ riêng, gán sau khi có bằng chứng |
| Quy tắc BR-408 | Nhắc nợ theo lịch cấu hình, không tự cắt dịch vụ | Không có chức năng khóa dịch vụ |

BR-406 loại bỏ khả năng sửa số liệu để che lỗi, vì mọi thay đổi để lại bút toán mới kèm lý do và người duyệt. BR-307 và BR-308 áp dụng cùng nguyên tắc cho con người: không ai tự lập rồi tự duyệt thông báo phí của mình.

### Vận hành, QR và AI

[@tab:br-vh] gồm các quy tắc về ra vào, tiện ích, AI và nhật ký. Chúng chủ yếu giới hạn quyền tự quyết của hệ thống tự động.

Bảng: Quy tắc về vận hành, QR, tiện ích, AI và nhật ký {#tab:br-vh}

| Mã | Nội dung | Hệ quả thiết kế |
|---|---|---|
| Quy tắc BR-711 | Ca khẩn đi luồng riêng, không chờ AI phân loại | Luồng khẩn tách khỏi A1 |
| Quy tắc BR-741 | QR ngẫu nhiên, tra cứu phía máy chủ; có hạn, lượt, cổng, thu hồi; giảm lượt nguyên tử | Không nhúng quyền vào nội dung mã |
| Quy tắc BR-795, BR-796 | Tiện ích không tính phí, không chặn đặt vì nợ phí | Chỉ cảnh báo BQL |
| Quy tắc BR-751 | A1 chỉ gợi ý, người quyết định cuối, lưu cả gợi ý và quyết định | Bảng lưu cặp gợi ý và quyết định |
| Quy tắc BR-762 | A2 trả lời kèm nguồn, từ chối khi thiếu căn cứ | Ngưỡng từ chối và trích dẫn bắt buộc |
| Quy tắc BR-773 | A3 chỉ gắn cờ cần kiểm tra, không gọi là rò rỉ đã xác nhận | Cờ có vòng đời, người đóng cờ kèm kết luận |
| Quy tắc BR-781 | Nhật ký bất biến, ghi giá trị trước và sau, không sửa, xóa | Nhật ký chỉ thêm |
| Quy tắc BR-784 | BQT xem báo cáo tổng hợp, không xem PII chi tiết ngoài phạm vi duyệt | Phân quyền xem theo vai trò |

Ba quy tắc BR-751, BR-762 và BR-773 giữ AI ở lớp gợi ý: mọi tác động lên tiền, quyền ra vào hay chỉ số đều cần người xác nhận. Ngoại lệ EX-772 (căn trống thật có tiêu thụ bằng không hợp lệ) được nêu trong danh mục nhưng chưa có trong mã, như mục tiếp theo sẽ ghi rõ.

## Tiêu chí thành công và giới hạn

### Tiêu chí và kịch bản trình diễn

Bộ tiêu chí thành công (SC) cho lõi nghiệp vụ gồm 17 tiêu chí SC-101 đến SC-117, được viết để kiểm chứng bằng kiểm thử tự động, kịch bản hoặc rà soát. Các tiêu chí gom theo nhóm như sau. SC-101 yêu cầu vòng khép kín từ cư dân đến báo cáo nợ chạy được. SC-102 và SC-115 nói về cư trú, xe và thẻ. SC-103 đến SC-108 kiểm các luật về chỉ số, phí, lập và duyệt, thu tiền và điều chỉnh. SC-109 là ma trận phân quyền. SC-110 đến SC-114 gồm phản ánh, sự cố khẩn, bảo trì, thông báo, nhật ký và báo cáo. SC-116 kiểm đặt tiện ích và SC-117 kiểm cấu hình có ngày hiệu lực.

Tám kịch bản trình diễn từ DEMO-01 đến DEMO-08 ghép các tiêu chí thành những chuỗi thao tác hoàn chỉnh ([@tab:demo]); kịch bản DEMO-09 về IoT bị cắt cùng UC-48.

Bảng: Kịch bản trình diễn đầu cuối {#tab:demo}

| Kịch bản | Nội dung |
|---|---|
| Kịch bản DEMO-01 | Một kỳ phí trọn vẹn, từ khai báo cư dân, nhập chỉ số đến phát hành, ghi thu thiếu và báo cáo công nợ |
| Kịch bản DEMO-02 | Phản ánh đến đóng, có từ chối và mở lại, kèm một ca khẩn đi luồng riêng |
| Kịch bản DEMO-03 | Bảo trì theo lịch với QR thiết bị, checklist ảnh, ticket liên kết, người sai ca bị từ chối |
| Kịch bản DEMO-04 | Ra vào bằng QR khách, hết lượt, thu hồi, chuyển đồ cần duyệt, quét đồng thời |
| Kịch bản DEMO-05 | Đặt tiện ích, chặn trùng slot, hết quota, hủy trả quota, tiện ích đóng bảo trì |
| Kịch bản DEMO-06 | Điều chỉnh sau phát hành: chưa thu thì hủy và thay thế, đã thu thì bút toán điều chỉnh |
| Kịch bản DEMO-07 | Chuyển nhà giữa kỳ, thu hồi quyền, quan hệ mới, nợ vẫn gắn căn |
| Kịch bản DEMO-08 | Hỏi đáp có nguồn, từ chối ngoài tài liệu, chuỗi chỉ số bị gắn cờ |

Các tiêu chí này đều đo trên dữ liệu tổng hợp. Nhóm chưa đo mức hài lòng người dùng (thang SUS, System Usability Scale) và chưa đo thời gian xử lý so với cách làm cũ, và đó là hạn chế đã nêu ở Chương 1 (D-156). Những nội dung cần BQL xác nhận (Q05, Q08, Q10, C03) vẫn là giả định vì BQL chỉ trả lời khảo sát.

### Lệch giữa mô hình và mã

Các sơ đồ chi tiết được vẽ theo mã đang chạy nên làm lộ những chỗ mã chưa khớp mô hình. Nhóm ghi các chỗ này vào mục "Lệch SRS" của từng nhóm hình, và nêu dưới đây những điểm ảnh hưởng nhiều nhất đến giới hạn của bản đóng băng.

Ở nhóm cư trú và phí, L-02 ghi rằng không có API tạo dự án, tòa hay tầng, dữ liệu tòa đến từ dữ liệu khởi tạo. L-03 cho thấy tác vụ rà soát danh sách cư dân có trong máy chủ nhưng giao diện web chưa có nút hoàn thành rà soát. L-08 cho thấy cờ "cần kiểm tra" không sinh lúc nhập chỉ số, chỉ sinh khi quản trị hệ thống chạy A3 cho kỳ đã khóa. L-14 là một lỗi thật đã được tái hiện bằng kiểm thử: với chính sách giữ thông báo thiếu chỉ số, lô vẫn chuyển sang đã phát hành nhưng thông báo bị giữ không có đường phát hành tiếp; lỗi đã được sửa theo quyết định D-170 bằng thao tác phát hành lẻ của Trưởng/phó BQL, chỉ có hình UC-18 chưa vẽ bước này.

Ở nhóm AI và nhật ký, A3 không tự chạy mà chỉ chạy tay bằng quyền cấu hình hệ thống. EX-772 chưa có nên tiêu thụ bằng không kéo dài vẫn tạo cờ cho căn trống. Với OCR, máy chủ không lưu gợi ý, độ tin cậy hay xác nhận, và việc người xác nhận chỉ được ép ở giao diện, máy chủ tin trường nguồn dữ liệu. Nhà cung cấp AI ngoài chưa được cài, nhánh gọi dịch vụ ngoài luôn bị chặn. Nhóm giữ nguyên các điểm này trong mô hình thay vì sửa sơ đồ cho khớp SRS.

## Tiểu kết chương

Chương này đã xác lập mười hai nhóm tác nhân có tài khoản và các bên ngoài, mười sáu quy trình nghiệp vụ, năm mươi use case (bốn mươi chín trong phạm vi), 147 yêu cầu chức năng, mười ba yêu cầu phi chức năng, các quy tắc nghiệp vụ chính và tiêu chí thành công. Các yêu cầu cùng theo ba nguyên tắc: giao dịch tiền chỉ thêm bút toán đảo, người lập khác người duyệt, AI chỉ gợi ý. Một số chỗ mã chưa khớp mô hình đã được ghi rõ ở mục 3.8. Chương tiếp theo mô tả kiến trúc, cơ sở dữ liệu và thiết kế bảo mật đáp ứng các yêu cầu này.
