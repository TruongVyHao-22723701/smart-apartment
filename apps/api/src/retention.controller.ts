import { Controller, Headers, HttpCode, Post } from '@nestjs/common';
import { ApiAcceptedResponse, ApiHeader, ApiProperty, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction } from './auth';
import { ApiProblemResponses } from './platform';
import { RetentionService } from './platform/retention';

class RetentionJobDto {
  @ApiProperty() job_id!: string;
}
/** App adapter: platform has no dependency on AUTH or the owning data modules. */
@ApiTags('retention')
@Controller('retention')
export class RetentionController {
  constructor(private readonly retention: RetentionService) {}
  @Post('run')
  @HttpCode(202)
  @RequireAction('config.system')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiAcceptedResponse({ type: RetentionJobDto })
  @ApiProblemResponses(400, 401, 403, 422, 503)
  run(@CurrentActor() actor: Actor, @Headers('idempotency-key') key = '') {
    return this.retention.enqueue(actor.userId, key);
  }
}
