import { type DynamicModule, Injectable, Module, type OnModuleInit } from '@nestjs/common';
import { ConfigMissingError, ConfigReader } from './modules/cfg';
import { BqtSwitch, Clock, type TxContext } from './platform';

/** Config key of the optional BQT approval step (D-018, FR-AUTH-04); effective-dated and approved (CFG). */
export const BQT_STEP_KEY = 'approval.bqt_step_enabled';

/**
 * App wiring (PLATFORM L0 and AUTH L1 may not read CFG L2): the switch of the BQT step is the approved configuration
 * value in force today (D-134 (5), unlocks `ClosedBqtStepFlag` / `BqtStepFlag`). No value in force ⇒ off.
 */
export async function readBqtStep(
  config: Pick<ConfigReader, 'bool'>,
  tx: TxContext,
  date: string,
): Promise<boolean> {
  try {
    // Project level always (scope_level = project): a stray building-level row must not open the step in the
    // approval service while Policy keeps it closed (review M2).
    return await config.bool(tx, BQT_STEP_KEY, date, null);
  } catch (err) {
    if (err instanceof ConfigMissingError) return false;
    throw err;
  }
}

@Injectable()
class BqtSwitchBinder implements OnModuleInit {
  constructor(
    private readonly bqt: BqtSwitch,
    private readonly config: ConfigReader,
    private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.bqt.bind((tx) => readBqtStep(this.config, tx, this.clock.today()));
  }
}

@Module({})
export class ApprovalConfigModule {
  static register(cfg: DynamicModule): DynamicModule {
    return { module: ApprovalConfigModule, imports: [cfg], providers: [BqtSwitchBinder] };
  }
}
