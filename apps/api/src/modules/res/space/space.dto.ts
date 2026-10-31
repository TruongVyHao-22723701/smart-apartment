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
  ValidateIf,
} from 'class-validator';

/** Values of `unit.area_type` and `unit.occupancy_status` (PROPOSAL, D-107 Q4); the DB checks them too. */
export const AREA_TYPES = ['thong_thuy', 'tim_tuong'] as const;
export const OCCUPANCY_STATUSES = ['vacant', 'occupied', 'renovating'] as const;
export type AreaType = (typeof AREA_TYPES)[number];
export type OccupancyStatus = (typeof OCCUPANCY_STATUSES)[number];

const ID = /^\d{1,18}$/;
/** Letters, digits, dot and dash (`A-0305`, `B.12-01`): no spaces, nothing that needs escaping. */
const UNIT_CODE = /^[A-Za-z0-9][A-Za-z0-9.-]{0,19}$/;
const MIN_FLOOR = -5;
const MAX_FLOOR = 200;
/** 1 000 000 m² × 100: far above any apartment, below the integer limit. */
const MAX_AREA_X100 = 100_000_000;
export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;

/** Query text to a number; an empty `?floor=` becomes NaN and fails `IsInt` instead of reading as 0. */
const toNumber = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? Number.NaN : Number(value);

/** Present only when sent: `null` is refused for a NOT NULL column (ValidateIf skips undefined only). */
const sent = (_: object, value: unknown) => value !== undefined;

export class BuildingDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '1' })
  project_id!: string;

  @ApiProperty({ example: 'Dự án Demo (dữ liệu tổng hợp)' })
  project_name!: string;

  @ApiProperty({ example: 'A' })
  code!: string;

  @ApiProperty({ example: 'Tòa A (tổng hợp)' })
  name!: string;
}

export class BuildingListDto {
  @ApiProperty({ type: [BuildingDto] })
  items!: BuildingDto[];
}

export class UnitDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '1' })
  building_id!: string;

  @ApiProperty({ example: 3 })
  floor!: number;

  @ApiProperty({ example: 'A-0305' })
  code!: string;

  @ApiProperty({ type: Number, nullable: true, example: 7420, description: 'm² × 100' })
  area_m2_x100!: number | null;

  @ApiProperty({ enum: AREA_TYPES, nullable: true })
  area_type!: AreaType | null;

  @ApiProperty({ enum: OCCUPANCY_STATUSES })
  occupancy_status!: OccupancyStatus;
}

export class UnitListDto {
  @ApiProperty({ type: [UnitDto] })
  items!: UnitDto[];

  @ApiProperty({ type: String, nullable: true })
  next_cursor!: string | null;
}

/** Filters of `GET /units` (api-contract §4: whitelist only). */
export class ListUnitsQuery {
  @ApiProperty({ required: false, example: '1' })
  @IsOptional()
  @Matches(ID)
  building_id?: string;

  @ApiProperty({ required: false, example: 3 })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(MIN_FLOOR)
  @Max(MAX_FLOOR)
  floor?: number;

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

export class CreateUnitDto {
  @ApiProperty({ example: '1' })
  @Matches(ID)
  building_id!: string;

  @ApiProperty({ example: 3 })
  @IsInt()
  @Min(MIN_FLOOR)
  @Max(MAX_FLOOR)
  floor!: number;

  @ApiProperty({ example: 'A-0305' })
  @IsString()
  @Matches(UNIT_CODE)
  code!: string;

  @ApiProperty({ required: false, type: Number, nullable: true, description: 'm² × 100' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_AREA_X100)
  area_m2_x100?: number | null;

  @ApiProperty({ required: false, enum: AREA_TYPES, nullable: true })
  @IsOptional()
  @IsIn(AREA_TYPES)
  area_type?: AreaType | null;

  @ApiProperty({ required: false, enum: OCCUPANCY_STATUSES, default: 'vacant' })
  @ValidateIf(sent)
  @IsIn(OCCUPANCY_STATUSES)
  occupancy_status?: OccupancyStatus;
}

/** The building of a unit never changes: `building_id` is not a field here (whitelist refuses it). */
export class UpdateUnitDto {
  @ApiProperty({ required: false, example: 3 })
  @ValidateIf(sent)
  @IsInt()
  @Min(MIN_FLOOR)
  @Max(MAX_FLOOR)
  floor?: number;

  @ApiProperty({ required: false, example: 'A-0305' })
  @ValidateIf(sent)
  @IsString()
  @Matches(UNIT_CODE)
  code?: string;

  @ApiProperty({ required: false, type: Number, nullable: true, description: 'm² × 100' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_AREA_X100)
  area_m2_x100?: number | null;

  @ApiProperty({ required: false, enum: AREA_TYPES, nullable: true })
  @IsOptional()
  @IsIn(AREA_TYPES)
  area_type?: AreaType | null;

  @ApiProperty({ required: false, enum: OCCUPANCY_STATUSES })
  @ValidateIf(sent)
  @IsIn(OCCUPANCY_STATUSES)
  occupancy_status?: OccupancyStatus;
}
