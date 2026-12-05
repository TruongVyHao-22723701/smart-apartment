# Hướng UI/UX và motion — v0.1 (D-114, D-115)

Trạng thái: hướng đã duyệt (D-114, D-115, 31/10/2026). Mọi giá trị số là **điểm khởi đầu, chưa đo trên thiết bị thật**. Chưa có mã. Mỗi prototype cần brief và D-002 lift riêng. Nền: `ui-flows-v0.1.md` §1, §9; `apps/web/src/ui/`.

## 1. Ràng buộc đã xác minh

| Mục         | Nội dung                                                                              | Nguồn                                        |
| ----------- | ------------------------------------------------------------------------------------- | -------------------------------------------- |
| Stack       | React + TS + Tailwind, Responsive Web/PWA; native DEFERRED                            | `architecture-decision-v0.1.md` §6 (ADR-P01) |
| Android     | Giữ PWA, đóng gói APK sau (D-115); cần cùng LAN + HTTPS demo `L0B-11`                 | D-115                                        |
| Quy ước UX  | chữ ≥ 16 px (BV/KY 18), vùng chạm ≥ 48 px, tương phản ≥ 4.5:1, 4 trạng thái danh sách | `ui-flows-v0.1.md` §1                        |
| Ghi tiền/QR | chỉ hiện kết quả sau khi server trả lời; trạng thái CHƯA RÕ không gọi "chưa ghi"      | `ui-flows-v0.1.md` §1 U4, §3.9               |
| Chưa duyệt  | Web Push, haptic, dark mode, bộ icon, font                                            | `ui-flows-v0.1.md` §9, §10.4                 |

## 2. Định hướng thị giác ("editorial ấm", D-168 thay bản "quiet operational" của D-114)

- Palette (token trong `apps/web/src/ui/tokens.css`): nền giấy kem `canvas #f4f1ea`, mặt `surface #faf8f3`, `wash #ebe5d8`;
  mực `ink #2b2118`, chữ phụ `muted #6b5d4f`, kẻ mảnh `line #d6cdbd`, viền control `line-strong #8a7b69`; điểm nhấn đất nung
  `accent #b5532e` (nền nút, chữ serif lớn), chữ nhỏ màu nhấn dùng `accent-strong #96421f`; sidebar mực tối chữ kem.
  Trạng thái: success / warning / danger / info, mỗi loại có `-text` (chữ) và `-soft` (nền). Thang `teal-*`, `slate-*`,
  `red-*`, `amber-*` của Tailwind được ánh xạ lại sang palette này; mã mới dùng tên ngữ nghĩa.
- Chữ: tiêu đề `h1`/`h2`, số lớn, thương hiệu = Cormorant Garamond 600 (serif); thân, form, bảng = Be Vietnam Pro. Tự host
  `@fontsource` (latin + vietnamese), không gọi Google Fonts. Kicker chữ hoa nhỏ (`kicker`) trên tiêu đề trang.
- Nền phẳng, viền hairline; shadow chỉ cho lớp nổi (dialog, sheet). Không glassmorphism, không card lồng card; dữ liệu
  dạng bảng thì dùng bảng kẻ mảnh, tiêu đề cột chữ hoa nhỏ màu `muted`.
- Màu mang nghĩa nghiệp vụ (chip `ui-flows` §3.2), luôn kèm chữ; một hành động chính mỗi màn (nút đất nung), nút phụ viền mực.
- Góc gần vuông: mọi mức radius (sm, control, sheet và thang Tailwind) = 2 px, `rounded-full` chỉ cho chấm tròn (vòng 2, 05/12); spacing thang 4 px; elevation 0/1/2.
- Sidebar mực tối giữ trên mọi trang đã đăng nhập (`AppShell` là layout route), menu chia nhóm theo mảng việc, mục đang mở có gạch đất nung (vòng 2, 05/12). Desktop (mọi vai trò, ≥ lg): sidebar cố định bên trái + bảng đặc. Dưới lg: thanh trên cùng có nút "Menu" mở danh sách; trang "Đổi mật khẩu" đứng riêng (C4C-06).
- **Ngoại lệ có chủ đích của §8:** màn đăng nhập dùng ảnh tòa chung cư (Unsplash License, nguồn ở
  `apps/web/public/img/CREDITS.md`) phủ lớp fade mực theo đường chéo; chỉ màn này, không lặp ở màn nghiệp vụ.
- WCAG AA đã đo (tỷ lệ tương phản): ink/canvas 13.96, muted/canvas 5.63, muted/wash 5.06, accent-strong/canvas 6.01,
  trắng/accent 4.95, kem/sidebar 13.96, success-text 5.48, warning-text 6.03, danger-text 5.71, line-strong/surface 3.87 (UI).

## 3. Motion

Quy tắc: ưu tiên `transform`/`opacity`; ngắt/đảo chiều được; không chặn input; không animate số tiền, chart, KPI (đổi giá trị tức thì).

| Token              | Giá trị khởi đầu                                      | Dùng cho                  |
| ------------------ | ----------------------------------------------------- | ------------------------- |
| `motion-instant`   | 80–100 ms                                             | nhấn, hover               |
| `motion-fast`      | 150 ms                                                | chip, toggle, tooltip     |
| `motion-standard`  | 200–250 ms                                            | panel, tab, filter        |
| `motion-complex`   | 300–350 ms                                            | shared-element, sheet     |
| easing ra / vào    | `cubic-bezier(0.2,0,0,1)` / `cubic-bezier(0.4,0,1,1)` | chuyển không dùng spring  |
| spring UI          | stiffness 400, damping 38, mass 1                     | indicator, layout         |
| spring sheet       | stiffness 300, damping 32                             | bottom sheet              |
| stagger            | ≤ 30 ms, tối đa 6 phần tử, chỉ lần vào đầu            | không dùng trong bảng đặc |
| gesture đóng sheet | > 30% chiều cao hoặc > 500 px/s                       | bottom sheet              |

Chọn: shared-element list → detail, tab/sidebar indicator, layout change danh sách ngắn, bottom sheet, skeleton → content, stepper đơn giản. Hoãn: swipe action, pull-to-refresh. Bỏ: hero lớn, Rive, haptic.

Reduced motion: `MotionConfig reducedMotion="user"` + `@media (prefers-reduced-motion: reduce)`; thay chuyển vị trí bằng fade ≤ 150 ms; mọi trạng thái đọc được khi không có animation.

## 4. Triển khai

- CSS cho hover/focus/chip. `motion` (React) chỉ cho shared-element, layout, drag; dùng `LazyMotion` + `domMax`. Số đo bundle từ docs Motion (gzip, chưa đo trong repo): `m` + `LazyMotion` ≈ 5 kB, `domMax` +38 kB.
- Chỉ một thư viện animation. Mã mẫu từ Motion Primitives, Animate UI, React Bits chỉ để tham chiếu và viết lại theo token dự án; kiểm LICENSE trong repo trước khi chép.
- Không cài `motion` trước khi brief slice nêu phiên bản ghim.

## 5. Prototype (Conceptual, cần brief và D-002 lift)

|             | A: Web                                                                            | B: Mobile PWA (KY)                                       |
| ----------- | --------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Luồng       | danh sách sự cố/ticket → chi tiết → đổi trạng thái (XS-01, XS-03, `ReasonDialog`) | KY-01 → KY-02 → KY-03 (`ui-flows` §6.9)                  |
| Motion      | shared-element 300 ms, chip 150 ms, skeleton → content                            | tab dưới có indicator, sheet kéo đóng, chip hoàn tất     |
| Focus       | mở panel vào panel; Esc trả focus về hàng                                         | nút "Đóng" luôn có, không bắt buộc gesture               |
| Kiểm        | không layout shift, đảo chiều giữa chừng không giật, U4 giữ nguyên                | Android Chrome thật; vùng chạm ≥ 48 px; chưa kiểm iPhone |
| Độ phức tạp | trung bình                                                                        | trung bình–cao                                           |

## 6. Kiểm chứng

60 FPS là **mục tiêu**, chưa phải kết quả đo. Đo bằng Chrome DevTools Performance và thiết bị Android thật; ghi số đo vào `docs/poc/` khi có.

## 7. Còn mở

Dark mode, bộ icon, font tiếng Việt, license các mã mẫu, kế hoạch đóng gói APK (Capacitor hay TWA; cần consent và brief riêng).

## 8. Checklist cho agent và review (mọi PR frontend)

Anti-slop:

- [ ] Không gradient trang trí (trừ fade ảnh màn đăng nhập, D-168), glassmorphism/blur, glow, card lồng card, icon bọc ô tròn lặp lại.
- [ ] Radius, spacing, màu lấy từ token; không giá trị riêng cho một màn hình.
- [ ] Màu trạng thái mang nghĩa nghiệp vụ và luôn kèm chữ/icon.
- [ ] Không KPI/chart trang trí hoặc dữ liệu giả; một hành động chính mỗi màn hình.
- [ ] Đủ 4 trạng thái (tải, rỗng, lỗi, có dữ liệu) và trạng thái quyền.

Motion:

- [ ] Dùng token §3; chỉ `transform`/`opacity`; ngắt/đảo chiều được; không layout shift.
- [ ] Không animate số tiền, chart, KPI; kết quả ghi chỉ hiện sau khi server trả lời (U4).
- [ ] Có reduced-motion và thao tác bằng bàn phím; focus trả đúng chỗ khi đóng panel/dialog.
- [ ] Không animation liên tục ngoài màn hình; không stagger trong bảng đặc.
- [ ] Hiệu năng chỉ báo "đạt" khi có số đo (DevTools/thiết bị Android thật), nếu không ghi NOT RUN.

## Checkpoint

- Đã xong: tài liệu hướng; D-114, D-115.
- Quyết định: Direction B; APK qua PWA.
- Mở: §7.
- Tiếp: brief cho Prototype A (cần D-002 lift và consent gói `motion`).
