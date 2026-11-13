import { type DynamicModule, Module } from '@nestjs/common';
import { AiGateway } from './gateway.service';
import { KeywordBaseline } from './keyword-baseline';
import { PayloadGuard } from './payload-guard';
import { LocalAiProvider } from './types';
import { UnconfiguredLocalAi } from './unconfigured-local-ai';
import { AiUsageLogger } from './usage-log.service';

@Module({})
export class AiGatewayModule {
  /** @param control the module from `AiControlModule.register(auth)` (it exports `AiRunGate`). */
  static register(
    auth: DynamicModule,
    control: DynamicModule,
    local: new () => LocalAiProvider = UnconfiguredLocalAi,
  ): DynamicModule {
    return {
      module: AiGatewayModule,
      imports: [auth, control],
      providers: [
        AiGateway,
        AiUsageLogger,
        PayloadGuard,
        KeywordBaseline,
        { provide: LocalAiProvider, useClass: local },
      ],
      exports: [AiGateway, AiUsageLogger, PayloadGuard, KeywordBaseline],
    };
  }
}
