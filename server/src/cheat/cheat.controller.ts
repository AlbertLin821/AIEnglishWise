import {
  Controller, Get, Post, Param, UseGuards, Request, ParseIntPipe, Query, Body,
} from '@nestjs/common';
import { CheatService } from './cheat.service';
import { CheatGateway } from './cheat.gateway';
import { JwtAuthGuard, RolesGuard, Roles } from '../auth/guards';

@Controller('api/cheat')
export class CheatController {
  constructor(
    private cheatService: CheatService,
    private cheatGateway: CheatGateway,
  ) {}

  @Post('report')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  async reportCheat(
    @Body() body: { sessionId: number; eventType: string; details?: unknown },
    @Request() req: any,
  ) {
    const result = await this.cheatService.logCheatEventForStudent(
      Number(body.sessionId),
      req.user.id,
      body.eventType,
      body.details,
    );
    if (result.created && (result.action === 'paused' || body.eventType === 'chinese_input')) {
      this.cheatGateway.broadcastCheatAlert(result.log, Number(body.sessionId), body.eventType);
    }
    return result;
  }

  @Get('alerts')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'viewer')
  getPendingAlerts(
    @Request() req: any,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('scope') scope?: string,
  ) {
    return this.cheatService.getPendingAlerts(
      req.user,
      page ? parseInt(page) : undefined,
      limit ? parseInt(limit) : undefined,
      scope === 'recent',
    );
  }

  @Get('session/:sessionId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('teacher', 'admin', 'viewer')
  getSessionLogs(@Param('sessionId', ParseIntPipe) sessionId: number, @Request() req: any) {
    return this.cheatService.getLogsBySession(sessionId, req.user);
  }

  @Post(':logId/unlock')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async unlock(@Param('logId', ParseIntPipe) logId: number, @Request() req: any) {
    const result = await this.cheatService.unlockSession(logId, req.user.id, req.user);
    if (result.sessionId) {
      this.cheatGateway.broadcastSessionResume(result.sessionId);
    }
    return result;
  }

  @Post(':logId/terminate')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async terminate(@Param('logId', ParseIntPipe) logId: number, @Request() req: any) {
    const result = await this.cheatService.terminateSession(logId, req.user.id, req.user);
    if (result.sessionId) {
      this.cheatGateway.broadcastSessionTerminated(result.sessionId);
    }
    return result;
  }
}
