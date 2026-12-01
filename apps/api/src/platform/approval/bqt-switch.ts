import { Injectable, Logger } from '@nestjs/common';
import { Clock } from '../clock/clock';
import type { TxContext } from '../tx/tx-context';

/** Reads the BQT step switch from configuration (D-018, FR-AUTH-04); the switch is project level. */
export type BqtSwitchReader = (tx: TxContext, buildingId: string | null) => Promise<boolean>;

/** How long a read answer is reused (ms): Policy asks on every `*_bqt` decision, a config change may wait this long. */
const TTL_MS = 5_000;

/**
 * Is the optional BQT approval step switched on (D-018, D-134 (5))? `platform` (L0) cannot read configuration (CFG,
 * L2), so the app binds a reader once at start-up (`apps/api/src/approval-config.ts`). Until one is bound, or when the
 * reader throws, the answer is no: fail closed, no new BQT step is created (an error is logged, not cached).
 * The switch only gates CREATING step 2 (approval service settings); Policy keeps `*_bqt` open and a step that
 * already exists can always be decided (review M1). A good answer is reused for a few seconds so a decision does not open extra transactions on every call (review M3).
 */
@Injectable()
export class BqtSwitch {
  private readonly log = new Logger(BqtSwitch.name);
  private reader: BqtSwitchReader | undefined;
  private cached: { value: boolean; until: number } | undefined;

  constructor(private readonly clock: Clock) {}

  bind(reader: BqtSwitchReader): void {
    if (this.reader) throw new Error('BqtSwitch is already bound');
    this.reader = reader;
  }

  async isOn(tx: TxContext): Promise<boolean> {
    if (!this.reader) return false;
    const now = this.clock.now().getTime();
    if (this.cached && now < this.cached.until) return this.cached.value;
    try {
      const value = await this.reader(tx, null);
      this.cached = { value, until: now + TTL_MS };
      return value;
    } catch (err) {
      this.log.error(`BQT step switch unreadable, treated as off: ${String(err)}`);
      return false;
    }
  }
}
