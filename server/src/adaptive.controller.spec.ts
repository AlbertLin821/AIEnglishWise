import { ConflictException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import type { AdaptivePlan, AdaptiveRecord } from '@prisma/client';
import { keys } from './adaptive';
import { AdaptiveController } from './adaptive.controller';

const teacher = { user: { id: 10, role: 'teacher' } };
const student = (id: number) => ({ user: { id, role: 'student' } });
const answer = 'I goes home after school.';
const steps = [
  { prompt: 'Describe your school day.' },
  {
    prompt: 'Describe your morning.',
    hints: ['Identify the audience.', 'List two details.', 'Order the events.'],
    variants: [
      {
        focus: 'organization',
        difficulty: 'standard',
        prompt: 'Write a paragraph about your journey home.',
        hints: ['Identify the destination.', 'List the stops.', 'Use time transitions.'],
      },
    ],
  },
  {
    prompt: 'Describe your weekend.',
    hints: ['Check the time frame.', 'Choose an example.', 'Group related ideas.'],
    variants: [],
  },
  { prompt: 'Write about your vacation.' },
];
const organizationFirst = ['organization', 'content', 'understanding'];
const contentFirst = ['content', 'understanding', 'organization'];

function grade(score = 4, priority = organizationFirst, level = 'B1') {
  return {
    level,
    rows: keys.map((key) => ({
      key,
      score,
      zh: '回答清楚交代放學後的去向，但沒有說明先後順序。建議加上時間詞，串連放學後的各項活動。',
      en: 'The destination is clear. Connect the events with time expressions.',
      focusZh: '補上時間詞',
      focusEn: 'Use time expressions.',
    })),
    corrections: [{ original: 'I goes', fix: 'I go', reason: 'Agreement', examples: ['I go home.'] }],
    next: 'Describe your trip in order.',
    diagnosis: {
      priority,
      reasonZh: '只寫了放學後回家，還需要交代路程中的細節與事件順序。',
      reasonEn: 'The answer gives a destination but omits details and the sequence of events.',
    },
  };
}

type Input = Parameters<AdaptiveController['update']>[1];
type Patch = {
  where: Pick<AdaptiveRecord, 'learner' | 'plan'> &
    Partial<Pick<AdaptiveRecord, 'lease' | 'version'>> & { OR?: unknown };
  data: Partial<Omit<AdaptiveRecord, 'version'>> & { version?: { increment: number } };
};

async function setup() {
  jest.replaceProperty(process, 'env', { ...process.env, NKUST_AI_API_KEY: 'fixture', NKUST_AI_BASE_URL: 'https://campus.example/v1', OPENAI_API_KEY: '' });
  let result = grade();
  const requests: unknown[] = [];
  jest.spyOn(global, 'fetch').mockImplementation(async (_, init) => {
    const { messages } = JSON.parse(String(init?.body));
    requests.push(JSON.parse(messages[1].content));
    return Response.json({ choices: [{ message: { content: JSON.stringify(result) } }] });
  });

  let plan: AdaptivePlan;
  const records = new Map<string, AdaptiveRecord>();
  const wallet = { activityCredits: 10 };
  const db = {
    class: {
      findMany: async () => [{ id: 1, name: 'Writing', createdBy: teacher.user.id }],
      findUniqueOrThrow: async () => wallet,
      update: async ({ data }: { data: { activityCredits: { decrement: number } } }) => {
        wallet.activityCredits -= data.activityCredits.decrement;
      },
    },
    student: {
      findUniqueOrThrow: async () => ({ name: 'Student' }),
      findMany: async () => [],
    },
    adaptivePlan: {
      count: async ({ where }: { where: { room: { in: string[] } } }) =>
        Number(where.room.in.includes(plan.room)),
      create: async ({ data }: { data: AdaptivePlan }) => {
        plan = data;
      },
      findUnique: async () => plan,
      findMany: async ({ include }: { include: { records: { where: { learner?: string } } } }) => {
        const { learner } = include.records.where;
        return [{ ...plan, records: [...records.values()].filter((r) => !learner || r.learner === learner) }];
      },
    },
    adaptiveRecord: {
      upsert: async ({ create }: { create: Pick<AdaptiveRecord, 'plan' | 'learner' | 'name'> }) => {
        if (!records.has(create.learner)) {
          records.set(create.learner, {
            ...create,
            history: [],
            advice: [],
            lease: null,
            version: 0,
            opened: 0,
          });
        }
        return records.get(create.learner);
      },
      updateMany: async ({ where, data: { version, ...data } }: Patch) => {
        const row = records.get(where.learner);
        if (
          !row ||
          row.plan !== where.plan ||
          (where.version !== undefined && row.version !== where.version) ||
          (where.lease && row.lease?.getTime() !== where.lease.getTime()) ||
          (where.OR && row.lease && row.lease.getTime() > Date.now())
        )
          return { count: 0 };
        records.set(row.learner, { ...row, ...data, version: row.version + (version?.increment ?? 0) });
        return { count: 1 };
      },
    },
    $queryRaw: async () => [{ remaining: wallet.activityCredits }],
    $transaction: (work: (tx: unknown) => Promise<unknown>) => work(db),
  };
  const controller = new AdaptiveController(db as never);
  await controller.update(teacher, { action: 'create', room: '1', title: 'School', steps } as Input);
  const read = async (id = 1) => {
    const current = (await controller.list(student(id))).plans[0];
    if ('steps' in current) throw Error('Students must not see the teacher question bank');
    return current;
  };
  const act = async (action: string, extra: Partial<Input> = {}, id = 1) => {
    const current = await read(id);
    return controller.update(student(id), {
      id: current.id,
      index: current.index,
      version: current.records[0]?.version ?? 0,
      action,
      answer,
      ...extra,
    } as Input);
  };
  const respond = (next: ReturnType<typeof grade>) => {
    result = next;
  };
  return {
    act,
    read,
    respond,
    wallet,
    requests,
    staff: () => controller.list(teacher),
    count: () => controller.count(student(1)),
  };
}

afterEach(() => jest.restoreAllMocks());

describe('adaptive writing submissions', () => {
  it('selects teacher questions, grades what the learner saw, and updates the next task only on submission', async () => {
    const { read, act, respond, wallet, requests, staff, count } = await setup();
    expect(await count()).toEqual({ count: 1 });
    expect((await staff()).plans[0]).toMatchObject({ steps });
    expect(await read()).toMatchObject({ prompt: steps[0].prompt, available: 0, practice: false });
    await expect(act('hint', { answer: '0' })).rejects.toThrow(ForbiddenException);
    await expect(act('advice')).rejects.toThrow(ForbiddenException);
    await act('submit');

    const selected = steps[1].variants![0];
    const practice = await read();
    expect(practice).toMatchObject({
      index: 1,
      prompt: selected.prompt,
      focus: 'organization',
      difficulty: 'standard',
      available: 1,
      hintKinds: ['organization'],
      start: 'B1',
    });
    expect((await staff()).plans[0].records[0]).toMatchObject({
      currentPractice: {
        prompt: selected.prompt,
        difficulty: 'standard',
        hintKinds: ['organization'],
        matchedVariant: true,
      },
    });
    expect(practice.records[0]).not.toHaveProperty('currentPractice');
    for (const hidden of [steps[1].prompt, steps[2].prompt, steps[3].prompt, ...selected.hints]) {
      expect(JSON.stringify(practice)).not.toContain(hidden);
    }
    await expect(act('hint', { answer: '1' })).rejects.toThrow(ForbiddenException);
    await expect(act('hint', { answer: '0' })).resolves.toMatchObject({ hint: selected.hints[2] });
    await expect(act('submit', { version: practice.records[0].version })).rejects.toThrow(ConflictException);
    await expect(act('submit', { index: 2 })).rejects.toThrow(ConflictException);
    await act('advice');
    expect(requests[1]).toMatchObject({ prompt: selected.prompt, answer });
    expect(await read()).toMatchObject({
      index: 1,
      prompt: selected.prompt,
      openedHints: [{ index: 0, kind: 'organization', text: selected.hints[2] }],
    });
    expect(wallet.activityCredits).toBe(8);
    respond(grade(5, contentFirst));
    await act('submit', { answer, prompt: 'Client override', opened: 0, available: 3 } as Partial<Input>);
    expect(wallet.activityCredits).toBe(8);
    expect(requests[2]).toMatchObject({
      prompt: selected.prompt,
      answer,
      context: {
        used: ['organization'],
        available: 1,
        adviceCount: 1,
        difficulty: 'standard',
        baseline: { level: 'B1', overall: 80 },
      },
    });
    const next = await read();
    expect(next).toMatchObject({ index: 2, focus: 'content', difficulty: 'challenge', available: 0 });
    if (!('prompt' in next)) throw Error('Missing second practice question');
    expect(next.prompt).toContain(steps[2].prompt);
    expect(next.prompt).not.toBe(steps[2].prompt);
    expect(next.records[0]).toMatchObject({
      opened: 0,
      advice: [],
      history: [
        { overall: 80, diagnosis: { priority: organizationFirst } },
        {
          prompt: selected.prompt,
          available: 1,
          opened: 1,
          hints: [selected.hints[2]],
          hintKinds: ['organization'],
          focus: 'organization',
          difficulty: 'standard',
          overall: 100,
          diagnosis: { priority: contentFirst },
        },
      ],
    });
    await expect(act('hint', { answer: '0' })).rejects.toThrow(ForbiddenException);
    await act('submit');
    expect(requests[3]).toMatchObject({ prompt: next.prompt });
    expect(await read()).toMatchObject({ index: 3, prompt: steps[3].prompt, available: 0, practice: false });
    await expect(act('hint', { answer: '0' })).rejects.toThrow(ForbiddenException);
    await expect(act('advice')).rejects.toThrow(ForbiddenException);
    await act('submit');
    expect(await read()).toMatchObject({ index: 4, available: 0, practice: false });
    expect((await staff()).plans[0].records[0]).not.toHaveProperty('currentPractice');
    await expect(act('submit')).rejects.toThrow(ConflictException);
    expect(wallet.activityCredits).toBe(6);
    expect(requests).toHaveLength(5);
  });

  it('isolates each learner’s assignment and opened hints within one class', async () => {
    const { act, read, respond, staff } = await setup();
    await act('submit');
    const first = await read();
    respond(grade(1, contentFirst, 'A1'));
    await act('submit', {}, 2);
    const second = await read(2);
    expect(second).toMatchObject({
      index: 1,
      available: 3,
      difficulty: 'guided',
      focus: 'content',
      hintKinds: contentFirst,
    });
    expect(second).toHaveProperty('prompt', expect.stringContaining(steps[1].prompt));
    expect(second.records).toHaveLength(1);
    expect(second.records[0].learner).toBe('2');
    await expect(act('hint', { answer: '1' }, 2)).resolves.toMatchObject({ hint: steps[1].hints![0] });
    expect(await read(2)).toMatchObject({
      openedHints: [{ index: 1, kind: 'understanding', text: steps[1].hints![0] }],
    });
    await act('submit', {}, 2);
    const stored = (await read(2)).records[0].history;
    expect(stored).toMatchObject([{}, { hints: [steps[1].hints![0]], opened: 2, hintKinds: contentFirst }]);
    expect(JSON.stringify(stored)).not.toContain(steps[1].hints![1]);
    expect(await read()).toEqual(first);
    expect((await staff()).plans[0].records).toHaveLength(2);
  });

  it('increases support on a weaker submission without changing the CEFR level', async () => {
    const { act, read, respond } = await setup();
    await act('submit');
    respond(grade(2, ['understanding', 'organization', 'content']));
    await act('submit');
    expect(await read()).toMatchObject({
      index: 2,
      start: 'B1',
      difficulty: 'guided',
      focus: 'understanding',
      available: 2,
      hintKinds: ['understanding', 'organization'],
    });
    await expect(act('hint', { answer: '1' })).resolves.toMatchObject({ hint: steps[2].hints![2] });
  });

  it('releases the lease after malformed diagnosis without advancing or consuming a credit', async () => {
    const { act, read, respond, wallet } = await setup();
    respond(grade(4, ['organization', 'organization', 'content']));
    await expect(act('submit')).rejects.toThrow(ServiceUnavailableException);
    expect(await read()).toMatchObject({ index: 0, records: [{ version: 0, history: [] }] });
    expect(wallet.activityCredits).toBe(10);
    respond(grade());
    await act('submit', { version: 0, index: 0 });
    expect(await read()).toMatchObject({ index: 1, focus: 'organization' });
    expect(wallet.activityCredits).toBe(9);
  });
});
