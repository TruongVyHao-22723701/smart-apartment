import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { DEFAULT_LIMIT, ID, MAX_LIMIT } from './pay.common';

const toInt = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() !== '' ? Number(value) : value;

export const PAYER_LINK_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'] as const;
export const PAYER_LINK_DECISIONS = ['approved', 'rejected'] as const;
export const MAX_DECISION_REASON = 500;

/** api §8.6 (FR-RES-16): KT/TQ propose "this person paid this receipt", with a document. */
export class CreatePayerLinkDto {
  @ApiProperty({ description: 'Người nộp đề nghị liên kết (person.id)' })
  @Matches(ID)
  person_id!: string;

  @ApiProperty({ description: 'Chứng từ (tệp đã tải lên, mục đích evidence)' })
  @Matches(ID)
  evidence_file_id!: string;
}

export class VerifyPayerLinkDto {
  @ApiProperty({ enum: PAYER_LINK_DECISIONS })
  @IsIn(PAYER_LINK_DECISIONS)
  decision!: 'approved' | 'rejected';

  @ApiProperty({
    required: false,
    description: 'Bắt buộc khi từ chối; không chứa dữ liệu cá nhân (D-022)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_DECISION_REASON)
  reason?: string;
}

export class ListPayerLinksQuery {
  @ApiProperty({ required: false, enum: PAYER_LINK_STATUSES })
  @IsOptional()
  @IsIn(PAYER_LINK_STATUSES)
  status?: (typeof PAYER_LINK_STATUSES)[number];

  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  building_id?: string;

  @ApiProperty({ required: false, description: 'Lọc theo giao dịch' })
  @IsOptional()
  @Matches(ID)
  txn_id?: string;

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

export class PayerLinkDto {
  @ApiProperty() id!: string;
  @ApiProperty() txn_id!: string;
  @ApiProperty() receipt_no!: string;
  @ApiProperty() amount_vnd!: number;
  @ApiProperty() received_date!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty({ nullable: true, type: String }) unit_id!: string | null;
  @ApiProperty() person_id!: string;
  @ApiProperty() evidence_file_id!: string;
  @ApiProperty() method!: string;
  @ApiProperty({ enum: PAYER_LINK_STATUSES }) status!: string;
  @ApiProperty() requested_by!: string;
  @ApiProperty() created_at!: string;
  @ApiProperty({ nullable: true, type: String }) decided_by!: string | null;
  @ApiProperty({ nullable: true, type: String }) decided_at!: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Lý do từ chối' })
  decision_reason!: string | null;
}

export class PayerLinkListDto {
  @ApiProperty({ type: [PayerLinkDto] }) items!: PayerLinkDto[];
  @ApiProperty({ nullable: true, type: String }) next_cursor!: string | null;
}
