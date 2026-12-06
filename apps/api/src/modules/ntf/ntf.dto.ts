import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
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
import {
  type AnnouncementScope,
  COMPOSE_KINDS,
  DEFAULT_LIMIT,
  ID,
  MAX_LIMIT,
  NOTICE_KINDS,
  SCOPES,
} from './ntf.common';

export { COMPOSE_KINDS, NOTICE_KINDS, SCOPES };
export type { AnnouncementScope };

export const ANNOUNCEMENT_STATUSES = [
  'draft',
  'pending_approval',
  'published',
  'expired',
  'withdrawn',
] as const;
export const DELIVERY_STATUSES = ['queued', 'sent', 'delivered', 'read', 'failed'] as const;
export const ALERT_KINDS = [
  'ticket_overdue',
  'urgent_report',
  'ai_urgent_hint',
  'maintenance_overdue',
  'residency_review_due',
  'booking_debt_warning',
  'amenity_noshow_threshold',
  'notice_unread',
] as const;
export type AnnouncementKind = string;
export type AnnouncementStatus = (typeof ANNOUNCEMENT_STATUSES)[number];
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];
export type AlertKind = (typeof ALERT_KINDS)[number];

const toNumber = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? Number.NaN : Number(value);
const toBool = ({ value }: { value: unknown }) =>
  value === 'true' || value === true ? true : value === 'false' || value === false ? false : value;

export class CreateAnnouncementDto {
  @ApiProperty({ enum: COMPOSE_KINDS, description: 'general cần BQL duyệt; urgent phát ngay' })
  @IsIn(COMPOSE_KINDS)
  kind!: string;

  @ApiProperty({ enum: SCOPES })
  @IsIn(SCOPES)
  scope!: AnnouncementScope;

  @ApiProperty({ required: false, example: '1', description: 'Bắt buộc với phạm vi tòa và tầng' })
  @IsOptional()
  @Matches(ID)
  building_id?: string;

  @ApiProperty({ required: false, example: 3, description: 'Bắt buộc với phạm vi tầng' })
  @IsOptional()
  @IsInt()
  @Min(-5)
  @Max(200)
  floor?: number;

  @ApiProperty({ required: false, example: '12', description: 'Bắt buộc với phạm vi căn' })
  @IsOptional()
  @Matches(ID)
  unit_id?: string;

  @ApiProperty({ example: 'Bảo trì thang máy' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(8000)
  body!: string;

  @ApiProperty({ required: false, description: 'Mặc định: lúc soạn' })
  @IsOptional()
  @IsISO8601({ strict: true })
  valid_from?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsISO8601({ strict: true })
  valid_until?: string;

  @ApiProperty({
    required: false,
    type: [String],
    description: 'Tệp đã tải lên (purpose notice_attachment), tối đa 5',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @Matches(ID, { each: true })
  attachment_file_ids?: string[];
}

export class RejectAnnouncementDto {
  @ApiProperty({ description: 'Lý do từ chối, không chứa dữ liệu cá nhân' })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;
}

export class CorrectAnnouncementDto {
  @ApiProperty({ enum: ['withdraw', 'correct'] })
  @IsIn(['withdraw', 'correct'])
  action!: 'withdraw' | 'correct';

  @ApiProperty({ description: 'Lý do thu hồi/đính chính, không chứa dữ liệu cá nhân' })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;

  @ApiProperty({ required: false, description: 'Bắt buộc khi action = correct' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @ApiProperty({ required: false, description: 'Bắt buộc khi action = correct' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(8000)
  body?: string;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @Matches(ID, { each: true })
  attachment_file_ids?: string[];
}

export class AttachmentDto {
  @ApiProperty() file_id!: string;
  @ApiProperty() mime_type!: string;
  @ApiProperty() size_bytes!: number;
}

export class AnnouncementDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: NOTICE_KINDS }) kind!: AnnouncementKind;
  @ApiProperty({ enum: SCOPES }) scope!: AnnouncementScope;
  @ApiProperty({ type: String, nullable: true }) building_id!: string | null;
  @ApiProperty({ type: Number, nullable: true }) floor!: number | null;
  @ApiProperty({ type: String, nullable: true }) unit_id!: string | null;
  @ApiProperty() title!: string;
  @ApiProperty() body!: string;
  @ApiProperty({ type: String, format: 'date-time' }) valid_from!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) valid_until!: string | null;
  @ApiProperty({ enum: ANNOUNCEMENT_STATUSES }) status!: AnnouncementStatus;
  @ApiProperty({ type: String, nullable: true }) corrects_announcement_id!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) published_at!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) paper_posted_at!:
    string | null;
  @ApiProperty({ type: String, format: 'date-time' }) created_at!: string;
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Chỉ cho cư dân: lúc người gọi đọc; null nếu chưa đọc',
  })
  read_at!: string | null;
  @ApiProperty({ type: [AttachmentDto] }) attachments!: AttachmentDto[];
}

export class AnnouncementListDto {
  @ApiProperty({ type: [AnnouncementDto] }) items!: AnnouncementDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}

export class ListAnnouncementsQuery {
  @ApiProperty({ required: false, enum: ANNOUNCEMENT_STATUSES })
  @IsOptional()
  @IsIn(ANNOUNCEMENT_STATUSES)
  status?: AnnouncementStatus;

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

export class PublishResultDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ANNOUNCEMENT_STATUSES }) status!: AnnouncementStatus;
  @ApiProperty({ description: 'Số người nhận đã chụp lúc phát hành' }) recipients!: number;
}

export class DeliveryDto {
  @ApiProperty() id!: string;
  @ApiProperty() residency_id!: string;
  @ApiProperty() person_id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty({ type: String, nullable: true, example: 'A-0305' }) unit_code!: string | null;
  @ApiProperty({ enum: ['in_app', 'sim_external'] }) channel!: string;
  @ApiProperty({ enum: DELIVERY_STATUSES }) status!: DeliveryStatus;
  @ApiProperty() attempts!: number;
  @ApiProperty({ type: String, nullable: true }) last_error!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) sent_at!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) delivered_at!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) read_at!: string | null;
}

export class DeliveryListDto {
  @ApiProperty({ type: [DeliveryDto] }) items!: DeliveryDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'number' },
    description: 'Tổng theo trạng thái trên toàn bộ người nhận (không theo trang)',
  })
  totals!: Record<string, number>;
}

export class ListDeliveriesQuery {
  @ApiProperty({ required: false, description: 'Chỉ dòng chưa đọc' })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  unread?: boolean;

  @ApiProperty({ required: false, enum: DELIVERY_STATUSES })
  @IsOptional()
  @IsIn(DELIVERY_STATUSES)
  status?: DeliveryStatus;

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

export class ReadResultDto {
  @ApiProperty() announcement_id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) read_at!: string;
}

export class UserNotificationDto {
  @ApiProperty() id!: string;
  @ApiProperty() kind!: string;
  @ApiProperty() title!: string;
  @ApiProperty() body!: string;
  @ApiProperty({ type: String, nullable: true }) link!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) created_at!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) read_at!: string | null;
}

export class UserNotificationPageDto {
  @ApiProperty({ type: [UserNotificationDto] }) items!: UserNotificationDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}

export class NotificationListDto {
  @ApiProperty({ type: [AnnouncementDto], description: 'Thông báo chung chưa đọc (cư dân)' })
  items!: AnnouncementDto[];
  @ApiProperty({ type: UserNotificationPageDto, description: 'Thông báo cá nhân, mới nhất trước' })
  personal!: UserNotificationPageDto;
  @ApiProperty({ description: 'Số chưa đọc: thông báo chung cộng cá nhân' }) unread_count!: number;
}

export class ListMyNotificationsQuery {
  @ApiProperty({ required: false, description: 'Con trỏ trang của thông báo cá nhân' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  cursor?: string;

  @ApiProperty({ required: false, default: DEFAULT_LIMIT, maximum: MAX_LIMIT })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit?: number;

  @ApiProperty({ required: false, type: Boolean })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  unread_only?: boolean;
}

export class UnreadCountDto {
  @ApiProperty() unread_count!: number;
}

export class UserNotificationReadDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) read_at!: string;
}

export class ReadAllResultDto {
  @ApiProperty() updated!: number;
}

export class StaffAlertDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ALERT_KINDS }) kind!: AlertKind;
  @ApiProperty() object_type!: string;
  @ApiProperty() object_id!: string;
  @ApiProperty({ type: String, nullable: true }) building_id!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) created_at!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) read_at!: string | null;
}

export class StaffAlertListDto {
  @ApiProperty({ type: [StaffAlertDto] }) items!: StaffAlertDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
  @ApiProperty() unread_count!: number;
}

export class ListAlertsQuery {
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  unread?: boolean;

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

export class CreateResidencyReviewDto {
  @ApiProperty({ example: '1' })
  @Matches(ID)
  building_id!: string;
}

export class ResidencyReviewDto {
  @ApiProperty() building_id!: string;
  @ApiProperty({ example: '2026-11-02' }) reviewed_on!: string;
  @ApiProperty({ example: '2027-02-02' }) next_due_on!: string;
}

export class StaffAlertReadDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) read_at!: string;
}
