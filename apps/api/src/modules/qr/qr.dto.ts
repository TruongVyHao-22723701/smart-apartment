import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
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
} from 'class-validator';

/** DBML enums `pass_kind` and `pass_status`. */
export const PASS_KINDS = ['guest', 'shipper', 'move', 'construction'] as const;
export const PASS_STATUSES = ['pending', 'active', 'exhausted', 'revoked', 'expired'] as const;
/** What a resident may create by hand; `move` and `construction` come from an approved move request (S14-2). */
export const SELF_PASS_KINDS = ['guest', 'shipper'] as const;
export type PassKind = (typeof PASS_KINDS)[number];
export type PassStatus = (typeof PASS_STATUSES)[number];

export const ID = /^\d{1,18}$/;
export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;

const toNumber = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? Number.NaN : Number(value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateAccessPassDto {
  @ApiProperty({ description: 'Căn tạo QR (quan hệ cư trú hiệu lực của người gọi)' })
  @Matches(ID)
  unit_id!: string;
  @ApiProperty({ enum: SELF_PASS_KINDS })
  @IsIn(SELF_PASS_KINDS)
  kind!: 'guest' | 'shipper';
  @ApiProperty({ required: false, description: 'Tên khách / ghi chú (PII)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  guest_label?: string;
  @ApiProperty({ required: false, description: 'G12: số người đi cùng (1..50)' })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(50)
  guest_count?: number;
  @ApiProperty({ required: false, description: 'G12: biển số xe khách (PII), bảo vệ xem lúc quét' })
  @IsOptional()
  @Transform(trim)
  @Matches(/^[A-Za-z0-9 .-]{4,15}$/)
  guest_plate?: string;
  @ApiProperty({
    required: false,
    description: 'G12: mục đích ghé thăm (không ghi dữ liệu cá nhân)',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  visit_purpose?: string;
  @ApiProperty({
    required: false,
    description: 'Hạn tính từ lúc tạo (giờ); bỏ trống = mặc định cấu hình',
  })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(8760)
  valid_hours?: number;
  @ApiProperty({ required: false, description: 'Số lượt vào; shipper luôn một lượt' })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(1000)
  uses?: number;
  @ApiProperty({ required: false, description: 'Cổng; bỏ trống = mọi cổng của tòa' })
  @IsOptional()
  @Matches(ID)
  gate_id?: string;
  @ApiProperty({
    required: false,
    description: 'Chỉ cần khi người gọi có nhiều quan hệ hiệu lực trên căn',
  })
  @IsOptional()
  @Matches(ID)
  residency_id?: string;
}

export class RevokeAccessPassDto {
  @ApiProperty({
    required: false,
    description: 'Bắt buộc khi BQL thu hồi QR của người khác (REASON_REQUIRED)',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  reason?: string;
}

export class ListAccessPassesQuery {
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  unit_id?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  building_id?: string;
  @ApiProperty({
    required: false,
    enum: PASS_STATUSES,
    description: 'Trạng thái hiệu lực (đã tính hạn/lượt)',
  })
  @IsOptional()
  @IsIn(PASS_STATUSES)
  status?: PassStatus;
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

export class AccessPassDto {
  @ApiProperty() id!: string;
  @ApiProperty() unit_id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty({ enum: PASS_KINDS }) kind!: PassKind;
  @ApiProperty({ type: String, nullable: true }) guest_label!: string | null;
  @ApiProperty({ type: Number, nullable: true }) guest_count!: number | null;
  @ApiProperty({ type: String, nullable: true }) guest_plate!: string | null;
  @ApiProperty({ type: String, nullable: true }) visit_purpose!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) valid_from!: string;
  @ApiProperty({ type: String, format: 'date-time' }) valid_until!: string;
  @ApiProperty() max_uses!: number;
  @ApiProperty() remaining_uses!: number;
  @ApiProperty({ type: String, nullable: true }) gate_id!: string | null;
  @ApiProperty({
    enum: PASS_STATUSES,
    description:
      'Trạng thái hiệu lực lúc trả lời: đã thu hồi, hết lượt hoặc hết hạn được tính từ Clock (AF-025)',
  })
  status!: PassStatus;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) revoked_at!: string | null;
  @ApiProperty({ type: String, nullable: true }) revoke_reason!: string | null;
}

export class CreateAccessPassResultDto extends AccessPassDto {
  @ApiProperty({
    description:
      'Mã để dựng QR. Chỉ trả ở lúc tạo (máy chủ chỉ lưu SHA-256); không có cách lấy lại, trừ khi gửi lại cùng Idempotency-Key trong 24 giờ (nhận lại đúng mã đó).',
  })
  token!: string;
}

export class AccessPassListDto {
  @ApiProperty({ description: 'false khi tính năng QR đang tắt (qr.enabled)' }) enabled!: boolean;
  @ApiProperty({ type: [AccessPassDto] }) items!: AccessPassDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}

// ---------------------------------------------------------------- move requests (S14-2)

export const MOVE_KINDS = ['move', 'construction'] as const;
export const MOVE_SHIFTS = ['morning', 'afternoon', 'all_day'] as const;
export const MOVE_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'] as const;
export type MoveKind = (typeof MOVE_KINDS)[number];
export type MoveShift = (typeof MOVE_SHIFTS)[number];
export type MoveStatus = (typeof MOVE_STATUSES)[number];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class CreateMoveRequestDto {
  @ApiProperty({ description: 'Căn gửi yêu cầu (quan hệ cư trú hiệu lực của người gọi)' })
  @Matches(ID)
  unit_id!: string;
  @ApiProperty({ enum: MOVE_KINDS })
  @IsIn(MOVE_KINDS)
  kind!: MoveKind;
  @ApiProperty({
    description: 'Ngày dự kiến (giờ Việt Nam), không trước hôm nay',
    example: '2026-11-20',
  })
  @Matches(DATE)
  planned_date!: string;
  @ApiProperty({ required: false, enum: MOVE_SHIFTS, description: 'Ca; bỏ trống = cả ngày' })
  @IsOptional()
  @IsIn(MOVE_SHIFTS)
  shift?: MoveShift;
  @ApiProperty({ required: false, description: 'Cổng; bỏ trống = mọi cổng của tòa' })
  @IsOptional()
  @Matches(ID)
  gate_id?: string;
  @ApiProperty({ required: false, description: 'Nội dung yêu cầu' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  note?: string;
  @ApiProperty({
    required: false,
    description: 'Chỉ cần khi người gọi có nhiều quan hệ hiệu lực trên căn',
  })
  @IsOptional()
  @Matches(ID)
  residency_id?: string;
  @ApiProperty({ required: false, description: 'Đơn vị vận chuyển / thi công' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  contractor_name?: string;
  @ApiProperty({
    required: false,
    description: 'Số liên hệ công việc của người phụ trách tại hiện trường',
  })
  @IsOptional()
  @Transform(trim)
  @Matches(/^[0-9+. ()-]{8,20}$/)
  contact_phone?: string;
  @ApiProperty({ required: false, description: 'Số người vào làm việc (1–100)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  people_count?: number;
  @ApiProperty({ required: false, description: 'Biển số xe chở hàng' })
  @IsOptional()
  @Transform(trim)
  @Matches(/^[A-Za-z0-9 .-]{4,15}$/)
  cargo_plate?: string;
  @ApiProperty({ required: false, description: 'Danh mục đồ chuyển hoặc hạng mục thi công' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  items_note?: string;
  @ApiProperty({
    required: false,
    example: '2026-11-25',
    description: 'Ngày kết thúc thi công nhiều ngày (chỉ kind=construction, tối đa 60 ngày)',
  })
  @IsOptional()
  @Matches(DATE)
  end_date?: string;
  @ApiProperty({ required: false, description: 'Cư dân đã đọc và đồng ý nội quy' })
  @IsOptional()
  @IsBoolean()
  rules_accepted?: boolean;
}

export class ApproveMoveRequestDto {
  @ApiProperty({
    required: false,
    description: 'Đổi cổng khi duyệt; bỏ trống = giữ cổng của yêu cầu',
  })
  @IsOptional()
  @Matches(ID)
  gate_id?: string;
  @ApiProperty({ required: false, description: 'Số lượt vào; bỏ trống = mặc định cấu hình' })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(200)
  uses?: number;
}

export class RejectMoveRequestDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 300,
    description: 'Lý do từ chối (bắt buộc), cư dân của căn đọc được',
  })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  reason!: string;
}

export class ListMoveRequestsQuery {
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  unit_id?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  building_id?: string;
  @ApiProperty({ required: false, enum: MOVE_STATUSES })
  @IsOptional()
  @IsIn(MOVE_STATUSES)
  status?: MoveStatus;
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

export class MoveRequestDto {
  @ApiProperty() id!: string;
  @ApiProperty() unit_id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty({ enum: MOVE_KINDS }) kind!: MoveKind;
  @ApiProperty({ example: '2026-11-20' }) planned_date!: string;
  @ApiProperty({ enum: MOVE_SHIFTS }) shift!: MoveShift;
  @ApiProperty({ type: String, nullable: true }) gate_id!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Tên cổng; null = mọi cổng của tòa' })
  gate_name!: string | null;
  @ApiProperty({ enum: MOVE_STATUSES }) status!: MoveStatus;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
  @ApiProperty({ type: String, nullable: true }) contractor_name!: string | null;
  @ApiProperty({ type: String, nullable: true }) contact_phone!: string | null;
  @ApiProperty({ type: Number, nullable: true }) people_count!: number | null;
  @ApiProperty({ type: String, nullable: true }) cargo_plate!: string | null;
  @ApiProperty({ type: String, nullable: true }) items_note!: string | null;
  @ApiProperty({ type: String, nullable: true, example: '2026-11-25' }) end_date!: string | null;
  @ApiProperty({ type: Boolean, nullable: true }) rules_accepted!: boolean | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Lý do từ chối (chỉ khi `rejected`)',
  })
  reject_reason!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) created_at!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) decided_at!: string | null;
  @ApiProperty({ type: AccessPassDto, nullable: true, description: 'QR đã cấp (chỉ khi đã duyệt)' })
  pass!: AccessPassDto | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Mã dựng QR; chỉ trả cho cư dân của căn khi QR còn hiệu lực. Nhân sự và bảo vệ không nhận mã.',
  })
  token!: string | null;
}

export class MoveRequestListDto {
  @ApiProperty({ description: 'false khi tính năng QR đang tắt (qr.enabled)' }) enabled!: boolean;
  @ApiProperty({ type: [MoveRequestDto] }) items!: MoveRequestDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}

// ---------------------------------------------------------------- gates (D-130)

export class ListGatesQuery {
  @ApiProperty({
    required: false,
    description:
      'Căn của cư dân: trả cổng đang hoạt động của tòa chứa căn. Bỏ trống (bảo vệ, `gate.scan`): cổng đang hoạt động của các tòa được phân công',
  })
  @IsOptional()
  @Matches(ID)
  unit_id?: string;
}

export class GateDto {
  @ApiProperty() id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
}

export class GateListDto {
  @ApiProperty({ type: [GateDto] }) items!: GateDto[];
}

// ---------------------------------------------------------------- guard scan (S14-3, api-contract §9.2)

export const SCAN_DIRECTIONS = ['in', 'out'] as const;
export type ScanDirectionValue = (typeof SCAN_DIRECTIONS)[number];
/** Why a check or a decision refuses (`guard` = the guard's own refusal; `ok` = nothing refuses). */
export const SCAN_REASONS = [
  'ok',
  'expired',
  'no_uses',
  'gate',
  'revoked',
  'unknown',
  'guard',
] as const;
export type ScanReason = (typeof SCAN_REASONS)[number];
export const SCAN_DECISIONS = ['admit', 'deny'] as const;

export class ScanCheckDto {
  @ApiProperty({ description: 'Mã đọc từ QR hoặc nhập tay; không được lưu hay ghi log' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  token!: string;
  @ApiProperty({ description: 'Chốt bảo vệ đang đứng' })
  @Matches(ID)
  gate_id!: string;
  @ApiProperty({ enum: SCAN_DIRECTIONS })
  @IsIn(SCAN_DIRECTIONS)
  direction!: ScanDirectionValue;
}

export class ScanDecisionDto extends ScanCheckDto {
  @ApiProperty({
    enum: SCAN_DECISIONS,
    description: 'admit: cho qua (kiểm lại, giảm lượt); deny: bảo vệ từ chối, cần deny_reason',
  })
  @IsIn(SCAN_DECISIONS)
  decision!: 'admit' | 'deny';
  @ApiProperty({ required: false, description: 'Bắt buộc khi decision = deny (REASON_REQUIRED)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  deny_reason?: string;
}

export class ScanCheckResultDto {
  @ApiProperty({ description: 'Kết quả dự kiến: lệnh quyết định sẽ cho qua nếu giữ nguyên' })
  would_allow!: boolean;
  @ApiProperty({
    enum: SCAN_REASONS,
    description: 'Chiều ra luôn would_allow = true; reason cho biết lý do nếu chiều vào bị từ chối',
  })
  reason!: ScanReason;
  @ApiProperty({ type: String, nullable: true, description: 'PII; chỉ khi mã thuộc tòa của chốt' })
  guest_label!: string | null;
  @ApiProperty({ type: Number, nullable: true, description: 'G12: số người đi cùng' })
  guest_count!: number | null;
  @ApiProperty({ type: String, nullable: true, description: 'G12: biển số xe khách (PII)' })
  guest_plate!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'G12: mục đích ghé thăm' })
  visit_purpose!: string | null;
  @ApiProperty({ type: String, nullable: true }) unit_label!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'guest, shipper, move, construction' })
  kind!: string | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Số lượt vào còn lại hiện tại' })
  remaining_uses!: number | null;
}

export class ScanOutcomeDto {
  @ApiProperty({ enum: ['allowed', 'denied', 'recorded'] })
  decision!: 'allowed' | 'denied' | 'recorded';
  @ApiProperty({
    enum: [
      'allowed',
      'denied_expired',
      'denied_no_uses',
      'denied_gate',
      'denied_revoked',
      'denied_unknown',
      'denied_by_guard',
      'recorded_out',
    ],
    description: 'Giá trị đã ghi ở gate_scan_log.result',
  })
  result!: string;
  @ApiProperty({ enum: SCAN_REASONS }) reason!: ScanReason;
  @ApiProperty({ description: 'Dòng gate_scan_log của lần quét này' }) log_id!: string;
  @ApiProperty({ type: Number, nullable: true, description: 'Số lượt vào còn lại sau quyết định' })
  remaining_uses!: number | null;
  @ApiProperty({ type: String, nullable: true }) guest_label!: string | null;
  @ApiProperty({ type: Number, nullable: true }) guest_count!: number | null;
  @ApiProperty({ type: String, nullable: true }) guest_plate!: string | null;
  @ApiProperty({ type: String, nullable: true }) visit_purpose!: string | null;
  @ApiProperty({ type: String, nullable: true }) unit_label!: string | null;
  @ApiProperty({ type: String, nullable: true }) kind!: string | null;
}
