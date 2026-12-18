import { assignedClass } from './users/class-access.js';
import {
  Controller,
  Get,
  Post,
  Body,
  Request,
  UseGuards,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Inject,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { staffSummary } from './staff-summary.js';
import { randomUUID } from 'node:crypto';
import { PrismaService } from './prisma/prisma.service.js';
import { assess, planSteps, stage, type Entry, type Step } from './adaptive.js';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';
import { pauses } from './adaptive-audio.js';
import { prepareNkustAudio, type AiGateway } from '@speakingwise/ai';
import { timingEvidence } from './queue/timing-evidence.js';
import { spendSpeakingCredit } from './ai/speaking-credits.js';
import { assertClassOpen } from './identity/class-platform.js';
type Actor = { id: string; role: string };
type Input = {
  id: string;
  room: string;
  title: string;
  steps: unknown;
  action: string;
  index: number;
  answer: string;
  version: number;
};
@UseGuards(JwtAuthGuard)
@Controller('adaptive')
export class AdaptiveController {
  constructor(
    private db: PrismaService,
    @Inject('AI_GATEWAY') private ai: AiGateway,
  ) {}
  private async rooms(u: Actor) {
    const role = u.role.toLowerCase();
    if (!['teacher', 'student', 'admin'].includes(role)) throw new ForbiddenException();
    const rooms = await this.db.speakingClass.findMany({
      where: {
        deletedAt: null,
        ...(role === 'admin'
          ? {}
          : role === 'student'
            ? { members: { some: { userId: u.id, removedAt: null } } }
            : { ...assignedClass(u.id) }),
      },
      select: { id: true, name: true, teacherId: true },
    });
    return rooms.map((c) => ({ id: String(c.id), name: c.name, owner: c.teacherId }));
  }
  @Get('overview')
  async overview(@Request() req: {user:Actor}) {
    if (!['admin','teacher'].includes(req.user.role.toLowerCase())) throw new ForbiddenException();
    const rooms=await this.rooms(req.user);
    return staffSummary(this.db,req.user,rooms.map(room=>room.id));
  }
  @Get()
  async list(@Request() req: { user: Actor }) {
    const rooms = await this.rooms(req.user);
    const student = req.user.role.toLowerCase() === 'student';
    const data = await this.db.adaptivePlan.findMany({
      where: { room: { in: rooms.map((c) => c.id) } },
      orderBy: { created: 'desc' },
      include: { records: { where: student ? { learner: String(req.user.id) } : {} } },
    });
    const learnerIds = [...new Set(data.flatMap(plan => plan.records.map(record => record.learner)))];
    const learners = learnerIds.length ? await this.db.user.findMany({
      where: { id: { in: learnerIds } },
      select: { id: true, email: true },
    }) : [];
    const identifiers = new Map(learners.map(person => [String(person.id), person.email]));
    return {
      rooms,
      plans: data.map((p) => {
        const steps = p.steps as unknown as Step[];
        const record = p.records[0];
        const state = stage(steps, student ? ((record?.history ?? []) as unknown as Entry[]) : []);
        return {
          id: p.id,
          title: p.title,
          room: p.room,
          count: steps.length,
          records: p.records.map(row => ({ ...row, identifier: identifiers.get(row.learner) })),
          ...(student ? { ...state, prompt: steps[state.index]?.prompt } : { steps }),
        };
      }),
    };
  }
  @Post()
  @UseInterceptors(FileInterceptor('audio', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  async update(@Request() req: { user: Actor }, @Body() b: Input, @UploadedFile() file?: Express.Multer.File) {
    const u = req.user;
    const rooms = await this.rooms(u);
    if (u.role.toLowerCase() !== 'student') {
      if (b.action !== 'create' || !rooms.some((c) => c.id === b.room)) throw new ForbiddenException();
      await assertClassOpen(this.db, b.room);
      if (typeof b.title !== 'string' || !b.title.trim() || b.title.length > 120) throw new BadRequestException();
      await this.db.adaptivePlan.create({
        data: { id: randomUUID(), room: b.room, title: b.title.trim(), steps: planSteps(b.steps) },
      });
      return { ok: true };
    }
    if (typeof b.id !== 'string') throw new BadRequestException();
    const plan = await this.db.adaptivePlan.findUnique({ where: { id: b.id } });
    const room = rooms.find((r) => r.id === plan?.room);
    if (!plan || !room) throw new ForbiddenException();
    await assertClassOpen(this.db, room.id);
    const learner = String(u.id);
    const key = { plan: plan.id, learner };
    const person = await this.db.user.findUniqueOrThrow({ where: { id: u.id }, select: { name: true } });
    const record = await this.db.adaptiveRecord.upsert({
      where: { plan_learner: key },
      create: { ...key, name: person.name },
      update: {},
    });
    const history = record.history as unknown as Entry[];
    const advice = record.advice as unknown[];
    const steps = plan.steps as unknown as Step[];
    const state = stage(steps, history);
    const step = steps[state.index];
    if (!step || Number(b.index) !== state.index || record.version !== Number(b.version))
      throw new ConflictException();
    const where = { ...key, version: record.version, OR: [{ lease: null }, { lease: { lt: new Date() } }] };
    if (b.action === 'hint') {
      const n = Number(b.answer);
      if (!Number.isInteger(n) || n < 0 || n >= state.available) throw new ForbiddenException();
      const result = await this.db.adaptiveRecord.updateMany({
        where,
        data: { opened: record.opened | (1 << n), version: { increment: 1 } },
      });
      if (!result.count) throw new ConflictException();
      return { hint: step.hints[n] };
    }
    const coach = b.action === 'advice';
    if (coach ? !state.practice || advice.length >= 3 : b.action !== 'submit') throw new ForbiddenException();
    const lease = new Date(Date.now() + 210000);
    const claim = await this.db.adaptiveRecord.updateMany({ where, data: { lease } });
    if (!claim.count) throw new ConflictException();
    try {
      if (!advice.length) {
        const balance = await this.db.speakingClass.findUniqueOrThrow({
          where: { id: room.id },
          select: { activityCredits: true, teacher: { select: { speakingCredits: true, role: true } } },
        });
        if (
          (balance.activityCredits ??
            (balance.teacher.role === 'TEACHER' ? balance.teacher.speakingCredits : 0)) <= 0
        )
          throw new ForbiddenException('班級或教師點數不足 / No credits available');
      }

      if (!file?.buffer.length || !/^audio\/(webm|mp4|ogg|wav)/.test(file.mimetype))
        throw new BadRequestException();
      const recording = await prepareNkustAudio({ audio: file.buffer, mimeType: file.mimetype, locale: 'en' });
      const t = await this.ai.transcribe(recording);
      if (t.provider === 'synthetic') throw new BadRequestException();
      const answer = t.text.trim();
      const timing =
        timingEvidence(t, Math.ceil((t.words?.at(-1)?.end ?? 0) * 1000)) ??
        (file.mimetype === 'audio/wav' ? null : pauses(recording.audio));
      if (!answer || answer.length > 12000) throw new BadRequestException();
      const grade = await assess(step.prompt, answer, coach, true, timing);
      return await this.db.$transaction(async (tx) => {
        const lock = await tx.adaptiveRecord.updateMany({
          where: { ...key, version: record.version, lease },
          data: { lease: null, version: { increment: 1 } },
        });
        if (!lock.count) throw new ConflictException();
        if (!advice.length) {
          await spendSpeakingCredit(tx, {
            classId: room.id,
            teacherId: room.owner,
            claimId: randomUUID(),
            operation: ['adaptive', plan.id, learner, state.index].join(':'),
          });
        }
        const entry = {
          ...grade,
          answer,
          timing,
          hints: step.hints.filter((_, i) => record.opened & (1 << i)),
          opened: record.opened,
          available: state.available,
          start: state.start,
          prompt: step.prompt,
          date: new Date().toISOString(),
        };
        const data = coach
          ? { advice: [...advice, entry] }
          : { history: [...history, { ...entry, advice }], advice: [], opened: 0 };
        await tx.adaptiveRecord.updateMany({ where: key, data: JSON.parse(JSON.stringify(data)) });
        return { ok: true };
      });
    } catch (error) {
      await this.db.adaptiveRecord.updateMany({ where: { ...key, lease }, data: { lease: null } });
      throw error;
    }
  }
}
