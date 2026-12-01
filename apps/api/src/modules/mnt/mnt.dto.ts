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
  MinLength,
  ValidateNested,
} from 'class-validator';
import { SHIFT_FALLBACK } from './asset-qr.settings';
import { ID, MAX_LIMIT } from './mnt.common';

export const TASK_STATUSES = ['due', 'assigned', 'submitted', 'done', 'overdue'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const APPROVAL_STATES = ['pending', 'approved', 'rejected', 'cancelled'] as const;
export const CHANGE_ACTIONS = ['create', 'update', 'end'] as const;
export const WO_STATUSES = ['assigned', 'in_progress', 'submitted', 'confirmed'] as const;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const toNumber = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? Number.NaN : Number(value);
const toBool = ({ value }: { value: unknown }) => value === 'true' || value === true;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

class PageQuery {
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

// ------------------------------------------------------------------ assets

export class ListAssetsQuery extends PageQuery {
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  building_id?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  active?: boolean;
}

export class AssetDto {
  @ApiProperty() id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty({ nullable: true, type: String }) area!: string | null;
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
  @ApiProperty() active!: boolean;
  @ApiProperty({ nullable: true, type: String, example: '2026-11-07' }) ended_on!: string | null;
}

export class AssetListDto {
  @ApiProperty({ type: [AssetDto] }) items!: AssetDto[];
  @ApiProperty({ nullable: true, type: String }) next_cursor!: string | null;
}

// ----------------------------------------------------------- asset changes

export class AssetChangeRequestDto {
  @ApiProperty({ enum: CHANGE_ACTIONS })
  @IsIn(CHANGE_ACTIONS)
  action!: (typeof CHANGE_ACTIONS)[number];
  @ApiProperty({ required: false, description: 'Bắt buộc khi action = create' })
  @IsOptional()
  @Matches(ID)
  building_id?: string;
  @ApiProperty({ required: false, description: 'Bắt buộc khi action = update hoặc end' })
  @IsOptional()
  @Matches(ID)
  asset_id?: string;
  @ApiProperty({ required: false, description: 'Mã thiết bị trong tòa (chỉ khi create)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  code?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  area?: string;
}

export class ListAssetChangesQuery extends PageQuery {
  @ApiProperty({ required: false, enum: APPROVAL_STATES })
  @IsOptional()
  @IsIn(APPROVAL_STATES)
  status?: (typeof APPROVAL_STATES)[number];
}

export class AssetChangeDto {
  @ApiProperty() id!: string;
  @ApiProperty({ nullable: true, type: String }) asset_id!: string | null;
  @ApiProperty() building_id!: string;
  @ApiProperty({ enum: CHANGE_ACTIONS }) action!: (typeof CHANGE_ACTIONS)[number];
  @ApiProperty({ type: 'object', additionalProperties: true }) proposed!: Record<string, unknown>;
  @ApiProperty({ enum: APPROVAL_STATES }) status!: (typeof APPROVAL_STATES)[number];
  @ApiProperty() requested_by!: string;
  @ApiProperty({ example: '2026-11-07T03:00:00.000Z' }) created_at!: string;
}

export class AssetChangeListDto {
  @ApiProperty({ type: [AssetChangeDto] }) items!: AssetChangeDto[];
  @ApiProperty({ nullable: true, type: String }) next_cursor!: string | null;
}

/** Decision on an approval step; omitted `decision` means approve. */
export class DecisionDto {
  @ApiProperty({ required: false, enum: ['approved', 'rejected'] })
  @IsOptional()
  @IsIn(['approved', 'rejected'])
  decision?: 'approved' | 'rejected';
  @ApiProperty({ required: false, description: 'Bắt buộc khi từ chối; không chứa dữ liệu cá nhân' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reason?: string;
}

// ------------------------------------------------------------------- plans

export class ChecklistItemInputDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  text!: string;
  @ApiProperty({ required: false, default: false })
  @IsOptional()
  @IsBoolean()
  photo_required?: boolean;
}

export class CreatePlanDto {
  @ApiProperty()
  @Matches(ID)
  asset_id!: string;
  @ApiProperty({ description: 'Chu kỳ, số ngày' })
  @IsInt()
  @Min(1)
  @Max(3650)
  interval_days!: number;
  @ApiProperty({ example: '2026-11-10', description: 'Ngày hiệu lực, không trước hôm nay' })
  @Matches(DATE)
  effective_from!: string;
  // Only codes that can open a scan: any other one would leave the work order closed for good (FR-QR-02).
  @ApiProperty({
    required: false,
    enum: Object.keys(SHIFT_FALLBACK),
    description: 'Mã ca giao việc (shift.<mã>); bỏ trống = cả ngày',
  })
  @IsOptional()
  @IsIn(Object.keys(SHIFT_FALLBACK))
  shift?: string;
  @ApiProperty({ required: false, description: 'Tên checklist; mặc định theo thiết bị' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  checklist_name?: string;
  @ApiProperty({ type: [ChecklistItemInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ChecklistItemInputDto)
  items!: ChecklistItemInputDto[];
}

export class ListPlansQuery extends PageQuery {
  @ApiProperty({ required: false, enum: APPROVAL_STATES })
  @IsOptional()
  @IsIn(APPROVAL_STATES)
  status?: (typeof APPROVAL_STATES)[number];
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  asset_id?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  building_id?: string;
}

export class ChecklistItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() seq!: number;
  @ApiProperty() text!: string;
  @ApiProperty() photo_required!: boolean;
}

export class PlanDto {
  @ApiProperty() id!: string;
  @ApiProperty() asset_id!: string;
  @ApiProperty() asset_code!: string;
  @ApiProperty() asset_name!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty() interval_days!: number;
  @ApiProperty({ example: '2026-11-10' }) effective_from!: string;
  @ApiProperty({ nullable: true, type: String }) shift!: string | null;
  @ApiProperty({ enum: APPROVAL_STATES }) status!: (typeof APPROVAL_STATES)[number];
  @ApiProperty({ nullable: true, enum: [1, 2], type: Number, description: 'Bước duyệt đang chờ' })
  pending_step!: 1 | 2 | null;
  @ApiProperty({ nullable: true, type: String, description: 'Lý do từ chối' })
  reject_reason!: string | null;
  @ApiProperty() created_by!: string;
  @ApiProperty() checklist_name!: string;
  @ApiProperty({ type: [ChecklistItemDto] }) items!: ChecklistItemDto[];
}

export class PlanListDto {
  @ApiProperty({ type: [PlanDto] }) items!: PlanDto[];
  @ApiProperty({ nullable: true, type: String }) next_cursor!: string | null;
}

// ------------------------------------------------------------------- tasks

export class ListTasksQuery extends PageQuery {
  @ApiProperty({ required: false, enum: TASK_STATUSES })
  @IsOptional()
  @IsIn(TASK_STATUSES)
  status?: TaskStatus;
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  building_id?: string;
  @ApiProperty({ required: false, example: '2026-11-01' })
  @IsOptional()
  @Matches(DATE)
  from?: string;
  @ApiProperty({ required: false, example: '2026-11-30' })
  @IsOptional()
  @Matches(DATE)
  to?: string;
  @ApiProperty({ required: false, description: 'Chỉ việc quá hạn' })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  overdue?: boolean;
}

export class TaskDto {
  @ApiProperty() id!: string;
  @ApiProperty() plan_id!: string;
  @ApiProperty() asset_id!: string;
  @ApiProperty() asset_code!: string;
  @ApiProperty() asset_name!: string;
  @ApiProperty({ nullable: true, type: String }) asset_area!: string | null;
  @ApiProperty() building_id!: string;
  @ApiProperty({ example: '2026-11-07' }) due_date!: string;
  @ApiProperty({ nullable: true, type: String }) shift!: string | null;
  @ApiProperty({ enum: TASK_STATUSES }) status!: TaskStatus;
  @ApiProperty({ nullable: true, type: String }) assignee_id!: string | null;
  @ApiProperty({ nullable: true, type: String }) work_order_id!: string | null;
  @ApiProperty({ description: 'Đã quá hạn (đến hạn trước hôm nay, chưa nộp)' }) overdue!: boolean;
}

export class TaskListDto {
  @ApiProperty({ type: [TaskDto] }) items!: TaskDto[];
  @ApiProperty({ nullable: true, type: String }) next_cursor!: string | null;
}

// ------------------------------------------------------------ work orders

export class ChecklistAnswerDto {
  @ApiProperty()
  @Matches(ID)
  item_id!: string;
  @ApiProperty({ description: 'false = không đạt, sinh ticket liên kết (FR-MNT-08)' })
  @IsBoolean()
  passed!: boolean;
  @ApiProperty({ required: false, description: 'Ảnh đã tải lên (purpose checklist_photo)' })
  @IsOptional()
  @Matches(ID)
  photo_file_id?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class SubmitChecklistDto {
  @ApiProperty({ type: [ChecklistAnswerDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ChecklistAnswerDto)
  results!: ChecklistAnswerDto[];
  @ApiProperty({ required: false, description: 'Ghi chú chung của lần bảo trì' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  result?: string;
}

export class ChecklistResultDto {
  @ApiProperty() item_id!: string;
  @ApiProperty() seq!: number;
  @ApiProperty() text!: string;
  @ApiProperty() photo_required!: boolean;
  @ApiProperty({ nullable: true, type: Boolean }) passed!: boolean | null;
  @ApiProperty({ nullable: true, type: String }) photo_file_id!: string | null;
  @ApiProperty({ nullable: true, type: String }) linked_ticket_id!: string | null;
  @ApiProperty({ nullable: true, type: String }) note!: string | null;
}

export class ContractorRecordViewDto {
  @ApiProperty() id!: string;
  @ApiProperty() work_order_id!: string;
  @ApiProperty() contractor_name!: string;
  @ApiProperty() report_file_id!: string;
  @ApiProperty({ example: '2026-11-07T03:00:00.000Z' }) entered_at!: string;
}

export class WorkOrderDetailDto {
  @ApiProperty() id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty({ enum: WO_STATUSES }) status!: (typeof WO_STATUSES)[number];
  @ApiProperty({ nullable: true, type: String }) shift!: string | null;
  @ApiProperty() assignee_id!: string;
  @ApiProperty({ nullable: true, type: String }) result!: string | null;
  @ApiProperty({ nullable: true, type: String }) confirmed_by!: string | null;
  @ApiProperty({ description: 'Mở bằng nhập mã tay vì QR hỏng (FR-QR-03)' }) qr_exception!: boolean;
  @ApiProperty({ nullable: true, type: String, description: 'Người xác nhận ngoại lệ QR' })
  qr_exception_confirmed_by!: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Ảnh chụp thay cho quét QR' })
  qr_photo_file_id!: string | null;
  @ApiProperty({ type: TaskDto }) task!: TaskDto;
  @ApiProperty({ type: [ChecklistResultDto] }) checklist!: ChecklistResultDto[];
  @ApiProperty({ type: [ContractorRecordViewDto] }) contractor_records!: ContractorRecordViewDto[];
}

export class ContractorRecordInputDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  contractor_name!: string;
  @ApiProperty({ description: 'Biên bản/ảnh đã tải lên (purpose contractor_report)' })
  @Matches(ID)
  report_file_id!: string;
}

// ------------------------------------------------------------------ report

export class MaintenanceReportQuery {
  @ApiProperty({ example: '2026-11-01', description: 'Ngày đến hạn từ (gồm)' })
  @Matches(DATE)
  from!: string;
  @ApiProperty({ example: '2026-11-30', description: 'Ngày đến hạn đến (gồm)' })
  @Matches(DATE)
  to!: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  building_id?: string;
}

export class MaintenanceReportDto {
  @ApiProperty() from!: string;
  @ApiProperty() to!: string;
  @ApiProperty({ description: 'Số việc đã đến hạn trong khoảng (due_date ≤ hôm nay)' })
  total_due!: number;
  @ApiProperty({ description: 'Số việc từng bị đánh dấu quá hạn (overdue_at có giá trị)' })
  overdue!: number;
  @ApiProperty({ description: 'overdue / total_due, 0 khi chưa có việc' }) overdue_rate!: number;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'number' } })
  by_status!: Record<string, number>;
}
