import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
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

/** Values of `residency.type` and `residency.status` (DBML enums residency_type, residency_status). */
export const RESIDENCY_TYPES = ['owner', 'tenant', 'cohabitant'] as const;
export const RESIDENCY_STATUSES = ['pending', 'active', 'ended', 'rejected'] as const;
export type ResidencyType = (typeof RESIDENCY_TYPES)[number];
export type ResidencyStatus = (typeof RESIDENCY_STATUSES)[number];

export const ID = /^\d{1,18}$/;
export const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PHONE = /^[0-9+() .-]{6,30}$/;
export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;
export const NOTE_MAX = 500;

/** Query text to a number; an empty `?limit=` becomes NaN and fails `IsInt` instead of reading as 0. */
const toNumber = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? Number.NaN : Number(value);
/** Trims a string and leaves anything else for the validator to refuse. */
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Present only when sent: `null` is refused for a NOT NULL column. */
const sent = (_: object, value: unknown) => value !== undefined;

// ---------------------------------------------------------------- person

/**
 * A person as the caller may see it (security §9, D-103). `phone` and `email` are null when the
 * role may not see them (hidden and missing read the same), and absent in the minimal view.
 */
export class PersonDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'Nguyễn Văn Demo-01' })
  full_name!: string;

  @ApiProperty({ type: String, nullable: true, required: false, example: '0900000001' })
  phone?: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    required: false,
    example: 'nguoi.demo01@example.test',
  })
  email?: string | null;

  @ApiProperty({ type: String, nullable: true, required: false, example: '1990-05-17' })
  birth_date?: string | null;

  @ApiProperty({ type: String, nullable: true, required: false, enum: ['male', 'female', 'other'] })
  gender?: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    required: false,
    description: 'Số định danh, luôn che',
    example: '********0001',
  })
  national_id_masked?: string | null;

  @ApiProperty({ type: String, nullable: true, required: false, example: 'Hà Nội' })
  hometown?: string | null;

  @ApiProperty({ required: false, description: 'Chỉ có khi người gọi xem hồ sơ đầy đủ' })
  created_at?: string;
}

/** Optional profile columns shared by create and update (D-171). */
class PersonProfileDto {
  @ApiProperty({ required: false, type: String, nullable: true, example: '1990-05-17' })
  @IsOptional()
  @Matches(DATE)
  birth_date?: string | null;

  @ApiProperty({ required: false, type: String, nullable: true, enum: ['male', 'female', 'other'] })
  @IsOptional()
  @IsIn(['male', 'female', 'other'])
  gender?: string | null;

  @ApiProperty({
    required: false,
    type: String,
    nullable: true,
    description: '12 chữ số (tổng hợp, D-022); chỉ ghi, đọc ra luôn che',
  })
  @IsOptional()
  @Transform(trim)
  @Matches(/^\d{12}$/)
  national_id?: string | null;

  @ApiProperty({ required: false, type: String, nullable: true })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  hometown?: string | null;
}

export class PersonListDto {
  @ApiProperty({ type: [PersonDto] })
  items!: PersonDto[];

  @ApiProperty({ type: String, nullable: true })
  next_cursor!: string | null;
}

export class ListPersonsQuery {
  @ApiProperty({
    required: false,
    description: 'Tìm theo họ tên (chứa chuỗi, không phân biệt hoa thường)',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;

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

export class CreatePersonDto extends PersonProfileDto {
  @ApiProperty({ example: 'Nguyễn Văn Demo-01', description: 'Dữ liệu tổng hợp (D-022)' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  full_name!: string;

  @ApiProperty({ required: false, type: String, nullable: true, example: '0900000001' })
  @IsOptional()
  @Transform(trim)
  @Matches(PHONE)
  phone?: string | null;

  @ApiProperty({ required: false, type: String, nullable: true })
  @IsOptional()
  @Transform(trim)
  @MaxLength(200)
  @IsEmail()
  email?: string | null;
}

export class UpdatePersonDto extends PersonProfileDto {
  @ApiProperty({ required: false })
  @ValidateIf(sent)
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  full_name?: string;

  @ApiProperty({ required: false, type: String, nullable: true })
  @IsOptional()
  @Transform(trim)
  @Matches(PHONE)
  phone?: string | null;

  @ApiProperty({ required: false, type: String, nullable: true })
  @IsOptional()
  @Transform(trim)
  @MaxLength(200)
  @IsEmail()
  email?: string | null;
}

// ------------------------------------------------------------- residency

/**
 * One residency relation. A resident sees only their own relations and only the plain facts
 * (type, status, dates): the notes, the reject reason and the staff ids are null for them.
 */
export class ResidencyDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '1' })
  person_id!: string;

  @ApiProperty({ example: '1' })
  unit_id!: string;

  @ApiProperty({ example: '1' })
  building_id!: string;

  @ApiProperty({ enum: RESIDENCY_TYPES })
  type!: ResidencyType;

  @ApiProperty({ enum: RESIDENCY_STATUSES })
  status!: ResidencyStatus;

  @ApiProperty({ example: '2026-01-01', description: 'YYYY-MM-DD, ngày hiệu lực' })
  valid_from!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'YYYY-MM-DD, gồm ngày này; null = chưa kết thúc',
  })
  valid_to!: string | null;

  @ApiProperty({ type: String, nullable: true })
  co_ownership_note!: string | null;

  @ApiProperty({ type: String, nullable: true })
  replaces_residency_id!: string | null;

  @ApiProperty({ type: String, nullable: true })
  reject_reason!: string | null;

  @ApiProperty({ type: String, nullable: true })
  tenancy_registration_note!: string | null;

  @ApiProperty({ type: String, nullable: true })
  retro_end_reason!: string | null;

  @ApiProperty({ type: String, nullable: true })
  approved_by!: string | null;

  @ApiProperty({ type: String, nullable: true })
  approved_at!: string | null;

  @ApiProperty({ type: String, nullable: true })
  created_by!: string | null;

  @ApiProperty()
  created_at!: string;
}

export class ResidencyListDto {
  @ApiProperty({ type: [ResidencyDto] })
  items!: ResidencyDto[];

  @ApiProperty({ type: String, nullable: true })
  next_cursor!: string | null;
}

export class ListResidenciesQuery {
  @ApiProperty({ required: false, example: '1' })
  @IsOptional()
  @Matches(ID)
  person_id?: string;

  @ApiProperty({ required: false, example: '1' })
  @IsOptional()
  @Matches(ID)
  unit_id?: string;

  @ApiProperty({ required: false, example: '1' })
  @IsOptional()
  @Matches(ID)
  building_id?: string;

  @ApiProperty({ required: false, enum: RESIDENCY_STATUSES })
  @IsOptional()
  @IsIn(RESIDENCY_STATUSES)
  status?: ResidencyStatus;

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

export class CreateResidencyDto {
  @ApiProperty({ example: '1' })
  @Matches(ID)
  person_id!: string;

  @ApiProperty({ example: '1' })
  @Matches(ID)
  unit_id!: string;

  @ApiProperty({ enum: RESIDENCY_TYPES })
  @IsIn(RESIDENCY_TYPES)
  type!: ResidencyType;

  @ApiProperty({ example: '2026-11-01', description: 'YYYY-MM-DD' })
  @Matches(DATE)
  valid_from!: string;

  @ApiProperty({ required: false, type: String, nullable: true, example: '2027-10-31' })
  @IsOptional()
  @Matches(DATE)
  valid_to?: string | null;

  @ApiProperty({
    required: false,
    type: String,
    nullable: true,
    description: 'Ghi chú đồng sở hữu (FR-RES-06): chỉ cho chủ sở hữu; không ghi dữ liệu cá nhân',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(NOTE_MAX)
  co_ownership_note?: string | null;

  @ApiProperty({
    required: false,
    type: String,
    nullable: true,
    description:
      'Quan hệ cũ của cùng căn được thay khi đổi chủ/thuê (FR-RES-04); quan hệ cũ vẫn cần kết thúc riêng',
  })
  @IsOptional()
  @Matches(ID)
  replaces_residency_id?: string | null;
}

export class EndResidencyDto {
  @ApiProperty({ example: '2026-11-30', description: 'YYYY-MM-DD, gồm ngày này' })
  @Matches(DATE)
  valid_to!: string;

  @ApiProperty({
    required: false,
    description:
      'Bắt buộc khi valid_to đã qua (hồi tố, FR-RES-10; 422 REASON_REQUIRED); không ghi dữ liệu cá nhân (D-022)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_MAX)
  retro_end_reason?: string;

  @ApiProperty({
    required: false,
    description:
      'Bắt buộc khi căn còn công nợ (LC-05, D-177; 422 DEBT_OUTSTANDING kèm outstanding_vnd). Nợ vẫn thuộc căn; không ghi dữ liệu cá nhân (D-022)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_MAX)
  debt_reason?: string;
}

export class RejectResidencyDto {
  @ApiProperty({
    required: false,
    description: 'Bắt buộc (422 REASON_REQUIRED nếu trống); không ghi dữ liệu cá nhân (D-022)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_MAX)
  reason?: string;
}

export class TenancyNoteDto {
  @ApiProperty({
    example: 'Đã hướng dẫn cư dân đăng ký tạm trú',
    description:
      'FR-RES-09: ghi chú mức BQL, không thay thế đăng ký nhà nước; không ghi dữ liệu cá nhân',
  })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(NOTE_MAX)
  note!: string;
}

/** LC-01 (D-177): login id the BQL head gives the resident; stored lower-case. */
export class ProvisionAccountDto {
  @ApiProperty({ example: 'a1203.nguyen', pattern: '^[A-Za-z0-9._-]{3,50}$' })
  @Matches(/^[A-Za-z0-9._-]{3,50}$/)
  login_id!: string;
}

export class ProvisionedAccountDto {
  @ApiProperty()
  account_id!: string;

  @ApiProperty()
  login_id!: string;

  @ApiProperty({
    description: 'Hiện MỘT lần, không lưu ở đâu; cư dân phải đổi khi đăng nhập lần đầu',
  })
  temporary_password!: string;

  @ApiProperty()
  must_change_password!: boolean;
}
