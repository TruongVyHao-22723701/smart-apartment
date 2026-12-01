import { type DynamicModule, Module, type OnModuleInit } from '@nestjs/common';
import { a1Model } from './a1-local-ai';
import { A1SuggestionController } from './suggestion.controller';
import { A1SuggestionService } from './suggestion.service';

/**
 * A1 ticket suggestions (S16-2). `gateway` is `AiGatewayModule.register(auth, control, A1LocalAi)` (it exports the
 * Gateway, the logger and the keyword baseline); `tkt`, `cfg`, `ntf` are the app's module instances (AI is layer 5).
 */
@Module({})
export class AiA1Module implements OnModuleInit {
  static register(
    auth: DynamicModule,
    gateway: DynamicModule,
    tkt: DynamicModule,
    cfg: DynamicModule,
    ntf: DynamicModule,
  ): DynamicModule {
    return {
      module: AiA1Module,
      imports: [auth, gateway, tkt, cfg, ntf],
      controllers: [A1SuggestionController],
      providers: [A1SuggestionService],
    };
  }

  /** Train once at start so the first request does not pay for it (deterministic, about a second). */
  onModuleInit(): void {
    a1Model();
  }
}
