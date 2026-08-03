"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TeachersService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const bcrypt = __importStar(require("bcryptjs"));
const FORCE_DELETE_EMAIL = 'albertlin94821@gmail.com';
const FORCE_DELETE_NAME = 'Albert Lin';
let TeachersService = class TeachersService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async findAll() {
        return this.prisma.teacher.findMany({
            select: { id: true, email: true, name: true, role: true, createdAt: true },
        });
    }
    async findById(id) {
        return this.prisma.teacher.findUnique({
            where: { id },
            select: { id: true, email: true, name: true, role: true, createdAt: true },
        });
    }
    async findByEmail(email) {
        return this.prisma.teacher.findUnique({ where: { email } });
    }
    async create(data) {
        const email = String(data.email || '').trim().toLowerCase();
        const name = String(data.name || '').trim();
        const password = String(data.password || '').trim();
        const role = String(data.role || 'teacher').trim();
        if (!email || !name || !password) {
            throw new common_1.BadRequestException('電子郵件、姓名與密碼不可空白');
        }
        if (!['teacher', 'admin', 'viewer'].includes(role)) {
            throw new common_1.BadRequestException('角色無效');
        }
        if (password.length < 8) {
            throw new common_1.BadRequestException('密碼至少須 8 個字元');
        }
        const existing = await this.prisma.teacher.findUnique({
            where: { email },
            select: { id: true },
        });
        if (existing) {
            throw new common_1.ConflictException('此電子郵件已被使用');
        }
        const passwordHash = await bcrypt.hash(password, 12);
        return this.prisma.teacher.create({
            data: {
                email,
                name,
                passwordHash,
                role,
            },
            select: { id: true, email: true, name: true, role: true, createdAt: true },
        });
    }
    async bulkImport(rows) {
        const results = { created: 0, updated: 0, errors: [] };
        const dedupedRows = new Map();
        const duplicateEmails = new Set();
        for (const row of rows) {
            const email = String(row.email || '').trim().toLowerCase();
            const name = String(row.name || '').trim();
            const password = String(row.password || '').trim();
            const role = String(row.role || 'teacher').trim().toLowerCase();
            if (!email || !name || !password) {
                results.errors.push(`${row.email || '（空白電子郵件）'}: 電子郵件、姓名與密碼不可空白`);
                continue;
            }
            if (!['teacher', 'admin', 'viewer'].includes(role)) {
                results.errors.push(`${email}: 角色無效（僅允許 teacher/admin/viewer）`);
                continue;
            }
            if (password.length < 8) {
                results.errors.push(`${email}: 密碼至少須 8 個字元`);
                continue;
            }
            if (dedupedRows.has(email)) {
                duplicateEmails.add(email);
                continue;
            }
            dedupedRows.set(email, { email, name, password, role });
        }
        if (duplicateEmails.size > 0) {
            results.errors.push(`重複電子郵件: ${[...duplicateEmails].sort().join('、')}`);
            return results;
        }
        const validRows = [...dedupedRows.values()];
        if (validRows.length === 0) {
            return results;
        }
        const existingTeachers = await this.prisma.teacher.findMany({
            where: { email: { in: validRows.map((row) => row.email) } },
            select: { id: true, email: true, name: true, role: true },
        });
        const existingByEmail = new Map(existingTeachers.map((teacher) => [teacher.email, teacher]));
        for (const row of validRows) {
            const passwordHash = await bcrypt.hash(row.password, 12);
            const existing = existingByEmail.get(row.email);
            if (existing) {
                await this.prisma.teacher.update({
                    where: { id: existing.id },
                    data: {
                        name: row.name,
                        role: row.role || 'teacher',
                        passwordHash,
                    },
                });
                results.updated += 1;
            }
            else {
                await this.prisma.teacher.create({
                    data: {
                        email: row.email,
                        name: row.name,
                        role: row.role || 'teacher',
                        passwordHash,
                    },
                });
                results.created += 1;
            }
        }
        return results;
    }
    async updatePassword(id, newPassword) {
        const trimmed = typeof newPassword === 'string' ? newPassword.trim() : '';
        if (trimmed.length === 0) {
            throw new common_1.BadRequestException('密碼不可為空白');
        }
        if (trimmed.length < 8) {
            throw new common_1.BadRequestException('密碼至少須 8 個字元');
        }
        const exists = await this.prisma.teacher.findUnique({
            where: { id },
            select: { id: true },
        });
        if (!exists) {
            throw new common_1.NotFoundException('找不到此教師帳號');
        }
        const passwordHash = await bcrypt.hash(trimmed, 12);
        return this.prisma.teacher.update({
            where: { id },
            data: { passwordHash },
            select: { id: true, email: true, name: true, role: true, createdAt: true },
        });
    }
    async updateRole(actorId, targetId, role) {
        const nextRole = String(role || '').trim().toLowerCase();
        if (!['teacher', 'admin', 'viewer'].includes(nextRole)) {
            throw new common_1.BadRequestException('角色無效');
        }
        if (actorId === targetId) {
            throw new common_1.BadRequestException('不可修改目前登入帳號的角色');
        }
        const target = await this.prisma.teacher.findUnique({
            where: { id: targetId },
            select: { id: true, role: true },
        });
        if (!target) {
            throw new common_1.NotFoundException('找不到此教師帳號');
        }
        if (target.role === 'admin' && nextRole !== 'admin') {
            const adminCount = await this.prisma.teacher.count({ where: { role: 'admin' } });
            if (adminCount <= 1) {
                throw new common_1.ConflictException('系統至少需保留一位管理員');
            }
        }
        return this.prisma.teacher.update({
            where: { id: targetId },
            data: { role: nextRole },
            select: { id: true, email: true, name: true, role: true, createdAt: true },
        });
    }
    async updateOwnPassword(id, currentPassword, newPassword) {
        const current = typeof currentPassword === 'string' ? currentPassword : '';
        const next = typeof newPassword === 'string' ? newPassword.trim() : '';
        if (next.length < 8) {
            throw new common_1.BadRequestException('密碼至少須 8 個字元');
        }
        const teacher = await this.prisma.teacher.findUnique({
            where: { id },
            select: { id: true, passwordHash: true },
        });
        if (!teacher) {
            throw new common_1.NotFoundException('找不到此教師帳號');
        }
        const valid = await bcrypt.compare(current, teacher.passwordHash);
        if (!valid) {
            throw new common_1.UnauthorizedException('目前密碼錯誤');
        }
        const passwordHash = await bcrypt.hash(next, 12);
        await this.prisma.teacher.update({
            where: { id },
            data: { passwordHash },
        });
        return { ok: true };
    }
    async deleteTeacher(actorId, targetId) {
        if (actorId === targetId) {
            throw new common_1.BadRequestException('不可刪除目前登入中的帳號');
        }
        const target = await this.prisma.teacher.findUnique({ where: { id: targetId } });
        if (!target) {
            throw new common_1.NotFoundException('找不到此教師帳號');
        }
        if (target.role === 'admin') {
            const adminCount = await this.prisma.teacher.count({ where: { role: 'admin' } });
            if (adminCount <= 1) {
                throw new common_1.ConflictException('系統至少需保留一位管理員');
            }
        }
        const classCount = await this.prisma.class.count({ where: { createdBy: targetId } });
        if (classCount > 0) {
            throw new common_1.ConflictException(`此帳號為 ${classCount} 個班級的建立者，請先刪除相關班級或改由其他教師建立後再刪除帳號`);
        }
        const examCount = await this.prisma.exam.count({
            where: {
                createdBy: targetId,
                deletedAt: null,
            },
        });
        if (examCount > 0) {
            throw new common_1.ConflictException(`此帳號為 ${examCount} 份考卷的建立者，請先刪除或處理相關考卷後再刪除帳號`);
        }
        await this.prisma.exam.updateMany({
            where: {
                createdBy: targetId,
                deletedAt: { not: null },
            },
            data: { createdBy: actorId },
        });
        await this.prisma.cheatLog.updateMany({
            where: { resolvedBy: targetId },
            data: { resolvedBy: null },
        });
        await this.prisma.teacher.delete({ where: { id: targetId } });
        return { ok: true, id: targetId };
    }
    async inviteTeacher(email) {
        const token = Math.random().toString(36).substring(2, 15);
        const expires = new Date();
        expires.setHours(expires.getHours() + 24);
        await this.prisma.teacher.upsert({
            where: { email },
            update: {
                inviteToken: token,
                inviteExpires: expires,
            },
            create: {
                email,
                passwordHash: '',
                name: 'Pending Teacher',
                role: 'teacher',
                inviteToken: token,
                inviteExpires: expires,
            },
        });
        console.log(`[INVITE] Teacher invited: ${email}. Token: ${token}`);
        return { email, token, expires };
    }
    async verifyInvite(email, token) {
        const teacher = await this.prisma.teacher.findUnique({
            where: { email },
        });
        if (!teacher || teacher.inviteToken !== token || !teacher.inviteExpires || teacher.inviteExpires < new Date()) {
            return null;
        }
        await this.prisma.teacher.update({
            where: { id: teacher.id },
            data: {
                inviteToken: null,
                inviteExpires: null,
            },
        });
        return teacher;
    }
    async ensureForceDeleteActor(actorId) {
        const actor = await this.prisma.teacher.findUnique({
            where: { id: actorId },
            select: { id: true, email: true, name: true, role: true },
        });
        if (!actor ||
            actor.role !== 'admin' ||
            actor.email !== FORCE_DELETE_EMAIL ||
            actor.name !== FORCE_DELETE_NAME) {
            throw new common_1.ForbiddenException('只有指定管理員可執行強制清除');
        }
        return actor;
    }
    async forceDeleteClasses(tx) {
        const count = await tx.class.count();
        await tx.class.deleteMany({});
        return count;
    }
    async forceDeleteStudents(tx) {
        const count = await tx.student.count();
        await tx.student.deleteMany({});
        return count;
    }
    async forceDeleteExams(tx) {
        const count = await tx.exam.count();
        await tx.exam.deleteMany({});
        return count;
    }
    async forceDeleteTeachers(tx, actorId) {
        const doomedTeachers = await tx.teacher.findMany({
            where: { id: { not: actorId } },
            select: { id: true },
        });
        const doomedTeacherIds = doomedTeachers.map((teacher) => teacher.id);
        if (doomedTeacherIds.length === 0) {
            return 0;
        }
        await tx.class.updateMany({
            where: { createdBy: { in: doomedTeacherIds } },
            data: { createdBy: actorId },
        });
        await tx.exam.updateMany({
            where: { createdBy: { in: doomedTeacherIds } },
            data: { createdBy: actorId },
        });
        await tx.cheatLog.updateMany({
            where: { resolvedBy: { in: doomedTeacherIds } },
            data: { resolvedBy: null },
        });
        const result = await tx.teacher.deleteMany({
            where: { id: { in: doomedTeacherIds } },
        });
        return result.count;
    }
    async forceDeleteSystemData(actorId, target) {
        const actor = await this.ensureForceDeleteActor(actorId);
        return this.prisma.$transaction(async (tx) => {
            const deleted = {
                classes: 0,
                students: 0,
                exams: 0,
                teachers: 0,
            };
            if (target === 'classes' || target === 'all') {
                deleted.classes = await this.forceDeleteClasses(tx);
            }
            if (target === 'students' || target === 'all') {
                deleted.students = await this.forceDeleteStudents(tx);
            }
            if (target === 'exams' || target === 'all') {
                deleted.exams = await this.forceDeleteExams(tx);
            }
            if (target === 'teachers' || target === 'all') {
                deleted.teachers = await this.forceDeleteTeachers(tx, actor.id);
            }
            return {
                ok: true,
                target,
                actor: {
                    id: actor.id,
                    email: actor.email,
                    name: actor.name,
                },
                deleted,
            };
        });
    }
};
exports.TeachersService = TeachersService;
exports.TeachersService = TeachersService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], TeachersService);
//# sourceMappingURL=teachers.service.js.map