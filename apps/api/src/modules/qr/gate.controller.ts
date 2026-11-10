import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, SessionOnly } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import { GateService } from './gate.service';
import { GateListDto, ListGatesQuery } from './qr.dto';

/**
 * `GET /gates` (api-contract §8.9). D-130 / CR-008: a resident reads the active gates of the building of their own
 * unit to choose one for a pass. The guard and BQL views of the catalogue arrive with S14-3.
 */
@ApiTags('qr')
@Controller()
export class GateController {
  constructor(private readonly gates: GateService) {}

  @SessionOnly()
  @Get('gates')
  @ApiOperation({ summary: 'Cổng đang hoạt động của tòa chứa căn của cư dân' })
  @ApiOkResponse({ type: GateListDto })
  @ApiProblemResponses(400, 401, 403, 404)
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListGatesQuery,
    @Req() req: { id?: unknown },
  ): Promise<GateListDto> {
    return this.gates.listForUnit(
      actor,
      query.unit_id,
      req.id === undefined ? undefined : String(req.id),
    );
  }
}
