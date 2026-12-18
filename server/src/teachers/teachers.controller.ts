import { Controller, Get, Post, Body, Param, UseGuards, Request } from '@nestjs/common';
import { TeachersService } from './teachers.service';
import { JwtAuthGuard, RolesGuard, Roles } from '../auth/guards';
import { IsInt, Min, Max, IsUUID } from 'class-validator';

class GrantCreditsDto {
  @IsUUID() requestId: string;
  @IsInt() @Min(1) @Max(2147483647) amount: number;
}

/** Staff are created, invited, renamed, re-roled and reset in the account center; these routes read profiles and grant AI credits. */
@Controller('api/teachers')
@UseGuards(JwtAuthGuard, RolesGuard)
export class TeachersController {
  constructor(private teachersService: TeachersService) {}

  @Get('me')
  @Roles('teacher', 'admin')
  getProfile(@Request() req: any) {
    return this.teachersService.findById(req.user.id);
  }

  @Get()
  @Roles('admin')
  findAll() {
    return this.teachersService.findAll();
  }

  @Get('classes/:id/credits')
  @Roles('admin')
  classBalance(@Param('id') id: string) { return this.teachersService.classBalance(Number(id)); }

  @Post('classes/:id/credits')
  @Roles('admin')
  grantClassCredits(@Request() req: { user: { id: number } }, @Param('id') id: string, @Body() dto: GrantCreditsDto) {
    return this.teachersService.grantClassCredits(req.user.id, Number(id), dto.amount, dto.requestId);
  }

  @Post(':id/credits')
  @Roles('admin')
  grantCredits(@Request() req: { user: { id: number } }, @Param('id') id: string, @Body() dto: GrantCreditsDto) {
    return this.teachersService.grantCredits(req.user.id, Number(id), dto.amount, dto.requestId);
  }
}
