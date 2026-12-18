import { ForbiddenException, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';

const SAFE_METHODS = new Set(['GET', 'HEAD']);

/** A read-only user (platform closed for all their classes) may read past work but not change anything. */
export function assertWritable(user: { readOnly?: boolean } | null | undefined, method: string | undefined): void {
  if (user?.readOnly && !SAFE_METHODS.has((method ?? '').toUpperCase())) {
    throw new ForbiddenException({ code: 'PLATFORM_READ_ONLY', message: 'This platform is read-only for your account' });
  }
}

/**
 * Speaking authenticates per route (JwtAuthGuard), so a global guard would run before request.user exists.
 * JwtAuthGuard and OptionalJwtAuthGuard call assertWritable right after authentication; this class lets a
 * route apply the same rule explicitly after its own authentication guard.
 */
@Injectable()
export class ReadOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ user?: { readOnly?: boolean }; method?: string }>();
    assertWritable(request.user, request.method);
    return true;
  }
}
