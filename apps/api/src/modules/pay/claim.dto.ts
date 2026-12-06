import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { DATE, DEFAULT_LIMIT, ID, MAX_LIMIT } from './pay.common';
import { MAX_AMOUNT_VND } from './payment.dto';

const toInt = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export const CLAIM_STATUSES = ['submitted', 'confirmed', 'rejected', 'withdrawn'] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

/** P0-5: what the resident reports after a bank transfer (the proof is an `evidence` upload, POST /files). */
export class SubmitClaimDto {
  @ApiProperty({ minimum: 1, maximum: MAX_AMOUNT_VND })
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT_VND)
  amount_vnd!: number;

  @ApiProperty({
    example: '2026-12-05',
    description: 'Ngày chuyển khoản (không ở tương lai, tối đa 90 ngày trước)',
  })
  @Matches(DATE)
  transferred_on!: string;

  @ApiProperty({ description: 'Tệp minh chứng đã tải lên với purpose = evidence' })
  @Matches(ID)
  evidence_file_id!: string;

  @ApiProperty({
    required: false,
    description: 'Yêu cầu chuyển khoản VietQR của căn (nếu chuyển theo mã QR)',
  })
  @IsOptional()
  @Matches(ID)
  intent_id?: string;

  @ApiProperty({ required: false, maxLength: 100, description: 'Mã giao dịch ngân hàng' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  bank_reference?: string;

  @ApiProperty({ required: false, maxLength: 500 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  note?: string;
}

/**
 * The accountant's confirmation. Each field defaults to what the resident reported; the accountant changes it to
 * what the bank statement shows (the amount actually received, the bank's reference).
 */
export class ConfirmClaimDto {
  @ApiProperty({ required: false, minimum: 1, maximum: MAX_AMOUNT_VND })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT_VND)
  amount_vnd?: number;

  @ApiProperty({ required: false, example: '2026-12-05' })
  @IsOptional()
  @Matches(DATE)
  received_date?: string;

  @ApiProperty({ required: false, maxLength: 100 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  reference_no?: string;

  @ApiProperty({ required: false, maxLength: 500 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  note?: string;

  @ApiProperty({ required: false, description: 'Ghi dù có cảnh báo trùng (FR-PAY-06)' })
  @IsOptional()
  @IsBoolean()
  confirm_duplicate?: boolean;

  @ApiProperty({ required: false, maxLength: 500 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  duplicate_reason?: string;
}

export class RejectClaimDto {
  @ApiProperty({ minLength: 1, maxLength: 500 })
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reason!: string;
}

export class ListClaimsQuery {
  @ApiProperty({ required: false, enum: [...CLAIM_STATUSES, 'all'], default: 'submitted' })
  @IsOptional()
  @IsIn([...CLAIM_STATUSES, 'all'])
  status?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  building_id?: string;

  @ApiProperty({ required: false, description: 'Mã căn (không phân biệt hoa thường)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(30)
  unit_code?: string;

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

export class PaymentClaimDto {
  @ApiProperty() id!: string;
  @ApiProperty() unit_id!: string;
  @ApiProperty() unit_code!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty({ type: String, nullable: true }) intent_id!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Mã chuyển khoản QR (nếu có)' })
  intent_code!: string | null;
  @ApiProperty({
    type: Boolean,
    description: 'Mã QR này đã được ghi thu tự động (không xác nhận lần nữa)',
  })
  intent_paid!: boolean;
  @ApiProperty() amount_vnd!: number;
  @ApiProperty() transferred_on!: string;
  @ApiProperty({ type: String, nullable: true }) bank_reference!: string | null;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
  @ApiProperty() evidence_file_id!: string;
  @ApiProperty({ enum: CLAIM_STATUSES }) status!: ClaimStatus;
  @ApiProperty({ type: String, nullable: true }) decision_note!: string | null;
  @ApiProperty({ type: String, nullable: true }) decided_at!: string | null;
  @ApiProperty({ type: String, nullable: true }) txn_id!: string | null;
  @ApiProperty({ type: String, nullable: true }) receipt_no!: string | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Số tiền đã ghi thu (có thể khác số cư dân báo)',
  })
  receipt_amount_vnd!: number | null;
  @ApiProperty() created_at!: string;
}

export class PaymentClaimListDto {
  @ApiProperty({ type: [PaymentClaimDto] }) items!: PaymentClaimDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
  @ApiProperty({ description: 'Số báo chuyển khoản đang chờ trong phạm vi người xem' })
  submitted_total!: number;
}
