### Sơ đồ lớp miền nghiệp vụ

Trước khi thiết kế bảng, nhóm vẽ mô hình miền nghiệp vụ bằng sơ đồ lớp UML. Sơ đồ chỉ giữ thuộc tính nghiệp vụ và quan hệ kèm bội số, không ghi phương thức hay kiểu dữ liệu, để người đọc nghiệp vụ kiểm được mà chưa cần biết cơ sở dữ liệu. Lớp có nhãn «tham chiếu» là lớp đã vẽ đầy đủ ở sơ đồ khác, chỉ được nhắc lại để thấy quan hệ. Thuộc tính có nhãn [PII] là dữ liệu cá nhân, chịu quy tắc che và lưu giữ ở mục Phân quyền và bảo mật. Mô hình được chia thành năm sơ đồ theo nhóm nghiệp vụ.

Sơ đồ thứ nhất ([@fig:dm-a]) mô tả không gian và cư trú. Dự án gồm các tòa, mỗi tòa gồm các căn hộ. Một cá nhân gắn với căn hộ qua quan hệ cư trú có loại (chủ, thuê, ở cùng), ngày bắt đầu và ngày kết thúc, nên cùng một người có thể có nhiều quan hệ theo thời gian. Xe và thẻ cư dân gắn với quan hệ cư trú chứ không gắn trực tiếp với người, vì vậy khi quan hệ kết thúc thì xe và thẻ cũng hết căn cứ sử dụng. Tài khoản ứng dụng là tùy chọn với mỗi cá nhân và nhận vai trò theo phạm vi tòa hoặc căn.

![Sơ đồ lớp miền không gian, cư trú, tài khoản, xe và thẻ](../figures/models/png/dm-a.png){#fig:dm-a}

Sơ đồ thứ hai ([@fig:dm-b1]) mô tả chỉ số nước và thông báo phí. Mỗi đồng hồ nước ghi nhận một chỉ số trong mỗi kỳ thanh toán. Thông báo phí của một căn trong một kỳ gồm nhiều dòng phí, mỗi dòng thuộc một loại phí và được tính theo tham số cấu hình có ngày hiệu lực. Mỗi dòng phí sinh đúng một khoản phải thu gắn với căn hộ, nên công nợ đi theo căn chứ không theo người ở.

![Sơ đồ lớp miền chỉ số nước, biểu phí và thông báo phí](../figures/models/png/dm-b1.png){#fig:dm-b1}

Sơ đồ thứ ba ([@fig:dm-b2]) mô tả thu tiền và công nợ. Một giao dịch thu được chia thành các phân bổ, mỗi phân bổ gạch vào một khoản phải thu; phần tiền dư được ghi vào dư có của căn. Điều chỉnh không sửa thông báo hay giao dịch cũ mà tham chiếu tới chúng để thay thế, điều chỉnh hoặc đảo, đúng nguyên tắc sổ cái chỉ ghi thêm.

![Sơ đồ lớp miền thu tiền, công nợ và điều chỉnh](../figures/models/png/dm-b2.png){#fig:dm-b2}

Sơ đồ thứ tư ([@fig:dm-c]) mô tả vận hành. Phản ánh (ticket) do căn hộ gửi có thể sinh nhiều phiếu việc (work order); sự cố khẩn và kết quả checklist không đạt cũng có thể mở phản ánh. Kế hoạch bảo trì sinh công việc theo lịch trên từng thiết bị, mỗi công việc được thực hiện bằng một phiếu việc gồm các kết quả checklist. Gợi ý phân loại của AI là lớp riêng gắn với phản ánh, lưu cả quyết định cuối cùng của con người, và cờ bất thường gắn với chỉ số nước kỳ.

![Sơ đồ lớp miền phản ánh, sự cố, bảo trì và gợi ý AI](../figures/models/png/dm-c.png){#fig:dm-c}

Sơ đồ thứ năm ([@fig:dm-d]) gom các nghiệp vụ còn lại: mã QR cho phép vào do cư dân có quan hệ cư trú hiệu lực tạo ra và các lượt quét tại chốt; tiện ích và lượt đặt; thông báo cùng bản gửi theo từng người nhận; tài liệu nội quy dùng cho hỏi đáp; và nhật ký thao tác.

![Sơ đồ lớp miền ra vào bằng QR, thông báo, tiện ích, tri thức và nhật ký](../figures/models/png/dm-d.png){#fig:dm-d}

Mỗi lớp miền ứng với một hoặc vài bảng trong các sơ đồ quan hệ thực thể ở mục tiếp theo. Khi thiết kế vật lý, một số lớp được tách thành nhiều bảng hoặc có thêm bảng lịch sử và bảng tham chiếu, nên số bảng lớn hơn số lớp miền.
