<!-- Đặc tả UC-01 đến UC-25. Tệp được chèn vào mục «Đặc tả use case» của chương 3 bằng include. -->

### Nhóm G1: Cư trú, căn hộ, xe và thẻ, tài khoản

Nhóm này giữ dữ liệu gốc về ai ở căn nào, căn hộ nào tồn tại, xe và thẻ nào đang dùng, và ai được đăng nhập với quyền gì. Các nhóm sau dựa vào dữ liệu đó để tính phí và kiểm quyền.

#### UC-01: Khai báo, tạo quan hệ cư trú

Hành chính lập quan hệ cư trú giữa một cá nhân và một căn hộ từ hồ sơ cư dân cung cấp. [@tab:uc01] đặc tả use case, [@fig:uc01-ad] và [@fig:uc01-sq] cho thấy luồng hoạt động và trình tự xử lý.

Bảng: Đặc tả use case UC-01 {#tab:uc01}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Hành chính. Phụ: Cư dân (cung cấp hồ sơ) |
| Mô tả | Tạo quan hệ chủ sở hữu, người thuê hoặc người ở cùng với ngày bắt đầu, chờ được duyệt |
| Tiền điều kiện | Người dùng đã đăng nhập, có quyền tạo quan hệ cư trú trên tòa; căn hộ đã có trong hệ thống |
| Luồng chính | 1. Cư dân nộp hồ sơ cho ban quản lý. 2. Hành chính mở hồ sơ căn và cư trú, chọn căn. 3. Hành chính nhập loại quan hệ, từ ngày, đến ngày và ghi chú đồng sở hữu nếu có. 4. Hệ thống kiểm ngày, quyền, phạm vi tòa và việc chồng chủ sở hữu. 5. Hệ thống lưu quan hệ ở trạng thái chờ duyệt, tạo yêu cầu duyệt cho Trưởng/phó BQL và ghi nhật ký |
| Luồng thay thế | Cá nhân chưa có hồ sơ thì Hành chính tạo mới (họ tên, số điện thoại, thư điện tử). Khi đổi chủ hoặc người thuê, quan hệ mới liên kết với quan hệ được thay thế |
| Ngoại lệ | Ngày không hợp lệ, hoặc ghi chú đồng sở hữu đặt cho người không phải chủ, bị từ chối. Căn hoặc cá nhân ngoài phạm vi tòa được báo là không tìm thấy. Chồng chủ sở hữu mà thiếu ghi chú đồng sở hữu ở cả hai bên thì bị chặn và chuyển Trưởng/phó BQL |
| Hậu điều kiện | Quan hệ ở trạng thái chờ duyệt, chưa cấp quyền nào trên ứng dụng; thao tác được ghi nhật ký |
| Quy trình nghiệp vụ | P-01 Khai báo và biến động cư trú ([@fig:bp01]) |
| Yêu cầu liên quan | FR-RES-02, FR-RES-06, FR-RES-09; BR-101, BR-103, BR-104, BR-105 |

![Hoạt động UC-01 lập quan hệ cư trú ở trạng thái chờ duyệt](../../diagrams/detail/png/uc-01-ad.png){#fig:uc01-ad}

![Trình tự UC-01 tạo quan hệ cư trú và yêu cầu duyệt](../../diagrams/detail/png/uc-01-sq.png){#fig:uc01-sq}

Quan hệ mới tạo chưa mở quyền cho cư dân, vì quyền chỉ có hiệu lực sau khi một người khác duyệt và từ ngày bắt đầu. Một căn có thể có nhiều quan hệ cùng lúc và một người có thể gắn với nhiều căn. Riêng trường hợp hai chủ sở hữu chồng thời gian phải có ghi chú đồng sở hữu, để tránh ghi nhầm hai chủ khác nhau cho cùng một căn.

#### UC-02: Duyệt hoặc từ chối quan hệ cư trú

Trưởng hoặc phó ban quản lý quyết định các quan hệ đang chờ, và đây là bước mở quyền cư dân. Đặc tả nằm ở [@tab:uc02], luồng hoạt động ở [@fig:uc02ad] của chương 4 và trình tự ở [@fig:uc02-sq].

Bảng: Đặc tả use case UC-02 {#tab:uc02}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Trưởng/phó BQL. Phụ: Hành chính (người lập quan hệ) |
| Mô tả | Duyệt hoặc từ chối quan hệ cư trú đang chờ, người duyệt khác người lập |
| Tiền điều kiện | Quan hệ ở trạng thái chờ duyệt, thuộc phạm vi tòa của người duyệt |
| Luồng chính | 1. Trưởng/phó BQL mở danh sách quan hệ chờ duyệt. 2. Người duyệt chọn Duyệt. 3. Hệ thống kiểm quyền, phạm vi, trạng thái và việc tách người lập với người duyệt. 4. Hệ thống ghi quyết định, chuyển quan hệ sang hiệu lực và ghi nhật ký. 5. Quyền cư dân có hiệu lực từ ngày bắt đầu |
| Luồng thay thế | Từ chối: người duyệt nhập lý do, quan hệ chuyển sang bị từ chối và lý do được lưu |
| Ngoại lệ | Vai không được duyệt bị từ chối. Từ chối mà không nhập lý do bị chặn. Quan hệ không còn chờ duyệt thì báo xung đột trạng thái. Người lập tự duyệt bị chặn |
| Hậu điều kiện | Quan hệ ở trạng thái hiệu lực hoặc bị từ chối; quyết định lưu cùng người duyệt và thời điểm |
| Quy trình nghiệp vụ | P-01 Khai báo và biến động cư trú ([@fig:bp01]) |
| Yêu cầu liên quan | FR-RES-03, FR-AUTH-04; BR-105, BR-111 |

![Trình tự UC-02 duyệt hoặc từ chối quan hệ cư trú](../../diagrams/detail/png/uc-02-sq.png){#fig:uc02-sq}

Quy tắc tách người lập và người duyệt luôn bật cho quan hệ cư trú, nên Hành chính không thể tự mở quyền cho hồ sơ mình nhập. Hệ thống khóa dòng quan hệ trước khi kiểm trạng thái, do đó hai người duyệt cùng lúc không thể cùng ghi quyết định. Chỉ Trưởng/phó BQL có quyền ở bước này.

#### UC-03: Kết thúc quan hệ, thu hồi quyền, đổi chủ hoặc người thuê

Khi cư dân chuyển đi, hệ thống kết thúc quan hệ theo ngày và thu hồi những quyền gắn với quan hệ đó. [@tab:uc03] mô tả các bước, còn [@fig:uc03-ad] và [@fig:uc03-sq] thể hiện hai trường hợp kết thúc ngay và kết thúc theo lịch.

Bảng: Đặc tả use case UC-03 {#tab:uc03}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Hành chính hoặc Trưởng/phó BQL. Phụ: Bộ lập lịch hệ thống |
| Mô tả | Ghi ngày kết thúc cho quan hệ, giữ lịch sử và tự thu hồi quyền, xe, thẻ, QR, lượt đặt liên quan |
| Tiền điều kiện | Quan hệ đang hiệu lực |
| Luồng chính | 1. Người thực hiện chọn quan hệ và nhập ngày hết hiệu lực. 2. Hệ thống kiểm trạng thái và ngày. 3. Hệ thống cập nhật ngày kết thúc và ghi nhật ký. 4. Sau ngày kết thúc, bộ lập lịch chuyển quan hệ sang kết thúc. 5. Hệ thống phát sự kiện kết thúc cư trú để thu hồi xe, thẻ, lượt đặt tiện ích, mã QR khách, yêu cầu chuyển đồ và đăng ký thông báo đẩy |
| Luồng thay thế | Ngày kết thúc đã qua (hồi tố): người thực hiện nhập lý do, hệ thống kết thúc và thu hồi ngay trong cùng giao dịch. Đổi chủ hoặc người thuê: lập quan hệ mới liên kết quan hệ cũ (UC-01) |
| Ngoại lệ | Quan hệ không còn hiệu lực, ngày trước ngày bắt đầu hoặc kéo dài quan hệ đã quá hạn thì bị từ chối. Hồi tố mà thiếu lý do bị chặn |
| Hậu điều kiện | Quan hệ kết thúc, lịch sử giữ nguyên; công nợ vẫn thuộc căn hộ |
| Quy trình nghiệp vụ | P-01 Khai báo và biến động cư trú ([@fig:bp01]) |
| Yêu cầu liên quan | FR-RES-04, FR-RES-05, FR-RES-07, FR-RES-10; BR-102, BR-106, BR-107 |

![Hoạt động UC-03 kết thúc quan hệ và thu hồi quyền liên quan](../../diagrams/detail/png/uc-03-ad.png){#fig:uc03-ad}

![Trình tự UC-03 kết thúc quan hệ và phát sự kiện thu hồi](../../diagrams/detail/png/uc-03-sq.png){#fig:uc03-sq}

Thu hồi quyền được gắn với sự kiện kết thúc cư trú, nên người thực hiện không phải nhớ khóa từng chức năng. Xe chờ duyệt bị từ chối, xe đang hiệu lực kết thúc và thẻ đang cấp hết hiệu lực. Khi kết thúc hồi tố, hệ thống lưu lý do nhưng chưa tự đề nghị điều chỉnh phí; việc đó kế toán thực hiện qua UC-24.

#### UC-04: Quản lý dự án, tòa, tầng, căn hộ

Ban quản lý duy trì danh sách căn hộ cùng diện tích và loại diện tích, là đầu vào của phí quản lý. Use case được đặc tả ở [@tab:uc04] và mô hình hóa bằng [@fig:uc04-ad], [@fig:uc04-sq].

Bảng: Đặc tả use case UC-04 {#tab:uc04}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Hành chính hoặc Trưởng/phó BQL |
| Mô tả | Xem, thêm và sửa căn hộ trong các tòa đã có |
| Tiền điều kiện | Dự án và các tòa đã được nạp sẵn; người dùng có quyền ghi căn hộ trên tòa |
| Luồng chính | 1. Người dùng mở hồ sơ căn, lọc theo tòa và tầng. 2. Chọn thêm căn, nhập tòa, mã căn, tầng, diện tích, loại diện tích, tình trạng sử dụng. 3. Hệ thống kiểm quyền và mã căn. 4. Hệ thống lưu căn và ghi nhật ký |
| Luồng thay thế | Sửa căn: đổi các trường cần sửa, hệ thống khóa dòng, cập nhật và chỉ ghi nhật ký các trường đã đổi |
| Ngoại lệ | Không có quyền trên tòa bị từ chối. Mã căn đã tồn tại trong tòa thì báo trùng. Yêu cầu sửa không có trường nào bị từ chối. Căn không tồn tại hoặc ngoài phạm vi được báo là không tìm thấy |
| Hậu điều kiện | Danh sách căn được cập nhật và có dấu vết trong nhật ký |
| Quy trình nghiệp vụ | P-01 Khai báo và biến động cư trú ([@fig:bp01]) |
| Yêu cầu liên quan | FR-RES-01; BR-110, BR-302 |

![Hoạt động UC-04 thêm và sửa căn hộ](../../diagrams/detail/png/uc-04-ad.png){#fig:uc04-ad}

![Trình tự UC-04 gọi giao diện không gian và căn hộ](../../diagrams/detail/png/uc-04-sq.png){#fig:uc04-sq}

Hệ thống hiện chỉ cho tạo và sửa căn hộ; dự án và tòa được nạp từ dữ liệu khởi tạo, tầng là một thuộc tính của căn. Căn thiếu loại diện tích vẫn lưu được nhưng sẽ bị chặn khi lập phí (UC-15). Vì vậy dữ liệu căn cần được hoàn thiện trước kỳ phí đầu tiên.

#### UC-05: Rà soát danh sách cư dân định kỳ

Hệ thống nhắc Hành chính đối chiếu danh sách cư dân của từng tòa theo chu kỳ ba tháng. [@tab:uc05] tóm tắt luồng, [@fig:uc05-ad] và [@fig:uc05-sq] vẽ việc nền sinh cảnh báo và bước xác nhận.

Bảng: Đặc tả use case UC-05 {#tab:uc05}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Hành chính. Phụ: Bộ lập lịch hệ thống |
| Mô tả | Nhắc rà soát danh sách cư dân đến hạn và ghi nhận đã hoàn thành |
| Tiền điều kiện | Tòa chưa từng rà soát hoặc lần rà soát gần nhất đã quá ba tháng |
| Luồng chính | 1. Việc nền chạy hằng ngày cho từng tòa. 2. Đến hạn thì tạo một cảnh báo cho Hành chính mỗi chu kỳ. 3. Hành chính xem cảnh báo và đối chiếu quan hệ cư trú của tòa. 4. Hành chính gửi xác nhận hoàn thành rà soát. 5. Hệ thống ghi nhật ký, đánh dấu cảnh báo đã đọc và trả ngày rà soát tiếp theo |
| Luồng thay thế | Phát hiện sai lệch: Hành chính lập hoặc kết thúc quan hệ (UC-01, UC-03) rồi mới xác nhận |
| Ngoại lệ | Lần rà soát gần nhất chưa quá ba tháng thì tòa được bỏ qua. Người không có quyền tạo quan hệ cư trú bị từ chối. Tòa ngoài phạm vi được báo là không tìm thấy |
| Hậu điều kiện | Lần rà soát được ghi nhật ký và chu kỳ mới bắt đầu |
| Quy trình nghiệp vụ | P-01 Khai báo và biến động cư trú ([@fig:bp01]) |
| Yêu cầu liên quan | FR-RES-08; BR-108 |

![Hoạt động UC-05 nhắc và hoàn thành rà soát danh sách cư dân](../../diagrams/detail/png/uc-05-ad.png){#fig:uc05-ad}

![Trình tự UC-05 việc nền nhắc rà soát và xác nhận hoàn thành](../../diagrams/detail/png/uc-05-sq.png){#fig:uc05-sq}

Cảnh báo chỉ sinh một lần mỗi chu kỳ để tránh lặp lại trong hộp thư của Hành chính. Bước xác nhận hiện mới có ở giao diện lập trình, trên web chưa có nút bấm. Việc nhắc khi dữ liệu thay đổi, được nêu trong yêu cầu, cũng chưa được hiện thực.

#### UC-06: Đăng ký, ngừng xe và thẻ

Cư dân đăng ký xe cho căn mình đang ở và có thể gửi kèm yêu cầu cấp thẻ. [@tab:uc06] đặc tả use case, đi cùng [@fig:uc06-ad] và [@fig:uc06-sq].

Bảng: Đặc tả use case UC-06 {#tab:uc06}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Cư dân (chủ sở hữu, người thuê, người ở cùng) |
| Mô tả | Gửi đăng ký xe chờ duyệt, tùy chọn yêu cầu thẻ |
| Tiền điều kiện | Cư dân có quan hệ cư trú hiệu lực tại căn |
| Luồng chính | 1. Cư dân mở mục xe và thẻ, nhập loại xe, biển số, căn và ngày hiệu lực. 2. Hệ thống kiểm quan hệ cư trú và ngày. 3. Hệ thống lưu xe ở trạng thái chờ duyệt, tạo yêu cầu duyệt cho Hành chính. 4. Hệ thống ghi nhật ký (không chứa biển số). 5. Cư dân thấy xe chờ duyệt |
| Luồng thay thế | Cần thẻ: cư dân gửi yêu cầu cấp thẻ cho xe, hệ thống ghi nhận vào nhật ký. Ngừng xe do ban quản lý thực hiện (UC-07) |
| Ngoại lệ | Không có quan hệ hiệu lực tại căn thì báo không tìm thấy. Nhiều quan hệ cùng căn chưa xác định được, hoặc ngày hiệu lực trước ngày bắt đầu cư trú, bị chặn. Biển số trùng hoặc vượt giới hạn xe của căn chỉ gắn cảnh báo, không chặn |
| Hậu điều kiện | Xe ở trạng thái chờ duyệt, có cảnh báo nếu cần |
| Quy trình nghiệp vụ | P-15 Đăng ký và ngừng xe, thẻ ([@fig:bp15]) |
| Yêu cầu liên quan | FR-RES-11, FR-RES-13, FR-RES-14; BR-601, BR-602, BR-606 |

![Hoạt động UC-06 cư dân đăng ký xe và yêu cầu thẻ](../../diagrams/detail/png/uc-06-ad.png){#fig:uc06-ad}

![Trình tự UC-06 đăng ký xe và tạo bước duyệt](../../diagrams/detail/png/uc-06-sq.png){#fig:uc06-sq}

Biển số trùng và vượt giới hạn là tình huống cần người xem xét, nên hệ thống chỉ ghi cảnh báo để Hành chính quyết định ở bước duyệt. Yêu cầu cấp thẻ hiện chỉ để lại dấu vết trong nhật ký, chưa thành một bản ghi theo dõi riêng. Cư dân cũng chưa tự ngừng được xe của mình trên ứng dụng.

#### UC-07: Duyệt xe và thẻ, khóa, báo mất, cấp lại

Ban quản lý duyệt đăng ký xe và quản lý vòng đời của thẻ gắn với xe. [@tab:uc07] đặc tả use case, [@fig:uc07-ad] vẽ phần xe, [@fig:uc07-ad-the] vẽ phần thẻ và [@fig:uc07-sq] vẽ trình tự.

Bảng: Đặc tả use case UC-07 {#tab:uc07}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Hành chính. Phụ: Trưởng/phó BQL |
| Mô tả | Duyệt, từ chối, ngừng xe; cấp, khóa, báo mất và cấp lại thẻ |
| Tiền điều kiện | Xe đã được đăng ký; người thực hiện có quyền duyệt xe trong phạm vi tòa |
| Luồng chính | 1. Người thực hiện chọn xe chờ duyệt và bấm Duyệt. 2. Hệ thống kiểm trạng thái và tách người lập với người duyệt, đặt xe sang hiệu lực. 3. Người thực hiện nhập số thẻ để cấp thẻ cho xe. 4. Hệ thống kiểm xe còn hiệu lực, chưa có thẻ đang dùng, số thẻ chưa trùng, rồi tạo thẻ và ghi nhật ký |
| Luồng thay thế | Từ chối xe kèm lý do. Ngừng xe: nhập ngày ngừng, thẻ đang cấp hết hiệu lực. Thẻ: khóa, báo mất (có thể cấp lại ngay), cấp lại bằng bản ghi mới liên kết thẻ cũ |
| Ngoại lệ | Xe không còn chờ duyệt, hoặc người lập tự duyệt, bị chặn. Từ chối thiếu lý do bị chặn. Ngày ngừng ở tương lai hoặc trước ngày hiệu lực bị từ chối. Trạng thái thẻ không cho phép thao tác thì báo xung đột |
| Hậu điều kiện | Xe và thẻ ở trạng thái mới, mọi thao tác có nhật ký |
| Quy trình nghiệp vụ | P-15 Đăng ký và ngừng xe, thẻ ([@fig:bp15]) |
| Yêu cầu liên quan | FR-RES-11, FR-RES-12; BR-603, BR-604, BR-609 |

![Hoạt động UC-07 duyệt, từ chối và ngừng xe](../../diagrams/detail/png/uc-07-ad.png){#fig:uc07-ad}

![Hoạt động UC-07 cấp, khóa, báo mất và cấp lại thẻ](../../diagrams/detail/png/uc-07-ad-the.png){#fig:uc07-ad-the}

![Trình tự UC-07 các thao tác trên xe và thẻ](../../diagrams/detail/png/uc-07-sq.png){#fig:uc07-sq}

Thẻ trong hệ thống chỉ là bản ghi trạng thái, hệ thống không gọi tới thiết bị đọc thẻ nên việc khóa thẻ vật lý phải làm ở hệ thống kiểm soát cửa. Cấp lại không sửa thẻ cũ mà tạo bản ghi mới có liên kết, nhờ đó tra được chuỗi thẻ của một xe. Số xe còn hiệu lực tại ngày chốt kỳ được dùng để tính phí gửi xe.

#### UC-08: Tra cứu xe và thẻ (chỉ đọc)

Bảo vệ tại chốt tra biển số để biết xe có đăng ký hợp lệ hay không. [@tab:uc08] đặc tả use case, kèm [@fig:uc08-ad] và [@fig:uc08-sq].

Bảng: Đặc tả use case UC-08 {#tab:uc08}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Bảo vệ |
| Mô tả | Tìm xe đang hiệu lực theo biển số trong tòa phụ trách |
| Tiền điều kiện | Bảo vệ đã đăng nhập và có quyền tra cứu xe |
| Luồng chính | 1. Bảo vệ mở mục tra cứu xe và thẻ, nhập biển số. 2. Hệ thống kiểm quyền và giới hạn phạm vi theo tòa. 3. Hệ thống tìm xe đang hiệu lực và che biển số theo quy tắc dữ liệu cá nhân. 4. Hệ thống trả mã căn, biển số, trạng thái xe và trạng thái thẻ. 5. Bảo vệ đối chiếu tại chốt |
| Luồng thay thế | Không tìm thấy xe thì hệ thống trả danh sách rỗng |
| Ngoại lệ | Không có quyền tra cứu bị từ chối. Mọi thao tác ghi trên dữ liệu xe bị từ chối |
| Hậu điều kiện | Không dữ liệu nào bị thay đổi |
| Quy trình nghiệp vụ | P-15 Đăng ký và ngừng xe, thẻ ([@fig:bp15]) |
| Yêu cầu liên quan | FR-RES-15, FR-AUTH-06; BR-608 |

![Hoạt động UC-08 bảo vệ tra cứu xe và thẻ](../../diagrams/detail/png/uc-08-ad.png){#fig:uc08-ad}

![Trình tự UC-08 truy vấn theo biển số trong phạm vi tòa](../../diagrams/detail/png/uc-08-sq.png){#fig:uc08-sq}

Kết quả chỉ gồm những trường cần cho việc kiểm tra tại cổng, không có tên, số điện thoại hay công nợ của cư dân. Giới hạn theo tòa được áp ngay trong truy vấn nên bảo vệ tòa này không dò được xe của tòa khác. Việc cho xe vào hay không vẫn do bảo vệ quyết định.

#### UC-09: Quản lý tài khoản, vai trò, phạm vi

Quản trị hệ thống tạo tài khoản và gán vai trò nhân sự theo phạm vi, tách khỏi quyền cư dân. Use case được tóm tắt ở [@tab:uc09]; [@fig:uc09-ad] vẽ phần tài khoản, [@fig:uc09-ad-vai] phần vai trò và [@fig:uc09-sq] trình tự.

Bảng: Đặc tả use case UC-09 {#tab:uc09}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Quản trị hệ thống |
| Mô tả | Tạo, khóa, mở khóa tài khoản, đặt lại mật khẩu; gán và thu hồi vai trò theo phạm vi |
| Tiền điều kiện | Người thực hiện đã đăng nhập với vai quản trị hệ thống |
| Luồng chính | 1. Quản trị hệ thống tạo tài khoản với tên đăng nhập và người dùng. 2. Hệ thống sinh mật khẩu ngẫu nhiên, buộc đổi ở lần đầu và ghi nhật ký. 3. Quản trị chọn vai trò, phạm vi và ngày hiệu lực. 4. Hệ thống kiểm điều kiện, thêm phân công vai trò và thu hồi các phiên đang mở của tài khoản |
| Luồng thay thế | Đặt lại mật khẩu: sinh mật khẩu tạm hiển thị một lần. Khóa hoặc mở khóa tài khoản. Thu hồi vai trò bằng ngày kết thúc |
| Ngoại lệ | Trùng tên đăng nhập bị từ chối. Tự đặt lại mật khẩu của mình qua chức năng quản trị hoặc tự gán vai cho mình bị chặn. Không gán tay vai cư dân. Vai quản trị và vai đại diện BQT chỉ gán phạm vi toàn dự án. Không cho khóa hoặc thu hồi quản trị hệ thống cuối cùng |
| Hậu điều kiện | Tài khoản hoặc vai trò được cập nhật, phiên cũ bị thu hồi, có nhật ký |
| Quy trình nghiệp vụ | P-01 Khai báo và biến động cư trú ([@fig:bp01]) |
| Yêu cầu liên quan | FR-AUTH-01, FR-AUTH-02, FR-AUTH-04, FR-AUTH-05, FR-AUTH-07; BR-103, BR-105 |

![Hoạt động UC-09 tạo tài khoản, đặt lại mật khẩu, khóa và mở khóa](../../diagrams/detail/png/uc-09-ad.png){#fig:uc09-ad}

![Hoạt động UC-09 gán và thu hồi vai trò theo phạm vi](../../diagrams/detail/png/uc-09-ad-vai.png){#fig:uc09-ad-vai}

![Trình tự UC-09 quản trị tài khoản và vai trò](../../diagrams/detail/png/uc-09-sq.png){#fig:uc09-sq}

Quyền cư dân đi theo quan hệ cư trú, còn vai nhân sự được gán tay theo phạm vi, nên hai nguồn quyền không lẫn vào nhau. Thu hồi phiên ngay sau mỗi thay đổi bảo đảm quyền mới có hiệu lực mà không chờ phiên cũ hết hạn. Hệ thống chưa có xác thực nhiều yếu tố cho tài khoản quản trị.

#### UC-10: Đăng nhập và xem dữ liệu căn của mình

Cư dân đăng nhập rồi chỉ xem được dữ liệu của những căn mà mình có quan hệ. [@tab:uc10] đặc tả use case, [@fig:uc10-ad] vẽ đăng nhập, [@fig:uc10-ad-xem] vẽ bước xem dữ liệu và [@fig:uc10-sq] vẽ trình tự.

Bảng: Đặc tả use case UC-10 {#tab:uc10}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Cư dân. Các vai khác đăng nhập theo cùng cơ chế |
| Mô tả | Xác thực bằng tài khoản riêng, tạo phiên và đọc dữ liệu trong phạm vi |
| Tiền điều kiện | Cư dân có tài khoản đang hoạt động |
| Luồng chính | 1. Cư dân nhập tên đăng nhập và mật khẩu. 2. Hệ thống kiểm giới hạn tần suất và thông tin đăng nhập. 3. Hệ thống thu hồi phiên cũ, tạo phiên mới và ghi nhật ký. 4. Cư dân vào trang chủ theo vai trò. 5. Cư dân chọn căn và xem lịch sử cư trú hoặc chức năng của căn |
| Luồng thay thế | Tài khoản phải đổi mật khẩu: cư dân nhập mật khẩu hiện tại và mật khẩu mới trước khi dùng tiếp |
| Ngoại lệ | Quá giới hạn tần suất thì tạm từ chối. Sai mật khẩu, tài khoản bị khóa hoặc ngừng chỉ nhận một thông báo chung; sai năm lần thì khóa tạm 15 phút. Mật khẩu mới yếu hoặc trùng mật khẩu cũ bị từ chối. Phiên hết hạn hoặc bị thu hồi phải đăng nhập lại. Yêu cầu dữ liệu căn khác được báo là không tìm thấy |
| Hậu điều kiện | Có phiên hợp lệ; dữ liệu trả về giới hạn theo quan hệ cư trú |
| Quy trình nghiệp vụ | P-01 Khai báo và biến động cư trú ([@fig:bp01]) |
| Yêu cầu liên quan | FR-AUTH-01, FR-AUTH-02, FR-AUTH-03, FR-AUTH-06; BR-103 |

![Hoạt động UC-10 đăng nhập, khóa tạm và đổi mật khẩu bắt buộc](../../diagrams/detail/png/uc-10-ad.png){#fig:uc10-ad}

![Hoạt động UC-10 xem dữ liệu căn của mình và chặn căn khác](../../diagrams/detail/png/uc-10-ad-xem.png){#fig:uc10-ad-xem}

![Trình tự UC-10 đăng nhập, lấy phiên và đọc lịch sử cư trú](../../diagrams/detail/png/uc-10-sq.png){#fig:uc10-sq}

Thông báo lỗi đăng nhập được giữ chung chung để người dò mật khẩu không biết tên đăng nhập nào tồn tại. Truy cập căn khác trả kết quả «không tìm thấy», nên phản hồi không tiết lộ căn đó có dữ liệu hay không. Mọi thao tác ghi còn phải kèm mã chống giả mạo yêu cầu (CSRF).

### Nhóm G2: Cấu hình, chỉ số nước, thông báo phí

Nhóm này đi từ tham số tính phí, qua chỉ số nước của từng kỳ, đến thông báo phí gửi cho cư dân. Mỗi bước có người duyệt riêng trước khi dữ liệu được dùng ở bước sau.

#### UC-11: Cấu hình tham số có ngày hiệu lực

Mọi tham số nghiệp vụ như đơn giá, bậc nước hay hạn thanh toán được đổi bằng một đề nghị có ngày hiệu lực. [@tab:uc11] đặc tả use case, [@fig:uc11-ad] và [@fig:uc11-sq] vẽ luồng đề nghị, duyệt và áp dụng.

Bảng: Đặc tả use case UC-11 {#tab:uc11}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Kế toán hoặc Quản trị hệ thống. Phụ: Trưởng/phó BQL, BQT khi bước này được bật |
| Mô tả | Đề nghị và duyệt giá trị cấu hình mới có ngày hiệu lực và căn cứ |
| Tiền điều kiện | Người đề nghị có quyền với khóa cấu hình trong phạm vi của mình |
| Luồng chính | 1. Người đề nghị nhập khóa, giá trị, ngày hiệu lực và căn cứ. 2. Hệ thống kiểm quyền và tính hợp lệ. 3. Hệ thống lưu đề nghị, tạo bước duyệt và ghi nhật ký. 4. Trưởng/phó BQL duyệt. 5. Nếu BQT được bật, BQT duyệt bước hai (UC-17). 6. Hệ thống ghi giá trị mới kèm ngày hiệu lực |
| Luồng thay thế | Khóa kỹ thuật chỉ Quản trị hệ thống đổi được, áp dụng ngay và có nhật ký. Người duyệt từ chối kèm lý do |
| Ngoại lệ | Ngày hiệu lực đã qua (khi đề nghị hoặc khi duyệt), khóa liên quan đến tiền thiếu căn cứ, bậc nước không liên tục, đổi kiểu giá trị đều bị từ chối. Khóa đang có đề nghị chờ thì không tạo thêm. Người đề nghị tự duyệt bị chặn |
| Hậu điều kiện | Giá trị mới có hiệu lực từ ngày đã chọn; thông báo phí đã phát hành không bị tính lại |
| Quy trình nghiệp vụ | P-03 Lập và phát hành thông báo phí ([@fig:bp03]) |
| Yêu cầu liên quan | FR-CFG-01, FR-CFG-02, FR-FEE-10; BR-205, BR-306, BR-310 |

![Hoạt động UC-11 đề nghị và duyệt tham số có ngày hiệu lực](../../diagrams/detail/png/uc-11-ad.png){#fig:uc11-ad}

![Trình tự UC-11 đề nghị, duyệt và áp dụng cấu hình](../../diagrams/detail/png/uc-11-sq.png){#fig:uc11-sq}

Chặn ngày hiệu lực trong quá khứ giữ cho lịch sử tính phí không bị viết lại sau khi đã phát hành. Giá trị áp dụng tại một ngày là phiên bản đã duyệt gần nhất tính đến ngày đó, nên tra được vì sao một kỳ dùng đơn giá nào. Trên web hiện chỉ xem được bậc nước, còn đề nghị bậc nước thực hiện qua giao diện lập trình và chưa đính kèm được tệp căn cứ.

#### UC-12: Nhập chỉ số nước kèm ảnh

Người phụ trách ghi chỉ số đồng hồ mỗi kỳ cùng ảnh chụp làm bằng chứng. [@tab:uc12] đặc tả use case; [@fig:uc12-ad] và [@fig:uc12-sq] vẽ các bước kiểm tra trước khi lưu.

Bảng: Đặc tả use case UC-12 {#tab:uc12}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Kỹ thuật. Phụ: Kế toán, Thủ quỹ |
| Mô tả | Nhập chỉ số đồng hồ căn hộ hoặc đồng hồ tổng kèm ảnh, tính tiêu thụ |
| Tiền điều kiện | Kỳ chỉ số chưa khóa, đồng hồ đang hoạt động trong phạm vi của người nhập |
| Luồng chính | 1. Người nhập chọn kỳ và đồng hồ. 2. Chụp ảnh, nhập số đọc, ngày đo, loại điểm đọc. 3. Hệ thống kiểm ảnh, trạng thái, ngày đo, trùng lặp và số giảm. 4. Hệ thống tính tiêu thụ, gắn ảnh, lưu ở trạng thái đã ghi. 5. Hệ thống ghi nhật ký |
| Luồng thay thế | Khi đọc ảnh bằng AI được bật, hệ thống gợi ý số đọc và người nhập xác nhận. Cư dân chuyển nhà giữa kỳ: nhập thêm điểm đọc tại ngày chuyển |
| Ngoại lệ | Thiếu ảnh, đồng hồ đã ngừng, kỳ đã khóa, ngày đo ngoài kỳ, đã có chỉ số cùng hoặc sau ngày đo, ảnh đã dùng đều bị chặn. Số giảm không có hồ sơ thay đồng hồ đã duyệt bị chặn và ghi nhật ký |
| Hậu điều kiện | Chỉ số ở trạng thái chờ kiểm lần hai, ảnh được giữ 12 tháng |
| Quy trình nghiệp vụ | P-02 Ghi chỉ số nước ([@fig:bp02]) |
| Yêu cầu liên quan | FR-MTR-01, FR-MTR-02, FR-MTR-05, FR-MTR-06, FR-MTR-08; BR-201, BR-202, BR-204, BR-206 |

![Hoạt động UC-12 nhập chỉ số kèm ảnh, chặn trùng và số giảm](../../diagrams/detail/png/uc-12-ad.png){#fig:uc12-ad}

![Trình tự UC-12 tải ảnh, kiểm tra và lưu chỉ số](../../diagrams/detail/png/uc-12-sq.png){#fig:uc12-sq}

Ảnh được tải lên trước, rồi chỉ số mới tham chiếu đến ảnh, và một ảnh không dùng được cho hai chỉ số. Lần chặn số giảm cũng được ghi lại để người duyệt thấy đồng hồ có vấn đề. Việc gắn cờ bất thường không diễn ra lúc nhập mà do chức năng phát hiện bất thường chạy trên kỳ đã khóa.

#### UC-13: Duyệt ngoại lệ thay hoặc quay vòng đồng hồ

Khi đồng hồ bị thay hoặc quay vòng, người phụ trách lập hồ sơ để số mới thấp hơn vẫn tính được tiêu thụ đúng. [@tab:uc13] đặc tả use case, đi cùng [@fig:uc13-ad] và [@fig:uc13-sq].

Bảng: Đặc tả use case UC-13 {#tab:uc13}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Trưởng/phó BQL. Phụ: Kỹ thuật, Kế toán, Thủ quỹ (lập hồ sơ) |
| Mô tả | Lập và duyệt hồ sơ thay hoặc quay vòng đồng hồ |
| Tiền điều kiện | Kỳ chưa khóa và đồng hồ chưa có chỉ số chốt trong kỳ |
| Luồng chính | 1. Người lập chọn đồng hồ, nhập số cuối của đồng hồ cũ, số đầu của đồng hồ mới và lý do. 2. Hệ thống kiểm và tạo yêu cầu duyệt. 3. Trưởng/phó BQL xem hồ sơ và duyệt. 4. Người ghi nhập chỉ số kỳ (UC-12); tiêu thụ bằng phần dùng trên đồng hồ cũ cộng phần trên đồng hồ mới |
| Luồng thay thế | Không có |
| Ngoại lệ | Kỳ đã khóa hoặc đã có chỉ số chốt thì không lập được. Số cuối cũ nhỏ hơn chỉ số kỳ trước bị từ chối. Người lập tự duyệt, hoặc hồ sơ không còn chờ duyệt, bị chặn |
| Hậu điều kiện | Hồ sơ đã duyệt cho phép lưu chỉ số thấp hơn chỉ số trước |
| Quy trình nghiệp vụ | P-02 Ghi chỉ số nước ([@fig:bp02]) |
| Yêu cầu liên quan | FR-MTR-03; BR-201 |

![Hoạt động UC-13 lập và duyệt hồ sơ thay đồng hồ](../../diagrams/detail/png/uc-13-ad.png){#fig:uc13-ad}

![Trình tự UC-13 lập hồ sơ, duyệt và ghi quyết định](../../diagrams/detail/png/uc-13-sq.png){#fig:uc13-sq}

Hồ sơ giữ cả hai đầu số nên phần nước đã dùng trên đồng hồ cũ không bị mất. Yêu cầu duyệt tách người lập và người duyệt, vì ngoại lệ này mở khóa kiểm tra số giảm. Hệ thống chưa có thao tác từ chối hồ sơ, nên hồ sơ không đạt vẫn nằm ở trạng thái chờ.

#### UC-14: Kiểm tra lần hai và khóa kỳ chỉ số

Trước khi tính phí, chỉ số được đối chiếu lại với ảnh và kỳ được khóa bằng một đề nghị có người duyệt. [@tab:uc14] đặc tả use case, [@fig:uc14-ad] và [@fig:uc14-sq] vẽ kiểm tra rồi khóa.

Bảng: Đặc tả use case UC-14 {#tab:uc14}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Kỹ thuật. Phụ: Trưởng/phó BQL (duyệt khóa), người phụ trách chỉ số (đề nghị khóa) |
| Mô tả | Xác nhận lại chỉ số đã ghi, đề nghị và duyệt khóa chỉ số của kỳ |
| Tiền điều kiện | Kỳ chưa khóa và có chỉ số đã ghi |
| Luồng chính | 1. Người kiểm đối chiếu số với ảnh và xác nhận kiểm đạt. 2. Người phụ trách đề nghị khóa chỉ số kỳ. 3. Trưởng/phó BQL duyệt khóa. 4. Hệ thống thêm dòng thiếu chỉ số cho đồng hồ chưa có số, khóa mọi chỉ số của kỳ và ghi nhật ký |
| Luồng thay thế | Sau khi khóa, sai sót được sửa bằng bản đính chính thêm mới, do Trưởng/phó BQL duyệt; bản ghi gốc giữ nguyên |
| Ngoại lệ | Kỳ đã khóa hoặc chỉ số không còn chờ kiểm thì không kiểm được. Tự kiểm số mình ghi bị chặn khi tách quyền được bật. Đã có đề nghị khóa đang chờ, chưa có đề nghị, hoặc người đề nghị tự duyệt đều bị chặn |
| Hậu điều kiện | Chỉ số kỳ ở trạng thái khóa, có thời điểm khóa; đồng hồ thiếu số được đánh dấu, không tính bằng 0 |
| Quy trình nghiệp vụ | P-02 Ghi chỉ số nước ([@fig:bp02]) |
| Yêu cầu liên quan | FR-MTR-04, FR-MTR-07; BR-203, BR-206, BR-207 |

![Hoạt động UC-14 kiểm tra lần hai, đề nghị và duyệt khóa kỳ](../../diagrams/detail/png/uc-14-ad.png){#fig:uc14-ad}

![Trình tự UC-14 kiểm chỉ số và khóa kỳ](../../diagrams/detail/png/uc-14-sq.png){#fig:uc14-sq}

Khóa kỳ là mốc bắt buộc trước khi lập phí, nhờ đó dữ liệu đầu vào không đổi trong lúc tính. Hệ thống không bắt kiểm lần hai hết mọi chỉ số, nên chỉ số chưa kiểm vẫn được khóa cùng kỳ. Đính chính chỉ số hiện mới có ở giao diện lập trình, chưa có màn hình riêng.

#### UC-15: Lập dự thảo thông báo phí hàng loạt

Kế toán lập dự thảo thông báo phí cho toàn bộ căn của một tòa trong một kỳ. [@tab:uc15] đặc tả use case; [@fig:uc15-ad] vẽ việc nền tính phí, [@fig:uc15-ad-sua] vẽ sửa dự thảo và [@fig:uc15-sq] vẽ trình tự.

Bảng: Đặc tả use case UC-15 {#tab:uc15}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Kế toán. Phụ: Thủ quỹ, tiến trình việc nền |
| Mô tả | Tính phí quản lý, phí gửi xe, tiền nước theo bậc và các khoản thủ công thành lô dự thảo |
| Tiền điều kiện | Chỉ số kỳ đã khóa, kỳ chưa đóng sổ, lô (nếu có) còn ở trạng thái dự thảo |
| Luồng chính | 1. Người lập chọn kỳ, tòa và yêu cầu lập dự thảo. 2. Hệ thống tạo lô hoặc tăng phiên bản lô và xếp việc nền. 3. Việc nền chia căn theo nhóm, tính từng khoản theo giá tại ngày chốt. 4. Hệ thống lưu thông báo nháp, giữ các dòng đã nhập tay. 5. Người lập theo dõi tiến độ và xem các căn thiếu dữ liệu |
| Luồng thay thế | Sửa dự thảo: đổi số tiền kèm lý do, đổi hạn thanh toán, xóa dòng nhập tay. Thêm khoản thủ công kèm lý do |
| Ngoại lệ | Chỉ số chưa khóa, kỳ đã đóng sổ hoặc lô đã qua dự thảo thì không lập được. Căn thiếu diện tích bị bỏ ra khỏi lô và được đếm riêng. Thiếu chỉ số thì gắn cờ và không tính tiền nước. Thiếu cấu hình bắt buộc thì việc nền thất bại. Không sửa được dòng tính tự động bằng thao tác xóa |
| Hậu điều kiện | Lô dự thảo có thông báo nháp cho các căn tính được, sẵn sàng trình |
| Quy trình nghiệp vụ | P-03 Lập và phát hành thông báo phí ([@fig:bp03]) |
| Yêu cầu liên quan | FR-FEE-01, FR-FEE-02, FR-FEE-03, FR-FEE-04, FR-FEE-05, FR-FEE-06, FR-FEE-09; BR-301, BR-302, BR-303, BR-304, BR-305, BR-306 |

![Hoạt động UC-15 lập dự thảo thông báo phí bằng việc nền theo nhóm căn](../../diagrams/detail/png/uc-15-ad.png){#fig:uc15-ad}

![Hoạt động UC-15 sửa dự thảo và thêm khoản thủ công](../../diagrams/detail/png/uc-15-ad-sua.png){#fig:uc15-ad-sua}

![Trình tự UC-15 lập dự thảo, chạy việc nền và sửa thông báo nháp](../../diagrams/detail/png/uc-15-sq.png){#fig:uc15-sq}

Việc tính chạy nền theo nhóm căn để người dùng không phải chờ một yêu cầu dài và có thể theo dõi tiến độ. Lập lại dự thảo tạo phiên bản mới của lô nhưng giữ các dòng nhập tay, nên công sức chỉnh sửa không bị mất. Các căn thiếu dữ liệu được nêu rõ để người lập xử lý trước khi trình duyệt.

#### UC-16: Kiểm tra và duyệt phát hành thông báo phí

UC-16 thể hiện nguyên tắc người lập khác người duyệt và nội dung được trình là nội dung được duyệt. [@tab:uc16] tóm tắt đặc tả, [@fig:uc16-ad] vẽ luồng hoạt động và [@fig:uc16-sq] vẽ chuỗi duyệt.

Bảng: Đặc tả use case UC-16 {#tab:uc16}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Trưởng/phó BQL. Phụ: Kế toán hoặc Thủ quỹ (lập và trình), người kiểm, BQT khi luồng được bật |
| Mô tả | Trình, kiểm, duyệt hoặc trả về một lô thông báo phí |
| Tiền điều kiện | Lô dự thảo của một kỳ và một tòa ở trạng thái nháp, không rỗng, đã có hạn thanh toán |
| Luồng chính | 1. Người lập trình lô, hệ thống chốt dấu nội dung và tạo vòng duyệt. 2. Người kiểm xác nhận đã đối chiếu. 3. Trưởng/phó BQL duyệt lô. 4. Nếu BQT được bật, lô chờ BQT (UC-17), nếu không thì lô sẵn sàng phát hành (UC-18) |
| Luồng thay thế | Trả về: người duyệt nhập lý do, lô quay về dự thảo |
| Ngoại lệ | Lô không ở trạng thái nháp, rỗng hoặc thiếu hạn thanh toán thì không trình được. Người duyệt trùng người trình bị từ chối, người kiểm trùng người trình cũng bị từ chối khi tách quyền được bật. Nội dung lô đổi sau khi trình thì không duyệt được, lô phải trình lại |
| Hậu điều kiện | Lô ở trạng thái chờ BQT, sẵn sàng phát hành hoặc đã quay về dự thảo; mọi bước ghi nhật ký |
| Quy trình nghiệp vụ | P-03 Lập và phát hành thông báo phí ([@fig:bp03]) |
| Yêu cầu liên quan | FR-FEE-07, FR-AUTH-04; BR-307, BR-308 |

![Luồng hoạt động UC-16 kiểm tra và duyệt phát hành thông báo phí](../../diagrams/detail/png/uc-16-ad.png){#fig:uc16-ad}

![Trình tự UC-16 trình, kiểm và duyệt lô thông báo phí](../../diagrams/detail/png/uc-16-sq.png){#fig:uc16-sq}

Dữ liệu tiền trong luồng này được bảo vệ bằng hai cơ chế. Dấu nội dung chốt lúc trình giúp phát hiện mọi sửa đổi sau đó, nên một lô đã trình mà bị sửa phải trình lại từ đầu. Việc tách người lập, người kiểm và người duyệt ngăn một người tự thông qua thông báo phí do chính mình lập.

#### UC-17: Ban quản trị duyệt nối tiếp

Bước duyệt của đại diện BQT là tùy chọn và nằm sau bước của ban quản lý. Cơ chế này dùng chung cho lô phí, đề nghị điều chỉnh, đề nghị cấu hình và kế hoạch bảo trì; [@tab:uc17], [@fig:uc17-ad] và [@fig:uc17-sq] minh họa bằng lô phí.

Bảng: Đặc tả use case UC-17 {#tab:uc17}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Đại diện BQT |
| Mô tả | Duyệt hoặc trả về chứng từ đã qua bước duyệt của ban quản lý |
| Tiền điều kiện | Cấu hình bật bước BQT tại thời điểm trình; bước một đã đạt |
| Luồng chính | 1. Khi trình chứng từ, hệ thống đọc cấu hình và tạo thêm bước BQT. 2. Ban quản lý duyệt bước một. 3. Đại diện BQT mở chứng từ đang chờ và bấm duyệt. 4. Hệ thống kiểm trạng thái, nội dung và người duyệt. 5. Chứng từ chuyển sang đã duyệt, hệ thống ghi nhật ký |
| Luồng thay thế | Cấu hình tắt hoặc chưa có giá trị: chỉ có bước một. Trả về: BQT nhập lý do, lô quay về dự thảo |
| Ngoại lệ | Bước một bị từ chối thì bước BQT bị hủy. Chứng từ không chờ BQT hoặc nội dung đã đổi bị từ chối. Người lập hoặc người đã duyệt bước một không được duyệt bước hai |
| Hậu điều kiện | Chứng từ được duyệt đủ chuỗi hoặc quay về trạng thái trước |
| Quy trình nghiệp vụ | P-03 Lập và phát hành thông báo phí ([@fig:bp03]), P-05 Điều chỉnh sau phát hành ([@fig:bp05]), P-08 Bảo trì định kỳ ([@fig:bp08]) |
| Yêu cầu liên quan | FR-FEE-07; BR-307 |

![Hoạt động UC-17 bước duyệt của Ban quản trị, bật tắt bằng cấu hình](../../diagrams/detail/png/uc-17-ad.png){#fig:uc17-ad}

![Trình tự UC-17 đại diện BQT duyệt hoặc trả về lô phí](../../diagrams/detail/png/uc-17-sq.png){#fig:uc17-sq}

Trạng thái bật tắt được đọc lúc trình, nên đổi cấu hình giữa chừng không làm chứng từ đang chờ thay đổi số bước. Đại diện BQT chỉ duyệt hoặc trả về và không sửa dữ liệu vận hành. Yêu cầu ba người khác nhau giữ cho bước hai thực sự là một lần kiểm tra độc lập.

#### UC-18: Phát hành thông báo phí

Sau khi được duyệt, lô được phát hành bằng việc nền để ghi khoản phải thu và đưa thông báo đến cư dân. [@tab:uc18] đặc tả use case, luồng hoạt động xem [@fig:uc18ad] ở chương 4, còn [@fig:uc18-sq] vẽ trình tự.

Bảng: Đặc tả use case UC-18 {#tab:uc18}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Trưởng/phó BQL. Phụ: tiến trình việc nền, Cư dân (nhận thông báo) |
| Mô tả | Khóa nội dung thông báo, ghi phải thu và công bố cho từng căn |
| Tiền điều kiện | Lô đã duyệt đủ chuỗi, nội dung không đổi, kỳ chưa đóng sổ |
| Luồng chính | 1. Trưởng/phó BQL bấm phát hành. 2. Hệ thống đánh dấu lô đang phát hành, xếp việc nền và trả lời ngay. 3. Việc nền xử lý theo nhóm căn: chuyển thông báo sang đã phát hành, ghi khoản phải thu, cấn trừ dư có, công bố thông báo cho căn. 4. Việc kết thúc đếm phần còn lại và đặt trạng thái lô |
| Luồng thay thế | Phát hành một phần bị lỗi: lô ở trạng thái phát hành dở, người duyệt chạy phát hành lại. Thông báo bị giữ vì thiếu chỉ số: Trưởng/phó BQL phát hành riêng từng căn sau đó, không gồm tiền nước |
| Ngoại lệ | Lô chưa duyệt, đã đổi, đang hoặc đã phát hành, kỳ đã đóng sổ thì bị từ chối. Khi cấu hình chọn chờ chỉ số, thông báo thiếu chỉ số được giữ lại |
| Hậu điều kiện | Thông báo đã phát hành không sửa được; khoản phải thu có trong sổ công nợ của căn |
| Quy trình nghiệp vụ | P-03 Lập và phát hành thông báo phí ([@fig:bp03]) |
| Yêu cầu liên quan | FR-FEE-08, FR-FEE-09, FR-FEE-11; BR-309, BR-311, BR-312 |

![Trình tự UC-18 việc nền phát hành, sổ công nợ và công bố thông báo](../../diagrams/detail/png/uc-18-sq.png){#fig:uc18-sq}

Mỗi nhóm căn là một giao dịch riêng nên lỗi ở một nhóm không làm mất kết quả của nhóm khác. Khi phát hành riêng một thông báo bị giữ, hạn thanh toán được lùi nếu đã quá gần, để cư dân không nhận một thông báo quá hạn ngay lúc nhận. Hệ thống chỉ phát hành khi người dùng yêu cầu và công bố thông báo trong ứng dụng, chưa phát hành theo lịch hay gửi qua kênh ngoài.

#### UC-19: Xem thông báo phí và công nợ của căn mình

Cư dân xem từng khoản phí, hạn thanh toán, số còn nợ và biên nhận của căn mình. [@tab:uc19] đặc tả use case, cùng [@fig:uc19-ad] và [@fig:uc19-sq].

Bảng: Đặc tả use case UC-19 {#tab:uc19}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Cư dân |
| Mô tả | Đọc thông báo phí đã phát hành, công nợ, dư có và biên nhận |
| Tiền điều kiện | Cư dân đã đăng nhập và có quan hệ cư trú đang hiệu lực |
| Luồng chính | 1. Cư dân mở thông báo phí của tôi. 2. Hệ thống lọc ngay trong truy vấn theo căn của cư dân. 3. Cư dân chọn kỳ, xem từng dòng, tổng tiền, hạn thanh toán. 4. Cư dân mở công nợ và biên nhận, chọn căn. 5. Hệ thống tính số còn nợ, quá hạn, dư có từ sổ và liệt kê khoản phải thu, biên nhận |
| Luồng thay thế | Cư dân chọn thanh toán bằng mã QR ngân hàng nếu chức năng được bật ([@fig:pay01ad]) |
| Ngoại lệ | Không có quan hệ cư trú hiệu lực bị từ chối. Thông báo hoặc công nợ của căn khác được báo là không tìm thấy |
| Hậu điều kiện | Không dữ liệu nào bị thay đổi |
| Quy trình nghiệp vụ | P-03 Lập và phát hành thông báo phí ([@fig:bp03]), P-04 Thu tiền và công nợ ([@fig:bp04]) |
| Yêu cầu liên quan | FR-AUTH-03, FR-FEE-08, FR-FEE-11; BR-107, BR-311 |

![Hoạt động UC-19 cư dân xem thông báo phí, công nợ và biên nhận](../../diagrams/detail/png/uc-19-ad.png){#fig:uc19-ad}

![Trình tự UC-19 đọc thông báo phí và công nợ](../../diagrams/detail/png/uc-19-sq.png){#fig:uc19-sq}

Thông báo phí có nhãn nêu rõ đây không phải hóa đơn thuế hay biên nhận. Công nợ gắn với căn hộ, nên người mới chuyển vào nhìn thấy số nợ của căn theo quyền của mình. Biên nhận hiển thị cho cư dân không có tên người nộp, và danh sách trên web chỉ hiện các thông báo đang ở trạng thái đã phát hành.

### Nhóm G3: Thu tiền, công nợ, điều chỉnh

Nhóm này ghi tiền vào sổ công nợ, nhắc nợ, báo cáo và sửa sai. Giao dịch đã ghi không bị sửa hay xóa; mọi thay đổi về sau là bút toán mới có lý do và người duyệt.

#### UC-20: Ghi nhận thu (tiền mặt, chuyển khoản, QR)

Thủ quỹ hoặc kế toán ghi một khoản thu, hệ thống gạch nợ và cấp biên nhận. [@tab:uc20] đặc tả use case, [@fig:uc20-ad] vẽ luồng hoạt động và [@fig:idemseq] ở chương 4 vẽ trình tự chống ghi lặp.

Bảng: Đặc tả use case UC-20 {#tab:uc20}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Thủ quỹ. Phụ: Kế toán |
| Mô tả | Ghi thu thủ công kèm tham chiếu, phân bổ vào nợ và phát biên nhận |
| Tiền điều kiện | Người ghi có quyền ghi thu trên tòa; nếu chọn căn thì còn kỳ mở để ghi sổ |
| Luồng chính | 1. Người ghi chọn tòa và căn, nhập số tiền, hình thức, số tham chiếu, ngày nhận. 2. Hệ thống kiểm tham chiếu, ngày, quyền, kỳ ghi sổ và giao dịch trùng. 3. Hệ thống lưu giao dịch và cấp số biên nhận. 4. Hệ thống phân bổ vào nợ cũ nhất trước, phần thừa thành dư có. 5. Hệ thống ghi nhật ký, người ghi xem và in biên nhận |
| Luồng thay thế | Chưa xác định được căn: ghi vào mục chưa định danh, không ghi sổ công nợ (UC-21). Trùng giao dịch: nhập lý do rồi xác nhận vẫn ghi. Cư dân thanh toán bằng mã VietQR được đối soát tự động theo luồng riêng ([@fig:pay01ad]) |
| Ngoại lệ | Thiếu tham chiếu hoặc ngày nhận ở tương lai bị từ chối. Không có quyền hoặc căn ngoài phạm vi bị từ chối. Không còn kỳ mở thì không ghi được. Cảnh báo trùng chưa được xác nhận kèm lý do thì giao dịch không được ghi |
| Hậu điều kiện | Giao dịch và biên nhận được lưu; công nợ và dư có của căn được cập nhật |
| Quy trình nghiệp vụ | P-04 Thu tiền và công nợ ([@fig:bp04]) |
| Yêu cầu liên quan | FR-PAY-01, FR-PAY-02, FR-PAY-03, FR-PAY-05, FR-PAY-06, FR-PAY-08; BR-401, BR-402, BR-403, BR-404, BR-406 |

![Hoạt động UC-20 ghi thu thủ công, cảnh báo trùng và phân bổ](../../diagrams/detail/png/uc-20-ad.png){#fig:uc20-ad}

Việc ghi thu nằm trong một giao dịch cơ sở dữ liệu có khóa kỳ và khóa căn, nên hai người ghi cùng lúc không làm sai số dư. Gửi lại cùng một yêu cầu trả về đúng kết quả cũ, còn một khoản thu thực sự giống nhau thì chỉ ghi được khi người ghi nêu lý do. Giao dịch đã lưu không sửa và không xóa được, sai sót đi qua UC-24 và UC-25.

#### UC-21: Xử lý giao dịch chưa định danh, nhập sao kê tay

Kế toán đưa các dòng sao kê ngân hàng vào hệ thống và gán những khoản chưa rõ chủ sau khi có bằng chứng. [@tab:uc21] đặc tả use case, đi cùng [@fig:uc21-ad] và [@fig:uc21-sq].

Bảng: Đặc tả use case UC-21 {#tab:uc21}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Kế toán. Phụ: Thủ quỹ |
| Mô tả | Nhập dòng sao kê, xác nhận ghi thu, gán căn cho giao dịch chưa định danh |
| Tiền điều kiện | Có tệp sao kê và các dòng giao dịch của tòa; người thực hiện có quyền ghi thu |
| Luồng chính | 1. Người thực hiện tải tệp sao kê và gửi kèm các dòng giao dịch. 2. Hệ thống gợi ý căn khi mô tả chứa đúng một mã căn của tòa, các dòng còn lại chưa khớp. 3. Người thực hiện xem từng dòng và xác nhận ghi, chọn lại căn nếu cần. 4. Hệ thống ghi thu như UC-20 |
| Luồng thay thế | Dòng không có căn thành giao dịch chưa định danh. Sau khi liên hệ và thu bằng chứng, người thực hiện tải chứng cứ và gán căn kèm lý do, hệ thống gạch nợ |
| Ngoại lệ | Tệp đã nhập bị từ chối. Dòng đã xác nhận hoặc đã bỏ qua không xử lý lại. Gán sang căn khác tòa, giao dịch đã có căn hoặc đã gán thì bị từ chối |
| Hậu điều kiện | Giao dịch được ghi; công nợ chỉ đổi khi đã xác định được căn |
| Quy trình nghiệp vụ | P-04 Thu tiền và công nợ ([@fig:bp04]) |
| Yêu cầu liên quan | FR-PAY-04, FR-PAY-07; BR-405 |

![Hoạt động UC-21 nhập sao kê thủ công và gán căn cho giao dịch chưa định danh](../../diagrams/detail/png/uc-21-ad.png){#fig:uc21-ad}

![Trình tự UC-21 nhập sao kê, xác nhận dòng và gán căn](../../diagrams/detail/png/uc-21-sq.png){#fig:uc21-sq}

Gợi ý căn chỉ là đề xuất, tiền chỉ được gạch khi người dùng xác nhận từng dòng. Máy chủ không đọc nội dung tệp mà nhận các dòng trong yêu cầu, tệp được giữ làm chứng từ gốc. Chức năng này hiện chỉ gọi qua giao diện lập trình; trên web mới ghi được giao dịch chưa định danh, và một giao dịch trả cho nhiều căn chưa có cách tách.

#### UC-22: Nhắc nợ theo lịch

Hệ thống nhắc các căn có khoản quá hạn theo các mốc ngày đã cấu hình. [@tab:uc22] đặc tả use case; [@fig:uc22-ad] và [@fig:uc22-sq] vẽ việc nền hằng ngày và lần chạy tay.

Bảng: Đặc tả use case UC-22 {#tab:uc22}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Bộ lập lịch hệ thống. Phụ: Thủ quỹ hoặc Kế toán (chạy tay), Cư dân (nhận nhắc) |
| Mô tả | Gửi nhắc thanh toán cho căn quá hạn, mỗi mốc một lần |
| Tiền điều kiện | Có khoản phải thu quá hạn; mốc nhắc được cấu hình (mặc định 1, 7 và 14 ngày) |
| Luồng chính | 1. Đến lịch hằng ngày hoặc khi người dùng bấm chạy nhắc nợ. 2. Hệ thống khóa để hai lần chạy không gửi trùng. 3. Hệ thống lấy các căn quá hạn và kiểm từng mốc. 4. Hệ thống gửi thông báo nhắc cho căn, ghi lại lần nhắc và nhật ký. 5. Trả số căn đã nhắc và đã bỏ qua |
| Luồng thay thế | Cư dân đã bật thông báo đẩy thì nhận thêm qua kênh này |
| Ngoại lệ | Căn chưa đạt mốc, dư có đã phủ nợ quá hạn, đã nhắc mốc này hoặc không có người nhận thì được bỏ qua |
| Hậu điều kiện | Mỗi mốc của một căn được ghi nhận đã nhắc; không dịch vụ nào bị cắt |
| Quy trình nghiệp vụ | P-04 Thu tiền và công nợ ([@fig:bp04]) |
| Yêu cầu liên quan | FR-PAY-09; BR-408 |

![Hoạt động UC-22 nhắc nợ theo mốc ngày](../../diagrams/detail/png/uc-22-ad.png){#fig:uc22-ad}

![Trình tự UC-22 việc nền nhắc nợ hằng ngày và chạy tay](../../diagrams/detail/png/uc-22-sq.png){#fig:uc22-sq}

Khóa toàn cục và bản ghi lần nhắc cùng bảo đảm cư dân không nhận hai thông báo cho cùng một mốc. Dư có được xét trước khi gửi, vì căn đã nộp thừa đủ phủ nợ không cần bị nhắc. Hệ thống không có chức năng khóa nước hay hạn chế dịch vụ vì nợ phí.

#### UC-23: Xem báo cáo công nợ

Ban quản lý theo dõi tuổi nợ theo căn, kỳ hoặc tòa, còn Ban quản trị chỉ xem số tổng. [@tab:uc23] đặc tả use case, [@fig:uc23-ad] và [@fig:uc23-sq] phân biệt hai mức xem.

Bảng: Đặc tả use case UC-23 {#tab:uc23}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Kế toán. Phụ: Thủ quỹ, Trưởng/phó BQL, Đại diện BQT |
| Mô tả | Xem công nợ phân theo tuổi nợ, lịch sử nợ của căn và xuất tệp |
| Tiền điều kiện | Người xem có quyền xem báo cáo chi tiết hoặc báo cáo tổng hợp |
| Luồng chính | 1. Người dùng mở công nợ, chọn tòa và cách nhóm. 2. Hệ thống tính tuổi nợ đến ngày hôm nay: chưa đến hạn, 1 đến 30, 31 đến 60, 61 đến 90 và trên 90 ngày. 3. Người dùng xem bảng, tải thêm theo trang. 4. Chọn căn để xem lịch sử nợ theo kỳ, gắn với quan hệ cư trú |
| Luồng thay thế | Xuất tệp CSV tổng hợp, có ghi nhật ký. Đại diện BQT chọn báo cáo công nợ theo tuổi nợ và chỉ nhận tổng theo tòa |
| Ngoại lệ | Thiếu quyền xem báo cáo bị từ chối. Đại diện BQT không xem được số liệu từng căn |
| Hậu điều kiện | Không dữ liệu nào bị thay đổi; lần xuất tệp có trong nhật ký |
| Quy trình nghiệp vụ | P-04 Thu tiền và công nợ ([@fig:bp04]) |
| Yêu cầu liên quan | FR-PAY-10, FR-AUTH-05; BR-409, BR-410 |

![Hoạt động UC-23 xem tuổi nợ theo vai trò và xuất tệp](../../diagrams/detail/png/uc-23-ad.png){#fig:uc23-ad}

![Trình tự UC-23 báo cáo công nợ, lịch sử nợ của căn và xuất tệp](../../diagrams/detail/png/uc-23-sq.png){#fig:uc23-sq}

Dòng tổng được tính trên toàn bộ dữ liệu trong phạm vi, không chỉ trên trang đang hiển thị. Cách phân quyền hai mức cho phép Ban quản trị giám sát tình hình thu mà không tiếp cận thông tin của từng hộ. Lịch sử nợ của căn hiển thị theo kỳ kèm các quan hệ cư trú của kỳ đó, còn khoản nợ vẫn thuộc về căn hộ.

#### UC-24: Đề nghị điều chỉnh hoặc đảo giao dịch

Khi phát hiện sai sót sau phát hành, kế toán chọn thay thế thông báo hoặc lập đề nghị điều chỉnh, đảo, hoàn tiền. [@tab:uc24] đặc tả use case, [@fig:uc24-ad] vẽ luồng chính, [@fig:uc24-ad-ex] vẽ các điều kiện từ chối và [@fig:uc24-sq] vẽ trình tự.

Bảng: Đặc tả use case UC-24 {#tab:uc24}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Kế toán. Phụ: Thủ quỹ |
| Mô tả | Lập đề nghị điều chỉnh thông báo phí, đảo hoặc chuyển căn một giao dịch, hoàn dư có; hoặc thay thế thông báo chưa thu |
| Tiền điều kiện | Chứng từ gốc đã phát hành hoặc đã ghi; người lập có quyền đề nghị điều chỉnh |
| Luồng chính | 1. Người lập mở điều chỉnh và hoàn tiền, chọn loại đề nghị và đối tượng. 2. Nhập lý do, đính kèm chứng cứ, gửi đề nghị. 3. Hệ thống kiểm lý do, chứng cứ, quyền và điều kiện theo loại. 4. Hệ thống lưu đề nghị chờ duyệt, tạo bước duyệt của ban quản lý và thêm bước BQT nếu được bật |
| Luồng thay thế | Thông báo chưa có khoản thu: lập bản thay thế dạng dự thảo, bản cũ giữ đến khi bản mới phát hành |
| Ngoại lệ | Thông báo đã thu thì không thay thế được, phải điều chỉnh. Thiếu lý do hoặc chứng cứ bị từ chối. Thông báo không còn phát hành, số tiền bằng 0 hoặc giảm vượt số phải thu bị từ chối. Giao dịch chưa gán căn, đã đảo, hoặc dư có từ nó đã dùng thì không đảo được. Hoàn vượt dư có còn lại hoặc căn còn nợ bị từ chối |
| Hậu điều kiện | Đề nghị chờ duyệt; sổ công nợ chưa thay đổi |
| Quy trình nghiệp vụ | P-05 Điều chỉnh sau phát hành ([@fig:bp05]) |
| Yêu cầu liên quan | FR-PAY-11, FR-PAY-12, FR-PAY-15; BR-501, BR-502, BR-503 |

![Hoạt động UC-24 lập đề nghị điều chỉnh hoặc thay thế thông báo](../../diagrams/detail/png/uc-24-ad.png){#fig:uc24-ad}

![Hoạt động UC-24 các điều kiện từ chối đề nghị theo loại](../../diagrams/detail/png/uc-24-ad-ex.png){#fig:uc24-ad-ex}

![Trình tự UC-24 lập đề nghị và tạo chuỗi duyệt](../../diagrams/detail/png/uc-24-sq.png){#fig:uc24-sq}

Thông báo chưa có khoản thu được thay bằng bản mới, còn thông báo đã thu chỉ được bù trừ bằng bút toán. Điều kiện theo loại được kiểm ngay khi lập, nên người lập sớm biết đề nghị không khả thi. Các điều kiện đó được kiểm lại ở bước duyệt cuối, vì sổ công nợ có thể đã đổi trong lúc chờ.

#### UC-25: Duyệt điều chỉnh, thực hiện, thông báo cư dân

Trưởng hoặc phó ban quản lý, và đại diện BQT nếu được bật, duyệt đề nghị rồi hệ thống ghi bút toán. [@tab:uc25] đặc tả use case, [@fig:uc25-ad] vẽ chuỗi duyệt, [@fig:uc25-ad-ex] vẽ ghi sổ theo loại và [@fig:uc25sq] ở chương 4 vẽ trình tự.

Bảng: Đặc tả use case UC-25 {#tab:uc25}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Trưởng/phó BQL. Phụ: Đại diện BQT, Cư dân (nhận thông báo) |
| Mô tả | Duyệt hoặc từ chối đề nghị, ghi bút toán trong cùng giao dịch và báo cho căn liên quan |
| Tiền điều kiện | Đề nghị đang chờ đúng bước của người duyệt, người duyệt khác người lập |
| Luồng chính | 1. Người duyệt mở đề nghị, xem lý do và chứng cứ, bấm duyệt. 2. Hệ thống kiểm bước và người duyệt; nếu còn bước BQT thì chờ BQT duyệt. 3. Ở bước cuối, hệ thống khóa kỳ chưa đóng sổ sớm nhất và khóa căn, kiểm lại điều kiện. 4. Hệ thống ghi bút toán, đánh dấu đề nghị đã duyệt, ghi nhật ký. 5. Hệ thống thông báo cho căn |
| Luồng thay thế | Từ chối kèm lý do, chuỗi duyệt kết thúc. Theo loại: điều chỉnh khoản phải thu, phần âm thành dư có; đảo giao dịch bằng giao dịch đảo, mở lại nợ, chuyển sang căn đúng nếu cần; hoàn dư có sau khi bù nợ mở, việc chi tiền thực hiện ngoài hệ thống |
| Ngoại lệ | Đề nghị không còn chờ hoặc sai bước bị từ chối. Người lập tự duyệt bị chặn. Từ chối thiếu lý do bị chặn. Điều kiện không còn đúng lúc ghi sổ thì cả quyết định duyệt bị hoàn tác, đề nghị vẫn chờ |
| Hậu điều kiện | Sổ công nợ có bút toán mới, chứng từ gốc giữ nguyên, cư dân nhận thông báo |
| Quy trình nghiệp vụ | P-05 Điều chỉnh sau phát hành ([@fig:bp05]) |
| Yêu cầu liên quan | FR-PAY-13, FR-PAY-14, FR-PAY-16, FR-PAY-17; BR-504, BR-505, BR-506 |

![Hoạt động UC-25 duyệt một hoặc hai bước, thực hiện và thông báo](../../diagrams/detail/png/uc-25-ad.png){#fig:uc25-ad}

![Hoạt động UC-25 ghi sổ theo loại đề nghị và ngoại lệ ở bước cuối](../../diagrams/detail/png/uc-25-ad-ex.png){#fig:uc25-ad-ex}

Duyệt và ghi sổ nằm trong cùng một giao dịch, nên không thể có đề nghị đã duyệt mà sổ chưa thay đổi. Bút toán luôn rơi vào kỳ chưa đóng sổ sớm nhất và ghi rõ kỳ gốc, nhờ vậy số liệu của kỳ đã đóng giữ nguyên. Chuỗi duyệt hiện giống nhau trước và sau khi đóng sổ, và chỉ thông báo điều chỉnh phí có liên kết tới thông báo cũ.
