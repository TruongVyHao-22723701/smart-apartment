// Rich synthetic demo data, ADD-ONLY (D-171): residents, three fee periods in every payment state, tickets in every
// status with comments and ratings, 12 months of water readings with planted anomalies, guest QR passes and scans,
// personal notifications, vehicles, amenity bookings and household declarations waiting for approval.
//   local : npm run seed:demo                                   (after db:reset; dev/CI database only)
//   online: ops/deploy/seed-online.sh <env> --confirm-synthetic-data=<host> demo-rich   (by hand, README)
// It adds rows and never edits or deletes existing ones (only vacant → occupied on the units it fills). Run once:
// a marker person makes a second run do nothing, an advisory lock serialises two runs, ON CONFLICT DO NOTHING
// covers the shared rows (billing periods, notices of the Live demo). Nothing is read from the clock: every date
// comes from demo-rich-data.mjs (DEMO_TODAY), so overdue states do not depend on the machine's time.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { ACCOUNTS } from './data.mjs';
import { checkConfirmation, checkDatabaseUrl } from './online-guard.mjs';
import * as D from './demo-rich-data.mjs';

const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

/** Adds the rich demo data inside the caller's transaction. Returns counts, or { skipped: true }. */
export async function insertDemoRich(client) {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [D.LOCK_KEY]);
  const marked = await client.query('SELECT 1 FROM person WHERE email = $1', [D.MARKER_EMAIL]);
  if (marked.rowCount > 0) {
    // A run before the lock step existed left the 13 periods open: lock them now (idempotent).
    const locked = await lockDemoPeriods(client);
    return { skipped: true, locked };
  }

  const q = async (text, params) => (await client.query(text, params)).rows;
  const one = async (text, params) => {
    const rows = await q(text, params);
    if (!rows[0]) throw new Error(`Không có dòng nào cho: ${text.slice(0, 60)}…`);
    return rows[0];
  };
  const count = {};
  const bump = (k, n = 1) => (count[k] = (count[k] ?? 0) + n);

  // ---------- lookups ----------
  const userRows = await q('SELECT id, login_id FROM user_account WHERE login_id = ANY($1)', [
    ACCOUNTS.map((a) => a.login),
  ]);
  const uid = Object.fromEntries(userRows.map((r) => [r.login_id, r.id]));
  const byRole = (role, building) => {
    const a = ACCOUNTS.find((x) => x.role === role && (!building || x.building === building));
    if (!a || !uid[a.login])
      throw new Error(`Thiếu tài khoản ${role}: chạy npm run db:reset trước.`);
    return uid[a.login];
  };
  const U = {
    sysadmin: byRole('SYSADMIN'),
    head: byRole('BQL_HEAD'),
    cskh: byRole('ADMIN_CSKH'),
    accountant: byRole('ACCOUNTANT'),
    treasurer: byRole('TREASURER'),
    resident: byRole('RESIDENT'),
    techA: byRole('TECH', 'A'),
    techB: byRole('TECH', 'B'),
    guardA: byRole('GUARD', 'A'),
    guardB: uid['doimatkhau.demo@example.test'],
  };
  const project = await one('SELECT id FROM project ORDER BY id LIMIT 1');
  const buildings = Object.fromEntries(
    (await q('SELECT id, code FROM building')).map((b) => [b.code, b.id]),
  );
  const unitRows = await q('SELECT u.id, u.code, u.building_id, u.area_m2_x100 FROM unit u');
  const unitByCode = Object.fromEntries(unitRows.map((u) => [u.code, u]));
  const DEMO = [...D.BASE_RESIDENT_UNITS, ...D.newResidentUnits()];
  for (const c of DEMO) if (!unitByCode[c]) throw new Error(`Thiếu căn ${c}`);
  const buildingCode = (c) => c[0];
  const techOf = (c) => (buildingCode(c) === 'A' ? U.techA : U.techB);

  // ---------- 1. people and residencies ----------
  let personNo = 0;
  const newPerson = async (role, createdAt) => {
    const p = D.makePerson(++personNo, role);
    const row = await one(
      `INSERT INTO person (full_name, phone, email, created_at, created_by, birth_date, gender, national_id, hometown)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [
        p.fullName,
        p.phone,
        p.email,
        createdAt,
        U.cskh,
        p.birthDate,
        p.gender,
        p.nationalId,
        p.hometown,
      ],
    );
    bump('person');
    return { id: row.id, ...p };
  };
  const addResidency = async (unit, personId, type, validFrom, extra = {}) => {
    const status = extra.status ?? 'active';
    const row = await one(
      `INSERT INTO residency (person_id, unit_id, building_id, type, status, valid_from, valid_to, reject_reason,
                              approved_by, approved_at, created_by, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [
        personId,
        unit.id,
        unit.building_id,
        type,
        status,
        validFrom,
        extra.validTo ?? null,
        extra.reason ?? null,
        status === 'active' || status === 'ended' ? U.head : null,
        status === 'active' || status === 'ended' ? D.at(validFrom, 10) : null,
        U.cskh,
        D.at(validFrom, 9),
      ],
    );
    bump('residency');
    return row.id;
  };
  /** unit code → { primary: {residencyId, personId, name}, all: [...] } */
  const home = {};
  for (const code of D.BASE_RESIDENT_UNITS) {
    const rows = await q(
      `SELECT r.id, r.person_id, r.type, p.full_name FROM residency r JOIN person p ON p.id = r.person_id
        WHERE r.unit_id = $1 AND r.status = 'active' ORDER BY r.id`,
      [unitByCode[code].id],
    );
    const primary = rows.find((r) => r.type === 'tenant') ?? rows[0];
    home[code] = {
      primary: { residencyId: primary.id, personId: primary.person_id, name: primary.full_name },
      all: rows,
    };
  }
  const newUnits = D.newResidentUnits();
  for (const [k, code] of newUnits.entries()) {
    const unit = unitByCode[code];
    const shape = D.householdShape(k + 1);
    const members = [];
    const from = `2026-0${1 + (k % 8)}-01`;
    for (const m of shape) {
      const person = await newPerson(m.role, D.at(from, 9));
      const residencyId = await addResidency(
        unit,
        person.id,
        m.type,
        m.type === 'tenant' ? `2026-0${2 + (k % 6)}-01` : from,
        m.type === 'tenant' ? { validTo: '2027-01-31' } : {},
      );
      members.push({ residencyId, personId: person.id, type: m.type, name: person.fullName });
    }
    const primary = members.find((m) => m.type === 'tenant') ?? members[0];
    home[code] = { primary, all: members };
  }
  // the resident demo account's unit gets a spouse and a child (A-0101)
  for (const [role, type] of [
    ['adult', 'cohabitant'],
    ['child', 'cohabitant'],
  ]) {
    const person = await newPerson(role, D.at('2026-02-01', 9));
    const residencyId = await addResidency(unitByCode['A-0101'], person.id, type, '2026-02-01');
    home['A-0101'].all.push({ residencyId, personId: person.id, type, name: person.fullName });
  }
  // residencies waiting for a decision and finished ones (queues of Hành chính / BQL head)
  const extraRes = [
    [5, 'tenant', 'pending', {}],
    [9, 'tenant', 'pending', {}],
    [
      13,
      'cohabitant',
      'rejected',
      { reason: 'Không có giấy tờ chứng minh quan hệ cư trú (dữ liệu demo).' },
    ],
    [19, 'tenant', 'ended', { validTo: '2026-08-31', from: '2026-01-15' }],
  ];
  for (const [ui, type, status, extra] of extraRes) {
    const person = await newPerson('adult', D.at('2026-09-01', 9));
    await addResidency(unitByCode[DEMO[ui]], person.id, type, extra.from ?? '2026-09-01', {
      status,
      ...extra,
    });
  }
  await client.query(
    `UPDATE unit SET occupancy_status = 'occupied' WHERE id = ANY($1::bigint[]) AND occupancy_status = 'vacant'`,
    [DEMO.map((c) => unitByCode[c].id)],
  );

  // ---------- 2. vehicles ----------
  const VEHICLE_BRANDS = {
    car: ['Toyota Vios', 'Hyundai Accent', 'Mazda 3', 'VinFast VF e34'],
    motorbike: ['Honda Vision', 'Yamaha Exciter', 'Honda Air Blade', 'Yamaha Janus'],
    bicycle: ['Giant', 'Trinx', 'Asama', 'Thống Nhất'],
  };
  const VEHICLE_COLORS = ['Trắng', 'Đen', 'Xám', 'Đỏ', 'Xanh', 'Bạc'];
  const parking = {}; // unit code → { car, motorbike, bicycle } of active vehicles
  const vehicleStatus = (n) =>
    n % 17 === 5 ? 'pending' : n % 29 === 11 ? 'rejected' : n % 23 === 7 ? 'ended' : 'active';
  let vn = 0;
  for (const [u, code] of DEMO.entries()) {
    parking[code] = { car: 0, motorbike: 0, bicycle: 0 };
    for (const v of D.vehiclePlan(u)) {
      const status = vehicleStatus(++vn);
      await client.query(
        `INSERT INTO vehicle (residency_id, unit_id, building_id, vehicle_type, plate_no, status, valid_from, valid_to,
                              warning_note, created_by, created_at, brand, color)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          home[code].primary.residencyId,
          unitByCode[code].id,
          unitByCode[code].building_id,
          v.type,
          v.plate,
          status,
          '2026-03-01',
          status === 'ended' ? '2026-09-30' : null,
          status === 'rejected'
            ? 'Biển số trùng với xe đã đăng ký ở căn khác (dữ liệu demo).'
            : null,
          U.cskh,
          D.at('2026-03-01', 9),
          (VEHICLE_BRANDS[v.type] ?? VEHICLE_BRANDS.motorbike)[vn % 4],
          VEHICLE_COLORS[vn % VEHICLE_COLORS.length],
        ],
      );
      bump('vehicle');
      if (status === 'active') parking[code][v.type] += 1;
    }
  }

  // ---------- 3. billing periods ----------
  const periods = D.billingPeriods();
  const periodId = {};
  for (const p of periods) {
    await client.query(
      `INSERT INTO billing_period (project_id, code, cutoff_date, period_start) VALUES ($1,$2,$3,$4)
       ON CONFLICT (project_id, code) DO NOTHING`,
      [project.id, p.code, p.cutoff, p.start],
    );
    periodId[p.code] = (
      await one('SELECT id FROM billing_period WHERE project_id = $1 AND code = $2', [
        project.id,
        p.code,
      ])
    ).id;
  }

  // ---------- 4. water readings (12 months, planted anomalies) ----------
  const meterOf = Object.fromEntries(
    (await q(`SELECT id, unit_id, building_id, kind FROM meter WHERE active`)).map((m) => [
      m.kind === 'master' ? `master:${m.building_id}` : `unit:${m.unit_id}`,
      m,
    ]),
  );
  const cons = {}; // unit code → period code → milli m³
  const readingId = {}; // `${unit code}|${period}` → id
  const sumByBuilding = {}; // `${building code}|${period}` → milli m³
  for (const [u, code] of DEMO.entries()) {
    const unit = unitByCode[code];
    const meter = meterOf[`unit:${unit.id}`];
    const series = D.consumptionSeries(u, periods, D.ANOMALIES);
    cons[code] = {};
    let cum = 120_000 + u * 1_500;
    let prev = null;
    for (const [i, p] of periods.entries()) {
      const c = series[i];
      if (c !== null) cum += c;
      const row = await one(
        `INSERT INTO meter_reading (meter_id, period_id, building_id, unit_id, value_m3_x1000, prev_reading_id,
                                   consumption_m3_x1000, reading_kind, measured_on, source, status, recorded_by,
                                   verified_by, verified_at, recorded_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'period_close',$8,'simulated',$9,$10,$11,$12,$13) RETURNING id`,
        [
          meter.id,
          periodId[p.code],
          unit.building_id,
          unit.id,
          cum,
          prev,
          c,
          p.cutoff,
          i === periods.length - 1 ? 'recorded' : 'verified',
          techOf(code),
          i === periods.length - 1 ? null : U.head,
          i === periods.length - 1 ? null : D.at(D.addDays(p.cutoff, 1), 9),
          D.at(p.cutoff, 17),
        ],
      );
      bump('meter_reading');
      prev = row.id;
      readingId[`${code}|${p.code}`] = row.id;
      if (c !== null) {
        cons[code][p.code] = c;
        const k = `${buildingCode(code)}|${p.code}`;
        sumByBuilding[k] = (sumByBuilding[k] ?? 0) + c;
      }
    }
  }
  const masterReading = {}; // `${building code}|${period}` → id
  for (const bc of ['A', 'B']) {
    const meter = meterOf[`master:${buildings[bc]}`];
    let cum = 900_000;
    let prev = null;
    for (const [i, p] of periods.entries()) {
      const loss = D.MASTER_LOSS.find((m) => m.building === bc && m.period === p.code);
      const c =
        i === 0 ? null : Math.round((sumByBuilding[`${bc}|${p.code}`] ?? 0) * (loss ? 1.6 : 1.08));
      if (c !== null) cum += c;
      const row = await one(
        `INSERT INTO meter_reading (meter_id, period_id, building_id, unit_id, value_m3_x1000, prev_reading_id,
                                   consumption_m3_x1000, reading_kind, measured_on, source, status, recorded_by,
                                   verified_by, verified_at, recorded_at)
         VALUES ($1,$2,$3,NULL,$4,$5,$6,'period_close',$7,'simulated',$8,$9,$10,$11,$12) RETURNING id`,
        [
          meter.id,
          periodId[p.code],
          buildings[bc],
          cum,
          prev,
          c,
          p.cutoff,
          i === periods.length - 1 ? 'recorded' : 'verified',
          bc === 'A' ? U.techA : U.techB,
          i === periods.length - 1 ? null : U.head,
          i === periods.length - 1 ? null : D.at(D.addDays(p.cutoff, 1), 9),
          D.at(p.cutoff, 17),
        ],
      );
      bump('meter_reading');
      prev = row.id;
      masterReading[`${bc}|${p.code}`] = row.id;
    }
  }
  const flag = async (building, unit, reading, rule, params, status, conclusion, createdOn) => {
    await client.query(
      `INSERT INTO anomaly_flag (building_id, unit_id, reading_id, rule_code, params_snapshot, data_origin, status,
                                 conclusion, closed_by, closed_at, created_at)
       VALUES ($1,$2,$3,$4,$5,'synthetic',$6,$7,$8,$9,$10)`,
      [
        building,
        unit,
        reading,
        rule,
        JSON.stringify(params),
        status,
        status === 'closed' ? conclusion : null,
        status === 'closed' ? U.head : null,
        status === 'closed' ? D.at(D.addDays(createdOn, 2), 11) : null,
        D.at(createdOn, 8),
      ],
    );
    bump('anomaly_flag');
  };
  for (const a of D.ANOMALIES.filter((x) => x.rule)) {
    const code = DEMO[a.unitIdx];
    const cutoff = periods.find((p) => p.code === a.period).cutoff;
    await flag(
      unitByCode[code].building_id,
      unitByCode[code].id,
      readingId[`${code}|${a.period}`],
      a.rule,
      { period: a.period, consumption_m3: (cons[code][a.period] ?? 0) / 1000, seed: 'demo_rich' },
      a.status,
      a.conclusion,
      D.addDays(cutoff, 1),
    );
  }
  for (const m of D.MASTER_LOSS) {
    const cutoff = periods.find((p) => p.code === m.period).cutoff;
    await flag(
      buildings[m.building],
      null,
      null,
      'master_loss',
      { period: m.period, loss_pct: 37.5, seed: 'demo_rich' },
      m.status,
      m.conclusion,
      D.addDays(cutoff, 1),
    );
  }

  // ---------- 5. fee notices, receivables, charges (three periods) ----------
  const feeType = Object.fromEntries(
    (await q('SELECT id, code FROM fee_type')).map((f) => [f.code, f.id]),
  );
  const recv = {}; // `${code}|${period}` → [{ id, amount, periodId, unitId }]
  const noticeTotal = {};
  for (const pcode of D.NOTICE_PERIODS) {
    const p = periods.find((x) => x.code === pcode);
    const issuedAt = D.at(D.addDays(p.cutoff, 1), 9);
    const due = D.addDays(p.cutoff, D.FEE_DUE_DAYS);
    for (const code of DEMO) {
      const unit = unitByCode[code];
      const exists = await q(
        `SELECT 1 FROM fee_notice WHERE unit_id = $1 AND period_id = $2 AND status IN ('issued','draft','pending_review','pending_bqt','approved')`,
        [unit.id, periodId[pcode]],
      );
      if (exists.length) continue; // e.g. the Live demo notice of A-0101 in 2026-10 (online)
      const lines = [];
      if (unit.area_m2_x100)
        lines.push({
          type: 'management',
          amount: Math.round((unit.area_m2_x100 * D.MGMT_PRICE_PER_M2) / 100),
          basis: {
            seed: 'demo_rich',
            area_m2_x100: unit.area_m2_x100,
            vnd_per_m2: D.MGMT_PRICE_PER_M2,
          },
        });
      const water = D.waterAmount(cons[code][pcode] ?? 0);
      if (water > 0)
        lines.push({
          type: 'water',
          amount: water,
          basis: {
            seed: 'demo_rich',
            consumption_m3_x1000: cons[code][pcode],
            reading_id: readingId[`${code}|${pcode}`],
          },
          dates: [p.start, p.cutoff],
        });
      const park = parking[code];
      const parkAmount =
        park.car * D.PARKING_PRICE.car +
        park.motorbike * D.PARKING_PRICE.motorbike +
        park.bicycle * D.PARKING_PRICE.bicycle;
      if (parkAmount > 0)
        lines.push({ type: 'parking', amount: parkAmount, basis: { seed: 'demo_rich', ...park } });
      const total = lines.reduce((s, l) => s + l.amount, 0);
      const notice = await one(
        `INSERT INTO fee_notice (unit_id, building_id, period_id, created_by, created_at) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
        [unit.id, unit.building_id, periodId[pcode], U.accountant, issuedAt],
      );
      const lineIds = [];
      for (const l of lines) {
        const row = await one(
          `INSERT INTO fee_notice_line (notice_id, fee_type_id, amount_vnd, basis, consumption_from, consumption_to, created_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
          [
            notice.id,
            feeType[l.type],
            l.amount,
            JSON.stringify(l.basis),
            l.dates?.[0] ?? null,
            l.dates?.[1] ?? null,
            U.accountant,
          ],
        );
        lineIds.push(row.id);
      }
      await client.query(
        `UPDATE fee_notice SET status = 'issued', total_vnd = $2, due_date = $3, submitted_by = $4, submitted_at = $5,
                reviewed_by = $6, reviewed_at = $5, issued_by = $6, issued_at = $5 WHERE id = $1`,
        [notice.id, total, due, U.accountant, issuedAt, U.head],
      );
      bump('fee_notice');
      noticeTotal[`${code}|${pcode}`] = { total, due, issuedAt, noticeId: notice.id };
      recv[`${code}|${pcode}`] = [];
      for (const [i, l] of lines.entries()) {
        const r = await one(
          `INSERT INTO receivable (unit_id, building_id, period_id, fee_type_id, notice_line_id, amount_vnd, due_date, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
          [
            unit.id,
            unit.building_id,
            periodId[pcode],
            feeType[l.type],
            lineIds[i],
            l.amount,
            due,
            issuedAt,
          ],
        );
        await client.query(
          `INSERT INTO ledger_entry (unit_id, building_id, account, receivable_id, entry_type, amount_vnd, period_id, posted_by, posted_at)
           VALUES ($1,$2,'receivable',$3,'charge',$4,$5,$6,$7)`,
          [unit.id, unit.building_id, r.id, l.amount, periodId[pcode], U.accountant, issuedAt],
        );
        recv[`${code}|${pcode}`].push({
          id: r.id,
          amount: l.amount,
          periodId: periodId[pcode],
          unitId: unit.id,
          buildingId: unit.building_id,
        });
        bump('receivable');
      }
    }
  }

  // ---------- 6. payments (paid / partial / unpaid-overdue / claim awaiting confirmation) ----------
  const plan = (u, pcode) => {
    if (pcode === '2026-09')
      return u === 0 ? 'paid' : u % 9 === 0 ? 'unpaid' : u % 9 === 4 ? 'partial' : 'paid';
    if (pcode === '2026-10')
      return u === 0 ? 'unpaid' : u % 10 < 5 ? 'paid' : u % 10 < 7 ? 'partial' : 'unpaid';
    if (u === 0 || u % 11 === 3) return 'claim_submitted';
    if (u % 11 === 5) return 'claim_rejected';
    return u % 4 === 0 ? 'paid' : 'unpaid';
  };
  let receiptSeq = 0;
  let fileSeq = 0;
  const evidenceFile = async (building, uploader, at_) => {
    const key = `demo-rich/evidence-${++fileSeq}.png`;
    const row = await one(
      `INSERT INTO file_object (building_id, storage_key, sha256, mime_type, size_bytes, purpose, data_origin, uploaded_by, created_at)
       VALUES ($1,$2,$3,'image/png',2048,'evidence','synthetic',$4,$5) RETURNING id`,
      [building, key, sha256(key), uploader, at_],
    );
    bump('file_object');
    return row.id;
  };
  const unpaidAfter = {}; // unit code → list of { period, overdue amount }
  const claimedTxn = []; // paid bank transfers that get a confirmed claim
  for (const [u, code] of DEMO.entries()) {
    const unit = unitByCode[code];
    for (const pcode of D.NOTICE_PERIODS) {
      const n = noticeTotal[`${code}|${pcode}`];
      if (!n) continue;
      const lines = recv[`${code}|${pcode}`];
      const state = plan(u, pcode);
      const payer = home[code].primary;
      if (state === 'claim_submitted' || state === 'claim_rejected') {
        const ev = await evidenceFile(
          unit.building_id,
          code === 'A-0101' ? U.resident : U.cskh,
          D.at('2026-12-04', 20),
        );
        const submitted = state === 'claim_submitted';
        await client.query(
          `INSERT INTO payment_claim (unit_id, building_id, amount_vnd, transferred_on, bank_reference, note, evidence_file_id,
                                      status, decision_note, decided_by, decided_at, created_by, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [
            unit.id,
            unit.building_id,
            n.total,
            '2026-12-04',
            `CK-DEMO-${pcode}-${code}`,
            submitted ? 'Đã chuyển khoản đủ kỳ này (dữ liệu demo).' : 'Chuyển khoản kỳ này.',
            ev,
            submitted ? 'submitted' : 'rejected',
            submitted ? null : 'Số tiền không khớp sao kê ngân hàng, vui lòng báo lại.',
            submitted ? null : U.treasurer,
            submitted ? null : D.at('2026-12-05', 10),
            code === 'A-0101' ? U.resident : U.cskh,
            D.at('2026-12-04', 20),
          ],
        );
        bump('payment_claim');
      }
      if (state === 'paid' || state === 'partial') {
        const amount =
          state === 'paid' ? n.total : Math.max(1000, Math.round((n.total * 0.5) / 1000) * 1000);
        const late = u % 13 === 6 && pcode !== '2026-11';
        const received = late
          ? D.addDays(n.due, 3)
          : D.addDays(n.issuedAt.slice(0, 10), 2 + (u % 9));
        const method = u % 3 === 0 ? 'cash' : u % 3 === 1 ? 'bank_transfer' : 'bank_qr';
        const ref = `DEMO-${pcode}-${code}`;
        const txn = await one(
          `INSERT INTO payment_txn (kind, unit_id, building_id, amount_vnd, method, reference_no, received_date, payer_name,
                                    receipt_no, dup_fingerprint, recorded_by, recorded_at)
           VALUES ('receipt',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
          [
            unit.id,
            unit.building_id,
            amount,
            method,
            ref,
            received,
            payer.name,
            `BN-DEMO-${String(++receiptSeq).padStart(6, '0')}`,
            sha256(`${unit.id}|${amount}|${ref.toLowerCase()}|${received}`),
            U.treasurer,
            D.at(received, 14),
          ],
        );
        bump('payment_txn');
        let left = amount;
        for (const r of lines) {
          if (left <= 0) break;
          const part = Math.min(left, r.amount);
          await client.query(
            `INSERT INTO ledger_entry (unit_id, building_id, account, receivable_id, entry_type, amount_vnd, txn_id, period_id,
                                      posted_by, posted_at)
             VALUES ($1,$2,'receivable',$3,'allocation',$4,$5,$6,$7,$8)`,
            [
              unit.id,
              unit.building_id,
              r.id,
              -part,
              txn.id,
              r.periodId,
              U.treasurer,
              D.at(received, 14),
            ],
          );
          left -= part;
        }
        if (method === 'bank_transfer' && state === 'paid' && pcode === '2026-10' && u % 6 === 1)
          claimedTxn.push({ unit, txn: txn.id, amount, received, code });
      }
      if (state === 'unpaid' || state === 'partial') {
        const paid =
          state === 'partial' ? Math.max(1000, Math.round((n.total * 0.5) / 1000) * 1000) : 0;
        if (n.due < D.DEMO_TODAY)
          (unpaidAfter[code] ??= []).push({ pcode, due: n.due, open: n.total - paid });
      }
    }
  }
  for (const c of claimedTxn) {
    const ev = await evidenceFile(c.unit.building_id, U.cskh, D.at(c.received, 9));
    await client.query(
      `INSERT INTO payment_claim (unit_id, building_id, amount_vnd, transferred_on, bank_reference, evidence_file_id, status,
                                  decided_by, decided_at, txn_id, created_by, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,'confirmed',$7,$8,$9,$10,$11)`,
      [
        c.unit.id,
        c.unit.building_id,
        c.amount,
        c.received,
        `CK-DEMO-${c.code}`,
        ev,
        U.treasurer,
        D.at(c.received, 15),
        c.txn,
        U.cskh,
        D.at(c.received, 9),
      ],
    );
    bump('payment_claim');
  }
  // one withdrawn claim, for the withdrawn state
  {
    const code = DEMO[2];
    const unit = unitByCode[code];
    const ev = await evidenceFile(unit.building_id, U.cskh, D.at('2026-11-28', 20));
    await client.query(
      `INSERT INTO payment_claim (unit_id, building_id, amount_vnd, transferred_on, evidence_file_id, status, decided_at, created_by, created_at)
       VALUES ($1,$2,$3,'2026-11-28',$4,'withdrawn',$5,$6,$7)`,
      [
        unit.id,
        unit.building_id,
        100_000,
        ev,
        D.at('2026-11-29', 9),
        U.cskh,
        D.at('2026-11-28', 20),
      ],
    );
    bump('payment_claim');
  }
  // debt reminders for overdue units (stages 7 / 15 / 30 days after the due date, only those already past)
  for (const [code, list] of Object.entries(unpaidAfter)) {
    const unit = unitByCode[code];
    const overdue = list.reduce((s, x) => s + x.open, 0);
    for (const item of list) {
      for (const stage of [7, 15, 30]) {
        const sent = D.addDays(item.due, stage);
        if (sent > D.DEMO_TODAY) continue;
        await client.query(
          `INSERT INTO debt_reminder (unit_id, building_id, anchor_due_date, stage_days, overdue_vnd, outstanding_vnd, sent_on, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [unit.id, unit.building_id, item.due, stage, item.open, overdue, sent, D.at(sent, 8)],
        );
        bump('debt_reminder');
      }
    }
  }

  // ---------- 7. tickets: every status, comments, ratings ----------
  const woStatus = {
    assigned: 'assigned',
    in_progress: 'in_progress',
    waiting_material: 'in_progress',
    pending_confirm: 'submitted',
    closed: 'confirmed',
    reopened: 'confirmed',
  };
  for (const [i, t] of D.TICKETS.entries()) {
    const code = DEMO[t.u];
    const unit = unitByCode[code];
    const mine = t.u === 0;
    const author = mine ? U.resident : U.cskh;
    const created = D.addDays('2026-10-20', Math.floor(i * 1.6));
    const path = D.TICKET_PATH[t.s];
    const stamp = (step) => D.at(created, 8 + step * 3 > 20 ? 20 : 8 + step * 3, step * 7);
    const last = stamp(path.length - 1);
    const triaged = path.length > 1;
    const ticket = await one(
      `INSERT INTO ticket (building_id, unit_id, reporter_residency_id, entered_by, description, category, priority_selected,
                           priority, scope, status, due_at, waiting_reason, confirm_deadline_at, reopen_until, closed_reason,
                           assign_approved_by, created_by, created_at, rating, rating_comment)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING id`,
      [
        unit.building_id,
        unit.id,
        home[code].primary.residencyId,
        mine ? null : U.cskh,
        t.d,
        t.c,
        t.p,
        triaged ? t.p : null,
        triaged ? (t.scope ?? 'internal') : null,
        t.s,
        triaged
          ? D.at(D.addDays(created, t.p === 'urgent' ? 1 : t.p === 'high' ? 3 : 7), 17)
          : null,
        t.s === 'waiting_material' ? t.wait : null,
        t.s === 'pending_confirm' ? D.at(D.addDays(created, 5), 17) : null,
        t.s === 'closed' || t.s === 'reopened' ? D.at(D.addDays(created, 12), 17) : null,
        t.s === 'closed' || t.s === 'reopened' ? 'resident_confirmed' : null,
        path.includes('assigned') ? U.head : null,
        author,
        D.at(created, 8),
        t.rating ?? null,
        t.rc ?? null,
      ],
    );
    bump('ticket');
    for (const [s, to] of path.entries()) {
      await client.query(
        `INSERT INTO ticket_status_history (ticket_id, from_status, to_status, actor_id, reason, at) VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          ticket.id,
          s === 0 ? null : path[s - 1],
          to,
          to === 'new'
            ? author
            : to === 'pending_confirm' || to === 'in_progress' || to === 'waiting_material'
              ? techOf(code)
              : to === 'closed'
                ? mine
                  ? U.resident
                  : U.cskh
                : U.cskh,
          to === 'waiting_material' ? t.wait : null,
          stamp(s),
        ],
      );
    }
    if (path.includes('assigned')) {
      await client.query(
        `INSERT INTO work_order (building_id, ticket_id, assignee_id, shift, status, result, confirmed_by, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          unit.building_id,
          ticket.id,
          techOf(code),
          i % 2 ? 'chieu' : 'sang',
          woStatus[t.s],
          ['pending_confirm', 'closed', 'reopened'].includes(t.s)
            ? 'Đã xử lý, chờ cư dân xác nhận.'
            : null,
          ['closed', 'reopened'].includes(t.s) ? U.head : null,
          D.at(created, 11),
        ],
      );
      bump('work_order');
    }
    // comments: staff replies along the way, the resident's own on A-0101 tickets
    const roleSeq = [
      'ADMIN_CSKH',
      ...(path.includes('in_progress') ? ['TECH'] : []),
      ...(t.p !== 'normal' ? ['BQL_HEAD'] : []),
      ...(mine ? ['RESIDENT'] : []),
      ...(t.s === 'closed' ? ['TECH'] : []),
    ];
    for (const [ci, role] of roleSeq.entries()) {
      const who = {
        ADMIN_CSKH: U.cskh,
        TECH: techOf(code),
        BQL_HEAD: U.head,
        RESIDENT: U.resident,
      }[role];
      const bodies = D.COMMENT_BODIES[role];
      await client.query(
        `INSERT INTO ticket_comment (ticket_id, author_user_id, author_role, body, created_at) VALUES ($1,$2,$3,$4,$5)`,
        [
          ticket.id,
          who,
          role,
          bodies[(i + ci) % bodies.length],
          D.at(created, Math.min(20, 9 + ci * 2), 10 + ci),
        ],
      );
      bump('ticket_comment');
    }
    void last;
  }

  // ---------- 8. guest QR passes and gate scans ----------
  const gates = await q('SELECT id, building_id, code FROM gate');
  const gate = (bid, c) => gates.find((g) => g.building_id === bid && g.code === c).id;
  const PASSES = [
    [0, 'guest', 'Khách thăm cuối tuần', 'active', '2026-12-05', '2026-12-08', 3, 2],
    [0, 'shipper', 'Giao hàng Shopee', 'exhausted', '2026-12-03', '2026-12-04', 1, 0],
    [0, 'guest', 'Bạn cũ đến chơi', 'expired', '2026-11-18', '2026-11-20', 2, 2],
    [0, 'move', 'Chuyển đồ vào', 'revoked', '2026-12-10', '2026-12-11', 4, 4],
    [0, 'construction', 'Thợ sửa điều hòa', 'pending', '2026-12-09', '2026-12-09', 2, 2],
    [3, 'guest', 'Họ hàng ở quê lên', 'active', '2026-12-06', '2026-12-09', 4, 4],
    [4, 'shipper', 'Giao nệm', 'exhausted', '2026-12-01', '2026-12-02', 1, 0],
    [6, 'guest', 'Khách ăn tối', 'expired', '2026-11-25', '2026-11-26', 2, 1],
    [8, 'construction', 'Đội sơn lại phòng', 'active', '2026-12-04', '2026-12-12', 6, 3],
    [9, 'guest', 'Bạn bè dự sinh nhật', 'revoked', '2026-12-07', '2026-12-07', 5, 5],
    [10, 'move', 'Chuyển đồ ra', 'pending', '2026-12-14', '2026-12-15', 4, 4],
    [14, 'guest', 'Gia sư dạy kèm', 'active', '2026-12-01', '2026-12-20', 10, 7],
    [20, 'shipper', 'Giao tủ lạnh', 'exhausted', '2026-12-05', '2026-12-05', 2, 0],
    [24, 'guest', 'Khách công tác', 'expired', '2026-11-10', '2026-11-12', 3, 3],
    [28, 'guest', 'Người thân thăm bệnh', 'active', '2026-12-06', '2026-12-10', 3, 3],
    [40, 'guest', 'Bạn đồng nghiệp', 'active', '2026-12-05', '2026-12-07', 2, 1],
  ];
  const passRows = [];
  for (const [n, [ui, kind, label, status, from, until, max, remaining]] of PASSES.entries()) {
    const code = DEMO[ui];
    const unit = unitByCode[code];
    const plain = `demo-rich-pass-${String(n + 1).padStart(2, '0')}`;
    const row = await one(
      `INSERT INTO access_pass (unit_id, building_id, creator_residency_id, kind, token_hash, guest_label, valid_from, valid_until,
                                max_uses, remaining_uses, gate_id, status, revoked_at, revoked_by, revoke_reason, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
      [
        unit.id,
        unit.building_id,
        home[code].primary.residencyId,
        kind,
        sha256(plain),
        label,
        D.at(from, 0, 0),
        D.at(until, 23, 59),
        max,
        remaining,
        n % 3 === 0 ? gate(unit.building_id, 'G1') : null,
        status,
        status === 'revoked' ? D.at(D.addDays(from, -1), 18) : null,
        status === 'revoked' ? (ui === 0 ? U.resident : U.cskh) : null,
        status === 'revoked' ? 'Đổi lịch, không còn cần mã (demo)' : null,
        D.at(D.addDays(from, -1), 12),
      ],
    );
    bump('access_pass');
    passRows.push({ id: row.id, unit, status, from, until, max, remaining, plain });
  }
  const scan = async (pass, bid, direction, result, when, extra = {}) => {
    const guard = bid === buildings.A ? U.guardA : U.guardB;
    await client.query(
      `INSERT INTO gate_scan_log (pass_id, gate_id, building_id, guard_user_id, direction, result, deny_reason, presented_hash, occurred_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        pass?.id ?? null,
        gate(bid, extra.gate ?? 'G1'),
        bid,
        guard,
        direction,
        result,
        extra.reason ?? null,
        extra.hash ?? null,
        when,
      ],
    );
    bump('gate_scan_log');
  };
  for (const p of passRows) {
    const bid = p.unit.building_id;
    const used = p.max - p.remaining;
    for (let k = 0; k < used; k++) {
      const day = D.addDays(p.from, Math.min(k, 3));
      await scan(p, bid, 'in', 'allowed', D.at(day, 10 + k, 5));
      await scan(p, bid, 'out', 'recorded_out', D.at(day, 12 + k, 40));
    }
    if (p.status === 'expired')
      await scan(p, bid, 'in', 'denied_expired', D.at(D.addDays(p.until, 1), 9, 20), {
        reason: 'Mã đã hết hạn',
      });
    if (p.status === 'revoked')
      await scan(p, bid, 'in', 'denied_revoked', D.at(p.from, 9, 15), {
        reason: 'Mã đã bị thu hồi',
      });
    if (p.status === 'exhausted')
      await scan(p, bid, 'in', 'denied_no_uses', D.at(p.until, 16, 30), {
        reason: 'Mã đã dùng hết lượt',
      });
  }
  await scan(null, buildings.A, 'in', 'denied_unknown', D.at('2026-12-05', 21, 10), {
    reason: 'Mã không có trong hệ thống',
    hash: sha256('demo-rich-unknown-1'),
  });
  await scan(passRows[5], buildings.A, 'in', 'denied_gate', D.at('2026-12-06', 8, 40), {
    gate: 'G2',
    reason: 'Mã chỉ dùng ở cổng khác',
  });

  // ---------- 9. personal notifications ----------
  const notify = async (user, kind, title, body, link, date) => {
    await client.query(
      `INSERT INTO user_notification (user_id, kind, title, body, link, created_at, read_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        user,
        kind,
        title,
        body,
        link,
        D.at(date, 9),
        D.DEMO_TODAY > date && kind !== 'ticket_update' ? D.at(D.addDays(date, 1), 20) : null,
      ],
    );
    bump('user_notification');
  };
  for (const [kind, title, body, link, date] of D.NOTIFICATIONS.resident)
    await notify(U.resident, kind, title, body, link, date);
  for (const a of ACCOUNTS) {
    const list = D.NOTIFICATIONS.staff[a.role];
    if (!list) continue;
    for (const [kind, title, body, link] of list)
      await notify(uid[a.login], kind, title, body, link, '2026-12-05');
  }

  // ---------- 10. amenity bookings ----------
  const amen = await q(
    `SELECT a.id, a.building_id, a.name, r.id AS rule_id, r.mode FROM amenity a
       JOIN amenity_rule r ON r.amenity_id = a.id AND r.effective_from <= $1 ORDER BY a.id, r.effective_from DESC`,
    ['2026-12-06'],
  );
  const amenity = [];
  for (const row of amen) if (!amenity.find((x) => x.id === row.id)) amenity.push(row);
  // [amenity index, unit index, day, start hour, hours, status, guests]
  const BOOKINGS = [
    [0, 0, '2026-12-07', 18, 1, 'confirmed', 1],
    [0, 3, '2026-12-08', 19, 1, 'requested', 0],
    [0, 6, '2026-11-28', 18, 1, 'completed', 2],
    [0, 9, '2026-11-30', 20, 1, 'no_show', 0],
    [0, 14, '2026-12-02', 17, 1, 'cancelled', 0],
    [1, 0, '2026-12-13', 9, 2, 'requested', 8],
    [1, 8, '2026-11-22', 14, 2, 'completed', 12],
    [1, 15, '2026-12-01', 10, 2, 'rejected', 20],
    [2, 0, '2026-12-07', 6, 1, 'confirmed', 0],
    [2, 20, '2026-12-03', 19, 1, 'completed', 0],
    [2, 24, '2026-12-09', 5, 1, 'confirmed', 0],
  ];
  for (const [ai, ui, day, hour, hours, status, guests] of BOOKINGS) {
    const am = amenity[ai];
    const code = DEMO[ui];
    if (!am || unitByCode[code].building_id !== am.building_id) continue; // amenities belong to building A only
    const start = D.at(day, hour);
    const end = D.at(day, hour + hours);
    const live = status === 'requested' || status === 'confirmed';
    await client.query(
      `INSERT INTO amenity_booking (amenity_id, residency_id, unit_id, building_id, start_at, end_at, slot_exclusive, blocked_range,
                                    guests, status, quota_consumed, rule_id, slot_start, cancelled_at, cancel_reason, created_by, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,tstzrange($5::timestamptz,$6::timestamptz),$8,$9,$10,$11,$5,$12,$13,$14,$15)`,
      [
        am.id,
        home[code].primary.residencyId,
        unitByCode[code].id,
        am.building_id,
        start,
        end,
        am.mode === 'slot',
        guests,
        status,
        status !== 'cancelled' && status !== 'rejected',
        am.rule_id,
        status === 'cancelled' ? D.at(D.addDays(day, -1), 9) : null,
        status === 'cancelled' ? 'resident' : null,
        ui === 0 ? U.resident : U.cskh,
        D.at(D.addDays(day, -3), 10),
      ],
    );
    bump('amenity_booking');
    void live;
  }

  // ---------- 11. household declarations waiting for approval ----------
  for (const [n, h] of D.HOUSEHOLD_REQUESTS.entries()) {
    const code = DEMO[h.unitIdx];
    const unit = unitByCode[code];
    const mine = h.unitIdx === 0;
    const creator = mine ? U.resident : U.cskh;
    const created = D.addDays('2026-11-30', n % 5);
    const verifier = mine ? U.cskh : U.head;
    const req = await one(
      `INSERT INTO household_request (unit_id, building_id, requester_person_id, status, created_by, created_at,
                                      verified_by, verified_at, decided_by, decided_at, reject_reason)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [
        unit.id,
        unit.building_id,
        home[code].primary.personId,
        h.status,
        creator,
        D.at(created, 9),
        h.status === 'verified' ? verifier : null,
        h.status === 'verified' ? D.at(D.addDays(created, 1), 10) : null,
        h.status === 'rejected' ? U.head : null,
        h.status === 'rejected' ? D.at(D.addDays(created, 1), 15) : null,
        h.status === 'rejected' ? h.reason : null,
      ],
    );
    bump('household_request');
    for (const [mi, [relation, regType]] of h.members.entries()) {
      const p = D.makePerson(500 + n * 4 + mi, relation === 'child' ? 'child' : 'adult');
      await client.query(
        `INSERT INTO household_request_member (request_id, relation, full_name, birth_date, gender, national_id, hometown,
                                               registration_type, valid_from, valid_to)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          req.id,
          relation,
          p.fullName,
          p.birthDate,
          p.gender,
          `991${String(n * 4 + mi).padStart(9, '0')}`,
          p.hometown,
          regType,
          '2026-12-01',
          regType === 'temporary' ? '2027-05-31' : null,
        ],
      );
      bump('household_request_member');
    }
  }

  // ---------- lock the 13 reading periods ----------
  count.billing_period_locked = await lockDemoPeriods(client);

  // ---------- marker (last: a failed run leaves nothing, the transaction rolls back) ----------
  await client.query('INSERT INTO person (full_name, email, created_at) VALUES ($1,$2,$3)', [
    D.MARKER_NAME,
    D.MARKER_EMAIL,
    D.at(D.DEMO_TODAY, 8),
  ]);
  return { skipped: false, counts: count };
}

/**
 * Closes the readings of the demo periods the way the lock flow would (FR-MTR-07): readings recorded/verified ->
 * locked, then `reading_locked_at` on the period. The water forecast and the leak check read locked periods only,
 * so without this the 12 months of history stay invisible. Only periods still open that hold simulated readings
 * are touched (the one edit this add-only seed makes); the time is the cutoff + 2 days, never the clock.
 * Returns how many periods it locked.
 */
export async function lockDemoPeriods(client) {
  const codes = D.billingPeriods().map((p) => p.code);
  const head = ACCOUNTS.find((a) => a.role === 'BQL_HEAD');
  const open = (
    await client.query(
      `SELECT bp.id FROM billing_period bp
        WHERE bp.code = ANY($1) AND bp.reading_locked_at IS NULL
          AND EXISTS (SELECT 1 FROM meter_reading r WHERE r.period_id = bp.id AND r.source = 'simulated')`,
      [codes],
    )
  ).rows.map((r) => r.id);
  if (open.length === 0) return 0;
  await client.query(
    `UPDATE meter_reading SET status = 'locked'
      WHERE period_id = ANY($1) AND status IN ('recorded', 'verified')`,
    [open],
  );
  await client.query(
    `UPDATE billing_period
        SET reading_locked_at = cutoff_date + interval '2 days 10 hours',
            locked_by = (SELECT id FROM user_account WHERE login_id = $2)
      WHERE id = ANY($1)`,
    [open, head?.login ?? null],
  );
  return open.length;
}

/** Entry used by the CLI and by tests: checks, connection, one transaction. */
export async function seedDemoRich(argv, env) {
  const online = Boolean(env.APP_ORIGINS);
  let databaseUrl;
  if (online) {
    checkConfirmation(argv, env); // exactly --confirm-synthetic-data=<host of APP_ORIGINS>, before any connection
    databaseUrl = checkDatabaseUrl(env);
  } else {
    // Local: the repo .env, a dev/CI database only. guard.mjs is not in the seed image, so this branch refuses there.
    const envFile = new URL('../../.env', import.meta.url);
    if (existsSync(envFile)) process.loadEnvFile(envFile);
    databaseUrl = process.env.OWNER_DATABASE_URL;
    if (!databaseUrl) throw new Error('thiếu OWNER_DATABASE_URL (npm run env:init)');
    const { assertDevOrCi } = await import('./guard.mjs');
    assertDevOrCi([new URL(databaseUrl)], 'seed:demo');
  }
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query('BEGIN');
    const result = await insertDemoRich(client);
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
    const result = await seedDemoRich(process.argv.slice(2), process.env);
    if (result.skipped)
      console.log(
        `Dữ liệu demo phong phú đã có (marker), không thêm gì; khóa thêm ${result.locked} kỳ chỉ số.`,
      );
    else {
      console.log('Đã thêm dữ liệu demo phong phú (tổng hợp, D-022):');
      console.table(result.counts);
    }
  } catch (err) {
    console.error(`Seed demo không chạy, cơ sở dữ liệu không đổi: ${err.message}`);
    process.exitCode = 1;
  }
}
