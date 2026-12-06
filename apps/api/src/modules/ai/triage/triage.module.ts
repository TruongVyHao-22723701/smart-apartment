import { type DynamicModule, Module } from '@nestjs/common';
import { IncidentCenterController } from './incident-center.controller';
import { IncidentCenterService } from './incident-center.service';
import { RetrainController } from './retrain.controller';
import { RetrainService } from './retrain.service';
import { SemanticTriageController } from './triage.controller';
import { SemanticTriageService } from './triage.service';

/**
 * P1-2 semantic triage. `gateway` = `AiGatewayModule.register(...)` (exports AiGateway, AiUsageLogger); `control` =
 * `AiControlModule.register(auth)` (AiRunGate); `tkt` = the app's TKT instance (TicketService, TicketHooks).
 * EmbeddingPort comes from the global EmbeddingModule.
 */
@Module({})
export class AiTriageModule {
  static register(
    auth: DynamicModule,
    gateway: DynamicModule,
    control: DynamicModule,
    tkt: DynamicModule,
  ): DynamicModule {
    return {
      module: AiTriageModule,
      imports: [auth, gateway, control, tkt],
      controllers: [SemanticTriageController, IncidentCenterController, RetrainController],
      providers: [SemanticTriageService, IncidentCenterService, RetrainService],
    };
  }
}
