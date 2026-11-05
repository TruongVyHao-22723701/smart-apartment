import { Body, Controller, Get, Header, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiProblemResponses, RateLimit } from '../platform';
import {
  ChangePasswordDto,
  ChangePasswordResponseDto,
  LoginDto,
  LoginResponseDto,
  MeDto,
} from './auth.dto';
import {
  AllowWhilePasswordChange,
  type AuthRequest,
  CSRF_COOKIE,
  Public,
  SESSION_COOKIE,
  sessionToken,
} from './auth.guard';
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

/** api-contract §8.1. Answers carry the CSRF token or account data: never cached. */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @RateLimit('login')
  @ApiOperation({ summary: 'Đăng nhập, cấp phiên + CSRF' })
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiProblemResponses(400, 401, 429)
  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async login(
    @Body() body: LoginDto,
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: CookieResponse,
  ): Promise<{ user: LoginResult['user']; csrf_token: string; must_change_password: boolean }> {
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
    return {
      user: result.user,
      csrf_token: result.csrfToken,
      must_change_password: result.mustChangePassword,
    };
  }

  /** CR-004: allowed while the change flag is set (it is how the flag gets cleared). */
  @SessionOnly()
  @AllowWhilePasswordChange()
  @Post('password')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Đổi mật khẩu của mình; thu hồi mọi phiên và cấp phiên mới' })
  @ApiOkResponse({ type: ChangePasswordResponseDto })
  @ApiProblemResponses(400, 401, 403, 409, 422)
  async changePassword(
    @Body() body: ChangePasswordDto,
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: CookieResponse,
  ): Promise<{ csrf_token: string; must_change_password: false }> {
    const result = await this.auth.changePassword(req.session!, {
      currentPassword: body.current_password,
      newPassword: body.new_password,
      ip: req.ip,
      userAgent:
        typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
      requestId: req.id === undefined ? undefined : String(req.id),
    });
    res.cookie(SESSION_COOKIE, result.token, cookieOptions(true));
    res.cookie(CSRF_COOKIE, result.csrfToken, cookieOptions(false));
    return { csrf_token: result.csrfToken, must_change_password: false };
  }

  @SessionOnly()
  @AllowWhilePasswordChange()
  @Post('logout')
  @ApiOperation({ summary: 'Đăng xuất, thu hồi phiên' })
  @ApiNoContentResponse()
  @ApiProblemResponses(401, 403)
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
  @AllowWhilePasswordChange()
  @Get('me')
  @ApiOperation({ summary: 'Thông tin phiên, vai trò, căn hiệu lực' })
  @ApiOkResponse({ type: MeDto })
  @ApiProblemResponses(401)
  @Header('Cache-Control', 'no-store')
  me(@Req() req: AuthRequest): Promise<Me> {
    return this.auth.me(req.session!);
  }
}
