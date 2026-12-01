# Review — DEP-02/DEP-03: seed online một lần, deploy SSH, edge (Claude opus-architect, 01/12/2026)

**Scope:** PR #210, `git diff origin/main...HEAD -- . ':!docs/plan'`: `db/seed/{online,online-guard,insert,seed,guard}.mjs`,
`ops/deploy/{seed-online.sh,compose.seed.yaml,deploy.sh,ci-smoke.sh,README.md}`, `ops/deploy/edge/*`, `Dockerfile` (target `seed`),
`.dockerignore`, `.github/workflows/{deploy,images}.yml`, `apps/api/test/seed/seed-online.test.ts` (chỉ xem danh sách ca kiểm).
Đọc thêm để đối chiếu (không thuộc diff): `ops/deploy/compose.app.yaml`, `db/tools/migrate.mjs`, `ops/backup/{backup.sh,lib.sh,restore-check.sh}`,
`ops/backup/systemd/sa-backup@.{service,timer}`.
**Branch + commit SHA reviewed:** `claude/dep-02-03-9b7057@5d924b7b07a2` (đã khớp `gh pr view 210` headRefOid).
**Not reviewed:** không chạy test cục bộ, không chạy workflow, không tạo environment/secret (D-137; chưa có VPS/Cloudflare thật).
Không mở lại D-141/A32 (prod = chạy tay + `prod <tag>` từ `main`; Environment secret giả định gói Pro/Team).
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Kết luận

**REQUEST CHANGES** (tại `5d924b7b07a2`): sửa RV-01 (Medium, bảo mật) trước khi merge. RV-02 rẻ, nên sửa cùng PR. RV-03 có thể để follow-up.
**Re-check tại `46eb788077aa`: APPROVE**, cả ba đã sửa (xem mục Re-check).
Không có High.

## Các thuộc tính bắt buộc đã kiểm (FACT, đọc mã tại SHA trên)

| Thuộc tính | Kết quả | Bằng chứng |
|---|---|---|
| Chỉ `workflow_dispatch`, không tự deploy prod | Đạt | `deploy.yml:7-29`; `images.yml` không gọi deploy |
| `StrictHostKeyChecking` luôn bật, host key ghim | Đạt | `deploy.yml:96-109` (`yes`, `GlobalKnownHostsFile /dev/null`, `UpdateHostKeys no`) |
| Secret chỉ từ Environment, không in ra | Đạt | `deploy.yml:77-94`, `umask 077`, không `set -x`; input đi qua `env`, không nội suy `${{ }}` vào lệnh |
| Prod cần `prod <tag>`, chỉ từ `main` | Đạt (trong workflow) | `deploy.yml:52,57-59,63`; chốt thật là quy tắc nhánh của Environment (README §5) |
| Cổng D-098 không vượt được qua script | Đạt | `deploy.sh:94-120,167`: cả `deploy` lẫn `rollback` prod; `prepare` chỉ khi chưa từng deploy (`:139-141`) |
| Migrate trước up | Đạt | `deploy.sh:171-175`; rollback `--no-deps` không migrate |
| Seed: cờ xác nhận, DB rỗng, không log mật khẩu, mật khẩu chỉ từ env VPS | Đạt | `online-guard.mjs:85-139`; `online.mjs:18-27` (advisory lock + `assertEmpty` trong transaction); `compose.seed.yaml:8-9` |
| Guard dev/CI vẫn chặn ngoài dev/CI | Đạt | `seed.mjs:20` gọi `assertDevOrCi` trước khi kết nối; `guard.mjs` không đổi logic |
| Không image nào chứa reset/seed dev | Đạt | `Dockerfile` các target chỉ `COPY` từng tệp; `.dockerignore` vẫn loại `db/tools/reset.mjs` |
| AOP fail closed | Đạt | `edge/tls-on.caddy` `require_and_verify`; thiếu tệp thì Caddy không khởi động; `ci-smoke.sh:139-144` thử cả hai chiều |

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Medium — **bảo mật** (toàn vẹn mã chạy prod) | `.github/workflows/deploy.yml:55`; `.github/workflows/images.yml:20-21,53-55`; `ops/deploy/README.md:165-166` | Deploy chạy từ `main` nhưng **image** thì không bị buộc phải build từ commit trên `main`. `images.yml` publish khi push bất kỳ tag `v*`, kể cả tag đặt trên commit của nhánh chưa review; nó đẩy cả `sha-<commit đó>` lẫn `v…`. `deploy.yml` chỉ kiểm dạng chuỗi của `image_tag`. Kịch bản: ai đó (người hoặc agent có quyền ghi) push `v0.9-test` lên commit nhánh `codex/x` chưa merge → image được publish → chạy `deploy prod`, gõ `prod v0.9-test` → prod chạy mã chưa qua PR. Tag `v*` còn dời được (push lại tag) nên `prod v1.0` hôm nay có thể khác `v1.0` hôm qua. README §5 khẳng định "Ai merge được vào `main` thì quyết định mã chạy trên VPS": điều này hiện không đúng. | FACT: điều kiện publish và regex tag đọc trực tiếp trong hai workflow. SOURCE CLAIM (tài liệu GitHub/GHCR, chưa đối chiếu lại hôm nay): tag GHCR có thể ghi đè; workflow bất kỳ trong repo xin được `packages: write` cũng ghi đè được tag cũ. | Nhỏ nhất, trong job `validate` (không secret): checkout `fetch-depth: 0` rồi `c=$(git rev-parse --verify --quiet "${IMAGE_TAG#sha-}^{commit}")` (với `v*`: `refs/tags/$IMAGE_TAG^{commit}`) và `git merge-base --is-ancestor "$c" origin/main \|\| fail "image không build từ main"`. Thêm cùng kiểm này ở đầu job `publish` của `images.yml` cho sự kiện tag. Phần còn lại (ghi đè tag GHCR) xem "Needs the user". |
| RV-02 | Low — **bảo mật** (lộ giá trị env VPS vào log Actions) | `ops/deploy/deploy.sh:41-74` (chỉ kiểm các khóa đã biết), `:77,153` (lệnh `compose` đầu tiên, stderr đi thẳng qua SSH vào log); README §4 dòng 150-155 | `check_env` chỉ kiểm giá trị của mật khẩu DB và `AUTH_HASH_KEY`. Dòng khác, ví dụ `VAPID_PRIVATE_KEY="abc…` (thiếu nháy đóng, khi người dùng thêm khóa push sau này theo §4), lọt qua; parser env của Compose báo lỗi `unterminated quoted value %s` kèm **phần dòng từ dấu nháy tới hết dòng**, tức là khóa riêng, ra stderr của `compose pull` → log Actions (GitHub không che vì giá trị không phải secret của Environment). Tương tự với dòng trùng khóa cũ còn sót phía trên. | SOURCE CLAIM: `compose-spec/compose-go` `dotenv/parser.go` (nhánh main, đọc 01/12/2026): `"line %d: unterminated quoted value %s"` và `"unexpected character %q in variable name %q"` (in dòng nguồn). ASSUMPTION: Compose trên VPS dùng parser này (Compose v2). | Trong `check_env`, trước mọi lệnh `compose`: từ chối mọi dòng không trống, không phải `#…`, không khớp `^[A-Z][A-Z0-9_]*=[^"'$\\\`]*$`; chỉ in **số dòng** (`grep -nvE '…' "$ENV_FILE" \| cut -d: -f1`), không in nội dung. Một ca từ chối trong `ci-smoke.sh`. |
| RV-03 | Low — không bảo mật (độ tin của cổng D-098) | `ops/deploy/deploy.sh:106-116` | Biên bản khôi phục thử được chép vào `state/prod.restore-drill` ở lần ĐẠT đầu tiên rồi dùng mãi. Biên bản đó có thể là lần thử trên DB gần rỗng ngay sau `prepare` (README §6 bước 6); một lần khôi phục thử **KHÔNG ĐẠT** về sau không chặn deploy. D-098 chỉ đòi "một lần trước demo" nên đây là chỗ yếu chứ không vi phạm. | FACT: `if [ ! -f "$_drill" ]` chỉ chép khi chưa có tệp. | Mỗi lần chạy, nếu còn biên bản `restore-check-*.txt` của `sa-prod` trong các thư mục sao lưu thì chép **biên bản mới nhất** (dù ĐẠT hay không) đè lên cache, rồi mới đòi cache có `KẾT QUẢ: ĐẠT`. |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT | Đúng như mô tả: publish theo tag `v*` không kiểm nhánh | `d3858ee`: job `validate` của `deploy.yml` checkout `fetch-depth: 0`, giải `sha-<12>` hoặc `refs/tags/v*` ra commit, đòi `git merge-base --is-ancestor <commit> origin/main`; job `publish` của `images.yml` từ chối commit không nằm trên `main`; README §8 ghi giới hạn (đường tay không kiểm, chưa ghim digest). Phần dư (ghi đè tag GHCR, deploy theo digest) để follow-up theo mặc định của reviewer. |
| RV-02 | ACCEPT | Parser env của Compose in lại dòng bị từ chối | `d3858ee`: `check_env` từ chối mọi dòng không phải trống, `#…` hoặc `KHÓA=giá_trị` không có `" ' $ \`, chỉ in số dòng, trước mọi lệnh `compose`; `ci-smoke.sh` thêm ca `VAPID_PRIVATE_KEY="…` thiếu nháy đóng và kiểm giá trị không lọt ra log. |
| RV-03 | ACCEPT | Cache chỉ ghi lần ĐẠT đầu | `d3858ee`: mọi biên bản `restore-check-*.txt` của `sa-prod` được chép vào `state/prod.restore-drills/`; biên bản mới nhất (theo tên dấu thời gian UTC) phải ĐẠT; `ci-smoke.sh` thêm ca biên bản KHÔNG ĐẠT mới hơn chặn deploy. |

## Re-check (reviewer, after fixes)
**Re-checked at:** `claude/dep-02-03-9b7057@46eb788077aa` (gồm `d3858ee` và `0ad1892`/D-142: README §5 nay yêu cầu GitHub Pro trở lên).
Chỉ đọc mã và thử regex cục bộ; không chạy `ci-smoke.sh`, CI là cổng kiểm (D-137).

| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | YES | `rev-parse --verify --quiet "$ref^{commit}"` nhận SHA rút gọn 12 ký tự; prefix mơ hồ hoặc không tồn tại thì dừng (fail closed). `fetch-depth: 0` lấy đủ nhánh và tag nên có `origin/main` cả khi publish theo tag. Job `validate` luôn chạy định nghĩa của `main` (đã kiểm `GITHUB_REF`), nên đây là chốt thật; kiểm trong `images.yml` chỉ là lớp phụ vì workflow chạy theo tag dùng tệp của chính commit đó. Phần dư (tag `v*` dời sau khi build, ghi đè tag GHCR) là follow-up "deploy theo digest", đã ghi trong README §8. |
| RV-02 | YES | Chuỗi sau khi ghép nháy là `^(#.*\|[A-Za-z_][A-Za-z0-9_]*=[^"'$\]*)?$`; trong ngoặc vuông ERE, `\` là ký tự thường: thử với GNU grep 3.0, `D=a\b` bị bắt, `"`, `'`, `$`, `export` bị bắt, dòng trống/chú thích qua. `set -e`: gán từ pipeline lấy mã của `cut` (0), thêm `\|\| true`, nên không thoát ngầm khi không có dòng sai; `grep -n` chỉ đi vào biến, `die` chỉ in số dòng. Chạy sau kiểm quyền 600 và trước lệnh `compose` đầu tiên. |
| RV-03 | YES | Tên biên bản là `restore-check-%Y%m%dT%H%M%SZ.txt` (`restore-check.sh:133`, UTC) nên `sort \| tail -n 1` đúng thứ tự thời gian. `a && b \|\| die` trong `prod_gate` không bị `set -e` bỏ qua vì hàm được gọi bằng `if` thường. `cp` lỗi (quyền) làm script thoát do `set -e`, không deploy (fail closed, chỉ thiếu thông báo rõ). Ghi chú, không phải finding: khi bản sao lưu hỏng sha256, `restore-check.sh:40-43` thoát sớm mà không để lại biên bản, nên lần thử đó không chặn; nhưng `prod_gate` đã tự kiểm sha256 bản hằng ngày mới nhất. |

**Kết luận re-check:** cả ba finding đã sửa; không còn finding mở. Có thể merge khi CI `checks` + `images` (gồm `ci-smoke.sh`) xanh trên `46eb788` hoặc head mới hơn.

## Needs the user
- **Ghi đè tag GHCR (phần dư của RV-01).** Kiểm "commit thuộc `main`" không ngăn một workflow khác trong repo đẩy đè
  `smart-apartment-*:sha-<commit main>` bằng nội dung khác. Chặn triệt để cần deploy theo digest (ghi digest lúc publish, deploy
  `image@sha256:…`) hoặc ký image: thay đổi lớn hơn phạm vi DEP-02. **Mặc định đề xuất:** nhận rủi ro dư cho đồ án (dữ liệu tổng hợp,
  chỉ người trong nhóm có quyền ghi), ghi follow-up "deploy theo digest"; không chặn PR vì phần này.
- Không có mục nào khác cần quyết định; D-141/A32 giữ nguyên.

## Checkpoint
- **Done:** review bảo mật PR #210 tại `5d924b7b07a2`; 3 finding (1 Medium bảo mật, 1 Low bảo mật, 1 Low).
- **Decisions:** không có quyết định mới; mọi thuộc tính bắt buộc của brief đạt, trừ ràng buộc nguồn gốc image (RV-01).
- **Open questions:** phần dư ghi đè tag GHCR (mục trên, có mặc định).
- **Re-check (01/12/2026, `46eb788077aa`):** RV-01…RV-03 đã sửa; không còn finding mở. Phần dư của RV-01 (deploy theo digest) là follow-up.
- **Next step:** merge khi CI `checks` + `images` (gồm `ci-smoke.sh`) xanh trên head.
