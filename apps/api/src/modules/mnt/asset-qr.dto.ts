import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { ID } from './mnt.common';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class AssetQrDto {
  @ApiProperty({ description: 'Id bản ghi QR' }) id!: string;
  @ApiProperty() asset_id!: string;
  @ApiProperty() asset_code!: string;
  @ApiProperty({ description: 'Mã gốc để in QR; chỉ trả ở đây, máy chủ chỉ lưu băm' })
  token!: string;
  @ApiProperty({ example: '2026-11-07T03:00:00.000Z' }) created_at!: string;
}

export class AssetScanDto {
  @ApiProperty({ description: 'Nội dung đọc được từ QR thiết bị' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  token!: string;
  @ApiProperty({ required: false, description: 'Work order đang mở; QR phải đúng thiết bị của nó' })
  @IsOptional()
  @Matches(ID)
  work_order_id?: string;
}

export class AssetManualScanDto {
  @ApiProperty()
  @Matches(ID)
  work_order_id!: string;
  @ApiProperty({ description: 'Mã thiết bị gõ tay (FR-QR-03)' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  asset_code!: string;
  @ApiProperty({ description: 'Ảnh tại thiết bị đã tải lên (purpose checklist_photo)' })
  @Matches(ID)
  photo_file_id!: string;
}

export class AssetScanResultDto {
  @ApiProperty() work_order_id!: string;
  @ApiProperty() task_id!: string;
  @ApiProperty() asset_id!: string;
  @ApiProperty() asset_code!: string;
  @ApiProperty({ description: 'Mở bằng nhập tay, chờ BQL xác nhận ngoại lệ' })
  qr_exception!: boolean;
}
