import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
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
import { DATE, DEFAULT_LIMIT, ID, MAX_LIMIT, PAYMENT_METHODS } from './pay.common';
import { MAX_AMOUNT_VND } from './payment.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const toInt = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() !== '' ? Number(value) : value;

export const QUEUE_STATUSES = ['unidentified', 'assigned', 'recorded', 'all'] as const;
export const MAX_STATEMENT_LINES = 500;

// ------------------------------------------------------------------ queue and assignment (FR-PAY-04)
export class ListPaymentsQuery {
  @ApiProperty({ required: false, enum: QUEUE_STATUSES, default: 'all' })
  @IsOptional()
  @IsIn(QUEUE_STATUSES)
  status?: (typeof QUEUE_STATUSES)[number];

  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  building_id?: string;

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

export class PaymentListItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() receipt_no!: string;
  @ApiProperty({ enum: ['recorded', 'unidentified', 'assigned'] }) status!: string;
  @ApiProperty({ nullable: true, type: String }) unit_id!: string | null;
  @ApiProperty() building_id!: string;
  @ApiProperty() amount_vnd!: number;
  @ApiProperty({ enum: PAYMENT_METHODS }) method!: string;
  @ApiProperty() reference_no!: string;
  @ApiProperty() received_date!: string;
  @ApiProperty({ nullable: true, type: String }) payer_name!: string | null;
  @ApiProperty() recorded_at!: string;
}

export class PaymentListDto {
  @ApiProperty({ type: [PaymentListItemDto] }) items!: PaymentListItemDto[];
  @ApiProperty({ nullable: true, type: String }) next_cursor!: string | null;
}

export class AssignPaymentDto {
  @ApiProperty() @Matches(ID) unit_id!: string;

  @ApiProperty({ description: 'Lý do gán, bắt buộc' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;

  @ApiProperty({ description: 'Bằng chứng đã tải lên (purpose=evidence), bắt buộc (FR-PAY-04)' })
  @Matches(ID)
  evidence_file_id!: string;
}

// ------------------------------------------------------------------ statement import (FR-PAY-07)
export class StatementLineInputDto {
  @ApiProperty({ example: '2026-11-05' }) @Matches(DATE) line_date!: string;

  @ApiProperty({ example: 1_200_000, description: 'Số tiền vào (VND > 0)' })
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT_VND)
  amount_vnd!: number;

  @ApiProperty({ required: false, description: 'Nội dung chuyển khoản (có thể chứa tên: PII)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  description?: string;
}

export class ImportStatementDto {
  @ApiProperty() @Matches(ID) building_id!: string;

  @ApiProperty({ description: 'Tệp sao kê đã tải lên (purpose=statement)' })
  @Matches(ID)
  file_id!: string;

  @ApiProperty({
    type: [StatementLineInputDto],
    description: 'Các dòng của tệp mẫu, do người dùng nhập/dán (adapter ngân hàng mô phỏng)',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_STATEMENT_LINES)
  @ValidateNested({ each: true })
  @Type(() => StatementLineInputDto)
  lines!: StatementLineInputDto[];
}

export class StatementLineDto {
  @ApiProperty() id!: string;
  @ApiProperty() import_id!: string;
  @ApiProperty() line_date!: string;
  @ApiProperty() amount_vnd!: number;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty({ nullable: true, type: String }) suggested_unit_id!: string | null;
  @ApiProperty({ enum: ['unmatched', 'suggested', 'confirmed', 'ignored'] }) status!: string;
  @ApiProperty({ nullable: true, type: String }) confirmed_txn_id!: string | null;
}

export class StatementImportDto {
  @ApiProperty() id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty() file_id!: string;
  @ApiProperty() imported_at!: string;
  @ApiProperty({ type: [StatementLineDto] }) lines!: StatementLineDto[];
}

export class ConfirmStatementLineDto {
  @ApiProperty({
    required: false,
    description: 'Căn người xác nhận chọn; thiếu ⇒ dùng căn gợi ý, không có ⇒ chưa định danh',
  })
  @IsOptional()
  @Matches(ID)
  unit_id?: string;

  @ApiProperty({ required: false, description: 'Chứng từ; mặc định SK-<import>-<dòng>' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  reference_no?: string;

  @ApiProperty({ required: false, enum: PAYMENT_METHODS, default: 'bank_transfer' })
  @IsOptional()
  @IsIn(PAYMENT_METHODS)
  method?: (typeof PAYMENT_METHODS)[number];

  @ApiProperty({ required: false }) @IsOptional() @IsBoolean() confirm_duplicate?: boolean;

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  duplicate_reason?: string;
}
