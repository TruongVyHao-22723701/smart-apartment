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
import { ID } from './tkt.dto';

/** DBML enum `incident_status`. */
export const INCIDENT_STATUSES = [
  'open',
  'in_progress',
  'pending_downgrade',
  'recovered',
  'closed',
  'downgraded',
] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

/**
 * Incident types the form offers (a code list, not a business threshold). Which of them need an
 * outside clearance is the configuration key `incident.external_clearance_types` (D-077).
 */
export const INCIDENT_TYPES = [
  'power_outage',
  'water_outage',
  'lift_failure',
  'flood',
  'fire',
  'rescue',
  'serious_hazard',
  'other',
] as const;
export type IncidentType = (typeof INCIDENT_TYPES)[number];

export const INCIDENT_DEFAULT_LIMIT = 25;
export const INCIDENT_MAX_LIMIT = 100;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const toNumber = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? Number.NaN : Number(value);
const toBool = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

export class OpenIncidentDto {
  @ApiProperty({ description: 'Tòa nhà; phải nằm trong phạm vi của người mở' })
  @Matches(ID)
  building_id!: string;
  @ApiProperty({ enum: INCIDENT_TYPES })
  @IsIn(INCIDENT_TYPES)
  incident_type!: IncidentType;
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  location_text?: string;
  @ApiProperty({ description: 'Người phụ trách ngay khi tạo: nhân viên của tòa (FR-EMG-01)' })
  @Matches(ID)
  lead_user_id!: string;
  @ApiProperty({
    required: false,
    description: 'Bắt buộc khi người mở không phải Trưởng/phó BQL và giao cho người khác (D-066)',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  assign_reason?: string;
  @ApiProperty({ required: false, description: 'Diễn biến đầu tiên (tùy chọn)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  first_step?: string;
}

export class LogIncidentDto {
  @ApiProperty({ description: 'Văn bản tự do, có thể chứa PII; không vào audit/log (D-022)' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  step_text!: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  evidence_file_id?: string;
  @ApiProperty({ required: false, description: 'Nhập bù (NFR-13): bắt buộc kèm occurred_at' })
  @IsOptional()
  @IsBoolean()
  is_backfill?: boolean;
  @ApiProperty({
    required: false,
    description: 'Thời điểm thực tế (ISO 8601); chỉ khi is_backfill = true',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  occurred_at?: string;
  @ApiProperty({
    required: false,
    description: 'Đánh dấu tệp bằng chứng là xác nhận an toàn của bên ngoài (cần evidence_file_id)',
  })
  @IsOptional()
  @IsBoolean()
  external_clearance?: boolean;
  @ApiProperty({
    required: false,
    description:
      'Chỉ Trưởng/phó BQL: nội dung thông báo khẩn gửi cư dân của tòa (không chứa dữ liệu cá nhân), tách khỏi step_text',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  resident_notice?: string;
}

export class CloseIncidentDto {
  @ApiProperty({
    required: false,
    description: 'Loại cần xác nhận ngoài: bằng chứng BQL đã xem; lệch thì 409 CLEARANCE_MISMATCH',
  })
  @IsOptional()
  @Matches(ID)
  clearance_file_id?: string;
}

export class AssignResponderDto {
  @ApiProperty()
  @Matches(ID)
  user_id!: string;
  @ApiProperty({
    required: false,
    description: 'Bắt buộc khi người mở phân công lúc BQL vắng (D-066)',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  reason?: string;
}

export class DesignateConfirmerDto {
  @ApiProperty()
  @Matches(ID)
  user_id!: string;
}

export class ConfirmerDto {
  @ApiProperty({ description: 'Mã tài khoản BQL hoặc Kỹ thuật' }) user_id!: string;
  @ApiProperty({ type: String, nullable: true }) full_name!: string | null;
}

export class ConfirmerListDto {
  @ApiProperty({ type: [ConfirmerDto] }) items!: ConfirmerDto[];
}

export class LinkTicketDto {
  @ApiProperty()
  @Matches(ID)
  ticket_id!: string;
}

export class DowngradeRequestDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  reason!: string;
}

export class ReopenIncidentDto {
  @ApiProperty({ description: 'Lý do mở lại xử lý (bắt buộc)' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  reason!: string;
}

export class DowngradeDecisionDto {
  @ApiProperty({ enum: ['approve', 'reject'] })
  @IsIn(['approve', 'reject'])
  decision!: 'approve' | 'reject';
  @ApiProperty({
    required: false,
    description: 'Khi duyệt loại cần xác nhận ngoài: bằng chứng đã xem',
  })
  @IsOptional()
  @Matches(ID)
  clearance_file_id?: string;
  @ApiProperty({ description: 'Lý do quyết định (bắt buộc)' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  reason!: string;
}

export class ReportIncidentDto {
  @ApiProperty({
    required: false,
    description: 'Cư dân: bắt buộc; nhân viên: chọn căn hoặc building_id (khu công cộng)',
  })
  @IsOptional()
  @Matches(ID)
  unit_id?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  building_id?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  residency_id?: string;
  @ApiProperty({ description: 'Mô tả tự do, có thể chứa PII; không gửi AI ngoài (D-022)' })
  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(4000)
  description!: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  location_text?: string;
}

export class ListIncidentsQuery {
  @ApiProperty({ required: false, enum: INCIDENT_STATUSES })
  @IsOptional()
  @IsIn(INCIDENT_STATUSES)
  status?: IncidentStatus;
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  building_id?: string;
  @ApiProperty({ required: false, default: INCIDENT_DEFAULT_LIMIT, maximum: INCIDENT_MAX_LIMIT })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(INCIDENT_MAX_LIMIT)
  limit?: number;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  cursor?: string;
  @ApiProperty({ required: false, description: 'Chỉ sự cố chưa đóng' })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  active?: boolean;
}

export class IncidentLogDto {
  @ApiProperty() id!: string;
  @ApiProperty() step_text!: string;
  @ApiProperty({ nullable: true, type: String }) evidence_file_id!: string | null;
  @ApiProperty() actor_id!: string;
  @ApiProperty({ description: 'Thời điểm thực tế' }) actual_at!: string;
  @ApiProperty() recorded_at!: string;
  @ApiProperty() is_backfill!: boolean;
}

export class IncidentResponderDto {
  @ApiProperty() user_id!: string;
  @ApiProperty() assigned_by!: string;
  @ApiProperty({ nullable: true, type: String }) assigned_reason!: string | null;
  @ApiProperty() assigned_at!: string;
}

export class IncidentDto {
  @ApiProperty() id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty() incident_type!: string;
  @ApiProperty({ nullable: true, type: String }) location_text!: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Ẩn với BQT (chỉ tổng hợp)' })
  lead_user_id!: string | null;
  @ApiProperty({ enum: INCIDENT_STATUSES }) status!: IncidentStatus;
  @ApiProperty({ nullable: true, type: String }) ticket_id!: string | null;
  @ApiProperty({ nullable: true, type: String }) opened_by!: string | null;
  @ApiProperty({ nullable: true, type: String }) recovery_confirmer_id!: string | null;
  @ApiProperty() requires_external_clearance!: boolean;
  @ApiProperty({ nullable: true, type: String }) clearance_file_id!: string | null;
  @ApiProperty({ nullable: true, type: String }) downgrade_requested_by!: string | null;
  @ApiProperty({ nullable: true, type: String }) downgrade_reason!: string | null;
  @ApiProperty({ nullable: true, type: String }) recovery_confirmed_by!: string | null;
  @ApiProperty({ nullable: true, type: String }) recovery_confirmed_at!: string | null;
  @ApiProperty() opened_at!: string;
  @ApiProperty({ nullable: true, type: String }) closed_at!: string | null;
}

export class IncidentDetailDto extends IncidentDto {
  @ApiProperty({ type: [IncidentResponderDto] }) responders!: IncidentResponderDto[];
  @ApiProperty({ type: [IncidentLogDto] }) log!: IncidentLogDto[];
  @ApiProperty({ type: [String], description: 'Ticket đã liên kết vào hồ sơ' })
  linked_ticket_ids!: string[];
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Người gắn bằng chứng xác nhận ngoài hiện tại (từ nhật ký)',
  })
  clearance_set_by!: string | null;
  @ApiProperty({ nullable: true, type: String }) clearance_set_at!: string | null;
}

export class IncidentListDto {
  @ApiProperty({ type: [IncidentDto] }) items!: IncidentDto[];
  @ApiProperty({ nullable: true, type: String }) next_cursor!: string | null;
}

export class ManagementContactsDto {
  @ApiProperty({ nullable: true, type: String, description: 'Số trực 24/24 (cấu hình)' })
  hotline!: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Điện thoại văn phòng BQL (cấu hình)' })
  office_phone!: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Giờ làm việc của văn phòng BQL' })
  office_hours!: string | null;
  @ApiProperty({ description: 'Nhắc: việc khẩn gọi số trực, không nhắn qua hệ thống (BR-715)' })
  notice!: string;
}

export class EmergencyContactDto {
  @ApiProperty({ nullable: true, type: String, description: 'Số điện thoại trực (cấu hình)' })
  phone!: string | null;
  @ApiProperty({ description: 'Nhắc: kênh khẩn chính là điện thoại trực, ngoài hệ thống (BR-715)' })
  notice!: string;
}
