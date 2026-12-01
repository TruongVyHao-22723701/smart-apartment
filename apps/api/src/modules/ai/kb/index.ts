import { type DynamicModule, Module } from '@nestjs/common';
import { AiGatewayModule } from '../gateway';
import { KbController } from './kb.controller';
import { KbService } from './kb.service';
import { LocalFaq } from './retrieval';

@Module({})
export class KbModule {
  static register(auth: DynamicModule, control: DynamicModule): DynamicModule {
    return {
      module: KbModule,
      imports: [auth, control, AiGatewayModule.register(auth, control, LocalFaq)],
      controllers: [KbController],
      providers: [KbService],
      exports: [KbService],
    };
  }
}
