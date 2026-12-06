import { ApiProperty } from '@nestjs/swagger';

/** D-182: on-demand explanation of local AI figures; `llm` = written by the external LLM, `local` = fixed sentence. */
export class AiExplanationDto {
  @ApiProperty() text!: string;
  @ApiProperty({ enum: ['llm', 'local'] }) explanation_source!: 'llm' | 'local';
  @ApiProperty({
    enum: ['off', 'no_key', 'cap', 'error', 'unsafe', 'emergency'],
    nullable: true,
    type: String,
    description: 'Vì sao dùng câu cục bộ (null khi LLM trả lời)',
  })
  local_reason!: 'off' | 'no_key' | 'cap' | 'error' | 'unsafe' | 'emergency' | null;
}
