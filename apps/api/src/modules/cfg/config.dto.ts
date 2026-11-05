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
  ValidateNested,
} from 'class-validator';
import { CATEGORIES, REQUEST_VALUE_TYPES, VALUE_TYPES } from './config.values';

export const ID = /^\d{1,18}$/;
export const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;
/** `GET /config/values?history=true` returns versions, not pages: capped, newest first. */
export const MAX_HISTORY = 500;

const toNumber = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? Number.NaN : Number(value);

export const BASIS_TYPES = [
  'contract',
  'conference_resolution',
  'tariff_decision',
  'other',
] as const;
export type BasisType = (typeof BASIS_TYPES)[number];
export const REQUEST_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'] as const;

export class ConfigValueItemDto {
  @ApiProperty({ example: 'fee.mgmt.unit_price_vnd_per_m2' })
  param_key!: string;

  @ApiProperty({ enum: CATEGORIES })
  category!: string;

  @ApiProperty({ type: String, nullable: true, description: 'null = toàn dự án' })
  building_id!: string | null;

  @ApiProperty({ example: '9500' })
  value_text!: string;

  @ApiProperty({ enum: VALUE_TYPES })
  value_type!: string;

  @ApiProperty({ example: '2026-01-01' })
  effective_from!: string;

  @ApiProperty({ type: String, nullable: true, description: 'null chỉ với khóa technical' })
  change_request_id!: string | null;
}

export class ConfigValueListDto {
  @ApiProperty({ type: [ConfigValueItemDto] })
  items!: ConfigValueItemDto[];
}

export class ListConfigValuesQuery {
  @ApiProperty({ required: false, example: 'fee.due_days' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  key?: string;

  @ApiProperty({
    required: false,
    example: '1',
    description: 'Thêm giá trị riêng của tòa; bỏ trống = cấp dự án',
  })
  @IsOptional()
  @Matches(ID)
  building_id?: string;

  @ApiProperty({
    required: false,
    example: '2026-11-05',
    description: 'Ngày áp dụng (mặc định hôm nay, giờ VN)',
  })
  @IsOptional()
  @Matches(DATE)
  at?: string;

  @ApiProperty({
    required: false,
    enum: ['true', 'false'],
    description: 'true = mọi phiên bản (lịch sử) thay vì giá trị hiệu lực tại `at`',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  history?: 'true' | 'false';
}

export class WaterTierDto {
  @ApiProperty({ example: 1 })
  tier_no!: number;

  @ApiProperty({ example: 0 })
  from_m3!: number;

  @ApiProperty({ type: Number, nullable: true, example: 10, description: 'null = không giới hạn' })
  to_m3!: number | null;

  @ApiProperty({ example: 6000 })
  price_vnd_per_m3!: number;
}

export class WaterTierSetDto {
  @ApiProperty({ example: '2026-01-01' })
  effective_from!: string;

  @ApiProperty({ example: 'per_meter' })
  norm_basis!: string;

  @ApiProperty({ example: '1' })
  change_request_id!: string;

  @ApiProperty({ type: [WaterTierDto] })
  tiers!: WaterTierDto[];
}

export class WaterTiersDto {
  @ApiProperty({
    type: WaterTierSetDto,
    nullable: true,
    description: 'Bộ bậc đang hiệu lực tại `at`',
  })
  current!: WaterTierSetDto | null;

  @ApiProperty({ type: [WaterTierSetDto], description: 'Mọi bộ bậc, mới nhất trước' })
  items!: WaterTierSetDto[];
}

export class WaterTiersQuery {
  @ApiProperty({ required: false, example: '2026-11-05' })
  @IsOptional()
  @Matches(DATE)
  at?: string;
}

export class ApprovalStepDto {
  @ApiProperty({ example: 1 })
  step!: number;

  @ApiProperty({ example: 'BQL_HEAD' })
  step_role!: string;

  @ApiProperty({ enum: REQUEST_STATUSES })
  status!: string;

  @ApiProperty({ type: String, nullable: true })
  decided_by!: string | null;

  @ApiProperty({ type: String, nullable: true })
  decided_at!: string | null;

  @ApiProperty({ type: String, nullable: true })
  reason!: string | null;
}

export class ChangeRequestDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'fee.mgmt.unit_price_vnd_per_m2' })
  param_key!: string;

  @ApiProperty({ enum: CATEGORIES })
  category!: string;

  @ApiProperty({ type: String, nullable: true })
  building_id!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'null với bộ bậc nước (xem tiers)' })
  value_text!: string | null;

  @ApiProperty({ enum: REQUEST_VALUE_TYPES })
  value_type!: string;

  @ApiProperty({ example: '2026-12-01' })
  effective_from!: string;

  @ApiProperty({ enum: BASIS_TYPES, nullable: true })
  basis_type!: string | null;

  @ApiProperty({ type: String, nullable: true })
  basis_file_id!: string | null;

  @ApiProperty({ enum: REQUEST_STATUSES })
  status!: string;

  @ApiProperty({ example: '4' })
  requested_by!: string;

  @ApiProperty({ example: '2026-11-05T03:00:00.000Z' })
  created_at!: string;

  @ApiProperty({
    type: [WaterTierDto],
    description: 'Bậc nước dự thảo (chỉ với value_type=water_tier)',
  })
  tiers!: WaterTierDto[];

  @ApiProperty({ type: [ApprovalStepDto] })
  approvals!: ApprovalStepDto[];
}

export class ChangeRequestListDto {
  @ApiProperty({ type: [ChangeRequestDto] })
  items!: ChangeRequestDto[];

  @ApiProperty({ type: String, nullable: true })
  next_cursor!: string | null;
}

export class ListChangeRequestsQuery {
  @ApiProperty({ required: false, enum: REQUEST_STATUSES })
  @IsOptional()
  @IsIn(REQUEST_STATUSES)
  status?: string;

  @ApiProperty({ required: false, example: 'fee.due_days' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  param_key?: string;

  @ApiProperty({ required: false, default: DEFAULT_LIMIT, maximum: MAX_LIMIT })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit?: number;

  @ApiProperty({ required: false, description: 'next_cursor của trang trước' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  cursor?: string;
}

export class FeeTypeDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'water' })
  code!: string;

  @ApiProperty({ example: 'Phí nước' })
  name!: string;

  @ApiProperty()
  enabled!: boolean;

  @ApiProperty({ example: 1 })
  alloc_priority!: number;
}

export class FeeTypeListDto {
  @ApiProperty({ type: [FeeTypeDto] })
  items!: FeeTypeDto[];
}

export class UpdateFeeTypeDto {
  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;
}

export class TierInputDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  @Max(20)
  tier_no!: number;

  @ApiProperty({ example: 0 })
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  from_m3!: number;

  @ApiProperty({ type: Number, nullable: true, required: false, example: 10 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  to_m3?: number | null;

  @ApiProperty({ example: 6000 })
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  price_vnd_per_m3!: number;
}

export class CreateChangeRequestDto {
  @ApiProperty({ example: 'fee.mgmt.unit_price_vnd_per_m2' })
  @IsString()
  @MaxLength(80)
  param_key!: string;

  @ApiProperty({ required: false, description: 'Bỏ trống = cấp dự án' })
  @IsOptional()
  @Matches(ID)
  building_id?: string;

  @ApiProperty({ required: false, description: 'Không dùng với value_type=water_tier' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  value_text?: string;

  @ApiProperty({ enum: REQUEST_VALUE_TYPES })
  @IsIn(REQUEST_VALUE_TYPES)
  value_type!: string;

  @ApiProperty({ example: '2026-12-01', description: 'Không lùi về quá khứ (D-062)' })
  @Matches(DATE)
  effective_from!: string;

  @ApiProperty({ required: false, enum: BASIS_TYPES, description: 'Bắt buộc với khóa money' })
  @IsOptional()
  @IsIn(BASIS_TYPES)
  basis_type?: string;

  @ApiProperty({ required: false, description: 'Tệp căn cứ đã tải lên (purpose=evidence)' })
  @IsOptional()
  @Matches(ID)
  basis_file_id?: string;

  @ApiProperty({
    type: [TierInputDto],
    required: false,
    description: 'Bắt buộc với value_type=water_tier',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => TierInputDto)
  tiers?: TierInputDto[];
}

export class ChangeResultDto {
  @ApiProperty({
    type: ChangeRequestDto,
    nullable: true,
    description: 'null với khóa technical (ghi trực tiếp)',
  })
  request!: ChangeRequestDto | null;

  @ApiProperty({ type: ConfigValueItemDto, nullable: true, description: 'Có với khóa technical' })
  value!: ConfigValueItemDto | null;
}

export class DecideChangeRequestDto {
  @ApiProperty({ enum: ['approved', 'rejected'] })
  @IsIn(['approved', 'rejected'])
  decision!: 'approved' | 'rejected';

  @ApiProperty({ required: false, description: 'Bắt buộc khi từ chối' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}
