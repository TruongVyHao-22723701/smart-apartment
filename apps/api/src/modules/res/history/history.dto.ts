import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

export class HistoryQuery {
  @ApiProperty({ required: false, default: 'residency' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  source?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(/^\d{1,18}$/)
  unit_id?: string;

  @ApiProperty({ required: false, default: 25, maximum: 100 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (value === '' ? NaN : Number(value)))
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  cursor?: string;
}

/** Minimal history facts; no PII, staff notes or current occupant data. */
export class HistoryItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() source!: string;
  @ApiProperty() unit_id!: string;
  @ApiProperty() unit_code!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ description: 'Ngày nghiệp vụ YYYY-MM-DD' }) valid_from!: string;
  @ApiProperty({ type: String, nullable: true }) valid_to!: string | null;
  @ApiProperty({ description: 'Trạng thái quyền theo ngày VN, kể cả khi job chưa chạy' })
  effective!: boolean;
}

export class HistoryPageDto {
  @ApiProperty({ type: [HistoryItemDto] }) items!: HistoryItemDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}

export class HistoryDto extends HistoryPageDto {
  @ApiProperty({
    type: [String],
    description: 'Các nguồn đã triển khai; không giả dữ liệu lát sau',
  })
  sources!: string[];
  @ApiProperty({ type: [String], description: 'Căn có quyền hiện hành, do máy chủ xác định' })
  active_unit_ids!: string[];
}
