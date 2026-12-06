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
  MinLength,
} from 'class-validator';
import { ID } from './qr.dto';

export const PARCEL_STATUSES = ['waiting', 'delivered'] as const;
export type ParcelStatus = (typeof PARCEL_STATUSES)[number];

const toNumber = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? Number.NaN : Number(value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class RecordParcelDto {
  @ApiProperty({ description: 'Căn nhận bưu phẩm' })
  @Matches(ID)
  unit_id!: string;
  @ApiProperty({ description: 'Hàng gì (không ghi tên người gửi), tối đa 200 ký tự' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  description!: string;
}

export class DeliverParcelDto {
  @ApiProperty({ description: 'Mã nhận 6 chữ số do cư dân đưa' })
  @Transform(trim)
  @Matches(/^\d{6}$/)
  pickup_code!: string;
  @ApiProperty({ description: 'Tên người đến nhận (PII)' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  receiver_name!: string;
}

export class ListParcelsQuery {
  @ApiProperty({ required: false, enum: PARCEL_STATUSES })
  @IsOptional()
  @IsIn(PARCEL_STATUSES)
  status?: ParcelStatus;
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  unit_id?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  building_id?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(ID)
  cursor?: string;
}

export class ParcelDto {
  @ApiProperty() id!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty() unit_id!: string;
  @ApiProperty({ type: String, nullable: true, description: 'Mã căn, để bảo vệ đối chiếu' })
  unit_label!: string | null;
  @ApiProperty() description!: string;
  @ApiProperty({ enum: PARCEL_STATUSES }) status!: ParcelStatus;
  @ApiProperty({ type: String, format: 'date-time' }) received_at!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) delivered_at!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'PII; chỉ nhân viên xử lý thấy' })
  receiver_name!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Mã nhận: chỉ cư dân của căn thấy, bảo vệ phải được cư dân đọc cho',
  })
  pickup_code!: string | null;
}

export class ParcelListDto {
  @ApiProperty({ type: [ParcelDto] }) items!: ParcelDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}
