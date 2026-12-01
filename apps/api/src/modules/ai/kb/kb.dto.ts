import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CreateKbDto {
  @ApiPropertyOptional({ description: 'Tạo phiên bản mới của tài liệu này' })
  @IsOptional()
  @Matches(/^[1-9]\d{0,17}$/)
  document_id?: string;
  @ApiProperty() @IsString() @Matches(/^[A-Za-z0-9_-]{1,40}$/) code!: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) title!: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[1-9]\d{0,17}$/) scope_building_id?: string;
  @ApiProperty({ maxLength: 50000 }) @IsString() @MinLength(1) @MaxLength(50000) body!: string;
  @ApiProperty({ format: 'date' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  effective_from!: string;
  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  effective_to?: string;
}

export class ListKbQuery {
  @ApiPropertyOptional({ description: 'ID phiên bản cuối trang trước' })
  @IsOptional()
  @Matches(/^[1-9]\d{0,17}$/)
  after?: string;
}

export class KbVersionDto {
  @ApiProperty() document_id!: string;
  @ApiProperty() version_id!: string;
  @ApiProperty() code!: string;
  @ApiProperty() title!: string;
  @ApiProperty() owner_user_id!: string;
  @ApiProperty({ type: String, nullable: true }) scope_building_id!: string | null;
  @ApiProperty() version_no!: number;
  @ApiProperty() body!: string;
  @ApiProperty({ enum: ['draft', 'approved', 'expired'] }) status!: string;
  @ApiProperty({ format: 'date' }) effective_from!: string;
  @ApiProperty({ type: String, nullable: true, format: 'date' }) effective_to!: string | null;
  @ApiProperty({ type: String, nullable: true }) approved_by!: string | null;
}
export class KbListDto {
  @ApiProperty({ type: [KbVersionDto] }) items!: KbVersionDto[];
  @ApiProperty({ type: String, nullable: true }) next_cursor!: string | null;
}
export class ApproveKbDto {
  @ApiProperty({ description: 'Phiên bản cần duyệt (không tự chọn bản mới nhất)' })
  @Matches(/^[1-9]\d{0,17}$/)
  version_id!: string;
}
export class AskFaqDto {
  @ApiProperty({ maxLength: 1000 }) @IsString() @MinLength(1) @MaxLength(1000) question!: string;
}
export class FaqCitationDto {
  @ApiProperty() document_id!: string;
  @ApiProperty() version_id!: string;
  @ApiProperty() code!: string;
  @ApiProperty() title!: string;
  @ApiProperty() version_no!: number;
  @ApiProperty({ description: 'Số mục và tiêu đề Markdown nếu có' }) section!: string;
  @ApiProperty() quote!: string;
}
export class FaqAnswerDto {
  @ApiProperty({ enum: ['answered', 'refused'] }) status!: 'answered' | 'refused';
  @ApiProperty({ type: String, nullable: true }) answer!: string | null;
  @ApiProperty({ type: [FaqCitationDto] }) citations!: FaqCitationDto[];
  @ApiProperty({ type: String, nullable: true }) reason!: string | null;
  @ApiProperty({ description: 'Liên hệ BQL khi bị từ chối; không tạo ticket tự động' })
  handoff!: string;
  @ApiProperty({ enum: ['fts-extractive-v1'] }) method!: 'fts-extractive-v1';
}
