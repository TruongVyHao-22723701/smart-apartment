import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { DATE, DEFAULT_LIMIT, ID, MAX_LIMIT, METER_KINDS, PERIOD_CODE } from './mtr.common';

const toNumber = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? Number.NaN : Number(value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export const READING_KINDS = ['period_close', 'mid_period'] as const;
export const READING_STATUSES = ['recorded', 'verified', 'rejected', 'missing', 'locked'] as const;
export const REPLACEMENT_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'] as const;
/** Largest reading the API accepts: 999 999 999.999 m³ (JSON numbers stay exact below 2^53). */
export const MAX_VALUE = 999_999_999_999;

// ------------------------------------------------------------------ periods
export class OpenPeriodDto {
  @ApiProperty({ example: '2026-11', description: 'Mã kỳ YYYY-MM; kỳ liên tiếp, không hở' })
  @Transform(trim)
  @Matches(PERIOD_CODE)
  code!: string;
}

export class BillingPeriodDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: '2026-11' }) code!: string;
  @ApiProperty({ example: '2026-11-25' }) cutoff_date!: string;
  @ApiProperty({ example: '2026-10-26' }) period_start!: string;
  @ApiProperty({ enum: ['regular', 'first', 'transition', 'irregular'] }) kind!: string;
  @ApiProperty({
    enum: ['open', 'lock_requested', 'locked'],
    description: 'Trạng thái khóa chỉ số (FR-MTR-07)',
  })
  readings_state!: string;
  @ApiProperty({ type: String, nullable: true }) readings_lock_requested_by!: string | null;
  @ApiProperty({ type: String, nullable: true }) reading_locked_at!: string | null;
  @ApiProperty({ type: String, nullable: true }) locked_by!: string | null;
  @ApiProperty({ type: String, nullable: true }) financial_closed_at!: string | null;
}

export class BillingPeriodListDto {
  @ApiProperty({ type: [BillingPeriodDto] }) items!: BillingPeriodDto[];
}

// ------------------------------------------------------------------ meters
export class MeterDto {
  @ApiProperty() id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty({ type: String, nullable: true, description: 'null với đồng hồ tổng' })
  unit_id!: string | null;
  @ApiProperty({ enum: METER_KINDS }) kind!: string;
  @ApiProperty({ type: String, nullable: true }) serial_no!: string | null;
  @ApiProperty() digits!: number;
  @ApiProperty() active!: boolean;
  @ApiProperty({ type: String, nullable: true }) ended_on!: string | null;
}

export class MeterListDto {
  @ApiProperty({ type: [MeterDto] }) items!: MeterDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}

export class ListMetersQuery {
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) building_id?: string;
  @ApiProperty({ required: false, enum: METER_KINDS })
  @IsOptional()
  @IsIn(METER_KINDS)
  kind?: string;

  @ApiProperty({ required: false, default: DEFAULT_LIMIT, maximum: MAX_LIMIT })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit?: number;

  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(40) cursor?: string;
}

// ------------------------------------------------------------------ readings
const ENTRY_SOURCES = ['manual', 'ocr'] as const;

export class RecordReadingDto {
  @ApiProperty() @Matches(ID) meter_id!: string;
  @ApiProperty() @Matches(ID) period_id!: string;

  @ApiProperty({ example: 123456, description: 'Số đọc nhân 1000 (m³ × 1000), số nguyên ≥ 0' })
  @IsInt()
  @Min(0)
  @Max(MAX_VALUE)
  value_m3_x1000!: number;

  @ApiProperty({
    required: false,
    description: 'Ảnh đồng hồ đã tải lên (purpose=meter_photo); thiếu ⇒ 422 PHOTO_REQUIRED',
  })
  @IsOptional()
  @Matches(ID)
  photo_file_id?: string;

  @ApiProperty({ enum: READING_KINDS, default: 'period_close' })
  @IsOptional()
  @IsIn(READING_KINDS)
  reading_kind?: 'period_close' | 'mid_period';

  @ApiProperty({ example: '2026-11-25', description: 'Ngày đo thực tế; mid_period = ngày chuyển' })
  @Matches(DATE)
  measured_on!: string;

  @ApiProperty({
    required: false,
    enum: ENTRY_SOURCES,
    default: 'manual',
    description:
      'ocr: số do OCR trên thiết bị gợi ý và người nhập đã xác nhận (FR-OCR-01); bị từ chối 403 khi OCR tắt',
  })
  @IsOptional()
  @IsIn(ENTRY_SOURCES)
  source?: (typeof ENTRY_SOURCES)[number];
}

export class OcrStatusDto {
  @ApiProperty({ description: 'false khi cờ OCR tắt, AI cục bộ tắt hoặc kill switch bật' })
  enabled!: boolean;
}

export class MeterReadingDto {
  @ApiProperty() id!: string;
  @ApiProperty() meter_id!: string;
  @ApiProperty() period_id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty({ type: String, nullable: true }) unit_id!: string | null;
  @ApiProperty({ type: Number, nullable: true, description: 'null khi status=missing' })
  value_m3_x1000!: number | null;
  @ApiProperty({ type: Number, nullable: true }) consumption_m3_x1000!: number | null;
  @ApiProperty({ type: String, nullable: true }) prev_reading_id!: string | null;
  @ApiProperty({ type: String, nullable: true }) photo_file_id!: string | null;
  @ApiProperty({ enum: READING_KINDS }) reading_kind!: string;
  @ApiProperty({ example: '2026-11-25' }) measured_on!: string;
  @ApiProperty({ enum: ['manual', 'ocr', 'simulated', 'device'] }) source!: string;
  @ApiProperty({ enum: READING_STATUSES }) status!: string;
  @ApiProperty() recorded_by!: string;
  @ApiProperty({ type: String, nullable: true }) verified_by!: string | null;
  @ApiProperty({ type: String, nullable: true }) verified_at!: string | null;
  @ApiProperty() recorded_at!: string;
}

export class MeterReadingListDto {
  @ApiProperty({ type: [MeterReadingDto] }) items!: MeterReadingDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}

export class ListReadingsQuery {
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) period_id?: string;
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) building_id?: string;
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) meter_id?: string;
  @ApiProperty({ required: false, enum: READING_STATUSES })
  @IsOptional()
  @IsIn(READING_STATUSES)
  status?: (typeof READING_STATUSES)[number];

  @ApiProperty({ required: false, default: DEFAULT_LIMIT, maximum: MAX_LIMIT })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit?: number;

  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(40) cursor?: string;
}

// ------------------------------------------------------------------ replacements
export class RequestReplacementDto {
  @ApiProperty() @Matches(ID) meter_id!: string;
  @ApiProperty() @Matches(ID) period_id!: string;

  @ApiProperty({ example: 150000, description: 'Số cuối của đồng hồ cũ (m³ × 1000)' })
  @IsInt()
  @Min(0)
  @Max(MAX_VALUE)
  old_final_value_x1000!: number;

  @ApiProperty({ example: 0, description: 'Số đầu của đồng hồ mới (m³ × 1000)' })
  @IsInt()
  @Min(0)
  @Max(MAX_VALUE)
  new_initial_value_x1000!: number;

  @ApiProperty({ description: 'Lý do thay/quay vòng; không ghi dữ liệu cá nhân (D-022)' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;
}

export class MeterReplacementDto {
  @ApiProperty() id!: string;
  @ApiProperty() meter_id!: string;
  @ApiProperty({ type: String, nullable: true, description: 'Số seri đồng hồ của hồ sơ' })
  meter_serial_no!: string | null;
  @ApiProperty({ enum: METER_KINDS }) meter_kind!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty() period_id!: string;
  @ApiProperty() old_final_value_x1000!: number;
  @ApiProperty() new_initial_value_x1000!: number;
  @ApiProperty() reason!: string;
  @ApiProperty() requested_by!: string;
  @ApiProperty({ enum: REPLACEMENT_STATUSES }) status!: string;
  @ApiProperty({ type: String, nullable: true }) decided_by!: string | null;
  @ApiProperty() created_at!: string;
}

export class MeterReplacementListDto {
  @ApiProperty({ type: [MeterReplacementDto] }) items!: MeterReplacementDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}

export class ListReplacementsQuery {
  @ApiProperty({ required: false, enum: REPLACEMENT_STATUSES })
  @IsOptional()
  @IsIn(REPLACEMENT_STATUSES)
  status?: (typeof REPLACEMENT_STATUSES)[number];

  @ApiProperty({ required: false, default: DEFAULT_LIMIT, maximum: MAX_LIMIT })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit?: number;

  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(40) cursor?: string;
}

// ------------------------------------------------------------------ corrections (FR-MTR-07, FR-MTR-09)
export class RequestCorrectionDto {
  @ApiProperty({ description: 'Điểm đọc đã khóa cần đính chính' }) @Matches(ID) reading_id!: string;

  @ApiProperty({ example: 190000, description: 'Giá trị đúng của điểm đọc (m³ × 1000)' })
  @IsInt()
  @Min(0)
  @Max(MAX_VALUE)
  corrected_value_m3_x1000!: number;

  @ApiProperty({ description: 'Lý do; không ghi dữ liệu cá nhân (D-022)' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;

  @ApiProperty({ description: 'Tệp chứng cứ đã tải lên (purpose evidence)' })
  @Matches(ID)
  evidence_file_id!: string;
}

export class RejectCorrectionDto {
  @ApiProperty({ description: 'Lý do từ chối (bắt buộc)' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;
}

export class CorrectionImpactDto {
  @ApiProperty() period_id!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Căn chịu tiền; null với đồng hồ tổng',
  })
  unit_id!: string | null;
}

export class MeterReadingCorrectionDto {
  @ApiProperty() id!: string;
  @ApiProperty() reading_id!: string;
  @ApiProperty() meter_id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty() period_id!: string;
  @ApiProperty({ description: 'Giá trị gốc của điểm đọc (không đổi)' })
  original_value_m3_x1000!: number;
  @ApiProperty() corrected_value_m3_x1000!: number;
  @ApiProperty() reason!: string;
  @ApiProperty() evidence_file_id!: string;
  @ApiProperty() requested_by!: string;
  @ApiProperty({ enum: REPLACEMENT_STATUSES }) status!: string;
  @ApiProperty({ type: String, nullable: true }) decided_by!: string | null;
  @ApiProperty({ type: String, nullable: true }) reject_reason!: string | null;
  @ApiProperty({
    type: [CorrectionImpactDto],
    description: 'Kỳ có lượng tiêu thụ đổi (kỳ của điểm đọc và của điểm đọc kế tiếp)',
  })
  affected!: CorrectionImpactDto[];
  @ApiProperty() created_at!: string;
}

export class MeterReadingCorrectionListDto {
  @ApiProperty({ type: [MeterReadingCorrectionDto] }) items!: MeterReadingCorrectionDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}

export class ListCorrectionsQuery extends ListReplacementsQuery {}
