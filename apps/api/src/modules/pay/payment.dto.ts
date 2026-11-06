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
import { DATE, ID, PAYMENT_METHODS } from './pay.common';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Largest receipt the API accepts: 1 000 000 000 000 VND (JSON numbers stay exact far above it). */
export const MAX_AMOUNT_VND = 1_000_000_000_000;

/** api-contract §9.1. `reference_no` is checked by the service so a blank one answers 422 REFERENCE_REQUIRED. */
export class RecordPaymentDto {
  @ApiProperty({
    required: false,
    description:
      'Căn thu tiền; thiếu ⇒ giao dịch chưa định danh (FR-PAY-04), khi đó cần building_id',
  })
  @IsOptional()
  @Matches(ID)
  unit_id?: string;

  @ApiProperty({
    required: false,
    description: 'Tòa, bắt buộc khi không có unit_id (hàng chờ chưa định danh theo tòa)',
  })
  @IsOptional()
  @Matches(ID)
  building_id?: string;

  @ApiProperty({ example: 1_000_000, description: 'Số nguyên VND > 0' })
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT_VND)
  amount_vnd!: number;

  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsIn(PAYMENT_METHODS)
  method!: (typeof PAYMENT_METHODS)[number];

  @ApiProperty({ required: false, description: 'Chứng từ/tham chiếu, bắt buộc (FR-PAY-01)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  reference_no?: string;

  @ApiProperty({ example: '2026-11-06', description: 'Ngày nhận tiền, không ở tương lai' })
  @Matches(DATE)
  received_date!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  payer_name?: string;

  @ApiProperty({
    required: false,
    description: 'Xác nhận ghi dù cảnh báo trùng (FR-PAY-06), kèm lý do',
  })
  @IsOptional()
  @IsBoolean()
  confirm_duplicate?: boolean;

  @ApiProperty({
    required: false,
    description: 'Lý do ghi dù trùng; bắt buộc khi confirm_duplicate',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  duplicate_reason?: string;
}

export class PaymentAllocationDto {
  @ApiProperty() receivable_id!: string;
  @ApiProperty() amount_vnd!: number;
}

export class PaymentDto {
  @ApiProperty() id!: string;
  @ApiProperty() receipt_no!: string;
  @ApiProperty({ enum: ['recorded', 'unidentified', 'assigned'] })
  status!: 'recorded' | 'unidentified' | 'assigned';
  @ApiProperty({ nullable: true, type: String }) unit_id!: string | null;
  @ApiProperty() building_id!: string;
  @ApiProperty() amount_vnd!: number;
  @ApiProperty({ enum: PAYMENT_METHODS }) method!: string;
  @ApiProperty() reference_no!: string;
  @ApiProperty() received_date!: string;
  @ApiProperty({ nullable: true, type: String }) payer_name!: string | null;
  @ApiProperty({ type: [PaymentAllocationDto] }) allocations!: PaymentAllocationDto[];
  @ApiProperty({ description: 'Phần không gạch khoản nào, thành Dư có' }) credit_in_vnd!: number;
  @ApiProperty({ description: 'Tổng còn nợ của căn sau khi ghi (0 khi chưa định danh)' })
  unit_balance_vnd!: number;
  @ApiProperty({ description: 'Dư có của căn sau khi ghi (0 khi chưa định danh)' })
  unit_credit_vnd!: number;
  @ApiProperty() recorded_at!: string;
}

export class ReceiptDto extends PaymentDto {
  @ApiProperty() recorded_by!: string;
}
