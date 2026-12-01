import { Injectable } from '@nestjs/common';
import type { TxContext } from '../tx/tx-context';
import { ApprovalSettingsPort } from './approval.port';
import { BqtSwitch } from './bqt-switch';

/**
 * Separation of duties is ON (D-018, PROPOSAL until a switch exists). The BQT step follows the configuration switch
 * bound by the app (`BqtSwitch`, D-134 (5)); without one it is OFF.
 */
@Injectable()
export class DefaultApprovalSettings extends ApprovalSettingsPort {
  constructor(private readonly bqt: BqtSwitch) {
    super();
  }
  separationOfDuties(): Promise<boolean> {
    return Promise.resolve(true);
  }
  bqtStepEnabled(tx: TxContext): Promise<boolean> {
    // The switch is project level (config_key.scope_level), so the building does not matter (review M2).
    return this.bqt.isOn(tx);
  }
}
