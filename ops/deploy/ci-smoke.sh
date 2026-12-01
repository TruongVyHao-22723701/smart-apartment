#!/bin/sh
# CI only (images.yml): runs deploy.sh and seed-online.sh against images built on the runner, with the
# real compose files, both project names and real backups. Needs sudo and systemd. NEVER on the VPS:
# it uses the project names sa-staging / sa-prod. All values are random and thrown away with the runner.
set -eu
[ "${CI:-}" = true ] || { echo "ci-smoke.sh chỉ chạy trong CI" >&2; exit 1; }
[ -z "$(docker ps -aq --filter label=com.docker.compose.project=sa-prod)" ] || { echo "đã có stack sa-prod: dừng" >&2; exit 1; }

HERE=$(cd "$(dirname "$0")" && pwd)
export SA_ROOT="$(mktemp -d)" SA_SKIP_PULL=1
T1=sha-000000000000
T2=sha-111111111111
rand() { openssl rand -hex 32; }
ok() { printf '== ĐẠT: %s\n' "$*"; }
fail() { printf '== KHÔNG ĐẠT: %s\n' "$*" >&2; exit 1; }
# expect_refusal <text the output must contain> <command...>
expect_refusal() {
  _want=$1
  shift
  if "$@" > "$SA_ROOT/refusal.log" 2>&1; then cat "$SA_ROOT/refusal.log"; fail "lệnh phải bị từ chối: $*"; fi
  grep -qF -- "$_want" "$SA_ROOT/refusal.log" || { cat "$SA_ROOT/refusal.log"; fail "từ chối sai lý do (cần: $_want)"; }
  ok "bị từ chối đúng: $_want"
}

write_env() {
  umask 077
  cat > "$SA_ROOT/$1.env" <<EOF
IMAGE_OWNER=ci-smoke
IMAGE_TAG=$T1
POSTGRES_USER=sa_admin
POSTGRES_PASSWORD=$(rand)
SA_OWNER_PASSWORD=$(rand)
SA_APP_PASSWORD=$(rand)
AUTH_HASH_KEY=$(rand)
APP_ORIGINS=https://$1.example.test
EDGE_ALIAS=sa-$1-web
EDGE_NETWORK=sa-edge-$1
EOF
}
write_seed_env() {
  umask 077
  for k in SYSADMIN BQL CSKH KETOAN THUQUY BQT KYTHUAT_TOA_A KYTHUAT_TOA_B CUDAN BAOVE_TOA_A DOIMATKHAU; do
    printf 'SEED_PASSWORD_%s=%s\n' "$k" "$(openssl rand -hex 20)"
  done > "$SA_ROOT/seed-$1.env"
}
api_ready() {
  docker compose -p "sa-$1" --env-file "$SA_ROOT/$1.env" -f "$HERE/compose.app.yaml" \
    exec -T web wget -qO- http://127.0.0.1:8080/api/v1/ready < /dev/null | grep -q '"status":"ready"'
}
for target in api migrate web seed; do
  docker tag "ghcr.io/ci-smoke/smart-apartment-$target:$T1" "ghcr.io/ci-smoke/smart-apartment-$target:$T2"
done

# The VAPID command of the README runs in the api image without network; the keys are discarded.
docker run --rm --network none "ghcr.io/ci-smoke/smart-apartment-api:$T1"   node -e "if (!require('web-push').generateVAPIDKeys().privateKey) process.exit(1)" || fail "lệnh tạo khóa VAPID"
ok "image api tạo được khóa VAPID"

# --- refusals that need no stack -------------------------------------------------------------------
write_env staging
expect_refusal 'IMAGE_TAG' sh "$HERE/deploy.sh" staging deploy latest
chmod 644 "$SA_ROOT/staging.env"
expect_refusal 'quyền 600' sh "$HERE/deploy.sh" staging deploy "$T1"
chmod 600 "$SA_ROOT/staging.env"
echo 'VAPID_PRIVATE_KEY="smoke-unterminated-value' >> "$SA_ROOT/staging.env"
expect_refusal 'không đúng dạng' sh "$HERE/deploy.sh" staging deploy "$T1"
grep -q smoke-unterminated "$SA_ROOT/refusal.log" && fail "giá trị trong tệp env lọt ra log"
sed -i '$d' "$SA_ROOT/staging.env"
cp "$SA_ROOT/staging.env" "$SA_ROOT/prod.env"
expect_refusal 'EDGE_NETWORK' sh "$HERE/deploy.sh" prod deploy "$T1"
sed -i 's/^SA_APP_PASSWORD=.*/SA_APP_PASSWORD=ci_app_not_secret_0123456789/' "$SA_ROOT/prod.env"
expect_refusal 'giá trị mẫu' sh "$HERE/deploy.sh" prod deploy "$T1"

# --- staging: prepare, seed once, deploy, rollback --------------------------------------------------
sh "$HERE/deploy.sh" staging prepare "$T1"
[ -z "$(docker ps -aq --filter label=com.docker.compose.project=sa-staging --filter label=com.docker.compose.service=api)" ] ||
  fail "prepare không được chạy api"
write_seed_env staging
expect_refusal 'không khớp môi trường' sh "$HERE/seed-online.sh" staging --confirm-synthetic-data=prod.example.test
mv "$SA_ROOT/seed-staging.env" "$SA_ROOT/seed-staging.full"
(umask 077; grep -v '^SEED_PASSWORD_SYSADMIN=' "$SA_ROOT/seed-staging.full" > "$SA_ROOT/seed-staging.env")
expect_refusal 'SEED_PASSWORD_SYSADMIN' sh "$HERE/seed-online.sh" staging --confirm-synthetic-data=staging.example.test
mv "$SA_ROOT/seed-staging.full" "$SA_ROOT/seed-staging.env"
sh "$HERE/seed-online.sh" staging --confirm-synthetic-data=staging.example.test > "$SA_ROOT/seed.log" 2>&1 ||
  { cat "$SA_ROOT/seed.log"; fail "seed online"; }
cat "$SA_ROOT/seed.log"
cut -d= -f2 "$SA_ROOT/seed-staging.env" | grep -qFf - "$SA_ROOT/seed.log" && fail "log seed có mật khẩu"
ok "seed online chạy, log không có mật khẩu"
expect_refusal 'đã có dữ liệu' sh "$HERE/seed-online.sh" staging --confirm-synthetic-data=staging.example.test

sh "$HERE/deploy.sh" staging deploy "$T1"
api_ready staging || fail "api staging chưa ready"
expect_refusal 'chưa từng deploy' sh "$HERE/deploy.sh" staging prepare "$T1"
expect_refusal 'chưa từng chạy' sh "$HERE/deploy.sh" staging rollback "$T2"
sh "$HERE/deploy.sh" staging deploy "$T2"
sh "$HERE/deploy.sh" staging rollback "$T1"
api_ready staging || fail "api staging chưa ready sau rollback"
grep -qx "IMAGE_TAG=$T1" "$SA_ROOT/staging.env" || fail "IMAGE_TAG không được cập nhật"
ok "staging: prepare, seed, deploy, rollback"

# --- prod: the D-098 gate -------------------------------------------------------------------------
write_env prod
sh "$HERE/deploy.sh" prod prepare "$T1"
expect_refusal 'D-098: lịch sao lưu' sh "$HERE/deploy.sh" prod deploy "$T1"
sudo cp "$HERE/../backup/systemd/sa-backup@.service" "$HERE/../backup/systemd/sa-backup@.timer" /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now sa-backup@prod.timer
expect_refusal 'D-098: chưa có bản sao lưu' sh "$HERE/deploy.sh" prod deploy "$T1"
SA_COMPOSE_PROJECT=sa-prod SA_BACKUP_DIR="$SA_ROOT/backups/prod" sh "$HERE/../backup/backup.sh"
expect_refusal 'D-098: biên bản' sh "$HERE/deploy.sh" prod deploy "$T1"
SA_COMPOSE_PROJECT=sa-prod SA_BACKUP_DIR="$SA_ROOT/backups/prod" sh "$HERE/../backup/restore-check.sh"
# A newer failed drill blocks, even though an older one passed.
_bk=$(ls -d "$SA_ROOT"/backups/prod/2* | head -n 1)
printf 'Bản sao lưu : x  (project sa-prod)\nKẾT QUẢ: KHÔNG ĐẠT (1 mục)\n' > "$_bk/restore-check-99990101T000000Z.txt"
expect_refusal 'D-098: biên bản' sh "$HERE/deploy.sh" prod deploy "$T1"
rm "$_bk/restore-check-99990101T000000Z.txt" "$SA_ROOT/state/prod.restore-drills/restore-check-99990101T000000Z.txt"
sh "$HERE/deploy.sh" prod deploy "$T1"
ls "$SA_ROOT/backups/prod" | grep -q '_pre-deploy$' || fail "không có bản sao lưu trước deploy"
api_ready prod || fail "api prod chưa ready"
ok "prod: cổng D-098 chặn đúng và cho qua khi đủ điều kiện"

# --- edge: Authenticated Origin Pulls -------------------------------------------------------------
C="$SA_ROOT/certs"
mkdir -p "$C"
chmod 755 "$C"
(
  cd "$C"
  printf 'basicConstraints=CA:FALSE\nextendedKeyUsage=clientAuth\n' > client.ext
  printf 'subjectAltName=DNS:app.example.test,DNS:staging.example.test\n' > origin.ext
  openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj '/CN=ci-aop-root' -keyout aop-root.key -out aop-ca.pem 2>/dev/null
  openssl req -newkey rsa:2048 -nodes -subj '/CN=app.example.test' -keyout client.key -out client.csr 2>/dev/null
  openssl x509 -req -in client.csr -CA aop-ca.pem -CAkey aop-root.key -CAcreateserial -days 2 -extfile client.ext -out client.pem 2>/dev/null
  openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj '/CN=app.example.test' -addext 'subjectAltName=DNS:app.example.test,DNS:staging.example.test' -keyout origin.key -out origin.pem 2>/dev/null
)
cp "$C/origin.pem" "$SA_ROOT/origin-trust.pem"
# As on the VPS: the edge drops all capabilities, so its root user can only read files it owns.
sudo chown root:root "$C/origin.pem" "$C/origin.key" "$C/aop-ca.pem"
sudo chmod 600 "$C/origin.pem" "$C/origin.key" "$C/aop-ca.pem"
edge() {
  CERT_DIR="$C" PROD_HOST=app.example.test STAGING_HOST=staging.example.test CF_RANGES='127.0.0.0/8 172.16.0.0/12 192.168.0.0/16 10.0.0.0/8' \
    AOP_MODE="$1" docker compose -p sa-edge -f "$HERE/edge/compose.yaml" up -d --force-recreate
}
call() {
  curl -sS --fail --max-time 10 --cacert "$SA_ROOT/origin-trust.pem" \
    --resolve app.example.test:443:127.0.0.1 "$@" https://app.example.test/api/v1/ready
}
# Retries only while the proxy is starting.
wait_ready() { call --retry 15 --retry-delay 2 --retry-all-errors "$@" | grep -q '"status":"ready"'; }
edge off
wait_ready || fail "edge AOP=off không trả ready"
edge on
wait_ready --cert "$C/client.pem" --key "$C/client.key" || fail "edge AOP=on từ chối chứng chỉ client hợp lệ"
if call > /dev/null 2>&1; then fail "edge AOP=on nhận kết nối không có chứng chỉ client"; fi
ok "edge: AOP off nhận, AOP on chỉ nhận chứng chỉ client do CA của mình ký"
