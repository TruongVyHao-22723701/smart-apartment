import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Params } from 'nestjs-pino';
import type { DestinationStream } from 'pino';

interface SerializedReq {
  id: unknown;
  method: string;
}

/** Route template set by the router when a route matched, e.g. `/api/v1/jobs/:id`. */
function routeOf(req: IncomingMessage): string {
  const route = (req as IncomingMessage & { route?: { path?: unknown } }).route;
  return typeof route?.path === 'string' ? route.path : '(unmatched)';
}

/**
 * Structured JSON logs with a server-generated request id (api-contract §2, `X-Request-Id`).
 * A request is logged as id + method + the server's route template, never the client's URL:
 * no raw path, query string, headers (cookie, authorization, CSRF token) or body, so no
 * session secret or PII typed into a URL reaches the log (review RV-01).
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
      req: (req: SerializedReq) => ({ id: req.id, method: req.method }),
      res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
    },
    // Called when the response finishes, after routing, so the matched route is known.
    customSuccessObject: (req: IncomingMessage, _res: ServerResponse, val: object) => ({
      ...val,
      route: routeOf(req),
    }),
    customErrorObject: (req: IncomingMessage, _res: ServerResponse, _err: Error, val: object) => ({
      ...val,
      route: routeOf(req),
    }),
  };
  return { pinoHttp: stream ? [options, stream] : options };
}
