# Review — S14-3 chốt bảo vệ quét QR hai bước (Claude opus-architect, 13/11/2026)

**Scope:** `apps/api/src/modules/qr/gate-scan.service.ts` (toàn bộ), `gate.controller.ts`, `gate.service.ts` (diff),
`qr.dto.ts` (phần quét), `qr.idempotency.ts`; `platform/ratelimit/rate-limit.service.ts` §checkUser, `rate-limit.config.ts`;
`auth/policy/policy.service.ts` (STATUS); migration `20261110110000_qr_access.sql` (access_pass, gate_scan_log); tên ca test
`apps/api/test/qr/gate-scan.test.ts`; lướt `apps/web/src/features/qr/GateScanPage.tsx`. Đối chiếu api-contract §8.9, §9.2;
SRS FR-QR-07/08/09/11; `docs/plan/handoff-s14-3.md`.
**Branch + commit SHA reviewed:** `claude/adoring-poitras-c4b34a@c8ea42f` (commit "feat(qr): guard two-step scan and shared
scanner (S14-3)", so với `origin/main`).
**Not reviewed:** không chạy test/DB (theo yêu cầu, có vitest đang chạy nền); `QrScanner.tsx` chỉ lướt qua tên; nội bộ
`IdempotencyService`; tệp sinh `openapi.json`/`schema.ts`.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

**Kết luận:** không có High/Medium. Các điểm bắt buộc (1)–(8) đạt; 8 Low bên dưới, không cái nào chặn merge.

## Đã kiểm, đạt (FACT trừ khi ghi khác)
- (1) UPDATE nguyên tử `gate-scan.service.ts:200-211`: `token_hash`, `building_id`, `status='active'`, `remaining_uses>0`,
  cửa sổ hạn, cổng; `RETURNING`. Platform không đặt isolation (grep `isolation|REPEATABLE|SERIALIZABLE` chỉ thấy mã lỗi retry)
  ⇒ READ COMMITTED mặc định: UPDATE thứ hai chờ khóa dòng, đánh giá lại WHERE trên bản mới, không khớp ⇒ `find` lần hai
  (snapshot mới) đọc trạng thái đã commit ⇒ `denied_no_uses`/`denied_revoked`. CHECK `remaining_uses >= 0` chặn âm ở DB.
  Thứ tự khóa (claim idempotency → UPDATE pass → INSERT log → complete) giống nhau ở mọi luồng ⇒ không deadlock. Có ca test
  2 luồng, 8 luồng/3 lượt, revoke đua quét.
- (3) Ngoài tòa ⇒ `out_of_scope` = 404 (`policy.service.ts:24`); cổng không tồn tại/sai định dạng ⇒ 404; cổng ngừng ⇒ 409
  chỉ sau khi đã qua Policy (không lộ). `check` chỉ đọc trong `tx.run`; tác dụng phụ duy nhất là audit `authz.denied` khi bị
  từ chối (hành vi platform, chấp nhận được). `deny` kiểm thêm `gate.deny` cả mức action lẫn đối tượng.
- (4) Log cùng giao dịch với UPDATE; `presented_hash` chỉ khi không có pass cùng tòa, ngược lại chỉ `pass_id`; body gắn
  idempotency thay `token` bằng hash (`:136`); `sa_make_append_only` + GRANT chỉ SELECT/INSERT. FE giữ mã và key trong bộ nhớ
  (`GateScanPage.tsx:103`), chỉ lưu `gate_id` ở sessionStorage.
- (5) 422 cho `deny` + chiều ra hợp lý: đây là tổ hợp yêu cầu sai, không phải kết quả "bị từ chối" (§9.2 cấm 4xx cho kết quả
  từ chối của hệ thống, không cấm cho đầu vào sai). Khớp FR-QR-08 "chiều ra chỉ ghi nhận, không khóa".
- (7) `qr.enabled` kiểm trong giao dịch ở cả hai bước (`:98`, `:159`); replay sau khi tắt cờ trả kết quả cũ — chấp nhận.
- (8) Mã tòa khác/không tồn tại ⇒ mọi nhãn `null` (`:292-294`).

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Low | `gate.controller.ts:28-31`; `qr.dto.ts:23` | Khóa rate limit lấy `gate_id` thô; `ID = /^\d{1,18}$/` nhận số 0 đứng đầu, PG ép `'001'` = 1 ⇒ một bảo vệ có tới 18 bucket cho cùng một cổng (30×18/phút), vô hiệu mục đích "chống dò mã theo chốt". | FACT (regex, cách ghép key ở `rate-limit.service.ts:106-108`). Rủi ro thực thấp: mã ≥ 128 bit (comment migration) và người gọi là bảo vệ đã đăng nhập. | `byGate`: chuẩn hóa `String(BigInt(id))` khi khớp `ID`; hoặc siết `gate_id` bằng `/^[1-9]\d{0,17}$/`. |
| RV-02 | Low | `gate.controller.ts` `@RateLimit` ở `decide` | Tiền đề "rate limit chỉ bước check" không nên áp dụng: gọi thẳng `decide` (admit) cũng trả `denied_unknown` khác `denied_*` ⇒ là kênh dò mã, nên PHẢI giữ giới hạn ở `decide`. Nhưng hai bước dùng chung bucket `qr_scan:u:<id>:<gate>` (30/60 s) ⇒ mỗi lượt khách tốn 2 lần ⇒ ~15 khách/phút/bảo vệ/cổng; giờ cao điểm có thể 429 ngay ở bước 2 khi khách đang đứng chờ. | FACT (cấu hình `rate-limit.config.ts:50`, key chung). Tần suất cao điểm: ASSUMPTION. | Giữ limit ở `decide`; tách lớp riêng (ví dụ `extra` = `gate:decide`) hoặc chỉ đếm `decide` khi không phải replay. FE đã giữ cùng key khi thử lại (đúng). |
| RV-03 | Low | `gate-scan.service.ts:160, 197, 284` | `decideIn` lấy `now` một lần cho UPDATE, nhưng `entryReasonOf` gọi `clock.now()` lần nữa. Ở biên `valid_from`, lý do đầu là `ok`, UPDATE (dùng `now` sớm hơn) không khớp, đọc lại vẫn `ok` ⇒ bị ép thành `no_uses` và ghi `denied_no_uses` sai. | FACT (đọc mã); cửa sổ cỡ mili giây. | Truyền `now` vào `entryReasonOf` để mọi phép so dùng một thời điểm. |
| RV-04 | Low | `gate-scan.service.ts:275-284` | Đọc cư trú người tạo (`forUnit`) ngoài khóa: BQL kết thúc cư trú commit giữa lúc đọc và UPDATE ⇒ cho vào thêm một lượt. Hệ quả tương đương quét ngay trước khi kết thúc cư trú; trạng thái pass (`status='active'`) vẫn được bảo vệ bởi WHERE. | FACT (không có FOR SHARE/điều kiện cư trú trong UPDATE). | Chấp nhận, ghi chú trong mã/PR. Nếu muốn chặt: thêm `EXISTS` cư trú hiệu lực vào WHERE (vẫn không khóa trong READ COMMITTED, chỉ thu hẹp cửa sổ). |
| RV-05 | Low | `gate-scan.service.ts:273-274` | Mã của tòa khác trả `reason='gate'`/`denied_gate`, khác `unknown` ⇒ bảo vệ tòa A biết mã tồn tại ở tòa B. Comment dòng 273 nói "unknown here" nhưng mã trả `gate` (mâu thuẫn). Phản hồi đồng nhất cho mã không tồn tại chỉ là PROPOSAL (architecture-options), chưa phải yêu cầu. | FACT (mã + test "another building"); hệ quả lộ thông tin: ASSUMPTION nhỏ. | Mặc định giữ `denied_gate` (giúp khách đi nhầm tòa), sửa comment cho đúng. |
| RV-06 | Low | `gate-scan.service.ts:287-301` | Nhãn khách (`guest_label`, PII:direct) trả về cả khi pass cùng tòa đã thu hồi/hết hạn. §9.2 yêu cầu "thông tin tối thiểu"; việc này hợp lý cho bảo vệ giải thích lý do nhưng là quyết định dữ liệu cá nhân. | FACT. | Mặc định giữ; ghi rõ trong PR. |
| RV-07 | Low (ghi nhận, KHÔNG sửa — phần idempotency do session khác) | `qr.idempotency.ts:42` | Phản hồi lưu trong bảng idempotency chứa `guest_label`/`unit_label` (PII:direct). Mã thô không lưu (đạt). Cần chắc rằng TTL/dọn bảng idempotency phủ dữ liệu này. | FACT (lưu `result` nguyên vẹn); TTL: ASSUMPTION chưa kiểm. | Session idempotency kiểm TTL; không đổi ở S14-3. |
| RV-08 | Low | api-contract §9.2 (`scanned_at`); `GateScanPage.tsx:175` | (a) Hợp đồng có `scanned_at` trong body, DTO chưa nhận (handoff để S14-4); nếu ValidationPipe cấm trường lạ, client đúng hợp đồng nhận 400. (b) `crypto.randomUUID` chỉ có ở secure context; cùng điều kiện với camera nên nhất quán. | (a) FACT phần DTO, ASSUMPTION về whitelist; (b) ASSUMPTION về môi trường demo LAN. | Ghi drift `scanned_at` và `ScanOutcomeDto` vào PR (đã có trong handoff). |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT | Đọc mã: regex `ID` nhận số 0 đứng đầu | `byGate` chuẩn hóa `BigInt(id).toString()` khi khớp `^\d{1,18}$` (gate.controller.ts) |
| RV-02 | DEFER | Giữ limit ở cả check và decide (đúng khuyến nghị); 15 khách/phút/bảo vệ/cổng đủ cho tòa nhà dân cư | Tách bucket riêng nếu S14-4 hoặc UAT thấy 429 giờ cao điểm |
| RV-03 | ACCEPT | Đọc mã: hai lần lấy giờ | `entryReasonOf(..., now)`: một thời điểm cho cả UPDATE và đọc lại |
| RV-04 | REJECT (chấp nhận rủi ro) | Tương đương quét ngay trước khi kết thúc cư trú; pass `status` vẫn nằm trong WHERE | Ghi trong PR |
| RV-05 | ACCEPT một phần | Sửa comment cho khớp mã (`gate`); giữ `denied_gate` theo mặc định của reviewer (bảo vệ cần biết đi nhầm cổng/tòa) | Chờ người dùng nếu muốn đổi sang `unknown` |
| RV-06 | DEFER | Giữ nhãn khách để bảo vệ giải thích lý do từ chối (mặc định reviewer); là dữ liệu tổng hợp, không PII bổ sung ngoài `guest_label` do cư dân đặt | Người dùng quyết nếu muốn che |
| RV-07 | DEFER | Phần idempotency do session `auth-ops-fixes` giữ | Nêu trong PR để session đó kiểm TTL/dọn bảng idempotency |
| RV-08 | DEFER | `scanned_at` thuộc S14-4 (backfill); `crypto.randomUUID` chỉ cần HTTPS/localhost, PWA chạy HTTPS (D-116) | Ghi trong PR |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | (tác giả) YES — RV-01/03 đã sửa, `test/qr` 52/52 PASS sau sửa | Reviewer chưa re-check riêng: sửa vài dòng, không phải High/Medium |

## Needs the user
- RV-05/RV-06 (dữ liệu cá nhân hiển thị cho bảo vệ): mặc định giữ `denied_gate` cho mã tòa khác và hiện nhãn khách cho pass
  cùng tòa kể cả khi bị từ chối. Không chặn merge.

## Checkpoint
Done: review mã BE quét hai bước, Policy, đua song song, nhật ký, cờ, DTO. Decisions: không High/Medium; khuyến nghị giữ rate
limit ở `decide`. Open: RV-01/RV-03 nên sửa (vài dòng), các Low còn lại ghi PR. Next: tác giả trả lời bảng, chạy lại
`test/qr` sau khi sửa RV-01/RV-03.
