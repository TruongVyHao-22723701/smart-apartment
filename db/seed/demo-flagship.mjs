// Flagship demo scenario (docs/plan/flagship-ai-0612.md §2), ADD-ONLY and synthetic (D-022, D-116):
// ordinary tickets that belong together, so the incident coordination board has something to group.
//   local : npm run seed:flagship   (after db:reset + seed:demo; dev/CI database only)
//   online: ops/deploy/seed-online.sh <env> --confirm-synthetic-data=<host> demo-flagship   (by hand, README)
// It needs the households of demo-rich (units A-02xx, A-03xx, B-02xx) and adds only ticket rows. Run once: a
// marker ticket makes a second run do nothing. Unlike demo-rich, dates are relative to the database clock
// (the board looks at the last 48 hours), so the cluster is "fresh" whenever the seed runs.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { ACCOUNTS } from './data.mjs';
import { checkConfirmation, checkDatabaseUrl } from './online-guard.mjs';

export const LOCK_KEY = 'sa_demo_flagship_seed';

/**
 * unit, minutes ago, category the resident chose (null = left to AI), priority the resident chose, text.
 * Water (A, floors 2-3): one report without diacritics and one with the wrong category on purpose.
 * Elevator (B, floor 2): the same fault described three ways.
 * The rest are unrelated reports that must stay apart.
 */
export const SCENARIO = [
  ['A-0201', 190, 'water', 'high', 'Nhà mình mất nước từ sáng, vòi không ra giọt nào.'],
  ['A-0202', 160, 'water', 'high', 'Tầng 2 cúp nước hoàn toàn, nhờ kiểm tra giúp.'],
  ['A-0203', 120, 'facility', 'normal', 'Không có nước ở bếp và nhà vệ sinh từ 6h sáng.'],
  ['A-0302', 75, null, 'normal', 'mat nuoc roi, khong co nuoc dung ca nha'],
  ['B-0201', 240, 'elevator', 'normal', 'Thang máy số 1 dừng giữa các tầng rồi mới mở cửa.'],
  ['B-0202', 200, 'elevator', 'normal', 'Thang máy kêu to và rung khi lên tầng 5.'],
  ['B-0203', 150, null, 'high', 'Đi thang máy bị giật mạnh, có lúc đứng yên vài giây.'],
  ['A-0301', 300, 'noise', 'normal', 'Hàng xóm khoan tường lúc 22h, mong nhắc nhở giúp.'],
  ['A-0303', 260, 'cleaning', 'normal', 'Rác ở hành lang tầng 3 chưa được thu từ hôm qua.'],
  ['B-0204', 110, 'electric', 'high', 'Đèn hành lang tầng 2 chập chờn, thỉnh thoảng tắt hẳn.'],
  ['B-0205', 95, 'parking', 'normal', 'Xe lạ đỗ chắn lối ra của hầm xe máy.'],
];

const need = (v, what) => {
  if (!v) throw new Error(`Thiếu ${what}: chạy npm run db:reset và npm run seed:demo trước.`);
  return v;
};

/** Adds the scenario inside the caller's transaction. Returns counts, or { skipped: true }. */
export async function insertDemoFlagship(client) {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [LOCK_KEY]);
  const q = async (text, params) => (await client.query(text, params)).rows;
  const marked = await client.query(`SELECT 1 FROM ticket WHERE description = $1 LIMIT 1`, [
    SCENARIO[0][4],
  ]);
  if (marked.rowCount > 0) return { skipped: true, refreshed: await refresh(q) };

  const login = Object.fromEntries(
    (
      await q('SELECT id, login_id FROM user_account WHERE login_id = ANY($1)', [
        ACCOUNTS.map((a) => a.login),
      ])
    ).map((r) => [r.login_id, r.id]),
  );
  const cskh = need(login[ACCOUNTS.find((a) => a.role === 'ADMIN_CSKH').login], 'tài khoản CSKH');
  const units = Object.fromEntries(
    (await q('SELECT id, code, building_id FROM unit')).map((u) => [u.code, u]),
  );
  const homes = Object.fromEntries(
    (
      await q(
        `SELECT DISTINCT ON (unit_id) unit_id, id FROM residency
          WHERE status = 'active' ORDER BY unit_id, (type = 'owner') DESC, id`,
      )
    ).map((r) => [String(r.unit_id), r.id]),
  );

  let tickets = 0;
  for (const [code, minutesAgo, category, priority, text] of SCENARIO) {
    const unit = need(units[code], `căn ${code}`);
    const residency = need(homes[String(unit.id)], `hộ cư trú của ${code}`);
    const [row] = await q(
      `INSERT INTO ticket (building_id, unit_id, reporter_residency_id, entered_by, description, category,
                           priority_selected, status, created_by, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'new',$4, now() - make_interval(mins => $8::int)) RETURNING id, created_at`,
      [unit.building_id, unit.id, residency, cskh, text, category, priority, minutesAgo],
    );
    await client.query(
      `INSERT INTO ticket_status_history (ticket_id, from_status, to_status, actor_id, reason, at)
       VALUES ($1, NULL, 'new', $2, NULL, $3)`,
      [row.id, cskh, row.created_at],
    );
    tickets++;
  }
  return { counts: { ticket: tickets } };
}

/**
 * Second run: the board groups only reports of the last 48 hours, so a scenario seeded days before the demo has
 * gone stale. Every scenario ticket still `new` (nobody touched it in a rehearsal) moves back to "minutes ago".
 * Its history row keeps the first date (ticket_status_history is append-only). Tickets already handled keep
 * their dates. Only synthetic scenario rows change.
 */
async function refresh(q) {
  let moved = 0;
  for (const [, minutesAgo, , , text] of SCENARIO) {
    const rows = await q(
      `UPDATE ticket SET created_at = now() - make_interval(mins => $2::int)
        WHERE description = $1 AND status = 'new' RETURNING id`,
      [text, minutesAgo],
    );
    moved += rows.length;
  }
  return moved;
}

export async function seedDemoFlagship(argv, env) {
  const online = Boolean(env.APP_ORIGINS);
  let databaseUrl;
  if (online) {
    checkConfirmation(argv, env);
    databaseUrl = checkDatabaseUrl(env);
  } else {
    const envFile = new URL('../../.env', import.meta.url);
    if (existsSync(envFile)) process.loadEnvFile(envFile);
    databaseUrl = process.env.OWNER_DATABASE_URL;
    if (!databaseUrl) throw new Error('thiếu OWNER_DATABASE_URL (npm run env:init)');
    const { assertDevOrCi } = await import('./guard.mjs');
    assertDevOrCi([new URL(databaseUrl)], 'seed:flagship');
  }
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query('BEGIN');
    const result = await insertDemoFlagship(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    await client.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const result = await seedDemoFlagship(process.argv.slice(2), process.env);
    if (result.skipped)
      console.log(
        `Kịch bản demo trung tâm điều phối đã có: làm mới giờ gửi của ${result.refreshed} phản ánh còn "Mới".`,
      );
    else
      console.log(
        `Đã thêm kịch bản demo trung tâm điều phối: ${result.counts.ticket} phản ánh (tổng hợp).`,
      );
  } catch (err) {
    console.error(`Seed kịch bản không chạy, cơ sở dữ liệu không đổi: ${err.message}`);
    process.exitCode = 1;
  }
}
