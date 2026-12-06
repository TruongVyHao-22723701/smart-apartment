import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, Matches, MaxLength } from 'class-validator';

export const FLAG_KEYS = [
  'local_ai',
  'external_llm',
  'feature_a1',
  'feature_a2',
  'feature_a3',
  'feature_ocr',
] as const;
export type FlagKey = (typeof FLAG_KEYS)[number];

export class ControlReasonDto {
  @ApiProperty({ maxLength: 1000, description: 'Lý do bắt buộc, không nhập thông tin cá nhân' })
  @IsString()
  @MaxLength(1000)
  @Matches(/\S/)
  reason!: string;
}
export class ControlFlagDto extends ControlReasonDto {
  @ApiProperty({
    description:
      'on/off cho cờ; L1 (LLM ngoài bật, mặc định D-176) hoặc L0 (QTHT tắt khẩn) cho external_llm',
    maxLength: 100,
  })
  @IsString()
  @MaxLength(100)
  value!: string;
}
export class ControlKeyDto {
  @ApiProperty({ enum: FLAG_KEYS })
  @IsIn(FLAG_KEYS)
  key!: FlagKey;
}
export class AiFeaturesDto {
  @ApiProperty() a1!: boolean;
  @ApiProperty() a2!: boolean;
  @ApiProperty() a3!: boolean;
  @ApiProperty() ocr!: boolean;
}
export class ControlEventDto {
  @ApiProperty() id!: string;
  @ApiProperty() control_key!: string;
  @ApiProperty() new_value!: string;
  @ApiProperty({ nullable: true, type: String }) old_value!: string | null;
  @ApiProperty() changed_by!: string;
  @ApiProperty() reason!: string;
  @ApiProperty({ format: 'date-time' }) at!: string;
}
export class AiStatusDto {
  @ApiProperty() kill_switch!: boolean;
  @ApiProperty() local_ai!: boolean;
  @ApiProperty({ enum: ['L0', 'L1'] }) external_llm!: 'L0' | 'L1';
  @ApiProperty({ type: AiFeaturesDto }) features!: AiFeaturesDto;
  @ApiProperty({ type: [ControlEventDto], description: 'Tối đa 50 thay đổi gần nhất, chỉ đọc' })
  history!: ControlEventDto[];
}
