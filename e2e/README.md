# L0B-13 phần 1 — E2E Chromium

Brief §6 T08-L0B-13, queue §3.4, D-101 Q8. Chỉ kiểm nền đăng nhập/shell/403, chưa phải toàn bộ
SC-101 hay DEMO-01 (success-criteria §3); phần 2 chờ các lát nghiệp vụ tương ứng.

## Chạy

Yêu cầu: Node theo `.nvmrc`, Docker Compose đang chạy, OpenSSL sẵn có (Linux hoặc bản đi kèm Git for Windows).
Runner không tải/cài thêm công cụ. Cài package/browser đã được D-101 duyệt:

```powershell
npm ci
npx --no-install playwright install chromium
npm run e2e
# Có thể chạy riêng một ca; mỗi lệnh vẫn tạo DB + seed mới:
npm run e2e -- --grep "accountant is denied"
```

CI dùng `playwright install --with-deps chromium`, job riêng `e2e / chromium`; không Firefox/WebKit,
không Dockerfile, không phát hành/deploy. Các action dùng cùng SHA đã có trong CI chính.

## Cách cô lập

- Không cần `.env`, không dùng URL DB của người gọi. Runner tự sinh credential ngẫu nhiên cho cluster
  Compose `sa-e2e-<pid>` mới; DB `smart_apartment_e2e`, bind **127.0.0.1:55448**, dữ liệu trên tmpfs.
  Cổng đang bận thì fail; không kết nối lại hoặc reset DB đang chiếm cổng. Mỗi run `db:reset` + seed
  hiện hành nên không phụ thuộc dữ liệu của lần trước. Không chạy hai run trên cùng host cùng lúc.
- Seed hiện hành là dữ liệu tổng hợp. Runner đổi hash mật khẩu seed sang mật khẩu mới của run, giữ ở RAM/env
  trong các tiến trình test; không in mật khẩu, không ghi file storageState/credential. Cookie vẫn HttpOnly/Secure/Lax.
- API khởi động mới, chỉ bind loopback với cổng tạm. Node HTTPS proxy phục vụ web build và `/api` cùng origin;
  certificate localhost tự ký trong thư mục temp, xóa key/cert sau run. Dùng OpenSSL config riêng để không phụ thuộc
  `OPENSSL_CONF` của máy. Không chỉnh trust store, không hạ TLS/cookie/CSRF của app.
- `ignoreHTTPSErrors` chỉ áp dụng context test cho certificate localhost của runner. Điều này không thay nghiệm thu
  CA LAN/điện thoại thật của L0B-11/L0B-7; proxy Node của test cũng không kiểm cấu hình Caddy.
- Mỗi test có BrowserContext mới, không chia sẻ đăng nhập; một worker, không retry, không yêu cầu test khác chạy trước.
  Các ca chỉ thay đổi phiên/audit do đăng nhập/đăng xuất, không sửa vai trò hay dữ liệu nghiệp vụ của ca khác.
- `finally` đóng API/HTTPS và `docker compose down --volumes` cho đúng project của run, kể cả thất bại.
  Kill tiến trình cưỡng bức có thể bỏ qua finally: chỉ dọn project `sa-e2e-<pid>` của run trong log; không dùng lệnh
  prune hoặc dọn project dev/Claude. Thư mục temp giữ API log/error-context để chẩn đoán; không tự upload.

## Kịch bản DEMO (QA 03/12)

`e2e/demo/demo-0N.spec.ts`: một spec cho mỗi DEMO-01…08 (success-criteria §3). Bước chính làm qua giao diện, dữ liệu
nền chuẩn bị qua API; mỗi spec phải kết thúc với danh sách lỗi trang/HTTP 5xx rỗng. Dùng chung `demo/helpers.ts`.
Chạy một spec: `npm run e2e -- demo/demo-02` (D-137: không chạy cả bộ cục bộ). Runner nới giới hạn đăng nhập/ghi
**chỉ cho e2e** vì nhiều tài khoản seed đăng nhập từ một IP. Không đổi mật khẩu, vai hay quan hệ cư trú của tài khoản
seed: các spec dùng chung DB khi chạy cả bộ. Lỗi và phạm vi chưa phủ: `docs/plan/qa-findings-0312.md`.

## Phép kiểm và giới hạn

11 ca nền (đăng nhập/shell/403), ngoài các ca PWA, cư trú và DEMO:

- 10 tài khoản seed bao phủ 9 vai trò (Kỹ thuật có cả tòa A/B): đăng nhập qua UI, shell và mobile/desktop đúng,
  thuộc tính cookie phiên đúng, reload vẫn đăng nhập, logout và reload vẫn ở đăng nhập.
- Kế toán gọi `GET /api/v1/accounts` từ browser với cookie thật ⇒ 403 `FORBIDDEN`; truy cập trang quản trị bị UI từ chối.
  Phép kiểm API độc lập với việc UI giấu menu, không mock API/Policy.

Screenshot/video/trace đều tắt; outputDir ở temp ngoài repo. Reporter chỉ tên ca (mã tài khoản tổng hợp), không chứa credential.
Runner chạy typecheck riêng cho `e2e/`/config trước khi tạo DB. Kiểm style ngoài lệnh lint/format chính:

```powershell
npx --no-install eslint e2e playwright.config.mts
npx --no-install prettier --check e2e playwright.config.mts .github/workflows/e2e.yml
```

Không kết luận về iPhone/Safari, camera/PWA, nhiều vai trên cùng tài khoản, luồng buộc đổi mật khẩu CR-004,
hay DEMO-01 đầy đủ. Các ca nghiệp vụ sẽ bổ sung ở L0B-13 phần 2 khi endpoint/màn hình đã merge.

## Nguồn kỹ thuật

Đối chiếu 31/10/2026: [cấu hình Playwright](https://playwright.dev/docs/test-configuration),
[context options](https://playwright.dev/docs/test-use-options), [web server](https://playwright.dev/docs/test-webserver).
Runner quản lý server/DB riêng để reset seed và giữ credential ngoài file, thay vì tái dùng server dev đang chạy.

## Checkpoint

- Đã làm: bản ghim Playwright, Chromium, runner cô lập DB/TLS, login/shell/403, job CI riêng.
- Quyết định: không thay constraint hoặc package khác, không làm L0B-10/DEMO-01 phần 2.
- Còn mở: Claude review cấu hình CI và runner; thời gian job CI được ghi trong PR sau run.
- Bước tiếp: review/re-check/merge theo AGENTS.md; bổ sung DEMO-01 khi đủ lát, thiết bị thật theo checklist PWA.
