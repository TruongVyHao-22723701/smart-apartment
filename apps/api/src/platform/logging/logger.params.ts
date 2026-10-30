import { randomUUID } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import type { Params } from 'nestjs-pino';
import type { DestinationStream } from 'pino';

interface SerializedReq {
  id: unknown;
  method: string;
  url: string;
}

/**
 * Structured JSON logs with a server-generated request id (api-contract §2, `X-Request-Id`).
 * Requests are logged as method + path only: no headers (cookie, authorization, CSRF token),
 * no query string and no body, so no session secret or PII reaches the log.
 */
export function loggerParams(stream?: DestinationStream): Params {
  const options = {
    level: process.env.LOG_LEVEL ?? 'info',
    genReqId: (_req: unknown, res: ServerResponse) => {
      const id = randomUUID();
      res.setHeader('X-Request-Id', id);
      return id;
    },
    serializers: {
      req: (req: SerializedReq) => ({
        id: req.id,
        method: req.method,
        path: req.url.split('?')[0],
      }),
      res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
    },
  };
  return { pinoHttp: stream ? [options, stream] : options };
}
