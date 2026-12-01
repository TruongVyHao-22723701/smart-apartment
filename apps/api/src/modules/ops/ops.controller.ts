import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction, SessionOnly } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import { AuditLogListDto, CorrectAuditLogDto, ListAuditLogsQuery } from './audit.dto';
import { AuditLogService } from './audit.service';
import type { RequestInfo } from './ops.common';
import { ReportDto, ReportQuery } from './report.dto';
import { ReportService } from './report.service';

interface OpsRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}
interface FileResponse {
  setHeader(name: string, value: string): unknown;
}
const info = (req: OpsRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

class AuditCorrectionDto {
  @ApiProperty() id!: string;
  @ApiProperty({ description: 'Bản ghi gốc được đính chính' }) corrects_audit_id!: string;
}

/**
 * api-contract §8.12 (FR-AUD-01…05, 07). `SessionOnly` routes check their actions in the service: the
 * role that may open a report or the log differs by report and by scope.
 */
@ApiTags('ops')
@Controller()
export class OpsController {
  constructor(
    private readonly reports: ReportService,
    private readonly logs: AuditLogService,
  ) {}

  @SessionOnly()
  @Get('audit-logs')
  @ApiOperation({ summary: 'Nhật ký thao tác, chỉ đọc; BQT chỉ thấy tổng hợp (FR-AUD-01, BR-784)' })
  @ApiOkResponse({ type: AuditLogListDto })
  @ApiProblemResponses(400, 401, 403)
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListAuditLogsQuery,
    @Req() req: OpsRequest,
  ): Promise<AuditLogListDto> {
    return this.logs.list(actor, query, info(req).requestId);
  }

  @RequireAction('audit.correct')
  @Post('audit-logs/:id/corrections')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Thêm bản đính chính liên kết bản ghi sai; không sửa/xóa bản gốc (FR-AUD-07)',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: AuditCorrectionDto })
  @ApiProblemResponses(400, 401, 403, 404, 422)
  correct(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: CorrectAuditLogDto,
    @Req() req: OpsRequest,
    @Headers('idempotency-key') key?: string,
  ): Promise<AuditCorrectionDto> {
    return this.logs.correct(actor, id, body, info(req, key));
  }

  @SessionOnly()
  @Get('reports/:name')
  @ApiOperation({
    summary:
      'Báo cáo tổng hợp theo vai trò: debt-aging-summary, overdue-tickets, overdue-maintenance, meter-anomalies, water-loss, qr-scans (FR-AUD-03/04)',
  })
  @ApiOkResponse({ type: ReportDto })
  @ApiProblemResponses(400, 401, 403, 404)
  report(
    @CurrentActor() actor: Actor,
    @Param('name') name: string,
    @Query() query: ReportQuery,
    @Req() req: OpsRequest,
  ): Promise<ReportDto> {
    return this.reports.get(actor, name, query, info(req).requestId);
  }

  @RequireAction('report.read')
  @Post('reports/:name/export')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Xuất báo cáo ra CSV (mở được bằng Excel), chỉ cột tổng hợp (FR-AUD-05)',
  })
  @ApiProduces('text/csv')
  @ApiOkResponse({
    description: 'Tệp CSV UTF-8 (BOM)',
    schema: { type: 'string', format: 'binary' },
  })
  @ApiProblemResponses(400, 401, 403, 404)
  async exportReport(
    @CurrentActor() actor: Actor,
    @Param('name') name: string,
    @Query() query: ReportQuery,
    @Req() req: OpsRequest,
    @Res({ passthrough: true }) res: FileResponse,
  ): Promise<string> {
    const { filename, csv } = await this.reports.exportCsv(actor, name, query, info(req));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    return csv;
  }
}
