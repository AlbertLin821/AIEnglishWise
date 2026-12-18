'use strict';

// From the repo root in Git Bash, prefix each Docker command with MSYS_NO_PATHCONV=1.
// docker cp .secrets/demo-students.json aienglishwise-local-speaking-api-1:/run/demo-students.json
// docker cp scripts/demo/seed-speaking-demo.cjs aienglishwise-local-speaking-api-1:/tmp/
// docker exec -e DEMO_LIMIT=1 aienglishwise-local-speaking-api-1 node /tmp/seed-speaking-demo.cjs
// Omit -e DEMO_LIMIT=1 to process the rest of the roster.
// The class and students DEMO-01..DEMO-32 come from the account center (scripts/demo/reset-unified-accounts.cjs);
// this script never creates users or classes. Everyone signs in through the account center.

const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const { PrismaClient } = require('/app/speaking/apps/api/node_modules/@prisma/client');
const { Agent, fetch: campusFetch } = require('/app/server/node_modules/undici');

const API = 'http://localhost:3002/api';
const ACCOUNTS = 'http://accounts-api:3010/api';
const CAMPUS = (process.env.NKUST_AI_BASE_URL || '').replace(/\/+$/, '');
const agent = new Agent({ connect: { timeout: 5000 } });
const TEACHER = 'teacher@aienglishwise.local';
// Another class: DEMO_CLASS=tClass DEMO_PREFIX=TSCHOOL DEMO_COUNT=50 DEMO_STAFF=admin (accounts are PREFIX-01, PREFIX-02, ...).
const CLASS_NAME = process.env.DEMO_CLASS || '模擬一班';
const PREFIX = process.env.DEMO_PREFIX || 'DEMO';
const COUNT = Number(process.env.DEMO_COUNT || 32);
const STAFF = process.env.DEMO_STAFF === 'admin' ? 'admin' : 'teacher';
const SCHOOL = '示範高中（模擬資料）';
const EXAM_NAME = '口說練習：校園生活與選擇（示範）';
const LIMIT = Number(process.env.DEMO_LIMIT || 0);
const POOL = Number(process.env.DEMO_POOL || 3);
const VOICES = ['alloy', 'default', 'echo', 'fable', 'onyx', 'nova', 'shimmer'];
const unsupported = new Set();

const QUESTIONS = [
  ['Group projects', 'Your English teacher asks how to organize the next project. Do you prefer working alone or in a team? Explain why and give an example.'],
  ['A longer lunch break', 'Tell your class representative whether you would like a longer lunch break if it means going home later. Explain how the change would affect you.'],
  ['Phones at school', 'Your principal is considering a phone-free Friday. Tell the principal whether you support the idea. Give a reason and suggest how to handle one difficulty.'],
  ['A club for a new student', 'An exchange student can join either the cooking club or the hiking club. Recommend one to your new classmate and explain what you could do together.'],
  ['The school fair', 'Your classmates are choosing between a used book sale and a snack stand for the school fair. Persuade them to choose one. Give an example and respond to a possible concern.'],
];
const NAMES = [
  '陳冠宇', '林宜庭', '黃承恩', '張詠晴', '李柏翰', '王品妤', '吳宥廷', '劉子晴',
  '蔡彥廷', '楊語彤', '許家豪', '鄭思妤', '謝俊傑', '郭芷安', '洪睿恩', '曾佳穎',
  '邱昱辰', '廖欣妍', '賴宇翔', '周雅筑', '徐晨希', '蘇允浩', '葉采潔', '莊定謙',
  '呂沛涵', '江博宇', '何筱婷', '蕭品睿', '羅若瑜', '高宸瑋', '陳奕安', '林詩涵',
];
const LEVELS = [
  ['pre-A1', 25, 'isolated phrases, missing verbs, Chinese word order, much repetition'],
  ['A1', 33, 'short chunks with frequent missing articles, wrong tense and missing plurals'],
  ['high A1', 41, 'very simple sentences, frequent agreement and preposition errors'],
  ['A2', 51, 'short clauses, repeated words, several tense and article errors'],
  ['high A2', 60, 'basic connectors, some awkward word choices and plural errors'],
  ['B1', 70, 'linked ideas, occasional tense errors and unnatural collocations'],
  ['high B1', 79, 'clear examples with a few preposition and article slips'],
  ['B2', 88, 'varied structures with a minor collocation or agreement slip'],
  ['high B2', 98, 'nuanced comparisons, rare minor slips, natural spoken register'],
];
const START = [3, 5, 2, 4, 6, 3, 1, 5, 4, 7, 0, 3, 5, 4, 2, 6, 3, 4, 5, 7, 3, 1, 4, 5, 2, 4, 6, 3, 5, 4, 2, 6];
const TRAITS = ['shy and direct', 'enthusiastic, sometimes rambles', 'lists ideas', 'tells little stories', 'relies on memorized phrases', 'tries ambitious vocabulary'];
const DETAILS = ['plays badminton', 'takes two buses home', 'helps at a family shop', 'loves drawing comics', 'looks after a little brother', 'plays drums', 'edits short videos', 'runs track'];

function persona(name, i) {
  const number = i + 1;
  const code = PREFIX + '-' + String(number).padStart(2, '0');
  return {
    name, code, email: code.toLowerCase() + '@students.aienglishwise.local',
    start: START[i % START.length], growth: [4, 9, 16, 22, 28].includes(number) ? 0 : 1 + (i % 3) * 0.25,
    trait: TRAITS[i % TRAITS.length] + ', ' + DETAILS[i % DETAILS.length],
    voice: VOICES[i % VOICES.length], count: number === 30 ? 0 : number === 31 || number === 32 ? 3 : 5,
  };
}
// Past the built-in names the roster takes whatever name the account center synced.
const roster = Array.from({ length: COUNT }, (_, i) => persona(PREFIX === 'DEMO' ? NAMES[i] ?? null : null, i));
const totalTasks = roster.reduce((sum, s) => sum + s.count, 0);

// Raw API bodies, Prisma error messages and exceptions from parsing secrets can contain credentials.
class DemoError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}
function check(ok, message) { if (!ok) throw new DemoError(message); }
function describe(error) {
  if (error instanceof DemoError) return error.message;
  const code = /^(P\d{4}|E[A-Z_]+|UND_ERR_[A-Z_]+)$/.test(error.code) ? ' ' + error.code : '';
  return (error.name || 'Error') + code;
}
function credentials(path, key = 'accounts') {
  try { return JSON.parse(fs.readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))[key]; }
  catch { throw new DemoError('Cannot read Speaking credentials from ' + path); }
}

async function api(route, token, body) {
  const form = body instanceof FormData;
  const response = await fetch(route.startsWith('http') ? route : API + route, {
    method: body === undefined ? 'GET' : 'POST', redirect: 'error',
    headers: {
      ...(token && { Authorization: 'Bearer ' + token }),
      ...(body != null && !form && { 'Content-Type': 'application/json' }),
    },
    body: form ? body : body == null ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    const code = /^[A-Z_]{3,60}$/.test(data?.code) ? ' ' + data.code : '';
    throw new DemoError(route + ' HTTP ' + response.status + code, response.status);
  }
  return response.json();
}

async function login(account, password, role) {
  const auth = await api(ACCOUNTS + '/auth/login', null, { account, password });
  check(auth.accessToken && auth.identity?.role === role && auth.identity.account.toLowerCase() === account.toLowerCase(), 'Unexpected login identity');
  return auth;
}

async function studentClient(student, password) {
  const authenticate = () => login(student.code, password, 'STUDENT');
  let auth = await authenticate();
  check(auth.identity.id === student.identityId, 'Student account changed');
  return async (route, body) => {
    for (let n = 0; ; n++) {
      try { return await api(route, auth.accessToken, body); }
      catch (error) {
        if (n >= 3) throw error;
        if (error.status === 401) {
          auth = await authenticate();
          check(auth.identity.id === student.identityId, 'Student account changed');
        } else if (error.status && error.status < 500 && ![408, 429].includes(error.status)) throw error;
        else await sleep(1500 * 2 ** n);
      }
    }
  };
}

async function setup(db) {
  const teacher = credentials('/run/outwise-bootstrap.json')?.[STAFF];
  // Same source as reset-unified-accounts.cjs; the old demo-students.json field is the fallback.
  const password = credentials('/run/outwise-bootstrap.json')?.studentPassword
    ?? (fs.existsSync('/run/demo-students.json') ? credentials('/run/demo-students.json', 'speaking')?.password : undefined);
  check(teacher?.email && (STAFF === 'admin' || teacher.email === TEACHER) && teacher.password, 'Expected accounts.' + STAFF + ' in /run/outwise-bootstrap.json');
  check(typeof password === 'string' && password.length, 'Missing accounts.studentPassword (or speaking.password in /run/demo-students.json)');
  const auth = await login(teacher.email, teacher.password, STAFF === 'admin' ? 'ADMIN' : 'TEACHER');
  const me = await db.user.findUnique({ where: { identityId: auth.identity.id }, select: { id: true } });
  check(me, 'The teacher has not been synced to Speaking yet');
  const teacherId = me.id;
  const { classId, examId, students } = await db.$transaction(async tx => {
    // An admin runs any class; a teacher only their own.
    const where = { name: CLASS_NAME, deletedAt: null, ...(STAFF === 'teacher' && { teacherId }) };
    const classroom = await tx.speakingClass.findFirst({ where });
    check(classroom, CLASS_NAME + ' not found; run reset-unified-accounts.cjs first');
    const classId = classroom.id;
    // Only initialize an unallocated demo class. Never replenish credits spent on earlier runs.
    if (classroom.activityCredits === null) {
      await tx.speakingClass.updateMany({ where: { id: classId, activityCredits: null }, data: { activityCredits: totalTasks } });
    }
    const students = [];
    for (const entry of roster) {
      const { email, name } = entry;
      const user = await tx.user.findUnique({
        where: { email },
        select: { id: true, role: true, deletedAt: true, name: true, identityId: true, memberships: { where: { classId, removedAt: null }, select: { classId: true } } },
      });
      check(user && user.role === 'STUDENT' && !user.deletedAt && user.identityId && (name === null || user.name === name), 'Not synced from the account center: ' + entry.code);
      check(user.memberships.length, entry.code + ' is not in ' + CLASS_NAME);
      students.push({ ...entry, name: user.name, id: user.id, identityId: user.identityId });
    }
    const bank = { name: EXAM_NAME, createdBy: teacherId, classId };
    // An admin may reuse the shared bank paper of this name instead of a class copy.
    let exam = await tx.exam.findFirst({ where: STAFF === 'admin' ? { name: EXAM_NAME, archivedAt: null, OR: [{ classId }, { classId: null }] } : { ...bank, archivedAt: null } });
    // Students start this paper as a class paper, so a shared copy of the demo bank moves onto the class.
    if (exam && !exam.classId) exam = await tx.exam.update({ where: { id: exam.id }, data: { classId } });
    if (!exam) {
      exam = await tx.exam.create({ data: { ...bank, type: 'TOEIC', schoolName: SCHOOL, folderName: '口說練習' } });
      const section = await tx.examSection.create({ data: { examId: exam.id, order: 1, title: 'Express an Opinion' } });
      await tx.task.createMany({ data: QUESTIONS.map(([title, prompt], i) => ({
        examId: exam.id, sectionId: section.id, order: i + 1, questionNo: 'Q' + (i + 1), title, prompt,
        taskType: 'EXPRESS_OPINION', content: { completeness: 'complete' }, timing: { prepareSec: 45, answerSec: 60 },
      })) });
    }
    const tasks = await tx.task.findMany({ where: { examId: exam.id }, orderBy: { order: 'asc' } });
    check(tasks.length === 5 && tasks.every((t, i) => t.taskType === 'EXPRESS_OPINION' && t.prompt === QUESTIONS[i][1]),
      'Existing demo bank has different tasks');
    return { classId, examId: exam.id, students };
  }, { timeout: 30000 });
  const publication = await db.examPublication.findUnique({ where: { classId_examId: { classId, examId } } });
  if (!publication?.active) {
    await api('/teaching/classes/' + classId + '/publications', auth.accessToken,
      { examId, maxRuns: 1, feedbackLocale: 'ZH_TW', active: true });
  }
  return { classId, examId, students, password };
}

async function nkust(route, body, read) {
  for (let n = 0; ; n++) {
    try {
      const response = await campusFetch(CAMPUS + route, {
        dispatcher: agent, method: 'POST', redirect: 'error', signal: AbortSignal.timeout(120000),
        headers: { Authorization: 'Bearer ' + process.env.NKUST_AI_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new DemoError('NKUST ' + route + ' HTTP ' + response.status, response.status);
      }
      return await read(response);
    } catch (error) {
      if (n >= 3 || [400, 401, 403, 404, 422].includes(error.status)) throw error;
      await sleep(2500 * 2 ** n + Math.random() * 1000);
    }
  }
}

async function transcript(student, task, hints, index) {
  const level = Math.min(8, Math.round(student.start + student.growth * index / 4));
  const [cefr, words, mistakes] = LEVELS[level];
  const tips = hints.length ? '\nYou saw these hints before speaking. Try to use them imperfectly, without reading them aloud:\n' + hints.join('\n') : '';
  const messages = [
    { role: 'system', content: 'Role-play a Taiwanese senior high school student speaking English spontaneously. Output ONLY words the student says, in English, in one paragraph. No speaker label, directions, title, translation, explanation, error list or word count.' },
    { role: 'user', content: [
      'Your CEFR level is ' + cefr + '. Your personality and background: ' + student.trait + '.',
      'Answer the listener directly in about ' + words + ' words. Use a concrete detail from everyday life.',
      'Include natural fillers like um or uh and a brief false start or self-correction. Leave other mistakes uncorrected. Speak at your actual level: ' + mistakes + '.',
      'Task: ' + task.prompt + tips,
    ].join('\n') },
  ];
  const input = await nkust('/chat/completions', { model: 'Furen-std', temperature: 0.95, messages }, async response => {
    const raw = (await response.json()).choices?.[0]?.message?.content;
    check(typeof raw === 'string', 'NKUST chat returned no text');
    const answer = raw.trim().replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
      .split(/\n\s*(?:\*\*)?(?:errors?|mistakes?|notes?|word count|corrections?|explanation)\b/i)[0]
      .replace(/^(?:student|answer|transcript)\s*:\s*/i, '').replace(/\([^()]*\)|\[[^\]]*\]/g, '')
      .replace(/[*"“”]/g, '').replace(/\s+/g, ' ').trim();
    check((answer.match(/[a-z]+/gi) || []).length >= 10 && !/[\u3400-\u9fff<>]/.test(answer), 'Invalid NKUST chat response');
    return answer.split(' ').slice(0, Math.min(110, words + 15)).join(' ');
  });
  return { input, cefr };
}

function ffmpeg(input, args) {
  return execFileSync('ffmpeg', ['-nostdin', '-loglevel', 'error', '-protocol_whitelist', 'pipe', ...args, 'pipe:1'],
    { input, maxBuffer: 8 * 1024 * 1024, timeout: 30000, stdio: ['pipe', 'pipe', 'pipe'] });
}

function encode(wav, seconds) {
  check(wav.toString('ascii', 0, 4) === 'RIFF' && wav.toString('ascii', 8, 12) === 'WAVE', 'NKUST TTS did not return WAV');
  const pcm = ffmpeg(wav, ['-f', 'wav', '-i', 'pipe:0', '-t', String(seconds), '-ac', '1', '-ar', '16000', '-f', 's16le']);
  const durationMs = Math.round(pcm.length / 32);
  let peak = 0;
  for (let i = 0; i < pcm.length; i += 2) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)));
  const signalPeak = peak / 32768;
  check(durationMs >= 1000 && signalPeak >= 0.008, 'Silent or short NKUST audio');
  const bytes = ffmpeg(pcm, ['-f', 's16le', '-ar', '16000', '-ac', '1', '-i', 'pipe:0', '-c:a', 'libopus', '-b:a', '48k', '-f', 'webm']);
  return { bytes, durationMs, signalPeak };
}

async function speech(student, input, seconds) {
  // Try each assigned voice on real answers, and remember unsupported voices across workers.
  const fallback = student.start % 2 ? ['default', 'alloy'] : ['alloy', 'default'];
  let last;
  for (const voice of new Set([student.voice, ...fallback, ...VOICES])) {
    if (unsupported.has(voice)) continue;
    try {
      const audio = await nkust('/audio/speech', { model: 'Speaker', input, voice },
        async response => encode(Buffer.from(await response.arrayBuffer()), seconds));
      student.voice = voice;
      return audio;
    } catch (error) {
      if ([401, 403, 429].includes(error.status)) throw error;
      if ([400, 404, 422].includes(error.status)) unsupported.add(voice);
      last = error;
      if (!error.status && !(error instanceof DemoError)) throw error;
    }
  }
  throw last || new DemoError('No available NKUST voice');
}

async function record(client, student, taskId, index) {
  const path = '/exams/tasks/' + taskId;
  const task = await client(path + '?locale=zh-TW');
  const quota = await client('/recording-runs/tasks/' + taskId + '/quota?questionIndex=0&mode=PRACTICE');
  check(quota.remaining > 0, 'No recording quota remaining');
  let state = await client(path + '/scaffolds?questionIndex=0');
  if (state.canPreview && !state.preTest && !state.result) {
    state = await client(path + '/scaffolds/preview?questionIndex=0', null);
  }
  const hint = state.result?.student;
  const hints = [hint?.hint_zh, hint?.hint_en, hint?.cue_en, ...(task.hints || []).map(h => h.text),
    ...(state.scaffolds || []).map(h => typeof h === 'string' ? h : h.text || h.support)].filter(Boolean);
  const { input, cefr } = await transcript(student, task, hints, index);
  const { bytes, durationMs, signalPeak } = await speech(student, input, task.timing.answerSec);

  // Each practice activity belongs to one task. Reserve only after TTS so the lease stays valid.
  const run = await client('/recording-runs', {
    id: randomUUID(), taskId, questionIndex: 0, mode: 'PRACTICE', practiceActivityId: randomUUID(), notes: '',
  });
  const runPath = '/recording-runs/' + run.id;
  await client(runPath + '/events', { id: randomUUID(), kind: 'START' });
  await sleep(durationMs);
  await client(runPath + '/events', { id: randomUUID(), kind: 'STOP', durationMs, signalPeak });
  const stopped = await client(runPath);
  check(stopped.status === 'STOPPED' && stopped.durationMs === durationMs && stopped.attemptId, 'Recording stop not confirmed');
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: 'audio/webm' }), 'answer.webm');
  form.append('durationMs', String(durationMs));
  form.append('runId', run.id);
  const uploaded = await client('/recordings/attempts/' + stopped.attemptId, form);
  const received = await client(runPath);
  check(received.status === 'RECEIVED' && received.recording?.id === uploaded.id, 'Upload not confirmed');
  return {
    attemptId: stopped.attemptId, recordingId: uploaded.id,
    label: [cefr, student.voice, (durationMs / 1000).toFixed(1) + 's', 'hints=' + hints.length].join(' '),
  };
}

const invalidAudio = ['NO_VALID_ANSWER', 'TOO_SHORT', 'BLANK'];

async function submitAndWait(client, { recordingId, attemptId }) {
  const path = '/recordings/' + recordingId;
  const deadline = Date.now() + 15 * 60000;
  const requestId = randomUUID();
  let failures = 0;
  while (Date.now() < deadline) {
    const recording = await client(path);
    if (recording.transcript) check(recording.transcript.provider === 'nkust', 'Unexpected ASR provider');
    if (recording.status === 'FAILED') {
      if (invalidAudio.includes(recording.error)) throw new DemoError(recording.error);
      check(recording.error === 'AI_UNAVAILABLE', 'Recording failed, check Speaking credits and worker logs');
      // BullMQ backs off on its own. Recheck before manually retrying a persistently failed job.
      await sleep(Math.min(120000, 15000 * 2 ** failures));
      if ((await client(path)).status === 'FAILED') {
        check(failures++ < 3, 'Speaking worker still reports AI_UNAVAILABLE');
        try { await client(path + '/retry', null); }
        catch (error) {
          if (error.status !== 400 || (await client(path)).status === 'FAILED') throw error;
        }
      }
    } else if (recording.status === 'TRANSCRIBED' && !recording.scoreRequested && recording.transcript?.text?.trim()) {
      check(recording.canRequestScore, 'Practice score request unavailable');
      await client(path + '/score', { requestId, transcriptConfirmed: true });
    } else if (recording.scoreRequested) {
      // Recording.status ends at TRANSCRIBED. SCORED is an Attempt status.
      const attempt = await client('/attempts/' + attemptId);
      if (attempt.status === 'SCORED') {
        check(attempt.score?.details?.provider === 'nkust' && attempt.score.details.speakWise?.kind === 5, 'Unexpected scoring provider or rubric');
        return attempt.score.details.speakWise.status;
      }
    }
    await sleep(3000);
  }
  throw new DemoError('Timed out waiting for ASR or scoring on ' + recordingId);
}

async function runStudent(db, ctx, student, stats) {
  if (!student.count) {
    console.log(student.code, 'intentionally not started');
    return;
  }
  const attempts = await db.attempt.findMany({
    where: { userId: student.id, classId: ctx.classId, mode: 'PRACTICE', task: { examId: ctx.examId }, questionIndex: 0 },
    orderBy: { startedAt: 'desc' },
    select: {
      id: true, taskId: true, status: true, task: { select: { order: true } },
      recordings: { where: { objectKey: { not: 'pending' } }, select: { id: true, error: true } },
    },
  });
  const done = new Set(attempts.filter(a => a.status === 'SCORED' && a.task.order <= student.count).map(a => a.taskId));
  stats.skipped += done.size;
  if (done.size === student.count) {
    console.log(student.code, 'already complete, skipped');
    return;
  }
  const client = await studentClient(student, ctx.password);
  const exam = (await client('/exams')).find(row => row.id === ctx.examId && row.classId === ctx.classId);
  const tasks = exam?.sections.flatMap(section => section.tasks);
  check(tasks?.length === 5 && tasks.every(t => t.taskType === 'EXPRESS_OPINION'), 'Practice bank unavailable');
  for (const [index, task] of tasks.slice(0, student.count).entries()) {
    if (done.has(task.id)) continue;
    const previous = attempts.find(a => a.taskId === task.id && a.recordings.length && !invalidAudio.includes(a.recordings[0].error));
    try {
      const answer = previous
        ? { recordingId: previous.recordings[0].id, attemptId: previous.id, label: 'resumed' }
        : await record(client, student, task.id, index);
      const result = await submitAndWait(client, answer);
      stats.scored++;
      console.log(student.code, 'Q' + (index + 1), answer.label, 'SCORED', result);
    } catch (error) {
      throw new DemoError('Q' + (index + 1) + ' ' + describe(error));
    }
  }
}

async function main() {
  const database = new URL(process.env.DATABASE_URL);
  check(database.hostname === 'postgres' && database.pathname === '/speaking', 'Expected the local Speaking database');
  check(!process.env.OPENAI_API_KEY && !process.env.GEMINI_API_KEY, 'Start the stack with deploy/local/nkust-only.yaml');
  check(process.env.NKUST_AI_API_KEY?.trim() && CAMPUS === 'https://www.iai.nkust.edu.tw/aihub/v1', 'Expected NKUST campus credentials and base URL');
  check(Number.isInteger(LIMIT) && LIMIT >= 0 && LIMIT <= roster.length, 'DEMO_LIMIT must be 0 through the roster size');
  check(Number.isInteger(POOL) && POOL >= 1 && POOL <= 6, 'DEMO_POOL must be 1 through 6');

  const db = new PrismaClient();
  try {
    const ctx = await setup(db);
    const selected = ctx.students.slice(0, LIMIT || ctx.students.length);
    const queue = [...selected];
    const stats = { scored: 0, skipped: 0, failed: 0 };
    const target = selected.reduce((sum, student) => sum + student.count, 0);
    console.log('class', ctx.classId, 'bank', ctx.examId, 'students', selected.length, 'target', target, 'workers', POOL);
    async function worker() {
      for (let student; (student = queue.shift());) {
        try { await runStudent(db, ctx, student, stats); }
        catch (error) {
          stats.failed++;
          console.error(student.code, 'FAILED', describe(error));
        }
      }
    }
    await Promise.all(Array.from({ length: POOL }, worker));

    // Students see only coaching for some completed turns. Count the actual saved rubric rows for the teacher.
    const results = await db.score.findMany({
      where: { attempt: { userId: { in: selected.map(s => s.id) }, classId: ctx.classId, task: { examId: ctx.examId }, mode: 'PRACTICE', status: 'SCORED' } },
      select: { dimensions: true, overall: true, promptVersion: true },
    });
    const graded = results.filter(r => r.promptVersion === 'speakwise-v3' && r.overall != null &&
      ['A', 'B', 'C', 'D'].every(axis => Number.isInteger(r.dimensions?.[axis]))).length;
    console.log('Summary: target=' + target, 'newlyScored=' + stats.scored, 'skipped=' + stats.skipped,
      'SCORED=' + results.length, 'A-D=' + graded, 'withoutNumericGrade=' + (results.length - graded), 'failedStudents=' + stats.failed);
    if (stats.failed || stats.scored + stats.skipped !== target) process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}

main().catch(error => {
  console.error('Speaking demo failed:', describe(error));
  process.exitCode = 1;
}).finally(() => agent.close());
