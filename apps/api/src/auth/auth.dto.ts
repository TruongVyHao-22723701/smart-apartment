import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/**
 * Body of `POST /auth/login` (api-contract §8.1). Limits match the former hand-written check.
 * Decorators run bottom-up and the pipe stops at the first failure per field: type, then empty,
 * then length (a PROPOSAL convention, so each field reports one code).
 */
export class LoginDto {
  @ApiProperty({ maxLength: 100, example: 'Test.0001' })
  @MaxLength(100)
  @IsNotEmpty()
  @IsString()
  login_id!: string;

  @ApiProperty({ maxLength: 1024, format: 'password' })
  @MaxLength(1024)
  @IsNotEmpty()
  @IsString()
  password!: string;
}

export class UserRefDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty()
  login_id!: string;
}

export class LoginResponseDto {
  @ApiProperty({ type: UserRefDto })
  user!: UserRefDto;

  @ApiProperty({ description: 'Mã CSRF, gửi lại trong header X-CSRF-Token' })
  csrf_token!: string;

  @ApiProperty({
    description: 'CR-004: true thì chỉ được đổi mật khẩu, đăng xuất hoặc xem phiên (GET /auth/me)',
  })
  must_change_password!: boolean;
}

/** Body of `POST /auth/password` (CR-004). Length and list rules of the new one are in the service. */
export class ChangePasswordDto {
  @ApiProperty({ maxLength: 1024, format: 'password' })
  @MaxLength(1024)
  @IsNotEmpty()
  @IsString()
  current_password!: string;

  @ApiProperty({ maxLength: 1024, format: 'password' })
  @MaxLength(1024)
  @IsNotEmpty()
  @IsString()
  new_password!: string;
}

export class ChangePasswordResponseDto {
  @ApiProperty({ description: 'Mã CSRF của phiên mới (cookie phiên mới cũng được đặt)' })
  csrf_token!: string;

  @ApiProperty({ enum: [false] })
  must_change_password!: false;
}

export class RoleDto {
  @ApiProperty()
  role_code!: string;

  @ApiProperty()
  scope!: string;

  @ApiProperty({ type: String, nullable: true })
  building_id!: string | null;

  @ApiProperty({ type: String, nullable: true })
  unit_id!: string | null;
}

export class MeDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  login_id!: string;

  @ApiProperty({ description: 'CR-004: true thì chỉ được đổi mật khẩu hoặc đăng xuất' })
  must_change_password!: boolean;

  @ApiProperty({ type: [RoleDto] })
  roles!: RoleDto[];

  @ApiProperty({
    description:
      'LC-02: true khi người gắn với tài khoản có quan hệ cư trú chờ duyệt hoặc đã duyệt nhưng chưa tới ngày bắt đầu',
  })
  awaiting_residency!: boolean;
}
