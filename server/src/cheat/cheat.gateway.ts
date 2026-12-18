import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { verifyIdentityToken } from '../identity/identity-token';
import { resolveIdentityUser } from '../identity/identity-account';
import { CheatService } from './cheat.service';
import { getCorsOrigins } from '../cors-origins';

@WebSocketGateway({
  cors: {
    origin: getCorsOrigins(),
    credentials: true,
  },
  namespace: '/cheat',
})
export class CheatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(CheatGateway.name);

  constructor(
    private cheatService: CheatService,
    private config: ConfigService,
    private prisma: PrismaService,
  ) {}

  private getClientToken(client: Socket): string {
    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim()) return authToken.trim();
    const header = client.handshake.headers.authorization;
    if (typeof header === 'string' && header.toLowerCase().startsWith('bearer ')) {
      return header.slice(7).trim();
    }
    return '';
  }

  private buildWarningMessage(eventType: string, result: {
    warningNumber?: number;
    remainingWarnings?: number;
    observationOnly?: boolean;
  }): string {
    if (result.observationOnly) {
      return eventType === 'chinese_input'
        ? '請使用英文作答。此事件已記錄為警告。'
        : '系統偵測到異常操作，已記錄為警告；若持續異常或發生明確違規，可能遭封鎖或強制結束考試。';
    }
    const warningNumber = Math.max(1, Number(result.warningNumber) || 1);
    const remainingWarnings = Math.max(0, Number(result.remainingWarnings) || 0);
    const prefix =
      eventType === 'chinese_input'
        ? '請使用英文作答。'
        : '系統偵測到異常操作。';
    const remainingText =
      remainingWarnings > 0
        ? `剩餘 ${remainingWarnings} 次警告機會，之後將直接封鎖。`
        : '這是最後一次警告，下次將直接封鎖。';
    return `${prefix}這是第 ${warningNumber} 次警告；${remainingText}`;
  }

  broadcastSessionResume(sessionId: number) {
    this.server.emit(`session:${sessionId}:resume`, {
      message: '已解除封鎖，考試恢復',
    });
    this.server.to('teachers').emit('cheat:alert');
  }

  broadcastSessionTerminated(sessionId: number) {
    this.server.emit(`session:${sessionId}:terminated`, {
      message: '考試已被結束',
    });
    this.server.to('teachers').emit('cheat:alert');
  }

  broadcastCheatAlert(log: { id: number; createdAt?: Date }, sessionId: number, eventType: string) {
    this.server.to('teachers').emit('cheat:alert', {
      logId: log.id,
      sessionId,
      eventType,
      timestamp: log.createdAt,
    });
  }

  async handleConnection(client: Socket) {
    const token = this.getClientToken(client);
    if (!token) {
      this.logger.warn(`Socket rejected without token: ${client.id}`);
      client.disconnect(true);
      return;
    }
    try {
      // Same rules as HTTP requests: account-center RS256 token, current auth version, platform enabled.
      const claims = verifyIdentityToken(token, this.config.getOrThrow<string>('ACCOUNTS_JWT_PUBLIC_KEY'));
      const user = await resolveIdentityUser(this.prisma, claims);
      client.data.user = { id: user.id, role: user.role, type: user.type ?? '', readOnly: user.readOnly };
      this.logger.log(`Client connected: ${client.id}`);
    } catch {
      this.logger.warn(`Socket rejected with invalid token: ${client.id}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  // Student reports a cheat event
  @SubscribeMessage('cheat:report')
  async handleCheatReport(
    @MessageBody() data: { sessionId: number; eventType: string; details?: any },
    @ConnectedSocket() client: Socket,
  ) {
    if (client.data.user?.role !== 'student') {
      return { status: 'forbidden' };
    }
    // Same rule as HTTP writes: a read-only account (platform closed for all its classes) changes nothing.
    if (client.data.user.readOnly) {
      return { status: 'forbidden', code: 'PLATFORM_READ_ONLY' };
    }
    const result = await this.cheatService.logCheatEventForStudent(
      data.sessionId,
      client.data.user.id,
      data.eventType,
      data.details,
    );
    const log = result.log;

    if (result.action === 'warn') {
      if (data.eventType === 'chinese_input' && result.created) {
        this.broadcastCheatAlert(log, data.sessionId, data.eventType);
      }
      client.emit('exam:warning', {
        message: this.buildWarningMessage(data.eventType, result),
        eventType: data.eventType,
        logId: log.id,
        warningNumber: result.warningNumber,
        remainingWarnings: result.remainingWarnings,
        lockThreshold: result.lockThreshold,
        observationOnly: result.observationOnly,
      });
      return {
        status: 'warning',
        logId: log.id,
        eventType: data.eventType,
        warningNumber: result.warningNumber,
        remainingWarnings: result.remainingWarnings,
        lockThreshold: result.lockThreshold,
        observationOnly: result.observationOnly,
      };
    }

    if (result.created) {
      this.broadcastCheatAlert(log, data.sessionId, data.eventType);
    }

    this.server.to(client.id).emit('exam:paused', {
      message: '考試已被強制暫停，請等待處理',
      logId: log.id,
    });

    return {
      status: 'paused',
      logId: log.id,
      eventType: data.eventType,
      warningNumber: result.warningNumber,
      remainingWarnings: result.remainingWarnings,
      lockThreshold: result.lockThreshold,
    };
  }

  // Teacher joins the monitoring room
  @SubscribeMessage('teacher:join')
  async handleTeacherJoin(@ConnectedSocket() client: Socket) {
    if (!['admin'].includes(String(client.data.user?.role || ''))) {
      return { status: 'forbidden' };
    }
    await client.join('teachers');
    this.logger.log(`Teacher joined monitoring: ${client.id}`);
  }

  // Teacher unlocks a student's exam
  @SubscribeMessage('cheat:unlock')
  async handleUnlock(
    @MessageBody() data: { logId: number; teacherId: number },
  ) {
    const sessionId = await this.cheatService.getSessionIdByLogId(data.logId);
    if (sessionId) {
      this.broadcastSessionResume(sessionId);
    }
    return { status: 'unlock_broadcasted', logId: data.logId, teacherId: data.teacherId, sessionId };
  }

  // Teacher terminates a student's exam
  @SubscribeMessage('cheat:terminate')
  async handleTerminate(
    @MessageBody() data: { logId: number; teacherId: number },
  ) {
    const sessionId = await this.cheatService.getSessionIdByLogId(data.logId);
    if (sessionId) {
      this.broadcastSessionTerminated(sessionId);
    }
    return { status: 'terminate_broadcasted', logId: data.logId, teacherId: data.teacherId, sessionId };
  }
}
