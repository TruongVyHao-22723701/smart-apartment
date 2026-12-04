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
import { DEFAULT_LIMIT, ID, MAX_LIMIT } from './pay.common';
import { MAX_AMOUNT_VND } from './payment.dto';

const toInt = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() !== '' ? Number(value) : value;

const PROVIDERS = ['mock', 'sepay_sandbox', 'sepay_live'] as const;
export const INTENT_STATUSES = [
  'pending',
  'awaiting_confirmation',
  'paid',
  'expired',
  'superseded',
] as const;
export const EVENT_STATUSES = [
  'received',
  'matched',
  'exception',
  'resolved',
  'dismissed',
] as const;
export const EXCEPTION_REASONS = [
  'NO_CODE',
  'UNKNOWN_CODE',
  'DUPLICATE',
  'EXPIRED',
  'SUPERSEDED',
  'UNDERPAID',
  'OVERPAID',
  'BALANCE_CHANGED',
  'NO_PERIOD',
  'NO_SYSTEM_ACCOUNT',
  'PROVIDER_MISMATCH',
  'MATCH_FAILED',
] as const;

export class CreatePaymentIntentDto {
  @ApiProperty({ description: 'Kỳ của thông báo phí cần nộp' })
  @Matches(ID)
  period_id!: string;
}

export class PaymentIntentDto {
  @ApiProperty() id!: string;
  @ApiProperty() unit_id!: string;
  @ApiProperty() period_id!: string;
  @ApiProperty({ description: 'Gồm khoản của kỳ này và các khoản đến hạn trước đó (trả cũ trước)' })
  amount_vnd!: number;
  @ApiProperty({ description: 'Nội dung chuyển khoản bắt buộc' }) code!: string;
  @ApiProperty({ enum: INTENT_STATUSES }) status!: (typeof INTENT_STATUSES)[number];
  @ApiProperty({ enum: PROVIDERS }) provider!: (typeof PROVIDERS)[number];
  @ApiProperty({ description: 'Chế độ thanh toán thật (demo, D-166)' }) live!: boolean;
  @ApiProperty() expires_at!: string;
  @ApiProperty() bank_name!: string;
  @ApiProperty() bank_bin!: string;
  @ApiProperty() account_number!: string;
  @ApiProperty() account_name!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Chuỗi VietQR (EMVCo); null khi đã xong/hết hạn',
  })
  qr_payload!: string | null;
  @ApiProperty({ type: String, nullable: true }) receipt_txn_id!: string | null;
  @ApiProperty({ type: String, nullable: true }) receipt_no!: string | null;
  @ApiProperty() simulation_allowed!: boolean;
}

export class GatewayStatusDto {
  @ApiProperty({ enum: PROVIDERS }) provider!: (typeof PROVIDERS)[number];
  @ApiProperty() live_enabled!: boolean;
  @ApiProperty() qr_enabled!: boolean;
  @ApiProperty() live_cap_vnd!: number;
  @ApiProperty() simulation_allowed!: boolean;
  @ApiProperty({ type: [String], enum: ['api_key', 'hmac'] }) webhook_auth!: ('api_key' | 'hmac')[];
  @ApiProperty() bank_name!: string;
  @ApiProperty({ description: '4 số cuối tài khoản nhận' }) account_tail!: string;
  @ApiProperty() code_prefix!: string;
}

export class SetLiveDto {
  @ApiProperty() @IsBoolean() enabled!: boolean;
  @ApiProperty() @IsString() @MaxLength(500) reason!: string;
}

export class SimulateTransferDto {
  @ApiProperty({
    required: false,
    description: 'Mã chuyển khoản (bỏ trống để thử giao dịch không mã)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  code?: string;

  @ApiProperty({ required: false, description: 'Nội dung chuyển khoản tự do' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  content?: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT_VND)
  amount_vnd!: number;
}

export class SimulateResultDto {
  @ApiProperty() event_id!: string;
}

export class ListExceptionsQuery {
  @ApiProperty({ required: false, enum: [...EVENT_STATUSES, 'all'], default: 'exception' })
  @IsOptional()
  @IsIn([...EVENT_STATUSES, 'all'])
  status?: string;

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

export class PaymentExceptionDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: PROVIDERS }) provider!: (typeof PROVIDERS)[number];
  @ApiProperty() amount_vnd!: number;
  @ApiProperty({ type: String, nullable: true }) code!: string | null;
  @ApiProperty({ type: String, nullable: true }) reference_code!: string | null;
  @ApiProperty({ type: String, nullable: true }) transaction_date!: string | null;
  @ApiProperty({ enum: EVENT_STATUSES }) status!: (typeof EVENT_STATUSES)[number];
  @ApiProperty({ enum: EXCEPTION_REASONS, nullable: true })
  reason!: (typeof EXCEPTION_REASONS)[number] | null;
  @ApiProperty({ type: String, nullable: true }) building_id!: string | null;
  @ApiProperty({ type: String, nullable: true }) intent_unit_id!: string | null;
  @ApiProperty({ type: Number, nullable: true }) intent_amount_vnd!: number | null;
  @ApiProperty({ type: String, nullable: true }) receipt_no!: string | null;
  @ApiProperty({ type: String, nullable: true }) txn_unit_id!: string | null;
  @ApiProperty() received_at!: string;
  @ApiProperty({ type: String, nullable: true }) resolve_note!: string | null;
  @ApiProperty({ type: String, nullable: true }) resolved_at!: string | null;
}

export class PaymentExceptionListDto {
  @ApiProperty({ type: [PaymentExceptionDto] }) items!: PaymentExceptionDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}

export class ResolveExceptionDto {
  @ApiProperty({ enum: ['record', 'dismiss'] })
  @IsIn(['record', 'dismiss'])
  action!: 'record' | 'dismiss';

  @ApiProperty({ required: false, description: 'Căn được ghi thu (bắt buộc khi action = record)' })
  @IsOptional()
  @Matches(ID)
  unit_id?: string;

  @ApiProperty()
  @IsString()
  @MaxLength(500)
  reason!: string;
}

export class WebhookAckDto {
  @ApiProperty() success!: boolean;
}
