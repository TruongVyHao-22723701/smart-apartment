# Review — L0B-13 phần 1 E2E Playwright (Claude, 05/11/2026)

**Scope:** PR #85 — `e2e/**` (`run.mjs`, `auth.spec.ts`, `compose.yaml`, `tsconfig.json`, README), `playwright.config.mts`,
`.github/workflows/e2e.yml`, `package.json` + `package-lock.json`; đối chiếu brief `docs/handoff/codex/slice-01-l0b.md` §4 (D-101: `@playwright/test` 1.64.1,
chỉ Chromium), §6 T08-L0B-13, §7.
**Branch + commit SHA reviewed:** `codex/l0b-13-e2e-base@dd32f47bb7c6bd1fb8f4fce78fecdb6782687a71`.
**Not reviewed:** DEMO-01 và SC-101 (phần 2, chưa có lát); iPhone/Safari. Đã chạy cục bộ `npm run e2e` (Chromium, Docker) trên nhánh sau khi merge `main` (gồm #84).
opus: Không (brief §6).
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

**Kết luận:** đúng phạm vi D-101: `@playwright/test` ghim `1.64.1` (lockfile chỉ thêm playwright/playwright-core cùng bản), chỉ project Chromium, một worker,
không retry, ảnh/video/trace tắt, mật khẩu seed sinh ngẫu nhiên mỗi lần và chỉ ở RAM/env, DB tmpfs + project Compose riêng, `db:reset` + seed mỗi lần,
job CI riêng không secret, action ghim cùng SHA với `ci.yml`; `pg`/`argon2` lấy từ hoisting giống `db/tools` (không phải gói mới). Có 1 Medium (kiểm thử chạy trên bản không phải production), 3 Low.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| E13-01 | Medium | `e2e/run.mjs` bước `npm run build` | Runner đặt `NODE_ENV=test` cho cả bước build, nên web được build với React bản dev và `import.meta.env.PROD=false`: bản deploy thật (production) không được kiểm, và mã chỉ chạy ở production (đăng ký service worker của #84) bị bỏ qua | FACT (chạy cục bộ: console "Download the React DevTools", `getRegistration()` rỗng) | Build với `NODE_ENV=production`, giữ `test` cho API/DB |
| E13-02 | Low | `package.json` `lint`/`format:check` | `e2e/` và `playwright.config.mts` không nằm trong `lint`/`format:check` nên CI chính không bắt lệch style (README yêu cầu chạy tay) | FACT (đọc script) | Thêm hai đường dẫn vào cả ba script |
| E13-03 | Low | `.github/workflows/e2e.yml` | Chạy trên mọi PR kể cả chỉ sửa tài liệu (review, plan): tốn phút Actions (AS-06); job không phải check bắt buộc (`main` yêu cầu `checks`) | FACT (~1,5 phút/lần; nhiều PR docs) | `paths-ignore: docs/**, research/**, **/*.md` cho `pull_request` |
| E13-04 | Low | `playwright.config.mts` `ignoreHTTPSErrors` | Chứng chỉ tự ký chỉ được "bỏ qua" qua CDP nên Chromium từ chối đăng ký service worker ("SSL certificate error"): không thể kiểm PWA (L0B7-06 của `claude-l0b-7.md`) | FACT (chạy cục bộ: `SecurityError … SSL certificate error`) | Tin đúng khóa tạm của lần chạy bằng cờ `--ignore-certificate-errors-spki-list` (băm SPKI tính trong runner), thêm ca SW |

## Author response (filled by the other agent, one row per finding)
Codex không dùng được trong phiên này; Claude sửa thay Codex theo yêu cầu của phiên điều phối (`review-cycle` bước 4).
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| E13-01 | ACCEPT | Tái hiện cục bộ như trên; sau sửa console không còn banner React dev và SW đăng ký được. | `run.mjs`: build với `env: { ...env, NODE_ENV: 'production' }`, phần còn lại giữ `test` |
| E13-02 | ACCEPT | Sau sửa `npm run lint` và `format:check` xanh trên `e2e/`. | `package.json` thêm `e2e playwright.config.mts` vào `lint`, `format`, `format:check` |
| E13-03 | ACCEPT | Không phải check bắt buộc nên bỏ qua docs an toàn; nếu sau này bắt buộc thì phải bỏ lọc. | `e2e.yml`: `paths-ignore` + chú thích |
| E13-04 | ACCEPT | Cờ SPKI chỉ tin khóa tạm của lần chạy, hẹp hơn `--ignore-certificate-errors`. Ca mới `e2e/pwa.spec.ts` (cudan, bản production): SW đăng ký, kiểm soát trang, `/api/v1/auth/me` có `Cache-Control: no-store`, `CacheStorage` chỉ chứa URL thuộc allowlist vỏ và có `/index.html`, không có `/api`, `/files`. Chạy cục bộ đạt (1/1, 27 s). | `run.mjs` tính `E2E_CERT_SPKI` từ `cert.pem` bằng `node:crypto`; `playwright.config.mts` truyền cờ; thêm `e2e/pwa.spec.ts` |

## Re-check (reviewer, after fixes)
Re-checked at `codex/l0b-13-e2e-base@<head sau sửa>`; CI `checks` + `chromium` xanh ghi ở checkpoint khi merge.
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| E13-01 | YES | Ca SW (chỉ chạy được ở production) đạt cục bộ. |
| E13-02 | YES | `npm run lint`, `format:check` xanh. |
| E13-03 | YES | Đọc workflow; hiệu lực xác nhận khi PR docs-only kế tiếp. |
| E13-04 | YES | `npm run e2e -- --grep "service worker"` 1 passed. |

## Needs the user
- Không có mục APPROVED/bảo mật/chi phí/gói mới. Rủi ro phối hợp: CR-004 (buộc đổi mật khẩu) có thể làm đăng nhập seed trong e2e thất bại; phiên CR-004 phải chạy `npm run e2e` hoặc đặt cờ đổi mật khẩu của seed trước khi merge.

## Checkpoint
Done: review #85, sửa E13-01…04, thêm ca SW thật (đóng L0B7-06). Decisions: ACCEPT cả bốn. Open: CR-004 vs seed e2e. Next: CI xanh → merge (D-110).
