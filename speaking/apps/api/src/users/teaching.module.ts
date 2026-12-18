import { assignedClass } from '../users/class-access.js';
import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Header, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { EXAM_TYPES, TASK_TYPES, taskUnits, scoreLabel, speakingExamName, speakingTaskTitle, type AuthUser } from '@speakingwise/shared';
import { gradeBookScore, latestReview, staffScore } from '../common/public-score.js';
import { resolveLocale } from '../common/locale.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageModule } from '../storage/storage.module.js';
import { StorageService } from '../storage/storage.service.js';
import { taskAssetUrls } from '../exams/student-task.js';
import { classResultsQuery, classResultsWhere, type ClassResultsQuery } from './class-results-query.js';
import { classResultRuns, exportResultRuns } from './class-result-runs.js';
import { editableBanks, requireBankEditor } from '../exams/bank-access.js';
import { teachingAiSettings } from '../ai/teaching-settings.js';
import { assertClassOpen } from '../identity/class-platform.js';
const announcementInput = z.object({
  id:z.string().uuid().optional(), title:z.string().trim().min(1).max(150),
  content:z.string().trim().min(1).max(5000), isActive:z.boolean(),
}).strict();
export const examInput = z.object({
  name: z.string().trim().min(1).max(120),
  type: z.enum(EXAM_TYPES, { error: 'Invalid assessment type' }).default('TOEIC'),
  classId: z.string().uuid().nullable().optional(),
  schoolName: z.string().trim().max(120).default(''),
  folderName: z.string().trim().max(120).default(''),
}).strict();
const publicationInput = z.object({ adviceLimit: z.number().int().min(0).max(3).default(0), examId: z.string().uuid(), maxRuns: z.number().int().min(1).max(100), feedbackLocale: z.enum(['ZH_TW', 'EN', 'VI']).nullable(), active: z.boolean() }).strict();
const timingInput = z.object({ recordingLimit: z.number().int().min(1).max(20).optional(), partTotalSec: z.number().int().min(1).max(3600).optional(), prepareSec: z.number().int().min(0).max(600).default(0), answerSec: z.number().int().min(1).max(600), materialReadSec: z.number().int().min(0).max(600).default(0), bufferSec: z.number().int().min(0).max(60).default(0), questionPlayCount: z.number().int().min(1).max(5).default(1) });
const imageUrl = z.string().max(1000).refine((value) => !value || value.startsWith('/speaking/assets/') || /^\/speaking\/api\/task-assets\/[0-9a-f-]{36}$/.test(value) || /^https:\/\//.test(value), 'Use a speaking asset or HTTPS URL');
const contentInput = z.object({
  audio: z.array(z.object({ index: z.number().int().min(0).max(100), url: imageUrl, durationSeconds: z.number().positive().max(600).optional(), segments: z.array(z.object({ text: z.string().max(10000), url: imageUrl })).max(100).default([]) })).max(100).optional(),
  text: z.string().max(10000).optional(), topic: z.string().max(300).optional(), imageUrl: imageUrl.optional(), imageAlt: z.string().max(500).optional(),
  questions: z.array(z.object({ no: z.union([z.string(), z.number()]), text: z.string().min(1).max(2000), answerSec: z.number().int().min(1).max(600).optional() })).max(50).optional(),
  sentences: z.array(z.object({ index: z.number().int().min(1).max(50), text: z.string().min(1).max(2000), answerSec: z.number().int().min(1).max(600).optional() })).max(50).optional(),
  totalSentences: z.number().int().min(1).max(50).optional(), instruction: z.string().max(2000).optional(), question: z.string().max(2000).optional(), followUp: z.string().max(2000).optional(),
  card: z.object({ title: z.string().max(1000), bullets: z.array(z.string().max(1000)).max(10) }).optional(),
  material: z.object({ type: z.string().max(30), title: z.string().max(300).optional(), columns: z.array(z.string().max(200)).max(10), rows: z.array(z.array(z.string().max(1000)).max(10)).max(100) }).optional(),
  completeness: z.enum(['complete', 'partial', 'pending']).optional(), pendingReason: z.string().max(1000).optional(),
  map: z.object({ type: z.string(), landmarks: z.array(z.string()) }).optional(), chunks: z.array(z.string()).optional(), notesEnabled: z.boolean().optional(),
});
const taskInput = z.object({ examId: z.string().uuid(), title: z.string().trim().min(1).max(200), prompt: z.string().trim().min(1).max(10000), taskType: z.enum(TASK_TYPES, { error: 'Invalid speaking task type' }), content: contentInput, timing: timingInput,
  aiSettings: teachingAiSettings.optional(),
  teacherReference: z.object({ groundTruth: z.string().max(20000).default(''), factSheet: z.string().max(20000).default(''), referencePoints: z.array(z.string().max(2000)).max(100).default([]), checkpoints: z.array(z.string().max(2000)).max(100).default([]), discussionStrategy: z.string().max(20000).default('') }).strict().nullable().optional(),
  hints: z.array(z.object({ level: z.number().int().min(1).max(4), locale: z.enum(['ZH_TW', 'EN', 'VI']), text: z.string().trim().min(1).max(4000) })).max(12).default([]),
});
function teacher(user: AuthUser) { if (!['TEACHER', 'ADMIN'].includes(user.role ?? '')) throw new ForbiddenException('Teacher access required'); }
function admin(user: AuthUser) { if (user.role !== 'ADMIN') throw new ForbiddenException('Administrator access required'); }

@Injectable()
export class TeachingService {
  constructor(private readonly prisma: PrismaService) {}
  async classes(user: AuthUser, includeDeleted = false) {
    teacher(user);
    const rows = await this.prisma.speakingClass.findMany({ where: { ...(includeDeleted ? {} : { deletedAt: null }), ...(user.role === 'ADMIN' ? {} : { ...assignedClass(user.id) }) }, orderBy: { createdAt: 'desc' }, include: { assistants: { select: { teacher: {select: {name:true,email:true}} } }, members: { where: includeDeleted ? {} : { removedAt: null }, include: { user: { select: { id: true, name: true, email: true, schoolName: true, archivedEmail: true, deletedAt: true } } } }, teacher: { select: { name: true, email: true } } } });
    return rows.map(row => ({ ...row, members: row.members.map(member => ({ ...member, user: { ...member.user, email: member.user.archivedEmail ?? member.user.email } })) }));
  }
  async owned(user: AuthUser, id: string, includeDeleted = false) {
    teacher(user);
    const classroom = await this.prisma.speakingClass.findFirst({ where: { id, ...(includeDeleted ? {} : { deletedAt: null }), ...(user.role === 'ADMIN' ? {} : { ...assignedClass(user.id) }) }, include: { members: true } });
    if (!classroom) throw new NotFoundException('Class not found');
    return classroom;
  }
  announcements(actor: AuthUser) {
    return this.prisma.staffAnnouncement.findMany({
      where: actor.role==='ADMIN'?{}:{isActive:true},
      orderBy:{createdAt:'desc'},
    });
  }

  saveAnnouncement(actor:AuthUser,input:z.infer<typeof announcementInput>) {
    admin(actor);
    const {id,...data}=input;
    return id?this.prisma.staffAnnouncement.update({where:{id},data}):this.prisma.staffAnnouncement.create({data});
  }

  removeAnnouncement(actor:AuthUser,id:string) {
    admin(actor);
    return this.prisma.staffAnnouncement.delete({where:{id}});
  }

  accounts(actor:AuthUser,students:boolean) {
    admin(actor);
    return this.prisma.user.findMany({where:{deletedAt:null,role:students?'STUDENT':{in:['ADMIN','TEACHER']}},
      select:{id:true,name:true,email:true,role:true,schoolName:true,memberships:{where:{removedAt:null,classroom:{deletedAt:null}},select:{classroom:{select:{id:true,name:true}}}}},orderBy:{email:'asc'}});
  }

  async monitor(actor: AuthUser, incidents: boolean) {
    admin(actor);
    if (incidents) {
      const runs = await this.prisma.recordingRun.findMany({
        where: { mode: 'EXAM', OR: [{ status: 'REVIEW_REQUIRED' }, { status: 'SUSPENDED' }] },
        select: { id: true, createdAt: true, status: true, reason: true, task: {select:{title:true}}, user: {select:{name:true}} },
        orderBy: { createdAt: 'desc' }, take: 100,
      });
      return runs.map(r=>({id:r.id, date:r.createdAt, name:r.user.name, task:r.task.title, status:r.status, reason:r.reason}));
    }
    const recordings = await this.prisma.recording.findMany({
      where: { status: { not: 'UPLOADING' } },
      select: { id: true, createdAt: true, status: true, scoreRequestedAt: true, attempt: {
        select: { classId:true, task: {select:{title:true,exam:{select:{name:true}}}}, user: {select:{name:true}}, score: {select:{id:true}} },
      } }, orderBy: { createdAt: 'desc' }, take: 100,
    });
    const ids=[...new Set(recordings.flatMap(r=>r.attempt.classId?[r.attempt.classId]:[]))];
    const rooms=ids.length?await this.prisma.speakingClass.findMany({where:{id:{in:ids}},select:{id:true,name:true}}):[];
    const classNames=new Map(rooms.map(c=>[c.id,c.name]));
    return recordings.map(r=>({id:r.id, date:r.createdAt, className:classNames.get(r.attempt.classId??''), exam:r.attempt.task.exam?.name, name:r.attempt.user.name, task:r.attempt.task.title,
      status:r.status==='FAILED'?'FAILED':r.attempt.score?'SCORED':r.scoreRequestedAt?'SCORING':r.status}));
  }

  async results(user: AuthUser, id: string, query: ClassResultsQuery) {
    const classroom = await this.owned(user, id, true);
    const scope = await this.classAttemptWhere(user, id, classroom.members.map(member => member.userId));
    const where = await this.selectResults(classResultsWhere(scope, query), query);
    if (query.view === 'runs') return classResultRuns(this.prisma, { classId: id, scope, where }, query.page);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.attempt.findMany({ where, take: 50, skip: query.page * 50, orderBy: { startedAt: 'desc' }, select: { id: true, questionIndex: true, status: true, startedAt: true, user: { select: { name: true, email: true, archivedEmail: true, deletedAt: true } }, task: { select: { title: true } }, score: { select: { overall: true, details: true } }, reviews:latestReview } }),
      this.prisma.attempt.count({ where }),
    ]);
    return { items: items.map(({ reviews, ...row }) => ({ ...row, score: staffScore(gradeBookScore(row.score,reviews)), user: { ...row.user, email: row.user.archivedEmail ?? row.user.email } })), total };
  }
  async export(user: AuthUser, id: string, query: ClassResultsQuery) {
    const classroom = await this.owned(user, id, true);
    const scope = await this.classAttemptWhere(user, id, classroom.members.map(member => member.userId));
    const where = await this.selectResults(classResultsWhere(scope, query), query);
    const locale = resolveLocale(user.locale);
    if (query.view === 'runs') return exportResultRuns(this.prisma, { classId: id, scope, where }, locale);
    const rows = await this.prisma.attempt.findMany({ where, orderBy: { startedAt: 'desc' }, select: { id: true, sessionId: true, mode: true, startedAt: true, status: true, questionIndex: true, user: { select: { name: true, email: true, archivedEmail: true, deletedAt: true } }, task: { select: { title: true, exam: { select: { name: true } } } }, score: { select: { overall: true, details: true } }, reviews:latestReview } });
    const cell = (value: unknown) => '"' + String(value ?? '').replace(/^[=+@\-\t\r]/, "'$&").replace(/"/g, '""') + '"';
    return '\uFEFF' + [['Name', 'Email', 'Task', 'Question', 'Date (Asia/Taipei)', 'Status', 'Score', 'Rubric', 'Account deleted', 'Assessment', 'Mode', 'Run ID'], ...rows.map((row) => [row.user.name, row.user.archivedEmail ?? row.user.email, speakingTaskTitle(row.task.title, locale), row.questionIndex + 1, row.startedAt.toLocaleString('sv-SE', { timeZone: 'Asia/Taipei', hour12: false }).replace(' ', 'T') + '+08:00', row.status, row.score ? scoreLabel(gradeBookScore(row.score,row.reviews)!,locale) : '', (row.score?.details as { speakWise?: unknown })?.speakWise ? 'speakwise-v3' : (row.score?.details as { cafp?: { rubricVersion?: string } } | null)?.cafp?.rubricVersion ?? 'legacy', row.user.deletedAt ? 'yes' : 'no', speakingExamName(row.task.exam.name, locale), row.mode, row.sessionId ?? row.id])].map((row) => row.map(cell).join(',')).join('\r\n');
  }
  async resultOptions(user: AuthUser, id: string, query: ClassResultsQuery) {
    const classroom = await this.owned(user, id, true);
    const scope = await this.classAttemptWhere(user, id, classroom.members.map(member => member.userId));
    const [exams, students, rows] = await Promise.all([
      this.prisma.exam.findMany({ where: { tasks: { some: { attempts: { some: scope } } } }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      this.prisma.user.findMany({ where: { attempts: { some: scope } }, select: { id: true, name: true, email: true, archivedEmail: true, deletedAt: true }, orderBy: { name: 'asc' } }),
      this.prisma.attempt.findMany({ where: classResultsWhere(scope, { ...query, runId: undefined }), take: 201, orderBy: [{ startedAt: 'desc' }, { id: 'desc' }], select: { id: true, sessionId: true, startedAt: true, mode: true, task: { select: { exam: { select: { name: true } } } }, user: { select: { name: true } } } }),
    ]);
    const runs = [...new Map(rows.slice(0, 200).map(row => [row.sessionId ?? row.id, { id: row.sessionId ?? row.id, startedAt: row.startedAt, mode: row.mode, assessment: row.task.exam.name, student: row.user.name }])).values()];
    return { exams, students: students.map(student => ({ ...student, email: student.archivedEmail ?? student.email, archivedEmail: undefined })), runs, truncated: rows.length > 200 };
  }
  private async selectResults(where: Prisma.AttemptWhereInput, query: ClassResultsQuery): Promise<Prisma.AttemptWhereInput> {
    if (query.history === 'all' || query.runId) return where;
    const rows = await this.prisma.attempt.findMany({ where, orderBy: [{startedAt:'desc'},{id:'desc'}], take:20001, select:{id:true,sessionId:true,userId:true,taskId:true,questionIndex:true,mode:true,task:{select:{examId:true}}} });
    if(rows.length>20000)throw new BadRequestException('Too many responses; narrow the date, student or assessment filter');
    const sessions=new Map<string,string>(),practice=new Map<string,string>();
    for(const row of rows){
      if(row.mode==='EXAM'&&row.sessionId){const key=`${row.userId}:${row.task.examId}`;if(!sessions.has(key))sessions.set(key,row.sessionId);}
      else{const key=`${row.userId}:${row.taskId}:${row.questionIndex}:${row.mode}`;if(!practice.has(key))practice.set(key,row.id);}
    }
    return {AND:[where,{OR:[{sessionId:{in:[...sessions.values()]}},{id:{in:[...practice.values()]}}]}]};
  }
  async tasks(user: AuthUser) { teacher(user); return this.prisma.task.findMany({ where: { exam: editableBanks(user) }, orderBy: [{ examId: 'asc' }, { order: 'asc' }], include: { hints: { orderBy: { level: 'asc' } } } }); }
  async banks(user: AuthUser) { teacher(user); return this.prisma.exam.findMany({ where: editableBanks(user), orderBy: [{ schoolName: 'asc' }, { folderName: 'asc' }, { name: 'asc' }], include: { scopeClass: { select: { id: true, name: true } } } }); }
  private async classAttemptWhere(user: AuthUser, classId: string, members: string[]): Promise<Prisma.AttemptWhereInput> {
    const legacy = user.role === 'ADMIN' ? members : (await this.prisma.user.findMany({ where: { id: { in: members }, memberships: { every: { classId } } }, select: { id: true } })).map(student => student.id);
    return { recordings: { some: {} }, OR: [{ classId }, { classId: null, userId: { in: legacy } }] };
  }
  async attemptDetail(user: AuthUser, classId: string, attemptId: string) {
    const classroom = await this.owned(user, classId, true);
    const attempt = await this.prisma.attempt.findFirst({ where: { AND: [{ id: attemptId }, await this.classAttemptWhere(user, classId, classroom.members.map(member => member.userId))] }, select: {
      id: true, questionIndex: true, startedAt: true, submittedAt: true, status: true, mode: true, promptSnapshot: true,
      user: { select: { name: true, email: true, archivedEmail: true, deletedAt: true } }, task: { select: { title: true, prompt: true } },
      recordings: { select: { id: true, durationMs: true, status: true, error: true, transcript: { select: { text: true, provider: true } } } },
      score: { include: { feedback: { orderBy: { order: 'asc' } } } },
    } });
    if (!attempt) throw new NotFoundException('Class attempt not found');
    return { ...attempt, score:staffScore(attempt.score), user: { ...attempt.user, email: attempt.user.archivedEmail ?? attempt.user.email } };
  }
  async classAudio(user: AuthUser, classId: string, attemptId: string, recordingId: string) {
    const attempt = await this.attemptDetail(user, classId, attemptId);
    if (!attempt.recordings.some(recording => recording.id === recordingId)) throw new NotFoundException('Class recording not found');
    const recording = await this.prisma.recording.findUniqueOrThrow({ where: { id: recordingId }, select: { objectKey: true, mimeType: true } });
    if (recording.objectKey === 'pending') throw new NotFoundException('Class recording not found');
    return recording;
  }
  async publications(user: AuthUser, classId: string) {
    await this.owned(user, classId, true);
    return this.prisma.examPublication.findMany({ where: { classId }, include: { exam: { select: { name: true } } }, orderBy: { createdAt: 'desc' } });
  }
  async publish(user: AuthUser, classId: string, input: z.infer<typeof publicationInput>) {
    teacher(user);
    return this.prisma.$transaction(async tx => {
      const classroom = await tx.speakingClass.findFirst({ where: { id: classId, deletedAt: null, ...(user.role === 'ADMIN' ? {} : { ...assignedClass(user.id) }) } });
      if (!classroom) throw new NotFoundException('Class not found');
      await assertClassOpen(tx, classId);
      const exam = await tx.exam.findUnique({ where: { id: input.examId }, include: { tasks: { include: { learningMaterial: true }, orderBy: [{ section: { order: 'asc' } }, { order: 'asc' }] } } });
      if (!exam || !exam.tasks.length) throw new BadRequestException('Assessment has no questions');
      if (exam.archivedAt || (exam.classId && exam.classId !== classId)) throw new ForbiddenException('Assessment belongs to another class');
      if (input.active) for (const task of exam.tasks) {
        const units = taskUnits(task), content = task.content as { sentences?: unknown[]; audio?: Array<{ index:number; url:string }> };
        if (!units.length || (task.taskType === 'LISTEN_AND_REPEAT' && (!content.sentences?.length || units.some(unit => !content.audio?.some(audio=>audio.index===unit.index&&audio.url))))) throw new BadRequestException(`Complete question materials before publishing: ${speakingTaskTitle(task.title, resolveLocale(user.locale))}`);
      }
      const { examId, adviceLimit: _legacyAdvice, ...settings } = input;
      const adviceLimit = 0;
      const snapshot = { adviceLimit, tasks: exam.tasks.map(task => ({ id: task.id, title: task.title, taskType: task.taskType, prompt: task.prompt, content: task.content, teacherReference: task.teacherReference, aiSettings: { ...(task.aiSettings as object ?? {}), adviceLimit, scoreLimit: 1 }, learningMaterial: task.learningMaterial, timing: task.timing })), publishedAt: new Date().toISOString(), publishedBy: user.id, rubricVersion: 'speakwise-v3' } as Prisma.InputJsonValue;
      return tx.examPublication.upsert({ where: { classId_examId: { classId, examId } }, create: { classId, examId, ...settings, snapshot }, update: { ...settings, snapshot } });
    });
  }
  async exam(user: AuthUser, body: z.infer<typeof examInput>) {
    teacher(user);
    if (!body.classId && user.role !== 'ADMIN') throw new ForbiddenException('Choose your assigned class');
    if (body.classId) await this.owned(user, body.classId);
    return this.prisma.exam.create({ data: { ...body, createdBy: user.id, sections: { create: { order: 1, title: body.name } } } });
  }
  async saveTask(user: AuthUser, body: z.infer<typeof taskInput>, id?: string) {
    teacher(user);
    if (!id && ['IELTS_PART_1', 'IELTS_PART_3'].includes(body.taskType)) throw new BadRequestException('Choose one of the eight supported task types');
    const fixedAnswer = ({ EXPRESS_OPINION: 60, IELTS_PART_1: 30, IELTS_PART_2: 180, IELTS_PART_3: 180 } as Record<string, number>)[body.taskType];
    if (fixedAnswer) body = { ...body, timing: { ...body.timing, answerSec: fixedAnswer }, content: { ...body.content, ...(body.content.questions ? { questions: body.content.questions.map(question => ({ ...question, answerSec: fixedAnswer })) } : {}) } };
    if (!taskUnits({ ...body, id: id ?? '' }).length) throw new BadRequestException('Provide complete question content before saving');
    if (new Set(body.hints.map((hint) => `${hint.locale}:${hint.level}`)).size !== body.hints.length) throw new BadRequestException('Duplicate hint locale and level');
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${body.examId}))`;
      await requireBankEditor(tx, user, body.examId);
      const section = await tx.examSection.findFirst({ where: { examId: body.examId }, orderBy: { order: 'asc' } });
      if (!section) throw new BadRequestException('Exam not found');
      if (['RESPOND_QUESTIONS', 'RESPOND_USING_INFORMATION', 'TAKE_INTERVIEW', 'IELTS_PART_1'].includes(body.taskType) && !body.content.questions?.length) throw new BadRequestException('Add at least one question');
      if (body.taskType === 'LISTEN_AND_REPEAT' && !body.content.sentences?.length) throw new BadRequestException('Add repeat sentences');
      if (body.taskType === 'RESPOND_USING_INFORMATION' && !body.content.material?.rows.length && !body.content.imageUrl) throw new BadRequestException('Add a question table or chart image');
      const existing = id ? await tx.task.findUnique({ where: { id } }) : null;
      if (id && !existing) throw new NotFoundException('Task not found');
      if (existing) await requireBankEditor(tx, user, existing.examId);
      for (const url of taskAssetUrls(body.content).filter(url => url.startsWith('/speaking/api/task-assets/'))) {
        if (!await tx.taskAsset.findFirst({ where: { id: url.split('/').at(-1), examId: body.examId }, select: { id: true } })) throw new BadRequestException('Media must belong to this assessment');
      }
      if (body.content.audio) body.content.audio = await Promise.all(body.content.audio.map(async audio => {
        const { durationSeconds: _untrusted, ...entry } = audio;
        const asset = audio.url.startsWith('/speaking/api/task-assets/') ? await tx.taskAsset.findUnique({ where: { id: audio.url.split('/').at(-1)! } }) : null;
        if (asset && asset.kind !== 'audio') throw new BadRequestException('An audio asset is required');
        return { ...entry, ...(asset?.durationSeconds ? { durationSeconds: asset.durationSeconds } : {}) };
      }));
      if (body.content.imageUrl?.startsWith('/speaking/api/task-assets/')) {
        const asset = await tx.taskAsset.findUnique({ where: { id: body.content.imageUrl.split('/').at(-1)! } });
        if (asset?.kind !== 'image') throw new BadRequestException('An image asset is required');
      }
      const previousLimit = (existing?.timing as { recordingLimit?: number } | null)?.recordingLimit ?? 3;
      if (user.role !== 'ADMIN' && body.timing.recordingLimit !== undefined && body.timing.recordingLimit !== previousLimit) throw new ForbiddenException('Only administrators can change recording limits');
      body.timing = { ...body.timing, recordingLimit: body.timing.recordingLimit ?? previousLimit };
      const { hints, ...fields } = body;
      const data = { ...fields, teacherReference: fields.teacherReference === null ? Prisma.DbNull : fields.teacherReference as Prisma.InputJsonValue | undefined, sectionId: existing?.examId === body.examId ? existing.sectionId : section.id, content: fields.content as Prisma.InputJsonValue, timing: fields.timing as Prisma.InputJsonValue };
      const maximum = await tx.task.aggregate({ where: { examId: body.examId }, _max: { order: true } });
      const task = id ? await tx.task.update({ where: { id }, data: { ...data, ...(existing?.examId !== body.examId ? { order: (maximum._max.order ?? 0) + 1 } : {}) } }) : await tx.task.create({ data: { ...data, order: (maximum._max.order ?? 0) + 1 } });
      await tx.hint.deleteMany({ where: { taskId: task.id } });
      await tx.hint.createMany({ data: hints.map((hint) => ({ ...hint, taskId: task.id })) });
      return task;
    });
  }
}

@UseGuards(JwtAuthGuard)
// Class create/rename/delete/import, clear-roster, remove-student and role changes were removed:
// rosters and roles now come only from the account center (internal/roster pushes).
@Controller('teaching')
class TeachingController {
  constructor(private readonly service: TeachingService, private readonly storage: StorageService) {}
  @Get('classes') classes(@CurrentUser() user: AuthUser, @Query('includeDeleted') includeDeleted?: string) { return this.service.classes(user, includeDeleted === 'true'); }
  @Get('announcements')
  announcements(@CurrentUser() user:AuthUser){return this.service.announcements(user);}
  @Post('announcements')
  saveAnnouncement(@CurrentUser() user:AuthUser,@Body(new ZodValidationPipe(announcementInput)) input:z.infer<typeof announcementInput>){
    return this.service.saveAnnouncement(user,input);
  }
  @Delete('announcements/:id')
  removeAnnouncement(@CurrentUser() user:AuthUser,@Param('id',ParseUUIDPipe) id:string){return this.service.removeAnnouncement(user,id);}
  @Get('accounts')
  accounts(@CurrentUser() user:AuthUser,@Query('students') students?:string){return this.service.accounts(user,students==='true');}

  @Get('grading-progress') progress(@CurrentUser() user: AuthUser) { return this.service.monitor(user, false); }
  @Get('incidents') incidents(@CurrentUser() user: AuthUser) { return this.service.monitor(user, true); }
  @Get('classes/:id/results') results(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(new ZodValidationPipe(classResultsQuery)) query: ClassResultsQuery) { return this.service.results(user, id, query); }
  @Get('classes/:id/result-options') resultOptions(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(new ZodValidationPipe(classResultsQuery)) query: ClassResultsQuery) { return this.service.resultOptions(user, id, query); }
  @Get('classes/:id/publications') publications(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.service.publications(user, id); }
  @Get('classes/:id/attempts/:attemptId') @Header('Cache-Control', 'private, no-store') attempt(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('attemptId', ParseUUIDPipe) attemptId: string) { return this.service.attemptDetail(user, id, attemptId); }
  @Get('classes/:id/attempts/:attemptId/recordings/:recordingId/audio') @Header('Cache-Control', 'private, no-store')
  async audio(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('attemptId', ParseUUIDPipe) attemptId: string, @Param('recordingId', ParseUUIDPipe) recordingId: string) {
    const recording = await this.service.classAudio(user, id, attemptId, recordingId);
    const buffer = await this.storage.get(recording.objectKey);
    return new StreamableFile(buffer, { type: recording.mimeType, length: buffer.length });
  }
  @Post('classes/:id/publications') publish(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(publicationInput)) body: z.infer<typeof publicationInput>) { return this.service.publish(user, id, body); }
  @Get('classes/:id/export') @Header('Content-Type', 'text/csv; charset=utf-8') export(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(new ZodValidationPipe(classResultsQuery)) query: ClassResultsQuery) { return this.service.export(user, id, query); }
  @Get('tasks') tasks(@CurrentUser() user: AuthUser) { return this.service.tasks(user); }
  @Get('exams') banks(@CurrentUser() user: AuthUser) { return this.service.banks(user); }
  @Post('exams') exam(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(examInput)) body: z.infer<typeof examInput>) { return this.service.exam(user, body); }
  @Post('tasks') createTask(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(taskInput)) body: z.infer<typeof taskInput>) { return this.service.saveTask(user, body); }
  @Patch('tasks/:id') saveTask(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(taskInput)) body: z.infer<typeof taskInput>) { return this.service.saveTask(user, body, id); }
}
@Module({ imports: [StorageModule], controllers: [TeachingController], providers: [TeachingService] })
export class TeachingModule {}
