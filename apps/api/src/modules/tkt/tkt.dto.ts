import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  Max,
  MinLength,
} from 'class-validator';

/** DBML enums ticket_status, ticket_scope, wo_status (on_hold/cancelled wait for CR-002). */
export const TICKET_STATUSES = [
  'new',
  'triaged',
  'assigned',
  'in_progress',
  'waiting_material',
  'pending_confirm',
  'closed',
  'reopened',
] as const;
export const TICKET_SCOPES = ['internal', 'warranty', 'common', 'outside'] as const;
export const WO_STATUSES = ['assigned', 'in_progress', 'submitted', 'confirmed'] as const;
export const PRIORITIES = ['urgent', 'high', 'normal'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export type TicketScope = (typeof TICKET_SCOPES)[number];
export type WoStatus = (typeof WO_STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];

export const ID = /^\d{1,18}$/;
export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;
const ID_PATTERN = ID.source;

const toNumber = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? Number.NaN : Number(value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateTicketDto {
  @ApiProperty({
    required: false,
    description: 'Bắt buộc với cư dân; nhân viên có thể bỏ trống cho khu vực công cộng',
  })
  @IsOptional()
  @Matches(ID)
  unit_id?: string;
  @ApiProperty({
    required: false,
    description: 'Chỉ khi nhân viên nhập hộ khu vực công cộng (không có unit_id)',
  })
  @IsOptional()
  @Matches(ID)
  building_id?: string;
  @ApiProperty({
    required: false,
    description: 'Người gửi, khi cư dân có nhiều quan hệ trên căn (chỉ cư dân)',
  })
  @IsOptional()
  @Matches(ID)
  residency_id?: string;
  @ApiProperty({ description: 'Văn bản tự do, có thể chứa PII; không gửi AI ngoài (D-022)' })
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
  @ApiProperty({ required: false, enum: PRIORITIES })
  @IsOptional()
  @IsIn(PRIORITIES)
  priority_selected?: Priority;
  @ApiProperty({
    required: false,
    description: 'Nhóm sự cố cư dân chọn (gợi ý AI hoặc tự chọn); CSKH xác nhận khi tiếp nhận',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(/^[a-z_]{2,40}$/)
  category?: string;
  @ApiProperty({
    required: false,
    type: [String],
    description: 'Ảnh đã tải lên (purpose ticket_photo)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @Matches(ID, { each: true })
  attachment_file_ids?: string[];
}

export class PatchTicketDto {
  @ApiProperty({ required: false, enum: TICKET_SCOPES })
  @IsOptional()
  @IsIn(TICKET_SCOPES)
  scope?: TicketScope;
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  category?: string;
  @ApiProperty({ required: false, enum: PRIORITIES })
  @IsOptional()
  @IsIn(PRIORITIES)
  priority?: Priority;
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  location_text?: string;
  @ApiProperty({
    required: false,
    description: 'Bắt buộc khi scope=outside (hướng dẫn rồi đóng) hoặc spam',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  guidance?: string;
  @ApiProperty({ required: false, description: 'Đóng với lý do spam/giả (EX-705); cần guidance' })
  @IsOptional()
  @IsBoolean()
  spam?: boolean;
}

export class AssignTicketDto {
  @ApiProperty({ required: false, description: 'Kỹ thuật (TECH) của tòa; tạo work order' })
  @IsOptional()
  @Matches(ID)
  assignee_id?: string;
  @ApiProperty({
    required: false,
    description: 'Người phụ trách ngoài (nhà thầu/đội CĐT), BQL cập nhật hộ',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  external_party?: string;
  @ApiProperty({ required: false, description: 'Thời gian dự kiến hoàn tất (ISO) khi giao ngoài' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2}))?$/)
  expected_at?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(20)
  shift?: string;
}

export class ProgressDto {
  @ApiProperty({ enum: ['start', 'wait_material', 'resume', 'done'] })
  @IsIn(['start', 'wait_material', 'resume', 'done'])
  action!: 'start' | 'wait_material' | 'resume' | 'done';
  @ApiProperty({ required: false, description: 'Bắt buộc khi wait_material' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  waiting_reason?: string;
  @ApiProperty({ required: false, example: '2026-11-10', description: 'Ngày dự kiến có vật tư' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  waiting_until?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  result?: string;
  @ApiProperty({ required: false, description: 'Ảnh trước (purpose wo_photo); bắt buộc khi done' })
  @IsOptional()
  @Matches(ID)
  before_file_id?: string;
  @ApiProperty({ required: false, description: 'Ảnh sau (purpose wo_photo); bắt buộc khi done' })
  @IsOptional()
  @Matches(ID)
  after_file_id?: string;
}

export class HandoverCheckDto {
  @ApiProperty({ description: 'true = đạt, chuyển Chờ xác nhận; false = trả lại làm lại' })
  @IsBoolean()
  passed!: boolean;
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class ReopenDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  reason!: string;
}

export class ConfirmTicketDto {
  @ApiProperty({ required: false, minimum: 1, maximum: 5, description: 'Đánh giá của cư dân' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  rating_comment?: string;
}

export const COMMENT_ROLES = ['RESIDENT', 'ADMIN_CSKH', 'BQL_HEAD', 'TECH'] as const;
export type CommentRole = (typeof COMMENT_ROLES)[number];

export class CreateTicketCommentDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  body!: string;
}

export class TicketCommentDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: COMMENT_ROLES }) author_role!: CommentRole;
  @ApiProperty({ description: 'Bình luận của chính người đang xem' }) mine!: boolean;
  @ApiProperty() body!: string;
  @ApiProperty() created_at!: string;
}

export class TicketCommentListDto {
  @ApiProperty({ type: [TicketCommentDto] }) items!: TicketCommentDto[];
  @ApiProperty({ description: 'false khi phản ánh đã đóng: chỉ đọc' }) can_comment!: boolean;
}

export class MergeDto {
  @ApiProperty({ description: 'Ticket gốc (cùng tòa, đang mở)' })
  @Matches(ID)
  parent_ticket_id!: string;
}

export class ContractorRecordDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  contractor_name!: string;
  @ApiProperty({ description: 'Biên bản/ảnh đã tải lên (purpose contractor_report)' })
  @Matches(ID)
  report_file_id!: string;
  @ApiProperty({ required: false, description: 'Cập nhật người phụ trách ngoài' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  external_party?: string;
}

export class ListTicketsQuery {
  @ApiProperty({ required: false, enum: TICKET_STATUSES })
  @IsOptional()
  @IsIn(TICKET_STATUSES)
  status?: TicketStatus;
  @ApiProperty({ required: false, description: 'Chỉ ticket chờ tiếp nhận: Mới và Mở lại' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === 'true' || value === true)
  @IsBoolean()
  intake?: boolean;
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  unit_id?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  building_id?: string;
  @ApiProperty({ required: false, description: 'Chỉ ticket quá hạn' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === 'true' || value === true)
  @IsBoolean()
  overdue?: boolean;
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

export class ReportQuery {
  @ApiProperty({ enum: ['week', 'month'] })
  @IsIn(['week', 'month'])
  period!: 'week' | 'month';
  @ApiProperty({
    required: false,
    example: '2026-11-02',
    description: 'Một ngày trong kỳ; mặc định hôm nay',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  building_id?: string;
}

export class StatusHistoryDto {
  @ApiProperty({ type: String, nullable: true, enum: TICKET_STATUSES })
  from_status!: TicketStatus | null;
  @ApiProperty({ enum: TICKET_STATUSES }) to_status!: TicketStatus;
  @ApiProperty({ type: String, nullable: true }) actor_id!: string | null;
  @ApiProperty({ type: String, nullable: true }) reason!: string | null;
  @ApiProperty() at!: string;
}

export class WorkOrderDto {
  @ApiProperty() id!: string;
  @ApiProperty() assignee_id!: string;
  @ApiProperty({ enum: WO_STATUSES }) status!: WoStatus;
  @ApiProperty({ type: String, nullable: true }) shift!: string | null;
  @ApiProperty({ type: String, nullable: true }) result!: string | null;
  @ApiProperty({ type: String, nullable: true }) before_file_id!: string | null;
  @ApiProperty({ type: String, nullable: true }) after_file_id!: string | null;
  @ApiProperty() created_at!: string;
}

export class TicketDto {
  @ApiProperty() id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty({ type: String, nullable: true }) unit_id!: string | null;
  @ApiProperty({ type: String, nullable: true }) location_text!: string | null;
  @ApiProperty() description!: string;
  @ApiProperty({ type: String, nullable: true }) category!: string | null;
  @ApiProperty({ type: String, nullable: true, enum: PRIORITIES })
  priority_selected!: Priority | null;
  @ApiProperty({ type: String, nullable: true, enum: PRIORITIES }) priority!: Priority | null;
  @ApiProperty({ type: String, nullable: true, enum: TICKET_SCOPES }) scope!: TicketScope | null;
  @ApiProperty({ enum: TICKET_STATUSES }) status!: TicketStatus;
  @ApiProperty({ type: String, nullable: true }) parent_ticket_id!: string | null;
  @ApiProperty({ type: String, nullable: true }) external_party!: string | null;
  @ApiProperty({ type: String, nullable: true }) due_at!: string | null;
  @ApiProperty({ type: String, nullable: true }) waiting_reason!: string | null;
  @ApiProperty({ type: String, nullable: true }) waiting_until!: string | null;
  @ApiProperty({ type: String, nullable: true }) confirm_deadline_at!: string | null;
  @ApiProperty({ type: String, nullable: true }) reopen_until!: string | null;
  @ApiProperty({ type: String, nullable: true }) closed_reason!: string | null;
  @ApiProperty({ type: Number, nullable: true }) rating!: number | null;
  @ApiProperty({ type: String, nullable: true }) rating_comment!: string | null;
  @ApiProperty({ type: String, nullable: true }) handover_checked_at!: string | null;
  @ApiProperty() overdue!: boolean;
  @ApiProperty() created_at!: string;
  @ApiProperty() row_version!: number;
  @ApiProperty({ type: [String], description: 'Ảnh đính kèm (file id)' })
  attachment_file_ids!: string[];
}

export class TicketDetailDto extends TicketDto {
  @ApiProperty({ type: [StatusHistoryDto] }) history!: StatusHistoryDto[];
  @ApiProperty({ type: [WorkOrderDto] }) work_orders!: WorkOrderDto[];
}

export class TicketListDto {
  @ApiProperty({ type: [TicketDto] }) items!: TicketDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}

export class AssigneeDto {
  @ApiProperty({ description: 'Mã tài khoản Kỹ thuật' }) id!: string;
  @ApiProperty({ type: String, nullable: true }) full_name!: string | null;
}

export class AssigneeListDto {
  @ApiProperty({ type: [AssigneeDto] }) items!: AssigneeDto[];
}

export class ContractorRecordViewDto {
  @ApiProperty() id!: string;
  @ApiProperty() ticket_id!: string;
  @ApiProperty() entered_at!: string;
}

export class CountByDto {
  @ApiProperty() key!: string;
  @ApiProperty() count!: number;
}

export class TicketReportDto {
  @ApiProperty({ example: '2026-11-02' }) from!: string;
  @ApiProperty({ example: '2026-11-08' }) to!: string;
  @ApiProperty() created!: number;
  @ApiProperty() closed!: number;
  @ApiProperty({ type: [CountByDto] }) by_category!: CountByDto[];
  @ApiProperty({ type: [CountByDto] }) by_scope!: CountByDto[];
  @ApiProperty({
    type: [CountByDto],
    description: 'Mọi ticket trong phạm vi theo trạng thái hiện tại (không lọc theo kỳ)',
  })
  by_status!: CountByDto[];
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Giờ xử lý trung bình của ticket đóng trong kỳ',
  })
  avg_resolution_hours!: number | null;
  @ApiProperty({ description: 'Ticket mở đang quá hạn' }) overdue_open!: number;
  @ApiProperty({ description: 'Ticket bảo hành CĐT chưa đóng' }) warranty_open!: number;
}

export { ID_PATTERN };
