import { ForbiddenException, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';

const SAFE_METHODS = new Set(['GET', 'HEAD']);

/** A read-only user (platform closed for all their classes) may read past work but not change anything. */
export function assertWritable(user: { readOnly?: boolean } | null | undefined, method: string | undefined, path = ''): void {
  if (!user?.readOnly || SAFE_METHODS.has((method ?? '').toUpperCase())) return;
  // Signing out only clears the image cookie; it changes no data.
  if (path.split('?')[0] === '/api/auth/logout') return;
  throw new ForbiddenException({ code: 'PLATFORM_READ_ONLY', message: 'This platform is read-only for your account' });
}

/**
 * JwtAuthGuard calls assertWritable right after authentication, so every authenticated route enforces it.
 * This class lets a route apply the same rule explicitly after its own authentication guard.
 */
@Injectable()
export class ReadOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ user?: { readOnly?: boolean }; method?: string; originalUrl?: string }>();
    assertWritable(request.user, request.method, request.originalUrl);
    return true;
  }
}
