import {
  Controller,
  Get,
  Post,
  Header,
  Body,
  Request,
  UseGuards,
  BadRequestException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';

import { staffSummary } from './staff-summary';
import { createHash, randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { PrismaService } from './prisma/prisma.service';
import { assess, planSteps, stage, type Entry, type Step } from './adaptive';
import { AdaptiveDraftGenerator, type AdaptiveDraftInput } from './adaptive-draft';
import { assignedQuestion } from './adaptive-routing';
import { JwtAuthGuard, Roles, RolesGuard } from './auth/guards';
import { reserveCredit, spendCredit } from './teachers/ai-credits';
import { assertLoadedClassOpen } from './identity/class-platform';
type Actor = { id: number; role: string };
type Input = {
  id: string;
  room: string;
  title: string;
  steps: unknown;
  threshold?: number;
  action: string;
  index: number;
  answer: string;
  version: number;
  revision?: string;
};

function revision(plan: { title: string; steps: unknown }) {
  return createHash('sha256')
    .update(JSON.stringify([plan.title, plan.steps]))
    .digest('hex');
}

// Both editing and creating a learner's first record take this lock. Read the
// current plan after any competing transaction has finished, before grading.
async function lockedPlan(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM adaptive_plans WHERE id = ${id} FOR UPDATE`;
  return tx.adaptivePlan.findUnique({ where: { id } });
}

@UseGuards(JwtAuthGuard)
@Controller('api/adaptive')
export class AdaptiveController {
  constructor(private db: PrismaService) {}
  private readonly drafts = new AdaptiveDraftGenerator();
  private async rooms(u: Actor) {
    const role = u.role.toLowerCase();
    if (!['teacher', 'student', 'admin'].includes(role)) throw new ForbiddenException();
    const rooms = await this.db.class.findMany({
      where: {
        deletedAt: null,
        ...(role === 'admin'
          ? {}
          : role === 'student'
            ? { students: { some: { studentId: u.id, removedAt: null } } }
            : {
                OR: [{ createdBy: u.id }, { teachers: { some: { teacherId: u.id } } }],
              }),
      },
      select: { id: true, name: true, createdBy: true, platformEnabled: true },
    });
    return rooms.map((c) => ({
      id: String(c.id),
      name: c.name,
      owner: c.createdBy,
      platformEnabled: c.platformEnabled,
    }));
  }
  @Post('generate')
  @UseGuards(RolesGuard)
  @Roles('admin', 'teacher')
  @Header('Cache-Control', 'private, no-store')
  async generate(@Request() req: { user: Actor; res?: Response }, @Body() input: AdaptiveDraftInput) {
    if (!['admin', 'teacher'].includes(req.user.role.toLowerCase())) throw new ForbiddenException();
    const controller = new AbortController();
    const cancel = () => controller.abort();
    req.res?.once('close', cancel);
    try {
      const rooms = await this.rooms(req.user);
      const room = rooms.find((r) => r.id === input?.room);
      if (!room) throw new ForbiddenException();
      assertLoadedClassOpen(room);
      return await this.drafts.generate(req.user.id, input, controller.signal);
    } finally {
      req.res?.off('close', cancel);
    }
  }
  @Get('overview')
  async overview(@Request() req: { user: Actor }) {
    if (!['admin', 'teacher'].includes(req.user.role.toLowerCase())) throw new ForbiddenException();
    const rooms = await this.rooms(req.user);
    return staffSummary(
      this.db,
      req.user,
      rooms.map((room) => room.id),
    );
  }
  @Get('count')
  async count(@Request() req: { user: Actor }) {
    const rooms = await this.rooms(req.user);
    const count = await this.db.adaptivePlan.count({
      where: { room: { in: rooms.map((room) => room.id) } },
    });
    return { count };
  }
  @Get()
  @Header('Cache-Control', 'private, no-store')
  async list(@Request() req: { user: Actor }) {
    const rooms = await this.rooms(req.user);
    const student = req.user.role.toLowerCase() === 'student';
    const data = await this.db.adaptivePlan.findMany({
      where: { room: { in: rooms.map((c) => c.id) } },
      orderBy: { created: 'desc' },
      include: {
        records: { where: student ? { learner: String(req.user.id) } : {} },
      },
    });
    const learnerIds = [...new Set(data.flatMap((plan) => plan.records.map((record) => record.learner)))];
    const learners = learnerIds.length
      ? await this.db.student.findMany({
          where: {
            id: { in: learnerIds.map(Number).filter(Number.isSafeInteger) },
          },
          select: { id: true, studentId: true },
        })
      : [];
    const identifiers = new Map(learners.map((person) => [String(person.id), person.studentId]));
    return {
      rooms,
      plans: data.map((p) => {
        const steps = p.steps as unknown as Step[];
        const record = p.records[0];
        const plan = {
          id: p.id,
          title: p.title,
          revision: revision(p),
          room: p.room,
          count: steps.length,
          threshold: steps[0]?.threshold,
          records: p.records.map((row) => {
            const result = { ...row, identifier: identifiers.get(row.learner) };
            if (student) return result;
            const current = stage(steps, row.history as unknown as Entry[]);
            if (!current.practice) return result;
            const { prompt, matchedVariant } = assignedQuestion(steps[current.index], current);
            return {
              ...result,
              currentPractice: { ...current, prompt, matchedVariant },
            };
          }),
        };
        if (!student) return { ...plan, steps };
        const state = stage(steps, (record?.history ?? []) as unknown as Entry[]);
        const step = steps[state.index];
        if (!step) return { ...plan, ...state };
        const { prompt, hints } = assignedQuestion(step, state);
        const openedHints = hints.flatMap((text, index) =>
          (record?.opened ?? 0) & (1 << index) ? [{ index, kind: state.hintKinds?.[index], text }] : [],
        );
        return { ...plan, ...state, prompt, openedHints };
      }),
    };
  }
  @Post()
  async update(@Request() req: { user: Actor }, @Body() b: Input) {
    const u = req.user;
    const rooms = await this.rooms(u);
    if (u.role.toLowerCase() !== 'student') {
      if (!['create', 'edit'].includes(b.action) || !rooms.some((c) => c.id === b.room))
        throw new ForbiddenException();
      assertLoadedClassOpen(rooms.find((c) => c.id === b.room));
      if (typeof b.title !== 'string' || !b.title.trim() || b.title.length > 120)
        throw new BadRequestException();
      const data = {
        title: b.title.trim(),
        steps: planSteps(b.steps, b.threshold),
      };
      if (b.action === 'create') {
        const id = randomUUID();
        await this.db.adaptivePlan.create({
          data: { id, room: b.room, ...data },
        });
        return { ok: true, id };
      }
      if (typeof b.id !== 'string' || !b.id || typeof b.revision !== 'string' || !b.revision)
        throw new BadRequestException();
      return this.db.$transaction(async (tx) => {
        const plan = await lockedPlan(tx, b.id);
        if (!plan || plan.room !== b.room) throw new ForbiddenException();
        if (b.revision !== revision(plan)) throw new ConflictException('Plan changed');
        if (await tx.adaptiveRecord.count({ where: { plan: plan.id } }))
          throw new ConflictException('Plan already started');
        await tx.adaptivePlan.update({ where: { id: plan.id }, data });
        return { ok: true, id: plan.id };
      });
    }
    if (!['hint', 'advice', 'submit'].includes(b.action)) throw new ForbiddenException();
    if (typeof b.id !== 'string') throw new BadRequestException();
    const person = await this.db.student.findUniqueOrThrow({
      where: { id: u.id },
      select: { name: true },
    });
    const answer = typeof b.answer === 'string' ? b.answer.trim() : '';
    const coach = b.action === 'advice';
    const { room, key, record, history, advice, state, question, threshold } = await this.db.$transaction(
      async (tx) => {
        const plan = await lockedPlan(tx, b.id);
        const room = rooms.find((r) => r.id === plan?.room);
        if (!plan || !room) throw new ForbiddenException();
        assertLoadedClassOpen(room);
        if (b.revision !== undefined && b.revision !== revision(plan))
          throw new ConflictException('Plan changed');
        const key = { plan: plan.id, learner: String(u.id) };
        const record = await tx.adaptiveRecord.upsert({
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
        if (b.action === 'hint' && !state.available) throw new ForbiddenException();
        if (coach && (!state.practice || advice.length >= 3)) throw new ForbiddenException();
        if (b.action !== 'hint' && (!answer || answer.length > 12000)) throw new BadRequestException();
        return {
          room,
          key,
          record,
          history,
          advice,
          state,
          question: assignedQuestion(step, state),
          threshold: steps[0]?.threshold,
        };
      },
    );
    const where = {
      ...key,
      version: record.version,
      OR: [{ lease: null }, { lease: { lt: new Date() } }],
    };
    if (b.action === 'hint') {
      const n = Number(b.answer);
      if (!Number.isInteger(n) || n < 0 || n >= state.available) throw new ForbiddenException();
      const result = await this.db.adaptiveRecord.updateMany({
        where,
        data: { opened: record.opened | (1 << n), version: { increment: 1 } },
      });
      if (!result.count) throw new ConflictException();
      return { hint: question.hints[n] };
    }
    const lease = new Date(Date.now() + 210000);
    const claim = await this.db.adaptiveRecord.updateMany({
      where,
      data: { lease },
    });
    if (!claim.count) throw new ConflictException();
    try {
      if (!advice.length) {
        const balance = await this.db.class.findUniqueOrThrow({
          where: { id: Number(room.id) },
          select: {
            activityCredits: true,
            creator: { select: { aiCredits: true, role: true } },
          },
        });
        if (
          (balance.activityCredits ?? (balance.creator.role === 'admin' ? 1 : balance.creator.aiCredits)) <= 0
        )
          throw new ForbiddenException('班級或教師點數不足 / No credits available');
      }

      const timing = null;
      const baseline = history[0];
      const grade = await assess(
        question.prompt,
        answer,
        coach,
        false,
        timing,
        {
          difficulty: state.difficulty,
          used: state.hintKinds?.filter((_, i) => record.opened & (1 << i)) ?? [],
          available: state.available,
          adviceCount: advice.length,
          baseline: baseline && {
            level: baseline.level,
            overall: baseline.overall,
          },
        },
        threshold,
      );
      return await this.db.$transaction(async (tx) => {
        const lock = await tx.adaptiveRecord.updateMany({
          where: { ...key, version: record.version, lease },
          data: { lease: null, version: { increment: 1 } },
        });
        if (!lock.count) throw new ConflictException();
        if (!advice.length) {
          const [wallet] = await tx.$queryRaw<
            { remaining: number | null }[]
          >`SELECT activity_credits AS remaining FROM classes WHERE id=${Number(room.id)}::int FOR UPDATE`;
          if (wallet?.remaining == null)
            await spendCredit(tx, room.owner, await reserveCredit(tx, room.owner));
          else if (wallet.remaining > 0)
            await tx.class.update({
              where: { id: Number(room.id) },
              data: { activityCredits: { decrement: 1 } },
            });
          else throw new ForbiddenException('班級點數不足');
        }
        const entry = {
          ...grade,
          answer,
          timing,
          hints: question.hints.filter((_, i) => record.opened & (1 << i)),
          ...(state.practice && {
            focus: state.focus,
            difficulty: state.difficulty,
            hintKinds: state.hintKinds,
            matchedVariant: question.matchedVariant,
          }),
          opened: record.opened,
          available: state.available,
          start: state.start,
          prompt: question.prompt,
          date: new Date().toISOString(),
        };
        const data = coach
          ? { advice: [...advice, entry] }
          : {
              history: [...history, { ...entry, advice }],
              advice: [],
              opened: 0,
            };
        await tx.adaptiveRecord.updateMany({
          where: key,
          data: JSON.parse(JSON.stringify(data)),
        });
        return { ok: true };
      });
    } catch (error) {
      await this.db.adaptiveRecord.updateMany({
        where: { ...key, lease },
        data: { lease: null },
      });
      throw error;
    }
  }
}
