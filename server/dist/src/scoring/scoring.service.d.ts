import { OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { type TeacherActor } from '../auth/access';
interface ScoringResult {
    score: number;
    feedback: string;
    model: string;
}
type WritingQueueSessionState = 'queued' | 'grading' | 'idle';
export declare function classifyAiScoringError(err: unknown): 'rate_limit' | 'provider' | 'other';
export declare class ScoringService implements OnModuleInit {
    private prisma;
    private config;
    private readonly logger;
    private openai;
    private gemini;
    private readonly writingJobs;
    private readonly writingJobsBySession;
    private readonly writingJobsInFlight;
    private writingQueueTimer;
    private writingPumpActive;
    private writingMinuteBucket;
    private writingRequestsStartedThisMinute;
    constructor(prisma: PrismaService, config: ConfigService);
    onModuleInit(): Promise<void>;
    private recoverPersistedWritingQueue;
    private resolveGeminiModel;
    private resolveOpenAiModel;
    private resolvePrimaryAiProvider;
    private getCurrentMinuteBucket;
    private resetWritingMinuteBucketIfNeeded;
    private msUntilNextMinute;
    private scheduleWritingPump;
    private estimateWritingJobChars;
    private markWritingAnswersQueued;
    private markWritingAnswersGrading;
    private upsertWritingQueueJob;
    getWritingQueueSessionState(sessionId: number): {
        state: WritingQueueSessionState;
        position: number | null;
        total: number;
        estimatedWaitSeconds: number | null;
    };
    getWritingQueueOverview(actor: TeacherActor): Promise<{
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
    private requeueWritingJob;
    private buildWritingBatchJobs;
    private runWritingQueueBatch;
    private pumpWritingQueue;
    private buildWritingBatchPrompt;
    private extractJsonObject;
    private normalizeScoreResult;
    scoreWithOpenAI(prompt: string): Promise<ScoringResult>;
    scoreWithGemini(prompt: string): Promise<ScoringResult>;
    private stringifyAiErr;
    private parseWritingBatchResponse;
    private isBatchRetryableQuotaError;
    private isHardGeminiQuotaExhausted;
    private parseRetryAfterMsFromError;
    private delay;
    private isRetryableAiError;
    private retryTransientAi;
    private callBatchGradingOpenAI;
    private callBatchGradingGemini;
    private callBatchGradingModel;
    scoreAI(prompt: string): Promise<ScoringResult>;
    private markEssayPendingReview;
    scoreObjectiveOnly(sessionId: number): Promise<({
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
    })[]>;
    private static essayAnswerNeedsAiGrading;
    private finalizeSessionStatusAfterScoring;
    scoreSession(sessionId: number, actor: TeacherActor): Promise<{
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
    scoreSubmittedSession(sessionId: number, forceWritingRegrade?: boolean): Promise<{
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
    private queueWritingAiGradingForSession;
    private prepareWritingAnswersForAiGrading;
    private loadWritingSessionBatchPayload;
    private gradeWritingAnswersBatch;
    private handleWritingAiFailure;
    batchGradeEssaysForExamAndClass(examId: number, classId: number, actor: TeacherActor): Promise<{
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
    private markSessionEssaysBatchParseFailed;
    manualGradeAnswer(answerId: number, aiScore: number, aiFeedback: string | undefined, actor: TeacherActor): Promise<{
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
export {};
