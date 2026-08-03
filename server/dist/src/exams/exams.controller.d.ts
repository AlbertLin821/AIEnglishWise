import { ExamsService } from './exams.service';
export declare class CreateExamDto {
    title: string;
    instructions?: string;
    classIds: number[];
    difficulty?: string;
    timeLimit: number;
    startTime: string;
    endTime: string;
}
export declare class UpdateExamDto {
    title?: string;
    instructions?: string;
    classIds?: number[];
    difficulty?: string;
    timeLimit?: number;
    startTime?: string;
    endTime?: string;
    status?: string;
}
export declare class SubmitAnswerDto {
    questionId: number;
    content: string;
    writingDurationSeconds?: number;
    wordCount?: number;
}
export declare class ExamsController {
    private examsService;
    constructor(examsService: ExamsService);
    findAll(req: any, classId?: string, page?: string, limit?: string): Promise<({
        examClasses: ({
            class: {
                name: string;
                id: number;
            };
        } & {
            classId: number;
            examId: number;
        })[];
        _count: {
            sessions: number;
            questions: number;
        };
    } & {
        createdAt: Date;
        id: number;
        createdBy: number;
        title: string;
        instructions: string | null;
        difficulty: string | null;
        timeLimit: number;
        startTime: Date;
        endTime: Date;
        status: string;
        deletedAt: Date | null;
    })[] | {
        items: ({
            examClasses: ({
                class: {
                    name: string;
                    id: number;
                };
            } & {
                classId: number;
                examId: number;
            })[];
            _count: {
                sessions: number;
                questions: number;
            };
        } & {
            createdAt: Date;
            id: number;
            createdBy: number;
            title: string;
            instructions: string | null;
            difficulty: string | null;
            timeLimit: number;
            startTime: Date;
            endTime: Date;
            status: string;
            deletedAt: Date | null;
        })[];
        total: number;
        page: number;
        limit: number;
        totalPages: number;
    }>;
    getResults(req: any, classId: number, examId?: string, page?: string, limit?: string): Promise<({
        student: {
            name: string;
            id: number;
            studentId: string;
        };
        answers: ({
            question: {
                id: number;
                word1: string | null;
                word2: string | null;
                orderNum: number;
                maxPoints: number;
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
        })[];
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
    } & {
        hasPendingReview: boolean;
        hasAiGrading: boolean;
        hasAiQueued: boolean;
    })[] | {
        items: ({
            student: {
                name: string;
                id: number;
                studentId: string;
            };
            answers: ({
                question: {
                    id: number;
                    word1: string | null;
                    word2: string | null;
                    orderNum: number;
                    maxPoints: number;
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
            })[];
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
        } & {
            hasPendingReview: boolean;
            hasAiGrading: boolean;
            hasAiQueued: boolean;
        })[];
        total: number;
        page: number;
        limit: number;
        totalPages: number;
    }>;
    findOne(id: number, req: any): Promise<({
        examClasses: ({
            class: {
                name: string;
                id: number;
            };
        } & {
            classId: number;
            examId: number;
        })[];
        questions: {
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
        }[];
    } & {
        createdAt: Date;
        id: number;
        createdBy: number;
        title: string;
        instructions: string | null;
        difficulty: string | null;
        timeLimit: number;
        startTime: Date;
        endTime: Date;
        status: string;
        deletedAt: Date | null;
    }) | null>;
    create(dto: CreateExamDto, req: any): Promise<{
        examClasses: ({
            class: {
                name: string;
                id: number;
            };
        } & {
            classId: number;
            examId: number;
        })[];
    } & {
        createdAt: Date;
        id: number;
        createdBy: number;
        title: string;
        instructions: string | null;
        difficulty: string | null;
        timeLimit: number;
        startTime: Date;
        endTime: Date;
        status: string;
        deletedAt: Date | null;
    }>;
    update(id: number, dto: UpdateExamDto, req: any): Promise<{
        createdAt: Date;
        id: number;
        createdBy: number;
        title: string;
        instructions: string | null;
        difficulty: string | null;
        timeLimit: number;
        startTime: Date;
        endTime: Date;
        status: string;
        deletedAt: Date | null;
    }>;
    delete(id: number, req: any): Promise<{
        createdAt: Date;
        id: number;
        createdBy: number;
        title: string;
        instructions: string | null;
        difficulty: string | null;
        timeLimit: number;
        startTime: Date;
        endTime: Date;
        status: string;
        deletedAt: Date | null;
    }>;
    publish(id: number, req: any): Promise<{
        createdAt: Date;
        id: number;
        createdBy: number;
        title: string;
        instructions: string | null;
        difficulty: string | null;
        timeLimit: number;
        startTime: Date;
        endTime: Date;
        status: string;
        deletedAt: Date | null;
    }>;
    unpublish(id: number, req: any): Promise<{
        createdAt: Date;
        id: number;
        createdBy: number;
        title: string;
        instructions: string | null;
        difficulty: string | null;
        timeLimit: number;
        startTime: Date;
        endTime: Date;
        status: string;
        deletedAt: Date | null;
    }>;
    startExam(examId: number, studentId: number): Promise<{
        session: {
            answers: {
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
            }[];
            exam: {
                createdAt: Date;
                id: number;
                createdBy: number;
                title: string;
                instructions: string | null;
                difficulty: string | null;
                timeLimit: number;
                startTime: Date;
                endTime: Date;
                status: string;
                deletedAt: Date | null;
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
        questions: {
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
        }[];
        timeLimit: number;
        timeRemainingSeconds: number;
    }>;
    submitAnswer(sessionId: number, dto: SubmitAnswerDto): Promise<{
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
    submitExam(sessionId: number): Promise<{
        id: number;
        studentId: number;
        status: string;
        examId: number;
        startedAt: Date | null;
        submittedAt: Date | null;
        answeredQuestionCount: number;
        overallFeedbackEn: string | null;
        overallFeedbackZh: string | null;
    }>;
}
