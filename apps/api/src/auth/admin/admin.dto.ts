import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ROLE_CODES, type RoleCode } from '../policy';
import { SCOPES, type ScopeKind } from '../policy/types';

// Reuse Policy's catalogue; bare scope literals are ambiguous to the cross-table scan.
export const ADMIN_SCOPES = Object.fromEntries(
  Object.keys(SCOPES).map((scope) => [scope, scope]),
) as Record<ScopeKind, ScopeKind>;

export class AccountIdDto {
  @ApiProperty({ pattern: '^[1-9][0-9]{0,18}$' })
  @Matches(/^[1-9][0-9]{0,18}$/)
  id!: string;
}
export class AssignmentIdDto extends AccountIdDto {
  @ApiProperty({ pattern: '^[1-9][0-9]{0,18}$' })
  @Matches(/^[1-9][0-9]{0,18}$/)
  rid!: string;
}
export class PageDto {
  @ApiPropertyOptional({ default: 25, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 25;
  @ApiPropertyOptional({ maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  cursor?: string;
}
export class AccountQueryDto extends PageDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}
export class CreateAccountDto {
  @ApiProperty({ pattern: '^[1-9][0-9]{0,18}$' })
  @Matches(/^[1-9][0-9]{0,18}$/)
  person_id!: string;
  @ApiProperty({ maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  login_id!: string;
}
export class PatchAccountDto {
  @ApiPropertyOptional({ enum: ['active', 'locked', 'disabled'] })
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(['active', 'locked', 'disabled'])
  status?: 'active' | 'locked' | 'disabled';
  @ApiPropertyOptional({ description: 'Chỉ nhận true; không gửi cùng status' })
  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  reset_password?: boolean;
}
export class EndRoleDto {
  @ApiProperty({ format: 'date', description: 'Ngày cuối còn hiệu lực (bao gồm ngày này, D-093)' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  valid_to!: string;
}
export class GrantRoleDto {
  @ApiProperty({ enum: [...ROLE_CODES] })
  @IsIn(ROLE_CODES)
  role_code!: RoleCode;
  @ApiProperty({ enum: Object.keys(SCOPES) })
  @IsIn(Object.keys(SCOPES))
  scope!: ScopeKind;
  @ApiPropertyOptional({ pattern: '^[1-9][0-9]{0,18}$' })
  @IsOptional()
  @Matches(/^[1-9][0-9]{0,18}$/)
  building_id?: string;
  @ApiPropertyOptional({ pattern: '^[1-9][0-9]{0,18}$' })
  @IsOptional()
  @Matches(/^[1-9][0-9]{0,18}$/)
  unit_id?: string;
  @ApiProperty({ format: 'date' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  valid_from!: string;
  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  valid_to?: string;
}
export class AccountViewDto {
  @ApiProperty() id!: string;
  @ApiProperty() person_id!: string;
  @ApiProperty() login_id!: string;
  @ApiProperty({ enum: ['active', 'locked', 'disabled'] }) status!:
    'active' | 'locked' | 'disabled';
}
export class CreateAccountResultDto {
  @ApiProperty({ type: AccountViewDto }) account!: AccountViewDto;
}
export class AccountResultDto extends CreateAccountResultDto {
  @ApiPropertyOptional({ format: 'password', description: 'Chỉ hiện một lần, không lưu vào cache' })
  temporary_password?: string;
}
export class AccountPageDto {
  @ApiProperty({ type: [AccountViewDto] }) items!: AccountViewDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}
export class AssignmentViewDto {
  @ApiProperty() id!: string;
  @ApiProperty() user_id!: string;
  @ApiProperty({ enum: [...ROLE_CODES] }) role_code!: string;
  @ApiProperty({ enum: Object.keys(SCOPES) }) scope!: string;
  @ApiProperty({ type: String, nullable: true }) building_id!: string | null;
  @ApiProperty({ type: String, nullable: true }) unit_id!: string | null;
  @ApiProperty({ format: 'date' }) valid_from!: string;
  @ApiProperty({ type: String, nullable: true, format: 'date' }) valid_to!: string | null;
}
export class AssignmentPageDto {
  @ApiProperty({ type: [AssignmentViewDto] }) items!: AssignmentViewDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}
