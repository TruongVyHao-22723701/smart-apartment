# L0B-7 — PWA và khung ngoại tuyến

Phạm vi: brief §6 T08-L0B-7, queue §3.5, ui-flows §8–9, NFR-13 (phần khung), D-101 Q4.
Không thêm package. Màn hình nhập bù nghiệp vụ thuộc lát QR/sự cố tương ứng.

## Cách chạy và kiểm tự động

```powershell
npm ci
npm run test -w apps/web
npm run test -w apps/api -- test/health.test.ts
npm run build
```

`pwaShell` phát `sw.js` và hai biểu tượng PNG từ `src/pwa/`; manifest được Vite sao chép từ `public/`.
Chỉ bản production đăng ký SW, tại `/sw.js`, scope `/`, `updateViaCache: none`. Chạy bản build qua
HTTPS LAN theo [hướng dẫn demo](../../../../ops/https/README.md); `vite dev` không đăng ký SW.
`start_url: /` đi qua SessionRoutes để vào shell theo vai trò, không gắn user/căn/PII vào URL.

- Allowlist cache lấy từ build (HTML/JS/CSS/phông chữ, manifest, biểu tượng); không mở rộng theo URL runtime.
  API, tệp, lệnh ghi, URL có query, origin khác và tài sản không có trong build không qua cache handler.
  HTML luôn ghim theo phiên bản để không trộn HTML mới với chunk cũ; tài sản dùng stale-while-revalidate.
- API có `Cache-Control: no-store` từ middleware trước guard/filter, kể cả 404/503. Fetch API phía web cũng
  dùng `cache: no-store`. Không có IndexedDB, localStorage, queue ngoại tuyến hoặc tự gửi lại lệnh ghi.
- Lỗi mạng API bật băng ngoại tuyến ngay. Probe `/api/v1/health` lỗi hai lần, cách nhau ít nhất 5 s, cũng bật băng.
  `online`/`offline` chỉ kích probe; chỉ probe thành công mới mở lại nút ghi. Một fieldset khóa toàn bộ điều khiển
  nhập/ghi trong app; nút kiểm kết nối và hướng dẫn cài đặt vẫn dùng được.
- Khóa thao tác chưa rõ gồm method/path/key ở RAM; cùng key thử lại không tăng số đếm. 5xx, hủy lệnh ghi hoặc
  mất thân phản hồi cũng có thể là lost ACK. Thao tác chưa hề gửi khi đang offline không được tính là chưa rõ.
  Không có key thì mỗi request là một thao tác riêng. Thành công với cùng key hoặc đối soát nhật ký mới xóa số đếm.
  Nút "Đã đối soát nhật ký…" yêu cầu người dùng xác nhận toàn bộ trước khi xóa đếm; không tạo bản ghi nhập bù.
- Cảnh báo `beforeunload` khi còn lệnh đang gửi/chưa rõ; trình duyệt quyết định lời nhắc và có thể không hiện
  trên thiết bị di động. Không dựa vào cảnh báo này để bảo toàn dữ liệu; đóng trang mất RAM.
- Logout/401 ngoài login/`auth/me` trả id khác làm mới cây React, xóa nháp/CSRF ở các provider cũ và số đếm.
  Response còn chạy của identity cũ bị bỏ, tránh đưa dữ liệu cũ vào phiên mới. Không lưu response/payload vào store.
- SW chờ người dùng chọn "Tải lại", không tự ngắt biểu mẫu. Tải lại bị khóa khi còn lệnh đang gửi/chưa rõ.
  Những tab khác chỉ hiện lời nhắc, không tự reload. Khi toàn bộ tab cũ đã đóng, lifecycle chuẩn có thể kích hoạt bản mới.

Các test VM kiểm đúng source worker với cache giả, gồm cả cache bị chèn API; test runtime kiểm probe, lost ACK,
key trùng, reset identity và response đến muộn; test React kiểm khóa điều khiển và xóa nháp. Các test này không
chứng minh cài đặt/CacheStorage trên WebKit hay Chromium thật.

## Kiểm trên điện thoại thật — NOT RUN

Người dùng thực hiện với dữ liệu seed, Android Chrome và iPhone Safari (ghi model/OS/browser vào PR):

1. Chạy profile `demo`, cài và tin cậy CA LAN theo `ops/https`; mở HTTPS không có cảnh báo chứng chỉ.
2. Android: menu Chrome → Cài đặt ứng dụng. iPhone: Safari → Chia sẻ → Thêm vào Màn hình chính.
   Mở biểu tượng, chụp màn hình standalone và trang hướng dẫn "Cài ứng dụng". HTTPS localhost trên PC không thay bằng chứng này.
3. Đăng nhập bằng seed, mở trang, tắt Wi-Fi/dữ liệu. Băng mất mạng xuất hiện; nút ghi bị khóa; không tự gửi lại
   khi có mạng. Kiểm reload ngoại tuyến chỉ hiển thị vỏ, không lấy PII từ đĩa.
4. Trong DevTools/Remote Web Inspector kiểm CacheStorage chỉ có vỏ; `/api/v1/auth/me`, `/api/v1/health`,
   `/api/v1/accounts`, `/files/*` không xuất hiện. Kiểm request không có API response từ service worker.
5. Với consumer ghi có Idempotency-Key: mô phỏng mất ACK, có mạng lại thử cùng key hoặc đối soát nhật ký;
   chỉ một bản ghi. Consumer QR/tiền và biểu mẫu nhập bù đầy đủ sẽ kiểm tiếp ở lát tương ứng.
6. Deploy/build bản khác, quay lại tab; thấy "Có bản mới" nhưng trang không tự reload. Chọn tải lại sau khi
   đã lưu/đối soát. Đổi tài khoản/logout phải xóa nháp đang mở và số đếm, không hiện dữ liệu của người trước.

Chưa nghiệm thu camera/QR, cài đặt điện thoại hoặc Web Push; camera/QR thuộc L0B-8.

## Web Push opt-in (D-135, kênh ngoài của FR-NTF-05)

- Cư dân tự bật/tắt ở trang "Thông báo của tôi"; chỉ hỏi quyền khi bấm nút. Nút ẩn khi máy chủ tắt cờ hoặc
  người dùng không đủ điều kiện. Cần bản build qua HTTPS (có service worker); iPhone cần "Thêm vào Màn hình chính".
- Chỉ ba loại: cập nhật phản ánh của mình, nhắc phí, cảnh báo khẩn; chữ chung, không số tiền, không PII (D-022).
- Đăng xuất thì gỡ đăng ký của thiết bị trước (tối đa 3 s, lỗi không chặn đăng xuất).
- Worker: `push` luôn hiện một thông báo; bấm vào chỉ mở đường dẫn cùng origin (sai thì `/notifications`), focus
  cửa sổ đang đúng đường dẫn hoặc mở cửa sổ mới, không điều hướng tab đang mở.

Kiểm trên điện thoại thật (Android Chrome, iPhone đã cài PWA; bật, nhận, bấm, tắt, đăng xuất) — NOT RUN.

## Nguồn kỹ thuật

Đối chiếu 31/10/2026: [vòng đời SW và waitUntil](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers),
[updateViaCache](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/updateViaCache),
[manifest và biểu tượng](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable).
Các nguồn này hướng dẫn API; bằng chứng nghiệm thu thiết bị vẫn phải do nhóm cung cấp.

## Checkpoint

- Đã làm: manifest, biểu tượng, worker viết tay, băng offline/update, đếm RAM, reset phiên, no-store và test.
- Quyết định: không đổi constraint, không thêm package; không coi phần khung là toàn bộ NFR-13 đã đạt.
- Còn mở: nghiệm thu Android/iPhone thật, consumer nhập bù/đối soát ở lát nghiệp vụ.
- Bước tiếp: Claude review PR, người dùng bổ sung bằng chứng thiết bị; E2E phần 1 theo queue sau #76.
