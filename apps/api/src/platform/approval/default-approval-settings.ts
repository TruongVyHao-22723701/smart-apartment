import { Injectable } from '@nestjs/common';
import { ApprovalSettingsPort } from './approval.port';

/** PROPOSAL: until `config_value` exists (slice L1), separation is ON and the BQT step is OFF (D-018). */
@Injectable()
export class DefaultApprovalSettings extends ApprovalSettingsPort {
  separationOfDuties(): Promise<boolean> {
    return Promise.resolve(true);
  }
  bqtStepEnabled(): Promise<boolean> {
    return Promise.resolve(false);
  }
}
