import { Injectable } from '@nestjs/common';
import { AppError, type TxContext } from '../../platform';
import { ConfigReader } from '../cfg';
import { ConsumptionReader } from '../mtr';
import { VehicleCountReader } from '../res';
import {
  ROUND_MODES,
  decimalScaled,
  finishLine,
  managementExact,
  parkingExact,
  waterExact,
  type LineOptions,
  type RoundMode,
} from './fee.calc';

export const FEE_KEYS = {
  mgmtPrice: 'fee.mgmt.unit_price_vnd_per_m2',
  parkingPrefix: 'fee.parking.',
  rounding: 'fee.rounding',
  vatPercent: 'fee.vat_percent',
} as const;

export interface UnitFeeInput {
  unitId: string;
  buildingId: string;
  periodId: string;
  /** Cutoff date of the period (`YYYY-MM-DD`): the date of the vehicle count and of every price (SC-117). */
  cutoff: string;
  /** `unit.area_m2_x100`; null/0 blocks the unit (FR-FEE-09, CR-001). */
  areaM2x100: number | null;
}

export interface CalculatedLine {
  feeTypeId: string;
  /** `management`, `parking` or `water` (FR-FEE-01); manual lines are written by hand (FR-FEE-05). */
  feeTypeCode: 'management' | 'parking' | 'water';
  amountVnd: number;
  /** Basis of the figure (data-model fee_notice_line.basis): inputs and the config version dates used. */
  basis: Record<string, unknown>;
  /** Water only: the consumption window, for `fee_notice_line.consumption_from/to`. */
  consumption?: { from: string; to: string };
}

/** Water of one unit and period; only `ok` carries an amount (it may be 0, which a notice leaves out). */
export type WaterAmount =
  | { state: 'not_locked' | 'no_meter' | 'missing' }
  | {
      state: 'ok';
      amountVnd: number;
      basis: Record<string, unknown>;
      consumption?: { from: string; to: string };
    };

export interface UnitFeeResult {
  lines: CalculatedLine[];
  /** FR-FEE-09: the unit has no closing reading; no water line was priced (BR-206), the rest was. */
  missingReading: boolean;
}

/**
 * The formulas of one unit and period (FR-FEE-02…04, FR-FEE-10), reading prices through `ConfigReader`, vehicles
 * through `VehicleCountReader` and water through `ConsumptionReader` (never their tables, data-model §6A).
 * Pure per unit: it writes nothing. A line of 0 VND is left out (a receivable is always > 0).
 */
@Injectable()
export class FeeCalculator {
  constructor(
    private readonly config: ConfigReader,
    private readonly vehicles: VehicleCountReader,
    private readonly consumption: ConsumptionReader,
  ) {}

  async lineOptions(tx: TxContext, date: string, buildingId: string): Promise<LineOptions> {
    const rounding =
      (await this.config.find(tx, FEE_KEYS.rounding, date, buildingId))?.text ?? 'nearest';
    if (!(ROUND_MODES as readonly string[]).includes(rounding)) {
      throw new AppError(
        422,
        'CONFIG_INVALID',
        'Cấu hình làm tròn không hợp lệ',
        FEE_KEYS.rounding,
      );
    }
    const vat = (await this.config.find(tx, FEE_KEYS.vatPercent, date, buildingId))?.text;
    if (vat !== undefined) decimalScaled(vat);
    return { rounding: rounding as RoundMode, ...(vat === undefined ? {} : { vatPercent: vat }) };
  }

  async calculateUnit(tx: TxContext, input: UnitFeeInput): Promise<UnitFeeResult> {
    const opts = await this.lineOptions(tx, input.cutoff, input.buildingId);
    const types = new Map(
      (await this.config.feeTypes(tx, { enabledOnly: true })).map((t) => [t.code, t.id]),
    );
    const lines: CalculatedLine[] = [];
    const push = (l: CalculatedLine) => {
      if (l.amountVnd > 0) lines.push(l);
    };
    const common = { rounding: opts.rounding, vat_percent: opts.vatPercent ?? null };

    if (types.has('management')) {
      if (input.areaM2x100 === null || input.areaM2x100 <= 0) {
        throw new AppError(
          422,
          'UNIT_AREA_MISSING',
          'Căn hộ chưa có diện tích',
          `unit ${input.unitId}`,
        );
      }
      const price = await this.config.require(
        tx,
        FEE_KEYS.mgmtPrice,
        input.cutoff,
        input.buildingId,
      );
      push({
        feeTypeId: types.get('management')!,
        feeTypeCode: 'management',
        amountVnd: finishLine(managementExact(input.areaM2x100, price.text), opts),
        basis: {
          area_m2_x100: input.areaM2x100,
          unit_price_vnd_per_m2: price.text,
          price_effective_from: price.effectiveFrom,
          ...common,
        },
      });
    }

    if (types.has('parking')) {
      const counts = await this.vehicles.countByType(tx, input.unitId, input.cutoff);
      const basis = [];
      for (const [vehicleType, count] of Object.entries(counts).sort(([a], [b]) =>
        a.localeCompare(b),
      )) {
        if (count <= 0) continue;
        const price = await this.config.require(
          tx,
          `${FEE_KEYS.parkingPrefix}${vehicleType}`,
          input.cutoff,
          input.buildingId,
        );
        basis.push({
          vehicleType,
          count,
          priceVnd: price.text,
          priceEffectiveFrom: price.effectiveFrom,
        });
      }
      push({
        feeTypeId: types.get('parking')!,
        feeTypeCode: 'parking',
        amountVnd: finishLine(parkingExact(basis), opts),
        basis: { vehicles: basis, count_date: input.cutoff, ...common },
      });
    }

    let missingReading = false;
    if (types.has('water')) {
      const water = await this.water(tx, input, opts);
      if (water.state === 'not_locked') {
        throw new AppError(
          409,
          'PERIOD_NOT_LOCKED',
          'Chỉ số của kỳ chưa khóa',
          `period ${input.periodId}`,
        );
      }
      if (water.state === 'missing') missingReading = true; // BR-206: never an implicit 0
      if (water.state === 'ok') {
        push({
          feeTypeId: types.get('water')!,
          feeTypeCode: 'water',
          amountVnd: water.amountVnd,
          basis: water.basis,
          ...(water.consumption ? { consumption: water.consumption } : {}),
        });
      }
    }
    return { lines, missingReading };
  }

  /**
   * The water amount of one unit and period from the effective consumption (FR-FEE-04; CR-001 §5 rules 3–5: one
   * tier pass on the period total, the approved tier set and the rounding/VAT in force at the period's cutoff).
   * Used by the draft and by the correction approval (FR-MTR-09: "tiền đúng tính lại theo biểu giá gốc").
   */
  async water(
    tx: TxContext,
    input: Pick<UnitFeeInput, 'unitId' | 'buildingId' | 'periodId' | 'cutoff'>,
    lineOpts?: LineOptions,
  ): Promise<WaterAmount> {
    const water = await this.consumption.unitConsumption(tx, input.periodId, input.unitId);
    if (water.state !== 'ok') return { state: water.state };
    const opts = lineOpts ?? (await this.lineOptions(tx, input.cutoff, input.buildingId));
    const set = await this.config.waterTiers(tx, input.cutoff);
    if (!set) throw new AppError(422, 'CONFIG_MISSING', 'Thiếu biểu giá nước', 'fee.water.tiers');
    if (set.normBasis !== 'per_meter') {
      throw new AppError(
        422,
        'NORM_BASIS_UNSUPPORTED',
        'Chỉ hỗ trợ định mức theo đồng hồ',
        set.normBasis,
      );
    }
    const { exact, parts } = waterExact(water.totalM3x1000, set.tiers);
    const dates = water.segments.map((s) => s.measuredOn).sort();
    return {
      state: 'ok',
      amountVnd: finishLine(exact, opts),
      basis: {
        consumption_m3_x1000: water.totalM3x1000,
        tiers: parts,
        tier_set_effective_from: set.effectiveFrom,
        tariff_change_request_id: set.changeRequestId,
        rounding: opts.rounding,
        vat_percent: opts.vatPercent ?? null,
      },
      ...(dates.length > 0
        ? { consumption: { from: dates[0]!, to: dates[dates.length - 1]! } }
        : {}),
    };
  }
}
