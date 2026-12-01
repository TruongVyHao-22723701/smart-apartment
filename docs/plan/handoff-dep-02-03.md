# Handoff DEP-02/DEP-03 (nhánh `claude/dep-02-03-9b7057`)

**Xong (chưa chạy thử):** `ops/deploy/deploy.sh`, `.github/workflows/deploy.yml`, `ops/deploy/edge/tls-{off,on}.caddy` +
`AOP_MODE` trong edge; tách `db/seed/insert.mjs` khỏi `seed.mjs` (guard dev/CI giữ nguyên).

**Còn lại:** `db/seed/online-guard.mjs` + `online.mjs` (cờ `--confirm-synthetic-data=<host>`, mật khẩu
`SEED_PASSWORD_<TÀI KHOẢN>`, thiếu thì dừng, không in mật khẩu); `compose.seed.yaml` + `seed-online.sh`; target `seed`
trong `Dockerfile`, `.dockerignore`; `images.yml` (build `seed` + `ops/deploy/ci-smoke.sh` chỉ chạy khi `CI=true`:
prepare/seed/deploy/rollback/cổng D-098/AOP); test `apps/api/test/seed/seed-online.test.ts` (mẫu DB tạm:
`test/ops/ops-reports.test.ts:151`); README tiếng Việt `ops/deploy/README.md`; opus-architect review → `docs/reviews/`;
`declog.py add-decision` (DEP-03) sau `npm run sync:main -- --push --no-db`; PR, KHÔNG merge.

**Sự thật đã kiểm 01/12 (tài liệu chính thức):** repo private: required reviewers chỉ có ở Enterprise; Free không có
environment secrets (cần Pro/Team); giới hạn nhánh triển khai có ở Pro/Team
(docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments). Zone-level AOP: tải leaf cert
(CA:FALSE) lên dashboard Origin Server → Authenticated Origin Pulls, bật toggle Zone-level; origin tin root CA tự tạo
(developers.cloudflare.com/ssl/origin-configuration/authenticated-origin-pull/set-up/zone-level/).
**Lưu ý README:** edge `cap_drop: ALL` nên tệp trong `/srv/sa/certs` phải thuộc root; backup unit cần drop-in
`User=<user deploy>` để cổng D-098 đọc được bản sao lưu.
