import { ScoringService } from './scoring.service';
export declare class ScoringController {
    private scoringService;
    constructor(scoringService: ScoringService);
    getQueueOverview(req: any): Promise<{
        total: number;
        queued: number;
        grading: number;
        items: {
            sessionId: number;
            state: "queued" | "grading";
            position: number | null;
            totalInMemoryQueue: number;
            estimatedWaitSeconds: number | null;
            submittedAt: Date | null;
            student: {
                id: number;
                studentId: string;
                name: string;
                schoolName: string;
            };
            classes: {
                name: string;
                id: number;
            }[];
            exam: {
                id: number;
                title: string;
            };
            answers: {
                id: number;
                aiModel: string | null;
                aiFeedback: string | null;
                question: {
                    id: number;
                    type: string;
                    orderNum: number;
                };
            }[];
        }[];
    }>;
    scoreSession(sessionId: number, req: any): Promise<{
        objective: ({
            answerId: number;
            score: number;
            feedback: string;
        } | {
            answerId: number;
            skipped: true;
        } | {
            answerId: number;
            pendingReview: true;
            kind: string;
        })[];
        writing: {
            queued: number;
        };
    }>;
    batchEssayGrade(examId: number, body: {
        classId: number;
    }, req: any): Promise<{
        message: string;
        examId: number;
        classId: number;
        processed: number;
        skipped: number;
        failed: {
            sessionId: number;
            reason: string;
        }[];
    }>;
    manualGradeAnswer(answerId: number, body: {
        aiScore: number;
        aiFeedback?: string;
    }, req: any): Promise<{
        question: {
            id: number;
            type: string;
            content: string | null;
            options: import("@prisma/client/runtime/client").JsonValue | null;
            answer: string | null;
            word1: string | null;
            word2: string | null;
            orderNum: number;
            maxPoints: number;
            examId: number;
        };
    } & {
        createdAt: Date;
        id: number;
        content: string | null;
        sessionId: number;
        aiModel: string | null;
        aiScore: import("@prisma/client-runtime-utils").Decimal | null;
        questionId: number;
        aiFeedback: string | null;
        writingDurationSeconds: number | null;
        wordCount: number | null;
        writingScore: import("@prisma/client-runtime-utils").Decimal | null;
        cefrLevel: string | null;
    }>;
}
