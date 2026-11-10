import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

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
      'Mã để dựng QR. Chỉ trả MỘT LẦN ở lúc tạo (máy chủ chỉ lưu SHA-256); không có cách lấy lại.',
  })
  token!: string;
}

export class AccessPassListDto {
  @ApiProperty({ description: 'false khi tính năng QR đang tắt (qr.enabled)' }) enabled!: boolean;
  @ApiProperty({ type: [AccessPassDto] }) items!: AccessPassDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}
