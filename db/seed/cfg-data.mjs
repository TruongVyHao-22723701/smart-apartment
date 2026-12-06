// Synthetic configuration baseline (S02, T08-S02-1). Values are ASSUMPTIONS A28/A29 for the demo,
// not real tariffs (D-116: synthetic data). Approved by the BQL head, proposed by the accountant
// (maker != approver); technical keys are written by the system admin without a request (D-062).
import { SEED_DATE } from './data.mjs';

/** Approved through a change request; `basis` is required for money (D-062). */
export const APPROVED_VALUES = [
  { key: 'fee.mgmt.unit_price_vnd_per_m2', text: '9500', type: 'int', basis: 'tariff_decision' },
  { key: 'fee.parking.car', text: '1200000', type: 'int', basis: 'tariff_decision' },
  { key: 'fee.parking.motorbike', text: '120000', type: 'int', basis: 'tariff_decision' },
  { key: 'fee.parking.bicycle', text: '50000', type: 'int', basis: 'tariff_decision' },
  { key: 'fee.due_days', text: '15', type: 'int', basis: null },
  { key: 'billing.cutoff_day', text: '25', type: 'int', basis: null },
  { key: 'qr.default_uses', text: '1', type: 'int', basis: null },
  { key: 'res.max_vehicles_per_unit', text: '4', type: 'int', basis: null },
];

/** Technical keys: no request, no approval (QT only, audited at runtime changes). */
export const TECHNICAL_VALUES = [
  { key: 'ai.a3.zscore', text: '3.0', type: 'decimal' },
  // A3 (S18-1) defaults are PROPOSAL (SR-05, BR-775): history needed, window, zero streak, jump factor, loss %.
  { key: 'ai.a3.min_periods', text: '6', type: 'int' },
  { key: 'ai.a3.window_periods', text: '12', type: 'int' },
  { key: 'ai.a3.zero_periods', text: '2', type: 'int' },
  { key: 'ai.a3.jump_factor', text: '3.0', type: 'decimal' },
  { key: 'ai.a3.loss_pct', text: '20.0', type: 'decimal' },
  { key: 'ai.forecast.z_threshold', text: '3.327', type: 'decimal' },
  { key: 'max_delivery_attempts', text: '3', type: 'int' },
  { key: 'qr.enabled', text: 'true', type: 'bool' },
];

export const WATER_TIERS = [
  { tier: 1, from: 0, to: 10, price: 6000 },
  { tier: 2, from: 10, to: 20, price: 7500 },
  { tier: 3, from: 20, to: null, price: 9000 },
];

export const EFFECTIVE_FROM = SEED_DATE;
