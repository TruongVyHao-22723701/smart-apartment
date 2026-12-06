import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CategoryPreviewBodyDto {
  @ApiProperty({ description: 'Nội dung đang soạn; chỉ xử lý cục bộ, không lưu (D-022)' })
  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(4000)
  text!: string;
}

export class CategoryScoreDto {
  @ApiProperty() category!: string;
  @ApiProperty({ description: '0..1' }) confidence!: number;
}

export class CategoryPreviewDto {
  @ApiProperty({
    description: 'false khi thiếu mô hình hoặc AI đang tắt: ẩn gợi ý, không phải lỗi',
  })
  available!: boolean;
  @ApiProperty({ type: String, nullable: true }) category!: string | null;
  @ApiProperty({ type: Number, nullable: true }) confidence!: number | null;
  @ApiProperty({
    type: [CategoryScoreDto],
    description: 'Tối đa 3 nhóm cao nhất để cư dân chọn lại',
  })
  alternatives!: CategoryScoreDto[];
}

export class DuplicateCandidateDto {
  @ApiProperty() ticket_id!: string;
  @ApiProperty({ description: '0..1, độ giống (chỉ để hiển thị)' }) similarity!: number;
  @ApiProperty() status!: string;
  @ApiProperty() created_at!: string;
  @ApiProperty({ description: '120 ký tự đầu của mô tả (cùng tòa, CSKH được xem)' })
  excerpt!: string;
}

export const TRIAGE_STATES = ['ready', 'emergency', 'unavailable'] as const;

export class TicketTriageDto {
  @ApiProperty({ enum: TRIAGE_STATES }) state!: (typeof TRIAGE_STATES)[number];
  @ApiProperty({ type: String, nullable: true }) category!: string | null;
  @ApiProperty({ type: Number, nullable: true }) confidence!: number | null;
  @ApiProperty({
    type: String,
    nullable: true,
    enum: ['lr', 'lr_knn', null],
    description: 'lr_knn: một ví dụ CSKH đã sửa trước đó ảnh hưởng kết quả',
  })
  source!: 'lr' | 'lr_knn' | null;
  @ApiProperty({ type: String, nullable: true }) neighbour_ticket_id!: string | null;
  @ApiProperty({ type: [DuplicateCandidateDto] }) duplicates!: DuplicateCandidateDto[];
}
