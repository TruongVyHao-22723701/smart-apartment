import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { type Actor, CurrentActor, SessionOnly } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import { AssetService } from './asset.service';
import type { RequestInfo } from './mnt.common';
import {
  AssetChangeDto,
  AssetChangeListDto,
  AssetChangeRequestDto,
  AssetListDto,
  ContractorRecordInputDto,
  ContractorRecordViewDto,
  CreatePlanDto,
  DecisionDto,
  ListAssetChangesQuery,
  ListAssetsQuery,
  ListPlansQuery,
  ListTasksQuery,
  MaintenanceReportDto,
  MaintenanceReportQuery,
  PlanDto,
  PlanListDto,
  SubmitChecklistDto,
  TaskListDto,
  WorkOrderDetailDto,
} from './mnt.dto';
import { PlanService } from './plan.service';
import { TaskService } from './task.service';

interface MntRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

const info = (req: MntRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

/**
 * api-contract §8.8 (FR-MNT-01…09). `SessionOnly` routes check their action(s) in the service, because
 * the permitted actor depends on the object (its building, its assignee) or on which step is pending.
 * The equipment QR routes are in `AssetQrController`.
 */
@ApiTags('mnt')
@Controller()
export class MntController {
  constructor(
    private readonly assets: AssetService,
    private readonly plans: PlanService,
    private readonly tasks: TaskService,
  ) {}

  @SessionOnly()
  @Get('assets')
  @ApiOperation({ summary: 'Danh mục thiết bị (FR-MNT-01)' })
  @ApiOkResponse({ type: AssetListDto })
  @ApiProblemResponses(400, 401, 403)
  listAssets(
    @CurrentActor() actor: Actor,
    @Query() query: ListAssetsQuery,
    @Req() req: MntRequest,
  ): Promise<AssetListDto> {
    return this.assets.list(actor, query, info(req).requestId);
  }

  @SessionOnly()
  @Post('asset-changes')
  @HttpCode(201)
  @ApiOperation({ summary: 'Đề nghị tạo/sửa/ngừng thiết bị (CR-001)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: AssetChangeDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  requestChange(
    @CurrentActor() actor: Actor,
    @Body() body: AssetChangeRequestDto,
    @Req() req: MntRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<AssetChangeDto> {
    return this.assets.request(actor, body, info(req, key));
  }

  @SessionOnly()
  @Get('asset-changes')
  @ApiOperation({ summary: 'Đề nghị thay đổi thiết bị: của mình (Kỹ thuật) hoặc của tòa (BQL)' })
  @ApiOkResponse({ type: AssetChangeListDto })
  @ApiProblemResponses(400, 401, 403)
  listChanges(
    @CurrentActor() actor: Actor,
    @Query() query: ListAssetChangesQuery,
    @Req() req: MntRequest,
  ): Promise<AssetChangeListDto> {
    return this.assets.listChanges(actor, query, info(req).requestId);
  }

  @SessionOnly()
  @Post('asset-changes/:id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'BQL duyệt hoặc từ chối đề nghị thay đổi thiết bị' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: AssetChangeDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  decideChange(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: DecisionDto,
    @Req() req: MntRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<AssetChangeDto> {
    return this.assets.decide(actor, id, body, info(req, key));
  }

  @SessionOnly()
  @Get('maintenance-plans')
  @ApiOperation({ summary: 'Kế hoạch bảo trì (BQT chỉ thấy bản có bước BQT)' })
  @ApiOkResponse({ type: PlanListDto })
  @ApiProblemResponses(400, 401, 403)
  listPlans(
    @CurrentActor() actor: Actor,
    @Query() query: ListPlansQuery,
    @Req() req: MntRequest,
  ): Promise<PlanListDto> {
    return this.plans.list(actor, query, info(req).requestId);
  }

  @SessionOnly()
  @Post('maintenance-plans')
  @HttpCode(201)
  @ApiOperation({ summary: 'Lập kế hoạch: chu kỳ, checklist, ngày hiệu lực (FR-MNT-02)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: PlanDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  createPlan(
    @CurrentActor() actor: Actor,
    @Body() body: CreatePlanDto,
    @Req() req: MntRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<PlanDto> {
    return this.plans.create(actor, body, info(req, key));
  }

  @SessionOnly()
  @Post('maintenance-plans/:id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'BQL duyệt, rồi BQT nếu bật; có thể từ chối kèm lý do (FR-MNT-06)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: PlanDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  decidePlan(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: DecisionDto,
    @Req() req: MntRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<PlanDto> {
    return this.plans.decide(actor, id, body, info(req, key));
  }

  @SessionOnly()
  @Get('maintenance-tasks')
  @ApiOperation({ summary: 'Công việc bảo trì theo ca/hạn (Kỹ thuật: của mình)' })
  @ApiOkResponse({ type: TaskListDto })
  @ApiProblemResponses(400, 401, 403)
  listTasks(
    @CurrentActor() actor: Actor,
    @Query() query: ListTasksQuery,
    @Req() req: MntRequest,
  ): Promise<TaskListDto> {
    return this.tasks.list(actor, query, info(req).requestId);
  }

  @SessionOnly()
  @Get('work-orders/:id')
  @ApiOperation({ summary: 'Work order bảo trì kèm checklist' })
  @ApiOkResponse({ type: WorkOrderDetailDto })
  @ApiProblemResponses(401, 403, 404)
  getWorkOrder(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: MntRequest,
  ): Promise<WorkOrderDetailDto> {
    return this.tasks.get(actor, id, info(req).requestId);
  }

  @SessionOnly()
  @Post('work-orders/:id/checklist')
  @HttpCode(200)
  @ApiOperation({ summary: 'Nộp kết quả checklist: ảnh bắt buộc, mục lỗi sinh ticket' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: WorkOrderDetailDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  submitChecklist(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: SubmitChecklistDto,
    @Req() req: MntRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<WorkOrderDetailDto> {
    return this.tasks.submit(actor, id, body, info(req, key));
  }

  @SessionOnly()
  @Post('work-orders/:id/confirm')
  @HttpCode(200)
  @ApiOperation({ summary: 'BQL xác nhận kết quả; công việc hoàn thành' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: WorkOrderDetailDto })
  @ApiProblemResponses(401, 403, 404, 409)
  confirm(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: MntRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<WorkOrderDetailDto> {
    return this.tasks.confirm(actor, id, info(req, key));
  }

  @SessionOnly()
  @Post('work-orders/:id/contractor-records')
  @HttpCode(201)
  @ApiOperation({ summary: 'BQL nhập biên bản nhà thầu bảo trì (FR-MNT-09)' })
  @ApiCreatedResponse({ type: ContractorRecordViewDto })
  @ApiProblemResponses(400, 401, 403, 404, 422)
  addContractorRecord(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: ContractorRecordInputDto,
    @Req() req: MntRequest,
  ): Promise<ContractorRecordViewDto> {
    return this.tasks.addContractorRecord(actor, id, body, info(req));
  }

  @SessionOnly()
  @Get('reports/maintenance')
  @ApiOperation({ summary: 'Tỷ lệ việc bảo trì quá hạn (FR-MNT-07)' })
  @ApiOkResponse({ type: MaintenanceReportDto })
  @ApiProblemResponses(400, 401, 403)
  report(
    @CurrentActor() actor: Actor,
    @Query() query: MaintenanceReportQuery,
    @Req() req: MntRequest,
  ): Promise<MaintenanceReportDto> {
    return this.tasks.report(actor, query, info(req).requestId);
  }
}
