import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
} from '@nestjs/websockets';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';
import { Namespace, type Server, type Socket } from 'socket.io';

import { verifyIdentityToken } from '../identity/identity-token.js';
import { PrismaService } from '../prisma/prisma.service.js';

@WebSocketGateway({
  namespace: '/ws',
  cors: { origin: true, credentials: true },
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  private server!: Server;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  /** Socket.IO 伺服器就緒後，把 Redis adapter 掛到根節點讓多實例可以互相廣播。 */
  afterInit(server: Server | Namespace) {
    const root = server instanceof Namespace ? server.server : server;

    const redisUrl = this.config.get<string>('REDIS_URL', 'redis://localhost:6379');
    const pubClient = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 2 });
    const subClient = pubClient.duplicate();

    Promise.all([pubClient.connect(), subClient.connect()])
      .then(() => {
        root.adapter(createAdapter(pubClient, subClient));
        this.logger.log('Socket.IO Redis adapter attached');
      })
      .catch((error: Error) => {
        this.logger.warn(`Redis adapter 未啟用，Socket.IO 將以單機模式運作: ${error.message}`);
        pubClient.disconnect();
        subClient.disconnect();
      });
  }

  async handleConnection(client: Socket): Promise<void> {
    const token = client.handshake.auth?.token;

    if (typeof token !== 'string' || !token) {
      client.emit('session:error', { message: 'missing token' });
      client.disconnect(true);
      return;
    }

    try {
      // Account-center token: map the identity to the local user, same checks as JwtStrategy.
      const claims = verifyIdentityToken(token, this.config.getOrThrow<string>('ACCOUNTS_JWT_PUBLIC_KEY'));
      const user = await this.prisma.user.findUnique({ where: { identityId: claims.sub } });
      if (!user || user.deletedAt || claims.av !== user.identityAuthVersion || (!user.platformEnabled && !user.platformReadOnly)) throw new Error('unknown identity');
      client.data.userId = user.id;
      await client.join(`user:${user.id}`);
      client.emit('session:connected', { userId: user.id });
    } catch {
      client.emit('session:error', { message: 'unauthorized' });
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    if (client.data?.userId) {
      this.logger.debug(`user ${client.data.userId} disconnected`);
    }
  }

  /** 推給特定使用者的所有連線。 */
  emitToUser(userId: string, event: string, payload: unknown): void {
    this.server.to(`user:${userId}`).emit(event, payload);
  }

  /** 預留：M1 之後由 attempt 房間沿用同一組事件。 */
  @SubscribeMessage('attempt:join')
  handleJoin(@MessageBody() body: { attemptId?: string }, @ConnectedSocket() client: Socket) {
    const attemptId = body?.attemptId;
    if (!attemptId) return;

    client.join(`attempt:${attemptId}`);
    client.emit('attempt:state', { attemptId });
  }
}
