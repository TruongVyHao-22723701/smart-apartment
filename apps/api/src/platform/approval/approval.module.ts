import { Module } from '@nestjs/common';
import { ApprovalPort, ApprovalSettingsPort } from './approval.port';
import { BqtSwitch } from './bqt-switch';
import { DefaultApprovalSettings } from './default-approval-settings';
import { PgApprovalService } from './pg-approval.service';

/** Approval service behind `ApprovalPort` (D-082). Clock and AuditService come from the global PlatformModule. */
@Module({
  providers: [
    BqtSwitch,
    { provide: ApprovalSettingsPort, useClass: DefaultApprovalSettings },
    { provide: ApprovalPort, useClass: PgApprovalService },
  ],
  exports: [ApprovalPort, ApprovalSettingsPort, BqtSwitch],
})
export class ApprovalModule {}
