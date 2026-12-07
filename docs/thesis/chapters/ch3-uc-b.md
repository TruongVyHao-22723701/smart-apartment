### Nhóm G4: Phản ánh và sự cố khẩn

Nhóm G4 gồm sáu use case, từ lúc cư dân gửi phản ánh đến khi phản ánh được đóng, cộng với luồng riêng cho sự cố khẩn cấp. Phản ánh đi theo quy trình sửa chữa thông thường, còn sự cố khẩn có hồ sơ và người phụ trách ngay từ đầu.

#### UC-26: Gửi phản ánh

UC-26 là điểm vào của quy trình sửa chữa: cư dân mô tả vấn đề kèm ảnh, hoặc nhân viên hành chính nhập hộ khi cư dân báo qua điện thoại. [@tab:uc26] tóm tắt đặc tả, [@fig:uc26-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-26 {#tab:uc26}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Cư dân (chủ hộ, người thuê, người ở cùng). Phụ: Hành chính/CSKH khi nhập hộ |
| Mô tả | Tạo một phản ánh mới gắn với căn hộ và người gửi, kèm vị trí, mức khẩn do người gửi chọn và ảnh minh họa |
| Tiền điều kiện | Người gửi có quan hệ cư trú hiệu lực trên căn hộ; nhân viên nhập hộ có quyền tạo phản ánh thay cư dân trong phạm vi tòa của mình |
| Luồng chính | 1. Người gửi mở màn hình gửi phản ánh mới, chọn căn hộ, nhập mô tả, vị trí, mức khẩn và đính ảnh. 2. Hệ thống nhận từng ảnh và trả về mã tệp. 3. Người gửi bấm gửi. 4. Hệ thống kiểm quyền, kiểm khóa chống gửi lặp và xác định người gửi. 5. Hệ thống tạo phản ánh ở trạng thái Mới, ghi lịch sử, gắn ảnh và ghi nhật ký. 6. Người gửi thấy phản ánh ở trạng thái Mới |
| Luồng thay thế | Cư dân báo qua điện thoại: nhân viên hành chính nhập hộ với quyền riêng. Thao tác gửi bị lặp do mạng chập chờn: hệ thống trả lại phản ánh đã tạo, không tạo bản sao |
| Ngoại lệ | Người gửi không có quyền trên căn hộ bị từ chối theo phạm vi. Cư dân có nhiều quan hệ cư trú trên cùng căn hộ mà không chọn quan hệ nào thì bị yêu cầu chọn lại |
| Hậu điều kiện | Phản ánh ở trạng thái Mới, gắn căn hộ, người gửi và ảnh; nhật ký thao tác không chứa nội dung mô tả vì có thể có thông tin cá nhân (EX-707) |
| Quy trình nghiệp vụ | P-06 Phản ánh và sửa chữa [@fig:bp06] |
| Thiết kế tuần tự | [@fig:uc26-sq] |
| Yêu cầu liên quan | FR-TKT-01; BR-701, EX-705, EX-706, EX-707 |

![Luồng hoạt động UC-26 gửi phản ánh](../../diagrams/detail/png/uc-26-ad.png){#fig:uc26-ad}

Điểm đáng chú ý của luồng này là khóa chống gửi lặp: cùng một thao tác gửi đến hai lần chỉ tạo một phản ánh, điều thường xảy ra khi cư dân bấm lại do mạng chậm. Nội dung mô tả được giữ ra khỏi nhật ký thao tác, vì cư dân hay viết kèm tên, số điện thoại hoặc hoàn cảnh riêng. Khi cư dân có nhiều quan hệ cư trú trên cùng căn hộ, hệ thống không đoán mà yêu cầu chọn, để người gửi được ghi nhận đúng.

#### UC-27: Tiếp nhận, phân loại, gộp phản ánh trùng

Sau khi phản ánh được gửi, điều phối viên đọc nội dung, xác định phạm vi trách nhiệm và đặt ưu tiên, hoặc gộp phản ánh vào một phản ánh gốc nếu cùng một sự cố. [@tab:uc27] tóm tắt đặc tả, [@fig:uc27-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-27 {#tab:uc27}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Điều phối viên phản ánh (vai trò do hành chính kiêm). Phụ: Hành chính/CSKH |
| Mô tả | Tiếp nhận phản ánh mới, chọn phạm vi, mức ưu tiên và nhóm sự cố; đóng kèm hướng dẫn nếu ngoài phạm vi hoặc là thư rác; gộp phản ánh trùng vào phản ánh gốc |
| Tiền điều kiện | Có phản ánh ở trạng thái Mới trong tòa mà điều phối viên được phân công |
| Luồng chính | 1. Điều phối viên mở phản ánh Mới, đọc mô tả và ảnh. 2. Chọn phạm vi, mức ưu tiên và nhóm sự cố. 3. Bấm lưu phân loại. 4. Hệ thống kiểm phiên bản bản ghi, chuyển phản ánh sang Đã tiếp nhận, đặt hạn xử lý theo mức ưu tiên và ghi nhật ký. 5. Phản ánh chờ phân công ở UC-28 |
| Luồng thay thế | Gộp trùng: điều phối viên nhập mã phản ánh gốc rồi bấm gộp, hệ thống gắn phản ánh vào gốc và ghi lịch sử. Ngoài phạm vi BQL hoặc thư rác: điều phối viên chọn đóng kèm hướng dẫn, phản ánh đóng ngay mà không đặt hạn xử lý |
| Ngoại lệ | Người khác đã sửa phản ánh trước đó thì thao tác bị từ chối vì phiên bản không khớp. Đóng ngoài phạm vi hoặc thư rác mà thiếu hướng dẫn thì không lưu được. Gộp khác tòa, gộp vào chính mình, gộp vào phản ánh đã là con, hoặc gộp phản ánh đã có con đều bị từ chối. Thư rác không đặt hạn mở lại (EX-705) |
| Hậu điều kiện | Phản ánh ở trạng thái Đã tiếp nhận có hạn xử lý, hoặc đã đóng kèm hướng dẫn, hoặc đã gắn vào phản ánh gốc; mọi bước ghi nhật ký |
| Quy trình nghiệp vụ | P-06 Phản ánh và sửa chữa [@fig:bp06] |
| Thiết kế tuần tự | [@fig:uc27-sq] |
| Yêu cầu liên quan | FR-TKT-02, FR-TKT-08; BR-702, BR-709b, EX-704, EX-705 |

![Luồng hoạt động UC-27 tiếp nhận, phân loại và gộp phản ánh trùng](../../diagrams/detail/png/uc-27-ad.png){#fig:uc27-ad}

Việc gộp bị giới hạn một cấp: một phản ánh con không thể trở thành gốc của phản ánh khác, nên cây gộp không bao giờ sâu hơn hai tầng và việc đóng theo gốc ở UC-29 luôn xác định được. Phiên bản bản ghi chặn trường hợp hai điều phối viên cùng phân loại một phản ánh và ghi đè lên nhau. Nhánh đóng kèm hướng dẫn bảo đảm cư dân luôn nhận được câu trả lời, kể cả khi vấn đề không thuộc trách nhiệm của BQL.

#### UC-28: Phân công, xử lý phiếu việc, cập nhật hộ nhà thầu

UC-28 chuyển phản ánh đã tiếp nhận cho người xử lý và theo dõi đến khi bàn giao lại cho cư dân. Việc xử lý có hai hướng: giao kỹ thuật nội bộ có phiếu việc, hoặc giao đơn vị bên ngoài không có tài khoản trong hệ thống. [@tab:uc28] tóm tắt đặc tả, [@fig:uc28-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-28 {#tab:uc28}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Điều phối viên phản ánh. Phụ: Kỹ thuật/bảo trì, Trưởng/phó BQL, Hành chính/CSKH |
| Mô tả | Phân công phản ánh cho kỹ thuật nội bộ hoặc ghi người phụ trách bên ngoài; theo dõi phiếu việc đến khi báo hoàn tất; Trưởng/phó BQL kiểm bàn giao trước khi chuyển cho cư dân xác nhận |
| Tiền điều kiện | Phản ánh ở trạng thái Đã tiếp nhận hoặc Mở lại |
| Luồng chính | 1. Điều phối viên chọn Kỹ thuật và bấm phân công. 2. Hệ thống tạo phiếu việc, chuyển phản ánh sang Đã phân công và xóa người phụ trách ngoài cũ nếu có. 3. Trưởng/phó BQL có thể duyệt phân công, bước này không đổi trạng thái. 4. Kỹ thuật bấm bắt đầu xử lý; khi thiếu vật tư thì chuyển Chờ vật tư kèm lý do và ngày dự kiến rồi tiếp tục. 5. Kỹ thuật chụp ảnh trước và sau, bấm báo hoàn tất. 6. Trưởng/phó BQL kiểm bàn giao và đạt. 7. Hệ thống chuyển phản ánh sang Chờ xác nhận, đặt hạn xác nhận và ghi nhật ký |
| Luồng thay thế | Giao đơn vị bên ngoài: điều phối viên ghi người phụ trách ngoài và hạn dự kiến, không tạo phiếu việc; Trưởng/phó BQL nhập biên bản của nhà thầu cho lần giao này rồi kiểm bàn giao, và nếu đạt thì phản ánh được ghi Đang xử lý với ghi chú BQL cập nhật hộ. Kết quả kiểm không đạt: phiếu trả lại cho kỹ thuật làm lại kèm ghi chú, hoặc với nhà thầu thì ghi lịch sử trả lại và giữ Đã phân công |
| Ngoại lệ | Phản ánh không ở trạng thái cho phép thì không phân công được. Báo hoàn tất thiếu ảnh trước hoặc sau bị từ chối. Kiểm bàn giao nhà thầu mà chưa có biên bản kể từ lần giao gần nhất bị từ chối |
| Hậu điều kiện | Phản ánh ở Chờ xác nhận có hạn xác nhận, hoặc quay lại xử lý khi kiểm không đạt; mọi bước ghi nhật ký |
| Quy trình nghiệp vụ | P-06 Phản ánh và sửa chữa [@fig:bp06] |
| Thiết kế tuần tự | [@fig:uc28-sq] |
| Yêu cầu liên quan | FR-TKT-03, FR-TKT-07; BR-705, BR-710 |

![Hoạt động phân công, xử lý phiếu việc và kiểm bàn giao, gồm nhánh đơn vị bên ngoài](../../diagrams/detail/png/uc-28-ad.png){#fig:uc28-ad}

Nhà thầu và đội thi công của chủ đầu tư không có tài khoản, nên BQL ghi nhận và cập nhật hộ. Để việc cập nhật hộ không thành khai báo suông, hệ thống đòi biên bản của nhà thầu cho đúng lần giao đó trước khi cho đi tiếp. Vòng lặp trả lại làm lại cho kỹ thuật chỉ kết thúc khi người kiểm xác nhận đạt, và ảnh trước, sau là điều kiện bắt buộc để phiếu việc được nộp. Bước duyệt phân công của Trưởng/phó BQL chỉ là kiểm soát tùy chọn, không làm thay đổi trạng thái nên không chặn tiến độ xử lý.

#### UC-29: Xác nhận hoàn tất, mở lại, tự đóng

Khi phản ánh ở trạng thái Chờ xác nhận, cư dân là người quyết định công việc đã đạt hay chưa. Nếu cư dân im lặng quá hạn, bộ lập lịch tự đóng phản ánh. [@tab:uc29] tóm tắt đặc tả, [@fig:uc29-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-29 {#tab:uc29}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Cư dân (chủ hộ, người thuê, người ở cùng). Phụ: Bộ lập lịch |
| Mô tả | Cư dân xác nhận kết quả xử lý hoặc báo chưa đạt để mở lại; hệ thống tự đóng phản ánh khi quá hạn xác nhận mà không có phản hồi |
| Tiền điều kiện | Phản ánh ở trạng thái Chờ xác nhận, có ảnh trước và sau |
| Luồng chính | 1. Cư dân xem phản ánh và ảnh trước, sau. 2. Cư dân bấm xác nhận hoàn tất trước hạn xác nhận. 3. Hệ thống đóng phản ánh với lý do cư dân đã xác nhận, đặt hạn mở lại và ghi nhật ký. 4. Hệ thống đóng luôn các phản ánh con đang mở |
| Luồng thay thế | Chưa đạt: cư dân bấm chưa đạt và nêu lý do, hệ thống chuyển phản ánh sang Mở lại để điều phối viên phân công lại ở UC-28. Không phản hồi: mỗi giờ bộ lập lịch tìm phản ánh quá hạn xác nhận và đóng với ghi chú chưa có phản hồi của cư dân. Mở lại sau khi đóng: cư dân bấm chưa đạt trong hạn mở lại |
| Ngoại lệ | Cư dân báo chưa đạt khi đã quá hạn mở lại thì bị từ chối (EX-703 mô tả trường hợp tự đóng do không phản hồi) |
| Hậu điều kiện | Phản ánh đã đóng, hoặc ở trạng thái Mở lại chờ phân công; phản ánh con đóng theo gốc; mọi bước ghi nhật ký |
| Quy trình nghiệp vụ | P-06 Phản ánh và sửa chữa [@fig:bp06] |
| Thiết kế tuần tự | [@fig:uc29-sq] |
| Yêu cầu liên quan | FR-TKT-04, FR-TKT-06; BR-704, BR-706, EX-703 |

![Luồng hoạt động UC-29 xác nhận hoàn tất, mở lại và tự đóng](../../diagrams/detail/png/uc-29-ad.png){#fig:uc29-ad}

Tự đóng giúp phản ánh không nằm treo vô hạn khi cư dân không phản hồi, nhưng không tước quyền của cư dân: phản ánh tự đóng vẫn mở lại được trong hạn mở lại, và lý do đóng được ghi rõ là chưa có phản hồi. Bộ lập lịch chạy mỗi giờ nên độ trễ tối đa của việc tự đóng là một giờ sau hạn. Khi phản ánh gốc đóng thì các phản ánh con đang mở đóng theo, vì chúng chung một sự cố.

#### UC-30: Theo dõi hạn xử lý và báo cáo phản ánh

UC-30 giúp BQL không bỏ sót phản ánh quá hạn và xem số liệu xử lý theo tuần hoặc tháng. [@tab:uc30] tóm tắt đặc tả, [@fig:uc30-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-30 {#tab:uc30}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Điều phối viên phản ánh. Phụ: Trưởng/phó BQL, Bộ lập lịch |
| Mô tả | Cảnh báo phản ánh quá hạn xử lý và cung cấp báo cáo số lượng, thời gian xử lý, phản ánh quá hạn và bảo hành tồn đọng |
| Tiền điều kiện | Phản ánh đã có hạn xử lý; người xem báo cáo có quyền xem báo cáo phản ánh |
| Luồng chính | 1. Mỗi giờ bộ lập lịch tìm phản ánh quá hạn ở các trạng thái Đã tiếp nhận, Đã phân công, Đang xử lý, Mở lại. 2. Hệ thống tạo cảnh báo quá hạn cho CSKH và BQL, một lần cho mỗi phản ánh và mỗi hạn. 3. Người dùng mở danh sách cảnh báo của mình và lọc phản ánh quá hạn. 4. Người dùng xử lý: phân công hoặc đổi ưu tiên, hệ thống tính lại hạn. 5. Người dùng mở báo cáo phản ánh, chọn tuần hoặc tháng và xem số liệu theo nhóm và phạm vi |
| Luồng thay thế | Không có phản ánh quá hạn thì bộ lập lịch không tạo cảnh báo |
| Ngoại lệ | Người dùng không có quyền xem báo cáo bị từ chối. Phản ánh đang Chờ vật tư hoặc Chờ xác nhận không tính quá hạn (EX-702) |
| Hậu điều kiện | Cảnh báo quá hạn đã được tạo đúng một lần cho mỗi hạn; báo cáo hiển thị đúng phạm vi tòa của người xem; báo cáo không tự tạo khoản thu |
| Quy trình nghiệp vụ | P-06 Phản ánh và sửa chữa [@fig:bp06] |
| Thiết kế tuần tự | [@fig:uc30-sq] |
| Yêu cầu liên quan | FR-TKT-05, FR-TKT-09, FR-TKT-10; BR-703, BR-707, BR-709, EX-702 |

![Luồng hoạt động UC-30 theo dõi hạn xử lý và báo cáo phản ánh](../../diagrams/detail/png/uc-30-ad.png){#fig:uc30-ad}

Hai trạng thái chờ được loại khỏi phép tính quá hạn vì thời gian chờ vật tư hay chờ cư dân không thuộc về người xử lý. Cảnh báo chỉ tạo một lần cho mỗi phản ánh và mỗi hạn, nên đổi ưu tiên làm hạn mới thì cảnh báo mới được tạo, còn cùng một hạn không gây ra chuỗi thông báo lặp. Báo cáo chỉ đếm và không sinh khoản thu nào, kể cả với các phản ánh bảo hành.

#### UC-31: Báo và xử lý sự cố khẩn

Sự cố khẩn như cháy, rò rỉ hoặc kẹt thang máy đi theo hồ sơ riêng, tách khỏi phản ánh thường để có người phụ trách và nhật ký diễn biến ngay từ đầu. [@tab:uc31] tóm tắt đặc tả, [@fig:uc31-ad] vẽ luồng chính và [@fig:uc31-ad-ex] vẽ nhánh đề nghị hạ mức.

Bảng: Đặc tả use case UC-31 {#tab:uc31}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Bảo vệ. Phụ: Kỹ thuật/bảo trì, Hành chính/CSKH, Trưởng/phó BQL, Cư dân |
| Mô tả | Mở hồ sơ sự cố khẩn, ghi diễn biến và bằng chứng, thông báo cư dân khi cần, xác nhận phục hồi và đóng hồ sơ |
| Tiền điều kiện | Sự cố được báo qua điện thoại trực hoặc qua nút báo sự cố khẩn trong ứng dụng; người mở hồ sơ là nhân viên có quyền trong tòa |
| Luồng chính | 1. Cư dân gọi điện thoại trực hoặc bấm báo sự cố khẩn trong ứng dụng; báo qua ứng dụng tạo phản ánh ưu tiên khẩn và cảnh báo CSKH, BQL. 2. Nhân viên bấm mở hồ sơ, chọn loại sự cố, tòa và người phụ trách. 3. Hệ thống tạo hồ sơ ở trạng thái Mở, ghi nhật ký và phát cảnh báo khẩn. 4. Người phụ trách liên kết phản ánh, thêm người ứng cứu, ghi diễn biến và bằng chứng. 5. Trưởng/phó BQL gửi thông báo cho cư dân nếu cần và chỉ định người xác nhận phục hồi. 6. Người được chỉ định xác nhận đã phục hồi. 7. Người khác bấm đóng hồ sơ và hệ thống đóng, ghi nhật ký |
| Luồng thay thế | Mất mạng: bằng chứng được nhập bù sau khi có mạng lại. Hạ mức: nhân viên đề nghị hạ mức kèm lý do, Trưởng/phó BQL duyệt thì hệ thống tạo phản ánh Mới gắn hồ sơ, hồ sơ chuyển Đã hạ mức và giữ nguyên nhật ký, quy trình tiếp tục như UC-26. Trưởng/phó BQL từ chối thì hồ sơ trở lại Đang xử lý |
| Ngoại lệ | Người phụ trách không phải nhân viên của tòa và không có lý do giao thì bị từ chối. Đóng hồ sơ khi chưa có xác nhận phục hồi, hoặc khi người đóng trùng người xác nhận, đều bị từ chối. Loại sự cố cần xác nhận từ bên ngoài mà thiếu hoặc lệch bằng chứng thì không đóng hay hạ mức được (EX-712). Người duyệt hạ mức trùng người đề nghị bị từ chối |
| Hậu điều kiện | Hồ sơ ở trạng thái Đóng, hoặc Đã hạ mức kèm phản ánh liên kết; nhật ký diễn biến được giữ nguyên; hệ thống không dùng AI trong luồng này |
| Quy trình nghiệp vụ | P-07 Sự cố khẩn cấp [@fig:bp07] |
| Thiết kế tuần tự | [@fig:uc31-sq] |
| Yêu cầu liên quan | FR-EMG-01 đến FR-EMG-05; BR-711 đến BR-717, EX-701, EX-711, EX-712 |

![Luồng hoạt động UC-31 báo và xử lý sự cố khẩn](../../diagrams/detail/png/uc-31-ad.png){#fig:uc31-ad}

![Nhánh đề nghị và duyệt hạ mức của hồ sơ sự cố khẩn](../../diagrams/detail/png/uc-31-ad-ex.png){#fig:uc31-ad-ex}

Cư dân chỉ báo sự cố, không tự mở hồ sơ, nên quyền khai báo mức khẩn không bị lạm dụng. Việc đóng hồ sơ cần hai người khác nhau: một người xác nhận phục hồi, một người đóng, để một cá nhân không thể tự tuyên bố sự cố đã xong. Hạ mức cũng cần người duyệt khác người đề nghị, và bị chặn nếu loại sự cố cần xác nhận từ bên ngoài mà bằng chứng chưa khớp. Điện thoại trực vẫn là kênh khẩn chính, ứng dụng chỉ bổ sung chứ không thay thế.

### Nhóm G5: Bảo trì, QR và ra vào

Nhóm G5 có hai mảng. Mảng bảo trì gồm UC-32 đến UC-34 cho thiết bị chung, kế hoạch và thực hiện. Mảng ra vào gồm UC-35 đến UC-37 cho mã QR khách, người giao hàng, chuyển đồ và thao tác của bảo vệ tại chốt. Hệ thống chỉ ghi nhận, không điều khiển cửa, barrier hay thang máy.

#### UC-32: Quản lý thiết bị chung và lập kế hoạch bảo trì

UC-32 tạo nền cho bảo trì định kỳ: danh mục thiết bị chung và kế hoạch bảo trì kèm checklist, cả hai đều qua bước duyệt. [@tab:uc32] tóm tắt đặc tả, [@fig:uc32-ad] vẽ luồng lập kế hoạch và [@fig:uc32-ad-ex] vẽ luồng đề nghị thay đổi thiết bị.

Bảng: Đặc tả use case UC-32 {#tab:uc32}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Kỹ thuật/bảo trì. Phụ: Trưởng/phó BQL, BQT khi bước duyệt nối tiếp được bật |
| Mô tả | Đề nghị tạo, sửa hoặc ngừng thiết bị chung; lập kế hoạch bảo trì theo chu kỳ với checklist và mục bắt buộc ảnh; kế hoạch có hiệu lực sau khi được duyệt |
| Tiền điều kiện | Kỹ thuật có quyền trong tòa; thiết bị của kế hoạch còn hiệu lực |
| Luồng chính | 1. Kỹ thuật mở mục bảo trì định kỳ và bấm lập kế hoạch bảo trì. 2. Kỹ thuật chọn thiết bị, chu kỳ, ngày hiệu lực, ca (tùy chọn), các mục checklist và mục bắt buộc ảnh. 3. Hệ thống tạo checklist và phiên bản kế hoạch ở trạng thái chờ, lập yêu cầu duyệt và ghi nhật ký. 4. Trưởng/phó BQL duyệt, người lập không tự duyệt. 5. Nếu bước BQT bật thì BQT duyệt bước hai. 6. Hệ thống đặt kế hoạch ở trạng thái đã duyệt; nếu đến hạn trong ngày thì sinh công việc và giao ngay |
| Luồng thay thế | Đề nghị thay đổi thiết bị: kỹ thuật gửi đề nghị tạo mới, sửa hoặc ngừng; Trưởng/phó BQL duyệt thì thay đổi được áp dụng, ngừng thiết bị chỉ đánh dấu không còn hoạt động và giữ dòng dữ liệu. Từ chối ở bất kỳ bước nào phải có lý do và kế hoạch chuyển sang bị từ chối |
| Ngoại lệ | Ngày hiệu lực đã qua, thiết bị đã ngừng, mã thiết bị trùng trong tòa, hoặc đề nghị đã được xử lý đều bị từ chối. Duyệt sau ngày hiệu lực thì không áp dụng, phải lập phiên bản mới |
| Hậu điều kiện | Kế hoạch đã duyệt có hiệu lực và sinh công việc theo chu kỳ, hoặc bị từ chối; checklist và kế hoạch đã lập không sửa trực tiếp; mọi bước ghi nhật ký |
| Quy trình nghiệp vụ | P-08 Bảo trì định kỳ và checklist [@fig:bp08] |
| Thiết kế tuần tự | [@fig:uc32-sq] |
| Yêu cầu liên quan | FR-MNT-01, FR-MNT-02, FR-MNT-06; BR-722, BR-723, BR-726 |

![Luồng hoạt động UC-32 lập kế hoạch bảo trì](../../diagrams/detail/png/uc-32-ad.png){#fig:uc32-ad}

![Nhánh đề nghị thay đổi thiết bị chung chờ duyệt](../../diagrams/detail/png/uc-32-ad-ex.png){#fig:uc32-ad-ex}

Kế hoạch và checklist đã lập không được sửa tại chỗ. Mọi thay đổi đi qua phiên bản mới, nên công việc đã sinh từ phiên bản cũ vẫn truy được về đúng nội dung từng thời điểm. Bước duyệt hai cấp chỉ áp dụng khi công tắc BQT được bật, và người lập không tự duyệt kế hoạch của mình. Quy tắc ngày hiệu lực chặn việc duyệt muộn làm kế hoạch có hiệu lực ngược về quá khứ.

#### UC-33: Thực hiện bảo trì, quét QR thiết bị, checklist và ảnh

Kỹ thuật thực hiện công việc bảo trì tại thiết bị: quét mã QR dán trên thiết bị để xác nhận đúng nơi, trả lời checklist kèm ảnh, và mỗi mục không đạt tạo một phản ánh liên kết. [@tab:uc33] tóm tắt đặc tả, [@fig:uc33-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-33 {#tab:uc33}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Kỹ thuật/bảo trì. Phụ: Bộ lập lịch (sinh công việc) |
| Mô tả | Mở checklist của công việc bảo trì sau khi quét QR thiết bị, trả lời từng mục, chụp ảnh và nộp; mục không đạt tạo phản ánh sửa chữa |
| Tiền điều kiện | Kỹ thuật được giao công việc đến hạn, đúng thiết bị và đúng ca; mã QR trên thiết bị còn hiệu lực |
| Luồng chính | 1. Kỹ thuật mở danh sách việc bảo trì của mình và chọn quét QR thiết bị. 2. Kỹ thuật quét bằng camera hoặc nhập chuỗi mã. 3. Hệ thống kiểm mã còn hiệu lực, đúng người được giao, đúng thiết bị và đúng ca. 4. Phiếu việc chuyển từ đã giao sang đang thực hiện, hệ thống ghi nhật ký quét. 5. Kỹ thuật điền đạt hoặc không đạt cho từng mục, chụp ảnh, gửi checklist. 6. Hệ thống kiểm trả lời đủ mục và đủ ảnh bắt buộc, lưu kết quả, mở một phản ánh liên kết cho mỗi mục không đạt và chuyển phiếu việc sang đã nộp |
| Luồng thay thế | Mã QR hỏng hoặc mờ: kỹ thuật chọn công việc, nhập mã thiết bị và chụp ảnh tại thiết bị; hệ thống gắn ảnh và đánh dấu ngoại lệ QR để người xác nhận xem sau (EX-722) |
| Ngoại lệ | Mã hết hiệu lực, không được giao việc, sai thiết bị hoặc sai ca thì bị từ chối và ghi nhật ký kèm lý do (EX-721). Thiếu mục trả lời hoặc thiếu ảnh bắt buộc thì không nộp được |
| Hậu điều kiện | Phiếu việc và công việc ở trạng thái đã nộp, có kết quả checklist và ảnh; phản ánh liên kết tồn tại cho từng mục không đạt; mọi bước ghi nhật ký |
| Quy trình nghiệp vụ | P-08 Bảo trì định kỳ và checklist [@fig:bp08] |
| Thiết kế tuần tự | [@fig:uc33-sq] |
| Yêu cầu liên quan | FR-MNT-03, FR-MNT-04, FR-MNT-08, FR-QR-01 đến FR-QR-03; BR-724, BR-725, EX-721, EX-722 |

![Luồng hoạt động UC-33 thực hiện bảo trì với QR thiết bị và checklist](../../diagrams/detail/png/uc-33-ad.png){#fig:uc33-ad}

Việc quét QR chứng minh người thực hiện có mặt đúng thiết bị, đúng ca. Khi mã hỏng thì hệ thống không dừng công việc mà cho một đường dự phòng bằng nhập mã tay kèm ảnh chụp tại chỗ, đồng thời đánh dấu ngoại lệ để Trưởng/phó BQL xem xét ở UC-34. Mỗi mục không đạt tự sinh một phản ánh liên kết nên hỏng hóc phát hiện khi bảo trì đi thẳng vào quy trình sửa chữa, không cần người nhập lại.

#### UC-34: Xác nhận kết quả và theo dõi bảo trì quá hạn

UC-34 là bước kiểm của BQL đối với công việc bảo trì đã nộp, đồng thời theo dõi tỷ lệ quá hạn. [@tab:uc34] tóm tắt đặc tả, [@fig:uc34-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-34 {#tab:uc34}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Trưởng/phó BQL. Phụ: Kỹ thuật/bảo trì, Bộ lập lịch |
| Mô tả | Xác nhận hoàn tất phiếu việc bảo trì đã nộp, ghi hồ sơ nhà thầu nếu có, và xem báo cáo tỷ lệ quá hạn theo khoảng ngày |
| Tiền điều kiện | Có phiếu việc ở trạng thái đã nộp trong phạm vi của Trưởng/phó BQL |
| Luồng chính | 1. Mỗi ngày bộ lập lịch đánh dấu quá hạn các công việc đã qua ngày hạn và cảnh báo BQL và kỹ thuật, ghi thời điểm quá hạn một lần. 2. Trưởng/phó BQL mở phiếu việc đã nộp, xem checklist, ảnh, phản ánh liên kết và ngoại lệ QR. 3. Nếu có nhà thầu thực hiện, nhập tên nhà thầu và đính biên bản. 4. Trưởng/phó BQL bấm xác nhận hoàn tất. 5. Hệ thống chuyển phiếu việc sang đã xác nhận, công việc sang hoàn thành, chấp nhận ngoại lệ QR nếu có và ghi nhật ký. 6. Trưởng/phó BQL xem báo cáo tỷ lệ quá hạn theo khoảng ngày |
| Luồng thay thế | Không có nhà thầu: bỏ qua bước ghi hồ sơ nhà thầu. Công việc đã quá hạn vẫn quét và nộp được |
| Ngoại lệ | Phiếu việc chưa nộp hoặc đã xác nhận thì không xác nhận được. Khoảng ngày của báo cáo không hợp lệ thì bị từ chối |
| Hậu điều kiện | Phiếu việc đã xác nhận, công việc hoàn thành; hồ sơ nhà thầu được lưu khi có; báo cáo trả tổng số việc đến hạn, số việc quá hạn, tỷ lệ và số theo trạng thái |
| Quy trình nghiệp vụ | P-08 Bảo trì định kỳ và checklist [@fig:bp08] |
| Thiết kế tuần tự | [@fig:uc34-sq] |
| Yêu cầu liên quan | FR-MNT-05, FR-MNT-07, FR-MNT-09; BR-721, BR-727, BR-728 |

![Luồng hoạt động UC-34 xác nhận bảo trì và theo dõi quá hạn](../../diagrams/detail/png/uc-34-ad.png){#fig:uc34-ad}

Cảnh báo quá hạn được ghi đúng một lần cho mỗi công việc, nên tỷ lệ quá hạn trong báo cáo phản ánh đúng thời điểm vượt hạn đầu tiên. Việc quá hạn không khóa công việc, kỹ thuật vẫn làm và nộp muộn được, vì mục tiêu là ghi nhận trung thực chứ không ép làm giả. Nhà thầu không có tài khoản, nên hồ sơ nhà thầu do BQL nhập và đính biên bản.

#### UC-35: Tạo và thu hồi QR khách, người giao hàng

Cư dân tạo mã QR có hạn, số lượt và cổng cho khách hoặc người giao hàng, và thu hồi khi không cần nữa. [@tab:uc35] tóm tắt đặc tả, [@fig:uc35-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-35 {#tab:uc35}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Cư dân (chủ hộ, người thuê, người ở cùng). Phụ: Khách hoặc người giao hàng |
| Mô tả | Tạo mã QR cho khách hoặc người giao hàng với hạn, số lượt và cổng; thu hồi trước hạn khi cần |
| Tiền điều kiện | Cư dân có quan hệ cư trú hiệu lực trên căn hộ; tính năng QR đang bật |
| Luồng chính | 1. Cư dân mở mục QR khách và người giao hàng, chọn loại, cổng, tên khách, hạn và số lượt, bấm tạo. 2. Hệ thống kiểm quan hệ cư trú, trạng thái bật của tính năng, tính hợp lệ của hạn, số lượt, cổng và số QR đang hiệu lực của căn. 3. Hệ thống khóa theo căn hộ, tạo mã chỉ lưu giá trị băm và ghi nhật ký. 4. Cư dân gửi mã hoặc ảnh QR cho khách; mã chỉ hiện một lần |
| Luồng thay thế | Thu hồi trước hạn: cư dân bấm thu hồi, hệ thống đánh dấu đã thu hồi và ghi nhật ký; Trưởng BQL thu hồi phải ghi lý do. Không thu hồi: mã tự vô hiệu khi hết hạn hoặc hết lượt. Cư dân chuyển đi: mã do người này tạo tự thu hồi khi quan hệ cư trú kết thúc |
| Ngoại lệ | Không có quan hệ cư trú hiệu lực thì không tìm thấy căn hộ. Tính năng QR tắt thì bị từ chối. Hạn hoặc số lượt vượt giới hạn, hoặc người giao hàng đặt hơn một lượt, thì không hợp lệ. Căn đã đủ năm QR đang hiệu lực thì không tạo thêm được |
| Hậu điều kiện | Có thêm một mã QR đang hiệu lực, hoặc mã đã thu hồi; mặc định hạn 24 giờ, khách hai lượt, người giao hàng một lượt (có thể cấu hình); mọi bước ghi nhật ký |
| Quy trình nghiệp vụ | P-10 Khách, người giao hàng, chuyển đồ và thi công [@fig:bp10] |
| Thiết kế tuần tự | [@fig:uc35-sq] |
| Yêu cầu liên quan | FR-QR-04, FR-QR-06; BR-741, BR-744, BR-745, BR-748 |

![Luồng hoạt động UC-35 tạo và thu hồi QR khách](../../diagrams/detail/png/uc-35-ad.png){#fig:uc35-ad}

Hệ thống chỉ lưu giá trị băm của mã, nên người có quyền đọc cơ sở dữ liệu cũng không dựng lại được mã dùng tại chốt, và mã chỉ hiện đúng một lần lúc tạo. Giới hạn năm QR cho mỗi căn được kiểm trong khi khóa theo căn hộ, vì vậy hai yêu cầu tạo đồng thời không cùng vượt giới hạn. Khi cư dân chuyển đi, các mã do người đó tạo tự thu hồi, tránh để mã còn hiệu lực sau khi quyền cư trú đã chấm dứt.

#### UC-36: Yêu cầu và duyệt chuyển đồ, thi công

Chuyển đồ và thi công là hoạt động ảnh hưởng đến cả tòa nên cần BQL duyệt trước khi có mã QR. [@tab:uc36] tóm tắt đặc tả, [@fig:uc36-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-36 {#tab:uc36}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Cư dân (chủ hộ, người thuê, người ở cùng). Phụ: Hành chính/CSKH, Trưởng/phó BQL |
| Mô tả | Cư dân gửi yêu cầu chuyển đồ hoặc thi công theo ngày, ca và cổng; BQL duyệt thì hệ thống cấp mã QR cho ngày, ca và cổng đó, từ chối thì ghi lý do |
| Tiền điều kiện | Tính năng QR bật; cư dân có quan hệ cư trú hiệu lực; ngày yêu cầu không ở quá khứ |
| Luồng chính | 1. Cư dân chọn loại, ngày, ca, cổng, nội dung và gửi yêu cầu. 2. Hệ thống lưu yêu cầu ở trạng thái chờ duyệt, chưa có mã QR, và ghi nhật ký. 3. Nhân viên BQL xem danh sách và bấm duyệt kèm cấp QR. 4. Trong cùng một giao dịch, hệ thống tạo mã QR theo ngày, ca, cổng với số lượt mặc định hai mươi và chuyển yêu cầu sang đã duyệt. 5. Cư dân mở lại trang, xem mã QR và mã nhập tay khi mã còn hiệu lực |
| Luồng thay thế | Từ chối: nhân viên BQL bấm từ chối và nhập lý do; hệ thống lưu lý do và cư dân xem trạng thái cùng lý do |
| Ngoại lệ | Tính năng QR tắt, không có quan hệ cư trú hoặc ngày không hợp lệ thì yêu cầu bị từ chối. Yêu cầu đã được xử lý hoặc đã hủy thì không duyệt lại được. Ca của ngày đã qua thì không cấp được mã |
| Hậu điều kiện | Yêu cầu ở trạng thái đã duyệt kèm mã QR, hoặc bị từ chối kèm lý do; phí và tiền cọc thi công không được tính trong hệ thống (BR-749a); mọi bước ghi nhật ký |
| Quy trình nghiệp vụ | P-10 Khách, người giao hàng, chuyển đồ và thi công [@fig:bp10] |
| Thiết kế tuần tự | [@fig:uc36-sq] |
| Yêu cầu liên quan | FR-QR-05; BR-744, BR-749a |

![Luồng hoạt động UC-36 yêu cầu và duyệt chuyển đồ, thi công](../../diagrams/detail/png/uc-36-ad.png){#fig:uc36-ad}

Mã QR chỉ được tạo sau khi BQL duyệt, và việc duyệt cùng việc tạo mã nằm trong một giao dịch nên không có trạng thái đã duyệt mà thiếu mã. Yêu cầu chưa được duyệt hoàn toàn chưa có QR, nên không ai vào được bằng một yêu cầu chờ. Phí và tiền cọc thi công nằm ngoài phạm vi: hệ thống chỉ cấp quyền ra vào, còn việc thu tiền xử lý ngoài hệ thống.

#### UC-37: Quét và xác nhận tại chốt, nhập bù

UC-37 là điểm nhạy cảm nhất của lớp QR vì hai bảo vệ có thể quét cùng một mã gần như đồng thời. Yêu cầu quy định việc kiểm tra và giảm lượt diễn ra ở máy chủ, không dựa vào thiết bị của bảo vệ. [@tab:uc37] tóm tắt đặc tả, [@fig:uc37-ad] vẽ luồng quét và [@fig:uc37-ad-ex] vẽ luồng nhập bù khi mất mạng.

Bảng: Đặc tả use case UC-37 {#tab:uc37}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Bảo vệ. Phụ: người mang mã QR |
| Mô tả | Quét hoặc nhập mã QR tại chốt, xem kết quả kiểm tra, quyết định cho vào, từ chối hoặc ghi nhận chiều ra; nhập bù các lượt ghi sổ giấy khi mất mạng |
| Tiền điều kiện | Bảo vệ có quyền quét tại tòa, cổng đang hoạt động, QR còn bật |
| Luồng chính | 1. Bảo vệ chọn cổng và chiều vào hoặc ra, quét hoặc nhập mã. 2. Máy chủ kiểm tra mã nhưng chưa ghi hay trừ lượt, trả lý do, tên khách và căn. 3. Bảo vệ đối chiếu rồi bấm cho vào. 4. Máy chủ kiểm lại còn hạn, còn lượt, đúng cổng, chưa thu hồi, rồi trừ một lượt bằng một thao tác có điều kiện và ghi nhật ký |
| Luồng thay thế | Chiều ra chỉ ghi nhận, không trừ lượt, không chặn. Bảo vệ từ chối bắt buộc nhập lý do. Mất mạng thì nhập bù có đánh dấu "nhập bù" |
| Ngoại lệ | Mã hết hạn, hết lượt, sai cổng, đã thu hồi hoặc không tồn tại bị từ chối và ghi nhật ký. Hai bảo vệ cùng quét lượt cuối thì chỉ một người thành công (EX-741, EX-742) |
| Hậu điều kiện | Nhật ký ra vào có kết quả cho vào, từ chối hoặc ghi nhận ra; hệ thống không mở cửa, barrier hay thang máy |
| Quy trình nghiệp vụ | P-10 Khách, người giao hàng, chuyển đồ và thi công [@fig:bp10] |
| Thiết kế tuần tự | [@fig:uc37-sq] |
| Yêu cầu liên quan | FR-QR-07 đến FR-QR-11; BR-741, BR-742, BR-746 |

![Luồng hoạt động UC-37 quét và xác nhận tại chốt](../../diagrams/detail/png/uc-37-ad.png){#fig:uc37-ad}

![Luồng nhập bù tại chốt khi mất mạng](../../diagrams/detail/png/uc-37-ad-ex.png){#fig:uc37-ad-ex}

Việc tách hai bước kiểm tra và quyết định cho bảo vệ thời gian đối chiếu khách với tên và căn trước khi lượt bị tiêu hao. Lượt chỉ bị trừ ở bước quyết định, trong một câu lệnh có điều kiện nên hai chốt cùng lượt cuối không thể cùng thành công. Hệ thống dừng ở việc ghi nhận và hiển thị kết quả, còn việc mở cổng vẫn do con người hoặc thiết bị ngoài hệ thống thực hiện. Nhánh nhập bù chỉ ghi lại bản ghi đã xảy ra: bản ghi mang dấu nhập bù, giữ cả thời điểm thực tế lẫn thời điểm nhập, không trừ lượt và không xét lại mã. Thời điểm nhập bù không được ở tương lai và không cũ quá 72 giờ.

### Nhóm G6: Thông báo và tiện ích

Nhóm G6 gồm hai mảng. UC-38 và UC-39 xử lý thông báo từ lúc soạn đến khi cư dân đọc, UC-40 đến UC-42 xử lý danh mục tiện ích chung và việc đặt chỗ. Hệ thống không tính phí tiện ích và không chặn đặt chỗ vì nợ phí.

#### UC-38: Soạn, duyệt, phát thông báo theo phạm vi

UC-38 đưa thông báo của BQL đến đúng nhóm người nhận theo dự án, tòa, tầng hoặc căn hộ. Thông báo chung cần duyệt, thông báo khẩn, phí và điều chỉnh không cần. [@tab:uc38] tóm tắt đặc tả, [@fig:uc38-ad] vẽ luồng soạn và phát hành, [@fig:uc38-ad-gui] vẽ luồng gửi kênh ngoài và [@fig:uc38-ad-dinhchinh] vẽ luồng thu hồi hoặc đính chính.

Bảng: Đặc tả use case UC-38 {#tab:uc38}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Hành chính/CSKH. Phụ: Trưởng/phó BQL, kênh gửi ngoài |
| Mô tả | Soạn thông báo với phạm vi nhận và hiệu lực; duyệt nếu là thông báo chung; phát hành và gửi qua ứng dụng cùng kênh ngoài; thu hồi hoặc đính chính khi cần |
| Tiền điều kiện | Người soạn có quyền trong phạm vi tòa được phân công |
| Luồng chính | 1. Người soạn nhập tiêu đề, nội dung, loại, phạm vi, hiệu lực và tệp đính kèm. 2. Hệ thống kiểm tính hợp lệ và phạm vi. 3. Thông báo chung được lưu ở trạng thái chờ duyệt, Trưởng/phó BQL khác người soạn duyệt. 4. Người soạn bấm phát hành. 5. Hệ thống chụp danh sách người nhận theo quan hệ cư trú đang hiệu lực, chuyển thông báo sang đã phát hành, tạo bản ghi gửi trong ứng dụng và bản ghi gửi kênh ngoài đang chờ, ghi nhật ký. 6. Hệ thống xếp việc gửi kênh ngoài cho bộ lập lịch |
| Luồng thay thế | Loại khẩn, phí hoặc điều chỉnh: lưu ở dạng nháp, không cần duyệt. Từ chối: người duyệt nhập lý do, thông báo chuyển sang rút lại. Thu hồi: người soạn chọn thu hồi kèm lý do, bản gốc chuyển sang rút lại. Đính chính: tạo thông báo loại đính chính trỏ về bản gốc, gửi đúng danh sách người đã nhận bản gốc (EX-732). Người nhận không dùng ứng dụng: nhân viên dán bản giấy tại sảnh và bấm đã dán |
| Ngoại lệ | Thiếu tiêu đề hoặc nội dung, hoặc hiệu lực kết thúc trước khi bắt đầu thì bị từ chối theo từng trường. Phạm vi ngoài tòa được phân công bị từ chối. Người duyệt trùng người soạn bị từ chối. Thông báo chung chưa duyệt, đã phát hành hoặc đã hết hiệu lực thì không phát hành được. Gửi kênh ngoài lỗi thì đánh dấu thất bại kèm mã lỗi và thử lại (EX-733) |
| Hậu điều kiện | Thông báo ở trạng thái đã phát hành, rút lại hoặc hết hiệu lực; danh sách người nhận được chốt tại thời điểm phát hành (EX-734); mọi bước ghi nhật ký |
| Quy trình nghiệp vụ | P-09 Thông báo theo phạm vi [@fig:bp09] |
| Thiết kế tuần tự | [@fig:uc38-sq] |
| Yêu cầu liên quan | FR-NTF-01, FR-NTF-02, FR-NTF-04, FR-NTF-05, FR-NTF-08; BR-731, BR-733, BR-734, BR-735, BR-738, EX-732, EX-733, EX-734 |

![Luồng hoạt động UC-38 soạn, duyệt và phát hành thông báo](../../diagrams/detail/png/uc-38-ad.png){#fig:uc38-ad}

![Luồng gửi thông báo qua kênh ngoài và thử lại](../../diagrams/detail/png/uc-38-ad-gui.png){#fig:uc38-ad-gui}

![Luồng thu hồi và đính chính thông báo đã phát hành](../../diagrams/detail/png/uc-38-ad-dinhchinh.png){#fig:uc38-ad-dinhchinh}

Danh sách người nhận được chụp tại thời điểm phát hành, nên cư dân dọn đến sau đó không nhận thông báo cũ, còn người đã chuyển đi vẫn còn dấu vết nhận. Gửi kênh ngoài chạy ở nền: bản ghi lỗi được thử lại tối đa năm lần với giãn cách một, năm, ba mươi rồi một trăm hai mươi phút, và việc gửi bị bỏ qua nếu thông báo đã rút lại hoặc hết hạn. Đính chính chỉ gửi cho đúng những người đã nhận bản gốc, để thông tin sai không nằm lại ở nơi nào khác.

#### UC-39: Nhận, đọc thông báo và theo dõi chưa đọc

UC-39 gồm hai phía: cư dân nhận và đọc thông báo, nhân viên hành chính theo dõi ai chưa đọc để nhắc ngoài hệ thống. [@tab:uc39] tóm tắt đặc tả, [@fig:uc39-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-39 {#tab:uc39}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Cư dân (chủ hộ, người thuê, người ở cùng). Phụ: Hành chính/CSKH |
| Mô tả | Cư dân xem số thông báo chưa đọc, mở danh sách và đọc từng thông báo; nhân viên xem trạng thái gửi, nhận, đọc theo từng người |
| Tiền điều kiện | Thông báo đã phát hành và cư dân nằm trong danh sách người nhận |
| Luồng chính | 1. Cư dân mở trang chủ, hệ thống đếm thông báo chưa đọc còn hiệu lực và đánh dấu đã giao. 2. Cư dân mở danh sách thông báo của mình, hệ thống trả các thông báo đã giao cho đúng người, đang hoặc từng hiệu lực. 3. Cư dân mở một thông báo. 4. Nếu chưa đọc, hệ thống đánh dấu đã đọc, lưu thời điểm đọc và ghi nhật ký. 5. Nhân viên mở trạng thái gửi, nhận, đọc, lọc theo chưa đọc và xem từng người nhận theo kênh kèm mã căn hộ và tổng số. 6. Nhân viên nhắc ngoài hệ thống hoặc dán bản giấy tại sảnh |
| Luồng thay thế | Danh sách rỗng: cư dân không có thông báo nào để mở. Thông báo đã đọc: giữ nguyên thời điểm đọc lần đầu |
| Ngoại lệ | Người không phải người nhận mở thông báo thì nhận kết quả không tìm thấy. Người nhận không dùng ứng dụng được nhắc ngoài hệ thống (EX-731) |
| Hậu điều kiện | Dòng thông báo trong ứng dụng ở trạng thái đã đọc cùng thời điểm đọc đầu tiên; số chưa đọc được cập nhật |
| Quy trình nghiệp vụ | P-09 Thông báo theo phạm vi [@fig:bp09] |
| Thiết kế tuần tự | [@fig:uc39-sq] |
| Yêu cầu liên quan | FR-NTF-03, FR-NTF-06, FR-NTF-07; BR-732, BR-734, BR-736, EX-731 |

![Luồng hoạt động UC-39 nhận, đọc thông báo và theo dõi chưa đọc](../../diagrams/detail/png/uc-39-ad.png){#fig:uc39-ad}

Thời điểm đọc đầu tiên được giữ nguyên khi cư dân mở lại thông báo, nên số liệu đã đọc phản ánh đúng lúc cư dân biết thông tin. Danh sách theo dõi hiển thị theo từng người nhận kèm căn hộ, giúp nhân viên biết chính xác ai cần nhắc. Người không thuộc danh sách nhận chỉ nhận lại kết quả không tìm thấy, để không lộ việc thông báo có tồn tại.

#### UC-40: Quản lý danh mục tiện ích và đóng bảo trì

UC-40 cho phép khai báo tiện ích chung và các quy tắc đặt chỗ có ngày hiệu lực, đồng thời đóng tiện ích để bảo trì. [@tab:uc40] tóm tắt đặc tả, [@fig:uc40-ad] vẽ luồng cấu hình và [@fig:uc40-ad-dong] vẽ luồng đóng, mở lại.

Bảng: Đặc tả use case UC-40 {#tab:uc40}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Quản trị hệ thống. Phụ: Hành chính/CSKH; Trưởng/phó BQL khi đóng bảo trì |
| Mô tả | Tạo tiện ích, thêm phiên bản quy tắc đặt chỗ, và đóng hoặc mở lại tiện ích để bảo trì |
| Tiền điều kiện | Người dùng có quyền cấu hình tiện ích; khi đóng bảo trì thì có quyền đóng bảo trì trong phạm vi của tiện ích |
| Luồng chính | 1. Quản trị mở cấu hình tiện ích. 2. Nếu tiện ích chưa có, nhập tên và phạm vi (dự án hoặc tòa), hệ thống tạo tiện ích ở trạng thái mở và ghi nhật ký. 3. Quản trị nhập phiên bản cấu hình: ngày hiệu lực, chế độ đặt (theo khung giờ, theo sức chứa hoặc không cần đặt), giờ mở, độ dài khung, sức chứa, hạn mức, khoảng đệm, yêu cầu duyệt, hạn hủy và ngưỡng vắng mặt. 4. Hệ thống kiểm tính hợp lệ và thêm phiên bản mới mà không sửa bản cũ, ghi nhật ký |
| Luồng thay thế | Đóng bảo trì: người có quyền chọn tiện ích, nhập lý do và đóng; hệ thống hủy mọi lượt đặt tương lai đang chờ hoặc đã xác nhận, trả chỗ và hạn mức, gửi thông báo cho từng căn bị ảnh hưởng và ghi số lượt đã hủy (EX-793). Mở lại: hệ thống đặt trạng thái mở và ghi nhật ký |
| Ngoại lệ | Tên tiện ích trùng, ngày hiệu lực ở quá khứ, thiếu giờ mở, giờ đóng trước giờ mở, khung dài hơn giờ mở, chế độ sức chứa thiếu sức chứa hoặc hạn mức thiếu cặp giá trị thì bị từ chối. Đã có phiên bản cùng ngày hiệu lực thì không thêm được. Thiếu quyền trong phạm vi thì bị từ chối |
| Hậu điều kiện | Tiện ích có thêm phiên bản quy tắc mới, hoặc đã đóng bảo trì với các lượt tương lai bị hủy, hoặc đã mở lại; hệ thống không điều khiển khóa vật lý tại tiện ích (FR-AMN-09) |
| Quy trình nghiệp vụ | P-16 Đặt tiện ích chung [@fig:bp16] |
| Thiết kế tuần tự | [@fig:uc40-sq] |
| Yêu cầu liên quan | FR-AMN-01, FR-AMN-08, FR-AMN-09; BR-791, BR-792, BR-799, EX-793, EX-794 |

![Luồng hoạt động UC-40 khai báo tiện ích và quy tắc đặt chỗ](../../diagrams/detail/png/uc-40-ad.png){#fig:uc40-ad}

![Luồng đóng bảo trì và mở lại tiện ích](../../diagrams/detail/png/uc-40-ad-dong.png){#fig:uc40-ad-dong}

Quy tắc đặt chỗ được lưu thành các phiên bản nối tiếp theo ngày hiệu lực, nên một lượt đã đặt giữ nguyên quy tắc lúc đặt còn lượt mới dùng phiên bản hiệu lực theo ngày sử dụng. Việc đóng bảo trì có hệ quả dây chuyền được xử lý trong cùng một thao tác: các lượt tương lai bị hủy, chỗ và hạn mức được trả, và từng căn bị ảnh hưởng nhận thông báo. Hệ thống không cố điều khiển thiết bị khóa tại tiện ích, việc đóng cửa thực tế do con người thực hiện.

#### UC-41: Đặt và hủy tiện ích

Cư dân đặt khung giờ cho tiện ích chung hoặc hủy lượt đã đặt. Máy chủ kiểm giờ mở, sức chứa, hạn mức và trùng lịch trước khi xác nhận. [@tab:uc41] tóm tắt đặc tả, [@fig:uc41-ad] vẽ luồng đặt và [@fig:uc41-ad-huy] vẽ luồng hủy.

Bảng: Đặc tả use case UC-41 {#tab:uc41}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Cư dân (chủ hộ, người thuê, người ở cùng) |
| Mô tả | Đặt khung giờ tiện ích cho căn hộ kèm số khách đi cùng; hủy lượt đặt trong hạn hủy |
| Tiền điều kiện | Tiện ích đang mở và có quy tắc đặt chỗ hiệu lực; cư dân có quan hệ cư trú hiệu lực |
| Luồng chính | 1. Cư dân chọn tiện ích, ngày, khung giờ và số khách đi cùng. 2. Hệ thống kiểm tiện ích đang mở, khung giờ hợp lệ trong giờ mở và đúng lưới khung, rồi xác định quan hệ cư trú. 3. Hệ thống khóa hạn mức theo căn hộ và kiểm hạn mức tuần hoặc tháng. 4. Hệ thống kiểm còn chỗ và không trùng khung giờ. 5. Hệ thống lưu lượt đặt ở trạng thái chờ duyệt nếu tiện ích yêu cầu duyệt, ngược lại ở trạng thái đã xác nhận, và ghi nhật ký. 6. Cư dân xem lượt đặt và trạng thái |
| Luồng thay thế | Hủy: cư dân chọn lượt của mình và bấm hủy trước hạn hủy; hệ thống chuyển lượt sang đã hủy, trả chỗ và hạn mức, ghi nhật ký. Căn còn nợ phí: hệ thống chỉ cảnh báo Trưởng/phó BQL và vẫn cho đặt (EX-795) |
| Ngoại lệ | Tiện ích đóng bảo trì, giờ đã qua, ngoài giờ mở, lệch lưới khung, không có cấu hình hoặc tiện ích không cần đặt đều bị từ chối. Cư dân có nhiều quan hệ cư trú mà chưa chọn bị yêu cầu chọn. Hết hạn mức bị từ chối (EX-791). Hết chỗ hoặc trùng khung giờ bị từ chối (EX-792). Hủy khi quá hạn hủy, hủy lượt không phải của mình hoặc lượt không còn ở trạng thái chờ hay đã xác nhận đều không thực hiện được |
| Hậu điều kiện | Có thêm một lượt đặt ở trạng thái chờ duyệt hoặc đã xác nhận, hoặc lượt được hủy và chỗ, hạn mức được trả; mọi bước ghi nhật ký |
| Quy trình nghiệp vụ | P-16 Đặt tiện ích chung [@fig:bp16] |
| Thiết kế tuần tự | [@fig:uc41-sq] |
| Yêu cầu liên quan | FR-AMN-02 đến FR-AMN-07; BR-793 đến BR-798, EX-791, EX-792, EX-795, EX-796 |

![Luồng hoạt động UC-41 đặt tiện ích](../../diagrams/detail/png/uc-41-ad.png){#fig:uc41-ad}

![Luồng hủy lượt đặt tiện ích](../../diagrams/detail/png/uc-41-ad-huy.png){#fig:uc41-ad-huy}

Hạn mức tuần hoặc tháng được kiểm sau khi khóa theo căn hộ, nên hai thành viên cùng căn đặt đồng thời vẫn không vượt hạn mức. Khi căn còn nợ phí, hệ thống cảnh báo Trưởng/phó BQL nhưng không chặn đặt, vì phạm vi đề tài không dùng quyền đặt chỗ làm công cụ ép thanh toán. Lượt đặt giữ quy tắc cũ khi cấu hình đổi sau đó.

#### UC-42: Duyệt lượt đặt tiện ích

Với tiện ích được cấu hình cần duyệt, nhân viên hành chính duyệt hoặc từ chối lượt đặt, rồi ghi nhận vắng mặt sau giờ sử dụng. [@tab:uc42] tóm tắt đặc tả, [@fig:uc42-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-42 {#tab:uc42}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Hành chính/CSKH. Phụ: Bộ lập lịch |
| Mô tả | Duyệt hoặc từ chối lượt đặt đang chờ; hoàn tất hoặc hủy lượt theo giờ; đánh dấu khách vắng mặt |
| Tiền điều kiện | Có lượt đặt ở trạng thái chờ duyệt của tiện ích cấu hình cần duyệt |
| Luồng chính | 1. Nhân viên mở mục quản lý đặt tiện ích và xem các lượt chờ duyệt. 2. Nhân viên chọn một lượt và bấm duyệt. 3. Hệ thống kiểm lượt còn ở trạng thái chờ, chuyển sang đã xác nhận và ghi nhật ký. 4. Mỗi giờ bộ lập lịch chuyển lượt đã xác nhận đã hết giờ sang hoàn tất. 5. Sau giờ sử dụng, nếu khách không đến, nhân viên đánh dấu vắng mặt và hệ thống ghi nhật ký |
| Luồng thay thế | Từ chối: lượt chuyển sang bị từ chối, trả chỗ và hạn mức, ghi nhật ký. Lượt chờ duyệt đã tới giờ mà chưa được duyệt: bộ lập lịch chuyển sang đã hủy với lý do chưa được duyệt và trả hạn mức. Khách đã đến: không đánh dấu |
| Ngoại lệ | Lượt không còn ở trạng thái chờ thì không duyệt hay từ chối được. Đánh dấu vắng mặt trước giờ hoặc trên lượt không ở trạng thái đã xác nhận hay hoàn tất bị từ chối |
| Hậu điều kiện | Lượt ở trạng thái đã xác nhận, bị từ chối, đã hủy, hoàn tất hoặc vắng mặt; khi số lần vắng mặt của căn đạt ngưỡng trong quý (mặc định ba), hệ thống nhắc nhân viên hành chính mà không khóa quyền đặt |
| Quy trình nghiệp vụ | P-16 Đặt tiện ích chung [@fig:bp16] |
| Thiết kế tuần tự | [@fig:uc42-sq] |
| Yêu cầu liên quan | FR-AMN-03; BR-793 |

![Luồng hoạt động UC-42 duyệt lượt đặt tiện ích](../../diagrams/detail/png/uc-42-ad.png){#fig:uc42-ad}

Trạng thái của lượt đặt thay đổi nhờ cả nhân viên lẫn bộ lập lịch, nên mọi chuyển trạng thái đều kiểm lại trạng thái hiện tại để hai bên không ghi đè nhau. Lượt chờ duyệt không bị bỏ quên vì đến giờ sử dụng mà chưa được duyệt thì tự hủy và trả hạn mức. Vắng mặt nhiều lần chỉ sinh nhắc nhở cho nhân viên, còn việc xử lý do con người quyết định, hệ thống không tự khóa quyền đặt của căn hộ.

### Nhóm G7: AI và OCR

Nhóm G7 gồm các tính năng dùng mô hình cục bộ, mặc định tắt theo cờ và dừng được bằng công tắc dừng AI toàn hệ thống. Mọi kết quả chỉ là gợi ý và người dùng quyết định cuối cùng. Hệ thống không gửi dữ liệu cư dân hay ảnh ra dịch vụ ngoài.

#### UC-43: Nhận gợi ý phân loại phản ánh

Khi điều phối viên tiếp nhận phản ánh ở UC-27, hệ thống có thể gợi ý nhóm sự cố, mức ưu tiên và đội xử lý. [@tab:uc43] tóm tắt đặc tả, [@fig:uc43-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-43 {#tab:uc43}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Điều phối viên phản ánh |
| Mô tả | Hiển thị gợi ý phân loại từ mô hình cục bộ kèm độ tin cậy; điều phối viên tự chọn và lưu phân loại, quyết định của người được ghi cạnh gợi ý |
| Tiền điều kiện | Điều phối viên có quyền tiếp nhận phản ánh đang xem |
| Luồng chính | 1. Điều phối viên mở phản ánh, khung tiếp nhận và phân loại. 2. Hệ thống kiểm quyền và loại phản ánh. 3. Với phản ánh thường, nếu công tắc dừng AI tắt, cờ tính năng bật và mô hình cục bộ trả lời hợp lệ, hệ thống lưu gợi ý gồm nhóm, ưu tiên, độ tin cậy và phiên bản mô hình. 4. Nếu độ tin cậy đạt ngưỡng, hệ thống hiện nhóm, ưu tiên và đội gợi ý. 5. Điều phối viên tự chọn phạm vi, ưu tiên, nhóm (có thể lấy từ gợi ý) và lưu. 6. Hệ thống cập nhật phản ánh và, nếu có gợi ý, lưu quyết định của người cạnh gợi ý |
| Luồng thay thế | Cờ tính năng tắt, mô hình lỗi, quá thời gian hoặc trả đầu ra sai: hệ thống dùng phân loại theo từ khóa làm chuẩn dự phòng (EX-753). Câu chữ có dấu hiệu khẩn: hệ thống gửi cảnh báo nhưng không tự đổi mức ưu tiên |
| Ngoại lệ | Phản ánh khẩn hoặc thuộc sự cố: hệ thống không gọi AI. Công tắc dừng AI đang bật: yêu cầu bị từ chối và ghi nhật ký. Độ tin cậy dưới ngưỡng: hệ thống không hiện gợi ý |
| Hậu điều kiện | Phản ánh được phân loại bởi người; gợi ý và quyết định của người được lưu để đối chiếu; luồng không bị chặn khi AI không dùng được |
| Quy trình nghiệp vụ | P-11 Phân loại phản ánh bằng AI [@fig:bp11] |
| Thiết kế tuần tự | [@fig:uc43-sq] |
| Yêu cầu liên quan | FR-AI-01 đến FR-AI-06; BR-751 đến BR-756, EX-751, EX-752, EX-753 |

![Luồng hoạt động UC-43 gợi ý phân loại phản ánh](../../diagrams/detail/png/uc-43-ad.png){#fig:uc43-ad}

Phân loại bằng từ khóa luôn sẵn sàng làm phương án dự phòng, nên điều phối viên không bao giờ mất chức năng phân loại khi AI tắt hoặc lỗi. Phản ánh khẩn không đi qua AI vì độ trễ và sai số của mô hình không chấp nhận được ở mức khẩn. Gợi ý dưới ngưỡng tin cậy bị ẩn thay vì hiện kèm cảnh báo, để điều phối viên không bị dẫn dắt bởi kết quả yếu. Việc lưu cả gợi ý lẫn quyết định của người cho phép đo sau này tỷ lệ gợi ý được chấp nhận.

#### UC-44: Hỏi đáp nội quy có trích dẫn

Cư dân hỏi về nội quy chung, hệ thống chỉ trả lời bằng đoạn trích nguyên văn từ tài liệu đã duyệt, còn hiệu lực và thuộc tòa cư dân đang ở. [@tab:uc44] tóm tắt đặc tả, [@fig:uc44-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-44 {#tab:uc44}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Cư dân (chủ hộ, người thuê, người ở cùng) |
| Mô tả | Trả lời câu hỏi về nội quy bằng đoạn trích nguyên văn kèm mã, mục và phiên bản của tài liệu; từ chối khi thiếu căn cứ hoặc ngoài phạm vi |
| Tiền điều kiện | Cư dân có quyền hỏi đáp; cờ tính năng và AI cục bộ đang bật; công tắc dừng AI tắt |
| Luồng chính | 1. Cư dân mở trang hỏi đáp và nhập câu hỏi. 2. Hệ thống kiểm quyền hỏi. 3. Hệ thống kiểm câu hỏi thuộc nội quy chung, không phải pháp lý, căn hộ, công nợ hay dữ liệu cá nhân. 4. Hệ thống truy hồi tài liệu đã duyệt, còn hiệu lực theo tòa đang cư trú. 5. Hệ thống kiểm lại quyền và nguồn còn hiển thị được. 6. Hệ thống trả nguyên văn đoạn trích cùng mã, mục và phiên bản. 7. Cư dân đọc câu trả lời có trích dẫn |
| Luồng thay thế | Cờ tính năng hoặc AI cục bộ tắt: hệ thống từ chối vì tính năng đang tắt. Công tắc dừng AI bật: cư dân thấy thông báo trợ lý tạm dừng |
| Ngoại lệ | Câu hỏi về pháp lý, căn hộ, công nợ hoặc dữ liệu cá nhân bị chặn và ghi nhật ký. Không đoạn nào đủ từ khớp thì từ chối vì thiếu căn cứ (EX-762). Mô hình quá thời gian hoặc lỗi thì từ chối vì chưa sẵn sàng. Nguồn đã đổi giữa chừng thì từ chối. Mọi lời từ chối kèm hướng dẫn liên hệ BQL |
| Hậu điều kiện | Cư dân nhận câu trả lời có trích dẫn hoặc lời từ chối kèm hướng dẫn; các lần từ chối được ghi nhật ký; hệ thống không lưu hay gửi dữ liệu cá nhân ra ngoài |
| Quy trình nghiệp vụ | P-12 Hỏi đáp nội quy có trích dẫn [@fig:bp12] |
| Thiết kế tuần tự | [@fig:uc44-sq] |
| Yêu cầu liên quan | FR-AI-07, FR-AI-08, FR-AI-09, FR-AI-11; BR-761 đến BR-765, EX-761, EX-762, EX-763 |

![Luồng hoạt động UC-44 hỏi đáp nội quy có trích dẫn](../../diagrams/detail/png/uc-44-ad.png){#fig:uc44-ad}

Hệ thống trả nguyên văn đoạn trích thay vì để mô hình tự diễn đạt, nên câu trả lời không thể mâu thuẫn với nội quy. Luồng có nhiều lớp từ chối nối tiếp: chặn theo chủ đề trước khi truy hồi, từ chối khi không đủ căn cứ, và kiểm lại quyền ngay trước khi trả lời. Mọi lời từ chối đều kèm hướng dẫn liên hệ BQL, để cư dân luôn có đường đi tiếp.

#### UC-45: Quản lý tài liệu nội quy và FAQ

UC-45 quản lý nguồn tri thức mà UC-44 truy hồi: tài liệu được soạn thành phiên bản và chỉ có hiệu lực sau khi được duyệt. [@tab:uc45] tóm tắt đặc tả, [@fig:uc45-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-45 {#tab:uc45}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Hành chính/CSKH. Phụ: Trưởng/phó BQL |
| Mô tả | Soạn tài liệu nội quy hoặc phiên bản mới với ngày hiệu lực và ngày hết; Trưởng/phó BQL duyệt để phiên bản được dùng cho hỏi đáp |
| Tiền điều kiện | Người soạn có quyền quản lý tài liệu trong phạm vi tòa |
| Luồng chính | 1. Nhân viên mở trang quản lý tài liệu và soạn tài liệu hoặc phiên bản mới gồm nội dung, ngày hiệu lực và ngày hết. 2. Hệ thống kiểm quyền, kiểm nội dung không rỗng và ngày hợp lệ, kiểm tính nhất quán với tài liệu cũ. 3. Hệ thống lưu phiên bản nháp, lập yêu cầu duyệt cho Trưởng/phó BQL và ghi nhật ký. 4. Trưởng/phó BQL khác người soạn xem phiên bản nháp và bấm duyệt. 5. Hệ thống đặt phiên bản ở trạng thái đã duyệt, nội dung bất biến, và ghi nhật ký |
| Luồng thay thế | Muốn thay nội dung đã duyệt: soạn phiên bản mới, không có thao tác từ chối hay gỡ phiên bản |
| Ngoại lệ | Thiếu quyền thì bị từ chối. Nội dung rỗng hoặc ngày hết trước ngày hiệu lực thì không lưu được. Đổi mã, tiêu đề hoặc phạm vi của tài liệu cũ, hoặc trùng mã thì xung đột. Người duyệt trùng người soạn bị từ chối. Phiên bản không còn là nháp hoặc đã quá ngày hết thì không duyệt được |
| Hậu điều kiện | Phiên bản đã duyệt có nội dung bất biến và đủ điều kiện để UC-44 truy hồi; mọi bước ghi nhật ký |
| Quy trình nghiệp vụ | P-12 Hỏi đáp nội quy có trích dẫn [@fig:bp12] |
| Thiết kế tuần tự | [@fig:uc45-sq] |
| Yêu cầu liên quan | FR-AI-10; BR-764 |

![Luồng hoạt động UC-45 quản lý tài liệu nội quy và FAQ](../../diagrams/detail/png/uc-45-ad.png){#fig:uc45-ad}

Phiên bản đã duyệt bất biến, nên một câu trả lời ở UC-44 luôn truy được về đúng nội dung tại thời điểm đó. Vì không có thao tác gỡ, việc đính chính nội quy đi qua một phiên bản mới với ngày hiệu lực mới. Người soạn không tự duyệt tài liệu của mình, để nguồn tri thức của trợ lý luôn qua hai người.

#### UC-46: Xem và đóng cờ bất thường chỉ số nước

Hệ thống đánh dấu các chỉ số nước đáng ngờ để kỹ thuật kiểm tra hiện trường rồi đóng cờ kèm kết luận. [@tab:uc46] tóm tắt đặc tả, [@fig:uc46-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-46 {#tab:uc46}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Kỹ thuật/bảo trì. Phụ: Kế toán, Trưởng/phó BQL, BQT (xem tổng hợp) |
| Mô tả | Xem danh sách cờ bất thường đang mở trong tòa được cấp, xác minh hiện trường và đóng cờ với kết luận đúng, sai hoặc không rõ |
| Tiền điều kiện | Người dùng có quyền đọc cờ hoặc quyền xem tổng hợp; cờ được phát hiện bằng quy tắc cứng kết hợp thống kê trên lịch sử tiêu thụ |
| Luồng chính | 1. Kỹ thuật mở trang bất thường và lọc cờ đang mở. 2. Hệ thống kiểm quyền và trả cờ chi tiết trong tòa được cấp, gắn nhãn cần kiểm tra. 3. Kỹ thuật xác minh hiện trường, việc này diễn ra ngoài hệ thống. 4. Kỹ thuật đóng cờ và chọn kết luận đúng, sai hoặc không rõ. 5. Hệ thống lưu trạng thái đóng, kết luận, người đóng và ghi nhật ký |
| Luồng thay thế | Người chỉ có quyền xem tổng hợp (BQT): hệ thống trả quy tắc và trạng thái theo tòa, ẩn căn hộ và chỉ số |
| Ngoại lệ | Người dùng không có quyền đọc cờ lẫn quyền tổng hợp bị từ chối. Đóng cờ khi thiếu quyền đóng hoặc ngoài tòa được cấp bị từ chối hoặc không tìm thấy. Cờ đã đóng thì không đóng lại được |
| Hậu điều kiện | Cờ ở trạng thái đóng kèm kết luận và người đóng; dữ liệu kết luận dùng để đánh giá chất lượng phát hiện sau này; mọi bước ghi nhật ký |
| Quy trình nghiệp vụ | P-13 Phát hiện bất thường chỉ số nước [@fig:bp13] |
| Thiết kế tuần tự | [@fig:uc46-sq] |
| Yêu cầu liên quan | FR-AI-12 đến FR-AI-15; BR-771 đến BR-775, EX-771, EX-772, EX-773 |

![Luồng hoạt động UC-46 xem và đóng cờ bất thường chỉ số nước](../../diagrams/detail/png/uc-46-ad.png){#fig:uc46-ad}

Cờ mang nhãn cần kiểm tra chứ không kết luận có gian lận hay rò rỉ, vì quyết định phải dựa trên xác minh hiện trường của người. Quyền xem được tách thành hai mức: chi tiết cho kỹ thuật, và tổng hợp ẩn căn hộ cùng chỉ số cho BQT, để giám sát không làm lộ dữ liệu từng căn. Kết luận đóng cờ trở thành dữ liệu đối chiếu giúp BQL cân chỉnh quy tắc.

#### UC-47: Đọc chỉ số từ ảnh bằng OCR, người xác nhận

Khi nhập chỉ số nước, kỹ thuật có thể dùng OCR để điền sẵn số từ ảnh, nhưng người nhập vẫn xác nhận số cuối cùng. [@tab:uc47] tóm tắt đặc tả, [@fig:uc47-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-47 {#tab:uc47}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Kỹ thuật/bảo trì |
| Mô tả | Chụp hoặc tải ảnh đồng hồ, đọc số bằng OCR chạy trong trình duyệt, điền số gợi ý và để kỹ thuật xác nhận hoặc nhập tay trước khi lưu chỉ số |
| Tiền điều kiện | Kỹ thuật có quyền ghi chỉ số; đồng hồ đã được chọn |
| Luồng chính | 1. Kỹ thuật mở trang chỉ số, chọn đồng hồ, chụp hoặc tải ảnh. 2. Nếu cờ OCR bật, AI cục bộ bật và công tắc dừng AI tắt, hệ thống đọc số ngay trong trình duyệt, không gửi ảnh đi để nhận dạng. 3. Nếu đọc được phần mét khối nguyên, hệ thống điền gợi ý khi ô số còn trống. 4. Kỹ thuật giữ nguyên số gợi ý và đánh dấu đã đối chiếu số với ảnh. 5. Kỹ thuật nhập ngày đo và lưu. 6. Hệ thống tải ảnh lên, kiểm quyền ghi chỉ số, kiểm các quy tắc chỉ số và lưu chỉ số kèm nguồn |
| Luồng thay thế | OCR tắt hoặc bị dừng: chỉ cho nhập tay. Kỹ thuật tự nhập hoặc sửa số: chỉ số được lưu với nguồn nhập tay. OCR đọc không được, lỗi hoặc quá 45 giây: hệ thống báo vui lòng nhập tay |
| Ngoại lệ | Chỉ số có nguồn OCR mà OCR vừa bị tắt hoặc dừng thì bị từ chối và quay lại nhập tay. Kỳ đã khóa, chỉ số trùng, ngoài kỳ, số giảm hoặc ảnh đã dùng bị từ chối theo quy tắc của UC-12 |
| Hậu điều kiện | Chỉ số được lưu kèm nguồn OCR đã đối chiếu hoặc nhập tay; ảnh đồng hồ được lưu theo thời hạn lưu của tệp; không có ảnh nào rời khỏi hệ thống để nhận dạng |
| Quy trình nghiệp vụ | P-02 Ghi chỉ số nước [@fig:bp02] |
| Thiết kế tuần tự | [@fig:uc47-sq] |
| Yêu cầu liên quan | FR-OCR-01 đến FR-OCR-03 |

![Luồng hoạt động UC-47 đọc chỉ số từ ảnh bằng OCR](../../diagrams/detail/png/uc-47-ad.png){#fig:uc47-ad}

OCR chỉ điền gợi ý vào ô trống, người nhập luôn là người xác nhận số, và nguồn của chỉ số được ghi lại là OCR đã đối chiếu hoặc nhập tay. Mọi quy tắc chặn số giảm, trùng và kỳ khóa của UC-12 vẫn áp dụng như nhập tay, nên OCR không mở thêm đường nào đi vòng kiểm soát. Nhận dạng chạy trong trình duyệt nên ảnh đồng hồ không đi ra dịch vụ ngoài, và khi OCR lỗi hay chậm, quy trình nhập tay vẫn nguyên vẹn.

### Nhóm G8: Nhật ký và báo cáo

Nhóm G8 nhỏ nhất, gồm xem nhật ký thao tác (UC-49) và xem, xuất báo cáo cùng quản lý thời hạn lưu dữ liệu (UC-50). Nhật ký không cho sửa hay xóa, và BQT chỉ xem ở mức tổng hợp.

#### UC-49: Xem nhật ký thao tác

UC-49 cho phép Trưởng/phó BQL tra cứu nhật ký theo tòa, hành động, đối tượng, người thực hiện và ngày, và ghi chú đính chính khi phát hiện bản ghi sai. [@tab:uc49] tóm tắt đặc tả, [@fig:uc49-ad] vẽ luồng hoạt động.

Bảng: Đặc tả use case UC-49 {#tab:uc49}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Trưởng/phó BQL. Phụ: Quản trị hệ thống (xem chi tiết), BQT (xem tổng hợp) |
| Mô tả | Tra cứu nhật ký thao tác với bộ lọc; thêm bản ghi đính chính liên kết khi bản ghi gốc sai, không sửa bản gốc |
| Tiền điều kiện | Người dùng có quyền đọc nhật ký trong phạm vi hoặc quyền xem tổng hợp |
| Luồng chính | 1. Trưởng/phó BQL mở trang nhật ký và lọc theo tòa, hành động, đối tượng, người và ngày. 2. Hệ thống kiểm quyền và trả từng bản ghi, che trường dữ liệu cá nhân thành giá trị ẩn. 3. Người dùng đọc kết quả |
| Luồng thay thế | Người chỉ có quyền xem tổng hợp: hệ thống trả số lượng theo hành động và không trả dòng nào. Phát hiện bản ghi sai: người dùng nhập lý do và ghi chú đính chính, hệ thống thêm bản ghi đính chính liên kết đến bản gốc mà không sửa bản gốc |
| Ngoại lệ | Người chỉ có quyền tổng hợp lọc theo người, đối tượng hoặc ngày thì bị từ chối. Đính chính khi thiếu quyền hoặc ngoài tòa bị từ chối hoặc không tìm thấy. Đính chính một bản ghi đã là bản đính chính bị từ chối |
| Hậu điều kiện | Nhật ký không thay đổi; nếu có đính chính thì có thêm một bản ghi liên kết tới bản gốc |
| Quy trình nghiệp vụ | P-14 Nhật ký thao tác và báo cáo [@fig:bp14] |
| Thiết kế tuần tự | [@fig:uc49-sq] |
| Yêu cầu liên quan | FR-AUD-01, FR-AUD-02, FR-AUD-07; BR-781, BR-782, BR-784, EX-781 |

![Luồng hoạt động UC-49 xem nhật ký thao tác](../../diagrams/detail/png/uc-49-ad.png){#fig:uc49-ad}

Nhật ký chỉ cho thêm, không cho sửa hay xóa, nên đính chính được thực hiện bằng một bản ghi mới liên kết đến bản gốc và cả hai cùng còn trong lịch sử. Việc cấm đính chính một bản đính chính chặn chuỗi sửa chồng chéo làm khó truy vết. Quyền xem tổng hợp của BQT bị giới hạn ở số lượng theo hành động, và không cho lọc theo người, đối tượng hay ngày để không suy ngược ra hành vi cá nhân.

#### UC-50: Xem, xuất báo cáo và quản lý thời hạn lưu

UC-50 gồm hai luồng độc lập: xem và xuất báo cáo vận hành, và dọn dữ liệu đã quá thời hạn lưu theo lịch. [@tab:uc50] tóm tắt đặc tả, [@fig:uc50-ad-baocao] vẽ luồng báo cáo và [@fig:uc50-ad-retention] vẽ luồng dọn dữ liệu.

Bảng: Đặc tả use case UC-50 {#tab:uc50}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Trưởng/phó BQL. Phụ: Kế toán, Thủ quỹ, Kỹ thuật/bảo trì, BQT, Quản trị hệ thống, Bộ lập lịch |
| Mô tả | Xem sáu báo cáo vận hành (tuổi nợ, phản ánh quá hạn, bảo trì quá hạn, ngoại lệ chỉ số, thất thoát nước, lượt quét QR) theo tòa và xuất CSV; dọn dữ liệu đã quá thời hạn lưu theo lịch hằng ngày hoặc chạy tay |
| Tiền điều kiện | Người xem báo cáo có quyền xem báo cáo tương ứng; việc dọn dữ liệu cần kết nối riêng cho việc dọn đã được cấu hình |
| Luồng chính | 1. Trưởng/phó BQL mở trang báo cáo, chọn báo cáo và tòa. 2. Hệ thống kiểm vai được mở báo cáo này. 3. Hệ thống trả chi tiết trong phạm vi nếu có quyền xem báo cáo, hoặc tổng theo tòa nếu chỉ có quyền xem tổng hợp. 4. Người dùng xem bảng và dòng tổng. 5. Nếu cần, người dùng bấm tải CSV, hệ thống tạo tệp UTF-8 có BOM, chặn công thức và ghi nhật ký xuất |
| Luồng thay thế | Chỉ xem: không tải tệp. Dọn dữ liệu: lúc 02:00 hằng ngày bộ lập lịch chạy việc dọn, hoặc Quản trị hệ thống gọi chạy tay; hệ thống ghi bắt đầu, xóa nhật ký quét QR cũ hơn mười hai tháng, đánh dấu và xóa nội dung tệp đã đến hạn lưu (ảnh đồng hồ mười hai tháng) rồi ghi hoàn tất kèm số đếm |
| Ngoại lệ | Vai không được mở báo cáo bị từ chối, tên báo cáo lạ trả về không tìm thấy. Tải CSV khi chỉ có quyền tổng hợp bị từ chối. Chưa cấu hình kết nối dọn dữ liệu thì không đăng ký lịch và chạy tay trả về lỗi chưa cấu hình. Lỗi khi dọn thì việc dọn được thử lại theo hàng đợi |
| Hậu điều kiện | Báo cáo hiển thị đúng phạm vi; tệp CSV chỉ để mở bằng Excel và không nhập ngược vào hệ thống (BR-787); dữ liệu quá hạn lưu bị xóa theo bảng thời hạn mà nhật ký thao tác, sổ cái và chứng từ tài chính không bị chạm tới (BR-785) |
| Quy trình nghiệp vụ | P-14 Nhật ký thao tác và báo cáo [@fig:bp14] |
| Thiết kế tuần tự | [@fig:uc50-sq] |
| Yêu cầu liên quan | FR-AUD-03 đến FR-AUD-06; BR-783, BR-784, BR-785, BR-786, BR-787 |

![Luồng hoạt động UC-50 xem và xuất báo cáo](../../diagrams/detail/png/uc-50-ad-baocao.png){#fig:uc50-ad-baocao}

![Luồng dọn dữ liệu quá thời hạn lưu](../../diagrams/detail/png/uc-50-ad-retention.png){#fig:uc50-ad-retention}

Cùng một báo cáo trả hai mức chi tiết tùy quyền: chi tiết trong phạm vi cho BQL và kỹ thuật, tổng theo tòa cho BQT. Tệp CSV chặn công thức để một ô dữ liệu độc hại không chạy khi mở bằng Excel, và vì tệp chỉ để đọc nên không có đường nhập ngược. Việc dọn dữ liệu dùng một kết nối riêng với quyền hẹp và chỉ động đến các bảng có thời hạn lưu, tuyệt đối không đụng tới nhật ký thao tác, sổ cái và chứng từ tài chính. Kết quả mỗi lần dọn được ghi lại để có thể chứng minh dữ liệu đã được xóa đúng hạn.

### Nhóm G9: Phân tích vận hành và điện nước

Nhóm G9 gồm hai use case chỉ đọc dữ liệu đã có và đối chiếu theo kỳ. Dữ liệu là giả lập nên mọi màn hình mang nhãn tương ứng; điện chỉ dùng để phân tích và không tính phí.

#### UC-51: Xem bảng điều khiển vận hành

UC-51 cho ban quản lý biết tòa vận hành thế nào trong một kỳ và căn nào cần kiểm tra trước. [@tab:uc51] tóm tắt đặc tả, [@fig:so-sanh-tieu-thu] vẽ cách tính các mốc so sánh và [@fig:tao-phieu-tu-co] vẽ trình tự tạo phiếu từ cờ.

Bảng: Đặc tả use case UC-51 {#tab:uc51}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Trưởng/phó BQL. Phụ: BQT (chỉ đọc), Kỹ thuật/bảo trì (phần bất thường của tòa được giao); Kế toán và Hành chính/CSKH được thiết kế nhưng chưa mở trên menu |
| Mô tả | Xem chỉ số của một tòa trong một kỳ đã khóa chỉ số, so với kỳ trước và cùng kỳ năm trước, xem chuỗi 24 kỳ, bản đồ nhiệt các căn, thất thoát nước tổng–nhánh và bảng bất thường; từ cờ mở có thể tạo phiếu kiểm tra |
| Tiền điều kiện | Người dùng có quyền xem cờ bất thường trong phạm vi tòa; kỳ đã khóa chỉ số |
| Luồng chính | 1. Chọn tòa và kỳ. 2. Hệ thống kiểm quyền và phạm vi. 3. Hiển thị các thẻ chỉ số kèm mốc so sánh và nhãn «Dữ liệu giả lập». 4. Người dùng xem biểu đồ và bản đồ nhiệt, bấm một căn để xem chi tiết. 5. Xem bảng bất thường, bấm «Tạo phiếu» ở một cờ mở. 6. Hệ thống tạo phiếu và hiện mã phiếu ở dòng cờ |
| Luồng thay thế | Cờ đã có phiếu thì trả mã phiếu cũ. Căn đã có phiếu kiểm tra rò rỉ đang mở thì cờ gắn vào phiếu đó |
| Ngoại lệ | Ngoài phạm vi tòa: không thấy. Kỳ chưa khóa chỉ số: bản hiện tại từ chối. Cờ đã đóng hoặc cờ cấp tòa: không tạo được phiếu. Thất thoát âm (tổng căn lớn hơn đồng hồ tổng): vẫn hiển thị và coi là dấu hiệu nhập sai |
| Hậu điều kiện | Không đổi dữ liệu nguồn; việc tạo phiếu ghi nhật ký và một dòng nối cờ với phiếu |
| Quy trình nghiệp vụ | P-13 phát hiện bất thường [@fig:bp13] và P-14 báo cáo [@fig:bp14] |
| Yêu cầu liên quan | FR-ANL-01, FR-ANL-02, FR-ANL-04, FR-ANL-05, FR-ANL-06; BR-773, BR-774, BR-784 |

Phản hồi của bảng điều khiển chỉ chứa mã căn và số đo, không có tên cư dân, nên người xem tổng hợp như BQT không nhìn thấy thông tin cá nhân. Việc tạo phiếu đi qua đúng quyền hẹp đã có cho phiếu kiểm tra rò rỉ, nên không mở thêm quyền mới.

#### UC-52: Xem điện nước của tôi

UC-52 cho cư dân biết mức dùng nước và điện của nhà mình so với các kỳ trước và với các căn tương tự. [@tab:uc52] tóm tắt đặc tả.

Bảng: Đặc tả use case UC-52 {#tab:uc52}
| Mục | Nội dung |
|---|---|
| Tác nhân | Chính: Cư dân (chủ hộ, người thuê, người ở cùng) |
| Mô tả | Xem mức dùng nước hoặc điện của căn mình trong kỳ mới nhất đã khóa, so với kỳ trước, cùng kỳ năm trước và nhóm căn tương tự, hạng thấp, trung bình hoặc cao, kèm một câu giải thích theo mẫu cố định |
| Tiền điều kiện | Cư dân có quan hệ cư trú hiệu lực với căn |
| Luồng chính | 1. Cư dân mở «Điện nước của tôi». 2. Hệ thống xác định căn của cư dân theo quan hệ cư trú. 3. Hiển thị mức dùng, mức tăng giảm, hạng trong nhóm và câu giải thích. 4. Nếu nghi rò rỉ, cư dân bấm «Báo rò rỉ» |
| Luồng thay thế | «Báo rò rỉ» tạo một phản ánh có sẵn số liệu của kỳ, đi theo luồng gửi phản ánh UC-26. Thiếu kỳ so sánh hoặc nhóm tương tự quá nhỏ: ghi «không so được» ở chỉ số đó |
| Ngoại lệ | Yêu cầu số liệu của căn khác bị từ chối. Chỉ hiển thị các tháng mà cư dân có quan hệ với căn, không hiển thị tháng của hộ trước |
| Hậu điều kiện | Không đổi dữ liệu, trừ phản ánh khi báo rò rỉ |
| Quy trình nghiệp vụ | P-13 phát hiện bất thường [@fig:bp13] |
| Yêu cầu liên quan | FR-ANL-03, FR-ANL-04; BR-763 |

Câu giải thích được điền từ số đã tính theo một mẫu cố định, không dùng mô hình ngôn ngữ và không gửi dữ liệu ra ngoài. Điện hiển thị kèm nhãn «giả lập, không tính phí».

