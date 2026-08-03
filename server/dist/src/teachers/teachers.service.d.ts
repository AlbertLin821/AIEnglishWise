import { PrismaService } from '../prisma/prisma.service';
export type ForceDeleteTarget = 'classes' | 'students' | 'exams' | 'teachers' | 'all';
export type BulkImportTeacherRow = {
    email: string;
    password: string;
    name: string;
    role?: string;
};
export declare class TeachersService {
    private prisma;
    constructor(prisma: PrismaService);
    findAll(): Promise<{
        email: string;
        name: string;
        role: string;
        createdAt: Date;
        id: number;
    }[]>;
    findById(id: number): Promise<{
        email: string;
        name: string;
        role: string;
        createdAt: Date;
        id: number;
    } | null>;
    findByEmail(email: string): Promise<{
        email: string;
        passwordHash: string;
        name: string;
        role: string;
        createdAt: Date;
        inviteToken: string | null;
        inviteExpires: Date | null;
        resetPasswordToken: string | null;
        resetPasswordExpires: Date | null;
        id: number;
    } | null>;
    create(data: any): Promise<{
        email: string;
        name: string;
        role: string;
        createdAt: Date;
        id: number;
    }>;
    bulkImport(rows: BulkImportTeacherRow[]): Promise<{
        created: number;
        updated: number;
        errors: string[];
    }>;
    updatePassword(id: number, newPassword: string): Promise<{
        email: string;
        name: string;
        role: string;
        createdAt: Date;
        id: number;
    }>;
    updateRole(actorId: number, targetId: number, role: string): Promise<{
        email: string;
        name: string;
        role: string;
        createdAt: Date;
        id: number;
    }>;
    updateOwnPassword(id: number, currentPassword: string, newPassword: string): Promise<{
        ok: boolean;
    }>;
    deleteTeacher(actorId: number, targetId: number): Promise<{
        ok: boolean;
        id: number;
    }>;
    inviteTeacher(email: string): Promise<{
        email: string;
        token: string;
        expires: Date;
    }>;
    verifyInvite(email: string, token: string): Promise<{
        email: string;
        passwordHash: string;
        name: string;
        role: string;
        createdAt: Date;
        inviteToken: string | null;
        inviteExpires: Date | null;
        resetPasswordToken: string | null;
        resetPasswordExpires: Date | null;
        id: number;
    } | null>;
    private ensureForceDeleteActor;
    private forceDeleteClasses;
    private forceDeleteStudents;
    private forceDeleteExams;
    private forceDeleteTeachers;
    forceDeleteSystemData(actorId: number, target: ForceDeleteTarget): Promise<{
        ok: boolean;
        target: ForceDeleteTarget;
        actor: {
            id: number;
            email: string;
            name: string;
        };
        deleted: {
            classes: number;
            students: number;
            exams: number;
            teachers: number;
        };
    }>;
}
