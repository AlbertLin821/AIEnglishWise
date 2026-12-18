import { ConflictException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import type { AdaptivePlan, AdaptiveRecord } from '@prisma/client';
import { keys } from './adaptive';
import { AdaptiveController } from './adaptive.controller';
import { writingScaffolds } from './adaptive-diagnosis';

const teacher = { user: { id: 10, role: 'teacher' } };
const student = (id: number) => ({ user: { id, role: 'student' } });
const answer = 'I goes home after school.';
const steps = [
  { prompt: 'Describe your school day.', hints: [] },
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
  { prompt: 'Write about your vacation.', hints: [] },
];
const variant = {
  focus: 'lexicalResource',
  difficulty: 'standard',
  prompt: 'Describe your journey home and explain why you chose that route.',
  hints: [
    'Name your route and explain your choice.',
    'Connect the stages of your trip with time expressions.',
    'Distinguish a shortcut from a detour.',
    'Check the tense of each verb describing your journey.',
  ],
};
const morning = {
  prompt: 'Tell a friend how you get ready for school.',
  hints: [
    'Tell your friend about two morning activities.',
    'Place your activities in time order.',
    'Choose a specific verb for each activity.',
    'Use the present simple for your daily routine.',
  ],
  variants: [variant],
};
const weekend = {
  prompt: 'Write about your weekend plans.',
  hints: [
    'Include the place and day of each activity.',
    'Group your plans by day.',
    'Use a precise word for each destination.',
    'Check the form of each future verb.',
  ],
};
const newSteps = [steps[0], morning, weekend, steps[3]];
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

function criteriaGrade(scores: [number, number, number, number]) {
  const { level, rows, corrections, next } = grade();
  return {
    level,
    corrections,
    next,
    rows: writingScaffolds.map((key, index) => ({ ...rows[index], key, score: scores[index] })),
  };
}

type Input = Parameters<AdaptiveController['update']>[1];
type Patch = {
  where: Pick<AdaptiveRecord, 'learner' | 'plan'> &
    Partial<Pick<AdaptiveRecord, 'lease' | 'version'>> & { OR?: unknown };
  data: Partial<Omit<AdaptiveRecord, 'version'>> & { version?: { increment: number } };
};

function setup() {
  jest.replaceProperty(process, 'env', { ...process.env, NKUST_AI_API_KEY: 'fixture', NKUST_AI_BASE_URL: 'https://campus.example/v1', OPENAI_API_KEY: '' });
  let result: Omit<ReturnType<typeof grade>, 'diagnosis'> = grade();
  const requests: unknown[] = [];
  jest.spyOn(global, 'fetch').mockImplementation(async (_, init) => {
    const { messages } = JSON.parse(String(init?.body));
    requests.push(JSON.parse(messages[1].content));
    return Response.json({ choices: [{ message: { content: JSON.stringify(result) } }] });
  });

  // Existing three-hint activities predate the four-criterion creation rules.
  let plan: AdaptivePlan = { id: 'legacy', room: '1', title: 'School', steps, created: new Date() };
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
  const create = (threshold = 4) =>
    controller.update(teacher, { action: 'create', room: '1', title: 'Travel', steps: newSteps, threshold } as Input);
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
  const respond = (next: typeof result) => {
    result = next;
  };
  return {
    create,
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

describe('four-criterion adaptive writing submissions', () => {
  it('records only the opened fourth hint and removes all support when the teacher’s target is met', async () => {
    const { create, act, read, respond, requests, staff } = setup();
    const created = await create(5);
    const pre = await read();
    expect(created).toEqual({ ok: true, id: pre.id });
    expect(pre).toMatchObject({ threshold: 5, index: 0, available: 0, openedHints: [] });
    expect((await staff()).plans[0]).toMatchObject({ threshold: 5, steps: newSteps });
    await expect(act('hint', { answer: '0' })).rejects.toThrow(ForbiddenException);

    respond(criteriaGrade([3, 3.5, 2, 4]));
    await act('submit');
    const kinds = ['lexicalResource', 'taskCompletion', 'coherenceCohesion', 'grammaticalRangeAccuracy'];
    const assigned = await read();
    expect(assigned).toMatchObject({
      index: 1,
      start: 'B1',
      prompt: variant.prompt,
      focus: variant.focus,
      available: 4,
      hintKinds: kinds,
      openedHints: [],
    });
    for (const text of [...morning.hints, ...variant.hints, ...weekend.hints]) {
      expect(JSON.stringify(assigned)).not.toContain(text);
    }
    await expect(act('hint', { answer: '4' })).rejects.toThrow(ForbiddenException);
    await expect(act('hint', { answer: '3' })).resolves.toEqual({ hint: variant.hints[3] });
    const opened = await read();
    expect(opened).toMatchObject({
      openedHints: [{ index: 3, kind: 'grammaticalRangeAccuracy', text: variant.hints[3] }],
      records: [{ opened: 8 }],
    });
    for (const text of variant.hints.slice(0, 3)) expect(JSON.stringify(opened)).not.toContain(text);

    await act('advice');
    respond(criteriaGrade([5, 5, 5, 5]));
    await act('submit');
    expect(requests[2]).toMatchObject({
      prompt: variant.prompt,
      context: { available: 4, used: ['grammaticalRangeAccuracy'], adviceCount: 1 },
    });
    const next = await read();
    expect(next).toMatchObject({
      index: 2,
      prompt: weekend.prompt,
      available: 0,
      hintKinds: [],
      openedHints: [],
      difficulty: 'challenge',
    });
    const usage = { opened: 8, available: 4, hints: [variant.hints[3]], hintKinds: kinds };
    expect(next.records[0]).toMatchObject({
      opened: 0,
      advice: [],
      history: [
        { diagnosis: { threshold: 5, priority: kinds } },
        { ...usage, matchedVariant: true, diagnosis: { threshold: 5, priority: [] }, advice: [usage] },
      ],
    });
    expect((await staff()).plans[0].records[0]).toMatchObject({
      currentPractice: { available: 0, hintKinds: [] },
      history: [{}, usage],
    });
    for (const text of [...variant.hints.slice(0, 3), ...weekend.hints]) {
      expect(JSON.stringify(next)).not.toContain(text);
    }
    await expect(act('hint', { answer: '0' })).rejects.toThrow(ForbiddenException);
  });

  it('exposes only the current gap, replacing grammar with task completion at the same CEFR level', async () => {
    const { create, act, read, respond } = setup();
    await create();
    respond(criteriaGrade([4, 4.5, 4, 3.5]));
    await act('submit');
    expect(await read()).toMatchObject({
      start: 'B1', available: 1, hintKinds: ['grammaticalRangeAccuracy'], openedHints: [],
    });
    await expect(act('hint', { answer: '3' })).rejects.toThrow(ForbiddenException);
    await expect(act('hint', { answer: '0' })).resolves.toEqual({ hint: morning.hints[3] });
    respond(criteriaGrade([3.5, 4.5, 4, 4]));
    await act('submit');
    const second = await read();
    expect(second).toMatchObject({
      start: 'B1', available: 1, hintKinds: ['taskCompletion'], openedHints: [],
    });
    expect(JSON.stringify(second)).not.toContain(weekend.hints[3]);
    await expect(act('hint', { answer: '1' })).rejects.toThrow(ForbiddenException);
    await expect(act('hint', { answer: '0' })).resolves.toEqual({ hint: weekend.hints[0] });
  });
});

describe('existing three-hint adaptive writing submissions', () => {
  it('selects teacher questions, grades what the learner saw, and updates the next task only on submission', async () => {
    const { read, act, respond, wallet, requests, staff, count } = setup();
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
    const { act, read, respond, staff } = setup();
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
    const { act, read, respond } = setup();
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
    const { act, read, respond, wallet } = setup();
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
