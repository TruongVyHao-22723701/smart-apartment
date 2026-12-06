import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';
import { RULE_CODES } from '../anomaly';

export class WaterForecastQuery {
  @ApiProperty({ description: 'Tòa trong phạm vi được xem' })
  @Matches(/^\d{1,18}$/)
  building_id!: string;

  @ApiProperty({
    required: false,
    description: 'Kỳ YYYY-MM đã khóa; mặc định kỳ khóa mới nhất có chỉ số',
  })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  period_code?: string;
}

/** D-182: explain one unit the forecast or A3 marked "cần kiểm tra". */
export class WaterExplainBody extends WaterForecastQuery {
  @ApiProperty({ description: 'Căn đang bị đánh dấu cần kiểm tra trong kỳ' })
  @Matches(/^\d{1,18}$/)
  unit_id!: string;
}

export class WaterForecastModelDto {
  @ApiProperty() name!: string;
  @ApiProperty() version!: string;
  @ApiProperty({ description: 'Ngưỡng |z| để gắn "cần kiểm tra" (mặc định)' }) z_threshold!: number;
  @ApiProperty({ description: 'Dữ liệu huấn luyện (thật, công khai)' }) trained_on!: string;
  @ApiProperty() attribution!: string;
}

export class WaterForecastUnitDto {
  @ApiProperty() unit_id!: string;
  @ApiProperty({ nullable: true, type: String, description: 'Mã căn in trên hồ sơ (vd. A-0101)' })
  unit_code!: string | null;
  @ApiProperty({ nullable: true, type: Number }) actual_m3!: number | null;
  @ApiProperty({ nullable: true, type: Number }) forecast_m3!: number | null;
  @ApiProperty({ nullable: true, type: Number }) low_m3!: number | null;
  @ApiProperty({ nullable: true, type: Number }) high_m3!: number | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Phần dư chuẩn hóa; dương = dùng nhiều hơn dự báo',
  })
  z!: number | null;
  @ApiProperty({
    enum: ['high', 'low', 'normal', 'insufficient_history', 'no_reading', 'irregular'],
  })
  status!: 'high' | 'low' | 'normal' | 'insufficient_history' | 'no_reading' | 'irregular';
  @ApiProperty({ enum: RULE_CODES, isArray: true }) a3_rules!: string[];
  @ApiProperty({
    description: 'Mô hình hoặc luật A3 gắn "cần kiểm tra" (không phải kết luận rò rỉ)',
  })
  check!: boolean;
  @ApiProperty({ nullable: true, type: Number }) building_shift_pct!: number | null;
  @ApiProperty({ nullable: true, type: Number, description: 'Dự báo kỳ kế tiếp' })
  next_forecast_m3!: number | null;
  @ApiProperty({
    type: 'array',
    items: { type: 'number', nullable: true },
    description: 'Tối đa 12 kỳ gần nhất (m³), null = không có',
  })
  history!: (number | null)[];
  @ApiProperty({ type: [String] }) reasons!: string[];
}

export class WaterForecastDto {
  @ApiProperty({ enum: ['ok', 'stopped', 'disabled'] }) status!: 'ok' | 'stopped' | 'disabled';
  @ApiProperty() building_id!: string;
  @ApiProperty({ nullable: true, type: String }) period_code!: string | null;
  @ApiProperty({
    type: [String],
    description: 'Các kỳ đã khóa có chỉ số, mới nhất trước (để chọn kỳ xem)',
  })
  periods!: string[];
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Kỳ khóa mới nhất nhưng chưa có chỉ số nào (bị bỏ qua khi xem mặc định)',
  })
  pending_period_code!: string | null;
  @ApiProperty() label!: string;
  @ApiProperty({ type: WaterForecastModelDto }) model!: WaterForecastModelDto;
  @ApiProperty({ type: [WaterForecastUnitDto] }) items!: WaterForecastUnitDto[];
}
