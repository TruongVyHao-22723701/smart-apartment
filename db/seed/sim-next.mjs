// "Sang tháng mới" for the demo (DEMO-2, P2 of docs/analysis/ux-dashboard-data-lifecycle-v0.1.md): adds the readings of
// period 2026-12 (ml/sim/gen_next_month.py -> ml/sim/out/next/*.csv) on top of the demo-rich data. ADD-ONLY and local or
// staging only (sim-next-guard.mjs): it never edits or deletes a row and refuses production.
//   local   : node db/seed/sim-next.mjs                                      (after npm run seed:demo; dev/CI database)
//   staging : ops/deploy/seed-online.sh staging --confirm-synthetic-data=<host> next-month
// The period is left OPEN with every reading `recorded`: the presenter requests the lock (kỹ thuật/kế toán) and approves
// it (trưởng BQL) on the UI, and A3 then runs by itself on 2026-12 (DATA-2). Run twice = the second run does nothing.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { ACCOUNTS } from './data.mjs';
import { at, LOCK_KEY, MARKER_EMAIL } from './demo-rich-data.mjs';
import { checkDatabaseUrl } from './online-guard.mjs';
import { checkStagingOnly } from './sim-next-guard.mjs';
import { readCsv, simDir } from './sim.mjs';

export const NEXT_PERIOD = '2026-12';
export const PREVIOUS_PERIOD = '2026-11';
const CUTOFF = '2026-12-25';
const START = '2026-11-26';
const int = (s) => Number.parseInt(s, 10);

/** The three CSV of the new period, with their row counts checked. `dir` is the folder of ml/sim/out. */
export function loadNext(dir = simDir()) {
  const water = readCsv(dir, `next/water_reading_${NEXT_PERIOD}`);
  const elec = readCsv(dir, `next/elec_reading_${NEXT_PERIOD}`);
  const labels = readCsv(dir, `next/anomaly_label_${NEXT_PERIOD}`);
  if (water.length !== 122)
    throw new Error(`water_reading_${NEXT_PERIOD}.csv: cần 122 dòng, có ${water.length}`);
  if (elec.length !== 120)
    throw new Error(`elec_reading_${NEXT_PERIOD}.csv: cần 120 dòng, có ${elec.length}`);
  for (const r of [...water, ...elec])
    if (r.period_code !== NEXT_PERIOD)
      throw new Error(`CSV kỳ mới: dòng thuộc kỳ ${r.period_code}`);
  return { water, elec, labels };
}

/** Adds period 2026-12 inside the caller's transaction. Returns counts, or { skipped: reason }. */
export async function insertNextPeriod(client, dir = simDir()) {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [LOCK_KEY]);
  const q = async (text, params) => (await client.query(text, params)).rows;
  if ((await q('SELECT 1 FROM person WHERE email = $1', [MARKER_EMAIL])).length === 0)
    throw new Error('Chưa có dữ liệu demo-rich: chạy demo-rich (npm run seed:demo) trước.');
  const project = (await q('SELECT id FROM project ORDER BY id LIMIT 1'))[0];
  if (!project) throw new Error('Chưa có dự án');
  const periodRow = async (code) =>
    (
      await q(
        'SELECT id, reading_locked_at FROM billing_period WHERE project_id = $1 AND code = $2',
        [project.id, code],
      )
    )[0];
  const prevPeriod = await periodRow(PREVIOUS_PERIOD);
  if (!prevPeriod?.reading_locked_at)
    throw new Error(`Kỳ ${PREVIOUS_PERIOD} chưa khóa chỉ số: chạy demo-rich đầy đủ trước.`);
  let period = await periodRow(NEXT_PERIOD);
  if (period) {
    const [{ n }] = await q('SELECT count(*)::int AS n FROM meter_reading WHERE period_id = $1', [
      period.id,
    ]);
    if (n > 0) return { skipped: `kỳ ${NEXT_PERIOD} đã có ${n} chỉ số, không thêm gì` };
  } else {
    await client.query(
      `INSERT INTO billing_period (project_id, code, cutoff_date, period_start, kind) VALUES ($1,$2,$3,$4,'regular')`,
      [project.id, NEXT_PERIOD, CUTOFF, START],
    );
    period = await periodRow(NEXT_PERIOD);
  }

  const { water, elec, labels } = loadNext(dir);
  const meters = await q('SELECT id, unit_id, building_id, kind FROM meter WHERE active');
  const meterOf = Object.fromEntries(
    meters.map((m) => [m.kind === 'master' ? `master:${m.building_id}` : `unit:${m.unit_id}`, m]),
  );
  const buildings = Object.fromEntries(
    (await q('SELECT id, code FROM building')).map((b) => [b.code, b.id]),
  );
  const unitByCode = Object.fromEntries(
    (await q('SELECT id, code, building_id FROM unit')).map((u) => [u.code, u]),
  );
  const prev = Object.fromEntries(
    (
      await q(
        `SELECT id, meter_id, value_m3_x1000 FROM meter_reading WHERE period_id = $1 AND reading_kind = 'period_close'`,
        [prevPeriod.id],
      )
    ).map((r) => [r.meter_id, r]),
  );
  const logins = Object.fromEntries(
    (
      await q('SELECT id, login_id FROM user_account WHERE login_id = ANY($1)', [
        ACCOUNTS.map((a) => a.login),
      ])
    ).map((r) => [r.login_id, r.id]),
  );
  const tech = (b) => {
    const a = ACCOUNTS.find((x) => x.role === 'TECH' && x.building === b);
    if (!a || !logins[a.login]) throw new Error(`Thiếu tài khoản kỹ thuật tòa ${b}`);
    return logins[a.login];
  };

  const counts = { meter_reading: 0, elec_reading_sim: 0, sim_anomaly_label: 0 };
  for (const r of water) {
    const isMaster = r.meter_kind === 'master';
    const unit = isMaster ? null : unitByCode[r.unit_code];
    const buildingId = isMaster ? buildings[r.building_code] : unit?.building_id;
    const meter = meterOf[isMaster ? `master:${buildingId}` : `unit:${unit?.id}`];
    if (!buildingId || !meter)
      throw new Error(`CSV kỳ mới: không có đồng hồ cho ${r.unit_code || r.building_code}`);
    const before = prev[meter.id];
    if (
      !before ||
      Number(before.value_m3_x1000) + int(r.consumption_m3_x1000) !== int(r.value_m3_x1000)
    )
      throw new Error(
        `CSV kỳ mới không nối được với chỉ số kỳ ${PREVIOUS_PERIOD} của ${r.unit_code || `tòa ${r.building_code}`}: sinh lại bằng ml/sim/gen_next_month.py`,
      );
    await client.query(
      `INSERT INTO meter_reading (meter_id, period_id, building_id, unit_id, value_m3_x1000, prev_reading_id,
                                 consumption_m3_x1000, reading_kind, measured_on, source, status, recorded_by, recorded_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'period_close',$8,'simulated','recorded',$9,$10)`,
      [
        meter.id,
        period.id,
        buildingId,
        unit?.id ?? null,
        int(r.value_m3_x1000),
        before.id,
        int(r.consumption_m3_x1000),
        CUTOFF,
        tech(r.building_code),
        at(CUTOFF, 17),
      ],
    );
    counts.meter_reading++;
  }
  const eu = elec.map((r) => unitByCode[r.unit_code]);
  const bad = eu.findIndex((u) => !u);
  if (bad >= 0)
    throw new Error(`elec_reading_${NEXT_PERIOD}.csv dòng ${bad + 2}: căn không có trong seed`);
  await client.query(
    `INSERT INTO elec_reading_sim (unit_id, building_id, period_id, kwh_x1000)
     SELECT * FROM unnest($1::bigint[], $2::bigint[], $3::bigint[], $4::bigint[])
     ON CONFLICT (unit_id, period_id) DO NOTHING`,
    [
      eu.map((u) => u.id),
      eu.map((u) => u.building_id),
      eu.map(() => period.id),
      elec.map((r) => int(r.kwh_x1000)),
    ],
  );
  counts.elec_reading_sim = elec.length;
  for (const l of labels) {
    await client.query(
      `INSERT INTO sim_anomaly_label (unit_id, building_id, period_from, period_to, kind, magnitude, expected_rule)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        l.unit_code ? unitByCode[l.unit_code]?.id : null,
        buildings[l.building_code],
        l.period_from,
        l.period_to,
        l.kind,
        l.magnitude === '' ? null : l.magnitude,
        l.expected_rule,
      ],
    );
    counts.sim_anomaly_label++;
  }
  return { counts };
}

/** Entry used by the CLI and by tests: checks, connection, one transaction. */
export async function seedNextMonth(argv, env) {
  let databaseUrl;
  if (env.APP_ORIGINS) {
    checkStagingOnly(argv, env); // confirmation flag + staging host, before any connection
    databaseUrl = checkDatabaseUrl(env);
  } else {
    const envFile = new URL('../../.env', import.meta.url);
    if (existsSync(envFile)) process.loadEnvFile(envFile);
    databaseUrl = process.env.OWNER_DATABASE_URL;
    if (!databaseUrl) throw new Error('thiếu OWNER_DATABASE_URL (npm run env:init)');
    // guard.mjs is not in the seed image, so this branch refuses there.
    const { assertDevOrCi } = await import('./guard.mjs');
    assertDevOrCi([new URL(databaseUrl)], 'sim-next');
  }
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query('BEGIN');
    const result = await insertNextPeriod(client);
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
    const result = await seedNextMonth(process.argv.slice(2), process.env);
    if (result.skipped) console.log(`Không thêm gì: ${result.skipped}.`);
    else {
      console.log(
        `Đã thêm chỉ số kỳ ${NEXT_PERIOD} (tổng hợp, D-022); kỳ còn mở, chưa đề nghị khóa. Đề nghị và duyệt khóa trên giao diện để A3 tự chạy.`,
      );
      console.table(result.counts);
    }
  } catch (err) {
    console.error(`Không chạy, cơ sở dữ liệu không đổi: ${err.message}`);
    process.exitCode = 1;
  }
}
