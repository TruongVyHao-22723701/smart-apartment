import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/** DBML enums booking_mode and booking_status; `amenity.open_state`. */
export const BOOKING_MODES = ['slot', 'capacity', 'none'] as const;
export const BOOKING_STATUSES = [
  'requested',
  'confirmed',
  'cancelled',
  'rejected',
  'completed',
  'no_show',
] as const;
export const OPEN_STATES = ['open', 'maintenance'] as const;
export const QUOTA_PERIODS = ['week', 'month'] as const;
export type BookingMode = (typeof BOOKING_MODES)[number];
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export type OpenState = (typeof OPEN_STATES)[number];

export const ID = /^\d{1,18}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;

const toNumber = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? Number.NaN : Number(value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateAmenityDto {
  @ApiProperty({ example: 'Phòng gym' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;
  @ApiProperty({ required: false, description: 'Bỏ trống = dùng chung toàn dự án' })
  @IsOptional()
  @Matches(ID)
  building_id?: string;
}

export class CreateAmenityRuleDto {
  @ApiProperty({ example: '2026-11-10', description: 'Từ hôm nay trở đi (không viết lại quá khứ)' })
  @Matches(DATE)
  effective_from!: string;
  @ApiProperty({ enum: BOOKING_MODES })
  @IsIn(BOOKING_MODES)
  mode!: BookingMode;
  @ApiProperty({ required: false, example: '06:00' })
  @IsOptional()
  @Matches(TIME)
  open_time?: string;
  @ApiProperty({ required: false, example: '22:00' })
  @IsOptional()
  @Matches(TIME)
  close_time?: string;
  @ApiProperty({ required: false, description: 'Độ dài một ô (phút)' })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(5)
  @Max(1440)
  slot_minutes?: number;
  @ApiProperty({ required: false, description: 'Sức chứa một ô; bắt buộc ở chế độ capacity' })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(10000)
  capacity?: number;
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(1000)
  quota_count?: number;
  @ApiProperty({ required: false, enum: QUOTA_PERIODS })
  @IsOptional()
  @IsIn(QUOTA_PERIODS)
  quota_period?: 'week' | 'month';
  @ApiProperty({ required: false, default: 0 })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(0)
  @Max(720)
  buffer_minutes?: number;
  @ApiProperty({ required: false, default: false })
  @IsOptional()
  @IsBoolean()
  requires_approval?: boolean;
  @ApiProperty({
    required: false,
    description: 'Hủy muộn nhất trước giờ bắt đầu (phút); bỏ trống = tới giờ bắt đầu',
  })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(0)
  @Max(43200)
  cancel_before_minutes?: number;
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(1000)
  noshow_threshold?: number;
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(4000)
  rules_text?: string;
}

export class MaintenanceCloseDto {
  @ApiProperty({ description: 'true = đóng để bảo trì (hủy lượt tương lai), false = mở lại' })
  @IsBoolean()
  closed!: boolean;
  @ApiProperty({ required: false, description: 'Lý do (hiện trong thông báo cho cư dân)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class CreateBookingDto {
  @ApiProperty({ example: '5' })
  @Matches(ID)
  amenity_id!: string;
  @ApiProperty({ example: '412', description: 'Căn đặt cho; quan hệ cư trú suy từ người gọi' })
  @Matches(ID)
  unit_id!: string;
  @ApiProperty({ example: '2026-10-20T18:00:00+07:00' })
  @IsISO8601({ strict: true })
  start_at!: string;
  @ApiProperty({ example: '2026-10-20T19:00:00+07:00' })
  @IsISO8601({ strict: true })
  end_at!: string;
  @ApiProperty({
    required: false,
    description: 'Chỉ khi người gọi có nhiều quan hệ hiệu lực trên căn (422 RESIDENCY_AMBIGUOUS)',
  })
  @IsOptional()
  @Matches(ID)
  residency_id?: string;
  @ApiProperty({ required: false, default: 0, description: 'Số khách đi cùng (FR-AMN-07)' })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(0)
  @Max(100)
  guests?: number;
}

export class AvailabilityQuery {
  @ApiProperty({ example: '2026-11-10', description: 'Ngày (giờ Việt Nam)' })
  @Matches(DATE)
  date!: string;
}

export class ListBookingsQuery {
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  amenity_id?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  unit_id?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  building_id?: string;
  @ApiProperty({ required: false, enum: BOOKING_STATUSES })
  @IsOptional()
  @IsIn(BOOKING_STATUSES)
  status?: BookingStatus;
  @ApiProperty({ required: false, example: '2026-11-01' })
  @IsOptional()
  @Matches(DATE)
  from?: string;
  @ApiProperty({ required: false, example: '2026-11-30' })
  @IsOptional()
  @Matches(DATE)
  to?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit?: number;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  cursor?: string;
}

export class AmenityRuleDto {
  @ApiProperty() id!: string;
  @ApiProperty() effective_from!: string;
  @ApiProperty({ enum: BOOKING_MODES }) mode!: BookingMode;
  @ApiProperty({ type: String, nullable: true }) open_time!: string | null;
  @ApiProperty({ type: String, nullable: true }) close_time!: string | null;
  @ApiProperty({ type: Number, nullable: true }) slot_minutes!: number | null;
  @ApiProperty({ type: Number, nullable: true }) capacity!: number | null;
  @ApiProperty({ type: Number, nullable: true }) quota_count!: number | null;
  @ApiProperty({ type: String, nullable: true }) quota_period!: string | null;
  @ApiProperty() buffer_minutes!: number;
  @ApiProperty() requires_approval!: boolean;
  @ApiProperty({ type: Number, nullable: true }) cancel_before_minutes!: number | null;
  @ApiProperty({ type: Number, nullable: true }) noshow_threshold!: number | null;
  @ApiProperty({ type: String, nullable: true }) rules_text!: string | null;
}

export class AmenityDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) building_id!: string | null;
  @ApiProperty({ enum: OPEN_STATES }) open_state!: OpenState;
  @ApiProperty({
    type: AmenityRuleDto,
    nullable: true,
    description: 'Phiên bản cấu hình đang hiệu lực hôm nay (null nếu chưa có)',
  })
  rule!: AmenityRuleDto | null;
  @ApiProperty({
    type: AmenityRuleDto,
    nullable: true,
    description: 'Phiên bản kế tiếp (đã lên lịch)',
  })
  next_rule!: AmenityRuleDto | null;
}

export class AmenityListDto {
  @ApiProperty({ type: [AmenityDto] }) items!: AmenityDto[];
}

export class MaintenanceCloseResultDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: OPEN_STATES }) open_state!: OpenState;
  @ApiProperty({ description: 'Số lượt tương lai đã hủy' }) cancelled_bookings!: number;
}

export class CreateBookingResultDto {
  @ApiProperty() id!: string;
  @ApiProperty({
    enum: BOOKING_STATUSES,
    description: '`confirmed` hoặc `requested` (tiện ích cần duyệt)',
  })
  status!: BookingStatus;
}

export class BookingDto {
  @ApiProperty() id!: string;
  @ApiProperty() amenity_id!: string;
  @ApiProperty() unit_id!: string;
  @ApiProperty({ required: false, description: 'Mã căn (chỉ ở danh sách lượt đặt)' })
  unit_code?: string;
  @ApiProperty() building_id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) start_at!: string;
  @ApiProperty({ type: String, format: 'date-time' }) end_at!: string;
  @ApiProperty() guests!: number;
  @ApiProperty({ enum: BOOKING_STATUSES }) status!: BookingStatus;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) cancelled_at!: string | null;
  @ApiProperty({
    required: false,
    type: Boolean,
    description:
      'Chỉ cho BQL (amenity_booking.read): căn đang nợ phí. Không chặn đặt chỗ (FR-AMN-06)',
  })
  debt_warning?: boolean;
}

export class BookingListDto {
  @ApiProperty({ type: [BookingDto] }) items!: BookingDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}

export class AvailabilitySlotDto {
  @ApiProperty({ type: String, format: 'date-time' }) start_at!: string;
  @ApiProperty({ type: String, format: 'date-time' }) end_at!: string;
  @ApiProperty({ description: 'Còn đặt được (chưa tính quota của người gọi)' }) available!: boolean;
  @ApiProperty({ type: Number, nullable: true, description: 'Chỗ còn lại (chế độ capacity)' })
  remaining!: number | null;
}

export class AvailabilityDto {
  @ApiProperty() amenity_id!: string;
  @ApiProperty() date!: string;
  @ApiProperty({ enum: BOOKING_MODES, nullable: true }) mode!: BookingMode | null;
  @ApiProperty({ enum: OPEN_STATES }) open_state!: OpenState;
  @ApiProperty({ type: [AvailabilitySlotDto] }) slots!: AvailabilitySlotDto[];
}
