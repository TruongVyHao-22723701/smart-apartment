import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDefined,
  IsObject,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

const MAX_ENDPOINT = 1000;

export class PushKeysDto {
  @ApiProperty({ description: 'Khóa công khai của thiết bị (base64url)' })
  @IsString()
  @MaxLength(100)
  p256dh!: string;

  @ApiProperty({ description: 'Bí mật xác thực của thiết bị (base64url)' })
  @IsString()
  @MaxLength(50)
  auth!: string;
}

export class PushEndpointDto {
  @ApiProperty({ description: 'Địa chỉ đăng ký do dịch vụ push của trình duyệt cấp' })
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_ENDPOINT)
  endpoint!: string;
}

export class CreatePushSubscriptionDto extends PushEndpointDto {
  @ApiProperty({ type: PushKeysDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => PushKeysDto)
  keys!: PushKeysDto;
}

export class PushConfigDto {
  @ApiProperty({ description: 'Cờ thông báo đẩy của hệ thống' }) enabled!: boolean;
  @ApiProperty({ description: 'Người gọi có quan hệ cư trú hiệu lực' }) eligible!: boolean;
  @ApiProperty({ type: String, nullable: true, description: 'Khóa công khai VAPID' })
  public_key!: string | null;
}

export class PushStateDto {
  @ApiProperty({ description: 'Thiết bị này đang nhận thông báo đẩy của người gọi' })
  subscribed!: boolean;
}
