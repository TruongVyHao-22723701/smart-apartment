# Review — T08-L0B-3 giới hạn tốc độ (sonnet-engineer, 31/10/2026)

**Scope:** brief `slice-01-l0b.md` §6 T08-L0B-3 (+§3, §7); api-contract §3, §7; ADR-P13; diff `origin/main...HEAD` của `apps/` và `.env.example`. **Branch + commit SHA reviewed:** `claude/l0b-3-ratelimit@3d5152b8525114c111d5122d5831e873ea3f02b8`
**Not reviewed:** các PR khác; Caddy/Compose (L0B-11); không chạy toàn bộ bộ test. Đã chạy `vitest run test/platform/ratelimit test/auth` (DB dev): 4 tệp, 35 test đạt.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Kết quả theo trọng tâm
Đạt: (1) giới hạn đăng nhập chạy ở middleware (trước guard/argon2), khóa theo IP rồi theo digest sha256 của login_id đã chuẩn hóa, cùng một phản hồi 429, không phụ thuộc tài khoản tồn tại; lần bị chặn không tính vào khóa DB L0A-5. (2) `trust proxy` mặc định tắt, `true` bị từ chối (rate-limit.config.ts:62-70), có test bật/tắt/giả mạo. (4) 429 qua `AppError`/ProblemFilter, `Retry-After`, thông điệp chung. (5) cửa sổ trượt dùng `Clock`. (6) NT-H5 có test. (7) health/ready miễn trừ theo regex chặt, không mở đường bypass. (8) Log chỉ có id/method/status/route, không IP hay tài khoản.

## Findings
| ID | Severity | Location | Finding | Evidence | Suggested change |
|---|---|---|---|---|---|
| R3-01 | Medium | rate-limit.store.ts:84-87; rate-limit.service.ts (khóa `…:ip:${req.ip}`) | Một `Map` chung cho mọi lớp, đẩy khóa cũ nhất khi vượt `maxKeys`. Kẻ tấn công có nhiều IP (IPv6: khóa theo địa chỉ đầy đủ, không gộp /64) hoặc nhiều `login_id` ngẫu nhiên tạo >10 000 khóa sẽ đẩy khóa `login:acct:*`/`login:ip:*` của chính nó (và của người dùng thật) ra, làm bộ đếm về 0 và lách giới hạn tài khoản. Khóa DB (L0A-5) vẫn là chốt chặn nên không phải lỗ hổng tuyệt đối. Test chỉ kiểm thứ tự LRU (store.test.ts:54-62), không kiểm kịch bản tấn công. | FACT (đọc mã; không chạy tấn công) | Gộp IPv6 theo /64 khi tạo khóa; tách trần theo lớp (khóa login không bị khóa IP ẩn danh đẩy); khi đầy ưu tiên đẩy khóa không ở trạng thái bị chặn; thêm test "flood khóa ngẫu nhiên không reset bộ đếm khóa đang chặn". |
| R3-02 | Low | rate-limit.store.ts:25-28,64 | Trần chỉ giới hạn số khóa; mỗi khóa giữ tới `limit` mốc thời gian (cookieIp 1200). Tệ nhất 10 000×1200 số kép ≈ 100 MB. Khó xảy ra nhưng "trần bộ nhớ" không chặt như mô tả. | FACT (tính từ cấu hình) | Ghi giới hạn này trong PR/comment, hoặc dùng bộ đếm cửa sổ cố định/trượt xấp xỉ cho lớp lớn. |
| R3-03 | Low | rate-limit.service.ts (`req.ip ?? 'unknown'`) | Khi `req.ip` không có, mọi yêu cầu dùng chung khóa `unknown` (một client có thể làm 429 cho tất cả). Hiếm với socket thật. | FACT | Ghi log mức cảnh báo một lần hoặc từ chối kết nối thay vì gộp. |
| R3-04 | Low | log chạy test: `"route":"/api/v1/{*path}"` cho 429 | Nhãn route của log 429 từ middleware là mẫu `{*path}`, mất thông tin route khi điều tra. Không lộ PII. | FACT (đầu ra vitest) | Chấp nhận, hoặc đặt nhãn `rate_limited` trong `customErrorObject`. |
| R3-05 | Low | auth.test.ts:55-64 | Bộ NT-F1…F7 được chạy với giới hạn 100000 (đồng hồ đóng băng), nên "NT-F vẫn đạt" chỉ chứng minh khi tắt giới hạn; phối hợp giới hạn mặc định + khóa DB chỉ được thấy qua test.auth/ratelimit.test.ts (một ca). | FACT | Chấp nhận có ghi chú trong PR; tùy chọn thêm ca: sau 429 vẫn đăng nhập đúng được khi hết cửa sổ và khóa DB không bị tăng bởi lần 429. |
| R3-06 | Low | rate-limit.service.ts checkLogin | Mọi request đăng nhập (kể cả thành công) tính vào 10/5 phút của tài khoản, và kẻ ngoài có thể khóa đăng nhập của nạn nhân 5 phút bằng 10 request từ một IP. Đúng mức "không lộ tồn tại" nhưng là DoS-tài khoản; khóa DB đã có tính chất tương tự. | ASSUMPTION (theo thiết kế được duyệt D-109) | Ghi vào rủi ro đã chấp nhận; không cần sửa. |
| R3-07 | Low | app.setup.ts:15-21 | Nếu chạy sau Caddy mà quên `TRUST_PROXY`, mọi cư dân dùng chung một IP (Caddy) ⇒ 20 lần đăng nhập/5 phút cho cả hệ thống. Mặc định an toàn nhưng không có cảnh báo khi thấy `X-Forwarded-For` mà trust tắt. | FACT | L0B-11: đặt `TRUST_PROXY=1` trong cấu hình demo và có smoke test IP; tùy chọn log cảnh báo một lần. |

## Author response
| ID | Decision | Reason | Action |
|---|---|---|---|
| R3-01 | ACCEPT | Đúng: LRU thuần cho phép đẩy khóa đang chặn; IPv6 xoay trong /64 né bộ đếm | Store đẩy khóa không chặn trước (chỉ khi toàn bộ đều chặn mới đẩy cũ nhất); `clientIp` gộp IPv6 theo /64, mở IPv4-mapped. Test flood khóa ngẫu nhiên và test /64 |
| R3-02 | ACCEPT (ghi nhận) | Tệ nhất ~100 MB chỉ khi mọi khóa đạt trần; mặc định `maxKeys` 10 000 và cửa sổ ngắn | Không đổi; giảm `RATE_LIMIT_MAX_KEYS` nếu cần |
| R3-03 | ACCEPT (ghi nhận) | `unknown` chung là hướng fail closed, chỉ xảy ra khi socket không có địa chỉ | Giữ |
| R3-04 | DEFER | Chỉ ảnh hưởng nhãn log của 429 | Làm khi có dashboard log (L0B-5) |
| R3-05 | ACCEPT (ghi nhận) | `ratelimit.test.ts` phủ tổ hợp giới hạn mặc định với khóa DB | Giữ |
| R3-06 | ACCEPT (thiết kế) | Đã duyệt (D-109); khóa DB và 429 theo tài khoản là hợp đồng | Giữ |
| R3-07 | DEFER | Cảnh báo thiếu `TRUST_PROXY` cần biết có proxy hay không | L0B-10 (khởi động theo môi trường); chưa có trong README ops/https, nhắc đặt `TRUST_PROXY=1` khi chạy sau Caddy là việc của L0B-10 |

## Re-check (reviewer)
Re-check tại `claude/l0b-3-ratelimit@de2ab71e8d51cd084857647e77cdf8fac98e2efa`; `vitest run test/platform/ratelimit test/auth`: 4 tệp, 37 test đạt.
| ID | Verified fixed? | Note |
|---|---|---|
| R3-01 | YES | `evict` (store.ts) duyệt theo thứ tự LRU, bỏ khóa không chặn đầu tiên; khóa chặn (`hits.length>=limit` và mốc cũ nhất còn trong cửa sổ, `limit` lưu theo entry) chỉ bị đẩy khi toàn bộ đều chặn. Logic đúng, `hits[0]` an toàn vì `limit>=1`; test flood xác nhận. Chi phí O(n) nếu nhiều khóa chặn ở đầu, chấp nhận được. `clientIp`: `::1`, `::`, `2001:db8::`, dạng đầy đủ, chữ hoa/số 0 đầu đều ra cùng khóa chuẩn `…::/64`; `::ffff:a.b.c.d` -> IPv4; IPv4 giữ nguyên; thiếu địa chỉ -> `unknown`. Còn lại xem R3-08 (Low). |
| R3-02 | YES (chấp nhận) | Ghi nhận, không đổi. |
| R3-03 | YES (chấp nhận) | Fail closed, giữ. |
| R3-04 | YES (DEFER hợp lệ) | Chỉ nhãn log. |
| R3-05 | YES (chấp nhận) | Giữ. |
| R3-06 | YES (chấp nhận) | Thiết kế D-109. |
| R3-07 | YES (DEFER hợp lệ) | Chuyển L0B-10; cần theo dõi ở đó. |
| R3-08 (mới, Low) | Mở | `clientIp` chỉ mở dạng thập phân `::ffff:a.b.c.d`. Dạng hex `::ffff:c000:201` bị gộp thành khóa `0:0:0:0::/64` chung (và khác khóa IPv4 cùng địa chỉ); chuỗi lạ có `:` cũng gộp tương tự. Node cấp dạng thập phân cho socket nên chỉ xảy ra khi proxy tin cậy chuyển tiếp chuỗi lạ. Đề xuất: nhận dạng hex `::ffff:xxxx:xxxx` -> IPv4, hoặc chấp nhận có ghi nhận. |

## Needs the user
Không có mục chạm APPROVED. Mặc định đề xuất: sửa R3-01 trước khi merge (hoặc chấp nhận có ghi nhận vì khóa DB là chốt chặn); R3-02…07 chấp nhận.

## Checkpoint
Done: review + re-check tại de2ab71 (37 test đạt). R3-01 đã sửa đúng. Open: không còn High/Medium; R3-08 Low. Next: người dùng merge sau CI xanh; theo dõi R3-07 ở L0B-10.

## Author response R3-08
R3-08 | ACCEPT (ghi nhận): Node cấp dạng thập phân; chuỗi lạ chỉ đến từ proxy tin cậy và gộp vào khóa chung (fail closed). Không đổi.
