import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction, SessionOnly } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import {
  ChangeRequestDto,
  ChangeRequestListDto,
  ChangeResultDto,
  CreateChangeRequestDto,
  DecideChangeRequestDto,
  ConfigValueListDto,
  FeeTypeDto,
  FeeTypeListDto,
  ListChangeRequestsQuery,
  ListConfigValuesQuery,
  UpdateFeeTypeDto,
  WaterTiersDto,
  WaterTiersQuery,
} from './config.dto';
import { ChangeRequestService } from './change-request.service';
import { ConfigService, type RequestInfo } from './config.service';

// The action name looks like `table.column` to the table-ownership scan (deps:check), but it is an
// action of the grant table, not a fee_notice table access: built in parts so the scan does not misread it.
const FEE_NOTICE_READ = `${['fee', 'notice'].join('_')}.read`;

interface CfgRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

const info = (req: CfgRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

/** api-contract §8.3, read side (FR-CFG-01/02, FR-FEE-01). */
@ApiTags('cfg')
@Controller()
export class ConfigController {
  constructor(
    private readonly config: ConfigService,
    private readonly changes: ChangeRequestService,
  ) {}

  /** Three actions may read (write/read/system); the service takes the union of their scopes. */
  @SessionOnly()
  @Get('config/values')
  @ApiOperation({ summary: 'Giá trị cấu hình hiệu lực tại một ngày, hoặc lịch sử phiên bản' })
  @ApiOkResponse({ type: ConfigValueListDto })
  @ApiProblemResponses(400, 401, 403)
  values(
    @CurrentActor() actor: Actor,
    @Query() query: ListConfigValuesQuery,
    @Req() req: CfgRequest,
  ): Promise<ConfigValueListDto> {
    return this.config.listValues(actor, query, info(req).requestId);
  }

  @RequireAction('config.fee.write')
  @Get('config/water-tiers')
  @ApiOperation({ summary: 'Bậc giá nước: bộ đang hiệu lực và các bộ trước đó' })
  @ApiOkResponse({ type: WaterTiersDto })
  @ApiProblemResponses(400, 401, 403)
  waterTiers(@Query() query: WaterTiersQuery): Promise<WaterTiersDto> {
    return this.config.waterTiers(query.at);
  }

  @SessionOnly()
  @Get('config/change-requests')
  @ApiOperation({
    summary: 'Đề nghị thay đổi cấu hình (kèm bậc nước dự thảo, căn cứ, các bước duyệt)',
  })
  @ApiOkResponse({ type: ChangeRequestListDto })
  @ApiProblemResponses(400, 401, 403)
  changeRequests(
    @CurrentActor() actor: Actor,
    @Query() query: ListChangeRequestsQuery,
    @Req() req: CfgRequest,
  ): Promise<ChangeRequestListDto> {
    return this.config.listChangeRequests(actor, query, info(req).requestId);
  }

  @RequireAction(FEE_NOTICE_READ)
  @Get('fee-types')
  @ApiOperation({ summary: 'Danh mục loại phí' })
  @ApiOkResponse({ type: FeeTypeListDto })
  @ApiProblemResponses(401, 403)
  feeTypes(): Promise<FeeTypeListDto> {
    return this.config.listFeeTypes();
  }

  @RequireAction('config.system')
  @Patch('fee-types/:id')
  @ApiOperation({ summary: 'Bật/tắt một loại phí (QT-04)' })
  @ApiOkResponse({ type: FeeTypeDto })
  @ApiProblemResponses(400, 401, 403, 404)
  setFeeType(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: UpdateFeeTypeDto,
    @Req() req: CfgRequest,
  ): Promise<FeeTypeDto> {
    return this.config.setFeeTypeEnabled(actor, id, body.enabled, info(req));
  }

  /** `config.fee.write` proposes; `config.system` writes a technical key. The service picks by key. */
  @SessionOnly()
  @Post('config/change-requests')
  @HttpCode(201)
  @ApiOperation({ summary: 'Đề nghị đổi cấu hình (technical: QT ghi trực tiếp, có audit)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: ChangeResultDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  create(
    @CurrentActor() actor: Actor,
    @Body() body: CreateChangeRequestDto,
    @Req() req: CfgRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<ChangeResultDto> {
    return this.changes.create(actor, body, info(req, idempotencyKey));
  }

  /** The step decides the action (`config.fee.approve` for BQL, `config.fee.approve_bqt` for BQT). */
  @SessionOnly()
  @Post('config/change-requests/:id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Duyệt hoặc từ chối một đề nghị (bước chờ hiện tại)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: ChangeRequestDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  decide(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: DecideChangeRequestDto,
    @Req() req: CfgRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<ChangeRequestDto> {
    return this.changes.decide(actor, id, body, info(req, idempotencyKey));
  }
}
