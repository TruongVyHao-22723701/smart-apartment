import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';
import { ID } from './ops.common';

export const REPORT_NAMES = [
  'debt-aging-summary',
  'overdue-tickets',
  'overdue-maintenance',
  'meter-anomalies',
  'water-loss',
  'qr-scans',
] as const;
export type ReportName = (typeof REPORT_NAMES)[number];

export class ReportQuery {
  @ApiProperty({ required: false, description: 'Chỉ một tòa trong phạm vi được xem' })
  @IsOptional()
  @Matches(ID)
  building_id?: string;
}

export class ReportDto {
  @ApiProperty({ enum: REPORT_NAMES }) name!: ReportName;
  @ApiProperty({ description: 'Ngày nghiệp vụ (giờ Việt Nam) của số liệu, YYYY-MM-DD' })
  as_of!: string;
  @ApiProperty({
    enum: ['full', 'summary'],
    description: 'summary: vai chỉ được xem tổng hợp (BQT), không chia theo kỳ/nhóm chi tiết',
  })
  detail!: 'full' | 'summary';
  @ApiProperty({ type: [String] }) columns!: string[];
  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
    description:
      'Mỗi dòng: khóa theo columns; giá trị là số hoặc chuỗi (mã, không dữ liệu cá nhân)',
  })
  rows!: Record<string, string | number>[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'number' } })
  totals!: Record<string, number>;
}
