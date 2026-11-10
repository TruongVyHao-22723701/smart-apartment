import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction, SessionOnly } from '../../../auth';
import { ApiProblemResponses } from '../../../platform';
import { AiStatusDto, ControlFlagDto, ControlKeyDto, ControlReasonDto } from './control.dto';
import { AiControlService } from './control.service';

@ApiTags('ai-control')
@ApiProblemResponses(400, 401, 403, 422, 503)
@Controller('ai')
export class AiControlController {
  constructor(private readonly service: AiControlService) {}

  @Get('status')
  @SessionOnly()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'QT-09: trạng thái AI và 50 thay đổi gần nhất' })
  @ApiOkResponse({ type: AiStatusDto })
  status(@CurrentActor() actor: Actor) {
    return this.service.status(actor);
  }

  @Post('control/killswitch')
  @HttpCode(200)
  @RequireAction('ai.control.killswitch_activate')
  @Header('Cache-Control', 'no-store')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOkResponse({ type: AiStatusDto })
  activate(
    @CurrentActor() actor: Actor,
    @Body() body: ControlReasonDto,
    @Headers('idempotency-key') key = '',
  ) {
    return this.service.change(
      actor,
      'kill_switch',
      'on',
      body.reason,
      key,
      'POST /ai/control/killswitch',
    );
  }

  @Delete('control/killswitch')
  @RequireAction('ai.control.killswitch_release')
  @Header('Cache-Control', 'no-store')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOkResponse({ type: AiStatusDto })
  release(
    @CurrentActor() actor: Actor,
    @Body() body: ControlReasonDto,
    @Headers('idempotency-key') key = '',
  ) {
    return this.service.change(
      actor,
      'kill_switch',
      'off',
      body.reason,
      key,
      'DELETE /ai/control/killswitch',
    );
  }

  @Put('control/flags/:key')
  @RequireAction('ai.control.flags_write')
  @Header('Cache-Control', 'no-store')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOkResponse({ type: AiStatusDto })
  flag(
    @CurrentActor() actor: Actor,
    @Param() params: ControlKeyDto,
    @Body() body: ControlFlagDto,
    @Headers('idempotency-key') key = '',
  ) {
    return this.service.change(
      actor,
      params.key,
      body.value,
      body.reason,
      key,
      `PUT /ai/control/flags/${params.key}`,
    );
  }
}
