import { createHash, timingSafeEqual } from 'node:crypto';
import { Injectable, UnauthorizedException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export const INTERNAL_KEY_HEADER = 'x-accounts-internal-key';

const digest = (value: string) => createHash('sha256').update(value).digest();

/** Lets only the account center call the internal roster API (shared key, constant-time compare). */
@Injectable()
export class InternalKeyGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const expected = this.config.get<string>('ACCOUNTS_INTERNAL_KEY');
    const presented = context.switchToHttp().getRequest<{ headers: Record<string, string | string[] | undefined> }>().headers[INTERNAL_KEY_HEADER];
    if (!expected || typeof presented !== 'string' || !presented || !timingSafeEqual(digest(presented), digest(expected))) {
      throw new UnauthorizedException({ message: 'Unauthorized' });
    }
    return true;
  }
}
