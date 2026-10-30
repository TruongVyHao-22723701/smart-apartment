import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from '../app.module';
import { API_PREFIX } from '../app.setup';
import { ProblemDto } from '../platform/errors/problem.dto';

/**
 * Builds the OpenAPI document from the controllers and DTOs (api-contract §10.2: code is the single
 * source). No database is contacted: the pool is lazy and the app is never initialised or started.
 */
export async function buildOpenApiDocument(): Promise<OpenAPIObject> {
  const app = await NestFactory.create(
    AppModule.forRoot({
      databaseUrl: 'postgres://openapi:unused@127.0.0.1:1/none',
      auth: {
        sessionIdleMs: 1,
        sessionAbsoluteMs: 1,
        maxFailedLogins: 1,
        lockMs: 1,
        hashKey: Buffer.alloc(32),
        allowedOrigins: [],
      },
    }),
    { logger: false },
  );
  try {
    const config = new DocumentBuilder()
      .setTitle('Smart Apartment API')
      .setDescription(
        'Sinh từ mã (T08-L0A-8). Hợp đồng thiết kế: docs/design/api-contract-v0.1.md.',
      )
      .setVersion('0.1.0')
      // Paths stay as in api-contract §8 ("/auth/login"); the base is carried by `servers`.
      .addServer(`/${API_PREFIX}`)
      .build();
    return SwaggerModule.createDocument(app, config, {
      ignoreGlobalPrefix: true,
      extraModels: [ProblemDto],
    });
  } finally {
    await app.close();
  }
}
