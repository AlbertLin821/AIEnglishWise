import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import * as adaptive from './adaptive';
import { AdaptiveController } from './adaptive.controller';

const teacher = { user: { id: 11, role: 'teacher' } };
const admin = { user: { id: 12, role: 'admin' } };
const student = { user: { id: 13, role: 'student' } };
const steps = [
  { prompt: 'Describe your school.' },
  {
    prompt: 'Describe your classroom.',
    hints: [
      'Mention what you see in the classroom.',
      'Describe the room from left to right.',
      'Use precise words for the furniture.',
      'Check singular and plural forms after there is or there are.',
    ],
  },
  { prompt: 'Describe your town.' },
];
type Input = Parameters<AdaptiveController['update']>[1];

async function setup() {
  const plan = { id: 'plan-1', room: '1', title: 'Places', steps: adaptive.planSteps(steps) };
  const assess = jest.spyOn(adaptive, 'assess').mockRejectedValue(new Error('AI unavailable'));
  const record = { learner: '13', history: [], advice: [], version: 0, opened: 0 };
  let started = false;
  const db = {
    class: {
      findMany: jest.fn(async () => [
        { id: 1, name: 'Class A', createdBy: 11 },
        { id: 2, name: 'Class B', createdBy: 11 },
      ]),
      findUniqueOrThrow: jest.fn(async () => ({ activityCredits: 1 })),
    },
    student: { findUniqueOrThrow: async () => ({ name: 'Learner' }), findMany: async () => [] },
    adaptivePlan: {
      findMany: async () => [{ ...plan, records: started ? [record] : [] }],
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        where.id === plan.id ? { ...plan } : null,
      ),
      create: jest.fn(),
      update: jest.fn(async ({ data }: { data: Partial<typeof plan> }) => Object.assign(plan, data)),
    },
    adaptiveRecord: {
      count: jest.fn(async () => Number(started)),
      upsert: jest.fn(async () => {
        started = true;
        return record;
      }),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    $queryRaw: jest.fn(async (_sql: TemplateStringsArray, _id: string) => []),
    $transaction: jest.fn((operation: (tx: unknown) => Promise<unknown>): Promise<unknown> => operation(db)),
  };
  const controller = new AdaptiveController(db as never);
  const read = async (actor = teacher) => (await controller.list(actor)).plans[0];
  const { id, room, revision } = await read();
  const edit = { action: 'edit', id, room, revision, title: '  New places  ', steps } as Input;
  const submit = {
    action: 'submit',
    id,
    revision,
    answer: 'My school is small.',
    index: 0,
    version: 0,
  } as Input;
  return { controller, db, read, edit, submit, assess };
}

afterEach(() => jest.restoreAllMocks());

describe('editing a writing assessment', () => {
  it('hides future tasks from learners, detects title and question changes, and returns saved IDs', async () => {
    const { controller, db, read, edit } = await setup();
    const before = await read(student);
    expect(before).toMatchObject({ revision: edit.revision, prompt: steps[0].prompt });
    expect(before).not.toHaveProperty('steps');
    expect(edit.revision).toMatch(/^[a-f0-9]{64}$/);
    await expect(controller.update(teacher, edit)).resolves.toEqual({ ok: true, id: edit.id });
    expect(db.adaptivePlan.update).toHaveBeenCalledWith({
      where: { id: edit.id },
      data: { title: 'New places', steps: adaptive.planSteps(steps) },
    });
    const afterTitle = await read();
    expect(afterTitle.revision).not.toBe(edit.revision);
    await expect(controller.update(teacher, edit)).rejects.toThrow(ConflictException);
    const revised = [{ prompt: 'Describe your library.' }, ...steps.slice(1)];
    await controller.update(admin, { ...edit, revision: afterTitle.revision, steps: revised });
    const afterQuestions = await read(student);
    expect(afterQuestions.revision).not.toBe(afterTitle.revision);
    expect(afterQuestions).toMatchObject({ prompt: revised[0].prompt, room: edit.room });
    expect(db.adaptiveRecord.upsert).not.toHaveBeenCalled();
    const copy = await controller.update(teacher, { ...edit, action: 'create' });
    expect(copy).toEqual({ ok: true, id: expect.any(String) });
    expect(db.adaptivePlan.create).toHaveBeenCalledWith({
      data: {
        id: expect.not.stringMatching(/^plan-1$/),
        room: '1',
        title: 'New places',
        steps: adaptive.planSteps(steps),
      },
    });
    expect(db.adaptivePlan.create.mock.calls[0][0].data.id).toBe((copy as { id: string }).id);
  });

  it('defaults to four and invalidates the previous revision when only the threshold changes', async () => {
    const { controller, db, read, edit, submit } = await setup();
    const before = await read();
    expect(before.threshold).toBe(4);
    expect(before).toHaveProperty('steps.0.threshold', 4);
    const change = { ...edit, title: before.title, threshold: 3 };
    await controller.update(teacher, change);
    expect(db.adaptivePlan.update).toHaveBeenCalledWith({
      where: { id: edit.id },
      data: { title: before.title, steps: adaptive.planSteps(steps, 3) },
    });
    const after = await read();
    expect(after.threshold).toBe(3);
    expect(after.revision).not.toBe(before.revision);
    expect(await read(student)).toMatchObject({ threshold: 3, revision: after.revision });
    await expect(controller.update(teacher, change)).rejects.toThrow(ConflictException);
    await expect(controller.update(student, submit)).rejects.toThrow(ConflictException);
    expect(db.adaptiveRecord.upsert).not.toHaveBeenCalled();
  });

  it.each([1, 5])('accepts a threshold of %i when publishing a copy', async (threshold) => {
    const { controller, db, edit } = await setup();
    await controller.update(teacher, { ...edit, action: 'create', threshold });
    expect(db.adaptivePlan.create.mock.calls[0][0].data.steps[0].threshold).toBe(threshold);
  });

  it.each([0, 2.5, 6])('rejects a threshold of %s on create and edit', async (threshold) => {
    const { controller, db, edit } = await setup();
    for (const action of ['create', 'edit']) {
      await expect(controller.update(teacher, { ...edit, action, threshold })).rejects.toThrow(
        BadRequestException,
      );
    }
    expect(db.adaptivePlan.create).not.toHaveBeenCalled();
    expect(db.adaptivePlan.update).not.toHaveBeenCalled();
  });

  it('rejects student edits, class transfers, inaccessible plans and invalid edits without writing', async () => {
    const { controller, edit, db } = await setup();
    await expect(controller.update(student, edit)).rejects.toThrow(ForbiddenException);
    for (const patch of [{ room: '2' }, { room: '3' }, { id: 'missing' }]) {
      await expect(controller.update(teacher, { ...edit, ...patch })).rejects.toThrow(ForbiddenException);
    }
    db.class.findMany.mockResolvedValueOnce([]);
    await expect(controller.update(teacher, edit)).rejects.toThrow(ForbiddenException);
    for (const patch of [{ revision: undefined }, { title: '  ' }, { steps: steps.slice(1) }]) {
      await expect(controller.update(teacher, { ...edit, ...patch })).rejects.toThrow(BadRequestException);
    }
    expect(db.adaptivePlan.update).not.toHaveBeenCalled();
    expect(db.adaptiveRecord.upsert).not.toHaveBeenCalled();
  });

  it('checks the revision after a concurrent edit wins the row lock, before recording or grading', async () => {
    const { controller, db, edit, submit, assess } = await setup();
    db.$queryRaw.mockImplementationOnce(async (sql, id) => {
      expect(sql.join('?')).toMatch(/FROM adaptive_plans WHERE id = \? FOR UPDATE/);
      expect(id).toBe(edit.id);
      await controller.update(teacher, { ...edit, steps: [{ prompt: 'New question' }, ...steps.slice(1)] });
      return [];
    });
    for (const action of ['submit', 'advice', 'hint']) {
      await expect(controller.update(student, { ...submit, action })).rejects.toThrow(ConflictException);
    }
    expect(db.adaptiveRecord.upsert).not.toHaveBeenCalled();
    expect(db.class.findUniqueOrThrow).not.toHaveBeenCalled();
    expect(assess).not.toHaveBeenCalled();
  });

  it('keeps a plan immutable once a first record exists, even with no grade or history', async () => {
    const { controller, db, edit, submit, assess, read } = await setup();
    db.$queryRaw.mockImplementationOnce(async () => {
      await expect(controller.update(student, submit)).rejects.toThrow('AI unavailable');
      return [];
    });
    await expect(controller.update(teacher, { ...edit, threshold: 5 })).rejects.toThrow(ConflictException);
    expect(assess).toHaveBeenCalledWith(
      steps[0].prompt,
      submit.answer,
      false,
      false,
      null,
      expect.any(Object),
      4,
    );
    expect(db.adaptiveRecord.count).toHaveBeenCalledWith({ where: { plan: edit.id } });
    expect(db.adaptivePlan.update).not.toHaveBeenCalled();
    expect(await read()).toMatchObject({ revision: edit.revision, records: [{ history: [] }] });
    await expect(controller.update(teacher, { ...edit, action: 'create' })).resolves.toMatchObject({
      ok: true,
    });
  });
});
