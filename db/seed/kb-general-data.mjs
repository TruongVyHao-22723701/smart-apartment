// Pure data of the general knowledge pack (kb-general.mjs, D-184): project-wide approved documents that give the
// assistant something to read. All synthetic (D-022): no unit codes, phone numbers, e-mails or real names. Rules are
// typical of a Vietnamese apartment building and are NOT the rules of any real building.
export const LOCK_KEY = 'sa_kb_general_seed';
/** Business day the documents take effect (Vietnam, D-071); fixed, never read from the clock. */
export const EFFECTIVE_FROM = '2026-12-06';
export const CREATED_AT = '2026-12-06T08:00:00+07:00';

export const KB_GENERAL_DOCS = [
  {
    code: 'GEN-NQ-01',
    title: 'Nội quy chung cư (tổng hợp)',
    body: `## Nguyên tắc chung
Cư dân, người thuê và khách có trách nhiệm giữ gìn trật tự, vệ sinh và an toàn chung của tòa nhà.

## Khu vực chung
Hành lang, sảnh, cầu thang bộ và thang máy là lối đi chung: không để đồ đạc, giày dép, xe đạp hay vật dụng cá nhân làm cản trở lối thoát hiểm.

## Phản ánh và xử lý vi phạm
Mọi vi phạm hoặc sự cố được gửi qua mục Phản ánh trong ứng dụng. Ban quản lý nhắc nhở lần đầu, lập biên bản khi tái phạm và có thể áp dụng biện pháp theo quy chế quản lý sử dụng nhà chung cư.`,
  },
  {
    code: 'GEN-NQ-02',
    title: 'Giờ yên tĩnh và tiếng ồn (tổng hợp)',
    body: `## Giờ yên tĩnh
Giờ yên tĩnh là từ 22:00 đến 06:00 sáng hôm sau. Trong khung giờ này không mở nhạc lớn, không karaoke, không khoan đục hay di chuyển đồ nặng gây tiếng động.

## Tiệc và sinh hoạt đông người
Tiệc tại căn hộ cần giữ âm lượng vừa phải và kết thúc trước 22:00. Tiệc lớn nên đăng ký trước với Ban quản lý.

## Khi bị làm phiền
Hãy nhắc nhở lịch sự trước. Nếu tiếp diễn, gửi phản ánh trong ứng dụng kèm thời điểm xảy ra để Ban quản lý xử lý.`,
  },
  {
    code: 'GEN-NQ-03',
    title: 'Đổ rác và phân loại rác (tổng hợp)',
    body: `## Cách phân loại
Rác được chia thành rác sinh hoạt hữu cơ, rác tái chế (giấy, nhựa, kim loại, thủy tinh) và rác nguy hại (pin, bóng đèn, hóa chất). Rác nguy hại không bỏ chung với rác sinh hoạt.

## Cách đóng gói
Rác phải được buộc kín trong túi trước khi mang ra. Không vứt rác qua cửa sổ, ban công hay xuống hành lang.

## Nơi đổ và thời gian
Mang rác đến phòng rác của từng tầng hoặc điểm tập kết ở tầng hầm theo hướng dẫn dán tại đó. Không để túi rác trước cửa căn hộ qua đêm. Vật dụng cồng kềnh (giường, tủ, nệm) cần báo Ban quản lý để được hướng dẫn.`,
  },
  {
    code: 'GEN-NQ-04',
    title: 'Nuôi thú cưng (tổng hợp)',
    body: `## Điều kiện nuôi
Cư dân được nuôi thú cưng nhỏ với điều kiện không gây mất vệ sinh, tiếng ồn hay nguy hiểm cho người khác. Thú cưng cần được tiêm phòng đầy đủ.

## Khi ra khỏi căn hộ
Chó phải có dây dắt và rọ mõm khi đi trong khu vực chung. Khi dùng thang máy, hãy bế hoặc giữ chặt thú cưng, nhường lối cho người khác nếu họ không thoải mái.

## Vệ sinh
Chủ nuôi phải dọn ngay chất thải của thú cưng ở khu vực chung. Không thả thú cưng ở sảnh, hồ bơi, phòng gym và khu vui chơi trẻ em.`,
  },
  {
    code: 'GEN-NQ-05',
    title: 'Gửi xe và thẻ xe (tổng hợp)',
    body: `## Đăng ký
Xe ô tô, xe máy và xe đạp của cư dân phải được đăng ký với Ban quản lý để được cấp thẻ hoặc nhãn gửi xe. Số lượng xe mỗi căn hộ theo giới hạn do Ban quản lý cấu hình.

## Quy tắc đỗ xe
Đỗ đúng khu vực và vạch kẻ, không chắn lối đi, lối thoát hiểm hay trụ chữa cháy. Xe máy không đi vào sảnh và hành lang.

## Mất thẻ và thay đổi
Khi mất thẻ hoặc đổi xe, báo Ban quản lý để khóa thẻ cũ và cấp thẻ mới. Mức phí gửi xe xem trong bảng giá hiện hành của chung cư.`,
  },
  {
    code: 'GEN-NQ-06',
    title: 'Phòng cháy chữa cháy (tổng hợp)',
    body: `## Phòng ngừa
Không hút thuốc trong khu vực chung, không đốt nến hay đốt vàng mã trên ban công, không đấu nối điện quá tải. Không chất đồ dễ cháy ở hành lang và cầu thang.

## Khi có báo cháy
Giữ bình tĩnh, không dùng thang máy, thoát xuống bằng cầu thang bộ theo biển chỉ dẫn và tập trung ở điểm tập kết ngoài tòa nhà. Gọi số khẩn cấp 114 khi có đám cháy.

## Thiết bị
Không tự ý tháo, che hoặc làm hỏng đầu báo khói, vòi chữa cháy và bình chữa cháy. Phát hiện thiết bị hỏng hãy báo Ban quản lý ngay.`,
  },
  {
    code: 'GEN-NQ-07',
    title: 'Sử dụng thang máy (tổng hợp)',
    body: `## Quy tắc chung
Nhường người già, trẻ nhỏ và người khuyết tật. Không để cửa thang máy mở quá lâu, không nhảy hay làm rung thang.

## Chuyển đồ đạc
Đồ lớn, đồ nặng cần đăng ký trước với Ban quản lý và dùng thang hàng trong khung giờ được phép. Không dùng thang khách để chuyển vật liệu xây dựng.

## Sự cố
Khi thang bị kẹt, bấm nút liên lạc khẩn trong thang, không tự mở cửa. Báo Ban quản lý để kỹ thuật xử lý.`,
  },
  {
    code: 'GEN-NQ-08',
    title: 'Sử dụng tiện ích chung (tổng hợp)',
    body: `## Đặt chỗ
Các tiện ích như hồ bơi, phòng gym, phòng sinh hoạt cộng đồng và khu BBQ có thể phải đặt trước trong ứng dụng. Giờ mở cửa, sức chứa và hạn mức mỗi lượt xem tại thông tin từng tiện ích.

## Khi sử dụng
Giữ vệ sinh, trả lại dụng cụ đúng chỗ, trang phục phù hợp. Trẻ em dưới độ tuổi quy định cần người lớn đi cùng.

## Hủy và không đến
Nếu không dùng được, hãy hủy trước thời hạn quy định để người khác có chỗ. Nhiều lần không đến có thể bị tạm hạn chế đặt chỗ.`,
  },
  {
    code: 'GEN-NQ-09',
    title: 'Thanh toán phí và công nợ (tổng hợp)',
    body: `## Các khoản phí
Mỗi kỳ cư dân thường có phí quản lý, phí gửi xe và tiền nước. Thông báo phí được gửi trong ứng dụng khi kỳ được phát hành.

## Hạn thanh toán
Hãy thanh toán trước hạn ghi trên thông báo phí. Sau hạn, khoản chưa trả được tính là công nợ quá hạn và Ban quản lý sẽ nhắc qua ứng dụng.

## Cách thanh toán
Chuyển khoản theo nội dung hướng dẫn trên thông báo và gửi minh chứng nếu hệ thống yêu cầu. Khi thắc mắc về khoản thu, gửi phản ánh để kế toán kiểm tra và đối soát.`,
  },
  {
    code: 'GEN-NQ-10',
    title: 'Sửa chữa và thi công trong căn hộ (tổng hợp)',
    body: `## Đăng ký thi công
Mọi hạng mục sửa chữa, cải tạo cần thông báo Ban quản lý trước và được chấp thuận. Không làm thay đổi kết cấu chịu lực, hệ thống điện nước chung hay mặt ngoài tòa nhà.

## Giờ làm việc
Chỉ thi công gây ồn trong khung giờ ban ngày do Ban quản lý quy định, không làm vào giờ yên tĩnh, ngày Chủ nhật và ngày lễ.

## Vật liệu và rác thi công
Vật liệu được vận chuyển bằng thang hàng, có che chắn. Chủ căn hộ chịu trách nhiệm thu dọn rác xây dựng, không đổ chung vào phòng rác sinh hoạt.`,
  },
  {
    code: 'GEN-NQ-11',
    title: 'Khách ra vào (tổng hợp)',
    body: `## Đăng ký khách
Khách đến thăm được tạo mã QR khách trong ứng dụng, bảo vệ quét mã tại cổng. Khách không có mã cần được cư dân xác nhận với bảo vệ.

## Khách lưu trú
Khách ở lại qua đêm cần được thông báo với Ban quản lý theo quy định về tạm trú. Cư dân chịu trách nhiệm về hành vi của khách.

## Nhân viên giao hàng và dịch vụ
Người giao hàng để hàng tại quầy bảo vệ hoặc nhận ở sảnh theo hướng dẫn của tòa nhà. Thợ sửa chữa cần đăng ký trước.`,
  },
];
