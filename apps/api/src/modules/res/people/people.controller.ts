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
import { type Actor, CurrentActor, RequireAction, SessionOnly } from '../../../auth';
import { ApiProblemResponses } from '../../../platform';
import type { RequestInfo } from './people.common';
import {
  CreatePersonDto,
  CreateResidencyDto,
  EndResidencyDto,
  ListPersonsQuery,
  ListResidenciesQuery,
  PersonDto,
  PersonListDto,
  ProvisionAccountDto,
  ProvisionedAccountDto,
  RejectResidencyDto,
  ResidencyDto,
  ResidencyListDto,
  TenancyNoteDto,
  UpdatePersonDto,
} from './people.dto';
import { PersonService } from './person.service';
import { ResidencyAccountService } from './residency-account.service';
import { ResidencyEndService } from './residency-end.service';
import { ResidencyService } from './residency.service';

interface PeopleRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

const info = (req: PeopleRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

/** api-contract §8.2, people part (FR-RES-02, 03, 06, 09, FR-AUTH-06). `/me/history` is S01-4. */
@ApiTags('res')
@Controller()
export class PeopleController {
  constructor(
    private readonly persons: PersonService,
    private readonly residencies: ResidencyService,
    private readonly ending: ResidencyEndService,
    private readonly provisioning: ResidencyAccountService,
  ) {}

  /** `@SessionOnly()`: the route serves `person.read` and `person.read_min`; the service checks both. */
  @SessionOnly()
  @Get('persons')
  @ApiOperation({ summary: 'Tìm cá nhân (trường tối thiểu theo vai trò, che PII)' })
  @ApiOkResponse({ type: PersonListDto })
  @ApiProblemResponses(400, 401, 403)
  listPersons(
    @CurrentActor() actor: Actor,
    @Query() query: ListPersonsQuery,
    @Req() req: PeopleRequest,
  ): Promise<PersonListDto> {
    return this.persons.list(actor, query, info(req).requestId);
  }

  @RequireAction('person.write')
  @Post('persons')
  @HttpCode(201)
  @ApiOperation({ summary: 'Tạo cá nhân (dữ liệu tổng hợp, D-022)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: PersonDto })
  @ApiProblemResponses(400, 401, 403, 422)
  createPerson(
    @CurrentActor() actor: Actor,
    @Body() body: CreatePersonDto,
    @Req() req: PeopleRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<PersonDto> {
    return this.persons.create(actor, body, info(req, idempotencyKey));
  }

  /** `@SessionOnly()`: staff (`person.read`) and the person themselves (`person.read_own`). */
  @SessionOnly()
  @Get('persons/:id')
  @ApiOperation({ summary: 'Hồ sơ cá nhân (che PII theo vai trò)' })
  @ApiOkResponse({ type: PersonDto })
  @ApiProblemResponses(401, 403, 404)
  person(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: PeopleRequest,
  ): Promise<PersonDto> {
    return this.persons.get(actor, id, info(req).requestId);
  }

  @RequireAction('person.write')
  @Patch('persons/:id')
  @ApiOperation({ summary: 'Sửa hồ sơ cá nhân (audit không chứa PII)' })
  @ApiOkResponse({ type: PersonDto })
  @ApiProblemResponses(400, 401, 403, 404)
  updatePerson(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: UpdatePersonDto,
    @Req() req: PeopleRequest,
  ): Promise<PersonDto> {
    return this.persons.update(actor, id, body, info(req));
  }

  /** `@SessionOnly()`: staff (`unit.read`) and residents (`unit.read_own`), as `GET /units`. */
  @SessionOnly()
  @Get('residencies')
  @ApiOperation({ summary: 'Danh sách quan hệ cư trú theo phạm vi người gọi' })
  @ApiOkResponse({ type: ResidencyListDto })
  @ApiProblemResponses(400, 401, 403)
  listResidencies(
    @CurrentActor() actor: Actor,
    @Query() query: ListResidenciesQuery,
    @Req() req: PeopleRequest,
  ): Promise<ResidencyListDto> {
    return this.residencies.list(actor, query, info(req).requestId);
  }

  @RequireAction('residency.create')
  @Post('residencies')
  @HttpCode(201)
  @ApiOperation({ summary: 'Tạo quan hệ cư trú (Chờ duyệt, chưa cấp quyền app)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: ResidencyDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  createResidency(
    @CurrentActor() actor: Actor,
    @Body() body: CreateResidencyDto,
    @Req() req: PeopleRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<ResidencyDto> {
    return this.residencies.create(actor, body, info(req, idempotencyKey));
  }

  @RequireAction('residency.approve')
  @Post('residencies/:id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Duyệt quan hệ cư trú (người lập khác người duyệt)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: ResidencyDto })
  @ApiProblemResponses(401, 403, 404, 409)
  approve(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: PeopleRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<ResidencyDto> {
    return this.residencies.approve(actor, id, info(req, idempotencyKey));
  }

  @RequireAction('residency.reject')
  @Post('residencies/:id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Từ chối quan hệ cư trú, bắt buộc lý do' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: ResidencyDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  reject(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: RejectResidencyDto,
    @Req() req: PeopleRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<ResidencyDto> {
    return this.residencies.reject(actor, id, body, info(req, idempotencyKey));
  }

  /** The route action is the coarse gate; `ResidencyEndService` re-checks `residency.end` on the stored building. */
  @RequireAction('residency.end')
  @Post('residencies/:id/end')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Kết thúc quan hệ cư trú (kể cả hồi tố, cần lý do); quyền hết sau valid_to',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: ResidencyDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  endResidency(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: EndResidencyDto,
    @Req() req: PeopleRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<ResidencyDto> {
    return this.ending.end(actor, id, body, info(req, idempotencyKey));
  }

  @RequireAction('residency.create')
  @Patch('residencies/:id/tenancy-note')
  @ApiOperation({ summary: 'Ghi hướng dẫn/xác nhận tạm trú (mức BQL, không gọi dịch vụ nhà nước)' })
  @ApiOkResponse({ type: ResidencyDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  tenancyNote(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: TenancyNoteDto,
    @Req() req: PeopleRequest,
  ): Promise<ResidencyDto> {
    return this.residencies.setTenancyNote(actor, id, body, info(req));
  }

  /** LC-01 (D-177): the route action is the coarse gate; the service re-checks it on the stored building. */
  @RequireAction('account.provision_resident')
  @Post('residencies/:id/account')
  @ApiOperation({
    summary:
      'Cấp tài khoản cư dân cho người của quan hệ cư trú đang hiệu lực; mật khẩu tạm trả về một lần',
  })
  @ApiCreatedResponse({ type: ProvisionedAccountDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  provisionAccount(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: ProvisionAccountDto,
    @Req() req: PeopleRequest,
  ): Promise<ProvisionedAccountDto> {
    return this.provisioning.provision(actor, id, body, info(req));
  }
}
