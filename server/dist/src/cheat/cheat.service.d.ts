import { PrismaService } from '../prisma/prisma.service';
import { type TeacherActor } from '../auth/access';
export declare class CheatService {
    private prisma;
    private readonly logger;
    constructor(prisma: PrismaService);
    private getEventId;
    logCheatEvent(sessionId: number, eventType: string, details?: any): Promise<{
        action: 'warn' | 'paused';
        log: any;
        created: boolean;
    }>;
    unlockSession(logId: number, teacherId: number, actor: TeacherActor): Promise<{
        status: string;
        sessionId: number | undefined;
    }>;
    terminateSession(logId: number, teacherId: number, actor: TeacherActor): Promise<{
        status: string;
        sessionId: number | undefined;
    }>;
    getPendingAlerts(actor: TeacherActor, page?: number, limit?: number): Promise<({
        session: {
            student: {
                name: string;
                studentId: string;
            };
            exam: {
                title: string;
            };
        } & {
            id: number;
            studentId: number;
            status: string;
            examId: number;
            startedAt: Date | null;
            submittedAt: Date | null;
            answeredQuestionCount: number;
            overallFeedbackEn: string | null;
            overallFeedbackZh: string | null;
        };
    } & {
        createdAt: Date;
        id: number;
        sessionId: number;
        resolution: string | null;
        resolvedBy: number | null;
        eventType: string;
        details: import("@prisma/client/runtime/client").JsonValue | null;
    })[] | {
        items: ({
            session: {
                student: {
                    name: string;
                    studentId: string;
                };
                exam: {
                    title: string;
                };
            } & {
                id: number;
                studentId: number;
                status: string;
                examId: number;
                startedAt: Date | null;
                submittedAt: Date | null;
                answeredQuestionCount: number;
                overallFeedbackEn: string | null;
                overallFeedbackZh: string | null;
            };
        } & {
            createdAt: Date;
            id: number;
            sessionId: number;
            resolution: string | null;
            resolvedBy: number | null;
            eventType: string;
            details: import("@prisma/client/runtime/client").JsonValue | null;
        })[];
        total: number;
        page: number;
        limit: number;
        totalPages: number;
    }>;
    getLogsBySession(sessionId: number, actor: TeacherActor): Promise<{
        createdAt: Date;
        id: number;
        sessionId: number;
        resolution: string | null;
        resolvedBy: number | null;
        eventType: string;
        details: import("@prisma/client/runtime/client").JsonValue | null;
    }[]>;
    getSessionIdByLogId(logId: number): Promise<number | null>;
}
