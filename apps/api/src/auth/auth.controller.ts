import { Body, Controller, Get, Header, HttpCode, Post, Req, Res } from '@nestjs/common';
import { AppError } from '../platform';
import { type AuthRequest, CSRF_COOKIE, Public, SESSION_COOKIE, sessionToken } from './auth.guard';
import { AuthService, type LoginResult, type Me } from './auth.service';
import { SessionOnly } from './policy';

interface CookieOptions {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'lax';
  path: string;
}
interface CookieResponse {
  cookie(name: string, value: string, options: CookieOptions): unknown;
  clearCookie(name: string, options: CookieOptions): unknown;
}

const cookieOptions = (httpOnly: boolean): CookieOptions => ({
  httpOnly,
  secure: true,
  sameSite: 'lax',
  path: '/',
});

const text = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max;

/** api-contract §8.1. Answers carry the CSRF token or account data: never cached. */
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async login(
    @Body() body: { login_id?: unknown; password?: unknown } | undefined,
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: CookieResponse,
  ): Promise<{ user: LoginResult['user']; csrf_token: string }> {
    if (!text(body?.login_id, 100) || !text(body?.password, 1024)) {
      throw new AppError(400, 'BAD_REQUEST', 'Thiếu tên đăng nhập hoặc mật khẩu');
    }
    const result = await this.auth.login({
      loginId: body.login_id,
      password: body.password,
      ip: req.ip,
      userAgent:
        typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
      requestId: req.id === undefined ? undefined : String(req.id),
      previousToken: sessionToken(req),
    });
    res.cookie(SESSION_COOKIE, result.token, cookieOptions(true));
    res.cookie(CSRF_COOKIE, result.csrfToken, cookieOptions(false));
    return { user: result.user, csrf_token: result.csrfToken };
  }

  @SessionOnly()
  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: CookieResponse,
  ): Promise<void> {
    await this.auth.logout(req.session!, req.id === undefined ? undefined : String(req.id));
    res.clearCookie(SESSION_COOKIE, cookieOptions(true));
    res.clearCookie(CSRF_COOKIE, cookieOptions(false));
  }

  @SessionOnly()
  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@Req() req: AuthRequest): Promise<Me> {
    return this.auth.me(req.session!);
  }
}
