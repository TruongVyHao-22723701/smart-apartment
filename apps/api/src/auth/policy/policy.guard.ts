import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  Logger,
  SetMetadata,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../../platform';
import { type AuthRequest, PUBLIC_KEY } from '../auth.guard';
import { ActorLoader } from './actor.loader';
import { PolicyEnforcer } from './enforcer';
import type { Actor } from './types';

const ACTION_KEY = 'sa:action';
/** Marker for routes that only need a live session and act on the caller's own data. */
const SESSION_ONLY = Symbol('session-only');

/**
 * Declares which catalogue action a route performs (security §5.2). The guard checks the role
 * level; the service then authorises the loaded object with `PolicyEnforcer` (building/unit scope,
 * residency). A route with neither this nor `@Public()` / `@SessionOnly()` is refused.
 */
export const RequireAction = (action: string) => SetMetadata(ACTION_KEY, action);

/**
 * "Session" in the api-contract: no role is needed, the answer holds the caller's own data only
 * (`/auth/me`, `/auth/logout`, `GET /me/alerts`). Never use it for data of other people.
 */
export const SessionOnly = () => SetMetadata(ACTION_KEY, SESSION_ONLY);

export interface PolicyRequest extends AuthRequest {
  actor?: Actor;
}

/** The Actor the guard built for this request. */
export const CurrentActor = createParamDecorator((_data: unknown, ctx: ExecutionContext): Actor => {
  const actor = ctx.switchToHttp().getRequest<PolicyRequest>().actor;
  if (!actor) throw new AppError(401, 'UNAUTHENTICATED', 'Chưa đăng nhập hoặc phiên đã hết hạn');
  return actor;
});

/**
 * Deny by default (ADR-P04, NFR-02). Runs after AuthGuard: a route is allowed only when it is
 * `@Public()`, `@SessionOnly()`, or declares an action that a role the caller holds today grants.
 * A route that declares nothing is a developer mistake and is refused with 403.
 */
@Injectable()
export class PolicyGuard implements CanActivate {
  private readonly log = new Logger('authz');

  constructor(
    private readonly reflector: Reflector,
    private readonly actors: ActorLoader,
    private readonly enforcer: PolicyEnforcer,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, targets)) return true;

    const req = context.switchToHttp().getRequest<PolicyRequest>();
    if (!req.session) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Chưa đăng nhập hoặc phiên đã hết hạn');
    }
    const declared = this.reflector.getAllAndOverride<string | symbol | undefined>(
      ACTION_KEY,
      targets,
    );
    if (declared === undefined) {
      this.log.error(
        `route without @RequireAction/@SessionOnly/@Public: ${context.getClass().name}.${context.getHandler().name}`,
      );
      throw new AppError(403, 'FORBIDDEN', 'Không có quyền thực hiện thao tác này');
    }

    req.actor = await this.actors.load(req.session);
    if (declared === SESSION_ONLY) return true;
    await this.enforcer.authorizeAction(
      req.actor,
      declared as string,
      req.id === undefined ? undefined : String(req.id),
    );
    return true;
  }
}
