# Kịch bản thuyết trình slide bảo vệ khóa luận

Slide: Canva "Quản lý chung cư thông minh" (27 trang, đọc ngày 05/12/2026). Nội dung bám `docs/plan/slide-bao-ve-plan.md`
và khóa luận Ch.1–8. Mọi con số dưới đây là số đang có trên slide.

> **Cập nhật 07/12 (đổi hướng GVHD, CR-012):** thêm **Slide 24b · Phân tích dữ liệu vận hành** (cần thêm 1 trang trên
> Canva, nhóm tự làm), sửa câu "thiếu tiền nước" ở Slide 25 và câu chuyển sang demo ở Slide 27. Số ở Slide 24 (83/83) là
> lần đánh giá A3 cũ trên bộ tổng hợp riêng; số ở Slide 24b là notebook dữ liệu giả lập mới. Nói rõ hai bộ khác nhau
> nếu bị hỏi, hoặc nhóm chọn chỉ giữ một.

**Thời lượng mục tiêu:** khoảng 20 phút trình bày, sau đó demo 5–8 phút (kịch bản demo: `docs/plan/kich-ban-demo-gvhd.md`).

**Chia người nói (đề xuất, nhóm tự đổi được):**

| Phần | Slide | Người nói | Thời gian |
|---|---|---|---|
| Mở đầu, đặt vấn đề | 1–6 | **Hào** | 4 phút |
| Thu thập & phân tích yêu cầu, quy trình | 7–12 | **Quang** | 4,5 phút |
| Thiết kế & giải pháp công nghệ | 13–17 | **Hào** | 4,5 phút |
| Hiện thực, triển khai, đánh giá | 18–25 | **Quang** | 5,5 phút |
| Kết luận, hướng phát triển, chuyển sang demo | 26–27 | **Hào** | 1,5 phút |

Quy ước: **[Bấm]** = chuyển slide; *(chỉ vào …)* = thao tác tay trên màn hình; chữ trong khung trích dẫn là lời nói.
Nói chậm, nhìn hội đồng, không đọc nguyên văn chữ trên slide.

---

## Phần 1 — Mở đầu và đặt vấn đề (Hào)

### Slide 1 · Bìa (30 giây)
> "Kính chào thầy/cô trong hội đồng. Em là Trương Vỹ Hào, cùng bạn Nguyễn Nhật Minh Quang, dưới sự hướng dẫn của
> thầy Ngô Hữu Dũng. Hôm nay nhóm em xin trình bày khóa luận tốt nghiệp với đề tài
> *Hệ thống thông tin quản lý chung cư thông minh*."

**[Bấm]**

### Slide 2 · Nội dung trình bày (20 giây)
> "Bài trình bày gồm bảy phần: đặt vấn đề; thu thập và phân tích yêu cầu; thiết kế; giải pháp công nghệ;
> hiện thực và triển khai; đánh giá; và cuối cùng là kết luận. Sau phần trình bày, nhóm em sẽ demo trực tiếp
> trên hệ thống đang chạy online."

**[Bấm]**

### Slide 3 · Giới thiệu đề tài (40 giây)
> "Đề tài của nhóm là một hệ thống thông tin quản lý vận hành cho một dự án chung cư gồm hai tòa nhà và một ban quản lý.
> Nhân viên gồm ban quản lý, kế toán, thủ quỹ, kỹ thuật, bảo vệ, quản trị hệ thống và Ban quản trị dùng giao diện web;
> còn cư dân dùng ứng dụng web cài được trên điện thoại, gọi là PWA, *(chỉ vào ảnh)* như màn hình trang chủ cư dân này."
>
> "Hệ thống gồm phần lõi nghiệp vụ, mã QR ra vào, thanh toán VietQR và các chức năng AI chạy cục bộ. Hệ thống đã được
> triển khai online thật, và để bảo vệ quyền riêng tư, toàn bộ dữ liệu bên trong là dữ liệu tổng hợp, không có dữ liệu cá nhân thật."

**[Bấm]**

### Slide 4 · Bối cảnh quản lý vận hành chung cư (40 giây)
> "Để hiểu bài toán, nhóm em bắt đầu từ cách một chung cư được quản lý. Có hai cấp:
> *(chỉ khối BQT)* Ban quản trị đại diện cho chủ sở hữu, có quyền giám sát và phê duyệt các quyết định quan trọng;
> *(chỉ khối BQL)* còn Ban quản lý là đơn vị điều hành trực tiếp hằng ngày: hồ sơ cư dân, chỉ số nước, lập phí, thu tiền,
> công nợ, phản ánh, bảo trì và kiểm soát ra vào."
>
> "Vì vậy hệ thống phải phục vụ cùng lúc ba nhóm: Ban quản trị để giám sát, Ban quản lý để tác nghiệp, và cư dân."

**[Bấm]**

### Slide 5 · Bốn vấn đề cần giải quyết (50 giây)
> "Qua khảo sát, nhóm em rút ra bốn vấn đề chính.
> Thứ nhất, *lập phí thủ công*: thông báo phí làm bằng tay nên dễ lệch số liệu và tốn thời gian đối soát.
> Thứ hai, *công nợ khó truy vết*: khi thu thiếu, thu dư hoặc phải sửa sai sau khi đã phát hành thì rất khó biết số tiền đến từ đâu.
> Thứ ba, *phản ánh đến từ nhiều kênh*: điện thoại, Zalo, gặp trực tiếp; ở chốt bảo vệ và hiện trường kỹ thuật thì ghi chép rời rạc.
> Và thứ tư, Ban quản lý *không biết cư dân đã đọc thông báo hay chưa*."
>
> "Mục tiêu của hệ thống là giải quyết đúng bốn vấn đề này."

**[Bấm]**

### Slide 6 · Mục tiêu, phạm vi và phương pháp (60 giây)
> "Mục tiêu là xây dựng hệ thống quản lý vận hành cho chung cư hai tòa, một ban quản lý, với giao diện web cho 9 nhóm vai
> nhân viên và PWA cho cư dân."
>
> "Về phạm vi, nhóm em xin nói rõ mức độ hoàn thành:
> phần lõi nghiệp vụ đã hoàn thành; mã QR đã hoàn thành nhưng chưa thử đủ trên thiết bị thật;
> thanh toán VietQR đã làm đủ luồng nhưng đang chạy chế độ giả lập ngân hàng; AI luôn có phương án làm tay khi tắt;
> OCR đọc đồng hồ nước mặc định tắt; còn phần IoT được loại khỏi phạm vi."
>
> "Phương pháp đi theo thứ tự: thu thập yêu cầu, đặc tả, mô hình hóa, thiết kế, hiện thực tăng dần theo từng lát nghiệp vụ,
> kiểm thử và triển khai. Em xin mời bạn Quang trình bày phần thu thập và phân tích yêu cầu."

**[Bấm] — chuyển người nói**

---

## Phần 2 — Thu thập và phân tích yêu cầu (Quang)

### Slide 7 · Thu thập yêu cầu: hỏi ai, ở đâu? (50 giây)
> "Em xin trình bày cách nhóm thu thập yêu cầu. Có hai nguồn chính.
> Nguồn thứ nhất là *bảng hỏi* gửi ngày 17/10/2026 cho trưởng và phó ban quản lý chung cư có từ 5 đến 10 năm kinh nghiệm.
> Nguồn thứ hai là *tài liệu quy trình* mà nhân viên ban quản lý đang dùng hằng ngày."
>
> "Nhóm em kết hợp thêm các văn bản pháp lý về quản lý, vận hành nhà chung cư như Luật Nhà ở và thông tư của Bộ Xây dựng.
> Nhóm em cũng xin nêu thẳng hạn chế: nguồn khảo sát còn hẹp, chỉ có một người trả lời, nên các yêu cầu được đối chiếu
> thêm với tài liệu quy trình và văn bản pháp luật."

**[Bấm]**

### Slide 8 · Từ kết quả khảo sát đến yêu cầu (70 giây)
> "Bảng này cho thấy cách mỗi phát hiện từ khảo sát được chuyển thành yêu cầu chức năng cụ thể. Em xin lấy vài ví dụ:"
>
> *(chỉ từng dòng)*
> "Quan hệ cư trú thay đổi thường xuyên: người mua, người thuê, người chuyển đi. Vì vậy hệ thống lưu quan hệ có thời hạn,
> phải được duyệt và tự thu hồi quyền khi kết thúc, ứng với nhóm FR-RES-02 đến 07."
>
> "Phí tính theo diện tích, theo xe và theo bậc nước, nên biểu phí được cấu hình theo ngày hiệu lực và tính hàng loạt."
>
> "Thông báo phí cần kiểm tra trước khi gửi, nên có duyệt theo lô, tách người lập và người duyệt."
>
> "Thu thiếu, thu dư hay giao dịch không rõ người nộp: hệ thống gạch nợ từng phần, ghi dư có và có hàng chờ định danh."
>
> "Sửa chữa theo phiếu, có ảnh, có thể chuyển bảo hành; và thông báo phải lưu được trạng thái đã gửi, đã nhận, đã đọc,
> giải quyết đúng vấn đề thứ tư ở slide trước."

**[Bấm]**

### Slide 9 · Kết quả phân tích yêu cầu (50 giây)
> "Tổng hợp lại, nhóm em phân tích được 16 quy trình nghiệp vụ, từ đó rút ra 50 use case, trong đó 49 thuộc phạm vi,
> và đặc tả 147 yêu cầu chức năng thuộc 15 module, cùng 13 yêu cầu phi chức năng."
>
> "Điểm nhóm em chú trọng là mỗi yêu cầu chức năng đều có tiêu chí chấp nhận viết theo dạng Given–When–Then,
> để sau này kiểm thử được và truy vết được từ yêu cầu đến ca kiểm thử. *(chỉ hình)* Đây là sơ đồ use case tổng quan
> của một nhóm chức năng, vẽ bằng PlantUML theo chuẩn UML."
>
> "Ba slide tiếp theo là ba quy trình tiêu biểu nhất."

**[Bấm]**

### Slide 10 · Quy trình P-03: lập và phát hành thông báo phí (40 giây)
> "Quy trình P-03 là quy trình tiền, quan trọng nhất. Sơ đồ hoạt động chia làn theo vai:
> *(chỉ theo làn)* kế toán lập lô thông báo phí; trưởng ban quản lý kiểm tra và duyệt, người duyệt bắt buộc khác người lập;
> nếu chung cư bật cấu hình thì Ban quản trị duyệt thêm một bước; sau đó mới phát hành và ghi nhận khoản phải thu.
> Thông báo đã phát hành thì bị khóa, muốn sửa phải đi đường thay thế hoặc điều chỉnh có dấu vết."

**[Bấm]**

### Slide 11 · Quy trình P-06: phản ánh và sửa chữa (40 giây)
> "Quy trình P-06 xử lý phản ánh của cư dân. Cư dân gửi phản ánh kèm ảnh; nhân viên điều phối phân loại, có AI gợi ý
> nhóm sự cố và mức ưu tiên nhưng người vẫn là người quyết định; sau đó giao cho kỹ thuật nội bộ hoặc đơn vị bên ngoài;
> kỹ thuật bắt buộc chụp ảnh trước và sau khi sửa; và cư dân là người xác nhận cuối cùng. Nếu chưa đạt, phiếu được mở lại."

**[Bấm]**

### Slide 12 · Quy trình P-10: khách ra vào bằng mã QR (40 giây)
> "Quy trình P-10 là kiểm soát ra vào. Cư dân tự tạo mã QR cho khách, có giới hạn cổng, thời gian và số lượt;
> bảo vệ quét theo hai bước: kiểm tra rồi mới xác nhận cho vào; hệ thống xác thực ở máy chủ và ghi nhật ký.
> Khi chốt bảo vệ mất mạng, bảo vệ vẫn ghi lại được và nhập bù sau."
>
> "Em xin mời bạn Hào trình bày phần thiết kế."

**[Bấm] — chuyển người nói**

---

## Phần 3 — Thiết kế và giải pháp công nghệ (Hào)

### Slide 13 · Kiến trúc tổng thể (60 giây)
> "Về kiến trúc, nhóm em chọn *modular monolith*: một ứng dụng NestJS duy nhất nhưng chia thành các module nghiệp vụ tách biệt,
> dùng một cơ sở dữ liệu PostgreSQL, giao diện React dạng PWA."
>
> "Lý do không chọn microservices: nhóm có hai người, chạy trên một máy chủ; microservices sẽ thêm chi phí vận hành,
> giao dịch phân tán và sao lưu nhiều cơ sở dữ liệu, mà chưa đem lại lợi ích ở quy mô hai tòa nhà.
> Các module được kiểm tra ranh giới tự động trong CI, nên khi cần vẫn tách ra được."

**[Bấm]**

### Slide 14 · Thiết kế CSDL và API (50 giây)
> "*(chỉ ERD)* Đây là sơ đồ thực thể nhóm phí và công nợ. Nhóm em đặt một số bất biến cho dữ liệu tiền:
> tiền lưu bằng số nguyên để không sai số làm tròn; nhật ký chỉ được ghi thêm, không sửa, không xóa;
> và mọi thao tác ghi đều có khóa chống ghi lặp, nên bấm hai lần hay mạng gửi lại cũng không tạo hai khoản thu."
>
> "Đặc tả API OpenAPI được sinh tự động từ mã nguồn, nên tài liệu API luôn khớp với hệ thống đang chạy."

**[Bấm]**

### Slide 15 · Phân quyền và bảo mật (60 giây)
> "Phân quyền có ba lớp: theo vai trò, theo phạm vi tòa hoặc căn hộ, và theo quan hệ cư trú còn hiệu lực.
> Ví dụ kỹ thuật tòa A không thấy việc của tòa B; cư dân chỉ thấy dữ liệu căn mình, và mất quyền ngay khi chuyển đi."
>
> "*(chỉ hình)* Nguyên tắc người lập khác người duyệt được áp dụng cho các thao tác nhạy cảm, như duyệt quan hệ cư trú,
> và được ràng buộc đến tận cơ sở dữ liệu."
>
> "Mật khẩu băm bằng Argon2, tài khoản bị khóa tạm khi đăng nhập sai nhiều lần, và có giới hạn tốc độ gọi.
> Hệ thống có 9 nhóm vai cùng cư dân, nhóm em có xây dựng mô hình đe dọa để kiểm tra bảo mật nhiều lớp."

**[Bấm]**

### Slide 16 · AI chạy cục bộ và công tắc dừng (60 giây)
> "Hệ thống có bốn chức năng AI: phân loại phản ánh, hỏi đáp nội quy có trích dẫn nguồn, cảnh báo chỉ số nước bất thường,
> và OCR đọc đồng hồ nước."
>
> "*(chỉ AI Gateway)* Mọi lời gọi AI đi qua một AI Gateway. AI chạy cục bộ trên máy chủ là mặc định; gọi mô hình ngôn ngữ
> bên ngoài bị tắt, và hệ thống không bao giờ gửi dữ liệu cư dân ra ngoài."
>
> "Có một công tắc dừng toàn cục, gọi là kill switch: chỉ một thao tác là tắt toàn bộ AI, bắt buộc ghi lý do và được ghi nhật ký.
> Mọi chức năng AI đều có đường làm tay, nên khi tắt AI, nghiệp vụ vẫn chạy bình thường."

**[Bấm]**

### Slide 17 · QR và thanh toán VietQR (60 giây)
> "Mã QR ra vào được ký an toàn nên không thể làm giả, và bảo vệ quét theo hai bước như đã trình bày."
>
> "*(chỉ sơ đồ tuần tự)* Với thanh toán: cư dân nhận mã VietQR có nội dung chuyển khoản là mã thanh toán.
> Khi ngân hàng báo có qua webhook, hệ thống tự đối soát, ghi thu và xuất biên nhận, nhân viên không phải nhập tay.
> Giao dịch không khớp, ví dụ chuyển trùng mã hoặc sai số tiền, đi vào hàng chờ chưa định danh để kế toán xử lý."
>
> "Nhóm em xin nói rõ: trên bản online, phía ngân hàng đang được giả lập; phần tích hợp SePay thật đã có trong mã nguồn
> nhưng chưa bật để tránh phát sinh giao dịch tiền thật."
>
> "Em xin mời bạn Quang trình bày phần hiện thực và đánh giá."

**[Bấm] — chuyển người nói**

---

## Phần 4 — Hiện thực, triển khai và đánh giá (Quang)

### Slide 18 · Công nghệ và quá trình xây dựng (50 giây)
> "Về công nghệ: React 19 cho giao diện, NestJS 12 cho máy chủ, PostgreSQL 17 với Kysely để truy vấn an toàn kiểu;
> kiểm thử bằng Vitest và Playwright; đóng gói Docker, Caddy làm máy chủ web, CI/CD bằng GitHub Actions."
>
> "Về quá trình: hệ thống được xây dựng tăng dần theo lát nghiệp vụ, qua 608 commit và 264 pull request đã merge.
> Mỗi pull request bắt buộc qua CI xanh mới được merge vào nhánh chính. *(chỉ hình)* Đây là cấu trúc mã nguồn theo module."

**[Bấm]**

### Slide 19 · Giao diện theo vai trò (40 giây)
> "Đây là ảnh chụp từ bản đang chạy với dữ liệu tổng hợp. Mỗi vai trò có màn hình riêng theo quyền:
> *(chỉ lần lượt)* cư dân trên điện thoại; bảo vệ với nhật ký chốt; trưởng ban quản lý xem công nợ; và kế toán làm việc với chỉ số nước.
> Phần demo cuối buổi, nhóm em sẽ thao tác trực tiếp các màn hình này."

**[Bấm]**

### Slide 20 · Triển khai lên máy chủ (50 giây)
> "Hệ thống chạy trên một máy chủ VPS 2 nhân, 4 GB RAM, Ubuntu 24.04. Lưu lượng đi qua Cloudflare, rồi đến Caddy.
> Có hai môi trường tách biệt cơ sở dữ liệu: staging để thử, và prod tại địa chỉ app.sa-chungcu.site."
>
> "Dữ liệu được sao lưu hằng ngày, và nhóm em đã chạy thử khôi phục từ bản sao lưu thành công, đáp ứng mục tiêu
> mất tối đa 24 giờ dữ liệu và khôi phục trong 4 giờ."

**[Bấm]**

### Slide 21 · Quy trình phát hành CI/CD (40 giây)
> "*(đi theo sơ đồ)* Mỗi thay đổi bắt đầu bằng pull request, phải qua bước kiểm tra bắt buộc. Sau khi merge,
> hệ thống đóng gói image lên GHCR, gắn nhãn theo mã commit. Triển khai làm tay có kiểm soát: lên staging trước,
> rồi mới lên prod và phải gõ xác nhận. Cơ sở dữ liệu được migrate trước khi chạy bản mới, và có thể quay lui về
> phiên bản cũ theo nhãn."

**[Bấm]**

### Slide 22 · Kiểm thử (50 giây)
> "Kiểm thử được tổ chức thành 6 tầng, từ kiểm thử đơn vị, tích hợp, phân quyền, đến kiểm thử đầu-cuối trên trình duyệt."
>
> "Trong 30 ca kiểm thử tiêu biểu: 29 đạt, 1 chưa chạy, không có ca lỗi. *(chỉ hình)* Cả 147 trên 147 yêu cầu chức năng
> đều có ca kiểm thử, trong đó 84 yêu cầu được kiểm đủ mọi vế của tiêu chí chấp nhận. Ngoài ra, 38 lệnh gọi sai vai trò
> đều bị chặn, chứng minh phân quyền hoạt động đúng."

**[Bấm]**

### Slide 23 · Kiểm thử trực tuyến và hiệu năng (50 giây)
> "Nhóm em cũng kiểm thử trên bản online thật: 15 luồng nghiệp vụ, 9 đạt, 6 đạt có lưu ý, không có lỗi."
>
> "Về hiệu năng: API phản hồi trong khoảng 100 đến 420 mili giây; phát hành 59 phiếu thông báo phí mất 7,7 giây;
> khôi phục toàn bộ từ bản sao lưu mất 82 giây."
>
> "Nhóm em xin nêu trung thực: thời gian đăng nhập từ 2,3 đến 5 giây, *chưa đạt* ngưỡng 2 giây đặt ra. Nguyên nhân là
> thuật toán băm mật khẩu Argon2 được cấu hình mạnh để chống dò mật khẩu, trên máy chủ chỉ 2 nhân; đây là đánh đổi
> giữa bảo mật và tốc độ, nhóm em ghi vào hướng cải tiến."

**[Bấm]**

### Slide 24 · Đánh giá các chức năng AI (60 giây)
> "Các chức năng AI được đánh giá trên tập dữ liệu tổng hợp và so với phương pháp đối chứng:"
>
> "Phân loại phản ánh đạt macro-F1 0,839, gấp đôi phương pháp đối chứng 0,407.
> Phát hiện tiêu thụ nước bất thường bắt được 83 trên 83 sự cố, trong khi phương pháp đối chứng chỉ bắt được 31,
> với độ chính xác 0,75, tức là vẫn còn báo nhầm, nên kết quả chỉ là *gợi ý cần kiểm tra*, không tự kết luận.
> OCR đọc đồng hồ đúng 97 trên 100 ảnh."
>
> "Riêng hỏi đáp nội quy đạt Recall@5 là 0,833, *thấp hơn* baseline 1,0. Nhóm em giữ nguyên kết quả này, vì cách làm của
> nhóm ưu tiên chỉ trả lời khi có căn cứ rõ ràng và từ chối khi không chắc, thay vì trả lời bừa."

**[Bấm]**

### Slide 24b · Phân tích dữ liệu vận hành (60 giây) — trang mới, thêm 07/12
Gợi ý nội dung trang: ảnh `docs/plan/screens-analytics/01-bql-tong-quan.png` (thu nhỏ) + 4 số: 20/23 sự cố, 7/10
cảnh báo đúng, dự báo lệch 1,70 m³ (so với 1,90), Kaggle R² 0,74.

> "Theo góp ý của thầy, nhóm em bổ sung phần phân tích dữ liệu vận hành. Nhóm em tự sinh dữ liệu giả lập cho 120 căn
> trong 24 tháng: lượng điện nước phụ thuộc số người, diện tích và mùa, có chèn sẵn các sự cố như rò rỉ, kẹt đồng hồ,
> căn trống vẫn dùng nước, nhập sai chỉ số. Mọi màn hình đều ghi rõ là dữ liệu giả lập."
>
> "Ban quản lý có trang tổng quan: điện nước tháng này so với tháng trước, cùng tháng năm ngoái và các căn giống nhau;
> mỗi con số đều có phần giải thích lấy từ đâu, tính thế nào. Cư dân thấy điện nước của nhà mình, không thấy căn khác."
>
> "Về kết quả: bộ luật phát hiện bắt được 20 trên 23 sự cố, trong khi cách 'tăng hơn 2 lần tháng trước' chỉ bắt được 3.
> Cứ 10 lần cảnh báo thì khoảng 7 lần đúng, nên hệ thống chỉ báo *cần kiểm tra*. Dự báo nước lệch trung bình 1,70 m³
> mỗi căn, tốt hơn cách đoán bằng tháng trước là 1,90. Ngoài ra nhóm em thử lại bài toán giá thuê trên bộ Kaggle với
> cách chia dữ liệu chặt hơn: sai trung bình 237 USD, R² 0,74."

**[Bấm]**

### Slide 25 · Đối chiếu mục tiêu (60 giây)
> "Đối chiếu lại với mục tiêu ban đầu:
> phân tích và mô hình hóa: *đạt*, có tiêu chí chấp nhận và sơ đồ ở chương 3, 4.
> Kiến trúc gọn, phân quyền theo phạm vi và lưu vết: *đạt trong phạm vi đã kiểm*.
> Mã QR, VietQR, AI có phương án thủ công: *đạt một phần*, vì chưa thử camera thật và ngân hàng thật.
> Trọn vòng từ chỉ số nước đến báo cáo công nợ: *đạt*; sau khi nạp dữ liệu giả lập, bản online có tiền nước kỳ 11/2026,
> ví dụ căn A-0101 tiền nước 170.379 đồng, tổng phí kỳ 941.129 đồng.
> Truy vết từ yêu cầu đến kiểm thử: *đạt một phần*, 147 yêu cầu có ca kiểm, 84 kiểm đủ mọi vế.
> Triển khai có phát hành, sao lưu, khôi phục: *đạt*, còn mục quay lui trên máy chủ thật chưa có biên bản."
>
> "Em xin mời bạn Hào kết luận."

**[Bấm] — chuyển người nói**

---

## Phần 5 — Kết luận (Hào)

### Slide 26 · Kết luận và hạn chế (50 giây)
> "Tóm lại, nhóm em đã đạt được: phân tích 16 quy trình, 50 use case và 147 yêu cầu chức năng; hệ thống chạy online
> trên cả staging và prod; kiểm thử 6 tầng, 38 lệnh gọi sai vai đều bị chặn; và AI chạy cục bộ có công tắc dừng."
>
> "Nhóm em cũng nhận thấy các hạn chế: chưa đo mức độ dễ dùng SUS và chưa có người dùng thật; chưa thử trên thiết bị thật
> và với SePay thật; nguồn khảo sát hẹp, chỉ một người trả lời; và hệ thống chạy trên một máy chủ, bản sao lưu chưa
> được chép ra ngoài máy chủ."

**[Bấm]**

### Slide 27 · Hướng phát triển và cảm ơn (40 giây)
> "Hướng phát triển: cho một ban quản lý dùng thử có kiểm soát và đo SUS; nghiệm thu trên thiết bị thật và thanh toán thật;
> hoàn thiện các mục còn lưu ý; và mở rộng sang IoT như đồng hồ nước thông minh."
>
> "Hệ thống đang chạy tại địa chỉ app.sa-chungcu.site. Nhóm em xin cảm ơn quý thầy cô đã lắng nghe.
> Nếu thầy cô cho phép, nhóm em xin demo nhanh các luồng chính trên hệ thống thật."

→ chuyển sang demo theo `docs/plan/kich-ban-demo-gvhd.md` (bản rút gọn 5–8 phút: **Bước 6b** phân tích dữ liệu vận hành, rồi 3, 6.4, 7.1, 7.3 nếu còn giờ).

---

## Chuẩn bị câu hỏi phản biện (theo điểm yếu đã nêu trên slide)

| Câu hỏi có thể gặp | Ý trả lời |
|---|---|
| Khảo sát chỉ 1 người, có đủ tin cậy? | Thừa nhận hạn chế; bù bằng tài liệu quy trình thực tế của BQL và văn bản pháp luật; hướng phát triển là dùng thử với 1 BQL thật. |
| Vì sao đăng nhập chậm hơn 2 giây? | Argon2 cấu hình mạnh để chống dò mật khẩu, máy chủ 2 nhân; có thể giảm tham số hoặc nâng máy, đánh đổi bảo mật/tốc độ. |
| Hỏi đáp thấp hơn baseline, sao vẫn dùng? | Ưu tiên không trả lời sai: chỉ trả lời khi có đoạn căn cứ trong tài liệu đã duyệt, luôn ghi nguồn; từ chối khi không chắc. |
| Bất thường precision 0,75 là báo nhầm 25%? | Đúng, nên kết quả chỉ là cờ "cần kiểm tra" cho kỹ thuật, không tự xử lý; bắt đủ 83/83 sự cố là ưu tiên vì bỏ sót rò rỉ tốn kém hơn. |
| Sao không làm microservices? | Quy mô 2 tòa, 1 máy chủ, 2 người; monolith chia module đơn giản hơn, giao dịch ACID; ranh giới module được CI kiểm, tách được về sau. |
| VietQR giả lập thì có giá trị gì? | Toàn bộ luồng (tạo mã, webhook, đối soát, hàng chờ ngoại lệ) đã chạy; chỉ phía ngân hàng là giả lập; SePay thật đã có cấu hình, chưa bật để tránh tiền thật. |
| Dữ liệu cư dân có bị gửi ra ngoài qua AI không? | Không: AI cục bộ mặc định, LLM ngoài tắt, chỉ dữ liệu tổng hợp đã che; có kill switch có nhật ký. |
| Mất máy chủ thì sao? | Sao lưu hằng ngày, khôi phục thử 82 giây; hạn chế là bản sao lưu chưa ra ngoài máy chủ, đã ghi ở hướng phát triển. |

## Lưu ý về slide (nhóm tự sửa trên Canva nếu kịp)
- Slide 3 liệt kê 7 vai nhân viên, slide 6 và 15 ghi "9 nhóm vai": khi nói nên dùng thống nhất "9 nhóm vai nhân viên và cư dân" như khóa luận.
- Slide 7 ghi "Kết hợp văn bản pháp lý…" nhưng chưa nêu tên văn bản; khi nói nêu Luật Nhà ở và TT 05/2024/TT-BXD (theo plan slide).
- Slide 25 có câu "Bản online thiếu tiền nước do dữ liệu": nếu demo, tránh mở hóa đơn tiền nước trên online.
