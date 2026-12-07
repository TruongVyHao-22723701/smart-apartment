import type { MyUsageDto, OverviewDto } from './types';

/** Test data for the analytics screens (synthetic, shaped like spec §7). */
export const overview: OverviewDto = {
  building_id: '1',
  period_code: '2026-11',
  periods: ['2026-11', '2026-10'],
  data_label: 'Dữ liệu giả lập',
  is_provisional: false,
  occupancy_pct: 88,
  occupancy_delta_pt: 0.5,
  collection_pct: 91.4,
  collection_delta_pt: -1.2,
  debt_total_vnd: 186_400_000,
  debt_aging: [
    { bucket: '0-30', vnd: 100_000_000 },
    { bucket: '31-60', vnd: 50_000_000 },
    { bucket: '61-90', vnd: 30_000_000 },
    { bucket: '90+', vnd: 6_400_000 },
  ],
  tickets_overdue: 4,
  tickets_overdue_delta: 2,
  water_m3: 2190,
  water_mom_pct: 6.2,
  water_yoy_pct: 3.9,
  elec_kwh: 65700,
  elec_mom_pct: -1.8,
  loss_pct: 21.8,
  flags_open: 5,
  sparkline: { water: [1, 2, 3, 4], elec: [4, 3, 2, 1] },
  loss_series: [
    { period_code: '2026-10', master_m3: 2240, units_m3: 2062, loss_pct: 7.95 },
    { period_code: '2026-11', master_m3: 2800, units_m3: 2190, loss_pct: 21.79 },
  ],
};

export const myUsage: MyUsageDto = {
  unit_id: '11',
  unit_code: 'A-0101',
  utility: 'water',
  unit_label: 'm³',
  data_label: 'Dữ liệu giả lập',
  u6: 8.5,
  period_code: '2026-11',
  is_provisional: false,
  c: 25.6,
  series: [
    { period_code: '2026-10', c: 14.2, same_period_last_year: 13.9, peer_median: 14.9 },
    { period_code: '2026-11', c: 25.6, same_period_last_year: 14, peer_median: 15 },
  ],
  u2: 80.3,
  u3: 82.9,
  u5: 1.71,
  u5b: 'high',
  peer_group: '2PN, 3–4 người',
  explanation:
    'Nước tháng 11/2026 của căn bạn là 25,6 m³, cao hơn 80% so với tháng 10. Hãy kiểm tra rò rỉ.',
  fee_due: { period_code: '2026-11', amount_vnd: 1_320_000, due_date: '2026-12-15' },
};
