import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

import { type Team, TEAMS } from './team';

export const A1_STATES = [
  'suggested',
  'below_threshold',
  'baseline',
  'manual',
  'emergency',
  'not_applicable',
] as const;
export type A1State = (typeof A1_STATES)[number];
export const HUMAN_PRIORITIES = ['urgent', 'high', 'normal'] as const;
export type HumanPriority = (typeof HUMAN_PRIORITIES)[number];

export class AiSuggestionDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['baseline_rules', 'ml_local', 'external_llm'] }) engine!: string;
  @ApiProperty() model_name!: string;
  @ApiProperty() model_version!: string;
  @ApiProperty({ type: String, nullable: true }) category!: string | null;
  @ApiProperty({ type: String, nullable: true, enum: ['high', 'normal', null] })
  priority!: 'high' | 'normal' | null;
  @ApiProperty({
    type: String,
    nullable: true,
    enum: [...TEAMS, null],
    description:
      'Đội xử lý gợi ý (mã vai trò), suy từ nhóm gợi ý; chỉ để tham khảo, không phân công (FR-AI-01)',
  })
  team!: Team | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: '0..1; null với baseline từ khóa (không có độ tin cậy)',
  })
  confidence!: number | null;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}

export class AiDecisionDto {
  @ApiProperty({ type: String, nullable: true }) human_category!: string | null;
  @ApiProperty({ type: String, nullable: true, enum: [...HUMAN_PRIORITIES, null] })
  human_priority!: HumanPriority | null;
  @ApiProperty({ type: String, nullable: true }) decided_by!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'date-time' }) decided_at!: string | null;
}

export class TicketAiSuggestionsDto {
  @ApiProperty() ticket_id!: string;
  @ApiProperty({
    enum: A1_STATES,
    description:
      'suggested: có gợi ý A1; below_threshold: dưới ngưỡng, không gợi ý (FR-AI-05); baseline: AI tắt/lỗi, chỉ có gợi ý từ khóa (FR-AI-02); ' +
      'manual: AI tắt/lỗi và không có gợi ý, phân loại tay; emergency: ca khẩn không qua AI (FR-AI-03); not_applicable: ticket đã đóng, chưa có gợi ý.',
  })
  state!: A1State;
  @ApiProperty({ type: Number, nullable: true, description: 'Ngưỡng tin cậy đang áp dụng' })
  threshold!: number | null;
  @ApiProperty({
    description:
      'FR-AI-03: có dấu hiệu khẩn trong ticket thường. Chỉ cảnh báo, mức ưu tiên giữ nguyên.',
  })
  urgent_hint!: boolean;
  @ApiProperty({ type: AiSuggestionDto, nullable: true }) suggestion!: AiSuggestionDto | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Gợi ý mà quyết định của người gắn vào (kể cả khi không hiển thị vì dưới ngưỡng)',
  })
  decision_id!: string | null;
  @ApiProperty({ type: AiDecisionDto, nullable: true }) decision!: AiDecisionDto | null;
}

export class AiDecisionBodyDto {
  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: 40,
    description: 'Nhóm người chốt; null = không chọn nhóm (bỏ gợi ý)',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : (value as null | undefined),
  )
  @IsString()
  @MaxLength(40)
  @Matches(/\S/)
  human_category?: string | null;

  @ApiProperty({ type: String, nullable: true, enum: [...HUMAN_PRIORITIES, null] })
  @IsOptional()
  @IsIn(HUMAN_PRIORITIES)
  human_priority?: HumanPriority | null;
}
