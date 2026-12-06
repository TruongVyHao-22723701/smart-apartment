import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

/** DBML enums vehicle_status, card_kind, card_status; vehicle types match `fee.parking.<type>` keys. */
export const VEHICLE_STATUSES = ['pending', 'active', 'ended', 'rejected'] as const;
export const VEHICLE_TYPES = ['car', 'motorbike', 'bicycle'] as const;
export const CARD_KINDS = ['vehicle_card', 'resident_card'] as const;
export const CARD_STATUSES = ['issued', 'locked', 'lost', 'expired'] as const;
export const CARD_ACTIONS = ['lock', 'lost', 'reissue'] as const;
export type VehicleStatus = (typeof VEHICLE_STATUSES)[number];
export type VehicleType = (typeof VEHICLE_TYPES)[number];
export type CardKind = (typeof CARD_KINDS)[number];
export type CardStatus = (typeof CARD_STATUSES)[number];
export type CardAction = (typeof CARD_ACTIONS)[number];

export const ID = /^\d{1,18}$/;
export const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;
const PLATE = /^[A-Za-z0-9 .-]{4,15}$/;
const CARD_NO = /^[A-Za-z0-9_.-]{3,40}$/;

const toNumber = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? Number.NaN : Number(value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CardSummaryDto {
  @ApiProperty() id!: string;
  @ApiProperty() card_no!: string;
  @ApiProperty({ enum: CARD_STATUSES }) status!: CardStatus;
}

/**
 * A vehicle as the caller may see it. The guard's lookup view (FR-RES-15, FR-AUTH-06) is minimal: plate, unit,
 * status and card status; the other fields are absent. `plate_no` is null when the role may not see it.
 */
export class VehicleDto {
  @ApiProperty({ example: '1' }) id!: string;
  @ApiProperty({ example: '1' }) unit_id!: string;
  @ApiProperty({ required: false, example: 'A-0101' }) unit_code?: string;
  @ApiProperty({ type: String, nullable: true, example: '59A-123.45' }) plate_no!: string | null;
  @ApiProperty({ enum: VEHICLE_STATUSES }) status!: VehicleStatus;
  @ApiProperty({ required: false, enum: VEHICLE_TYPES }) vehicle_type?: VehicleType;
  @ApiProperty({ required: false, type: String, nullable: true }) brand?: string | null;
  @ApiProperty({ required: false, type: String, nullable: true }) color?: string | null;
  @ApiProperty({ required: false }) building_id?: string;
  @ApiProperty({ required: false }) residency_id?: string;
  @ApiProperty({ required: false, example: '2026-11-01' }) valid_from?: string;
  @ApiProperty({ required: false, type: String, nullable: true }) valid_to?: string | null;
  @ApiProperty({
    required: false,
    type: String,
    nullable: true,
    description: 'Cảnh báo trùng biển số / vượt giới hạn xe (FR-RES-14); chỉ cảnh báo',
  })
  warning_note?: string | null;
  @ApiProperty({ required: false, enum: CARD_STATUSES, nullable: true })
  card_status?: CardStatus | null;
  @ApiProperty({ required: false, type: [CardSummaryDto] }) cards?: CardSummaryDto[];
  @ApiProperty({ required: false }) created_at?: string;
}

export class VehicleListDto {
  @ApiProperty({ type: [VehicleDto] }) items!: VehicleDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}

export class ListVehiclesQuery {
  @ApiProperty({ required: false }) @IsOptional() @Matches(ID) unit_id?: string;

  @ApiProperty({ required: false, enum: VEHICLE_STATUSES })
  @IsOptional()
  @IsIn(VEHICLE_STATUSES)
  status?: VehicleStatus;

  @ApiProperty({ required: false, description: 'Tìm theo biển số (bỏ dấu cách, chấm, gạch)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(15)
  plate?: string;

  @ApiProperty({ required: false, default: DEFAULT_LIMIT, maximum: MAX_LIMIT })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  cursor?: string;
}

export class CreateVehicleDto {
  @ApiProperty({ example: '1' }) @Matches(ID) unit_id!: string;

  @ApiProperty({
    required: false,
    description:
      'Chỉ cần khi người gọi có nhiều quan hệ hiệu lực cùng căn (422 RESIDENCY_AMBIGUOUS)',
  })
  @IsOptional()
  @Matches(ID)
  residency_id?: string;

  @ApiProperty({ enum: VEHICLE_TYPES }) @IsIn(VEHICLE_TYPES) vehicle_type!: VehicleType;

  @ApiProperty({ example: '59A-123.45' })
  @Transform(trim)
  @Matches(PLATE)
  plate_no!: string;

  @ApiProperty({ required: false, example: 'Honda Vision' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  brand?: string;

  @ApiProperty({ required: false, example: 'Trắng' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(30)
  color?: string;

  @ApiProperty({ required: false, example: '2026-11-05', description: 'Mặc định hôm nay' })
  @IsOptional()
  @Matches(DATE)
  valid_from?: string;
}

export class EndVehicleDto {
  @ApiProperty({
    required: false,
    description: 'Xe đang hiệu lực: ngày ngừng (≤ hôm nay), mặc định hôm nay',
  })
  @IsOptional()
  @Matches(DATE)
  valid_to?: string;

  @ApiProperty({ required: false, description: 'Bắt buộc khi từ chối xe chờ duyệt' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class VehicleCountsQuery {
  @ApiProperty({ required: false, description: 'Ngày chốt kỳ, mặc định hôm nay' })
  @IsOptional()
  @Matches(DATE)
  cutoff?: string;
}

export class VehicleCountsDto {
  @ApiProperty() unit_id!: string;
  @ApiProperty() cutoff!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'integer' } })
  counts!: Record<string, number>;
}

export class CardDto {
  @ApiProperty() id!: string;
  @ApiProperty() residency_id!: string;
  @ApiProperty({ type: String, nullable: true }) vehicle_id!: string | null;
  @ApiProperty() unit_id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty({ enum: CARD_KINDS }) kind!: CardKind;
  @ApiProperty({ enum: CARD_STATUSES }) status!: CardStatus;
  @ApiProperty() card_no!: string;
  @ApiProperty({ type: String, nullable: true }) replaces_card_id!: string | null;
  @ApiProperty() created_at!: string;
}

export class CardRequestDto {
  @ApiProperty({ example: 'requested' }) status!: 'requested';
}

export class CreateCardDto {
  @ApiProperty({ enum: CARD_KINDS }) @IsIn(CARD_KINDS) kind!: CardKind;

  @ApiProperty({ required: false, description: 'Thẻ xe: xe đang hiệu lực' })
  @IsOptional()
  @Matches(ID)
  vehicle_id?: string;

  @ApiProperty({ required: false, description: 'Thẻ cư dân: quan hệ cư trú đang hiệu lực' })
  @IsOptional()
  @Matches(ID)
  residency_id?: string;

  @ApiProperty({ required: false, description: 'Cư dân yêu cầu thẻ: căn của người gọi' })
  @IsOptional()
  @Matches(ID)
  unit_id?: string;

  @ApiProperty({ required: false, example: 'TH-0001', description: 'Bắt buộc khi cấp thẻ' })
  @IsOptional()
  @Matches(CARD_NO)
  card_no?: string;
}

export class UpdateCardDto {
  @ApiProperty({ enum: CARD_ACTIONS }) @IsIn(CARD_ACTIONS) action!: CardAction;

  @ApiProperty({
    required: false,
    description: 'Số thẻ mới: bắt buộc với reissue, tùy chọn với lost (tạo bản ghi cấp lại)',
  })
  @IsOptional()
  @Matches(CARD_NO)
  new_card_no?: string;
}
