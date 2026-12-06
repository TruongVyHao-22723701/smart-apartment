import { Global, Module } from '@nestjs/common';
import { EmbeddingPort } from './embedding.port';
import { OnnxE5Embedding } from './onnx-e5.embedding';

/**
 * One embedding model per process, injectable anywhere in the AI layer (A1 tickets, A2 knowledge base search):
 * global so a `LocalAiProvider` registered through `AiGatewayModule.register` can take it in its constructor.
 */
@Global()
@Module({
  providers: [{ provide: EmbeddingPort, useFactory: () => new OnnxE5Embedding() }],
  exports: [EmbeddingPort],
})
export class EmbeddingModule {}
