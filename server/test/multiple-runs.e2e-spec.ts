import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { AuthModule } from '../src/auth/auth.module';
import { PrismaModule } from '../src/prisma/prisma.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { ExamsService } from '../src/exams/exams.service';
import { ExamsController } from '../src/exams/exams.controller';
import { StudentsService } from '../src/students/students.service';
import { StudentsController } from '../src/students/students.controller';
import { PracticeActivitiesService } from '../src/writing/practice-activities.service';
import { WritingPracticeService } from '../src/writing/writing-practice.service';
import { WritingPracticeController } from '../src/writing/writing-practice.controller';
import { ScoringService } from '../src/scoring/scoring.service';
import { configureApp } from '../src/configure-app';
import { identityToken, installIdentityKey } from './identity-token.helper';
const { deleteWritingFixtures } = require('../../scripts/test-fixture-cleanup.cjs');

describe('Independent writing runs', () => {
  let app: INestApplication, db: PrismaService;
  let teacher: any, classroom: any, exam: any, secondTeacher: any, secondClass: any;
  const students: any[] = [], tokens: string[] = [], tag = `writing-runs-${Date.now()}`;
  let first: any, second: any;
  const requestId = randomUUID();
  const post = (path: string, token: string) => request(app.getHttpServer()).post(`/api/${path}`).set('Authorization', `Bearer ${token}`);
  const get = (path: string, token: string) => request(app.getHttpServer()).get(`/api/${path}`).set('Authorization', `Bearer ${token}`);
  beforeAll(async () => {
    const database = process.env.AUTH_TEST_DATABASE_URL;
    if (!database) throw new Error('AUTH_TEST_DATABASE_URL is required');
    const url = new URL(database);
    if (!['localhost', '127.0.0.1'].includes(url.hostname) || !url.pathname.includes('auth_test')) throw new Error('Isolated local test database required');
    process.env.DB_URL = process.env.DATABASE_URL = process.env.DIRECT_URL = database;
    installIdentityKey();
    const module = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule, AuthModule],
      controllers: [ExamsController, StudentsController, WritingPracticeController],
      providers: [ExamsService, StudentsService, WritingPracticeService, PracticeActivitiesService, { provide: ScoringService, useValue: {
        scoreSubmittedSession: async () => undefined,
        getWritingQueueSessionState: () => ({ state: 'idle', position: null, total: 0 }),
        scoreAI: async () => ({ feedback: 'EN:\nAdd a supporting detail.\nZH:\n補充一個細節。', model: 'fixture' }),
      } }],
    }).compile();
    app = module.createNestApplication(); configureApp(app); await app.init(); db = app.get(PrismaService);
    teacher = await db.teacher.create({ data: { name: tag, aiCredits: 1, email: `${tag}@example.com`, role: 'teacher', passwordHash: 'unused' } });
    classroom = await db.class.create({ data: { name: tag, createdBy: teacher.id, teachers: { create: { teacherId: teacher.id } } } });
    for (let index = 0; index < 2; index++) {
      const student = await db.student.create({ data: { studentId: `${tag}-${index}`, accountKey: `${tag}-${index}`, name: 'Run student', classes: { create: { classId: classroom.id } } } });
      students.push(student); tokens.push(await identityToken(db, { kind: 'student', id: student.id }));
    }
    exam = await db.exam.create({ data: { title: tag, createdBy: teacher.id, kind: 'practice', maxRuns: 2, status: 'published', timeLimit: 30, startTime: new Date(Date.now() - 1000), endTime: new Date(Date.now() + 86400000), aiSettings: { revisionLimit: 1, scoreLimit: 1, revisionPrompts: ['private-teacher-prompt'], revisionTopics: ['both'], scorePrompt: 'private-teacher-score-prompt', feedbackLanguage: 'en-zh' }, examClasses: { create: { classId: classroom.id } }, questions: { create: [
      { type: 'essay_writing', content: 'Describe a place.', answer: 'private-reference-answer', orderNum: 1 },
      { type: 'essay_writing', content: 'Write about a library.', orderNum: 2 },
    ] } }, include: { questions: { orderBy: { orderNum: 'asc' } } } });
  });
  afterAll(async () => {
    if (db) { if (exam) await deleteWritingFixtures(db, [exam.id]); await db.student.deleteMany({ where: { id: { in: students.map(student => student.id) } } }); if (secondClass) await db.class.delete({ where: { id: secondClass.id } }); if (secondTeacher) await db.teacher.delete({ where: { id: secondTeacher.id } }); if (classroom) await db.class.delete({ where: { id: classroom.id } }); if (teacher) await db.teacher.delete({ where: { id: teacher.id } }); }
    await app?.close();
  });
  it('atomically creates one first session and hides private answers and teacher prompts', async () => {
    const responses = await Promise.all(Array.from({ length: 10 }, () => post(`exams/${exam.id}/practice/start`, tokens[0]).expect(201)));
    first = responses[0].body.session;
    expect(responses.every(response => response.body.session.id === first.id)).toBe(true);
    expect(first.attemptNo).toBe(1);
    expect(JSON.stringify(responses[0].body)).not.toContain('private-reference-answer');
    expect(JSON.stringify(responses[0].body)).not.toContain('private-teacher');
    expect((await db.examSession.findUniqueOrThrow({ where: { id: first.id } })).aiSettingsSnapshot).toMatchObject({ scorePrompt: 'private-teacher-score-prompt' });
  });
  it('freezes questions, answer keys, materials and timing across later edits without exposing private fields', async () => {
    const questionId = exam.questions[0].id;
    expect(await db.examSessionDefinition.count({ where: { sessionId: first.id } })).toBe(1);
    await db.question.update({ where: { id: questionId }, data: { content: 'Edited teacher prompt.', type: 'multiple_choice', answer: 'edited-private-answer', maxPoints: 7, timeLimit: 1 } });
    await db.exam.update({ where: { id: exam.id }, data: { title: 'Edited title', timeLimit: 2 } });
    const resumed = (await post(`exams/${exam.id}/practice/start`, tokens[0]).expect(201)).body;
    expect(resumed.session.id).toBe(first.id); expect(resumed.timeLimit).toBe(30); expect(resumed.session.exam.title).toBe(tag);
    expect(resumed.questions[0]).toMatchObject({ content: 'Describe a place.', type: 'essay_writing', maxPoints: 100 });
    expect(JSON.stringify(resumed)).not.toContain('private-reference-answer'); expect(JSON.stringify(resumed)).not.toContain('edited-private-answer');
    const saved: any = (await db.examSessionDefinition.findUniqueOrThrow({ where: { sessionId: first.id } })).content;
    expect(saved.questions[0].answer).toBe('private-reference-answer');
  });
  it('retains the first answer and suggestion quota when an explicit second run starts', async () => {
    const questionId = exam.questions[0].id;
    await post(`exams/sessions/${first.id}/answer`, tokens[0]).send({ questionId, content: 'I enjoy the library because it is quiet.' }).expect(201);
    const revision = (id: number) => post(`writing/sessions/${first.id}/questions/${id}/ai-revision`, tokens[0])
      .send({ content: 'I enjoy the library because it is quiet.', requestId: randomUUID() });
    await revision(questionId).expect(400);
    const preTest = (await get(`writing/sessions/${first.id}/questions/${questionId}/ai-revisions`, tokens[0]).expect(200)).body;
    expect(preTest).toMatchObject({ used: 0, limit: 0 });
    await revision(exam.questions[1].id).expect(400);
    expect((await db.teacher.findUniqueOrThrow({ where: { id: teacher.id } })).aiCredits).toBe(1);
    await db.practiceActivityGrade.create({ data: {
      sessionId: first.id, questionId, rows: [], level: 'A2', model: 'fixture', promptVersion: 'test',
    } });
    await revision(exam.questions[1].id).expect(201);
    const used = (await get(`writing/sessions/${first.id}/questions/${exam.questions[1].id}/ai-revisions`, tokens[0]).expect(200)).body;
    expect(used.used).toBe(1);
    expect((await db.teacher.findUniqueOrThrow({ where: { id: teacher.id } })).aiCredits).toBe(0);
    await post(`exams/sessions/${first.id}/submit`, tokens[0]).send({}).expect(201);
    await post(`exams/${exam.id}/practice/start`, tokens[0]).expect(400);
    const responses = await Promise.all(Array.from({ length: 10 }, () => post(`exams/${exam.id}/runs`, tokens[0]).send({ requestId }).expect(201)));
    second = responses[0].body.session;
    expect(second.id).not.toBe(first.id); expect(second.attemptNo).toBe(2); expect(second.answers).toHaveLength(0);
    expect(second.exam.title).toBe('Edited title');
    expect(responses.every(response => response.body.session.id === second.id)).toBe(true);
    expect((await get(`writing/sessions/${second.id}/questions/${exam.questions[1].id}/ai-revisions`, tokens[0]).expect(200)).body.used).toBe(0);
    expect((await db.answer.findFirstOrThrow({ where: { sessionId: first.id } })).content).toContain('library');
  });
  it('selects an owned historical run and sends a review request only to that run', async () => {
    const result = (await get(`students/${students[0].id}/exams/${exam.id}/result?sessionId=${first.id}`, tokens[0]).expect(200)).body;
    expect(result.session.id).toBe(first.id); expect(result.runs).toHaveLength(2);
    expect(result.exam.title).toBe(tag); expect(result.exam.timeLimit).toBe(30);
    expect(result.session.answers[0].question.content).toBe('Describe a place.');
    await post(`students/${students[0].id}/exams/${exam.id}/review-request?sessionId=${first.id}`, tokens[0]).send({}).expect(201);
    expect((await db.examSession.findUniqueOrThrow({ where: { id: first.id } })).reviewStatus).toBe('open');
    expect((await db.examSession.findUniqueOrThrow({ where: { id: second.id } })).reviewStatus).toBeNull();
  });
  it('does not let another student claim the same idempotency key or read another run', async () => {
    await post(`exams/${exam.id}/runs`, tokens[1]).send({ requestId }).expect(403);
    await get(`students/${students[1].id}/exams/${exam.id}/result?sessionId=${first.id}`, tokens[1]).expect(404);
    await get(`students/${students[0].id}/exams/${exam.id}/result?sessionId=${first.id}`, tokens[1]).expect(403);
    await get(`students/${students[0].id}/exams/${exam.id}/result?sessionId=invalid`, tokens[0]).expect(400);
  });
  it('enforces the run limit while late retries still return the original second run', async () => {
    await post(`exams/sessions/${second.id}/submit`, tokens[0]).send({}).expect(201);
    await post(`exams/${exam.id}/runs`, tokens[0]).send({ requestId: randomUUID() }).expect(400);
    expect((await post(`exams/${exam.id}/runs`, tokens[0]).send({ requestId }).expect(201)).body.session.id).toBe(second.id);
    expect(await db.examSession.count({ where: { examId: exam.id, studentId: students[0].id } })).toBe(2);
  });
  it('requires an explicit class for a shared paper and isolates results, history, student detail and research exports', async () => {
    secondTeacher = await db.teacher.create({ data: { name: 'Second teacher', email: `${tag}-b@example.com`, role: 'teacher', passwordHash: 'unused' } });
    secondClass = await db.class.create({ data: { name: `${tag}-b`, createdBy: secondTeacher.id, teachers: { create: { teacherId: secondTeacher.id } }, students: { create: { studentId: students[0].id } } } });
    await db.examClass.create({ data: { examId: exam.id, classId: secondClass.id } });
    await db.exam.update({ where: { id: exam.id }, data: { maxRuns: 4 } });
    const tokenA = await identityToken(db, { kind: 'teacher', id: teacher.id });
    const tokenB = await identityToken(db, { kind: 'teacher', id: secondTeacher.id });
    const preview = (await get(`students/${students[0].id}/exams/${exam.id}`, tokens[0]).expect(200)).body;
    expect(preview.classes.map((row: any) => row.id).sort()).toEqual([classroom.id, secondClass.id].sort());
    await post(`exams/${exam.id}/runs`, tokens[0]).send({ requestId: randomUUID() }).expect(400);
    const third = (await post(`exams/${exam.id}/runs`, tokens[0]).send({ requestId: randomUUID(), classId: classroom.id }).expect(201)).body.session;
    expect(third.classId).toBe(classroom.id);
    await post(`exams/${exam.id}/runs`, tokens[0]).send({ requestId: randomUUID(), classId: secondClass.id }).expect(409);
    await post(`exams/sessions/${third.id}/answer`, tokens[0]).send({ questionId: exam.questions[0].id, content: 'PRIVATE-CLASS-A-RESPONSE' }).expect(201);
    await post(`exams/sessions/${third.id}/submit`, tokens[0]).send({}).expect(201);
    const fourth = (await post(`exams/${exam.id}/runs`, tokens[0]).send({ requestId: randomUUID(), classId: secondClass.id }).expect(201)).body.session;
    expect(fourth.classId).toBe(secondClass.id);
    await post(`exams/sessions/${fourth.id}/answer`, tokens[0]).send({ questionId: exam.questions[0].id, content: 'PRIVATE-CLASS-B-RESPONSE' }).expect(201);
    await post(`exams/sessions/${fourth.id}/submit`, tokens[0]).send({}).expect(201);
    for (const [token, classId, own, other] of [[tokenA, classroom.id, third, fourth], [tokenB, secondClass.id, fourth, third]] as const) {
      const paper = (await get(`exams/${exam.id}`, token).expect(200)).body;
      expect(paper.examClasses.map((row: any) => row.classId)).toEqual([classId]);
      const papers = (await get(`exams?classId=${classId}`, token).expect(200)).body;
      expect(papers.find((row: any) => row.id === exam.id)._count.sessions).toBe(classId === classroom.id ? 3 : 1);
      const results = (await get(`exams/results?classId=${classId}&examId=${exam.id}`, token).expect(200)).body;
      expect(results.map((row: any) => row.id)).toContain(own.id); expect(results.map((row: any) => row.id)).not.toContain(other.id);
      const detail = (await get(`students/${students[0].id}`, token).expect(200)).body;
      expect(detail.passwordHash).toBeUndefined(); expect(detail.authVersion).toBeUndefined(); expect(detail.accountKey).toBeUndefined();
      expect(detail.sessions.map((row: any) => row.id)).toContain(own.id); expect(detail.sessions.map((row: any) => row.id)).not.toContain(other.id);
      await get(`students/${students[0].id}/exams/${exam.id}/history?sessionId=${other.id}`, token).expect(403);
      const csv = await get(`writing/exams/${exam.id}/raw-log/export?classId=${classId}`, token).expect(200);
      expect(csv.text).toContain(classId === classroom.id ? 'PRIVATE-CLASS-A-RESPONSE' : 'PRIVATE-CLASS-B-RESPONSE');
      expect(csv.text).not.toContain(classId === classroom.id ? 'PRIVATE-CLASS-B-RESPONSE' : 'PRIVATE-CLASS-A-RESPONSE');
      const portfolio = (await get(`students/${students[0].id}/portfolio?classId=${classId}`, token).expect(200)).body;
      expect(JSON.stringify(portfolio)).toContain(classId === classroom.id ? 'PRIVATE-CLASS-A-RESPONSE' : 'PRIVATE-CLASS-B-RESPONSE');
      expect(JSON.stringify(portfolio)).not.toContain(classId === classroom.id ? 'PRIVATE-CLASS-B-RESPONSE' : 'PRIVATE-CLASS-A-RESPONSE');
    }
    const ambiguous = await db.examSession.create({ data: { studentId: students[0].id, examId: exam.id, attemptNo: 5, status: 'graded', classId: null } });
    for (const token of [tokenA, tokenB]) await get(`students/${students[0].id}/exams/${exam.id}/history?sessionId=${ambiguous.id}`, token).expect(403);
    await get(`students/${students[0].id}/portfolio?from=2026-13-01`, tokens[0]).expect(400);
    await get(`students/${students[0].id}/portfolio?from=2026-11-20&to=2026-11-19`, tokens[0]).expect(400);
    await get(`students/${students[0].id}/portfolio`, tokens[1]).expect(403);
  });
});
