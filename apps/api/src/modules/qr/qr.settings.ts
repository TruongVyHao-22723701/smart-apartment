import { Injectable } from '@nestjs/common';
import { ConfigMissingError, ConfigReader } from '../cfg';
import type { TxContext } from '../../platform';

/**
 * Pass settings (FR-QR-04, NFR-09): read from `config_value`, never from the code. When a key has no version in
 * force the SRS placeholder is used, so a fresh database still works. `qr.enabled` is the switch of the whole
 * feature: off ⇒ no new pass; revoking stays available so nothing already issued is left open.
 */
export const QR_KEYS = {
  enabled: 'qr.enabled',
  maxActivePerUnit: 'qr.max_active_per_unit',
  defaultValidHours: 'qr.default_valid_hours',
  maxValidHours: 'qr.max_valid_hours',
  defaultUses: 'qr.default_uses',
  maxUses: 'qr.max_uses',
  moveUses: 'qr.move_uses',
  dayStartHour: 'qr.day_start_hour',
  noonHour: 'qr.noon_hour',
  dayEndHour: 'qr.day_end_hour',
  backfillMaxAgeHours: 'qr.backfill_max_age_hours',
} as const;

/** SRS placeholders "((1 ngày))", "((2))", "((5))" (FR-QR-04, BR-744/745); the two maxima are an ASSUMPTION. */
export const QR_FALLBACK = {
  enabled: true,
  maxActivePerUnit: 5,
  defaultValidHours: 24,
  maxValidHours: 168,
  defaultUses: 2,
  maxUses: 10,
  moveUses: 20,
  dayStartHour: 7,
  noonHour: 12,
  dayEndHour: 18,
  backfillMaxAgeHours: 72,
} as const;

export interface PassSettings {
  maxActivePerUnit: number;
  defaultValidHours: number;
  maxValidHours: number;
  defaultUses: number;
  maxUses: number;
}

/** Move/construction passes (FR-QR-05): uses per approved request and the shift hours (Vietnam local time). ASSUMPTION. */
export interface MoveSettings {
  uses: number;
  dayStartHour: number;
  noonHour: number;
  dayEndHour: number;
}

@Injectable()
export class QrSettings {
  constructor(private readonly config: ConfigReader) {}

  async enabled(tx: TxContext, today: string, buildingId?: string): Promise<boolean> {
    try {
      return await this.config.bool(tx, QR_KEYS.enabled, today, buildingId);
    } catch (err) {
      if (err instanceof ConfigMissingError) return QR_FALLBACK.enabled;
      throw err;
    }
  }

  /** How old a paper record may be when typed in (UF-G3, FR-QR-10); the 72 h fallback is an ASSUMPTION. */
  async backfillMaxAgeHours(tx: TxContext, today: string, buildingId: string): Promise<number> {
    try {
      return await this.config.int(tx, QR_KEYS.backfillMaxAgeHours, today, buildingId);
    } catch (err) {
      if (err instanceof ConfigMissingError) return QR_FALLBACK.backfillMaxAgeHours;
      throw err;
    }
  }

  async pass(tx: TxContext, today: string, buildingId: string): Promise<PassSettings> {
    const int = async (key: string, fallback: number): Promise<number> => {
      try {
        return await this.config.int(tx, key, today, buildingId);
      } catch (err) {
        if (err instanceof ConfigMissingError) return fallback;
        throw err;
      }
    };
    return {
      maxActivePerUnit: await int(QR_KEYS.maxActivePerUnit, QR_FALLBACK.maxActivePerUnit),
      defaultValidHours: await int(QR_KEYS.defaultValidHours, QR_FALLBACK.defaultValidHours),
      maxValidHours: await int(QR_KEYS.maxValidHours, QR_FALLBACK.maxValidHours),
      defaultUses: await int(QR_KEYS.defaultUses, QR_FALLBACK.defaultUses),
      maxUses: await int(QR_KEYS.maxUses, QR_FALLBACK.maxUses),
    };
  }

  async move(tx: TxContext, today: string, buildingId: string): Promise<MoveSettings> {
    const int = async (key: string, fallback: number): Promise<number> => {
      try {
        return await this.config.int(tx, key, today, buildingId);
      } catch (err) {
        if (err instanceof ConfigMissingError) return fallback;
        throw err;
      }
    };
    return {
      uses: await int(QR_KEYS.moveUses, QR_FALLBACK.moveUses),
      dayStartHour: await int(QR_KEYS.dayStartHour, QR_FALLBACK.dayStartHour),
      noonHour: await int(QR_KEYS.noonHour, QR_FALLBACK.noonHour),
      dayEndHour: await int(QR_KEYS.dayEndHour, QR_FALLBACK.dayEndHour),
    };
  }
}
