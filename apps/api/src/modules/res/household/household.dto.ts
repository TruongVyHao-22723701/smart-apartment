import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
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
import { DATE, DEFAULT_LIMIT, ID, MAX_LIMIT, NOTE_MAX } from '../people/people.dto';

export const HOUSEHOLD_RELATIONS = [
  'self',
  'spouse',
  'child',
  'parent',
  'sibling',
  'relative',
  'tenant',
  'other',
] as const;
export const HOUSEHOLD_STATUSES = ['submitted', 'verified', 'approved', 'rejected'] as const;
export const REGISTRATION_TYPES = ['permanent', 'temporary'] as const;
export const GENDERS = ['male', 'female', 'other'] as const;
export const NATIONAL_ID = /^\d{12}$/;
export const MAX_MEMBERS = 12;
/** From this age a member must send both sides of the citizen id card. */
export const ID_CARD_AGE = 14;

export type HouseholdRelation = (typeof HOUSEHOLD_RELATIONS)[number];
export type HouseholdStatus = (typeof HOUSEHOLD_STATUSES)[number];
export type RegistrationType = (typeof REGISTRATION_TYPES)[number];
export type Gender = (typeof GENDERS)[number];

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const toNumber = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? Number.NaN : Number(value);

export class HouseholdMemberInput {
  @ApiProperty({ enum: HOUSEHOLD_RELATIONS, description: 'Quan hệ với chủ hộ; self = chủ hộ' })
  @IsIn(HOUSEHOLD_RELATIONS)
  relation!: HouseholdRelation;

  @ApiProperty({ example: 'Nguyễn Văn Demo-02', description: 'Dữ liệu tổng hợp (D-022)' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  full_name!: string;

  @ApiProperty({ example: '1990-05-17' })
  @Matches(DATE)
  birth_date!: string;

  @ApiProperty({ enum: GENDERS })
  @IsIn(GENDERS)
  gender!: Gender;

  @ApiProperty({ example: '001090000001', description: 'Số định danh 12 chữ số (tổng hợp)' })
  @Transform(trim)
  @Matches(NATIONAL_ID)
  national_id!: string;

  @ApiProperty({ example: 'Hà Nội' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  hometown!: string;

  @ApiProperty({ enum: REGISTRATION_TYPES })
  @IsIn(REGISTRATION_TYPES)
  registration_type!: RegistrationType;

  @ApiProperty({ example: '2026-12-01' })
  @Matches(DATE)
  valid_from!: string;

  @ApiProperty({
    required: false,
    type: String,
    nullable: true,
    description: 'Bắt buộc khi tạm trú',
  })
  @IsOptional()
  @Matches(DATE)
  valid_to?: string | null;

  @ApiProperty({
    required: false,
    type: String,
    nullable: true,
    description: 'POST /files, purpose=identity_document',
  })
  @IsOptional()
  @Matches(ID)
  id_front_file_id?: string | null;

  @ApiProperty({ required: false, type: String, nullable: true })
  @IsOptional()
  @Matches(ID)
  id_back_file_id?: string | null;
}

export class CreateHouseholdRequestDto {
  @ApiProperty({ example: '1' })
  @Matches(ID)
  unit_id!: string;

  @ApiProperty({ type: [HouseholdMemberInput] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_MEMBERS)
  @ValidateNested({ each: true })
  @Type(() => HouseholdMemberInput)
  members!: HouseholdMemberInput[];
}

export class RejectHouseholdRequestDto {
  @ApiProperty({
    required: false,
    description: 'Bắt buộc (422 REASON_REQUIRED nếu trống); không ghi dữ liệu cá nhân (D-022)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_MAX)
  reason?: string;
}

export class ListHouseholdRequestsQuery {
  @ApiProperty({ required: false, enum: HOUSEHOLD_STATUSES })
  @IsOptional()
  @IsIn(HOUSEHOLD_STATUSES)
  status?: HouseholdStatus;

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

export class HouseholdMemberDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: HOUSEHOLD_RELATIONS })
  relation!: HouseholdRelation;

  @ApiProperty()
  full_name!: string;

  @ApiProperty()
  birth_date!: string;

  @ApiProperty({ enum: GENDERS })
  gender!: Gender;

  @ApiProperty({ example: '********0001', description: 'Luôn che' })
  national_id_masked!: string;

  @ApiProperty()
  hometown!: string;

  @ApiProperty({ enum: REGISTRATION_TYPES })
  registration_type!: RegistrationType;

  @ApiProperty()
  valid_from!: string;

  @ApiProperty({ type: String, nullable: true })
  valid_to!: string | null;

  @ApiProperty({ description: 'Đã đính kèm ảnh CCCD' })
  has_id_images!: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Thời điểm ảnh CCCD bị xóa theo thời hạn lưu (30 ngày sau khi hồ sơ bị từ chối); null = chưa xóa',
  })
  id_images_deleted_at!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Chỉ CSKH/BQL; cư dân luôn null' })
  id_front_file_id!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Chỉ CSKH/BQL; cư dân luôn null' })
  id_back_file_id!: string | null;
}

export class HouseholdRequestDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  unit_id!: string;

  @ApiProperty()
  unit_code!: string;

  @ApiProperty()
  building_id!: string;

  @ApiProperty({ enum: HOUSEHOLD_STATUSES })
  status!: HouseholdStatus;

  @ApiProperty()
  created_at!: string;

  @ApiProperty({ type: String, nullable: true })
  verified_at!: string | null;

  @ApiProperty({ type: String, nullable: true })
  decided_at!: string | null;

  @ApiProperty({ type: String, nullable: true })
  reject_reason!: string | null;

  @ApiProperty({
    type: [HouseholdMemberDto],
    description: 'Người khai và CSKH/BQL thấy cả hộ; thành viên khác chỉ thấy dòng của mình',
  })
  members!: HouseholdMemberDto[];
}

export class HouseholdRequestPageDto {
  @ApiProperty({ type: [HouseholdRequestDto] })
  items!: HouseholdRequestDto[];

  @ApiProperty({ type: String, nullable: true })
  next_cursor!: string | null;
}

export class HouseholdUnitDto {
  @ApiProperty()
  unit_id!: string;

  @ApiProperty()
  unit_code!: string;
}

export class HouseholdUnitListDto {
  @ApiProperty({
    type: [HouseholdUnitDto],
    description:
      'Các căn người gọi đang là chủ hộ (được khai báo, sửa hồ sơ hộ); rỗng với thành viên',
  })
  items!: HouseholdUnitDto[];
}
