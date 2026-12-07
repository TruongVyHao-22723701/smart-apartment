/**
 * TODO(S2 merge): temporary response types written from `docs/plan/kpi-dashboard-spec-0712.md` §7
 * while the `/analytics/*` and `/me/usage` endpoints are built on another branch. When the generated
 * `src/api/schema.ts` carries them, replace this file with aliases of `components['schemas'][…]` and
 * delete the hand-written shapes. Fields marked `?` are not in §7 and are shown only when present.
 */
export type Utility = 'water' | 'elec';
export type Band = 'low' | 'normal' | 'high' | 'flag' | 'missing';

export interface DebtAgingBucket {
  bucket: '0-30' | '31-60' | '61-90' | '90+';
  vnd: number;
}

export interface LossPoint {
  period_code: string;
  /** Master meter, m³. */
  master_m3: number;
  /** Sum of the flats' branch meters, m³. */
  units_m3: number;
  loss_pct: number | null;
}

export interface OverviewDto {
  building_id: string;
  period_code: string;
  /** Period not yet locked: figures are marked “tạm tính” (AC-08). */
  is_provisional: boolean;
  occupancy_pct: number | null;
  occupancy_delta_pt?: number | null;
  collection_pct: number | null;
  collection_delta_pt?: number | null;
  debt_total_vnd: number;
  debt_aging: DebtAgingBucket[];
  tickets_overdue: number;
  tickets_overdue_delta?: number | null;
  water_m3: number | null;
  water_mom_pct: number | null;
  water_yoy_pct: number | null;
  elec_kwh: number | null;
  elec_mom_pct: number | null;
  loss_pct: number | null;
  flags_open: number;
  /** Last 12 periods per metric key (`water`, `elec`, `occupancy`, `collection`). */
  sparkline: Record<string, (number | null)[]>;
  /** 12 periods of master vs branch meters (U7). */
  loss_series?: LossPoint[];
}

export interface SeriesPoint {
  period_code: string;
  total: number | null;
  same_period_last_year: number | null;
  mean6: number | null;
  sd6: number | null;
}

export interface BuildingSeriesDto {
  building_id: string;
  utility: Utility;
  items: SeriesPoint[];
  forecast_next: {
    period_code: string;
    value: number;
    low?: number | null;
    high?: number | null;
  } | null;
}

export interface HeatCellDto {
  unit_id: string;
  unit_code: string;
  floor: number;
  stack: number;
  value: number | null;
  band: Band;
}

export interface HeatmapDto {
  building_id: string;
  period_code: string;
  metric: 'u4' | 'u5';
  utility: Utility;
  items: HeatCellDto[];
}

export interface UnitProfileDto {
  unit_code: string;
  building_name?: string;
  floor: number;
  unit_type: string;
  bedrooms: number;
  bathrooms: number;
  area_m2: number;
  orientation: string;
  position: string;
  view: string;
  furnished: string;
  parking_slots: number;
  pets_allowed: boolean;
  household_size: number;
  tenure: string;
}

export interface UnitSeriesPoint {
  period_code: string;
  c: number | null;
  same_period_last_year: number | null;
  peer_median: number | null;
  flagged: boolean;
}

export interface UnitFlagDto {
  flag_id: string;
  rule_code: string;
  period_code: string;
  status: 'open' | 'closed';
  ticket_id: string | null;
}

export interface UnitDetailDto {
  unit_id: string;
  utility: Utility;
  period_code: string;
  profile: UnitProfileDto;
  series: UnitSeriesPoint[];
  u2: number | null;
  u3: number | null;
  u4: number | null;
  u5: number | null;
  u5b: 'low' | 'mid' | 'high' | null;
  u6: number | null;
  flags: UnitFlagDto[];
  open_ticket_id: string | null;
  debt_vnd?: number | null;
}

export interface AnomalyRowDto {
  /** A real `anomaly_flag` has an id; a suggestion (`vacant_usage`, `peer_outlier`, forecast) has none. */
  flag_id: string | null;
  kind: 'flag' | 'suggestion';
  unit_id: string | null;
  unit_code: string | null;
  rule: string;
  value: string | number | null;
  reference: string | number | null;
  period_code: string;
  ticket_id: string | null;
  status?: 'open' | 'closed';
}

export interface AnomaliesDto {
  items: AnomalyRowDto[];
}

export interface UsagePointDto {
  period_code: string;
  c: number | null;
  same_period_last_year?: number | null;
  peer_median: number | null;
}

export interface MyUsageDto {
  unit_id: string;
  unit_code: string;
  utility: Utility;
  period_code: string;
  is_provisional: boolean;
  /** Current value (m³ or kWh). */
  c: number | null;
  series: UsagePointDto[];
  u2: number | null;
  u3: number | null;
  u5: number | null;
  u5b: 'low' | 'mid' | 'high' | null;
  /** Peer group in words, e.g. “2PN, 3–4 người”. */
  peer_group?: string;
  /** One sentence from the fixed template (spec §4.3), never from an LLM. */
  explanation: string;
  fee_due: { amount_vnd: number; due_date: string; is_provisional?: boolean } | null;
}
