import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError, TxRunner } from '../platform';
import { AUTH_CONFIG, type AuthConfig } from './auth.config';
import { type SessionInfo, SessionService } from './session.service';

/** HttpOnly session cookie; `__Host-` pins it to this host, path `/`, Secure (security §6). */
export const SESSION_COOKIE = '__Host-sa_sid';
/** Readable copy of the CSRF token, so the web app can send it back after a reload. */
export const CSRF_COOKIE = '__Host-sa_csrf';
export const CSRF_HEADER = 'x-csrf-token';

export const PUBLIC_KEY = 'sa:public';
/** Marks a route that needs no session (login, health probes). */
export const Public = () => SetMetadata(PUBLIC_KEY, true);

export const ALLOW_WHILE_PASSWORD_CHANGE_KEY = 'sa:allow-while-password-change';
/**
 * CR-004: while `must_change_password` is set, only routes with this mark are served
 * (POST /auth/password, POST /auth/logout, GET /auth/me). Read at handler level only, so a
 * class-level mark cannot open a whole controller; a test lists the marked routes.
 */
export const AllowWhilePasswordChange = () => SetMetadata(ALLOW_WHILE_PASSWORD_CHANGE_KEY, true);

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export interface AuthRequest {
  method: string;
  headers: Record<string, string | string[] | undefined>;
  cookies?: Record<string, string | undefined>;
  ip?: string;
  id?: unknown;
  session?: SessionInfo;
}

const header = (req: AuthRequest, name: string): string | undefined => {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
};

/** The session cookie, only when it is plain text (cookie-parser turns `j:` values into JSON). */
export const sessionToken = (req: AuthRequest): string | undefined => {
  const value: unknown = req.cookies?.[SESSION_COOKIE];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
};

/**
 * Deny by default: every route needs a live session unless marked @Public(). State-changing
 * requests also need a same-origin browser context (Origin / Sec-Fetch-Site) and, with a session,
 * the CSRF token in the X-CSRF-Token header (ADR-P04, NT-F4/F5), then the forced-password-change
 * flag (CR-004). Authorisation is L0A-6 (Policy).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
    private readonly tx: TxRunner,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthRequest>();
    const unsafe = !SAFE_METHODS.has(req.method.toUpperCase());
    if (unsafe) this.checkOrigin(req);

    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const token = sessionToken(req);
    const session = token ? await this.tx.run((tx) => this.sessions.touch(tx, token)) : undefined;
    if (!session) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Chưa đăng nhập hoặc phiên đã hết hạn');
    }
    if (unsafe && !this.sessions.csrfMatches(session, header(req, CSRF_HEADER))) {
      throw new AppError(403, 'CSRF_INVALID', 'Yêu cầu không hợp lệ, hãy tải lại trang');
    }
    // After the session and CSRF checks, before Policy. The flag comes from the same query that
    // validated the session, so setting or clearing it takes effect on the next request.
    if (
      session.mustChangePassword &&
      !this.reflector.get<boolean | undefined>(
        ALLOW_WHILE_PASSWORD_CHANGE_KEY,
        context.getHandler(),
      )
    ) {
      throw new AppError(
        403,
        'PASSWORD_CHANGE_REQUIRED',
        'Bạn phải đổi mật khẩu trước khi tiếp tục',
      );
    }
    req.session = session;
    return true;
  }

  /** A browser marks cross-site requests; reject them before anything else happens. */
  private checkOrigin(req: AuthRequest): void {
    const site = header(req, 'sec-fetch-site');
    const origin = header(req, 'origin');
    const crossSite = site !== undefined && site !== 'same-origin' && site !== 'none';
    const foreignOrigin = origin !== undefined && !this.config.allowedOrigins.includes(origin);
    if (crossSite || foreignOrigin) {
      throw new AppError(403, 'CSRF_INVALID', 'Yêu cầu không hợp lệ, hãy tải lại trang');
    }
  }
}
