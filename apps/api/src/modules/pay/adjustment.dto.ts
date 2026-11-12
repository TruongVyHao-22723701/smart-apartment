import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { DEFAULT_LIMIT, ID, MAX_LIMIT } from './pay.common';
import { MAX_AMOUNT_VND } from './payment.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const toInt = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() !== '' ? Number(value) : value;

/** DBML Enum adjustment_kind (api §9.4, AF-010). */
export const ADJUSTMENT_KINDS = [
  'adjust_notice',
  'reverse_payment',
  'move_payment',
  'negative_to_credit',
  'refund',
] as const;
export type AdjustmentKind = (typeof ADJUSTMENT_KINDS)[number];

/** What a client sees: `pending_bqt` = step 1 approved, waiting for the BQT step (seq-04). */
export const ADJUSTMENT_VIEW_STATUSES = [
  'pending',
  'pending_bqt',
  'approved',
  'rejected',
  'cancelled',
] as const;

export const MAX_REASON = 1000;

/**
 * api-contract §9.4. `reason` and `evidence_file_id` are checked by the service so a missing one answers 422
 * (REASON_REQUIRED / EVIDENCE_REQUIRED) as the contract says, not 400.
 */
export class CreateAdjustmentDto {
  @ApiProperty({ enum: ADJUSTMENT_KINDS })
  @IsIn(ADJUSTMENT_KINDS)
  kind!: AdjustmentKind;

  @ApiProperty({ required: false, description: 'Căn (phải khớp căn của thông báo/giao dịch)' })
  @IsOptional()
  @Matches(ID)
  unit_id?: string;

  @ApiProperty({ required: false, description: 'adjust_notice: thông báo phí đã phát hành' })
  @IsOptional()
  @Matches(ID)
  target_notice_id?: string;

  @ApiProperty({
    required: false,
    description:
      'adjust_notice: khoản phải thu (dòng của thông báo) nhận điều chỉnh; bỏ trống khi thông báo chỉ có một dòng (D-127)',
  })
  @IsOptional()
  @Matches(ID)
  target_receivable_id?: string;

  @ApiProperty({
    required: false,
    description:
      'reverse_payment / move_payment: giao dịch thu gốc (move_payment: unit_id = căn đúng, cùng tòa)',
  })
  @IsOptional()
  @Matches(ID)
  target_txn_id?: string;

  @ApiProperty({
    required: false,
    description: 'adjust_notice: số có dấu, + tăng nợ, − giảm nợ (≠ 0)',
  })
  @IsOptional()
  @IsInt()
  @Min(-MAX_AMOUNT_VND)
  @Max(MAX_AMOUNT_VND)
  amount_vnd?: number;

  @ApiProperty({ required: false, maxLength: MAX_REASON })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(MAX_REASON)
  reason?: string;

  @ApiProperty({
    required: false,
    description: 'Tệp chứng cứ (purpose=evidence) của chính người gọi',
  })
  @IsOptional()
  @Matches(ID)
  evidence_file_id?: string;
}

/** api §9.4a: refund from Dư có (AF-010); `reason`/`evidence_file_id` checked by the service (422). */
export class CreateRefundDto {
  @ApiProperty({ description: 'Số hoàn (VND, > 0), không vượt Dư có trừ hoàn đang chờ' })
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT_VND)
  amount_vnd!: number;

  @ApiProperty({ required: false, maxLength: MAX_REASON })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(MAX_REASON)
  reason?: string;

  @ApiProperty({ required: false, description: 'Chứng từ chi (purpose=evidence) của người gọi' })
  @IsOptional()
  @Matches(ID)
  evidence_file_id?: string;

  @ApiProperty({ required: false, description: 'Giao dịch thu liên quan (tham khảo, cùng căn)' })
  @IsOptional()
  @Matches(ID)
  target_txn_id?: string;
}

export class RejectAdjustmentDto {
  @ApiProperty({ required: false, maxLength: 500 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ListAdjustmentsQuery {
  @ApiProperty({ required: false, enum: [...ADJUSTMENT_VIEW_STATUSES, 'all'], default: 'all' })
  @IsOptional()
  @IsIn([...ADJUSTMENT_VIEW_STATUSES, 'all'])
  status?: (typeof ADJUSTMENT_VIEW_STATUSES)[number] | 'all';

  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  building_id?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  unit_id?: string;

  @ApiProperty({ required: false, default: DEFAULT_LIMIT })
  @IsOptional()
  @Transform(toInt)
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;
}

export class AdjustmentDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ADJUSTMENT_KINDS }) kind!: string;
  @ApiProperty({ enum: ADJUSTMENT_VIEW_STATUSES }) status!: string;
  @ApiProperty() unit_id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty({ nullable: true, type: String }) target_notice_id!: string | null;
  @ApiProperty({ nullable: true, type: String }) target_receivable_id!: string | null;
  @ApiProperty({ nullable: true, type: String }) target_txn_id!: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Kỳ gốc' })
  origin_period_id!: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Kỳ ghi sổ (FR-PAY-14)' })
  booking_period_id!: string | null;
  @ApiProperty({ nullable: true, type: Number }) amount_vnd!: number | null;
  @ApiProperty() reason!: string;
  @ApiProperty() evidence_file_id!: string;
  @ApiProperty() requested_by!: string;
  @ApiProperty() created_at!: string;
  @ApiProperty({ type: [String], description: 'Bút toán sinh khi duyệt cuối' })
  ledger_entry_ids!: string[];
  @ApiProperty({
    type: [String],
    description:
      'Giao dịch sinh khi duyệt cuối (đảo, thu lại đúng căn, hoàn tiền); liên kết FR-PAY-15',
  })
  payment_txn_ids!: string[];
  @ApiProperty({ description: 'Phần công nợ âm chuyển thành Dư có (FR-PAY-17)' })
  credit_in_vnd!: number;
}

export class AdjustmentListDto {
  @ApiProperty({ type: [AdjustmentDto] }) items!: AdjustmentDto[];
  @ApiProperty({ nullable: true, type: String }) next_cursor!: string | null;
}
