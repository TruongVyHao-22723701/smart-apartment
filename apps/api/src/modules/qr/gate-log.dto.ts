import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ID, MAX_LIMIT, SCAN_DECISIONS, SCAN_DIRECTIONS, type ScanDirectionValue } from './qr.dto';

/** `gate_scan_log.result` (enum `scan_result`). */
export const SCAN_RESULTS = [
  'allowed',
  'denied_expired',
  'denied_no_uses',
  'denied_gate',
  'denied_revoked',
  'denied_unknown',
  'denied_by_guard',
  'recorded_out',
] as const;
export type ScanLogResult = (typeof SCAN_RESULTS)[number];

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** An instant with an explicit zone: a bare local time would be read in the server's zone. */
const ZONED = /(Z|[+-]\d{2}:\d{2})$/;

export class GateBackfillDto {
  @ApiProperty() @Matches(ID) gate_id!: string;
  @ApiProperty({ enum: SCAN_DIRECTIONS })
  @IsIn(SCAN_DIRECTIONS)
  direction!: ScanDirectionValue;
  @ApiProperty({
    format: 'date-time',
    description: 'Thời điểm thực tế (kèm múi giờ), không ở tương lai và không quá cũ theo cấu hình',
  })
  @IsISO8601({ strict: true })
  @Matches(ZONED)
  occurred_at!: string;
  @ApiProperty({ enum: SCAN_DECISIONS, description: 'Quyết định bảo vệ đã đưa ra lúc đó' })
  @IsIn(SCAN_DECISIONS)
  decision!: (typeof SCAN_DECISIONS)[number];
  @ApiProperty({ required: false, description: 'Bắt buộc khi decision = deny' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  deny_reason?: string;
  @ApiProperty({ required: false, description: 'Mã QR nếu còn đọc được; chỉ lưu bản băm' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  token?: string;
}

export class GateBackfillOutcomeDto {
  @ApiProperty() log_id!: string;
  @ApiProperty({ enum: SCAN_RESULTS }) result!: ScanLogResult;
  @ApiProperty() is_backfill!: boolean;
  @ApiProperty({ description: 'Mã gửi lên khớp một QR của tòa này' }) pass_matched!: boolean;
  @ApiProperty({ format: 'date-time' }) occurred_at!: string;
  @ApiProperty({ format: 'date-time' }) recorded_at!: string;
}

export class ListScanLogsQuery {
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) building_id?: string;
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) gate_id?: string;
  @ApiProperty({ required: false, format: 'date-time', description: 'Từ thời điểm (gồm)' })
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(ZONED)
  from?: string;
  @ApiProperty({ required: false, format: 'date-time', description: 'Đến thời điểm (gồm)' })
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(ZONED)
  to?: string;
  @ApiProperty({ required: false, enum: SCAN_DIRECTIONS })
  @IsOptional()
  @IsIn(SCAN_DIRECTIONS)
  direction?: ScanDirectionValue;
  @ApiProperty({ required: false, enum: SCAN_RESULTS })
  @IsOptional()
  @IsIn(SCAN_RESULTS)
  result?: ScanLogResult;
  @ApiProperty({ required: false, enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  is_backfill?: 'true' | 'false';
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit?: number;
  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(100) cursor?: string;
}

export class ScanLogDto {
  @ApiProperty() id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty() gate_id!: string;
  @ApiProperty() gate_name!: string;
  @ApiProperty() guard_user_id!: string;
  @ApiProperty({ enum: SCAN_DIRECTIONS }) direction!: ScanDirectionValue;
  @ApiProperty({ enum: SCAN_RESULTS }) result!: ScanLogResult;
  @ApiProperty({ type: String, nullable: true }) deny_reason!: string | null;
  @ApiProperty({ type: String, nullable: true }) pass_id!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Dữ liệu cá nhân: chỉ cho vai xem QR hoặc quét tại chốt của tòa đó',
  })
  guest_label!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Như guest_label' })
  unit_label!: string | null;
  @ApiProperty({ type: String, format: 'date-time', description: 'Thời điểm xảy ra' })
  occurred_at!: string;
  @ApiProperty({ type: String, format: 'date-time', description: 'Thời điểm ghi' })
  recorded_at!: string;
  @ApiProperty() is_backfill!: boolean;
}

export class ScanLogListDto {
  @ApiProperty({ type: [ScanLogDto] }) items!: ScanLogDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}
