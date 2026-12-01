import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction, SessionOnly } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import type { RequestInfo } from './mtr.common';
import {
  BillingPeriodDto,
  BillingPeriodListDto,
  ListCorrectionsQuery,
  MeterReadingCorrectionDto,
  MeterReadingCorrectionListDto,
  RejectCorrectionDto,
  RequestCorrectionDto,
  ListMetersQuery,
  ListReadingsQuery,
  ListReplacementsQuery,
  MeterListDto,
  MeterReadingDto,
  MeterReadingListDto,
  MeterReplacementDto,
  MeterReplacementListDto,
  OcrStatusDto,
  OpenPeriodDto,
  RecordReadingDto,
  RequestReplacementDto,
} from './mtr.dto';
import { CorrectionService } from './correction.service';
import { PeriodService } from './period.service';
import { ReadingService } from './reading.service';
import { ReplacementService } from './replacement.service';

interface MtrRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

const info = (req: MtrRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

/**
 * api-contract §8.4 (FR-MTR-01…09). The approval of a correction moves money, so FEE serves it (data-model §6A);
 * OCR runs on the device (S19): a reading only says its source.
 */
@ApiTags('mtr')
@Controller()
export class MeterController {
  constructor(
    private readonly periods: PeriodService,
    private readonly readings: ReadingService,
    private readonly replacements: ReplacementService,
    private readonly corrections: CorrectionService,
  ) {}

  // ---------------------------------------------------------------- periods
  /** Three actions may read (record / fee notice / close summary); the service checks them. */
  @SessionOnly()
  @Get('billing-periods')
  @ApiOperation({ summary: 'Kỳ thanh toán và trạng thái khóa chỉ số' })
  @ApiOkResponse({ type: BillingPeriodListDto })
  @ApiProblemResponses(401, 403)
  listPeriods(@CurrentActor() actor: Actor, @Req() req: MtrRequest): Promise<BillingPeriodListDto> {
    return this.periods.list(actor, info(req).requestId);
  }

  @RequireAction('config.system')
  @Post('billing-periods')
  @HttpCode(201)
  @ApiOperation({ summary: 'Mở kỳ theo ngày chốt hằng tháng (QT-03)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: BillingPeriodDto })
  @ApiProblemResponses(400, 401, 403, 409, 422)
  openPeriod(
    @CurrentActor() actor: Actor,
    @Body() body: OpenPeriodDto,
    @Req() req: MtrRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<BillingPeriodDto> {
    return this.periods.open(actor, body, info(req, key));
  }

  @RequireAction('billing_period.lock_readings_request')
  @Post('billing-periods/:id/lock-readings')
  @HttpCode(200)
  @ApiOperation({ summary: 'Đề nghị khóa chỉ số kỳ (FR-MTR-07)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: BillingPeriodDto })
  @ApiProblemResponses(401, 403, 404, 409)
  requestLock(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: MtrRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<BillingPeriodDto> {
    return this.periods.requestLock(actor, id, info(req, key));
  }

  @RequireAction('billing_period.lock_readings_approve')
  @Post('billing-periods/:id/lock-readings/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'BQL duyệt khóa chỉ số kỳ; thiếu chỉ số được đánh dấu (FR-MTR-06/07)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: BillingPeriodDto })
  @ApiProblemResponses(401, 403, 404, 409)
  approveLock(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: MtrRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<BillingPeriodDto> {
    return this.periods.approveLock(actor, id, info(req, key));
  }

  // ---------------------------------------------------------------- meters and readings
  @RequireAction('meter_reading.record')
  @Get('meters')
  @ApiOperation({ summary: 'Đồng hồ tổng và căn hộ trong phạm vi' })
  @ApiOkResponse({ type: MeterListDto })
  @ApiProblemResponses(400, 401, 403)
  listMeters(
    @CurrentActor() actor: Actor,
    @Query() query: ListMetersQuery,
    @Req() req: MtrRequest,
  ): Promise<MeterListDto> {
    return this.readings.listMeters(actor, query, info(req).requestId);
  }

  /** Two actions (record / verify) may read; the service takes the union of their scopes. */
  @SessionOnly()
  @Get('meter-readings')
  @ApiOperation({ summary: 'Chỉ số theo kỳ, đồng hồ, trạng thái' })
  @ApiOkResponse({ type: MeterReadingListDto })
  @ApiProblemResponses(400, 401, 403)
  listReadings(
    @CurrentActor() actor: Actor,
    @Query() query: ListReadingsQuery,
    @Req() req: MtrRequest,
  ): Promise<MeterReadingListDto> {
    return this.readings.list(actor, query, info(req).requestId);
  }

  @RequireAction('meter_reading.record')
  @Get('meter-readings/ocr-status')
  @ApiOperation({ summary: 'OCR đọc số có được dùng lúc này không (FR-OCR-01, FR-AI-02)' })
  @ApiOkResponse({ type: OcrStatusDto })
  @ApiProblemResponses(401, 403)
  ocrStatus(): Promise<OcrStatusDto> {
    return this.readings.ocrStatus();
  }

  @RequireAction('meter_reading.record')
  @Post('meter-readings')
  @HttpCode(201)
  @ApiOperation({ summary: 'Nhập chỉ số kèm ảnh (chặn số giảm), kể cả bản giữa kỳ' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: MeterReadingDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  record(
    @CurrentActor() actor: Actor,
    @Body() body: RecordReadingDto,
    @Req() req: MtrRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<MeterReadingDto> {
    return this.readings.record(actor, body, info(req, key));
  }

  @RequireAction('meter_reading.verify')
  @Post('meter-readings/:id/verify')
  @HttpCode(200)
  @ApiOperation({ summary: 'Kiểm lần hai (người ghi ≠ người kiểm khi tách quyền bật)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: MeterReadingDto })
  @ApiProblemResponses(401, 403, 404, 409)
  verify(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: MtrRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<MeterReadingDto> {
    return this.readings.verify(actor, id, info(req, key));
  }

  // ---------------------------------------------------------------- replacements
  /** The requester sees their own, a BQL head the pending ones; two actions, so the service checks. */
  @SessionOnly()
  @Get('meter-replacements')
  @ApiOperation({ summary: 'Hồ sơ thay/quay vòng đồng hồ' })
  @ApiOkResponse({ type: MeterReplacementListDto })
  @ApiProblemResponses(400, 401, 403)
  listReplacements(
    @CurrentActor() actor: Actor,
    @Query() query: ListReplacementsQuery,
    @Req() req: MtrRequest,
  ): Promise<MeterReplacementListDto> {
    return this.replacements.list(actor, query, info(req).requestId);
  }

  @RequireAction('meter_replacement.request')
  @Post('meter-replacements')
  @HttpCode(201)
  @ApiOperation({ summary: 'Đề nghị thay/quay vòng đồng hồ (chờ BQL duyệt)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: MeterReplacementDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  requestReplacement(
    @CurrentActor() actor: Actor,
    @Body() body: RequestReplacementDto,
    @Req() req: MtrRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<MeterReplacementDto> {
    return this.replacements.request(actor, body, info(req, key));
  }

  @RequireAction('meter_replacement.approve')
  @Post('meter-replacements/:id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Trưởng/phó BQL duyệt thay đồng hồ' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: MeterReplacementDto })
  @ApiProblemResponses(401, 403, 404, 409)
  approveReplacement(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: MtrRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<MeterReplacementDto> {
    return this.replacements.approve(actor, id, info(req, key));
  }

  // ---------------------------------------------------------------- corrections (FR-MTR-07, FR-MTR-09)
  @RequireAction('meter_reading_correction.read')
  @Get('meter-reading-corrections')
  @ApiOperation({ summary: 'Đính chính chỉ số (người đề nghị: của mình; người đọc: theo tòa)' })
  @ApiOkResponse({ type: MeterReadingCorrectionListDto })
  @ApiProblemResponses(400, 401, 403)
  listCorrections(
    @CurrentActor() actor: Actor,
    @Query() query: ListCorrectionsQuery,
    @Req() req: MtrRequest,
  ): Promise<MeterReadingCorrectionListDto> {
    return this.corrections.list(actor, query, info(req).requestId);
  }

  @RequireAction('meter_reading_correction.read')
  @Get('meter-reading-corrections/:id')
  @ApiOperation({ summary: 'Chi tiết một đính chính chỉ số' })
  @ApiOkResponse({ type: MeterReadingCorrectionDto })
  @ApiProblemResponses(401, 403, 404)
  getCorrection(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: MtrRequest,
  ): Promise<MeterReadingCorrectionDto> {
    return this.corrections.get(actor, id, info(req).requestId);
  }

  @RequireAction('meter_reading_correction.request')
  @Post('meter-reading-corrections')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Đề nghị đính chính chỉ số đã khóa (chỉ-thêm, một bản chờ mỗi điểm đọc)',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiCreatedResponse({ type: MeterReadingCorrectionDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  requestCorrection(
    @CurrentActor() actor: Actor,
    @Body() body: RequestCorrectionDto,
    @Req() req: MtrRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<MeterReadingCorrectionDto> {
    return this.corrections.request(actor, body, info(req, key));
  }

  @RequireAction('meter_reading_correction.approve')
  @Post('meter-reading-corrections/:id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'BQL từ chối đính chính (lý do bắt buộc; PROPOSAL)' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOkResponse({ type: MeterReadingCorrectionDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  rejectCorrection(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: RejectCorrectionDto,
    @Req() req: MtrRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<MeterReadingCorrectionDto> {
    return this.corrections.reject(actor, id, body.reason, info(req, key));
  }
}
