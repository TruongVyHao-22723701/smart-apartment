<!--
Dàn ý chương 3
3.1 Thu thập yêu cầu: nguồn thông tin; kết quả khảo sát; tài liệu quy trình; yêu cầu rút ra; hạn chế
3.2 Tác nhân và vai trò: tác nhân có tài khoản; tác nhân bên ngoài và phân quyền
3.3 Quy trình nghiệp vụ: cư trú, chỉ số, xe và phí; thu tiền và điều chỉnh; vận hành; AI và giám sát
3.4 Mô hình use case: tổng quan; các nhóm
3.5 Đặc tả use case tiêu biểu: UC-16, UC-37, UC-41
3.6 Yêu cầu chức năng theo nhóm
3.7 Yêu cầu phi chức năng
3.8 Quy tắc nghiệp vụ và ngoại lệ chính
3.9 Tiêu chí thành công: tiêu chí; kịch bản trình diễn
Tiểu kết
Nguồn: research/gptwork-synthesis/01, 02; SRS §3-§5; process-catalog; use-cases; success-criteria.
-->

# Phân tích yêu cầu

Chương này trình bày cách nhóm thu thập thông tin và chuyển nhu cầu vận hành nêu ở Chương 1 thành yêu cầu có thể kiểm chứng. Sau phần thu thập yêu cầu là tác nhân, mười sáu quy trình nghiệp vụ, mô hình use case, yêu cầu chức năng và phi chức năng, quy tắc nghiệp vụ và tiêu chí thành công.

## Thu thập yêu cầu

### Nguồn thông tin và cách thực hiện

Nhóm thu thập thông tin bằng hai nguồn từ phía ban quản lý (BQL), tóm tắt trong [@tab:nguon]. Nguồn chính là một bảng hỏi gửi ngày 17/10/2026, và nguồn bổ sung là một tài liệu quy trình làm việc do nhân viên đang làm trong bộ phận quản lý chung cư cung cấp. Nhóm không thực hiện được phỏng vấn trực tiếp.

Bảng: Nguồn thông tin dùng để thu thập yêu cầu {#tab:nguon}
| Nguồn | Người cung cấp | Nội dung | Giới hạn |
|---|---|---|---|
| Bảng hỏi gửi 17/10/2026 | Một trưởng hoặc phó ban quản lý, 5–10 năm kinh nghiệm | Cư dân, căn hộ, phí, thu tiền, công nợ | Một người trả lời; nhiều câu chọn nhiều phương án |
| Tài liệu quy trình làm việc | Nhân viên bộ phận quản lý chung cư | Cơ cấu, kỹ thuật, sửa chữa, vệ sinh, khẩn cấp | Không ghi ngày ban hành, phiên bản, dự án |

Bảng hỏi gồm phần thông tin người trả lời, phần về cư dân và căn hộ, phần về phí, thu tiền và công nợ, cùng các phần tiếp theo. Bản kết quả mà nhóm sử dụng có câu trả lời cho các phần đầu, còn phần sau không có câu trả lời. Vì vậy khảo sát chỉ cung cấp bằng chứng cho nghiệp vụ cư trú và tài chính.

### Kết quả khảo sát

Phần cư dân và căn hộ cho thấy hồ sơ gắn với căn hộ thay đổi theo thời gian và cần giữ lịch sử, như tóm tắt trong [@tab:ks-cutru].

Bảng: Kết quả khảo sát về cư dân và căn hộ {#tab:ks-cutru}
| Nội dung hỏi | Kết quả chính |
|---|---|
| Quan hệ giữa người và căn hộ | Một căn có thể có nhiều người hoặc nhóm thuê; cần theo dõi thời gian bắt đầu và kết thúc |
| Khi đổi chủ hoặc người thuê | Kết thúc hiệu lực hồ sơ cũ, giữ lịch sử và liên kết hồ sơ mới |
| Người lập và cập nhật hồ sơ | Hành chính hoặc chăm sóc khách hàng tạo, xác nhận và cập nhật hồ sơ |
| Thời điểm cập nhật | Cập nhật khi có bất kỳ thay đổi nào |
| Công cụ đang dùng | Bảng tính và phần mềm kế toán hoặc quản lý sẵn có |
| Tạm trú | BQL hướng dẫn cư dân tự đăng ký và xác nhận thông tin trong phạm vi phụ trách |

Phần phí và thu tiền cung cấp nhiều chi tiết hơn, nhưng một số câu trả lời chọn nhiều phương án nên chưa xác định được một quy trình duy nhất ([@tab:ks-phi]).

Bảng: Kết quả khảo sát về phí, thu tiền và công nợ {#tab:ks-phi}
| Nội dung hỏi | Kết quả chính |
|---|---|
| Các khoản thu và cách tính | Phí quản lý theo diện tích; xe theo số lượng và loại; điện, nước theo tiêu thụ hoặc bậc giá, lượt hoặc thỏa thuận |
| Ghi và kiểm tra chỉ số | Kế toán, thủ quỹ hoặc kỹ thuật ghi; kỹ thuật kiểm tra |
| Lập và duyệt thông báo phí | Kế toán hoặc thủ quỹ lập; có bước kiểm tra và phê duyệt trước khi phát hành |
| Xác nhận đã thu | Đối chiếu phiếu thu, sao kê hoặc tín hiệu từ ngân hàng, phần mềm |
| Thu thiếu, thu dư | Ghi nhận số thực thu và giữ phần nợ, hoặc chờ đủ; tiền dư chuyển kỳ sau, hoàn lại hoặc bù khoản khác |
| Giao dịch không rõ của ai | Có xảy ra, cần đối chiếu bằng chứng |
| Sai đơn giá hoặc chỉ số sau phát hành | Thu hồi, hủy thông báo rồi phát hành lại; có nhóm người duyệt điều chỉnh |
| Cách nhắc nợ | Điện thoại, tin nhắn, thư điện tử, ứng dụng, giấy, gặp trực tiếp, tự động |

Khảo sát cũng để lại những điểm chưa rõ như đơn giá, loại diện tích dùng để tính, quy tắc làm tròn, thẩm quyền của từng người duyệt và cách xử lý khi thông báo sai đã được thanh toán. Hai phương án cùng được chọn ở câu thu thiếu không đủ để suy ra một chính sách tự động. Nhóm xử lý các điểm này bằng giả định và tham số cấu hình.

### Thông tin từ tài liệu quy trình

Tài liệu quy trình bổ sung những mảng mà khảo sát không trả lời, đặc biệt là công việc kỹ thuật và dịch vụ hằng ngày ([@tab:tl-quytrinh]). Vì tài liệu không ghi ngày ban hành, nhóm chỉ dùng nó để nhận diện công việc, trách nhiệm và bằng chứng cần lưu.

Bảng: Nội dung chính rút từ tài liệu quy trình của ban quản lý {#tab:tl-quytrinh}
| Mảng | Nội dung tài liệu mô tả |
|---|---|
| Tổ chức | Trưởng và phó ban, hành chính, kế toán, thủ quỹ, kỹ thuật, bảo vệ, vệ sinh, cảnh quan |
| Kỹ thuật | Nhật ký, bàn giao ca, kiểm tra thiết bị định kỳ có văn bản và BQL xác nhận, thống kê thất thoát điện nước hằng tháng |
| Sửa chữa | Cư dân điền phiếu yêu cầu, phân loại, chuyển kỹ thuật hoặc đơn vị bảo hành, lấy chữ ký và ảnh trước, sau khi sửa |
| Khẩn cấp | Kẹt thang, mất điện cần phối hợp kỹ thuật, bảo vệ, nhà cung cấp; ghi diễn biến và báo cáo BQL |
| Vệ sinh | Phân công và tần suất theo ngày, tuần, tháng, quý |
| Truyền thông, báo cáo | Thông báo giấy tại sảnh, trực điện thoại khẩn, báo cáo thu chi, làm việc với chủ đầu tư |

### Yêu cầu rút ra

Từ hai nguồn, nhóm rút ra các yêu cầu cốt lõi và gắn mỗi phát hiện với yêu cầu tương ứng trong [@tab:rut-ra]. Những chức năng không xuất phát từ hai nguồn này, như mã QR cho khách, đặt tiện ích và các chức năng AI, đến từ định hướng đề tài và đề xuất của nhóm.

Bảng: Phát hiện từ thu thập yêu cầu và yêu cầu hệ thống {#tab:rut-ra}
| Phát hiện | Yêu cầu đối với hệ thống | Truy vết |
|---|---|---|
| Quan hệ cư trú thay đổi, cần lịch sử | Quan hệ có thời hạn, có duyệt, thu hồi quyền khi kết thúc | FR-RES-02 đến FR-RES-07 |
| Phí tính theo diện tích, xe, bậc nước | Biểu phí cấu hình theo ngày hiệu lực, tính hàng loạt | FR-CFG-01, FR-FEE-02 đến FR-FEE-05 |
| Ghi chỉ số rồi kỹ thuật kiểm tra | Kiểm tra lần hai, khóa kỳ, đính chính | FR-MTR-02, FR-MTR-07 |
| Thông báo phí cần kiểm tra, phê duyệt | Duyệt theo lô, tách người lập và người duyệt | FR-FEE-07, FR-AUTH-04 |
| Thu thiếu, thu dư, giao dịch không rõ | Gạch nợ từng phần, dư có, hàng chờ định danh | FR-PAY-02, FR-PAY-04, FR-PAY-17 |
| Sai sau phát hành cần thu hồi | Hủy và thay thế khi chưa thu, điều chỉnh khi đã thu | FR-PAY-12 |
| Sửa chữa theo phiếu, có ảnh và chuyển bảo hành | Phản ánh có phân loại phạm vi, work order, xác nhận | FR-TKT-01 đến FR-TKT-06 |
| Sự cố khẩn cần phối hợp nhanh | Luồng khẩn riêng có người phụ trách | FR-EMG-01, FR-EMG-02 |
| Kiểm tra thiết bị phải có bằng chứng | Checklist theo ca, ảnh bắt buộc | FR-MNT-03, FR-MNT-04 |
| Thông báo giấy khó biết đã đến người nhận | Thông báo theo phạm vi, lưu trạng thái gửi, nhận, đọc | FR-NTF-02, FR-NTF-03 |

### Hạn chế của dữ liệu thu thập

Dữ liệu thu thập có ba hạn chế cần ghi rõ. Khảo sát chỉ có một người trả lời và không có phỏng vấn bổ sung, nên kết quả không đại diện cho nhiều dự án. Tài liệu quy trình không xác định được thời điểm hiệu lực. Đề tài cũng không khảo sát cư dân, bảo vệ hay ban quản trị (BQT).

Do đó, nhóm coi mô tả hiện trạng là quy trình theo lời cung cấp, chưa phải quy trình đã được xác minh. Các quy tắc chưa rõ được thiết kế thành cấu hình, chẳng hạn bước duyệt của BQT có thể bật hoặc tắt. Việc xác nhận các giả định với một BQL thật là hướng phát triển tiếp theo.

## Tác nhân và vai trò

### Tác nhân có tài khoản

Hệ thống có mười hai nhóm tác nhân đăng nhập được, liệt kê trong [@tab:tac-nhan]. Nhóm tác nhân đầu là cư dân, gồm chủ sở hữu, người thuê và thành viên ở cùng, đều bị giới hạn trong căn hộ và quan hệ cư trú còn hiệu lực. Các nhóm còn lại thuộc bộ máy vận hành và giám sát, mỗi nhóm giữ một phần của chuỗi thu phí, xử lý phản ánh và kiểm soát ra vào.

Bảng: Tác nhân có tài khoản và vai trò chính {#tab:tac-nhan}
| Tác nhân | Vai trò chính trong hệ thống |
|---|---|
| Chủ sở hữu | Xem phí và công nợ của căn mình, gửi phản ánh, đăng ký xe, tạo QR khách, đặt tiện ích |
| Người thuê | Như chủ sở hữu trong thời hạn quan hệ thuê còn hiệu lực |
| Thành viên ở cùng | Do chủ hộ đăng ký, quyền theo quan hệ hiệu lực của căn |
| Trưởng/phó BQL | Duyệt quan hệ cư trú, phát hành phí, điều chỉnh, kế hoạch bảo trì; xem báo cáo và nhật ký |
| Hành chính, chăm sóc khách hàng | Lập hồ sơ cư dân, nhập hộ phản ánh, soạn và phát thông báo, quản lý tài liệu hỏi đáp |
| Kế toán | Cấu hình biểu phí, lập thông báo phí, ghi thu, đề nghị điều chỉnh |
| Thủ quỹ | Ghi nhận thu tiền, lập thông báo phí, đề nghị điều chỉnh |
| Kỹ thuật, bảo trì | Ghi và kiểm tra chỉ số nước, xử lý work order, bảo trì, quét QR thiết bị, đóng cờ bất thường |
| Bảo vệ | Quét và xác nhận QR tại chốt, báo sự cố khẩn, tra cứu xe và thẻ ở chế độ chỉ đọc |
| Điều phối viên phản ánh | Phân loại, phân công ticket và quyết định cuối khi AI gợi ý; thường do hành chính kiêm nhiệm |
| Quản trị hệ thống | Quản lý tài khoản, vai trò, cấu hình, cờ AI; không mặc nhiên sửa nội dung nghiệp vụ |
| BQT | Xem báo cáo tổng hợp và thực hiện bước duyệt nối tiếp ở các luồng được bật |

Nhân viên vệ sinh và cảnh quan không có use case riêng, vì hai nguồn thu thập không cho thấy họ cần tài khoản; BQL ghi nhận công việc của họ khi cần. Quan hệ giữa ba loại cư dân được vẽ ở [@fig:uc-g0], trong đó mỗi loại là một dạng riêng của tác nhân cư dân.

![Phân cấp tác nhân cư dân](../../diagrams/svg/uc-g0.svg){#fig:uc-g0}

### Tác nhân bên ngoài và phân quyền

Một số bên tham gia vận hành nhưng không đăng nhập. Khách, người giao hàng và đội chuyển đồ chỉ dùng mã QR do cư dân hoặc BQL tạo. Chủ đầu tư, cơ quan nhà nước và đơn vị cấp điện, nước làm việc với BQL ngoài hệ thống. Nhà thầu bảo trì hoặc thi công nhận việc qua BQL, nên BQL ghi biên bản và tiến độ thay cho họ.

BQT được tách khỏi BQL ngay từ mô hình quyền. BQT có tài khoản để xem báo cáo tổng hợp và duyệt nối tiếp ở các luồng được bật, như phát hành phí, điều chỉnh và kế hoạch bảo trì. BQT không sửa dữ liệu vận hành và không xem thông tin cá nhân chi tiết ngoài phạm vi duyệt.

Quyền của từng vai trò được xác định theo ba chiều: vai trò, phạm vi tòa hoặc căn, và quan hệ cư trú đang hiệu lực. Đặc tả yêu cầu phần mềm (Software Requirements Specification, SRS) mô tả ma trận quyền cho khoảng năm mươi hành động, mỗi hành động là một dòng riêng và không suy rộng thành quyền của cả nhóm. [@tab:ma-tran] tóm tắt tám hành động tiêu biểu. Khi tách quyền được bật, người lập và người duyệt của cùng một đối tượng phải là hai người khác nhau.

Bảng: Trích ma trận quyền ở mức hành động {#tab:ma-tran}
| Hành động | Thực hiện | Duyệt | Xem |
|---|---|---|---|
| Lập quan hệ cư trú | Hành chính | Trưởng/phó BQL | Kế toán |
| Ghi chỉ số nước | Kế toán, Thủ quỹ, Kỹ thuật | Kỹ thuật kiểm lần hai, Trưởng/phó BQL khóa kỳ | Trưởng/phó BQL |
| Lập thông báo phí | Kế toán, Thủ quỹ | Trưởng/phó BQL, sau đó BQT nếu bật | Cư dân căn đó, Hành chính, Trưởng/phó BQL |
| Ghi thu và phiếu thu | Kế toán, Thủ quỹ | Không áp dụng | Cư dân căn đó xem công nợ |
| Điều chỉnh sau phát hành | Kế toán, Thủ quỹ đề nghị | Trưởng/phó BQL, sau đó BQT nếu bật | Cư dân căn đó được thông báo |
| Quét QR tại chốt | Bảo vệ | Không áp dụng | Không có |
| Kích hoạt công tắc ngắt AI | Trưởng/phó BQL, Quản trị | Hủy chỉ do Quản trị | Không có |
| Xem nhật ký | Không áp dụng | Không áp dụng | Trưởng/phó BQL, Quản trị, BQT ở mức tổng hợp |

## Quy trình nghiệp vụ

### Cư trú, chỉ số, xe và phí

Từ kết quả thu thập và phạm vi đề tài, nhóm xác lập mười sáu quy trình nghiệp vụ, ký hiệu P-01 đến P-16, mỗi quy trình có sơ đồ hoạt động chia làn theo tác nhân. Bốn quy trình đầu nối thành chuỗi tính phí: cư trú xác định ai ở căn nào, chỉ số nước và phương tiện cho biết phải tính gì, thông báo phí tổng hợp các khoản.

Trong quy trình khai báo và biến động cư trú ([@fig:bp01]), hành chính lập quan hệ cư trú, trưởng hoặc phó ban duyệt. Khi quan hệ kết thúc, hệ thống giữ lịch sử và thu hồi quyền liên quan, còn công nợ vẫn gắn với căn hộ.

![Quy trình P-01 khai báo và biến động cư trú](../../diagrams/detail/png/bp-01.png){#fig:bp01}

Quy trình ghi chỉ số nước ([@fig:bp02]) yêu cầu nhân viên nhập số kèm ảnh, hệ thống tính tiêu thụ và chặn số giảm. Trường hợp thay hoặc quay vòng đồng hồ phải ghi lý do và được duyệt; kỳ đã khóa chỉ sửa bằng bản đính chính.

![Quy trình P-02 ghi chỉ số nước](../../diagrams/detail/png/bp-02.png){#fig:bp02}

Ở quy trình đăng ký xe và thẻ ([@fig:bp15]), cư dân đăng ký xe, hành chính duyệt, và số xe tại ngày chốt kỳ là đầu vào của phí gửi xe. Thẻ chỉ được quản lý như bản ghi trạng thái, hệ thống không đọc hay ghi thẻ vật lý.

![Quy trình P-15 đăng ký và ngừng xe, thẻ](../../diagrams/detail/png/bp-15.png){#fig:bp15}

Quy trình lập thông báo phí ([@fig:bp03]) tính phí quản lý, phí gửi xe, tiền nước theo bậc và các khoản thủ công cho cả kỳ. Lô thông báo được kiểm tra, trưởng hoặc phó ban duyệt, BQT duyệt nối tiếp khi bật, rồi mới phát hành.

![Quy trình P-03 lập và phát hành thông báo phí](../../diagrams/detail/png/bp-03.png){#fig:bp03}

### Thu tiền và điều chỉnh

Hai quy trình tiếp theo xử lý tiền sau khi thông báo được phát hành, cùng theo nguyên tắc giao dịch tài chính không xóa mà chỉ đảo hoặc điều chỉnh.

Trong quy trình thu tiền ([@fig:bp04]), thủ quỹ hoặc kế toán ghi thu kèm chứng từ và gạch nợ từng phần, nợ cũ trước. Giao dịch không rõ chủ nằm trong hàng chờ. Cư dân có thể trả bằng mã VietQR, còn việc nhắc nợ chạy theo lịch và không cắt dịch vụ.

![Quy trình P-04 thu tiền và công nợ](../../diagrams/detail/png/bp-04.png){#fig:bp04}

Quy trình điều chỉnh ([@fig:bp05]) bắt đầu bằng đề nghị kèm lý do và chứng cứ, sau đó được duyệt. Thông báo chưa có khoản thu được hủy và thay thế; thông báo đã thu thì điều chỉnh bằng bút toán, phần dư trở thành dư có.

![Quy trình P-05 điều chỉnh sau phát hành](../../diagrams/detail/png/bp-05.png){#fig:bp05}

### Vận hành

Sáu quy trình vận hành phản ánh công việc hằng ngày của BQL, từ sửa chữa và bảo trì đến thông báo, ra vào và tiện ích.

Với phản ánh và sửa chữa ([@fig:bp06]), cư dân gửi yêu cầu hoặc hành chính nhập hộ, điều phối viên phân loại phạm vi và phân công. Cư dân xác nhận kết quả hoặc mở lại trong hạn.

![Quy trình P-06 phản ánh và sửa chữa](../../diagrams/detail/png/bp-06.png){#fig:bp06}

Sự cố khẩn cấp ([@fig:bp07]) đi theo luồng riêng, có người phụ trách ngay và nhật ký diễn biến. Điện thoại trực vẫn là kênh khẩn chính, vì hệ thống không bảo đảm mọi người nhận được thông báo.

![Quy trình P-07 sự cố khẩn cấp](../../diagrams/detail/png/bp-07.png){#fig:bp07}

Bảo trì định kỳ ([@fig:bp08]) sinh công việc theo lịch cho kỹ thuật theo ca. Người thực hiện quét mã QR của thiết bị và hoàn thành checklist có ảnh; mục không đạt tạo phản ánh liên kết.

![Quy trình P-08 bảo trì định kỳ và checklist](../../diagrams/detail/png/bp-08.png){#fig:bp08}

Quy trình thông báo ([@fig:bp09]) gửi tới toàn dự án, tòa, tầng hoặc căn hộ. Thông báo chung cần duyệt, thông báo khẩn phát ngay, và trạng thái gửi, nhận, đọc được lưu cho từng người.

![Quy trình P-09 thông báo theo phạm vi](../../diagrams/detail/png/bp-09.png){#fig:bp09}

Với khách và chuyển đồ ([@fig:bp10]), cư dân tạo mã QR có hạn, số lượt và cổng; yêu cầu chuyển đồ cần BQL duyệt. Bảo vệ quét tại chốt, máy chủ kiểm tra và trừ lượt, nhưng không điều khiển cửa hay barrier.

![Quy trình P-10 khách, người giao hàng, chuyển đồ và thi công](../../diagrams/detail/png/bp-10.png){#fig:bp10}

Khi đặt tiện ích ([@fig:bp16]), máy chủ kiểm tra giờ mở, sức chứa, hạn mức và trùng lịch trước khi xác nhận. Đề tài không tính phí tiện ích và không chặn đặt vì nợ phí.

![Quy trình P-16 đặt tiện ích chung](../../diagrams/detail/png/bp-16.png){#fig:bp16}

### Trí tuệ nhân tạo và giám sát

Bốn quy trình cuối đặt lớp trí tuệ nhân tạo (AI) và giám sát lên lõi nghiệp vụ, với nguyên tắc AI chỉ gợi ý và con người quyết định.

Quy trình phân loại phản ánh ([@fig:bp11]) cho AI gợi ý nhóm sự cố, mức ưu tiên và đội xử lý kèm độ tin cậy. Dưới ngưỡng tin cậy thì không gợi ý, và phân loại theo từ khóa luôn sẵn sàng.

![Quy trình P-11 phân loại phản ánh bằng AI](../../diagrams/detail/png/bp-11.png){#fig:bp11}

Hỏi đáp nội quy ([@fig:bp12]) chỉ truy hồi từ tài liệu đã duyệt, còn hiệu lực và người hỏi có quyền xem. Câu trả lời kèm nguồn; thiếu căn cứ thì hệ thống từ chối và chuyển cho người.

![Quy trình P-12 hỏi đáp nội quy có trích dẫn](../../diagrams/detail/png/bp-12.png){#fig:bp12}

Phát hiện bất thường ([@fig:bp13]) kết hợp quy tắc cứng với thống kê trên lịch sử tiêu thụ [@ref:chandola]. Kết quả là cờ cần kiểm tra do kỹ thuật đóng kèm kết luận; đối chiếu đồng hồ tổng cho biết tỉ lệ thất thoát của tòa.

![Quy trình P-13 phát hiện bất thường chỉ số nước](../../diagrams/detail/png/bp-13.png){#fig:bp13}

Nhật ký và báo cáo ([@fig:bp14]) ghi người, thời điểm, hành động, giá trị trước và sau, không cho sửa hay xóa. Báo cáo gồm công nợ theo tuổi nợ, việc quá hạn và các chỉ số vận hành; BQT chỉ xem mức tổng hợp.

![Quy trình P-14 nhật ký thao tác và báo cáo](../../diagrams/detail/png/bp-14.png){#fig:bp14}

## Mô hình use case

### Tổng quan

Từ các quy trình trên, nhóm rút ra năm mươi use case UC-01 đến UC-50, mỗi use case là mục tiêu của một tác nhân [@ref:larman]. Use case UC-48 về mô phỏng sự kiện thiết bị IoT được loại khỏi phạm vi, nên còn bốn mươi chín use case được thực hiện. Mỗi use case được truy vết tới các yêu cầu chức năng và quy trình tương ứng trong bảng truy vết của bộ mô hình.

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
| G7 | AI, nhận dạng chỉ số (OCR), mô phỏng IoT (ngoài phạm vi) | UC-43 đến UC-48 | AI, OCR | P-11, P-12, P-13, P-02 |
| G8 | Nhật ký và báo cáo | UC-49, UC-50 | AUD | P-14 |

### Các nhóm G1 đến G8

Mỗi nhóm có một sơ đồ use case riêng vẽ bằng PlantUML theo UML 2.5.1 [@ref:uml], trong đó tác nhân nằm ngoài ranh giới hệ thống và quan hệ mở rộng chỉ được dùng khi cần. G1 ([@fig:uc-g1]) gồm quản lý quan hệ cư trú, căn hộ, xe, thẻ và tài khoản, với Hành chính là tác nhân chính và Trưởng/phó BQL ở vai trò duyệt.

![Use case nhóm G1: cư trú, căn hộ, xe và thẻ, tài khoản](../../diagrams/svg/uc-g1.svg){#fig:uc-g1}

G2 ([@fig:uc-g2]) có cấu hình có ngày hiệu lực, nhập và khóa chỉ số nước, lập, duyệt và phát hành thông báo phí. Use case UC-17 (BQT duyệt nối tiếp) mở rộng UC-16 và được dùng chung cho cả điều chỉnh và kế hoạch bảo trì.

![Use case nhóm G2: cấu hình, chỉ số nước, thông báo phí](../../diagrams/svg/uc-g2.svg){#fig:uc-g2}

G3 ([@fig:uc-g3]) gồm ghi thu, xử lý giao dịch chưa định danh, nhắc nợ, báo cáo công nợ và điều chỉnh. Tác nhân thời gian của hệ thống lên lịch nhắc nợ nhưng không cắt dịch vụ.

![Use case nhóm G3: thu tiền, công nợ, điều chỉnh](../../diagrams/svg/uc-g3.svg){#fig:uc-g3}

G4 ([@fig:uc-g4]) bao quanh vòng đời ticket từ khi cư dân gửi phản ánh đến khi xác nhận, mở lại hoặc tự đóng, cùng luồng riêng của sự cố khẩn do bảo vệ hoặc kỹ thuật báo.

![Use case nhóm G4: phản ánh, sửa chữa, sự cố khẩn](../../diagrams/svg/uc-g4.svg){#fig:uc-g4}

G5 ([@fig:uc-g5]) gom bảo trì định kỳ với QR thiết bị và toàn bộ luồng QR ra vào, từ cư dân tạo mã đến bảo vệ quét tại chốt.

![Use case nhóm G5: bảo trì, QR thiết bị, ra vào](../../diagrams/svg/uc-g5.svg){#fig:uc-g5}

G6 ([@fig:uc-g6]) gồm soạn, duyệt, nhận thông báo và đặt tiện ích, trong đó việc duyệt lượt đặt chỉ áp dụng cho tiện ích được cấu hình cần duyệt.

![Use case nhóm G6: thông báo và đặt tiện ích](../../diagrams/svg/uc-g6.svg){#fig:uc-g6}

G7 ([@fig:uc-g7]) có gợi ý phân loại phản ánh, hỏi đáp nội quy, quản lý tài liệu hỏi đáp, cờ bất thường và OCR đọc đồng hồ. Sơ đồ còn vẽ UC-48 và tác nhân mô phỏng để giữ truy vết với đặc tả ban đầu, dù phần này nằm ngoài phạm vi.

![Use case nhóm G7: AI và OCR](../../diagrams/svg/uc-g7.svg){#fig:uc-g7}

G8 ([@fig:uc-g8]) nhỏ nhất, chỉ có xem nhật ký thao tác và xem, xuất báo cáo, kèm quản lý thời hạn lưu.

![Use case nhóm G8: nhật ký và báo cáo](../../diagrams/svg/uc-g8.svg){#fig:uc-g8}

## Đặc tả use case tiêu biểu

### UC-16: Kiểm tra và duyệt phát hành thông báo phí

Nhóm chọn hai use case có nhiều ràng buộc nhất để đặc tả đầy đủ, một thuộc nghiệp vụ phí và một thuộc kiểm soát ra vào. UC-16 minh họa nguyên tắc người lập khác người duyệt, và nội dung được trình là nội dung được duyệt. [@tab:uc16] tóm tắt đặc tả, [@fig:uc16-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-16 {#tab:uc16}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Trưởng/phó BQL. Phụ: Kế toán hoặc Thủ quỹ (lập và trình), người kiểm, BQT khi luồng được bật |
| Tiền điều kiện | Lô dự thảo của một kỳ và một tòa ở trạng thái nháp, không rỗng, đã có hạn thanh toán |
| Luồng chính | 1. Người lập trình lô, hệ thống chốt dấu nội dung và tạo vòng duyệt. 2. Người kiểm xác nhận đã đối chiếu. 3. Trưởng/phó BQL duyệt lô. 4. Nếu BQT được bật, lô chờ BQT (UC-17), nếu không thì lô sẵn sàng phát hành (UC-18) |
| Luồng thay thế | Trả về: người duyệt nhập lý do, lô quay về dự thảo |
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
| Tác nhân | Chính: Bảo vệ. Phụ: người mang mã QR |
| Tiền điều kiện | Bảo vệ có quyền quét tại tòa, cổng đang hoạt động, QR còn bật |
| Luồng chính | 1. Bảo vệ chọn cổng và chiều vào hoặc ra, quét hoặc nhập mã. 2. Máy chủ kiểm tra mã nhưng chưa ghi hay trừ lượt, trả lý do, tên khách và căn. 3. Bảo vệ đối chiếu rồi bấm cho vào. 4. Máy chủ kiểm lại còn hạn, còn lượt, đúng cổng, chưa thu hồi, rồi trừ một lượt bằng một thao tác có điều kiện và ghi nhật ký |
| Luồng thay thế | Chiều ra chỉ ghi nhận, không trừ lượt, không chặn. Bảo vệ từ chối bắt buộc nhập lý do. Mất mạng thì nhập bù có đánh dấu "nhập bù" |
| Ngoại lệ | Mã hết hạn, hết lượt, sai cổng, đã thu hồi hoặc không tồn tại bị từ chối và ghi nhật ký. Hai bảo vệ cùng quét lượt cuối thì chỉ một người thành công (EX-741, EX-742) |
| Hậu điều kiện | Nhật ký ra vào có kết quả cho vào, từ chối hoặc ghi nhận ra; hệ thống không mở cửa, barrier hay thang máy |
| Yêu cầu liên quan | FR-QR-07 đến FR-QR-11; BR-741, BR-742, BR-746 |

![Trình tự UC-37 quét và xác nhận tại chốt](../../diagrams/detail/png/uc-37-sq.png){#fig:uc37-sq}

Việc tách hai bước kiểm tra và quyết định cho bảo vệ thời gian đối chiếu khách với tên và căn trước khi lượt bị tiêu hao. Lượt chỉ bị trừ ở bước quyết định, trong một câu lệnh có điều kiện nên hai chốt cùng lượt cuối không thể cùng thành công. Hệ thống dừng ở việc ghi nhận và hiển thị kết quả, còn việc mở cổng vẫn do con người hoặc thiết bị ngoài hệ thống thực hiện.

## Yêu cầu chức năng theo nhóm

### Tổng quan các nhóm

SRS gồm 147 yêu cầu chức năng trong phạm vi, chia thành mười lăm module và gom thành bốn nhóm lớn. Mỗi yêu cầu mô tả một hành vi kiểm chứng được, có mức ưu tiên phải làm hoặc nên làm, truy vết đến quy trình và quy tắc, và tiêu chí chấp nhận theo mẫu Given, When, Then. [@tab:fr-tong] tổng hợp số yêu cầu theo module; danh sách đầy đủ nằm ở phụ lục.

Bảng: Số yêu cầu chức năng theo nhóm và module {#tab:fr-tong}
| Nhóm | Module (mã) | Số yêu cầu |
|---|---|---|
| Cư dân và quyền | Cư dân, căn hộ, xe, thẻ (RES); tài khoản (AUTH); cấu hình (CFG) | 25 |
| Tài chính | Phí (FEE); chỉ số nước (MTR); thu tiền, công nợ (PAY) | 43 |
| Vận hành | Phản ánh (TKT); khẩn cấp (EMG); bảo trì (MNT); mã QR (QR); thông báo (NTF); tiện ích (AMN); nhật ký, báo cáo (AUD) | 60 |
| AI và nhận dạng ảnh | Trí tuệ nhân tạo (AI); đọc chỉ số từ ảnh (OCR) | 19 |

Các yêu cầu về lõi nghiệp vụ được ưu tiên thực hiện trước, sau đó đến mã QR, AI và cuối cùng là nhận dạng ảnh. Thứ tự này bảo đảm các lớp công nghệ luôn có dữ liệu nghiệp vụ để làm việc. Yêu cầu mô phỏng thiết bị IoT đã được loại khỏi phạm vi.

### Cư dân, phân quyền và cấu hình

Nhóm này quản lý căn hộ, quan hệ cư trú, phương tiện, thẻ, tài khoản và tham số nghiệp vụ. Quan hệ cư trú phải qua duyệt, và khi kết thúc thì quyền ứng dụng, mã QR, xe, thẻ và lượt đặt tiện ích tương lai gắn với quan hệ đó được thu hồi. Mọi tham số như đơn giá, hạn mức hay ngưỡng đều là cấu hình có ngày hiệu lực.

### Chỉ số, phí và thu tiền

Nhóm tài chính tạo thành vòng khép kín từ ghi chỉ số đến báo cáo nợ. Thông báo phí được duyệt theo lô trước khi phát hành, giao dịch đã ghi không bị sửa hay xóa, và thanh toán QR chỉ tự ghi thu khi mã, số tiền, hạn và công nợ đều khớp.

Mỗi tiêu chí chấp nhận có thể chuyển thẳng thành ca kiểm thử. Chẳng hạn với việc ghi chỉ số, khi kỳ trước là 120 mà kỳ này nhập 110 không kèm lý do thì hệ thống phải chặn.

### Vận hành, ra vào và giám sát

Nhóm vận hành có nhiều trạng thái, nhiều tác nhân và nhiều điểm cần kiểm tra ở máy chủ. Ví dụ, ca khẩn không phụ thuộc AI, checklist thiếu ảnh bắt buộc thì không nộp được, và hai người không thể đặt trùng một khung giờ tiện ích. Với mã QR, yêu cầu còn thừa nhận rủi ro mã bị chụp lại; hạn ngắn, số lượt và thu hồi ngay làm giảm rủi ro, phần còn lại được thảo luận ở Chương 7.

### Trí tuệ nhân tạo và nhận dạng ảnh

Nhóm này chịu các ràng buộc chặt nhất về quyền quyết định: người dùng luôn quyết định cuối cùng và hệ thống phải hoạt động khi AI tắt. [@tab:fr-ai] chọn các yêu cầu thể hiện những ràng buộc đó.

Bảng: Yêu cầu chức năng tiêu biểu của AI và nhận dạng ảnh {#tab:fr-ai}
| Yêu cầu | Nội dung |
|---|---|
| Yêu cầu FR-AI-01 | Gợi ý nhóm sự cố, mức ưu tiên, đội xử lý kèm độ tin cậy; điều phối viên quyết định |
| Yêu cầu FR-AI-02 | Phân loại bằng từ khóa luôn sẵn sàng; hệ thống chạy được khi AI tắt hoặc lỗi |
| Yêu cầu FR-AI-04 | Không gửi dữ liệu cá nhân hay ảnh cư dân ra dịch vụ ngoài |
| Yêu cầu FR-AI-08 | Hỏi đáp nội quy trả lời kèm trích dẫn, từ chối khi thiếu căn cứ và chuyển cho người |
| Yêu cầu FR-AI-12 | Phát hiện bất thường chỉ số nước bằng quy tắc cứng và thống kê |
| Yêu cầu FR-AI-16 | Công tắc ngắt AI toàn cục: quản trị hệ thống hoặc trưởng, phó BQL kích hoạt; chỉ quản trị hệ thống bật lại |
| Yêu cầu FR-OCR-01 | Đọc số từ ảnh đồng hồ, người xác nhận trước khi lưu |

Chức năng đọc chỉ số từ ảnh chỉ được bật khi có bộ ảnh được phép sử dụng và đã kiểm tra giấy phép của công cụ. Kết quả đo các chức năng AI trên dữ liệu tổng hợp được trình bày ở Chương 7.

## Yêu cầu phi chức năng

### Bảo mật, riêng tư và toàn vẹn

SRS nêu mười ba yêu cầu phi chức năng, tham chiếu mô hình chất lượng ISO/IEC 25010 [@ref:iso25010] và danh sách kiểm bảo mật OWASP ASVS [@ref:asvs]. Mỗi yêu cầu kèm tiêu chí chấp nhận và cách kiểm bằng kiểm thử, kịch bản hoặc rà soát. Sáu yêu cầu đầu liên quan đến bảo mật, riêng tư, toàn vẹn và định dạng dữ liệu ([@tab:nfr-bm]).

Bảng: Yêu cầu phi chức năng về bảo mật, riêng tư và toàn vẹn {#tab:nfr-bm}
| Yêu cầu | Nội dung rút gọn | Cách kiểm |
|---|---|---|
| Yêu cầu NFR-01 | Xác thực bằng danh tính riêng; mật khẩu lưu dạng băm có muối; khóa tạm khi sai liên tiếp; phiên hết hạn | Kiểm thử |
| Yêu cầu NFR-02 | Kiểm quyền phía máy chủ cho mọi thao tác, không dựa vào việc ẩn giao diện | Kiểm thử |
| Yêu cầu NFR-03 | Truyền dữ liệu mã hóa; dữ liệu nhạy cảm không vào nhật ký ứng dụng; kiểm tra đầu vào | Rà soát theo ASVS chọn lọc |
| Yêu cầu NFR-04 | Gắn nhãn PII, tối thiểu hóa, không dữ liệu cá nhân thật; tham chiếu Luật 91/2025/QH15 và Nghị định 356/2025/NĐ-CP | Rà soát và kiểm thử |
| Yêu cầu NFR-05 | Ghi thu, lượt QR và đặt chỗ theo giao dịch nguyên tử, không mất khi lỗi giữa chừng | Kiểm thử |
| Yêu cầu NFR-06 | Tiền là số nguyên đồng, múi giờ Asia/Ho_Chi_Minh, giao diện tiếng Việt có dấu | Kiểm thử |

Yêu cầu về riêng tư lấy Luật Bảo vệ dữ liệu cá nhân [@ref:luat91] và nghị định hướng dẫn [@ref:nd356] làm khung tham chiếu, như đã nêu ở Chương 2. Cách làm cụ thể là dùng dữ liệu tổng hợp và hiển thị thông tin cá nhân theo vai trò.

### Vận hành và kiểm chứng

Bảy yêu cầu còn lại nói về cách hệ thống chạy, được bảo trì, sao lưu và kiểm thử ([@tab:nfr-vh]). Một số yêu cầu mang tính giữ chỗ và được ghi rõ là chỉ phục vụ trình diễn, như ngưỡng hiệu năng.

Bảng: Yêu cầu phi chức năng về vận hành và kiểm chứng {#tab:nfr-vh}
| Yêu cầu | Nội dung rút gọn | Cách kiểm |
|---|---|---|
| Yêu cầu NFR-07 | Chạy trực tuyến trên máy chủ ảo với môi trường thử nghiệm và chính thức, dữ liệu tổng hợp; khôi phục được dữ liệu mẫu; không cam kết mức dịch vụ (SLA) | Kiểm thử |
| Yêu cầu NFR-08 | Phát hành một kỳ cho mọi căn trong 60 giây, thao tác thường trong 2 giây, với dữ liệu hai tòa; số chỉ phục vụ trình diễn | Kiểm thử |
| Yêu cầu NFR-09 | Giá trị nghiệp vụ không gắn cứng; phụ thuộc ngoài qua giao diện chuẩn | Rà soát mã |
| Yêu cầu NFR-10 | Mỗi yêu cầu chức năng có kiểm thử truy vết; có bộ dữ liệu tổng hợp tham số hóa | Rà soát |
| Yêu cầu NFR-11 | AI kèm độ tin cậy và nguồn; lưu phiên bản mô hình; tách dữ liệu tổng hợp, công khai, thật khi đánh giá | Rà soát |
| Yêu cầu NFR-12 | Sao lưu PostgreSQL và thư mục tệp hằng ngày; RPO 24 giờ, RTO 4 giờ; diễn tập khôi phục | Kiểm thử |
| Yêu cầu NFR-13 | Mất mạng tại chốt hoặc hiện trường thì nhập bù thủ công; không cam kết đồng bộ tự động | Kịch bản |

RPO (Recovery Point Objective) là lượng dữ liệu tối đa chấp nhận mất, còn RTO (Recovery Time Objective) là thời gian khôi phục tối đa. Hai giá trị 24 giờ và 4 giờ phù hợp với hệ thống chạy trên một máy chủ không có bản dự phòng. Các ngưỡng hiệu năng là giá trị đặt ra cho trình diễn, chưa đo trên người dùng thật.

## Quy tắc nghiệp vụ và ngoại lệ chính

### Tiền và quyền

Quy tắc nghiệp vụ (Business Rule, BR) và ngoại lệ (Exception, EX) được xác lập cùng danh mục quy trình và truy vết tới yêu cầu chức năng. Phần này chọn những quy tắc ảnh hưởng lớn nhất đến thiết kế, chia thành hai bảng. [@tab:br-tien] gồm các quy tắc về tiền, quyền và cư trú.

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

Quy tắc không sửa, không xóa giao dịch loại bỏ khả năng sửa số liệu để che lỗi, vì mọi thay đổi để lại bút toán mới kèm lý do và người duyệt. Quy tắc tách người lập và người duyệt áp dụng cùng tinh thần cho con người: không ai tự lập rồi tự duyệt thông báo phí của mình.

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

Ba quy tắc về AI giữ AI ở lớp gợi ý, nên mọi tác động lên tiền, quyền ra vào hay chỉ số đều cần người xác nhận. Một ngoại lệ đáng chú ý là căn hộ bỏ trống có tiêu thụ bằng không một cách hợp lệ, do đó cờ bất thường luôn cần người kiểm tra trước khi kết luận.

## Tiêu chí thành công

### Tiêu chí kiểm chứng

Tiêu chí thành công (Success Criterion, SC) cho lõi nghiệp vụ được viết để kiểm chứng bằng kiểm thử tự động, kịch bản hoặc rà soát. Chúng gom theo các nhóm: vòng khép kín từ cư dân đến báo cáo nợ; cư trú, xe và thẻ; chỉ số, phí, duyệt, thu tiền và điều chỉnh; ma trận phân quyền; phản ánh, khẩn cấp, bảo trì, thông báo, nhật ký và báo cáo; đặt tiện ích và cấu hình có ngày hiệu lực.

Các tiêu chí được đo trên dữ liệu tổng hợp. Mức độ dễ dùng và thời gian xử lý so với cách làm cũ chưa được đo, và đây là hạn chế đã nêu ở Chương 1.

### Kịch bản trình diễn đầu cuối

Tám kịch bản trình diễn ghép các tiêu chí thành những chuỗi thao tác hoàn chỉnh qua nhiều vai trò ([@tab:demo]).

Bảng: Kịch bản trình diễn đầu cuối {#tab:demo}
| Kịch bản | Nội dung |
|---|---|
| 1. Một kỳ phí | Khai báo cư dân, nhập chỉ số, phát hành, ghi thu thiếu, báo cáo công nợ |
| 2. Phản ánh | Từ gửi đến đóng, có từ chối và mở lại, kèm một ca khẩn |
| 3. Bảo trì | Quét mã thiết bị, checklist có ảnh, phản ánh liên kết, người sai ca bị từ chối |
| 4. Ra vào | Mã khách, hết lượt, thu hồi, chuyển đồ cần duyệt, quét đồng thời |
| 5. Tiện ích | Chặn trùng khung giờ, hết hạn mức, hủy, đóng bảo trì |
| 6. Điều chỉnh | Chưa thu thì hủy và thay thế; đã thu thì ghi bút toán điều chỉnh |
| 7. Chuyển nhà giữa kỳ | Thu hồi quyền, lập quan hệ mới, nợ vẫn gắn với căn hộ |
| 8. AI | Hỏi đáp có nguồn, từ chối câu ngoài tài liệu, chỉ số bị gắn cờ |

## Tiểu kết chương

Chương này đã trình bày kết quả thu thập yêu cầu từ một bảng hỏi và một tài liệu quy trình, rồi phát triển thành tác nhân, mười sáu quy trình, mô hình use case, yêu cầu chức năng, yêu cầu phi chức năng, quy tắc nghiệp vụ và tiêu chí thành công. Ba nguyên tắc xuyên suốt là giao dịch tiền chỉ ghi thêm, người lập khác người duyệt và AI chỉ gợi ý. Chương 4 trình bày kiến trúc, cơ sở dữ liệu và thiết kế bảo mật đáp ứng các yêu cầu này.
