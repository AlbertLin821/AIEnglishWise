import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

import type { Actor } from '../access/rules.js';
import type { ActorRequest } from './jwt.guard.js';

/** `{ id, role }` of the caller. Only valid on routes behind JwtGuard. */
export const CurrentActor = createParamDecorator((_data: unknown, context: ExecutionContext): Actor => {
  const actor = context.switchToHttp().getRequest<ActorRequest>().actor;
  if (!actor) throw new Error('CurrentActor used on a route without JwtGuard');
  return actor;
});
