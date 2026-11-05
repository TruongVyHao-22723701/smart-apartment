import { AppError, type TxContext } from '../../platform';
import { type ConfigValueType, isValidValue, parseDuration } from './config.values';

/** One resolved configuration value (the effective version at a date). */
export interface ConfigEntry {
  key: string;
  /** null = the project-wide value. */
  buildingId: string | null;
  text: string;
  type: ConfigValueType;
  /** `YYYY-MM-DD`: the day this version took effect. */
  effectiveFrom: string;
  /** null only for a `technical` key written by the system admin (CR-001). */
  changeRequestId: string | null;
}

export interface WaterTierRow {
  tierNo: number;
  fromM3: number;
  /** null = no upper bound. */
  toM3: number | null;
  priceVndPerM3: number;
}

export interface WaterTierSet {
  /** `YYYY-MM-DD`: the effective date of the whole set (a set is approved as one). */
  effectiveFrom: string;
  normBasis: string;
  changeRequestId: string;
  tiers: WaterTierRow[];
}

export interface FeeTypeEntry {
  id: string;
  code: string;
  name: string;
  enabled: boolean;
  allocPriority: number;
}

/** A needed key has no version in force at the date: the caller cannot go on (NFR-09, no hard-coded value). */
export class ConfigMissingError extends AppError {
  constructor(key: string, date: string) {
    super(
      422,
      'CONFIG_MISSING',
      'Chưa có giá trị cấu hình hiệu lực',
      `Khóa ${key} chưa có giá trị hiệu lực tại ngày ${date}.`,
    );
  }
}

/** A stored value does not parse as its type: a data fault, not a caller fault. */
export class ConfigCorruptError extends AppError {
  constructor(key: string) {
    super(
      500,
      'CONFIG_CORRUPT',
      'Giá trị cấu hình không hợp lệ',
      `Khóa ${key} lưu giá trị sai kiểu.`,
    );
  }
}

/**
 * THE way other modules read configuration (S03, S05, S06, S09, S11, S12, S14, S17). FR-CFG-01: the
 * value at date D is the approved version with the largest `effective_from` <= D. A building-level
 * version wins over the project-wide one when both exist (data-model §3). Nothing is cached, so a
 * read never sees a version that is not yet in force; pass the business date of the document, not
 * "today" (a price change must not alter a document issued earlier, SC-117). Reads join the caller's
 * transaction.
 */
export abstract class ConfigReader {
  abstract find(
    tx: TxContext,
    key: string,
    date: string,
    buildingId?: string | null,
  ): Promise<ConfigEntry | undefined>;

  /** The tier set in force at `date`, or undefined before the first one. */
  abstract waterTiers(tx: TxContext, date: string): Promise<WaterTierSet | undefined>;

  abstract feeTypes(tx: TxContext, opts?: { enabledOnly?: boolean }): Promise<FeeTypeEntry[]>;

  /** Like `find` but throws `ConfigMissingError` (422) when no version is in force. */
  async require(
    tx: TxContext,
    key: string,
    date: string,
    buildingId?: string | null,
  ): Promise<ConfigEntry> {
    const entry = await this.find(tx, key, date, buildingId);
    if (!entry) throw new ConfigMissingError(key, date);
    return entry;
  }

  async int(tx: TxContext, key: string, date: string, buildingId?: string | null): Promise<number> {
    return Number((await this.typed(tx, key, date, buildingId, 'int')).text);
  }

  /** Decimal as a JS number (thresholds such as a z-score); money is `int` (VND), never decimal. */
  async decimal(
    tx: TxContext,
    key: string,
    date: string,
    buildingId?: string | null,
  ): Promise<number> {
    return Number((await this.typed(tx, key, date, buildingId, 'decimal')).text);
  }

  async bool(
    tx: TxContext,
    key: string,
    date: string,
    buildingId?: string | null,
  ): Promise<boolean> {
    return (await this.typed(tx, key, date, buildingId, 'bool')).text === 'true';
  }

  async text(
    tx: TxContext,
    key: string,
    date: string,
    buildingId?: string | null,
  ): Promise<string> {
    return (await this.typed(tx, key, date, buildingId, 'text')).text;
  }

  /** Seconds. */
  async duration(
    tx: TxContext,
    key: string,
    date: string,
    buildingId?: string | null,
  ): Promise<number> {
    const entry = await this.typed(tx, key, date, buildingId, 'duration');
    return parseDuration(entry.text) ?? 0;
  }

  private async typed(
    tx: TxContext,
    key: string,
    date: string,
    buildingId: string | null | undefined,
    type: ConfigValueType,
  ): Promise<ConfigEntry> {
    const entry = await this.require(tx, key, date, buildingId);
    if (entry.type !== type || !isValidValue(type, entry.text)) throw new ConfigCorruptError(key);
    return entry;
  }
}
