import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';

import type { Actor } from '../access/rules.js';
import { CurrentActor } from '../auth/current-actor.decorator.js';
import { AdminGuard, JwtGuard } from '../auth/jwt.guard.js';
import { StaffService } from './staff.service.js';

@Controller('staff')
@UseGuards(JwtGuard, AdminGuard)
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get('tree')
  tree() {
    return this.staff.tree();
  }

  @Post()
  create(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.staff.create(actor, body);
  }

  @Patch(':id')
  update(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.staff.update(actor, id, body);
  }
}
