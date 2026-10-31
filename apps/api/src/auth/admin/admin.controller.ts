import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiProblemResponses } from '../../platform';
import { CurrentActor, RequireAction, type Actor } from '../policy';
import { AccountAdminService } from './admin.service';
import {
  AccountIdDto,
  AccountPageDto,
  AccountQueryDto,
  AccountResultDto,
  AssignmentIdDto,
  AssignmentPageDto,
  AssignmentViewDto,
  CreateAccountDto,
  CreateAccountResultDto,
  EndRoleDto,
  GrantRoleDto,
  PageDto,
  PatchAccountDto,
} from './admin.dto';

interface AdminRequest {
  id?: unknown;
}
const requestId = (req: AdminRequest) => (req.id === undefined ? undefined : String(req.id));

@ApiTags('account-admin')
@ApiProblemResponses(400, 401, 403, 404, 409, 422)
@Controller('accounts')
export class AccountAdminController {
  constructor(private readonly admin: AccountAdminService) {}

  @Get()
  @RequireAction('account.manage')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'QT-01: danh sách tài khoản, keyset cursor' })
  @ApiOkResponse({ type: AccountPageDto })
  list(@CurrentActor() actor: Actor, @Query() query: AccountQueryDto) {
    return this.admin.list(actor, query);
  }

  @Post()
  @RequireAction('account.manage')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Tạo tài khoản; không trả mật khẩu' })
  @ApiCreatedResponse({ type: CreateAccountResultDto })
  create(
    @CurrentActor() actor: Actor,
    @Body() body: CreateAccountDto,
    @Headers('idempotency-key') key: string | undefined,
    @Req() req: AdminRequest,
  ) {
    return this.admin.create(actor, body, key, requestId(req));
  }
  @Patch(':id')
  @RequireAction('account.manage')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Khóa/mở khóa hoặc đặt lại mật khẩu (hiện một lần)' })
  @ApiOkResponse({ type: AccountResultDto })
  patch(
    @CurrentActor() actor: Actor,
    @Param() params: AccountIdDto,
    @Body() body: PatchAccountDto,
    @Req() req: AdminRequest,
  ) {
    return this.admin.patch(actor, params.id, body, requestId(req));
  }
  @Get(':id/roles')
  @RequireAction('role.assign')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'QT-02: vai trò và phạm vi' })
  @ApiOkResponse({ type: AssignmentPageDto })
  roles(@CurrentActor() actor: Actor, @Param() params: AccountIdDto, @Query() query: PageDto) {
    return this.admin.roles(actor, params.id, query);
  }

  @Post(':id/roles')
  @RequireAction('role.assign')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Gán vai trò/phạm vi, thu hồi mọi phiên' })
  @ApiCreatedResponse({ type: AssignmentViewDto })
  grant(
    @CurrentActor() actor: Actor,
    @Param() params: AccountIdDto,
    @Body() body: GrantRoleDto,
    @Headers('idempotency-key') key: string | undefined,
    @Req() req: AdminRequest,
  ) {
    return this.admin.grant(actor, params.id, body, key, requestId(req));
  }
  @Delete(':id/roles/:rid')
  @RequireAction('role.assign')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Kết thúc gán vai trò; ngày valid_to còn hiệu lực (D-093)' })
  @ApiOkResponse({ type: AssignmentViewDto })
  end(
    @CurrentActor() actor: Actor,
    @Param() params: AssignmentIdDto,
    @Body() body: EndRoleDto,
    @Req() req: AdminRequest,
  ) {
    return this.admin.end(actor, params.id, params.rid, body.valid_to, requestId(req));
  }
}
