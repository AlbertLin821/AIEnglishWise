import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

import { assertWritable } from '../../identity/read-only.guard.js';

function requestMethod(context: ExecutionContext | undefined): string | undefined {
  return context?.switchToHttp().getRequest<{ method?: string }>()?.method;
}

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') implements CanActivate {
  override handleRequest<TUser>(error: unknown, user: TUser, _info?: unknown, context?: ExecutionContext): TUser {
    if (error) {
      throw error;
    }

    if (!user) {
      throw new UnauthorizedException({ message: 'Unauthorized' });
    }

    assertWritable(user as { readOnly?: boolean }, requestMethod(context));
    return user;
  }
}

@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  override handleRequest<TUser>(error: unknown, user: TUser, _info?: unknown, context?: ExecutionContext): TUser {
    if (error) throw error;
    assertWritable(user as { readOnly?: boolean } | undefined, requestMethod(context));
    return user;
  }
}
