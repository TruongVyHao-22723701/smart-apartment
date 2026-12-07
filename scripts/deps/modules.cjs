// Module map of data-model §6A (AF-017, PROPOSAL): layers, the allowed edges between modules and
// which DBML TableGroup each module owns. Shared by the dependency-cruiser config and the table scan.

/** Source folder (relative to the api src root) → module. */
const MODULE_DIRS = {
  platform: 'platform',
  auth: 'auth',
  files: 'files',
  res: 'modules/res',
  cfg: 'modules/cfg',
  ntf: 'modules/ntf',
  mtr: 'modules/mtr',
  pay: 'modules/pay',
  qr: 'modules/qr',
  amn: 'modules/amn',
  tkt: 'modules/tkt',
  mnt: 'modules/mnt',
  fee: 'modules/fee',
  ai: 'modules/ai',
  sim: 'modules/sim',
  ops: 'modules/ops',
  analytics: 'modules/analytics',
};

const LAYER = {
  platform: 0,
  auth: 1,
  files: 1,
  res: 2,
  cfg: 2,
  ntf: 2,
  mtr: 3,
  pay: 3,
  qr: 3,
  amn: 3,
  tkt: 3,
  mnt: 3,
  fee: 4,
  ai: 5,
  sim: 5,
  ops: 5,
  analytics: 6,
};

/** Edges that differ from "any lower layer": FEE is narrowed, MNT→TKT and NTF→RES (DN-1, recipients) are the sideways edges. */
const ONLY = { fee: ['platform', 'auth', 'files', 'pay', 'mtr', 'cfg', 'ntf', 'res'] };
const EXTRA = { mnt: ['tkt'], ntf: ['res'] };

/** May module `from` import module `to`? */
function allowed(from, to) {
  if (from === to) return true;
  if (EXTRA[from]?.includes(to)) return true;
  if (ONLY[from]) return ONLY[from].includes(to);
  return LAYER[to] < LAYER[from];
}

/** DBML TableGroup → owning module. */
const TABLE_GROUPS = {
  platform: 'platform',
  iam: 'auth',
  files: 'files',
  space: 'res',
  people: 'res',
  vehicle: 'res',
  config: 'cfg',
  notify: 'ntf',
  metering: 'mtr',
  payment: 'pay',
  access: 'qr',
  amenity: 'amn',
  ticket: 'tkt',
  maintenance: 'mnt',
  fee: 'fee',
  ai: 'ai',
  sim: 'sim',
  analytics: 'analytics',
};

/** Report views that `sa_report` reads across modules; each one is listed (data-model §6A). */
const CROSS_MODULE_VIEWS = [
  'v_report_debt_aging',
  'v_report_ticket_open',
  'v_report_maintenance_open',
  'v_report_meter_anomaly',
];

module.exports = { MODULE_DIRS, LAYER, allowed, TABLE_GROUPS, CROSS_MODULE_VIEWS };
