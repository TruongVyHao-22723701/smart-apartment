import { Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, SessionOnly } from '../../../auth';
import { ApiProblemResponses } from '../../../platform';
import { RetrainRunDto, RetrainRunListDto } from './retrain.dto';
import { RetrainService } from './retrain.service';

interface AiRequest {
  id?: unknown;
}
const rid = (req: AiRequest) => (req.id === undefined ? undefined : String(req.id));

/** F4 (flagship): "Học lại từ lần sửa" for the system admin; authorization in the service. */
@ApiTags('ai')
@Controller()
export class RetrainController {
  constructor(private readonly service: RetrainService) {}

  @Post('ai/triage/retrain')
  @HttpCode(200)
  @SessionOnly()
  @ApiOperation({
    summary:
      'Học lại từ lần sửa: nạp lại bộ nhớ kNN và đo độ chính xác trước/sau (leave-one-out), có audit',
  })
  @ApiOkResponse({ type: RetrainRunDto })
  @ApiProblemResponses(401, 403, 409)
  run(@CurrentActor() actor: Actor, @Req() req: AiRequest): Promise<RetrainRunDto> {
    return this.service.run(actor, rid(req));
  }

  @Get('ai/triage/retrain-runs')
  @SessionOnly()
  @ApiOperation({ summary: '10 lần học lại gần nhất với số trước/sau' })
  @ApiOkResponse({ type: RetrainRunListDto })
  @ApiProblemResponses(401, 403)
  list(@CurrentActor() actor: Actor, @Req() req: AiRequest): Promise<RetrainRunListDto> {
    return this.service.list(actor, rid(req));
  }
}
