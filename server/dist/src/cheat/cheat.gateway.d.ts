import { OnGatewayConnection, OnGatewayDisconnect } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { CheatService } from './cheat.service';
export declare class CheatGateway implements OnGatewayConnection, OnGatewayDisconnect {
    private cheatService;
    server: Server;
    private readonly logger;
    constructor(cheatService: CheatService);
    broadcastSessionResume(sessionId: number): void;
    broadcastSessionTerminated(sessionId: number): void;
    handleConnection(client: Socket): void;
    handleDisconnect(client: Socket): void;
    handleCheatReport(data: {
        sessionId: number;
        eventType: string;
        details?: any;
    }, client: Socket): Promise<{
        status: string;
        logId: any;
    }>;
    handleTeacherJoin(client: Socket): Promise<void>;
    handleUnlock(data: {
        logId: number;
        teacherId: number;
    }): Promise<{
        status: string;
        logId: number;
        teacherId: number;
        sessionId: number | null;
    }>;
    handleTerminate(data: {
        logId: number;
        teacherId: number;
    }): Promise<{
        status: string;
        logId: number;
        teacherId: number;
        sessionId: number | null;
    }>;
}
