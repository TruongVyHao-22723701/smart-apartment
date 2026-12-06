import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

export const BOARD_MODES = ['ai', 'rules', 'off', 'stopped'] as const;
export const RISK_LEVELS = ['overdue', 'high', 'medium', 'low'] as const;

export class BoardRiskDto {
  @ApiProperty({ enum: RISK_LEVELS }) level!: (typeof RISK_LEVELS)[number];
  @ApiProperty({ description: 'Đã dùng bao nhiêu phần thời gian cho phép (1,0 = đến hạn)' })
  ratio!: number;
  @ApiProperty({ description: 'Số giờ cho phép từ lúc nhận đến hạn' }) target_hours!: number;
  @ApiProperty({ enum: ['due_at', 'median_group', 'default'] }) basis!:
    'due_at' | 'median_group' | 'default';
  @ApiProperty({ description: 'Câu giải thích sinh từ số liệu (không dùng LLM)' }) reason!: string;
}

export class BoardTicketDto {
  @ApiProperty() ticket_id!: string;
  @ApiProperty({ type: String, nullable: true }) unit_code!: string | null;
  @ApiProperty() status!: string;
  @ApiProperty() created_at!: string;
  @ApiProperty({ type: String, nullable: true }) due_at!: string | null;
  @ApiProperty({ description: '120 ký tự đầu của mô tả (nhân viên cùng tòa được xem)' })
  excerpt!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Nhóm đang gán (cư dân hoặc CSKH chọn)',
  })
  category!: string | null;
  @ApiProperty({ type: String, nullable: true }) priority_selected!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Nhóm AI đoán; null khi AI tắt hoặc thiếu mô hình',
  })
  ai_category!: string | null;
  @ApiProperty({ type: Number, nullable: true }) ai_confidence!: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Độ giống với phản ánh gần nhất trong cùng cụm (0..1)',
  })
  similarity!: number | null;
  @ApiProperty({ description: 'Khẩn cấp: xử lý ngoài AI (BR-753)' }) emergency!: boolean;
}

export class BoardSuggestionDto {
  @ApiProperty({ type: String, nullable: true }) category!: string | null;
  @ApiProperty({ enum: ['high', 'normal'] }) priority!: 'high' | 'normal';
}

export class BoardItemDto {
  @ApiProperty({ enum: ['cluster', 'single'] }) kind!: 'cluster' | 'single';
  @ApiProperty({ description: '`c<id>` cho cụm, `t<id>` cho một phản ánh lẻ (kind single)' })
  key!: string;
  @ApiProperty({ type: String, nullable: true }) cluster_id!: string | null;
  @ApiProperty() building_id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: String, nullable: true }) category!: string | null;
  @ApiProperty({ description: 'Số hộ khác nhau' }) households!: number;
  @ApiProperty({ enum: ['ai', 'staff'] }) origin!: 'ai' | 'staff';
  @ApiProperty({ enum: ['high', 'normal'] }) ai_priority!: 'high' | 'normal';
  @ApiProperty({ description: 'Khóa sắp xếp, lớn hơn = xử lý trước' }) score!: number;
  @ApiProperty({ type: [String], description: 'Lý do xếp ưu tiên (câu mẫu, không LLM)' })
  reasons!: string[];
  @ApiProperty({ type: String, nullable: true, description: 'Vì sao AI gộp, sinh từ số liệu' })
  grouping!: string | null;
  @ApiProperty({ type: BoardRiskDto }) risk!: BoardRiskDto;
  @ApiProperty({ type: BoardSuggestionDto }) suggestion!: BoardSuggestionDto;
  @ApiProperty() opened_at!: string;
  @ApiProperty({ type: [BoardTicketDto] }) tickets!: BoardTicketDto[];
}

export class BoardSummaryDto {
  @ApiProperty() open_tickets!: number;
  @ApiProperty() clusters!: number;
  @ApiProperty({ description: 'Số mục quá hạn hoặc nguy cơ trễ cao' }) at_risk!: number;
  @ApiProperty({ description: 'Số phản ánh đã gộp vào cụm' }) grouped_tickets!: number;
}

export class IncidentBoardDto {
  @ApiProperty({
    enum: BOARD_MODES,
    description:
      'ai = mô hình ngữ nghĩa; rules = thiếu mô hình, gộp bằng độ giống từ khóa; off/stopped = AI tắt hoặc Kill Switch, chỉ hiện dữ liệu đã lưu',
  })
  mode!: (typeof BOARD_MODES)[number];
  @ApiProperty() generated_at!: string;
  @ApiProperty({ type: BoardSummaryDto }) summary!: BoardSummaryDto;
  @ApiProperty({ type: [BoardItemDto] }) items!: BoardItemDto[];
}

export class DetachTicketBodyDto {
  @ApiProperty({ description: 'Phản ánh cần tách khỏi cụm' })
  @IsString()
  @Matches(/^[0-9]{1,18}$/)
  ticket_id!: string;
}

export class ClusterActionDto {
  @ApiProperty() cluster_id!: string;
  @ApiProperty({ enum: ['open', 'resolved', 'dismissed'] }) status!:
    'open' | 'resolved' | 'dismissed';
  @ApiProperty() active_tickets!: number;
}
