import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { DEFAULT_LIMIT, ID, MAX_LIMIT } from './pay.common';

const toInt = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() !== '' ? Number(value) : value;

// ------------------------------------------------------------------ receivables (FR-RES-07, FR-PAY-10)
export const RECEIVABLE_STATUSES = ['open', 'all'] as const;

export class ListReceivablesQuery {
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) unit_id?: string;
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) building_id?: string;
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) period_id?: string;

  @ApiProperty({ required: false, enum: RECEIVABLE_STATUSES, default: 'open' })
  @IsOptional()
  @IsIn(RECEIVABLE_STATUSES)
  status?: (typeof RECEIVABLE_STATUSES)[number];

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

export class ReceivableDto {
  @ApiProperty() id!: string;
  @ApiProperty() unit_id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty() period_id!: string;
  @ApiProperty() fee_type_id!: string;
  @ApiProperty() fee_type_code!: string;
  @ApiProperty() fee_type_name!: string;
  @ApiProperty() due_date!: string;
  @ApiProperty({ description: 'Số phải thu ban đầu' }) original_vnd!: number;
  @ApiProperty({ description: 'Số còn nợ = tổng các dòng sổ cái (INV-4)' }) balance_vnd!: number;
  @ApiProperty({ description: 'Còn nợ và đã quá hạn tại ngày hiện tại' }) overdue!: boolean;
}

export class ReceivableListDto {
  @ApiProperty({ type: [ReceivableDto] }) items!: ReceivableDto[];
  @ApiProperty({ nullable: true, type: String }) next_cursor!: string | null;
}

export class UnitCreditDto {
  @ApiProperty() unit_id!: string;
  @ApiProperty({ description: 'Tổng còn nợ của căn' }) receivable_vnd!: number;
  @ApiProperty({ description: 'Dư có hiện có của căn' }) credit_vnd!: number;
  @ApiProperty({ description: 'Phần còn nợ đã quá hạn' }) overdue_vnd!: number;
  @ApiProperty({
    required: false,
    description:
      'Chỉ cho cư dân (LC-05, D-178): tổng nợ còn của căn ở các kỳ ngoài thời gian người này ở. Chỉ một con số, không chi tiết, không danh tính hộ trước. Tiền trả vẫn phân bổ nợ cũ trước (FR-PAY-02)',
  })
  prior_vnd?: number;
}

// ------------------------------------------------------------------ receipts of a unit (AF-022, PROPOSAL)
export class ListUnitReceiptsQuery {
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

export class UnitReceiptAllocationDto {
  @ApiProperty() receivable_id!: string;
  @ApiProperty() amount_vnd!: number;
}

/** What a resident sees of a receipt of the unit: no payer name, no staff member (D-022, PII). */
export class UnitReceiptDto {
  @ApiProperty() id!: string;
  @ApiProperty() receipt_no!: string;
  @ApiProperty() amount_vnd!: number;
  @ApiProperty() method!: string;
  @ApiProperty() received_date!: string;
  @ApiProperty({ type: [UnitReceiptAllocationDto] }) allocations!: UnitReceiptAllocationDto[];
  @ApiProperty() credit_in_vnd!: number;
}

export class UnitReceiptListDto {
  @ApiProperty({ type: [UnitReceiptDto] }) items!: UnitReceiptDto[];
  @ApiProperty({ nullable: true, type: String }) next_cursor!: string | null;
}

// ------------------------------------------------------------------ debt aging report (FR-PAY-10, FR-AUD-03)
export const AGING_GROUPS = ['tower', 'period', 'apartment'] as const;
export const AGING_BUCKETS = ['current', 'd1_30', 'd31_60', 'd61_90', 'd90_plus'] as const;

export class DebtAgingQuery {
  @ApiProperty({ required: false, enum: AGING_GROUPS, default: 'tower' })
  @IsOptional()
  @IsIn(AGING_GROUPS)
  group_by?: (typeof AGING_GROUPS)[number];

  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) building_id?: string;
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) period_id?: string;

  @ApiProperty({
    required: false,
    default: DEFAULT_LIMIT,
    description: 'Chỉ áp dụng cho group_by=apartment',
  })
  @IsOptional()
  @Transform(toInt)
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit?: number;

  @ApiProperty({ required: false, description: 'Chỉ áp dụng cho group_by=apartment' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;
}

export class AgingBucketsDto {
  @ApiProperty({ description: 'Chưa đến hạn' }) current!: number;
  @ApiProperty({ description: 'Quá hạn 1–30 ngày' }) d1_30!: number;
  @ApiProperty({ description: 'Quá hạn 31–60 ngày' }) d31_60!: number;
  @ApiProperty({ description: 'Quá hạn 61–90 ngày' }) d61_90!: number;
  @ApiProperty({ description: 'Quá hạn trên 90 ngày' }) d90_plus!: number;
}

export class DebtAgingRowDto {
  @ApiProperty({ description: 'Id tòa, kỳ hoặc căn tùy group_by' }) key!: string;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Mã căn khi group_by=apartment; còn lại null',
  })
  label!: string | null;
  @ApiProperty({ type: AgingBucketsDto }) buckets!: AgingBucketsDto;
  @ApiProperty({ description: 'Tổng còn nợ của dòng' }) total_vnd!: number;
}

export class DebtAgingDto {
  @ApiProperty() as_of!: string;
  @ApiProperty({ enum: AGING_GROUPS }) group_by!: string;
  @ApiProperty({ type: [DebtAgingRowDto] }) rows!: DebtAgingRowDto[];
  @ApiProperty({
    type: AgingBucketsDto,
    description: 'Tổng theo nhóm tuổi trên toàn bộ tập đã lọc, không chỉ trang đang trả',
  })
  totals!: AgingBucketsDto;
  @ApiProperty({
    description: 'Tổng còn nợ trên toàn bộ tập đã lọc tại thời điểm gọi, không chỉ trang đang trả',
  })
  total_vnd!: number;
  @ApiProperty({ nullable: true, type: String }) next_cursor!: string | null;
}

// ------------------------------------------------------------------ debt reminders (FR-PAY-09)
export class RunDebtRemindersDto {
  @ApiProperty({
    required: false,
    description: 'Chỉ chạy cho một tòa; thiếu = mọi tòa trong phạm vi',
  })
  @IsOptional()
  @Matches(ID)
  building_id?: string;
}

export class DebtReminderRunDto {
  @ApiProperty() as_of!: string;
  @ApiProperty({ description: 'Số căn đã được nhắc lần này' }) reminded!: number;
  @ApiProperty({ description: 'Số căn quá hạn nhưng chưa tới mốc nhắc mới' }) skipped!: number;
  @ApiProperty({ type: [Number], description: 'Các mốc ngày đang áp dụng' }) stages!: number[];
}

// ------------------------------------------------------------------ debt history of a unit (FR-RES-07)
export class UnitDebtResidencyDto {
  @ApiProperty() id!: string;
  @ApiProperty() type!: string;
  @ApiProperty() status!: string;
  @ApiProperty() valid_from!: string;
  @ApiProperty({ nullable: true, type: String }) valid_to!: string | null;
}

export class UnitDebtPeriodDto {
  @ApiProperty() period_id!: string;
  @ApiProperty({ description: 'Hạn nộp sớm nhất trong các khoản của kỳ' }) first_due_date!: string;
  @ApiProperty() original_vnd!: number;
  @ApiProperty({ description: 'Số còn nợ của kỳ = tổng các dòng sổ cái (INV-4)' })
  balance_vnd!: number;
  @ApiProperty({
    type: [String],
    description: 'Quan hệ cư trú có hiệu lực vào ngày first_due_date (PROPOSAL); nợ vẫn thuộc căn',
  })
  residency_ids!: string[];
}

export class UnitDebtHistoryDto {
  @ApiProperty() unit_id!: string;
  @ApiProperty({ type: [UnitDebtResidencyDto] }) residencies!: UnitDebtResidencyDto[];
  @ApiProperty({ type: [UnitDebtPeriodDto] }) periods!: UnitDebtPeriodDto[];
}
