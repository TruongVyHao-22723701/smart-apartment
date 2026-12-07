import type { components } from '../../api/schema';

type S = components['schemas'];
export type Utility = 'water' | 'elec';
export type Band = S['HeatCellDto']['band'];
export type OverviewDto = S['OverviewDto'];
export type LossPoint = S['LossPointDto'];
export type DebtAgingBucket = S['DebtBucketDto'];
export type SeriesPoint = S['SeriesPointDto'];
export type BuildingSeriesDto = S['BuildingSeriesDto'];
export type HeatCellDto = S['HeatCellDto'];
export type HeatmapDto = S['HeatmapDto'];
export type UnitProfileDto = S['UnitProfileDto'];
export type UnitSeriesPoint = S['UnitSeriesPointDto'];
export type UnitFlagDto = S['UnitFlagDto'];
export type UnitDetailDto = S['UnitDetailDto'];
export type AnomalyRowDto = S['AnomalyRowDto'];
export type AnomaliesDto = S['AnomaliesDto'];
export type MyUsageDto = S['MyUsageDto'];
export type UsagePointDto = S['MyUsagePointDto'];

/**
 * `meta` of the overview (period, comparison period, flats counted, source). The API adds it in the follow-up
 * change; until then every field may be missing and the help text falls back to generic wording.
 */
export interface OverviewMeta {
  period_code?: string;
  compare_period_code?: string | null;
  unit_count?: number;
  source?: string;
}
export const metaOf = (d: OverviewDto | undefined): OverviewMeta | undefined =>
  (d as (OverviewDto & { meta?: OverviewMeta }) | undefined)?.meta;
