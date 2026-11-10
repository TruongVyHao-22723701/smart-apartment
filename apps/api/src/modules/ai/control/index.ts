import { type DynamicModule, Module } from '@nestjs/common';
import { AiControlController } from './control.controller';
import { AiControlService, AiRunGate } from './control.service';

@Module({})
export class AiControlModule {
  static register(auth: DynamicModule): DynamicModule {
    return {
      module: AiControlModule,
      imports: [auth],
      controllers: [AiControlController],
      providers: [AiControlService, AiRunGate],
      exports: [AiRunGate],
    };
  }
}
export { AiRunGate, type AiRunKind } from './control.service';
