import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsOptional, Matches } from 'class-validator';
import { CONCLUSIONS, RULE_CODES } from './anomaly.common';

const ID = /^\d{1,18}$/;

export class ListFlagsQuery {
  @ApiProperty({ required: false, description: 'Một tòa trong phạm vi được xem' })
  @IsOptional()
  @Matches(ID)
  building_id?: string;

  @ApiProperty({ required: false, enum: ['open', 'closed'] })
  @IsOptional()
  @IsIn(['open', 'closed'])
  status?: 'open' | 'closed';
}

export class CloseFlagDto {
  @ApiProperty({
    enum: CONCLUSIONS,
    description: 'Kết luận của kỹ thuật: đúng / sai / không rõ (BR-773)',
  })
  @IsIn(CONCLUSIONS)
  conclusion!: (typeof CONCLUSIONS)[number];
}

export class RunA3Dto {
  @ApiProperty({
    required: false,
    description: 'Mã kỳ YYYY-MM đã khóa chỉ số; mặc định kỳ khóa mới nhất',
  })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  period_code?: string;

  @ApiProperty({ required: false, description: 'Một tòa; mặc định mọi tòa có đồng hồ' })
  @IsOptional()
  @Matches(ID)
  building_id?: string;
}

export class AnomalyFlagDto {
  @ApiProperty() id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'null = cờ cấp tòa; vai tổng hợp (BQT) luôn null',
  })
  unit_id!: string | null;
  @ApiProperty({ nullable: true, type: String }) reading_id!: string | null;
  @ApiProperty({ enum: RULE_CODES }) rule_code!: string;
  @ApiProperty({ description: 'Luôn là "cần kiểm tra", không phải kết luận rò rỉ' })
  label!: string;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Ngưỡng và số liệu tại thời điểm chạy (không dữ liệu cá nhân)',
  })
  params_snapshot!: Record<string, unknown>;
  @ApiProperty({ enum: ['real', 'synthetic', 'simulated'] }) data_origin!: string;
  @ApiProperty({ enum: ['open', 'closed'] }) status!: string;
  @ApiProperty({ nullable: true, enum: [...CONCLUSIONS, null] }) conclusion!: string | null;
  @ApiProperty({ nullable: true, type: String }) closed_at!: string | null;
  @ApiProperty() created_at!: string;
}

export class FlagListDto {
  @ApiProperty({
    enum: ['full', 'summary'],
    description: 'summary: vai tổng hợp (BQT), không có căn hộ hay chỉ số',
  })
  detail!: 'full' | 'summary';
  @ApiProperty({ type: [AnomalyFlagDto] }) items!: AnomalyFlagDto[];
}

export class RunA3ResultDto {
  @ApiProperty({
    enum: ['done', 'skipped'],
    description: 'skipped: cờ tính năng A3 đang tắt, không chạy gì',
  })
  status!: 'done' | 'skipped';
  @ApiProperty({ required: false }) period_code?: string;
  @ApiProperty({ description: 'Số căn được xét' }) units_checked!: number;
  @ApiProperty({
    description:
      'Số căn bị bỏ qua vì thiếu lịch sử hoặc kỳ ngoại lệ (không tính, không cảnh báo giả)',
  })
  units_skipped!: number;
  @ApiProperty({ description: 'Cờ mới (cờ đã có không bị tạo lại)' }) flags_created!: number;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'number' } }) by_rule!: Record<
    string,
    number
  >;
}
