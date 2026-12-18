// Local demo only: builds a simulated Writing class whose answers are graded by the real practice pipeline.
// Run inside the writing-api container (see scripts/demo/README.md). Student answers are written by the NKUST model
// role-playing learners of different levels; every score, comment and correction comes from the system's own grader.
// The class and students DEMO-01..DEMO-32 come from the account center (scripts/demo/reset-unified-accounts.cjs);
// this script never creates users or classes. Everyone signs in through the account center.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { fetch: campusFetch, Agent } = require('/app/server/node_modules/undici');
const { PrismaClient } = require('/app/server/node_modules/@prisma/client');
const { PrismaPg } = require('/app/server/node_modules/@prisma/adapter-pg');
const { Pool } = require('/app/server/node_modules/pg');

const API = 'http://localhost:3000/api';
const ACCOUNTS = 'http://accounts-api:3010/api';
// Another class: DEMO_CLASS=tClass DEMO_PREFIX=TSCHOOL DEMO_COUNT=50 DEMO_STAFF=admin (accounts are PREFIX-01, PREFIX-02, ...).
const CLASS_NAME = process.env.DEMO_CLASS || '模擬一班';
const PREFIX = process.env.DEMO_PREFIX || 'DEMO';
const COUNT = Number(process.env.DEMO_COUNT || 32);
const STAFF = process.env.DEMO_STAFF === 'admin' ? 'admin' : 'teacher';
const EXAM_TITLE = '寫作練習卷：科技與學習（示範）';
const LIMIT = Number(process.env.DEMO_LIMIT || 0); // 0 = all students
const POOL = Number(process.env.DEMO_POOL || 4);
const agent = new Agent({ connect: { timeout: 5000 } });

assert.equal(new URL(process.env.DATABASE_URL).pathname, '/writing');
assert.ok(process.env.NKUST_AI_API_KEY, 'NKUST_AI_API_KEY is required');
assert.ok(!process.env.OPENAI_API_KEY, 'Run with deploy/local/nkust-only.yaml so grading never uses OpenAI');

const SURNAMES = '陳林黃張李王吳劉蔡楊許鄭謝郭洪曾邱廖賴周徐蘇葉莊呂江何蕭羅高'.split('');
const GIVEN = ['冠宇', '宜庭', '承恩', '詠晴', '柏翰', '品妤', '宥廷', '子晴', '彥廷', '語彤', '家豪', '思妤', '俊傑', '芷安', '睿恩', '佳穎', '昱辰', '欣妍', '宇翔', '雅筑', '晨希', '允浩', '采潔', '定謙', '沛涵', '博宇', '筱婷', '品睿', '若瑜', '宸瑋', '奕安', '詩涵'];
const LEVELS = ['pre-A1', 'A1', 'high A1', 'A2', 'high A2', 'B1', 'high B1', 'B2', 'high B2'];
const ERRORS = [
  'very many: missing verbs, wrong tense, missing articles and plural -s, Chinese word order, spelling slips',
  'many: wrong tense, missing articles, wrong prepositions, plural -s, run-on sentences',
  'many: tense, articles, prepositions, subject-verb agreement, simple word choice',
  'frequent: tense, articles, prepositions, plural -s, simple repeated words',
  'several: tense, articles, prepositions, some awkward word choice',
  'some: prepositions, collocations, an occasional tense or article slip',
  'a few: collocations, an article or preposition slip, slightly informal tone',
  'a few minor: collocation, article, one long sentence that is a bit unclear',
  'very few minor slips',
];
const TRAITS = ['careful but writes briefly', 'talkative and sometimes drifts off-topic', 'lists ideas without linking words', 'likes examples from daily life', 'relies on memorized phrases', 'tries ambitious words, sometimes misused'];

const SCAFFOLDS = {
  task: '先用一句話清楚表明立場，再用 First / Second 帶出兩個理由，每個理由後面補一個具體例子。',
  complexity: '試著用 because、although、if 把兩個短句合成一句，例如 Although AI is fast, it can make mistakes.',
  accuracy: '寫完檢查動詞時態與單複數：過去的事用過去式（I used），主詞是 he/she 時動詞加 s。',
  pragmatics: '注意讀者是誰：寫給校長或老師要用禮貌語氣，例如 I would like to suggest...，結尾再總結一次立場。',
};
const QUESTIONS = [
  'Should students be allowed to use AI tools such as ChatGPT for their homework? Write a paragraph giving your opinion and at least two reasons.',
  'Describe one time you used technology (an app, a website or a video) to learn something new. What did you learn, and how did it help you?',
  'Your school plans a "phone-free day" every Friday. Write a paragraph to your principal saying whether you agree and why.',
  'Some people say online classes are as good as classroom classes. Compare the two and give your opinion.',
  'Should teachers use AI to grade students\' writing? Give your opinion with reasons and one example.',
];

const rand = (() => { let s = 20261217; return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648); })();
const pick = (list) => list[Math.floor(rand() * list.length)];

async function api(route, token, body) {
  const response = await fetch(route.startsWith('http') ? route : API + route, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(240_000),
  });
  const text = await response.text();
  if (!response.ok) throw Object.assign(Error(`${route}: ${response.status} ${text.slice(0, 300)}`), { status: response.status });
  return text ? JSON.parse(text) : null;
}

async function nkust(messages) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await campusFetch(process.env.NKUST_AI_BASE_URL + '/chat/completions', {
        dispatcher: agent, method: 'POST', signal: AbortSignal.timeout(90_000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.NKUST_AI_API_KEY },
        body: JSON.stringify({ model: process.env.NKUST_AI_MODEL || 'Furen-std', temperature: 0.95, messages }),
      });
      if (!response.ok) throw Error('NKUST ' + response.status);
      const text = (await response.json()).choices?.[0]?.message?.content;
      if (!text) throw Error('NKUST empty reply');
      return text;
    } catch (error) {
      if (attempt >= 4) throw error;
      await new Promise((r) => setTimeout(r, 3000 * attempt));
    }
  }
}

// Keeps only the learner's paragraph: the model sometimes appends notes, word counts or an error list.
function studentText(raw) {
  let text = raw.replace(/\r/g, '').trim();
  text = text.split(/\n\s*(?:\*\*)?(?:Errors?|Mistakes?|Notes?|Word count|Corrections?|Explanation)\b[^\n]*:?/i)[0];
  text = text.replace(/\(\s*\d+\s*words?\s*\)/gi, '').replace(/^["“]|["”]$/g, '').replace(/^\*\*.*\*\*\s*\n/, '');
  return text.split('\n').map((line) => line.trim()).filter(Boolean).join(' ').trim();
}

async function writeAnswer(persona, task, hints, index) {
  const level = Math.max(0, Math.min(LEVELS.length - 1, Math.round(persona.level + persona.growth * index / (QUESTIONS.length - 1) + (rand() - 0.5) * 0.6)));
  const words = [35, 50, 60, 75, 85, 100, 115, 130, 140][level] + Math.round((rand() - 0.5) * 20);
  const tips = hints.length ? `\nBefore writing, the student read these tips from the teacher and tries to follow them, not perfectly:\n${hints.map((h) => '- ' + h).join('\n')}` : '';
  const raw = await nkust([
    { role: 'system', content: 'You role-play a Taiwanese senior high school student writing English in class. Output ONLY the student\'s paragraph. No title, no word count, no notes, no list of errors, no corrections, no explanation.' },
    { role: 'user', content: `Student level: ${LEVELS[level]} (CEFR). Personality: ${persona.trait}.\nTask: ${task}${tips}\nLength: about ${words} words. Write like a real student of this level, not like a textbook. Leave about ${[18, 15, 12, 10, 8, 6, 4, 2, 1][level]} uncorrected mistakes per 100 words inside the text, the kind this student really makes: ${ERRORS[level]}.` },
  ]);
  return studentText(raw);
}

async function setup(db) {
  const accounts = JSON.parse(fs.readFileSync('/run/outwise-bootstrap.json', 'utf8').replace(/^\uFEFF/, '')).accounts;
  const staff = accounts?.[STAFF];
  assert.ok(staff?.password, 'Expected accounts.' + STAFF + ' in /run/outwise-bootstrap.json');
  const login = await api(ACCOUNTS + '/auth/login', null, { account: staff.email, password: staff.password });
  const teacher = await db.teacher.findUnique({ where: { identityId: login.identity.id } });
  assert.ok(teacher, 'The teacher has not been synced to Writing yet');
  const classroom = await db.class.findFirst({ where: { name: CLASS_NAME, deletedAt: null, ...(STAFF === 'teacher' && { teachers: { some: { teacherId: teacher.id } } }) } });
  assert.ok(classroom, CLASS_NAME + ' not found; run reset-unified-accounts.cjs first');

  const secretsFile = '/run/demo-students.json';
  // Same source as reset-unified-accounts.cjs; the old demo-students.json field is the fallback.
  const password = accounts.studentPassword || (fs.existsSync(secretsFile) ? JSON.parse(fs.readFileSync(secretsFile, 'utf8').replace(/^\uFEFF/, '')).writing?.password : null);
  assert.ok(password, 'Missing accounts.studentPassword (or writing.password in demo-students.json)');
  const students = [];
  for (let i = 0; i < COUNT; i++) {
    const studentId = PREFIX + '-' + String(i + 1).padStart(2, '0');
    // Past the built-in names the roster takes whatever name the account center synced.
    const name = PREFIX === 'DEMO' && GIVEN[i] ? SURNAMES[i % SURNAMES.length] + GIVEN[i] : null;
    const student = await db.student.findUnique({ where: { accountKey: studentId }, include: { classes: { where: { classId: classroom.id, removedAt: null } } } });
    assert.ok(student && student.identityId && !student.deletedAt && (name === null || student.name === name), 'Not synced from the account center: ' + studentId);
    assert.ok(student.classes.length, studentId + ' is not in ' + CLASS_NAME);
    students.push(student);
  }

  // reset-unified-accounts.cjs keeps this exam and links it to the new class.
  let exam = await db.exam.findFirst({ where: { title: EXAM_TITLE, deletedAt: null }, include: { examClasses: true } });
  // Writing lets only admins put an existing exam onto another class.
  if (exam && STAFF === 'admin' && !exam.examClasses.some((row) => row.classId === classroom.id)) {
    await fetch(API + `/exams/${exam.id}`, { method: 'PUT', headers: { Authorization: 'Bearer ' + login.accessToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ classIds: [...exam.examClasses.map((row) => row.classId), classroom.id] }) })
      .then((response) => assert.ok(response.ok, 'Could not assign the exam: ' + response.status));
    exam = await db.exam.findFirst({ where: { id: exam.id }, include: { examClasses: true } });
  }
  if (exam) assert.ok(exam.examClasses.some((row) => row.classId === classroom.id), EXAM_TITLE + ' is not assigned to ' + CLASS_NAME + '; run reset-unified-accounts.cjs');
  if (!exam) {
    exam = await api('/exams', login.accessToken, { title: EXAM_TITLE, kind: 'practice', classIds: [classroom.id], timeLimit: 60, maxRuns: 1, startTime: new Date(Date.now() - 60_000).toISOString(), endTime: new Date(Date.now() + 365 * 86400_000).toISOString() });
    for (const [index, content] of QUESTIONS.entries())
      await db.question.create({ data: { examId: exam.id, type: 'paragraph_writing', content, contentHtml: `<p>${content}</p>`, contentJson: { scaffolds: SCAFFOLDS }, orderNum: index + 1, timeLimit: 15, maxPoints: 100 } });
    await api(`/exams/${exam.id}/publish`, login.accessToken, {});
  }
  return { classroom, exam, students, password };
}

// Level 0-8 on the LEVELS scale. Most students grow a little over the set; a few stay flat.
function personaFor(index) {
  const start = [1, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 6, 7][Math.floor(rand() * 16)];
  return { level: start, growth: rand() < 0.15 ? 0 : 0.6 + rand() * 1.4, trait: pick(TRAITS), stopAfter: index === 30 || index === 31 ? 3 : index === 29 ? 0 : 5 };
}

async function runStudent({ student, persona, exam, classroom, password, log }) {
  if (!persona.stopAfter) return log(`${student.studentId} 未開始（示範用）`);
  const done = await (async () => {
    const existing = await globalThis.db.examSession.findFirst({ where: { studentId: student.id, examId: exam.id } });
    return existing && ['submitted', 'graded'].includes(existing.status);
  })();
  if (done) return log(`${student.studentId} 已完成，略過`);
  const auth = await api(ACCOUNTS + '/auth/login', null, { account: student.studentId, password });
  const token = auth.accessToken;
  const started = await api(`/exams/${exam.id}/practice/start`, token, { classId: classroom.id });
  const sessionId = started.session?.id ?? started.sessionId ?? started.id;
  assert.ok(sessionId, 'practice start returned no session id: ' + JSON.stringify(started).slice(0, 200));
  for (let index = 0; index < persona.stopAfter; index++) {
    const state = await api(`/writing/sessions/${sessionId}/activities`, token);
    const item = state.items[index];
    if (item.grade) continue;
    const question = await globalThis.db.question.findUniqueOrThrow({ where: { id: item.questionId } });
    const hints = (item.scaffolds || []).map((s) => (typeof s === 'string' ? s : s.text || s.support || '')).filter(Boolean);
    const answer = await writeAnswer(persona, question.content, hints, index);
    const words = answer.split(/\s+/).filter(Boolean).length;
    await api(`/exams/sessions/${sessionId}/answer`, token, { questionId: item.questionId, content: answer, wordCount: words, timeSpentSeconds: 300 + Math.round(rand() * 600) });
    let result;
    for (let attempt = 1; ; attempt++) {
      try { result = await api(`/writing/sessions/${sessionId}/questions/${item.questionId}/activity`, token, { content: answer }); break; }
      catch (error) { if (error.status === 409) break; if (attempt >= 6) throw error; await new Promise((r) => setTimeout(r, 4000 * attempt)); }
    }
    const graded = result?.items?.[index]?.grade;
    log(`${student.studentId} 活動${index + 1} ${words}字 提示${hints.length} → ${graded ? graded.level + ' ' + graded.rows.map((r) => r.score).join('/') : '已評分'}`);
  }
  if (persona.stopAfter === 5) await api(`/exams/sessions/${sessionId}/submit`, token, {});
}

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = new PrismaClient({ adapter: new PrismaPg(pool) });
  globalThis.db = db;
  try {
    const ctx = await setup(db);
    const jobs = ctx.students.map((student, index) => ({ student, persona: personaFor(index), ...ctx }));
    const queue = LIMIT ? jobs.slice(0, LIMIT) : jobs;
    console.log(`class ${ctx.classroom.id} exam ${ctx.exam.id}: ${queue.length} students, pool ${POOL}`);
    let failed = 0;
    const worker = async () => {
      for (let job; (job = queue.shift());)
        await runStudent({ ...job, log: (line) => console.log(new Date().toISOString().slice(11, 19), line) })
          .catch((error) => { failed++; console.error(job.student.studentId, 'FAILED', error.message); });
    };
    await Promise.all(Array.from({ length: POOL }, worker));
    console.log('done, failed students:', failed);
  } finally { await db.$disconnect(); await pool.end(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
