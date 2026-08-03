import { StudentsService } from './students.service';
declare class StudentImportItem {
    studentId: string;
    name: string;
    schoolName: string;
}
export declare class BulkImportDto {
    students: StudentImportItem[];
    classId: number;
    importSessionId?: string;
}
export declare class CancelImportDto {
    importSessionId: string;
}
export declare class CreateStudentDto {
    studentId: string;
    name: string;
    schoolName: string;
    classId: number;
}
export declare class StudentsController {
    private studentsService;
    constructor(studentsService: StudentsService);
    list(req: {
        user: {
            id: number;
            role: string;
        };
    }, classIdStr: string | undefined, page?: string, limit?: string): Promise<{
        items: ({
            classes: ({
                class: {
                    name: string;
                    id: number;
                };
            } & {
                studentId: number;
                classId: number;
            })[];
        } & {
            name: string;
            createdAt: Date;
            id: number;
            studentId: string;
            schoolName: string;
            loginAttempts: number;
            lockedUntil: Date | null;
        })[];
        total: number;
        page: number;
        limit: number;
        totalPages: number;
    }> | Promise<({
        classes: ({
            class: {
                name: string;
                id: number;
            };
        } & {
            studentId: number;
            classId: number;
        })[];
        sessions: ({
            answers: {
                aiScore: import("@prisma/client-runtime-utils").Decimal | null;
                question: {
                    maxPoints: number;
                };
            }[];
            exam: {
                title: string;
                startTime: Date;
                endTime: Date;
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
        })[];
    } & {
        name: string;
        createdAt: Date;
        id: number;
        studentId: string;
        schoolName: string;
        loginAttempts: number;
        lockedUntil: Date | null;
    })[] | {
        items: ({
            classes: ({
                class: {
                    name: string;
                    id: number;
                };
            } & {
                studentId: number;
                classId: number;
            })[];
            sessions: ({
                answers: {
                    aiScore: import("@prisma/client-runtime-utils").Decimal | null;
                    question: {
                        maxPoints: number;
                    };
                }[];
                exam: {
                    title: string;
                    startTime: Date;
                    endTime: Date;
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
            })[];
        } & {
            name: string;
            createdAt: Date;
            id: number;
            studentId: string;
            schoolName: string;
            loginAttempts: number;
            lockedUntil: Date | null;
        })[];
        total: number;
        page: number;
        limit: number;
        totalPages: number;
    }>;
    getStudentExams(id: number): Promise<{
        id: number;
        title: string;
        instructions: string | null;
        difficulty: string | null;
        timeLimit: number;
        questionCount: number;
        startTime: Date;
        endTime: Date;
        sessionStatus: string;
    }[]>;
    getStudentExamPreview(id: number, examId: number): Promise<{
        id: number;
        title: string;
        instructions: string | null;
        difficulty: string | null;
        timeLimit: number;
        questionCount: number;
        startTime: Date;
        endTime: Date;
        sessionStatus: string;
    } | null>;
    getStudentExamResult(id: number, examId: number): Promise<{
        exam: {
            id: number;
            title: string;
            instructions: string | null;
            timeLimit: number;
            startTime: Date;
            endTime: Date;
            questionCount: number;
        };
        session: {
            id: number;
            status: string;
            startedAt: Date | null;
            submittedAt: Date | null;
            overallFeedbackEn: string | null;
            overallFeedbackZh: string | null;
            hasAiQueued: boolean;
            hasAiGrading: boolean;
            hasPendingReview: boolean;
            queueState: {
                state: "queued" | "grading" | "idle";
                position: number | null;
                total: number;
                estimatedWaitSeconds: number | null;
            } | {
                state: "idle";
                position: null;
                total: number;
            };
            answers: ({
                question: {
                    id: number;
                    type: string;
                    content: string | null;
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
        } | null;
    } | null>;
    findOne(id: number, req: any): Promise<({
        classes: ({
            class: {
                name: string;
                id: number;
            };
        } & {
            studentId: number;
            classId: number;
        })[];
        sessions: ({
            answers: ({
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
            })[];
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
        })[];
    } & {
        name: string;
        createdAt: Date;
        id: number;
        studentId: string;
        schoolName: string;
        loginAttempts: number;
        lockedUntil: Date | null;
    }) | null>;
    bulkImport(dto: BulkImportDto, req: any): Promise<{
        created: number;
        updated: number;
        errors: string[];
    } | {
        cancelled: boolean;
        created: number;
        updated: number;
        errors: string[];
    }>;
    cancelBulkImport(dto: CancelImportDto): {
        ok: boolean;
    };
    create(dto: CreateStudentDto, req: any): Promise<{
        classes: ({
            class: {
                name: string;
                id: number;
            };
        } & {
            studentId: number;
            classId: number;
        })[];
    } & {
        name: string;
        createdAt: Date;
        id: number;
        studentId: string;
        schoolName: string;
        loginAttempts: number;
        lockedUntil: Date | null;
    }>;
    update(id: number, dto: Partial<CreateStudentDto>, req: any): Promise<{
        name: string;
        createdAt: Date;
        id: number;
        studentId: string;
        schoolName: string;
        loginAttempts: number;
        lockedUntil: Date | null;
    }>;
    delete(id: number, req: any, classId?: string): Promise<{
        name: string;
        createdAt: Date;
        id: number;
        studentId: string;
        schoolName: string;
        loginAttempts: number;
        lockedUntil: Date | null;
    } | {
        ok: boolean;
        removedClassId: number;
        deletedStudent: boolean;
    }>;
}
export {};
