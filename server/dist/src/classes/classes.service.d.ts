import { PrismaService } from '../prisma/prisma.service';
import { type TeacherActor } from '../auth/access';
export declare class ClassesService {
    private prisma;
    constructor(prisma: PrismaService);
    private deleteOrphanStudents;
    findAll(actor: TeacherActor, page?: number, limit?: number): Promise<({
        teachers: ({
            teacher: {
                email: string;
                name: string;
                id: number;
            };
        } & {
            role: string;
            teacherId: number;
            classId: number;
        })[];
        _count: {
            students: number;
        };
    } & {
        name: string;
        createdAt: Date;
        id: number;
        description: string | null;
        createdBy: number;
    })[] | {
        items: ({
            teachers: ({
                teacher: {
                    email: string;
                    name: string;
                    id: number;
                };
            } & {
                role: string;
                teacherId: number;
                classId: number;
            })[];
            _count: {
                students: number;
            };
        } & {
            name: string;
            createdAt: Date;
            id: number;
            description: string | null;
            createdBy: number;
        })[];
        total: number;
        page: number;
        limit: number;
        totalPages: number;
    }>;
    findById(id: number, actor: TeacherActor): Promise<({
        teachers: ({
            teacher: {
                email: string;
                name: string;
                role: string;
                id: number;
            };
        } & {
            role: string;
            teacherId: number;
            classId: number;
        })[];
        students: ({
            student: {
                name: string;
                createdAt: Date;
                id: number;
                studentId: string;
                schoolName: string;
                loginAttempts: number;
                lockedUntil: Date | null;
            };
        } & {
            studentId: number;
            classId: number;
        })[];
        _count: {
            students: number;
        };
    } & {
        name: string;
        createdAt: Date;
        id: number;
        description: string | null;
        createdBy: number;
    }) | null>;
    create(data: {
        name: string;
        description?: string;
    }, teacherId: number): Promise<{
        name: string;
        createdAt: Date;
        id: number;
        description: string | null;
        createdBy: number;
    }>;
    update(id: number, data: {
        name?: string;
        description?: string;
    }, actor: TeacherActor): Promise<{
        name: string;
        createdAt: Date;
        id: number;
        description: string | null;
        createdBy: number;
    }>;
    delete(id: number, actor: TeacherActor, deleteStudents?: boolean): Promise<{
        deletedClass: {
            name: string;
            createdAt: Date;
            id: number;
            description: string | null;
            createdBy: number;
        };
        deletedStudentCount: number;
    }>;
    clearStudents(id: number, actor: TeacherActor, deleteStudentRecords?: boolean): Promise<{
        removedMemberships: number;
        deletedStudentCount: number;
    }>;
    addTeacher(classId: number, teacherId: number, actor: TeacherActor): Promise<{
        role: string;
        teacherId: number;
        classId: number;
    }>;
    assignTeacher(classId: number, teacherId: number, role: 'owner' | 'member', actor: TeacherActor): Promise<{
        role: string;
        teacherId: number;
        classId: number;
    }>;
    removeTeacher(classId: number, teacherId: number, actor: TeacherActor): Promise<{
        role: string;
        teacherId: number;
        classId: number;
    }>;
    getClassStats(classId: number, actor: TeacherActor): Promise<{
        average: number;
        max: number;
        totalAnswered: number;
    }>;
}
