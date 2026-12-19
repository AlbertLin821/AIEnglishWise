import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { assess, type Advice } from '../adaptive';
import { applyRunDefinition, runQuestions } from '../exams/run-definition';
import { PrismaService } from '../prisma/prisma.service';
import { ensureSessionAccess } from '../auth/session-access';
import { ensureStudentAccess } from '../auth/access';
import type { TeacherActor } from '../auth/access';
import { parseAiSettings } from './ai-settings';
import { isEfl } from './efl-model';
import { eflSubmit, eflView, teacherDecision, formalDecision } from './efl-practice';
import type { Scores } from './toolkit';
import { scaffoldForDisplay, writeSupport, type SupportWriter } from './practice-support';
import { activityRows, openScaffolds, readScaffolds, type ActivityRow, type Criterion } from './practice-scaffolds';

const WRITING_TYPES = new Set(['essay', 'general_paragraph_writing', 'essay_writing', 'paragraph_writing', 'email_writing', 'academic_discussion', 'chinese_writing']);
const plain = (html: string | null | undefined) => String(html ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

export type Grader = (prompt: string, answer: string, language?: 'english' | 'chinese') => Promise<{ rows: ActivityRow[]; level: string; model: string; promptVersion: string; corrections?: Advice[] }>;
/** Scores one activity on the four practice criteria with the adaptive writing rubric. */
export const gradeWithAi: Grader = async (prompt, answer, language = 'english') => {
  const result = await assess(prompt, answer, false, false, null, undefined, language === 'english' ? 'practice-cefr' : undefined);
  return { rows: activityRows(result.rows), level: result.level, model: result.model, promptVersion: result.promptVersion, corrections: result.corrections };
};

type ActivityQuestion = {
  id: number; type: string; content: string | null; contentHtml: string | null; contentJson: unknown;
  word1?: string | null; word2?: string | null; imageAlt?: string | null;
};

// Include the task requirements students see, never answers or the teacher's private scaffolds.
function activityPrompt(question: ActivityQuestion) {
  const { word1, word2, imageAlt } = question;
  const words = [word1, word2].map(word => word?.trim()).filter(Boolean);
  const directions = (question.contentJson as { directionsHtml?: unknown } | null)?.directionsHtml;
  return [
    plain(question.content) || plain(question.contentHtml),
    typeof directions === 'string' ? plain(directions) : '',
    words.length ? 'Required words: ' + words.join(', ') : '',
    imageAlt?.trim() ? 'Image description: ' + imageAlt.trim() : '',
  ].filter(Boolean).join('\n');
}

/**
 * A practice set is a pre-test followed by activities. Each activity is scored on four criteria;
 * the next activity opens the scaffolds for criteria that scored below the teacher's threshold.
 */
@Injectable()
export class PracticeActivitiesService {
  grade: Grader = gradeWithAi;
  support: SupportWriter = writeSupport;
  constructor(private prisma: PrismaService) {}

  private async load(sessionId: number, studentId: number | null) {
    const session = await this.prisma.examSession.findUnique({ where: { id: sessionId }, include: { exam: true } });
    await applyRunDefinition(this.prisma, session);
    if (!session) throw new NotFoundException('練習工作階段不存在');
    if (studentId !== null && session.studentId !== studentId) throw new ForbiddenException('無權存取此練習工作階段');
    if (session.exam.kind !== 'practice') throw new BadRequestException('僅練習卷有活動流程');
    const questions = await runQuestions(this.prisma, sessionId, await this.prisma.question.findMany({ where: { examId: session.examId }, orderBy: { orderNum: 'asc' } })) as ActivityQuestion[];
    const grades = await this.prisma.practiceActivityGrade.findMany({ where: { sessionId } });
    const settings = parseAiSettings(session.aiSettingsSnapshot ?? session.exam.aiSettings);
    return { session, questions, grades, threshold: settings.scaffoldThreshold ?? 4, levelBand: settings.levelBand };
  }

  private view(questions: ActivityQuestion[], grades: { questionId: number; rows: Prisma.JsonValue; level: string }[], threshold: number) {
    let previous: ActivityRow[] | undefined;
    return questions.map((question, index) => {
      const grade = grades.find((row) => row.questionId === question.id);
      const open: Criterion[] = index === 0 ? [] : openScaffolds(previous, threshold);
      const texts = readScaffolds(question.contentJson);
      const item = {
        questionId: question.id,
        preTest: index === 0,
        grade: grade ? { rows: grade.rows as unknown as ActivityRow[], level: grade.level } : null,
        // Only the scaffolds this student earned are sent; the rest of the teacher's text stays on the server.
        // Personalized AI support comes first, then the teacher's scaffold.
        scaffolds: open.map((key) => {
          const row = previous?.find((item) => item.key === key);
          // With a personalized guide the teacher's own scaffold is shown beside it, as written.
          if (row?.guide) return { key, text: texts[key] ?? '', score: row.score, guide: row.guide };
          const text = scaffoldForDisplay(key, row?.support?.trim() || texts[key]);
          return { key, text, score: row?.score ?? null };
        }),
      };
      previous = grade?.rows as unknown as ActivityRow[] | undefined;
      return item;
    });
  }

  async activities(sessionId: number, studentId: number) {
    const ctx = await this.load(sessionId, studentId);
    if (isEfl(ctx.session.aiSettingsSnapshot)) return eflView(this.prisma, ctx);
    const { questions, grades, threshold } = ctx;
    const items = this.view(questions, grades, threshold);
    const current = items.findIndex((item) => !item.grade);
    return { threshold, current: current < 0 ? items.length : current, items };
  }

  async complete(sessionId: number, studentId: number, questionId: number, content: string) {
    const answer = content.trim();
    if (!answer) throw new BadRequestException('請先完成作答再送出這個活動。');
    const ctx = await this.load(sessionId, studentId);
    if (isEfl(ctx.session.aiSettingsSnapshot)) return eflSubmit(this.prisma,ctx,questionId,content);
    const { session, questions, grades, threshold } = ctx;
    if (session.status !== 'in_progress') throw new BadRequestException('練習已結束，請重新開始');
    const index = questions.findIndex((question) => question.id === questionId);
    if (index < 0) throw new BadRequestException('題目不屬於此練習卷');
    if (grades.some((grade) => grade.questionId === questionId)) throw new ConflictException('這個活動已經評分。');
    const firstOpen = questions.findIndex((question) => !grades.some((grade) => grade.questionId === question.id));
    if (index !== firstOpen) throw new BadRequestException('請依序完成活動。');
    const question = questions[index]!;
    const graded = WRITING_TYPES.has(question.type)
      ? await this.grade(activityPrompt(question), answer, question.type === 'chinese_writing' ? 'chinese' : 'english')
      : { rows: activityRows([]), level: '', model: 'none', promptVersion: 'not-graded' };
    const next = questions[index + 1];
    const weak = graded.rows.filter((row) => openScaffolds([row], threshold).length);
    if (next && WRITING_TYPES.has(question.type) && weak.length) {
      // The explanation is written now, for the next task, from this answer. A failure falls back to the teacher's text.
      const guides = await this.support({ previousTask: activityPrompt(question), answer, nextTask: activityPrompt(next), weak, corrections: graded.corrections ?? [], level: graded.level }).catch(() => ({} as Awaited<ReturnType<SupportWriter>>));
      graded.rows = graded.rows.map((row) => (guides[row.key] ? { ...row, guide: guides[row.key] } : row));
    }
    // Record how much support this activity had, so the learning history can show it shrinking.
    const scaffoldCount = this.view(questions, grades, threshold)[index]?.scaffolds.length ?? 0;
    try {
      await this.prisma.practiceActivityGrade.create({ data: { sessionId, questionId, scaffoldCount, answer, corrections: (graded.corrections ?? []) as unknown as Prisma.InputJsonValue, rows: graded.rows as unknown as Prisma.InputJsonValue, level: graded.level, model: graded.model, promptVersion: graded.promptVersion } });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('這個活動已經評分。');
      throw error;
    }
    return this.activities(sessionId, studentId).then((state) => ({ ...state, threshold }));
  }

  /**
   * Every graded practice activity of one student, oldest first, with the number of scaffolds it had.
   * Fewer scaffolds over time is the learning signal; the pre-tests are listed but not counted.
   */
  async scaffoldHistory(studentId: number) {
    const grades = await this.prisma.practiceActivityGrade.findMany({
      where: { session: { studentId, exam: { kind: 'practice' } } },
      orderBy: { createdAt: 'asc' },
      select: { sessionId: true, questionId: true, scaffoldCount: true, rows: true, createdAt: true, session: { select: { attemptNo: true, exam: { select: { title: true } } } } },
    });
    const firsts = new Map<number, number>();
    for (const grade of grades) if (!firsts.has(grade.sessionId)) firsts.set(grade.sessionId, grade.questionId);
    const items = grades.map((grade) => ({
      sessionId: grade.sessionId,
      questionId: grade.questionId,
      examTitle: grade.session.exam.title,
      attemptNo: grade.session.attemptNo,
      createdAt: grade.createdAt,
      preTest: firsts.get(grade.sessionId) === grade.questionId,
      scaffoldCount: grade.scaffoldCount,
      scores: (grade.rows as unknown as ActivityRow[]).map((row) => ({ key: row.key, score: row.score })),
    }));
    const counted = items.filter((item) => !item.preTest).map((item) => item.scaffoldCount);
    const half = Math.max(1, Math.floor(counted.length / 2));
    const avg = (list: number[]) => (list.length ? list.reduce((sum, n) => sum + n, 0) / list.length : null);
    const early = counted.length >= 2 ? avg(counted.slice(0, half)) : null;
    const late = counted.length >= 2 ? avg(counted.slice(-half)) : null;
    return {
      items,
      summary: {
        activities: counted.length,
        early,
        late,
        // Percent change in scaffolds per activity, early half against late half. Negative means less support.
        change: early !== null && late !== null && early > 0 ? Math.round(((late - early) / early) * 100) : null,
      },
    };
  }

  async teacherScaffoldHistory(actor: TeacherActor, studentId: number) {
    await ensureStudentAccess(this.prisma, actor, studentId);
    return this.scaffoldHistory(studentId);
  }

  /** The first question of a practice set is the pre-test: no hints and no AI advice. */
  async isPreTest(sessionId: number, examId: number, questionId: number) {
    const questions = await runQuestions(this.prisma, sessionId, await this.prisma.question.findMany({ where: { examId }, orderBy: { orderNum: 'asc' }, select: { id: true } }));
    return questions[0]?.id === questionId;
  }

  /** True while the pre-test (the first activity) of a non-EFL run has no grade yet. EFL runs always answer false. */
  async preTestPending(sessionId: number, examId: number) {
    const session = await this.prisma.examSession.findUnique({ where: { id: sessionId }, select: { aiSettingsSnapshot: true } });
    if (isEfl(session?.aiSettingsSnapshot)) return false;
    const questions = await runQuestions(this.prisma, sessionId, await this.prisma.question.findMany({ where: { examId }, orderBy: { orderNum: 'asc' }, select: { id: true } }));
    const first = questions[0];
    if (!first) return false;
    const grades = await this.prisma.practiceActivityGrade.findMany({ where: { sessionId, questionId: first.id }, select: { questionId: true } });
    return !grades.some((grade) => grade.questionId === first.id);
  }


  /** Teacher view of one student's practice set: each activity's scores and the scaffolds it showed. */
  async review(sessionId: number, actor: TeacherActor) {
    await ensureSessionAccess(this.prisma, actor, sessionId);
    const ctx = await this.load(sessionId, null);
    if (isEfl(ctx.session.aiSettingsSnapshot)) return eflView(this.prisma,ctx,true);
    const { questions, grades, threshold } = ctx;
    return { threshold, items: this.view(questions, grades, threshold) };
  }

  async preview(sessionId:number,studentId:number,questionId:number) {
    const ctx=await this.load(sessionId,studentId);
    if(!isEfl(ctx.session.aiSettingsSnapshot)) throw new BadRequestException('舊版場次不支援提示規劃。');
    return eflSubmit(this.prisma,ctx,questionId,'',true);
  }

  async decide(sessionId:number,actor:TeacherActor,questionId:number,reason:string,scores?:Scores) {
    await ensureSessionAccess(this.prisma,actor,sessionId);
    const session=await this.prisma.examSession.findUnique({where:{id:sessionId}, include:{exam:true}});
    await applyRunDefinition(this.prisma,session);
    if(!session||!isEfl(session.aiSettingsSnapshot)) throw new BadRequestException('此場次不支援適性複核。');
    if(session.exam.kind==='assessment') return formalDecision(this.prisma,session,questionId,actor.id,reason,scores);
    const ctx=await this.load(sessionId,null);
    return teacherDecision(this.prisma,ctx,questionId,actor.id,reason,scores);
  }
}
