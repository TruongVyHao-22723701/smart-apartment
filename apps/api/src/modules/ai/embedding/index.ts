export { EmbeddingModule } from './embedding.module';
export {
  EmbeddingPort,
  EmbeddingUnavailableError,
  cosine,
  type EmbeddingKind,
  type EmbeddingModelInfo,
} from './embedding.port';
export { E5_VERSION, OnnxE5Embedding, e5ModelDir } from './onnx-e5.embedding';
