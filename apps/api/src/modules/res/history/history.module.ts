import {
  Controller,
  Get,
  Header,
  Inject,
  Injectable,
  Module,
  Query,
  type DynamicModule,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, PolicyEnforcer, PolicyPort, RequireAction } from '../../../auth';
import { ApiProblemResponses, AppError, TxRunner } from '../../../platform';
import { HISTORY_SOURCES, type HistorySource } from './history-source';
import { HistoryDto, HistoryQuery } from './history.dto';
import { ResidencyHistorySource } from './residency-history.source';

@Injectable()
export class HistoryService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly policy: PolicyPort,
    @Inject(HISTORY_SOURCES) private readonly sources: readonly HistorySource[],
  ) {}

  async list(actor: Actor, query: HistoryQuery): Promise<HistoryDto> {
    await this.enforcer.authorizeAction(actor, 'history.read_own');
    const source = this.sources.find((s) => s.key === (query.source ?? 'residency'));
    if (!source) throw new AppError(400, 'VALIDATION_ERROR', 'Nguồn lịch sử chưa được hỗ trợ');
    const scope = await this.enforcer.scopeFor(actor, 'history.read_own');
    if (scope.kind !== 'history' || scope.personId !== actor.personId)
      throw new AppError(403, 'FORBIDDEN', 'Không có quyền xem lịch sử');
    const active = await this.enforcer.scopeFor(actor, 'unit.read_own');
    const page = await this.tx.run((tx) => source.list(tx, actor, query));
    const items = [];
    for (const item of page.items) {
      // Defence in depth: linkage, inclusive dates and source retention still go through Policy.
      if ((await this.policy.decide(actor, 'history.read_own', item.resource)).effect === 'allow')
        items.push(item.view);
    }
    return {
      items,
      next_cursor: page.next_cursor,
      sources: this.sources.map((s) => s.key),
      active_unit_ids:
        active.kind === 'units'
          ? active.ids
          : active.kind === 'buildings'
            ? (active.unitIds ?? [])
            : [],
    };
  }
}

@ApiTags('res')
@Controller('me/history')
class HistoryController {
  constructor(private readonly history: HistoryService) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @RequireAction('history.read_own')
  @ApiOperation({ summary: 'Lịch sử của chính mình, chỉ đọc (FR-RES-16, phần cư trú)' })
  @ApiOkResponse({ type: HistoryDto })
  @ApiProblemResponses(400, 401, 403)
  list(@CurrentActor() actor: Actor, @Query() query: HistoryQuery) {
    return this.history.list(actor, query);
  }
}

@Module({})
export class HistoryModule {
  /** Root composition can register sources supplied by later slice owners, without RES importing them. */
  static register(auth: DynamicModule, extraSources: readonly HistorySource[] = []): DynamicModule {
    return {
      module: HistoryModule,
      imports: [auth],
      controllers: [HistoryController],
      providers: [
        HistoryService,
        ResidencyHistorySource,
        {
          provide: HISTORY_SOURCES,
          inject: [ResidencyHistorySource],
          useFactory: (residency: ResidencyHistorySource) => [residency, ...extraSources],
        },
      ],
      exports: [HistoryService],
    };
  }
}
