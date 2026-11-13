import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { DATE, DEFAULT_LIMIT, ID, MAX_LIMIT } from './ops.common';

const toInt = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? Number.NaN : Number(value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ListAuditLogsQuery {
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) building_id?: string;
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) actor_user_id?: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(60) action?: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(40) object_type?: string;
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) object_id?: string;
  @ApiProperty({ required: false, description: 'YYYY-MM-DD (giờ Việt Nam), từ ngày' })
  @IsOptional()
  @Matches(DATE)
  from?: string;
  @ApiProperty({ required: false, description: 'YYYY-MM-DD (giờ Việt Nam), đến hết ngày' })
  @IsOptional()
  @Matches(DATE)
  to?: string;
  @ApiProperty({ required: false, default: DEFAULT_LIMIT })
  @IsOptional()
  @Transform(toInt)
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit?: number;
  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(200) cursor?: string;
}

export class AuditEntryDto {
  @ApiProperty() id!: string;
  @ApiProperty() occurred_at!: string;
  @ApiProperty({ nullable: true, type: String, description: 'null = hệ thống (job)' })
  actor_user_id!: string | null;
  @ApiProperty() action!: string;
  @ApiProperty() object_type!: string;
  @ApiProperty({ nullable: true, type: String }) object_id!: string | null;
  @ApiProperty({ nullable: true, type: String }) building_id!: string | null;
  @ApiProperty({ nullable: true, type: 'object', additionalProperties: true })
  before!: Record<string, unknown> | null;
  @ApiProperty({ nullable: true, type: 'object', additionalProperties: true })
  after!: Record<string, unknown> | null;
  @ApiProperty({ nullable: true, type: String }) reason!: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Bản ghi bị đính chính' })
  corrects_audit_id!: string | null;
  @ApiProperty({ type: [String], description: 'Các bản đính chính của bản ghi này' })
  corrected_by!: string[];
}

export class AuditSummaryRowDto {
  @ApiProperty() action!: string;
  @ApiProperty() object_type!: string;
  @ApiProperty() count!: number;
}

export class AuditLogListDto {
  @ApiProperty({ type: [AuditEntryDto], description: 'Rỗng với vai chỉ được xem tổng hợp (BQT)' })
  items!: AuditEntryDto[];
  @ApiProperty({ nullable: true, type: String }) next_cursor!: string | null;
  @ApiProperty({
    nullable: true,
    type: [AuditSummaryRowDto],
    description: 'Có khi vai chỉ được xem tổng hợp: số bản ghi theo hành động và loại đối tượng',
  })
  summary!: AuditSummaryRowDto[] | null;
}

export class CorrectAuditLogDto {
  @ApiProperty({ description: 'Lý do đính chính' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;

  @ApiProperty({
    required: false,
    description: 'Nội dung đúng, dạng văn bản (không dữ liệu cá nhân)',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  note?: string;
}
