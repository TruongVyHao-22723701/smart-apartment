import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { INTENT_LABELS, type IntentLabel } from './intent/labels';

const ID = /^[1-9]\d{0,17}$/;
export const KNOWLEDGE_KINDS = ['rule', 'fee', 'faq'] as const;
export type KnowledgeKind = (typeof KNOWLEDGE_KINDS)[number];

export class AskAssistantDto {
  @ApiProperty({ maxLength: 1000 })
  @IsString()
  @MaxLength(1000)
  @Matches(/\S/)
  question!: string;

  @ApiProperty({ required: false, description: 'Bỏ trống để mở cuộc trò chuyện mới' })
  @IsOptional()
  @Matches(ID)
  conversation_id?: string;
}

export class FeedbackDto {
  @ApiProperty({ enum: ['up', 'down'] })
  @IsIn(['up', 'down'])
  value!: 'up' | 'down';
}

export class CitationDto {
  @ApiProperty({ description: 'Số [n] trong câu trả lời' }) n!: number;
  @ApiProperty({ enum: ['knowledge', 'kb', 'facility', 'fee'] })
  source!: 'knowledge' | 'kb' | 'facility' | 'fee';
  @ApiProperty({ description: 'Mã mục tri thức hoặc mã phiên bản tài liệu' }) ref_id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: String, nullable: true }) label!: string | null;
}

export class MessageDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['user', 'assistant'] }) role!: 'user' | 'assistant';
  @ApiProperty() content!: string;
  @ApiProperty({ enum: ['local', 'llm'], nullable: true, type: String }) mode!: string | null;
  @ApiProperty({ enum: ['answered', 'refused'], nullable: true, type: String })
  outcome!: string | null;
  @ApiProperty({ type: [CitationDto] }) citations!: CitationDto[];
  @ApiProperty({ type: [String], description: 'Tên công cụ tra dữ liệu cá nhân đã dùng' })
  tools!: string[];
  @ApiProperty({
    description: 'Câu trả lời từ kiến thức chung, không phải quy định đã duyệt (D-184)',
  })
  general!: boolean;
  @ApiProperty({ enum: ['up', 'down'], nullable: true, type: String }) feedback!: string | null;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}

export class AskResultDto {
  @ApiProperty() conversation_id!: string;
  @ApiProperty({ type: MessageDto }) question!: MessageDto;
  @ApiProperty({ type: MessageDto }) answer!: MessageDto;
  @ApiProperty({
    description:
      'Lý do không dùng LLM ngoài: off | no_key | cap | error | unsafe | invalid; rỗng khi đã dùng',
    type: String,
    nullable: true,
  })
  llm_skipped!: string | null;
}

export class ConversationDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ format: 'date-time' }) updated_at!: string;
}
export class ConversationListDto {
  @ApiProperty({ type: [ConversationDto] }) items!: ConversationDto[];
}
export class ConversationDetailDto extends ConversationDto {
  @ApiProperty({ type: [MessageDto] }) messages!: MessageDto[];
}

export class AssistantStatusDto {
  @ApiProperty({ description: 'Trợ lý đang chạy (không bị công tắc dừng hoặc cờ tắt)' })
  available!: boolean;
  @ApiProperty({ type: String, nullable: true, description: 'Lý do khi không chạy' })
  unavailable_reason!: string | null;
  @ApiProperty({
    description: 'Câu trả lời sẽ dùng LLM ngoài (cờ L1, có khóa, còn lượt trong ngày)',
  })
  llm_active!: boolean;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Tên model LLM ngoài đang dùng (vd gemini-3.8-flash) khi llm_active; rỗng khi không dùng',
  })
  llm_model!: string | null;
}

// ------------------------------------------------------------------ knowledge (BQL / CSKH)
export class KnowledgeDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: KNOWLEDGE_KINDS }) kind!: KnowledgeKind;
  @ApiProperty() title!: string;
  @ApiProperty() body!: string;
  @ApiProperty() active!: boolean;
  @ApiProperty({ enum: ['manual', 'feedback'] }) source!: string;
  @ApiProperty({ description: 'Đã có vectơ nhúng trong cơ sở dữ liệu' }) indexed!: boolean;
  @ApiProperty({ format: 'date-time' }) updated_at!: string;
}
export class KnowledgeListDto {
  @ApiProperty({ type: [KnowledgeDto] }) items!: KnowledgeDto[];
}

export class CreateKnowledgeDto {
  @ApiProperty({ enum: KNOWLEDGE_KINDS })
  @IsIn(KNOWLEDGE_KINDS)
  kind!: KnowledgeKind;
  @ApiProperty({ maxLength: 200 })
  @IsString()
  @MaxLength(200)
  @Matches(/\S/)
  title!: string;
  @ApiProperty({ maxLength: 4000, description: 'Nội dung công khai, không ghi dữ liệu cá nhân' })
  @IsString()
  @MaxLength(4000)
  @Matches(/\S/)
  body!: string;
}
export class UpdateKnowledgeDto {
  @ApiProperty({ enum: KNOWLEDGE_KINDS, required: false })
  @IsOptional()
  @IsIn(KNOWLEDGE_KINDS)
  kind?: KnowledgeKind;
  @ApiProperty({ maxLength: 200, required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  @Matches(/\S/)
  title?: string;
  @ApiProperty({ maxLength: 4000, required: false })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  @Matches(/\S/)
  body?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class QueueItemDto {
  @ApiProperty({ description: 'Mã tin nhắn trả lời bị 👎' }) message_id!: string;
  @ApiProperty({ description: 'Câu hỏi đã che dữ liệu cá nhân' }) question!: string;
  @ApiProperty() answer!: string;
  @ApiProperty({ enum: ['answered', 'refused'] }) outcome!: string;
  @ApiProperty({ format: 'date-time' }) feedback_at!: string;
  @ApiProperty({
    enum: INTENT_LABELS,
    nullable: true,
    type: String,
    description: 'Nhãn ý định mô hình đã đoán (D-178)',
  })
  intent!: string | null;
  @ApiProperty({
    enum: INTENT_LABELS,
    nullable: true,
    type: String,
    description: 'Nhãn đúng BQL/CSKH đã sửa; null = chưa sửa',
  })
  corrected_intent!: string | null;
}
export class QueueListDto {
  @ApiProperty({ type: [QueueItemDto] }) items!: QueueItemDto[];
}
export class ResolveQueueDto extends CreateKnowledgeDto {}

export class LlmStatusDto {
  @ApiProperty({ enum: ['L0', 'L1'] }) external_llm!: string;
  @ApiProperty({ description: 'Có khóa API trong môi trường (không bao giờ trả giá trị khóa)' })
  key_configured!: boolean;
  @ApiProperty() model!: string;
  @ApiProperty() used_today!: number;
  @ApiProperty() daily_cap!: number;
}

// ------------------------------------------------------------------ intent learning (D-178 step C)
export class CorrectIntentDto {
  @ApiProperty({ enum: INTENT_LABELS })
  @IsIn(INTENT_LABELS)
  label!: IntentLabel;
}
export class IntentCorrectionDto {
  @ApiProperty() message_id!: string;
  @ApiProperty({ enum: INTENT_LABELS }) label!: string;
}
export class IntentScoreDto {
  @ApiProperty() accuracy!: number;
  @ApiProperty() macro_f1!: number;
}
export class IntentModelDto {
  @ApiProperty({
    enum: ['shipped', 'retrained'],
    description: 'Trọng số đi kèm bản phát hành hay đã huấn luyện lại',
  })
  source!: 'shipped' | 'retrained';
  @ApiProperty({ format: 'date-time', nullable: true, type: String }) trained_at!: string | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Số câu huấn luyện (kể cả bản bỏ dấu và mẫu đã sửa)',
  })
  train_n!: number | null;
  @ApiProperty({ description: 'Số mẫu đã sửa đang dùng (kNN)' }) examples_n!: number;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Số mẫu đã sửa trong lần huấn luyện gần nhất',
  })
  examples_used!: number | null;
  @ApiProperty({ description: 'Số câu kiểm thử tổng hợp' }) test_n!: number;
  @ApiProperty({ type: IntentScoreDto, nullable: true }) before!: IntentScoreDto | null;
  @ApiProperty({ type: IntentScoreDto, nullable: true }) after!: IntentScoreDto | null;
  @ApiProperty({ enum: ['idle', 'training', 'failed'] }) status!: 'idle' | 'training' | 'failed';
  @ApiProperty({ nullable: true, type: String }) error!: string | null;
}
