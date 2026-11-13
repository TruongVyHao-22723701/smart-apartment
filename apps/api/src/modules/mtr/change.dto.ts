import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { DEFAULT_LIMIT, ID, MAX_LIMIT, METER_KINDS } from './mtr.common';

const present = (_: unknown, value: unknown) => value !== undefined;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
export const CHANGE_STATES = ['pending', 'approved', 'rejected', 'cancelled'] as const;

export class RequestMeterChangeDto {
  @ApiProperty({ enum: ['create', 'update', 'end'] })
  @IsIn(['create', 'update', 'end'])
  action!: 'create' | 'update' | 'end';

  @ApiProperty({ required: false, description: 'Bắt buộc khi tạo mới; bất biến sau khi tạo' })
  @ValidateIf(present)
  @Matches(ID)
  building_id?: string;
  @ApiProperty({ required: false, description: 'Bắt buộc khi sửa hoặc ngừng' })
  @ValidateIf(present)
  @Matches(ID)
  meter_id?: string;
  @ApiProperty({ required: false, enum: METER_KINDS, description: 'Chỉ khi tạo mới' })
  @ValidateIf(present)
  @IsIn(METER_KINDS)
  kind?: string;
  @ApiProperty({ required: false, description: 'Chỉ khi tạo đồng hồ căn; phải cùng tòa' })
  @ValidateIf(present)
  @Matches(ID)
  unit_id?: string;
  @ApiProperty({ required: false, nullable: true, type: String })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  serial_no?: string | null;
  @ApiProperty({ required: false, default: 6, minimum: 1, maximum: 12 })
  @ValidateIf(present)
  @IsInt()
  @Min(1)
  @Max(12)
  digits?: number;
}

export class ListMeterChangesQuery {
  @ApiProperty({ required: false, enum: CHANGE_STATES })
  @ValidateIf(present)
  @IsIn(CHANGE_STATES)
  status?: (typeof CHANGE_STATES)[number];
  @ApiProperty({ required: false, default: DEFAULT_LIMIT, maximum: MAX_LIMIT })
  @ValidateIf(present)
  @Transform(({ value }: { value: unknown }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit?: number;
  @ApiProperty({ required: false })
  @ValidateIf(present)
  @IsString()
  @MaxLength(40)
  cursor?: string;
}

export class ApproveMeterChangeDto {
  @ApiProperty({ required: false, description: 'Ghi chú duyệt, không chứa dữ liệu cá nhân' })
  @ValidateIf(present)
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class MeterChangeDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) meter_id!: string | null;
  @ApiProperty() building_id!: string;
  @ApiProperty({ enum: ['create', 'update', 'end'] }) action!: string;
  @ApiProperty({ type: 'object', additionalProperties: true }) proposed!: Record<string, unknown>;
  @ApiProperty({ enum: CHANGE_STATES }) status!: string;
  @ApiProperty() requested_by!: string;
  @ApiProperty() created_at!: string;
}

export class MeterChangeListDto {
  @ApiProperty({ type: [MeterChangeDto] }) items!: MeterChangeDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}
