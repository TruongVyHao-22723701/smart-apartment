// Simulated operating data (D-186/D-187): reads the CSV that ml/sim/gen_ops.py writes (seed 20261207) and loads
// the water history, the unit/project profiles, the simulated electricity and the anomaly labels. Called by
// demo-rich.mjs inside its transaction. Nothing is invented here: a missing or malformed CSV stops the run.
//   SIM_CSV_DIR  folder with the CSV files (default: ml/sim/out)
// Every row is data_origin = synthetic (D-022): no real person, address or meter.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { A3_DEFAULT, runA3 } from './sim-a3.mjs';

export const SIM_FILES = [
  'project_profile',
  'building_profile',
  'unit_profile',
  'water_reading',
  'elec_reading',
  'anomaly_label',
];

export const simDir = (env = process.env) =>
  env.SIM_CSV_DIR ?? fileURLToPath(new URL('../../ml/sim/out/', import.meta.url));

/** RFC 4180 subset: commas, double quotes, CRLF or LF. Returns rows of strings. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** One CSV as an array of objects keyed by the header row. */
export function readCsv(dir, name) {
  const file = new URL(`${name}.csv`, `file:///${dir.replace(/\\/g, '/').replace(/\/?$/, '/')}`);
  const path = fileURLToPath(file);
  if (!existsSync(path))
    throw new Error(
      `Thiếu ${name}.csv trong ${dir}: chạy ml/sim/gen_ops.py hoặc đặt SIM_CSV_DIR tới thư mục CSV giả lập.`,
    );
  const [head, ...body] = parseCsv(readFileSync(path, 'utf8'));
  return body.map((cells, n) => {
    if (cells.length !== head.length)
      throw new Error(`${name}.csv dòng ${n + 2}: ${cells.length} cột, cần ${head.length}`);
    return Object.fromEntries(head.map((h, i) => [h, cells[i]]));
  });
}

const int = (s) => (s === '' || s === undefined ? null : Number.parseInt(s, 10));
const bool = (s) => s === 'true';

/** Loads and shapes the CSV. `sha` lets a run log which files it read (deterministic seed, plan §C.2). */
export function loadSim(dir = simDir()) {
  const raw = Object.fromEntries(SIM_FILES.map((f) => [f, readCsv(dir, f)]));
  const sha = Object.fromEntries(
    SIM_FILES.map((f) => [
      f,
      createHash('sha256')
        .update(
          readFileSync(
            fileURLToPath(
              new URL(`${f}.csv`, `file:///${dir.replace(/\\/g, '/').replace(/\/?$/, '/')}`),
            ),
          ),
        )
        .digest('hex'),
    ]),
  );
  /** unit code → period → { value, cons }; master: building code → period → { value, cons } */
  const unitWater = new Map();
  const masterWater = new Map();
  for (const r of raw.water_reading) {
    const target = r.meter_kind === 'master' ? masterWater : unitWater;
    const key = r.meter_kind === 'master' ? r.building_code : r.unit_code;
    if (!target.has(key)) target.set(key, new Map());
    target.get(key).set(r.period_code, {
      value: int(r.value_m3_x1000),
      cons: int(r.consumption_m3_x1000),
    });
  }
  return { raw, sha, unitWater, masterWater };
}

/** The periods the CSV must cover, oldest first; the first has a baseline reading only. */
export function checkPeriods(sim, periods) {
  const want = periods.map((p) => p.code);
  for (const [code, series] of sim.unitWater)
    for (const c of want)
      if (!series.has(c)) throw new Error(`water_reading.csv: căn ${code} thiếu kỳ ${c}`);
  for (const [code, series] of sim.masterWater)
    for (const c of want)
      if (!series.has(c)) throw new Error(`water_reading.csv: đồng hồ tổng ${code} thiếu kỳ ${c}`);
}

/**
 * A3 flags for the whole history, per building, as the real job would raise them period by period.
 * Returns [{ building, period, unitCode|null, rule, snapshot }].
 */
export function a3FlagsFromSim(sim, periods, unitsOfBuilding, cfg = A3_DEFAULT) {
  const out = [];
  for (const [building, codes] of Object.entries(unitsOfBuilding)) {
    const series = periods.map((p, i) => ({
      code: p.code,
      irregular: i === 0, // period_kind 'first': a baseline, not judged
      units: codes.map((c) => ({
        unitCode: c,
        value: sim.unitWater.get(c)?.get(p.code)?.cons ?? null,
      })),
      master: sim.masterWater.get(building)?.get(p.code)?.cons ?? null,
    }));
    for (const f of runA3(series, cfg)) out.push({ building, ...f });
  }
  return out;
}

/**
 * Inserts every unit's and building's water readings (period_close, source simulated, recorded/verified; the
 * caller locks the periods afterwards). Returns lookups the rest of demo-rich needs.
 */
export async function insertSimWater(client, ctx) {
  const { sim, periods, periodId, meterOf, unitByCode, buildings, who, at, addDays } = ctx;
  const last = periods.length - 1;
  const cons = {}; // unit code → period → milli m³
  const readingId = {}; // `${unit code}|${period}` and `master:${building}|${period}` → id
  const insert = async (meter, p, i, buildingId, unitId, v, prev, recordedBy) => {
    const row = await client.query(
      `INSERT INTO meter_reading (meter_id, period_id, building_id, unit_id, value_m3_x1000, prev_reading_id,
                                 consumption_m3_x1000, reading_kind, measured_on, source, status, recorded_by,
                                 verified_by, verified_at, recorded_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'period_close',$8,'simulated',$9,$10,$11,$12,$13) RETURNING id`,
      [
        meter.id,
        periodId[p.code],
        buildingId,
        unitId,
        v.value,
        prev,
        v.cons,
        p.cutoff,
        i === last ? 'recorded' : 'verified',
        recordedBy,
        i === last ? null : who.head,
        i === last ? null : at(addDays(p.cutoff, 1), 9),
        at(p.cutoff, 17),
      ],
    );
    return row.rows[0].id;
  };
  let n = 0;
  for (const [code, series] of sim.unitWater) {
    const unit = unitByCode[code];
    const meter = unit && meterOf[`unit:${unit.id}`];
    if (!meter) throw new Error(`Căn ${code} (CSV nước) không có đồng hồ hoặc không có trong seed`);
    cons[code] = {};
    let prev = null;
    for (const [i, p] of periods.entries()) {
      const v = series.get(p.code);
      prev = await insert(
        meter,
        p,
        i,
        unit.building_id,
        unit.id,
        v,
        prev,
        code[0] === 'A' ? who.techA : who.techB,
      );
      n++;
      readingId[`${code}|${p.code}`] = prev;
      if (v.cons !== null) cons[code][p.code] = v.cons;
    }
  }
  for (const [bc, series] of sim.masterWater) {
    const meter = meterOf[`master:${buildings[bc]}`];
    if (!meter) throw new Error(`Tòa ${bc} không có đồng hồ tổng`);
    let prev = null;
    for (const [i, p] of periods.entries()) {
      prev = await insert(
        meter,
        p,
        i,
        buildings[bc],
        null,
        series.get(p.code),
        prev,
        bc === 'A' ? who.techA : who.techB,
      );
      n++;
      readingId[`master:${bc}|${p.code}`] = prev;
    }
  }
  return { cons, readingId, readings: n };
}

/** Profiles, electricity and labels. Needs the unit and period ids of the caller. */
export async function insertSimProfiles(client, ctx) {
  const { sim, projectId, buildings, unitByCode, periodId } = ctx;
  const counts = {};
  const [pp] = sim.raw.project_profile;
  if (!pp) throw new Error('project_profile.csv rỗng');
  await client.query(
    `INSERT INTO project_profile (project_id, code, province, ward, street_address, latitude, longitude, common_amenities)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (project_id) DO NOTHING`,
    [
      projectId,
      pp.project_code,
      pp.province,
      pp.ward,
      pp.street_address,
      pp.latitude,
      pp.longitude,
      pp.common_amenities.split('|'),
    ],
  );
  for (const b of sim.raw.building_profile) {
    if (!buildings[b.building_code])
      throw new Error(`building_profile.csv: tòa ${b.building_code} không có trong seed`);
    await client.query(
      `INSERT INTO building_profile (building_id, floors, handover_year) VALUES ($1,$2,$3) ON CONFLICT (building_id) DO NOTHING`,
      [buildings[b.building_code], int(b.floors), int(b.handover_year)],
    );
  }
  const up = sim.raw.unit_profile;
  const ids = up.map((r) => {
    const u = unitByCode[r.unit_code];
    if (!u) throw new Error(`unit_profile.csv: căn ${r.unit_code} không có trong seed`);
    return u.id;
  });
  await client.query(
    `INSERT INTO unit_profile (unit_id, unit_type, bedrooms, bathrooms, orientation, position, corner, view, furnished,
                              parking_slots, pets_allowed, household_size, tenure, ref_rent_vnd)
     SELECT * FROM unnest($1::bigint[], $2::varchar[], $3::smallint[], $4::smallint[], $5::varchar[], $6::smallint[],
                          $7::boolean[], $8::varchar[], $9::varchar[], $10::smallint[], $11::boolean[], $12::smallint[],
                          $13::varchar[], $14::bigint[])
     ON CONFLICT (unit_id) DO NOTHING`,
    [
      ids,
      up.map((r) => r.unit_type),
      up.map((r) => int(r.bedrooms)),
      up.map((r) => int(r.bathrooms)),
      up.map((r) => r.orientation || null),
      up.map((r) => int(r.position)),
      up.map((r) => bool(r.corner)),
      up.map((r) => r.view || null),
      up.map((r) => r.furnished || null),
      up.map((r) => int(r.parking_slots)),
      up.map((r) => bool(r.pets_allowed)),
      up.map((r) => int(r.household_size)),
      up.map((r) => r.tenure),
      up.map((r) => int(r.ref_rent_vnd)),
    ],
  );
  counts.unit_profile = up.length;

  const el = sim.raw.elec_reading;
  const eu = el.map((r) => unitByCode[r.unit_code]);
  const bad = el.findIndex((r, i) => !eu[i] || !periodId[r.period_code]);
  if (bad >= 0)
    throw new Error(`elec_reading.csv dòng ${bad + 2}: căn hoặc kỳ không có trong seed`);
  await client.query(
    `INSERT INTO elec_reading_sim (unit_id, building_id, period_id, kwh_x1000)
     SELECT * FROM unnest($1::bigint[], $2::bigint[], $3::bigint[], $4::bigint[])
     ON CONFLICT (unit_id, period_id) DO NOTHING`,
    [
      eu.map((u) => u.id),
      eu.map((u) => u.building_id),
      el.map((r) => periodId[r.period_code]),
      el.map((r) => int(r.kwh_x1000)),
    ],
  );
  counts.elec_reading_sim = el.length;

  const lb = sim.raw.anomaly_label;
  if ((await client.query('SELECT 1 FROM sim_anomaly_label LIMIT 1')).rowCount === 0)
    for (const r of lb)
      await client.query(
        `INSERT INTO sim_anomaly_label (unit_id, building_id, period_from, period_to, kind, magnitude, expected_rule)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          r.unit_code ? unitByCode[r.unit_code]?.id : null,
          buildings[r.building_code],
          r.period_from,
          r.period_to,
          r.kind,
          r.magnitude === '' ? null : r.magnitude,
          r.expected_rule,
        ],
      );
  counts.sim_anomaly_label = lb.length;
  return counts;
}

/** Conclusion a person would record on an old flag: confirmed when it lies in a planted label, else false alarm. */
export function conclusionFor(flag, labels) {
  const hit = labels.find(
    (l) =>
      l.building_code === flag.building &&
      (l.unit_code || null) === flag.unitCode &&
      l.expected_rule === flag.rule &&
      flag.period >= l.period_from &&
      flag.period <= l.period_to,
  );
  return hit ? 'confirmed' : 'false_alarm';
}
