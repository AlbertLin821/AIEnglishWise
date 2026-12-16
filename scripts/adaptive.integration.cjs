const assert = require('node:assert/strict');
const sp = process.argv[2] === 'speaking';
const path = require('node:path');
const url = new URL(process.env.DATABASE_URL);
if (
  !['adaptivepg', 'localhost', '127.0.0.1'].includes(url.hostname) ||
  !url.pathname.endsWith('_adaptive_test')
)
  throw Error('Use a disposable local *_adaptive_test database.');
process.env.DB_URL = url.href;
process.env.NKUST_AI_API_KEY = 'fixture';
process.env.NKUST_AI_BASE_URL = 'https://campus.example/v1';
const root =
  path.resolve(
    __dirname,
    sp ? '../speaking/apps/api/dist' : '../server/dist/src',
  ) + '/';
const { PrismaService } = require(root + 'prisma/prisma.service');
const { AdaptiveController } = require(root + 'adaptive.controller');
const { keys, allowance, validateGrade } = require(root + 'adaptive');
const db = new PrismaService();
const answer = 'I goes home after school.';
const ctl = new AdaptiveController(db, {
  transcribe: async () => ({ text: answer, provider: 'fixture', words: [] }),
});
let level = 'A1';
const writingKeys = ['taskCompletion', 'coherenceCohesion', 'lexicalResource', 'grammaticalRangeAccuracy'];
const [task, cohesion, vocabulary, grammar] = writingKeys;
// A teacher-set threshold of 3 makes a score of 3 sufficient. Each row lists
// the hints available now (from the previous submission) and this answer's scores.
const writingRounds = [
  { kinds: [], scores: [2, 0, 2, 2] },
  { kinds: [cohesion, task, vocabulary, grammar], scores: [3, 5, 4, 2] },
  { kinds: [grammar], scores: [3, 3, 3, 3] },
  { kinds: [], scores: [4, 2, 1, 4] },
  { kinds: [vocabulary, cohesion], scores: [2, 4, 4, 4] },
  { kinds: [task], scores: [1, 1, 1, 1] },
  { kinds: [], scores: [5, 5, 5, 5] },
];
let writingScores = writingRounds[0].scores;
const grade = () => ({
  level,
  rows: (sp ? keys : writingKeys).map((key, i) => ({
    key,
    score: sp ? i : writingScores[i],
    zh: '這段回答的詞彙範圍過於狹窄，建議用具體的例子支撐自己的論點，並在修改後進一步檢查主詞和動詞是否一致。',
    en: 'Review your example and revise the verb to agree with its subject.',
    focusZh: '檢查動詞',
    focusEn: 'Check verbs',
  })),
  next: 'Revise',
  corrections: [
    {
      original: 'I goes',
      fix: 'I go',
      reason: 'agreement',
      examples: ['I go to school.'],
    },
  ],
});
global.fetch = async () => ({
  ok: true,
  json: async () => ({
    choices: [{ message: { content: JSON.stringify(grade()) } }],
  }),
});
async function run() {
  assert.deepEqual(
    ['Below A1', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map(allowance),
    [3, 3, 2, 1, 0, 0, 0],
  );
  if (sp) {
    assert.equal(validateGrade(grade(), answer, false, true).overall, null);
    const na = grade();
    na.rows[4].score = 'NA';
    assert.equal(validateGrade(na, answer, false, false).overall, 30);
    assert.throws(() => validateGrade(grade(), 'unrelated', false, false));
  } else {
    const validate = (value, text = answer) => validateGrade(value, text, false, false, false, 3);
    const partial = grade();
    partial.rows[3].score = 'NA';
    assert.equal(validate(partial).overall, 27);
    assert.deepEqual(validate(partial).diagnosis.priority, [cohesion, task, vocabulary]);
    partial.rows[3].score = 'REVIEW';
    assert.equal(validate(partial).overall, null);
    assert.throws(() => validate(grade(), 'unrelated'));
  }
  const email = () => crypto.randomUUID() + '@example.invalid';
  const teacher = await (sp ? db.user : db.teacher).create({
    data: {
      email: email(),
      name: 'Teacher',
      role: sp ? 'TEACHER' : 'teacher',
      passwordHash: 'fixture',
    },
  });
  const student = await (sp ? db.user : db.student).create({
    data: {
      name: 'Student',
      ...(sp
        ? { email: email(), passwordHash: 'fixture' }
        : { studentId: email() }),
    },
  });
  const room = await (sp ? db.speakingClass : db.class).create({
    data: {
      name: 'Test',
      activityCredits: 20,
      ...(sp
        ? { teacherId: teacher.id, members: { create: { userId: student.id } } }
        : {
            createdBy: teacher.id,
            students: { create: { studentId: student.id } },
          }),
    },
  });
  const tr = { user: teacher },
    st = { user: { id: student.id, role: sp ? 'STUDENT' : 'student' } };
  const create = {
    action: 'create',
    room: String(room.id),
    title: 'Test',
    ...(!sp && { threshold: 3 }),
    steps: Array.from({ length: 7 }, (_, i) => ({
      prompt: 'Question ' + i,
      hints: sp ? ['one', 'two', 'three'] : ['one', 'two', 'three', 'four'],
      ...(!sp && i > 0 && i < 6 && {
        variants: i === 1 ? [{
          focus: cohesion, difficulty: 'guided',
          prompt: 'Describe your afternoon in order.', hints: ['a', 'b', 'c', 'd'],
        }] : [],
      }),
    })),
  };
  await assert.rejects(() => ctl.update(tr, { ...create, room: 'another' }));
  await ctl.update(tr, create);
  const get = async () => (await ctl.list(st)).plans[0];
  const act = async (action, extra = {}) => {
    const p = await get();
    assert.equal(p.steps, undefined);
    return ctl.update(
      st,
      {
        action,
        id: p.id,
        ...(!sp && { revision: p.revision }),
        index: p.index,
        version: p.records[0]?.version || 0,
        answer,
        ...extra,
      },
      { buffer: Buffer.from('fixture'), mimetype: 'audio/wav' },
    );
  };
  const expected = sp ? [0, 3, 2, 2, 3, 0, 0] : writingRounds.map((round) => round.kinds.length);
  for (const [index, v] of expected.entries()) {
    level = ['A1', 'A2', 'A2', 'A1', 'B2', 'B1', 'C1'][index];
    const current = await get();
    assert.equal(current.available, v);
    if (!sp) {
      writingScores = writingRounds[index].scores;
      assert.equal(current.threshold, 3);
      assert.deepEqual(current.hintKinds ?? [], writingRounds[index].kinds);
      assert.equal(current.focus, writingRounds[index].kinds[0]);
      if (index === 1) assert.equal(current.prompt, 'Describe your afternoon in order.');
    }
    await assert.rejects(() => act('hint', { answer: String(v) }));
    if (sp && v) assert.equal((await act('hint', { answer: '0' })).hint, 'one');
    if (!sp && v) {
      const step = create.steps[index];
      const hints = index === 1 ? step.variants[0].hints : step.hints;
      for (const [i, kind] of writingRounds[index].kinds.entries()) {
        const opened = await act('hint', { answer: String(i) });
        assert.equal(opened.hint, hints[writingKeys.indexOf(kind)]);
      }
    }
    if (index === 0 || index === 6) await assert.rejects(() => act('advice'));
    else {
      await act('advice');
      if (!sp) assert.deepEqual((await get()).hintKinds, current.hintKinds);
    }
    await act('submit');
    await assert.rejects(() => act('submit', { index }));
  }
  const p = (await ctl.list(tr)).plans[0];
  assert.equal(p.records[0].history.length, 7);
  assert.equal(p.records[0].history[5].advice.length, 1);
  if (!sp) {
    const history = p.records[0].history;
    assert.equal(p.threshold, 3);
    assert.equal(history[0].overall, 30);
    assert.equal(history[1].opened, 15);
    assert.deepEqual(history[1].hints, ['b', 'a', 'c', 'd']);
    assert.deepEqual(history[2].diagnosis.priority, []);
    assert.deepEqual(history[3].hints, []);
    assert.deepEqual(history[5].diagnosis.priority, writingKeys);
  }
  assert.equal(
    (
      await (sp ? db.speakingClass : db.class).findUnique({
        where: { id: room.id },
      })
    ).activityCredits,
    13,
  );
  console.log(process.argv[2], 'PASS');
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
