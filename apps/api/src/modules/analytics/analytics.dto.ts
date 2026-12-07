import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

const ID = /^\d{1,18}$/;
const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
export const UTILITIES = ['water', 'elec'] as const;
export type Utility = (typeof UTILITIES)[number];

// Short decorators for the response shapes (nullable numbers and strings are everywhere in these payloads).
const N = (description?: string) => ApiProperty({ type: Number, nullable: true, description });
const S = (description?: string) => ApiProperty({ type: String, nullable: true, description });

// ---------------------------------------------------------------- queries
export class AnalyticsQuery {
  @ApiProperty({
    required: false,
    description: 'Một tòa trong phạm vi được xem; bỏ trống = mọi tòa được xem',
  })
  @IsOptional()
  @Matches(ID)
  building_id?: string;

  @ApiProperty({
    required: false,
    description:
      'YYYY-MM; kỳ chưa khóa chỉ số vẫn trả (số từ chỉ số đã nhập, is_provisional = true); mặc định kỳ khóa mới nhất',
  })
  @IsOptional()
  @Matches(PERIOD)
  period_code?: string;
}

export class SeriesQuery extends AnalyticsQuery {
  @ApiProperty({ required: false, enum: UTILITIES, default: 'water' })
  @IsOptional()
  @IsIn(UTILITIES)
  utility?: Utility;

  @ApiProperty({ required: false, default: 24, minimum: 1, maximum: 24 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24)
  periods?: number;
}

export class HeatmapQuery extends AnalyticsQuery {
  @ApiProperty({ required: false, enum: UTILITIES, default: 'water' })
  @IsOptional()
  @IsIn(UTILITIES)
  utility?: Utility;

  @ApiProperty({ required: false, enum: ['u4', 'u5'], default: 'u5' })
  @IsOptional()
  @IsIn(['u4', 'u5'])
  metric?: 'u4' | 'u5';
}

export class UnitQuery {
  @ApiProperty({
    required: false,
    description: 'YYYY-MM; mặc định kỳ khóa mới nhất, kỳ chưa khóa trả tạm tính',
  })
  @IsOptional()
  @Matches(PERIOD)
  period_code?: string;

  @ApiProperty({ required: false, enum: UTILITIES, default: 'water' })
  @IsOptional()
  @IsIn(UTILITIES)
  utility?: Utility;

  @ApiProperty({ required: false, default: 24, minimum: 1, maximum: 24 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24)
  periods?: number;
}

export class AnomaliesQuery extends AnalyticsQuery {
  @ApiProperty({ required: false, enum: ['open', 'closed'] })
  @IsOptional()
  @IsIn(['open', 'closed'])
  status?: 'open' | 'closed';
}

export class MyUsageQuery {
  @ApiProperty({
    required: false,
    description: 'YYYY-MM; mặc định kỳ mới nhất có số của căn (kể cả kỳ chưa khóa = tạm tính)',
  })
  @IsOptional()
  @Matches(PERIOD)
  period_code?: string;

  @ApiProperty({ required: false, enum: UTILITIES, default: 'water' })
  @IsOptional()
  @IsIn(UTILITIES)
  utility?: Utility;

  @ApiProperty({ required: false, default: 13, minimum: 1, maximum: 24 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24)
  periods?: number;

  @ApiProperty({
    required: false,
    description: 'Căn của chính mình (khi có nhiều căn); căn khác bị từ chối (403)',
  })
  @IsOptional()
  @Matches(ID)
  unit_id?: string;
}

// ---------------------------------------------------------------- overview
export class DebtBucketDto {
  @ApiProperty({
    enum: ['0-30', '31-60', '61-90', '90+'],
    description: 'Số ngày quá hạn; nợ chưa đến hạn chỉ nằm trong tổng',
  })
  bucket!: string;
  @ApiProperty() vnd!: number;
}

export class LossPointDto {
  @ApiProperty() period_code!: string;
  @N('Đồng hồ tổng, m³') master_m3!: number | null;
  @N('Tổng các đồng hồ căn, m³') units_m3!: number | null;
  @N() loss_pct!: number | null;
}

/**
 * Data layers of `meta.*.sources`, not table names: `fee_bill` is the bill of the period, `service_ticket` the ticket
 * log. (`fee_notice` and `ticket` would read as tables of other modules to `deps:check`.)
 */
export const METRIC_SOURCES = [
  'water_reading',
  'elec_reading_sim',
  'fee_bill',
  'service_ticket',
] as const;
export const COMPARE_KINDS = ['previous_period', 'same_period_last_year', 'none'] as const;

/** How one overview figure was computed. Stable codes only: the screen turns them into words. */
export class MetricMetaDto {
  @S('Kỳ của số liệu; null với số "tính đến hôm nay" (nợ, phiếu quá hạn, lấp đầy)')
  period_code!: string | null;
  @ApiProperty({ enum: COMPARE_KINDS, description: 'Cách so sánh của chỉ số này' })
  compare_kind!: string;
  @S('Kỳ được đem ra so sánh; null khi compare_kind = none hoặc kỳ đó chưa có số')
  compare_period_code!: string | null;
  @N('Số căn có số liệu được tính vào chỉ số; null khi chỉ số không tính theo căn')
  units_counted!: number | null;
  @N('Số căn trong phạm vi xem; null khi chỉ số không tính theo căn') units_total!: number | null;
  @N('Số đồng hồ có chỉ số được dùng (đồng hồ căn và đồng hồ tổng); null khi không dùng đồng hồ')
  meters_counted!: number | null;
  @ApiProperty({ type: [String], enum: METRIC_SOURCES, isArray: true })
  sources!: string[];
}

/** One entry per figure of the overview; `null` = the figure is not part of the caller's view. */
export class OverviewMetaDto {
  @ApiProperty({ type: MetricMetaDto, nullable: true }) occupancy_pct!: MetricMetaDto | null;
  @ApiProperty({ type: MetricMetaDto, nullable: true }) collection_pct!: MetricMetaDto | null;
  @ApiProperty({ type: MetricMetaDto, nullable: true }) debt_total_vnd!: MetricMetaDto | null;
  @ApiProperty({ type: MetricMetaDto, nullable: true }) debt_aging!: MetricMetaDto | null;
  @ApiProperty({ type: MetricMetaDto, nullable: true }) tickets_overdue!: MetricMetaDto | null;
  @ApiProperty({ type: MetricMetaDto, nullable: true }) ticket_trend!: MetricMetaDto | null;
  @ApiProperty({ type: MetricMetaDto, nullable: true }) water_m3!: MetricMetaDto | null;
  @ApiProperty({ type: MetricMetaDto, nullable: true }) water_mom_pct!: MetricMetaDto | null;
  @ApiProperty({ type: MetricMetaDto, nullable: true }) water_yoy_pct!: MetricMetaDto | null;
  @ApiProperty({ type: MetricMetaDto, nullable: true }) elec_kwh!: MetricMetaDto | null;
  @ApiProperty({ type: MetricMetaDto, nullable: true }) elec_mom_pct!: MetricMetaDto | null;
  @ApiProperty({ type: MetricMetaDto, nullable: true }) loss_pct!: MetricMetaDto | null;
  @ApiProperty({ type: MetricMetaDto, nullable: true }) flags_open!: MetricMetaDto | null;
}

/** Which blocks of the overview the caller may see (role and building scope); hidden blocks are `null`. */
export class OverviewAccessDto {
  @ApiProperty({ description: 'Điện nước, thất thoát, cờ bất thường, lấp đầy' })
  operations!: boolean;
  @ApiProperty({ description: 'Tỷ lệ thu, tổng nợ, tuổi nợ' }) finance!: boolean;
  @ApiProperty({ description: 'Phiếu quá hạn và xu hướng phản ánh theo tháng' }) tickets!: boolean;
}

export class TicketTrendPointDto {
  @ApiProperty({ description: 'Tháng YYYY-MM, cùng nhãn với kỳ' }) period_code!: string;
  @ApiProperty({ description: 'Phiếu tạo trong tháng' }) created!: number;
  @ApiProperty({ description: 'Phiếu đóng trong tháng' }) closed!: number;
}

/** UX-6: one building's ticket counts for the month of the overview (counts only, no ticket text, no unit). */
export class TicketBuildingDto {
  @ApiProperty() building_id!: string;
  @ApiProperty({ example: 'A' }) building_code!: string;
  @ApiProperty({ description: 'Phiếu tạo trong tháng của kỳ' }) created!: number;
  @ApiProperty({ description: 'Phiếu đóng trong tháng của kỳ' }) closed!: number;
  @ApiProperty({ description: 'Phiếu đang xử lý đã quá hạn tính đến hôm nay' }) overdue!: number;
}

/** UX-6: tickets filed in the month of the overview and in the month before, by category. */
export class TicketCategoryDto {
  @ApiProperty({
    description: 'electric, water, elevator, security, cleaning, noise, parking, facility, other',
  })
  category!: string;
  @ApiProperty({ description: 'Phiếu tạo trong tháng của kỳ' }) created!: number;
  @ApiProperty({ description: 'Phiếu tạo trong tháng liền trước' }) created_prev!: number;
}

export class OverviewDto {
  @S('null khi xem nhiều tòa') building_id!: string | null;
  @ApiProperty() period_code!: string;
  @ApiProperty({
    type: [String],
    description: 'Kỳ có chỉ số, cũ đến mới; gồm cả kỳ chưa khóa (xem provisional_periods)',
  })
  periods!: string[];
  @ApiProperty({
    type: [String],
    description: 'Các kỳ chưa khóa chỉ số: số liệu của kỳ này là tạm tính',
  })
  provisional_periods!: string[];
  @ApiProperty({ description: 'true: kỳ chưa khóa chỉ số, số tính từ chỉ số đã nhập (AC-08)' })
  is_provisional!: boolean;
  @ApiProperty({ type: OverviewAccessDto }) access!: OverviewAccessDto;
  @ApiProperty({ type: OverviewMetaDto }) meta!: OverviewMetaDto;
  @ApiProperty({
    type: [TicketTrendPointDto],
    description: '12 tháng gần nhất; rỗng khi không có quyền xem phiếu',
  })
  ticket_trend!: TicketTrendPointDto[];
  @ApiProperty({
    type: [TicketBuildingDto],
    description: 'Phiếu theo tòa trong tháng của kỳ (UX-6); rỗng khi không có quyền xem phiếu',
  })
  ticket_by_building!: TicketBuildingDto[];
  @ApiProperty({
    type: [TicketCategoryDto],
    description:
      'Phiếu tạo theo loại: tháng của kỳ so với tháng trước (UX-6); rỗng khi không có quyền xem phiếu',
  })
  ticket_by_category!: TicketCategoryDto[];
  @ApiProperty({ example: 'Dữ liệu giả lập' }) data_label!: string;
  @N() occupancy_pct!: number | null;
  @N('Chưa có lịch sử lấp đầy: luôn null') occupancy_delta_pt!: number | null;
  @N('Chỉ khi có quyền xem báo cáo') collection_pct!: number | null;
  @N('Điểm phần trăm so với kỳ trước') collection_delta_pt!: number | null;
  @N('Chỉ khi có quyền xem báo cáo') debt_total_vnd!: number | null;
  @ApiProperty({ type: [DebtBucketDto], nullable: true }) debt_aging!: DebtBucketDto[] | null;
  @N('Chỉ khi có quyền xem báo cáo') tickets_overdue!: number | null;
  @N('Chưa có lịch sử phiếu: luôn null') tickets_overdue_delta!: number | null;
  @N() water_m3!: number | null;
  @N() water_mom_pct!: number | null;
  @N() water_yoy_pct!: number | null;
  @N() elec_kwh!: number | null;
  @N() elec_mom_pct!: number | null;
  @N('Thất thoát tổng–nhánh (%), null khi thiếu chỉ số') loss_pct!: number | null;
  @ApiProperty() flags_open!: number;
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'array', items: { type: 'number', nullable: true } },
    description: '12 kỳ gần nhất theo khóa: water, elec, loss, occupancy, collection',
  })
  sparkline!: Record<string, (number | null)[]>;
  @ApiProperty({
    type: [LossPointDto],
    description: '12 kỳ đồng hồ tổng so với tổng đồng hồ căn (U7)',
  })
  loss_series!: LossPointDto[];
}

// ---------------------------------------------------------------- building series
export class SeriesPointDto {
  @ApiProperty() period_code!: string;
  @N() total!: number | null;
  @N() same_period_last_year!: number | null;
  @N() mean6!: number | null;
  @N() sd6!: number | null;
}

export class ForecastNextDto {
  @ApiProperty() period_code!: string;
  @ApiProperty() value!: number;
  @N() low!: number | null;
  @N() high!: number | null;
}

export class BuildingSeriesDto {
  @S('null khi xem nhiều tòa') building_id!: string | null;
  @ApiProperty() period_code!: string;
  @ApiProperty({ description: 'true: kỳ chưa khóa chỉ số, số tính từ chỉ số đã nhập (AC-08)' })
  is_provisional!: boolean;
  @ApiProperty({ enum: UTILITIES }) utility!: Utility;
  @ApiProperty({ example: 'm³' }) unit_label!: string;
  @ApiProperty({ type: [SeriesPointDto] }) items!: SeriesPointDto[];
  @ApiProperty({
    type: ForecastNextDto,
    nullable: true,
    description: 'Dự báo kỳ tới của mô hình (tổng các căn); null khi dự báo tắt hoặc là điện',
  })
  forecast_next!: ForecastNextDto | null;
}

// ---------------------------------------------------------------- heat map
export class HeatCellDto {
  @ApiProperty() unit_id!: string;
  @ApiProperty() unit_code!: string;
  @ApiProperty() floor!: number;
  @ApiProperty({ description: 'Số căn trên tầng (cột của lưới)' }) stack!: number;
  @N() value!: number | null;
  @ApiProperty({ enum: ['low', 'normal', 'high', 'flag', 'missing'] }) band!: string;
}

export class HeatmapDto {
  @S('null khi xem nhiều tòa') building_id!: string | null;
  @ApiProperty() period_code!: string;
  @ApiProperty({ description: 'true: kỳ chưa khóa chỉ số, số tính từ chỉ số đã nhập (AC-08)' })
  is_provisional!: boolean;
  @ApiProperty({ enum: ['u4', 'u5'] }) metric!: string;
  @ApiProperty({ enum: UTILITIES }) utility!: Utility;
  @ApiProperty({ type: [HeatCellDto] }) items!: HeatCellDto[];
}

// ---------------------------------------------------------------- unit detail
export class UnitProfileDto {
  @ApiProperty() unit_id!: string;
  @ApiProperty() unit_code!: string;
  @ApiProperty() building_id!: string;
  @ApiProperty() building_code!: string;
  @ApiProperty() floor!: number;
  @N() area_m2!: number | null;
  @ApiProperty() occupancy_status!: string;
  @S() unit_type!: string | null;
  @N() bedrooms!: number | null;
  @N() bathrooms!: number | null;
  @S() orientation!: string | null;
  @N() position!: number | null;
  @ApiProperty({ nullable: true, type: Boolean }) corner!: boolean | null;
  @S() view!: string | null;
  @S() furnished!: string | null;
  @N() parking_slots!: number | null;
  @ApiProperty({ nullable: true, type: Boolean }) pets_allowed!: boolean | null;
  @N() household_size!: number | null;
  @S() tenure!: string | null;
  @N('Giá thuê tham chiếu: công thức ASSUMPTION') ref_rent_vnd!: number | null;
}

export class UnitSeriesPointDto {
  @ApiProperty() period_code!: string;
  @N() c!: number | null;
  @N() same_period_last_year!: number | null;
  @N() peer_median!: number | null;
  @ApiProperty() flagged!: boolean;
}

export class UnitFlagDto {
  @ApiProperty() flag_id!: string;
  @ApiProperty() rule_code!: string;
  @ApiProperty() period_code!: string;
  @ApiProperty({ enum: ['open', 'closed'] }) status!: string;
  @S() conclusion!: string | null;
  @S() ticket_id!: string | null;
}

/**
 * K1: the intensity (m³ per person, or kWh per m²) of every flat in the same peer group, as bare numbers sorted from the
 * lowest. No flat code, id or order that could tell flats apart (AC-07, D-022); the flat on screen is `self`.
 */
export class PeerStripDto {
  @ApiProperty({
    type: [Number],
    description: 'Giá trị của từng căn trong nhóm, tăng dần, không kèm căn nào',
  })
  values!: number[];
  @N('Giá trị của căn đang xem; null khi căn không có số người ở (nước) hoặc diện tích (điện)')
  self!: number | null;
  @ApiProperty({ description: 'Mức ở giữa của nhóm (trung vị của values)' }) median!: number;
  @ApiProperty({ example: 'm³/người' }) unit_label!: string;
}

export class UnitDetailDto {
  @ApiProperty() unit_id!: string;
  @ApiProperty({ enum: UTILITIES }) utility!: Utility;
  @ApiProperty() unit_label!: string;
  @ApiProperty() period_code!: string;
  @ApiProperty({ description: 'true: kỳ chưa khóa chỉ số, số tính từ chỉ số đã nhập (AC-08)' })
  is_provisional!: boolean;
  @ApiProperty({ type: UnitProfileDto }) profile!: UnitProfileDto;
  @ApiProperty({ type: [UnitSeriesPointDto] }) series!: UnitSeriesPointDto[];
  @N('So kỳ trước, %') u2!: number | null;
  @N('So cùng kỳ năm trước, %') u3!: number | null;
  @N('So trung bình 6 kỳ, lần') u4!: number | null;
  @N('So trung vị nhóm tương tự, lần') u5!: number | null;
  @ApiProperty({ nullable: true, enum: ['low', 'mid', 'high'], type: String }) u5b!: string | null;
  @N('m³/người hoặc kWh/m²') u6!: number | null;
  @S('Nhóm tương tự bằng lời, ví dụ "2PN, 3–4 người"') peer_group!: string | null;
  @ApiProperty({
    type: PeerStripDto,
    nullable: true,
    description: 'Dải điểm của nhóm tương tự (K1); null khi chưa đủ căn giống để so sánh',
  })
  peer_strip!: PeerStripDto | null;
  @N() window_mean!: number | null;
  @N() window_sd!: number | null;
  @N('Điểm z so với 12 kỳ trước') z!: number | null;
  @ApiProperty({ type: [UnitFlagDto] }) flags!: UnitFlagDto[];
  @ApiProperty({ type: [String], description: 'Gợi ý tính bởi API, không ghi cơ sở dữ liệu' })
  hints!: string[];
  @S('Phiếu kiểm tra rò rỉ đang mở của căn') open_ticket_id!: string | null;
}

// ---------------------------------------------------------------- anomalies
export class AnomalyRowDto {
  @ApiProperty({
    enum: ['flag', 'hint'],
    description: 'flag = cờ A3 thật; hint = gợi ý do API tính',
  })
  kind!: string;
  @S() flag_id!: string | null;
  @S() unit_id!: string | null;
  @S('null với cờ cấp tòa') unit_code!: string | null;
  @ApiProperty() building_id!: string;
  @ApiProperty() building_code!: string;
  @ApiProperty({
    description:
      'zero_streak, jump, zscore, master_loss, vacant_usage, peer_outlier hoặc forecast_check',
  })
  rule!: string;
  @ApiProperty() period_code!: string;
  @ApiProperty({ nullable: true, enum: ['open', 'closed'], type: String }) status!: string | null;
  @S() conclusion!: string | null;
  @N('Số đo: m³, kWh, % hoặc lần tùy luật') value!: number | null;
  @N('Mức tham chiếu của luật (trung bình cửa sổ, ngưỡng...)') reference!: number | null;
  @S() ticket_id!: string | null;
  @ApiProperty({ example: 'cần kiểm tra' }) label!: string;
}

export class AnomaliesDto {
  @S('null khi xem nhiều tòa') building_id!: string | null;
  @ApiProperty() period_code!: string;
  @ApiProperty({ description: 'true: kỳ chưa khóa chỉ số, số tính từ chỉ số đã nhập (AC-08)' })
  is_provisional!: boolean;
  @ApiProperty({ type: [AnomalyRowDto] }) items!: AnomalyRowDto[];
}

export class FlagTicketDto {
  @ApiProperty() ticket_id!: string;
  @ApiProperty({ description: 'false: cờ đã có phiếu, trả lại phiếu cũ' }) created!: boolean;
}

// ---------------------------------------------------------------- resident
export class FeeDueDto {
  @ApiProperty() period_code!: string;
  @ApiProperty() amount_vnd!: number;
  @ApiProperty() due_date!: string;
}

export class MyUsagePointDto {
  @ApiProperty() period_code!: string;
  @N() c!: number | null;
  @N() same_period_last_year!: number | null;
  @N('Trung vị nhóm tương tự cùng kỳ') peer_median!: number | null;
}

export class MyUsageDto {
  @ApiProperty({ enum: UTILITIES }) utility!: Utility;
  @ApiProperty() unit_label!: string;
  @ApiProperty() unit_id!: string;
  @ApiProperty() unit_code!: string;
  @ApiProperty() period_code!: string;
  @ApiProperty({ description: 'true: kỳ chưa khóa chỉ số, số tính từ chỉ số đã nhập (AC-08)' })
  is_provisional!: boolean;
  @ApiProperty({ example: 'Dữ liệu giả lập' }) data_label!: string;
  @N() c!: number | null;
  @S('Nhóm tương tự bằng lời, ví dụ "2PN, 3–4 người"') peer_group!: string | null;
  @ApiProperty({ type: [MyUsagePointDto] }) series!: MyUsagePointDto[];
  @N() u2!: number | null;
  @N() u3!: number | null;
  @N() u5!: number | null;
  @ApiProperty({ nullable: true, enum: ['low', 'mid', 'high'], type: String }) u5b!: string | null;
  @N() u6!: number | null;
  @ApiProperty({ description: 'Câu giải thích theo mẫu cố định (không dùng LLM)' })
  explanation!: string;
  @ApiProperty({ type: FeeDueDto, nullable: true }) fee_due!: FeeDueDto | null;
}
