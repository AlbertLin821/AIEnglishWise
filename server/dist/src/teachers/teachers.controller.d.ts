import { TeachersService } from './teachers.service';
import type { ForceDeleteTarget } from './teachers.service';
export declare class UpdatePasswordDto {
    password: string;
}
export declare class UpdateOwnPasswordDto {
    currentPassword: string;
    newPassword: string;
}
export declare class UpdateTeacherRoleDto {
    role: string;
}
export declare class CreateTeacherDto {
    email: string;
    password: string;
    name: string;
    role?: string;
}
export declare class ForceDeleteDto {
    target: ForceDeleteTarget;
}
export declare class BulkImportTeacherRowDto {
    email: string;
    password: string;
    name: string;
    role?: string;
}
export declare class BulkImportTeachersDto {
    teachers: BulkImportTeacherRowDto[];
}
export declare class TeachersController {
    private teachersService;
    constructor(teachersService: TeachersService);
    getProfile(req: any): Promise<{
        email: string;
        name: string;
        role: string;
        createdAt: Date;
        id: number;
    } | null>;
    findAll(): Promise<{
        email: string;
        name: string;
        role: string;
        createdAt: Date;
        id: number;
    }[]>;
    create(dto: CreateTeacherDto): Promise<{
        email: string;
        name: string;
        role: string;
        createdAt: Date;
        id: number;
    }>;
    bulkImport(dto: BulkImportTeachersDto): Promise<{
        created: number;
        updated: number;
        errors: string[];
    }>;
    updatePassword(id: string, dto: UpdatePasswordDto): Promise<{
        email: string;
        name: string;
        role: string;
        createdAt: Date;
        id: number;
    }>;
    updateRole(req: {
        user: {
            id: number;
        };
    }, id: string, dto: UpdateTeacherRoleDto): Promise<{
        email: string;
        name: string;
        role: string;
        createdAt: Date;
        id: number;
    }>;
    updateOwnPassword(req: {
        user: {
            id: number;
        };
    }, dto: UpdateOwnPasswordDto): Promise<{
        ok: boolean;
    }>;
    invite(email: string): Promise<{
        email: string;
        token: string;
        expires: Date;
    }>;
    remove(req: {
        user: {
            id: number;
        };
    }, id: string): Promise<{
        ok: boolean;
        id: number;
    }>;
    forceDelete(req: {
        user: {
            id: number;
        };
    }, dto: ForceDeleteDto): Promise<{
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
