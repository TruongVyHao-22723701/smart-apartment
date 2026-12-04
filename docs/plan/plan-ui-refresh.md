# Plan làm mới UI/UX toàn hệ thống (FE-UI-01) — 05/12/2026

**Nguồn:** yêu cầu người dùng 05/12/2026 (USER DECISION: đổi phong cách toàn bộ frontend theo vibe trang tham khảo
`https://tiembanquyen.com`, làm lại màn đăng nhập có ảnh nền chung cư + đường chéo/fade). Thay phần "Định hướng thị giác" của
`docs/design/ui-motion-direction-v0.1.md` §2 (D-114); §3 motion và §8 checklist (trừ ngoại lệ ở mục 4) vẫn giữ.
**Hạn:** code freeze 18h 05/12, trình bày GVHD 22h 05/12. PR-1 trước ~10h, PR-2 trước ~16h.

## 1. Phân tích trang tham khảo (FACT, đo bằng computed style 05/12)

| Thuộc tính | Giá trị trang mẫu                                                                                         |
| ---------- | --------------------------------------------------------------------------------------------------------- |
| Nền        | giấy kem `#f4f1ea`, mặt phụ `#faf8f3`, wash `#ebe5d8`                                                     |
| Chữ        | mực nâu `#2b2118`, chữ phụ `#6b5d4f`, đường kẻ `#d6cdbd` (hairline)                                       |
| Điểm nhấn  | đất nung `#b5532e` (nút chính, chữ nghiêng nhấn trong tiêu đề)                                            |
| Khối tối   | hero/footer nền `#2b2118`, chữ kem                                                                        |
| Font       | tiêu đề **Cormorant Garamond** 600 (72/40 px, letter-spacing âm); thân **Lora**                           |
| Hình khối  | radius 4 px, gần như không shadow, viền mảnh, nhiều khoảng trắng                                          |
| Bố cục     | kicker chữ nhỏ trên tiêu đề, dải số liệu lớn bằng serif, danh sách dạng hàng có kẻ mảnh thay vì card nặng |

Cảm giác: editorial, ấm, sang, "boutique". Hợp với chung cư nếu giữ được độ đọc cho màn nghiệp vụ dày dữ liệu.

## 2. Hướng thiết kế cho Smart Apartment (PROPOSAL, mặc định đã chọn)

1. **Palette token** (thay teal/slate hiện tại): canvas `#f4f1ea`, surface `#faf8f3`, wash `#ebe5d8`, ink `#2b2118`,
   muted `#6b5d4f`, line `#d6cdbd`, accent `#b5532e` (hover `#96421f`), sidebar/khối tối `#2b2118` chữ kem.
   Trạng thái nghiệp vụ giữ nghĩa, chỉnh cho hợp tông: success `#5e8c61`, warning `#a06a14`, danger `#c04a3a`, info `#4a6a85`.
   Mọi cặp chữ/nền phải đạt WCAG AA (đo, ghi kết quả trong PR).
2. **Font:** tiêu đề, số liệu lớn, thương hiệu = Cormorant Garamond; **thân, form, bảng = Be Vietnam Pro** (sans, đọc tốt dấu
   tiếng Việt và số trong bảng dày) thay cho Lora. Lý do: bảng công nợ/phiếu/chỉ số dùng serif nhỏ khó đọc. Self-host qua
   `@fontsource/*` (D-133, pin version, subset `vietnamese` + `latin`), không gọi Google Fonts (PWA offline, D-022).
3. **Hình khối:** radius sm 4 / control 6 / sheet 12; viền hairline; shadow chỉ cho lớp nổi; nút chính nền đất nung chữ trắng,
   nút phụ viền mực.
4. **Shell:** desktop sidebar nền mực tối chữ kem, mục đang chọn gạch đất nung; header mảnh; tiêu đề trang serif + kicker.
   Mobile (RES/BV/KY): tab dưới nền surface, tiêu đề serif.
5. **Màn đăng nhập (ngoại lệ có chủ đích của §8 "không gradient trang trí"):** nửa trái/toàn nền là ảnh tòa chung cư,
   phủ lớp fade mực `#2b2118` → trong suốt theo **đường chéo**; khối đăng nhập nền giấy kem nằm trước, tiêu đề serif lớn
   kiểu "Kết nối cộng đồng. _Quản lý mỗi ngày._" (chữ nghiêng đất nung). Mobile: ảnh thành dải trên, form bên dưới.
   Ảnh: tìm ảnh chung cư giấy phép tự do (Unsplash/Pexels License), ghi nguồn + tác giả trong `apps/web/public/img/CREDITS.md`,
   tự host, nén WebP ≤ 200 KB, có `alt`; nếu không tìm được ảnh phù hợp thì vẽ minh họa SVG tòa nhà. Tham khảo thêm 2–3 mẫu login
   split/diagonal miễn phí (chỉ lấy ý tưởng bố cục, không chép mã/ảnh không rõ giấy phép).
6. **Giữ nguyên:** luồng, route, API, nhãn/role/aria mà test và e2e dựa vào; không thêm dữ liệu giả/KPI trang trí.

## 3. Cách làm (ít conflict, an toàn trước freeze)

- **PR-1 (nền tảng):** `apps/web/src/ui/tokens.css` (`@theme`: màu, font, radius), font self-host, component chung trong
  `apps/web/src/ui/*`, `app/RoleShell.tsx`, `features/auth/LoginPage.tsx` + ảnh. Ánh xạ lại thang `teal-*`/`slate-*` của Tailwind
  sang palette mới trong `@theme` để ~300 class cứng ở các màn đổi màu ngay mà không sửa từng tệp.
- **PR-2 (quét màn hình):** đi qua từng nhóm `features/*` (res, debt, pay, fee, tkt, ntf, amn, vehicle, meter, mnt, admin, config,
  ops, anomaly, faq, qr…): thay class màu cứng bằng token ngữ nghĩa, tiêu đề trang serif, bảng kẻ mảnh, trạng thái rỗng/lỗi đồng bộ.
- Mỗi PR: `typecheck`, `lint`, `format:check`, test web liên quan; CI `checks` là cổng; `sync:main` trước khi báo xong; tự review
  (không cần opus: không đụng auth/tiền); merge theo D-110. Chụp ảnh trước/sau các màn chính (desktop 1366 + mobile 375) đính PR.
- Ghi quyết định đổi hướng thị giác bằng `declog.py add-decision` (USER DECISION 05/12/2026) và cập nhật §2 của
  `ui-motion-direction-v0.1.md` cùng PR-1.

## 4. Rủi ro

| Rủi ro                                     | Xử lý                                                                                                                                  |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Vỡ e2e/test vì đổi cấu trúc DOM            | Không đổi nhãn, role, text; chạy test web cục bộ cho tệp sửa                                                                           |
| Tương phản kém với tông kem/nâu            | Đo AA từng cặp token; chỉnh token, không chỉnh từng màn                                                                                |
| Quá giờ freeze                             | PR-1 đủ để demo đẹp; PR-2 làm theo thứ tự luồng demo (cư dân → công nợ/QR → phản ánh → BQL/KT → còn lại); phần chưa xong ghi follow-up |
| Conflict với PR đang mở (#235, #236, #237) | `sync:main`; chỉ sửa class/bố cục, không đổi logic                                                                                     |

## Checkpoint

- Done: phân tích trang mẫu, hướng thiết kế, cách chia PR.
- Open: người dùng có thể đổi font thân (mặc định Be Vietnam Pro) hoặc ảnh login sau khi xem PR-1.
- Next: session FE-UI-01 thực hiện PR-1 rồi PR-2.
