import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { DEFAULT_LIMIT, ID, MAX_LIMIT } from './fee.common';

const toNumber = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? Number.NaN : Number(value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Largest amount of one line the API accepts (JSON numbers stay exact below 2^53). */
export const MAX_AMOUNT_VND = 100_000_000_000;
export const BATCH_STATUSES = [
  'draft',
  'pending_review',
  'pending_bqt',
  'approved',
  'issued',
  'cancelled',
] as const;
export const NOTICE_STATUSES = [
  'draft',
  'pending_review',
  'pending_bqt',
  'approved',
  'issued',
  'replaced',
  'cancelled',
] as const;

// ------------------------------------------------------------------ requests
export class DraftBatchDto {
  @ApiProperty({ example: '12' }) @Matches(ID) period_id!: string;
  @ApiProperty({ example: '3' }) @Matches(ID) building_id!: string;
}

export class RejectDto {
  @ApiProperty({ maxLength: 500, description: 'Lý do, không chứa dữ liệu cá nhân (D-022)' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;
}

export class LineEditDto {
  @ApiProperty() @Matches(ID) line_id!: string;
  @ApiProperty({ example: 350000 })
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT_VND)
  amount_vnd!: number;
  @ApiProperty({ maxLength: 500, description: 'Lý do sửa số tiền (bắt buộc)' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;
}

export class PatchNoticeDto {
  @ApiProperty({ required: false, example: '2026-12-10' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  due_date?: string;

  @ApiProperty({ required: false, type: [LineEditDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => LineEditDto)
  line_edits?: LineEditDto[];

  @ApiProperty({
    required: false,
    type: [String],
    description: 'Xóa các dòng thủ công (chỉ dòng nhập tay)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @Matches(ID, { each: true })
  remove_line_ids?: string[];
}

export class AddManualLineDto {
  @ApiProperty({ example: 150000 })
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT_VND)
  amount_vnd!: number;

  @ApiProperty({ maxLength: 500, description: 'Lý do khoản thủ công (FR-FEE-05)' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;

  @ApiProperty({ required: false, description: 'Kỳ gốc nếu là dòng điều chỉnh (FR-PAY-14)' })
  @IsOptional()
  @Matches(ID)
  adjust_origin_period_id?: string;
}

export class ListBatchesQuery {
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) period_id?: string;
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) building_id?: string;
  @ApiProperty({ required: false, enum: BATCH_STATUSES })
  @IsOptional()
  @IsIn(BATCH_STATUSES)
  status?: string;
  @ApiProperty({ required: false, minimum: 1, maximum: MAX_LIMIT, default: DEFAULT_LIMIT })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit?: number;
  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(200) cursor?: string;
}

export class ListNoticesQuery {
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) period_id?: string;
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) building_id?: string;
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) unit_id?: string;
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) batch_id?: string;
  @ApiProperty({ required: false, enum: NOTICE_STATUSES })
  @IsOptional()
  @IsIn(NOTICE_STATUSES)
  status?: string;
  @ApiProperty({ required: false, minimum: 1, maximum: MAX_LIMIT, default: DEFAULT_LIMIT })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit?: number;
  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(200) cursor?: string;
}

// ------------------------------------------------------------------ responses
export class NoticeLineDto {
  @ApiProperty() id!: string;
  @ApiProperty() fee_type_id!: string;
  @ApiProperty({ example: 'management' }) fee_type_code!: string;
  @ApiProperty({ example: 'Phí quản lý' }) fee_type_name!: string;
  @ApiProperty({ example: 350000 }) amount_vnd!: number;
  @ApiProperty({ description: 'Căn cứ tính (diện tích, đơn giá, số xe, tiêu thụ, bậc)' })
  basis!: Record<string, unknown>;
  @ApiProperty({ type: String, nullable: true }) manual_reason!: string | null;
  @ApiProperty({ type: String, nullable: true }) consumption_from!: string | null;
  @ApiProperty({ type: String, nullable: true }) consumption_to!: string | null;
}

export class NoticeDto {
  @ApiProperty() id!: string;
  @ApiProperty() unit_id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty() period_id!: string;
  @ApiProperty({ example: '2026-11', description: 'Tháng của kỳ (YYYY-MM)' })
  period_month!: string;
  @ApiProperty({ type: String, nullable: true }) batch_id!: string | null;
  @ApiProperty() version!: number;
  @ApiProperty({ type: String, nullable: true }) replaces_notice_id!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Người trình (thông báo duyệt riêng)' })
  submitted_by!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Người kiểm (thông báo duyệt riêng)' })
  reviewed_by!: string | null;
  @ApiProperty({
    type: () => [BatchStepDto],
    description:
      'Bước duyệt vòng mới nhất của thông báo duyệt riêng (bản thay thế, D-075); thông báo thuộc lô: rỗng',
  })
  steps!: BatchStepDto[];
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Lý do trả về gần nhất (khi đang dự thảo)',
  })
  last_reject_reason!: string | null;
  @ApiProperty({ enum: NOTICE_STATUSES }) status!: string;
  @ApiProperty({ description: 'FR-FEE-09: chưa có chỉ số nước, chưa tính tiền nước' })
  missing_reading!: boolean;
  @ApiProperty({ example: 1250000 }) total_vnd!: number;
  @ApiProperty({ type: String, nullable: true }) due_date!: string | null;
  @ApiProperty({ type: String, nullable: true }) issued_at!: string | null;
  @ApiProperty({
    example: 'Thông báo phí quản lý, không phải hóa đơn thuế',
    description: 'FR-FEE-11: nhãn bắt buộc hiển thị',
  })
  label!: string;
  @ApiProperty({ type: [NoticeLineDto] }) lines!: NoticeLineDto[];
}

export class NoticeSummaryDto {
  @ApiProperty() id!: string;
  @ApiProperty() unit_id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty() period_id!: string;
  @ApiProperty({ example: '2026-11', description: 'Tháng của kỳ (YYYY-MM)' })
  period_month!: string;
  @ApiProperty({ type: String, nullable: true }) batch_id!: string | null;
  @ApiProperty({ enum: NOTICE_STATUSES }) status!: string;
  @ApiProperty() missing_reading!: boolean;
  @ApiProperty() total_vnd!: number;
  @ApiProperty({ type: String, nullable: true }) due_date!: string | null;
  @ApiProperty({ type: String, nullable: true }) issued_at!: string | null;
  @ApiProperty() label!: string;
}

export class NoticeListDto {
  @ApiProperty({ type: [NoticeSummaryDto] }) items!: NoticeSummaryDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}

export class BatchStepDto {
  @ApiProperty({ enum: [1, 2] }) step!: number;
  @ApiProperty() round!: number;
  @ApiProperty() role!: string;
  @ApiProperty({ enum: ['pending', 'approved', 'rejected', 'cancelled'] }) status!: string;
  @ApiProperty({ type: String, nullable: true }) decided_by!: string | null;
  @ApiProperty({ type: String, nullable: true }) reason!: string | null;
}

export class BatchDto {
  @ApiProperty() id!: string;
  @ApiProperty() period_id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ enum: BATCH_STATUSES }) status!: string;
  @ApiProperty({ enum: ['not_started', 'issuing', 'issued', 'partially_failed'] })
  issue_state!: string;
  @ApiProperty({ type: String, nullable: true }) submitted_by!: string | null;
  @ApiProperty({ type: String, nullable: true }) submitted_at!: string | null;
  @ApiProperty({ type: String, nullable: true }) reviewed_by!: string | null;
  @ApiProperty({ type: String, nullable: true }) reviewed_at!: string | null;
  @ApiProperty({ type: String, nullable: true }) approved_by!: string | null;
  @ApiProperty({ type: String, nullable: true }) approved_at!: string | null;
  @ApiProperty({ type: String, nullable: true }) issued_at!: string | null;
  @ApiProperty({ type: String, nullable: true }) draft_job_id!: string | null;
  @ApiProperty({ type: String, nullable: true }) issue_job_id!: string | null;
  @ApiProperty({ description: 'Số thông báo trong lô' }) notice_count!: number;
  @ApiProperty({ description: 'Số thông báo thiếu chỉ số nước (FR-FEE-09)' })
  missing_reading_count!: number;
  @ApiProperty({ description: 'Tổng tiền các thông báo trong lô' }) total_vnd!: number;
  @ApiProperty({ type: [BatchStepDto], description: 'Các bước duyệt của vòng mới nhất' })
  steps!: BatchStepDto[];
  @ApiProperty({ type: String, nullable: true, description: 'Lý do trả về của vòng gần nhất' })
  last_reject_reason!: string | null;
}

export class BatchListDto {
  @ApiProperty({ type: [BatchDto] }) items!: BatchDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}

export class DraftBatchResultDto {
  @ApiProperty() batch_id!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ description: 'Job cha; theo dõi bằng GET /jobs/{id}' }) job_id!: string;
}

export class IssueResultDto {
  @ApiProperty() batch_id!: string;
  @ApiProperty({ description: 'Job cha phát hành; tiến độ: GET /jobs/{id} và issue_state của lô' })
  job_id!: string;
}

// ------------------------------------------------------------------ correction approval (FR-MTR-09, S08-4)
export const CORRECTION_OUTCOMES = ['posted', 'no_difference', 'not_issued'] as const;

export class CorrectionPeriodResultDto {
  @ApiProperty() period_id!: string;
  @ApiProperty({
    enum: CORRECTION_OUTCOMES,
    description:
      'posted = ghi chênh lệch; no_difference = Δ 0; not_issued = kỳ chưa phát hành, nháp sẽ tính lại',
  })
  outcome!: (typeof CORRECTION_OUTCOMES)[number];
  @ApiProperty({ required: false }) notice_id?: string;
  @ApiProperty({ required: false, description: 'Tiền nước đúng tính lại (biểu giá kỳ gốc)' })
  correct_amount_vnd?: number;
  @ApiProperty({ required: false, description: 'Tổng phải thu đã ghi (gồm điều chỉnh trước)' })
  recorded_vnd?: number;
  @ApiProperty() delta_vnd!: number;
  @ApiProperty({ required: false }) adjustment_id?: string;
  @ApiProperty({ required: false }) booking_period_id?: string;
  @ApiProperty({ required: false }) credit_in_vnd?: number;
  @ApiProperty({ required: false, type: [String] }) ledger_entry_ids?: string[];
}

export class CorrectionApprovalDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['approved'] }) status!: 'approved';
  @ApiProperty() reading_id!: string;
  @ApiProperty() corrected_value_m3_x1000!: number;
  @ApiProperty({ type: [CorrectionPeriodResultDto] }) periods!: CorrectionPeriodResultDto[];
}
