# Review — khung L0A-1 (Codex, 30/10/2026)

**Scope:** PR #22, 33 tệp thay đổi: workspace/config, API và web mẫu, Compose,
khởi tạo môi trường, lockfile, thay đổi scanner và dòng tiến độ. Đối chiếu brief
`docs/handoff/codex/slice-00-l0a.md` §3, §4, mục T08-L0A-1 ở §6, §7;
ADR §6 và hợp đồng API §2/§8.16 cho probe và mã tương quan.

**Branch + commit SHA reviewed:**
`claude/l0a-1-skeleton@b51eda21ecd4cbb84c5cfe2219cccc4255216e90`.
PR nguồn: [#22](https://github.com/TruongVyHao-22723701/smart-apartment/pull/22).
Nhánh đầu ra: `codex/review-l0a-1`, tạo từ `origin/main` mới nhất lúc bắt đầu.

**Not reviewed:** tính năng của các task L0A tiếp theo, PoC chưa có, giao diện
trên điện thoại, CI chưa tạo và khả năng khai thác advisory bằng upload.
Không dùng kết quả review này để chấp nhận toàn bộ L0A hoặc thiết kế Gate 3.

**Rule:** không sửa mã PR nguồn hoặc tài liệu APPROVED. Tác giả trả lời từng
finding ở đây; người dùng quyết định. **Kết luận lượt đầu:** cần xử lý RV-01/RV-02.
**Kết luận re-check 30/10/2026:** cả hai finding đã được kiểm chứng sửa xong trên
phiên bản nêu ở mục Re-check; các mục dependency/phạm vi bên dưới vẫn mở.
Không có thay đổi APPROVED nào được tự quyết hoặc thao tác merge.

## Findings

| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Medium | `apps/api/src/platform/logging/logger.params.ts:29`; `apps/api/test/health.test.ts:51` | Logger ghi nguyên URL path do client cung cấp, nên dữ liệu nhạy cảm đặt trong path vẫn vào log, kể cả request 404. Bỏ query/header/body chưa đáp ứng yêu cầu log không PII/mật khẩu của ADR-P10/P14 và brief §7. | FACT: request `GET /api/v1/nonexistent/synthetic-path-marker-ntlog` trả 404; log JSON chứa đúng marker trong `req.path`. Test hiện tại chỉ kiểm query/header của route health hợp lệ. Marker là dữ liệu tổng hợp; không dùng PII thật. | Ghi route template/nhãn cố định do server xác định, dùng nhãn cố định cho route không khớp; tránh ghi lại raw path ở trường khác. Thêm regression test 404 và kiểm marker không xuất hiện trong toàn bộ log thu được. |
| RV-02 | Medium | `.prettierrc.json:1–5`; `package.json:17` | Cấu hình định dạng chưa ổn định với checkout Windows đang dùng `core.autocrlf=true`: lệnh bắt buộc `npm run format:check` thất bại ngay trên bản mã sạch. Bind mount cùng checkout vào container cũng gặp lỗi. | FACT: Git ghi `i/lf w/crlf`; `format:check` exit 1, báo 26 tệp. Cùng lệnh thêm `--end-of-line auto` exit 0, xác nhận nguyên nhân là EOL, không phải sửa nội dung. | Chốt quy ước EOL trong repo bằng `.gitattributes` nếu được cho phép bổ sung tệp; hoặc đặt `endOfLine: auto` trong cấu hình Prettier hiện có. Chạy lại lệnh nguyên bản trên checkout Windows mới; không chỉ chạy formatter trên worktree tác giả rồi báo đạt. |

### Bằng chứng tái lập và môi trường

- Máy review: Windows, Node **22.18.0**, npm **10.9.3**, Docker **27.1.1**,
  Compose **2.29.1**. Host thấp hơn Node ≥ 22.22.2 trong brief;
  `npm ci` cảnh báo `EBADENGINE`. Không nâng Node hay đổi gói trong review.
- Container: Node **22.23.2**, PostgreSQL **17.10**. Dùng image đúng Compose.
- Worktree riêng tạm checkout detached đúng SHA để chạy kiểm tra, sau đó quay
  lại nhánh review từ `origin/main` trước khi viết tệp này. Không sửa code nguồn.
- Stack riêng `smart-apartment-review-l0a-1`; chỉ đổi cổng host bằng override
  ngoài repo: DB **55433**, API **53000**, web **55173**. `-p` tách container,
  mạng và volume khỏi stack tác giả đang chạy. Các dịch vụ dùng Compose nguồn.
- Stack review đã được `down -v` sau kiểm thử; không dừng/xóa stack tác giả.

Tái lập RV-01 trên stack review:

```powershell
curl.exe -s -o NUL -w '%{http_code}' http://127.0.0.1:53000/api/v1/nonexistent/synthetic-path-marker-ntlog
docker logs smart-apartment-review-l0a-1-api-1 --tail 15
```

Kết quả: HTTP `404`; phần liên quan của dòng JSON thực tế:

```json
{"req":{"method":"GET","path":"/api/v1/nonexistent/synthetic-path-marker-ntlog"},"res":{"statusCode":404}}
```

Tái lập RV-02 trên checkout Windows có `core.autocrlf=true`:

```powershell
git ls-files --eol apps/api/src/main.ts .prettierrc.json
npm run format:check
npm run format:check -- --end-of-line auto
```

Lệnh cuối chỉ chẩn đoán nguyên nhân; chưa sửa cấu hình và không thay kết quả
FAIL của lệnh nghiệm thu nguyên bản.

### Kiểm tra đã chạy

| Trạng thái | Lệnh/kiểm tra | Kết quả thực tế và giới hạn |
|---|---|---|
| PASS | `npm ci` | Cài 399 gói từ lockfile, không thay manifest/lockfile; có cảnh báo engine và advisory nêu dưới. |
| PASS | `npm run lint` | ESLint trên `apps` và `scripts/dev` ở host. |
| PASS | `npm run typecheck` | Cả hai workspace ở host. |
| PASS | `npm test` | Host và container đều API 4/4, web 1/1; test DB thật được chạy, không skip. Host được truyền `DATABASE_URL` trỏ DB review cổng 55433, container dùng biến môi trường Compose. |
| PASS | `npm run build` | Nest build và Vite production build trên host; CSS build sinh ra. Không coi đây là nghiệm thu PoC-5 của L0A-10. |
| FAIL | `npm run format:check` | 26 tệp lỗi EOL trên host và container bind mount; RV-02. |
| PASS | `npm run format:check -- --end-of-line auto` | Chẩn đoán EOL; không ghi tệp. |
| PASS | `npm run env:init` | Sinh `.env` local; Git chỉ track `.env.example`. Không ghi mật khẩu vào báo cáo. |
| PASS | `docker compose ... up -d` | Stack review riêng: DB healthy, API/web chạy, không Dockerfile; HTTP health/ready/proxy web đều 200. |
| PASS | Dừng/chạy lại DB thật của stack review | DB dừng: ready 503, health 200; bật lại: ready 200. Không chỉ dùng cổng giả đóng để suy ra kết quả này. |
| PASS | Test request log hiện có | Có mã tương quan; cookie, authorization và marker query trong test không lọt dòng request log. Giới hạn: chưa bao phủ raw path; RV-01. |
| PASS | Đối chiếu dependency | 30 dependency trực tiếp trong ba manifest đều ghim chính xác tên/bản theo brief §4; không thêm package ngoài danh sách. Không coi mọi dependency bắc cầu là đã được kiểm toán. |
| FAIL | `npm audit --json` | 2 báo cáo high cùng một advisory Multer, gồm gói phụ thuộc trực tiếp và bắc cầu; xem phần dưới, chưa chứng minh đường khai thác trong skeleton. |
| PASS | `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1` trên snapshot nguồn | Doc lint 0 ERROR, 2 WARN; decision-log 0 lỗi; scanner không báo secret trong 546 tệp tracked. Đây là scanner cơ bản, không bảo đảm phát hiện mọi bí mật. |
| NOT RUN | CI | L0A-12 chưa nằm trong PR nguồn. |

Lần chạy host test đầu tiên bị lỗi ready 503 do `.env` mới sinh dùng cổng 5433
mặc định, trong khi DB review ở 55433. Sau khi truyền URL đúng qua môi trường,
host test đạt toàn bộ; container test cũng đạt. Không quy lỗi cấu hình kiểm thử
này thành finding của tác giả.

### Dependency và phạm vi cần theo dõi

**FACT:** lockfile dòng 4926 ghim Multer **2.4.0**, phụ thuộc của
`@nestjs/platform-express` **12.1.3** đã duyệt. `npm audit` báo hai high cho
cùng advisory, không phải hai lỗ hổng độc lập.

**SOURCE CLAIM (nguồn sơ cấp, xác minh 30/10/2026):**
[advisory của nhóm Multer](https://github.com/expressjs/multer/security/advisories/GHSA-q7qp-rjg7-q26m)
nêu các bản từ 2.0.0 đến trước 2.5.0 có thể làm tiến trình thoát khi callback
`fileFilter` bất đồng bộ tiếp tục sau khi request bị hủy; bộ lọc đồng bộ là
workaround được công bố. Bản sửa là 2.5.0.

**Giới hạn:** PR này chưa có endpoint upload hay async `fileFilter`; không có
bằng chứng khai thác trong L0A-1. Đây là rủi ro dependency cần giải quyết trước
L0A-9, không tự nâng Nest/Multer hay sửa danh sách đã duyệt (D-089).

**Phạm vi tệp:** `scripts/dev/init-env.mjs`, `scripts/dev/todo.mjs` và
`scripts/check.ps1` không được liệt kê trong ô “Được sửa” của L0A-1. Hai script
dev phục vụ trực tiếp các lệnh brief yêu cầu; thay đổi scanner cho phép đúng tên
`.env.example` và vẫn quét nội dung. Không thấy ngoại lệ này cho phép `.env`
thật đi qua kiểm tra tên. PR nguồn đã mô tả thay đổi scanner nhưng vẫn cần người
dùng xác nhận ngoại lệ phạm vi; reviewer không tự mở rộng quyền. Dòng STATE của
tác giả phù hợp yêu cầu cập nhật tiến độ chung.

**Advisor:** đã tham vấn độc lập GPT-6 Astra, chỉ đọc đúng snapshot, về logging,
health/DB lifecycle và ngoại lệ scanner. Advisor nhận diện RV-01; Codex chính
xác minh bằng HTTP/log thực tế. Không thấy finding health/DB riêng đủ bằng chứng;
không coi tham vấn là quyền duyệt hay thay kết quả kiểm thử.

## Author response (filled by the other agent, one row per finding)

| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT | Tái lập được: log cũ ghi `req.path` thô. Đã sửa ở `claude/l0a-1-skeleton@8c1106e`: serializer `req` chỉ còn `id` và `method`; trường `route` lấy mẫu route của server (`req.route.path`, ví dụ `/api/v1/health`) qua `customSuccessObject`/`customErrorObject` khi response kết thúc. Request 404 ghi mẫu catch-all của Nest (`*path`), không ghi đường dẫn client gửi | Thêm test `never logs a client-supplied path, even for an unknown route (RV-01)`: `GET /api/v1/nonexistent/synthetic-path-marker-ntlog` → 404, marker không có trong **toàn bộ** log thu được. `npm test -w apps/api` 5/5 PASS |
| RV-02 | ACCEPT | Đúng nguyên nhân EOL. Chọn `endOfLine: "auto"` trong `.prettierrc.json`, tệp thuộc phạm vi L0A-1, nên không cần xin thêm `.gitattributes`. Index vẫn lưu LF; CI (Linux) checkout LF | Kiểm trên **checkout Windows mới** (`core.autocrlf=true`, worktree detached tại `8c1106e`): `git ls-files --eol` cho `i/lf w/crlf`; lệnh nguyên bản `prettier --check apps scripts/dev compose.yaml eslint.config.mjs package.json tsconfig.base.json` PASS, không dùng cờ thêm |

Phản hồi tác giả cho các mục ngoài bảng finding:

- **Advisory Multer (GHSA-q7qp-rjg7-q26m):** DEFER, xử lý **trước `T08-L0A-9`**. FACT (registry npm, 30/10/2026): `@nestjs/platform-express` 12.1.3 và 12.2.0 dùng `multer` 2.4.0; 12.3.0 và 12.3.2 dùng 2.5.0. `multer` 2.5.0 phát hành 22/10/2026, chưa đủ 14 ngày theo quy tắc ghim của D-089. Phương án đề xuất: khi đủ tuổi, nâng cả nhóm `@nestjs/*` lên dòng 12.3.x, hoặc dùng `overrides` `multer@2.5.0`. Phương án nào cũng đổi danh sách đã duyệt nên cần người dùng duyệt. Skeleton hiện chưa có endpoint upload. Trong lúc chờ, `L0A-9` dùng `fileFilter` đồng bộ, đúng workaround mà advisory công bố.
- **Ngoại lệ phạm vi:** `scripts/dev/init-env.mjs` và `scripts/dev/todo.mjs` phục vụ trực tiếp các lệnh brief §3.2 (`env:init`, các stub). `scripts/check.ps1` chỉ được sửa vì quy tắc tên tệp cũ chặn đúng tệp `.env.example` mà brief yêu cầu (dòng `.gitignore` `!.env.example` vốn đã cho phép). Ngoại lệ này chỉ áp cho L0A-1 và cần người dùng xác nhận.
- **CI:** chưa có ở PR #22. PR #24 (`T08-L0A-12`) xếp chồng lên PR #22, đã merge bản sửa này và chạy CI trên GitHub.

## Re-check (reviewer, after fixes)

**Branch + commit SHA re-checked:**
`claude/l0a-1-skeleton@8c1106e96da5d15266d56e0329b2c6d3871c1efb`
(30/10/2026). Đã đọc phản hồi ACCEPT của tác giả trên nhánh `codex/review-l0a-1`
và tự đối chiếu diff: bản sửa chỉ thay logger, test và `.prettierrc.json`.

| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | YES | PASS regression 404 `never logs a client-supplied path, even for an unknown route (RV-01)`: request chứa `synthetic-path-marker-ntlog` trả 404, có dòng log theo request id, marker không xuất hiện trong toàn bộ log thu được. Đối chiếu logger: serializer chỉ giữ id/method; route lấy từ template server khi response kết thúc, không từ raw URL. Nhóm test không cần DB đạt 4/4, gồm ca kiểm cookie/authorization/query. |
| RV-02 | YES | PASS lệnh nguyên bản `npm run format:check` (exit 0), không cờ bổ sung hoặc formatter ghi tệp. Chạy trên worktree Windows mới detached đúng SHA, `core.autocrlf=true`; `git ls-files --eol` xác nhận `i/lf w/crlf`. `.prettierrc.json` đặt `endOfLine: auto`; tracked diff vẫn sạch sau kiểm tra. |

### Bằng chứng của lượt re-check

Checkout mới: `E:/SmartApartment-recheck-l0a-1`, tạo bằng
`git worktree add --detach ../SmartApartment-recheck-l0a-1 8c1106e`.
Máy Windows, Node **22.18.0**, npm **10.9.3**; không tái sử dụng checkout hoặc
`node_modules` của tác giả, không chạy `format --write` trước khi kiểm.

| Trạng thái | Lệnh/kiểm tra | Kết quả thực tế và giới hạn |
|---|---|---|
| PASS | `npm ci` | Cài 399 gói theo lockfile; không sửa manifest/lockfile. Cảnh báo engine do Node host thấp hơn brief và hai báo cáo high dependency vẫn còn; không nâng runtime/gói trong re-check. |
| PASS | `npm test -w apps/api -- --reporter=verbose -t 'probes without a database'` | 4 passed, gồm regression 404 RV-01; 1 test PostgreSQL bị skip. Không kết luận đã chạy lại test DB thật trong lượt này. |
| PASS | `git config --show-origin --get core.autocrlf`; `git ls-files --eol` | `true`; cấu hình Prettier, logger, test API và App web đều `i/lf w/crlf` trước khi chạy format check. |
| PASS | `npm run format:check` | Exit 0 trên checkout mới, đúng script gốc, không thêm `--end-of-line auto`. |
| PASS | `git diff --exit-code`; `git status --short` | Không thay đổi tracked hoặc có tệp untracked sau kiểm tra; dependency được Git ignore. |
| NOT RUN | DB thật, Compose, build, CI và audit đầy đủ | Không chạy lại trong lượt re-check giới hạn hai finding. Các kết quả lượt đầu ở trên được giữ làm lịch sử, không coi là đã chạy lại trên SHA mới. |

Không gọi Advisor trong lượt này theo yêu cầu người dùng. Phần tham vấn ở lượt
review đầu được giữ nguyên như lịch sử, không phải bước kiểm chứng mới.

## Needs the user

- RV-01/RV-02 đã đóng về mặt kỹ thuật theo bằng chứng re-check, không thay quyền
  duyệt/merge của người dùng hoặc ràng buộc không PII đã duyệt.
- **Gói đã duyệt — advisory Multer:** mặc định đề xuất xử lý trước L0A-9; nếu
  cần đổi bản ghim/override dependency, tác giả trình phương án và xin duyệt
  riêng. Chưa triển khai workaround hoặc cập nhật package trong review này.
- **Ngoại lệ phạm vi:** đề xuất xác nhận rõ ba script nêu trên là phần hỗ trợ
  L0A-1 trong PR nguồn; không diễn giải sự đồng ý này cho các task khác.
- RV-02 dùng cấu hình Prettier trong phạm vi hiện có; không thêm `.gitattributes`,
  nên không còn câu hỏi mở về việc bổ sung tệp này.

## Checkpoint

- **Đã xong:** review lượt đầu và re-check bản sửa được ghim ở trên; regression
  404 và format check trên checkout Windows mới đạt; RV-01/RV-02 đều YES.
  Lượt re-check chỉ cập nhật tệp review này, giữ nguyên Author response.
- **Quyết định:** không đổi APPROVED, không cài thêm gói, không sửa code nguồn,
  không merge. Không sửa STATE vì queue §3.1 giới hạn PR review chỉ chứa tệp này.
- **Câu hỏi mở:** ngoại lệ phạm vi và cách xử lý dependency trước FILE; chưa có
  phê duyệt mới cho các mục này. CI/DB thật không chạy lại trong lượt re-check.
- **Bước tiếp:** push cập nhật lên `codex/review-l0a-1` (PR #25); người dùng
  xem bằng chứng, xử lý các mục mở và duyệt/merge khi đủ điều kiện.
