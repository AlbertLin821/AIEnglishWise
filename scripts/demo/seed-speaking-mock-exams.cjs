// 本機 Docker 專用：替「模擬一班」建立三份口說模擬卷（多益、新托福、雅思）。
// 班級與 50 位學生（DEMO-01 到 DEMO-50）由帳號中心建立並同步過來（scripts/demo/reset-unified-accounts.cjs），這裡只檢查不建立。
// 題目音檔透過 API 的 POST /task-assets/exam/:id/tts 由 Fish Audio 產生（美式／英式 × 女聲／男聲）。
// 可以重跑：已存在的考卷與音檔會跳過。
const fs = require('node:fs');
const { PrismaClient } = require('/app/speaking/apps/api/node_modules/@prisma/client');

const API = 'http://localhost:3002/api';
const ACCOUNTS = 'http://accounts-api:3010/api';
const CLASS_NAME = '模擬一班';
const TEACHER = 'teacher@aienglishwise.local';
const SCHOOL = '示範高中（模擬資料）';
const FOLDER = '口說模擬考';
const TARGET_MEMBERS = 50;
const MAX_RUNS = 3;
const NEW_NAMES = ['張書瑋', '陳品潔', '黃柏睿', '李沛珊', '王昱翔', '林芷瑄', '吳承翰', '劉芸萱', '蔡宗翰',
  '楊子晴', '許睿哲', '鄭雅雯', '謝承佑', '郭芯妤', '洪子翔', '曾若晴', '邱柏宇', '廖子涵'];

const q = (no, text, answerSec) => ({ no, text: Array.isArray(text) ? text.join(' ') : text, answerSec });
const EXAMS = [
  {
    name: '多益口說模擬卷：社區活動中心', type: 'TOEIC',
    tasks: [
      { taskType: 'READ_ALOUD', subtitle: 'Read a Text Aloud', questionNo: 'Q1–Q2', title: '多益口說 朗讀', voice: 'us-female',
        chunks: ['Welcome to the Riverside Community Center.', 'Our spring classes include cooking, photography, and basic computer skills.',
          'Registration is open online and at the front desk until March fifteenth.', 'All classes are free for residents over sixty-five.'],
        timing: { answerSec: 45, prepareSec: 45 } },
      { taskType: 'DESCRIBE_PICTURE', subtitle: 'Describe a Picture', questionNo: 'Q3–Q4', title: '多益口說 照片描述', voice: 'uk-male',
        audio: [['Describe the picture in as much detail as possible.']],
        content: { imageAlt: 'An illustrated community workshop', imageUrl: '/speaking/assets/community-workshop.svg' },
        timing: { answerSec: 30, prepareSec: 45 } },
      { taskType: 'RESPOND_QUESTIONS', subtitle: 'Respond to Questions', questionNo: 'Q5–Q7', title: '多益口說 回答問題', voice: 'us-male',
        audio: [['How often do you go out on weekends, and who do you usually go with?'], ['What was the last activity you did on a weekend?'],
          ['Would you rather spend a weekend outdoors or at home?', 'Explain your reasons.']],
        content: { topic: 'Weekend activities' }, answerSecs: [15, 15, 30], qno: ['Q5', 'Q6', 'Q7'],
        timing: { answerSec: 15, bufferSec: 3, questionPlayCount: 1 } },
      { taskType: 'RESPOND_USING_INFORMATION', subtitle: 'Respond Using Information', questionNo: 'Q8–Q10', title: '多益口說 依據資料回答', voice: 'uk-female',
        audio: [['What time does the healthy cooking workshop start, and where is it?'], ['I heard the photography workshop is in the afternoon.', 'Is that right?'],
          ['Could you tell me about all the workshops in the morning?']],
        content: { material: { type: 'table', title: 'Riverside Community Center: Saturday Workshops', columns: ['Time', 'Workshop', 'Room'],
          rows: [['09:00', 'Registration', 'Main Hall'], ['09:30', 'Healthy Cooking', 'Kitchen 2'], ['11:00', 'Smartphone Photography', 'Room 105'], ['13:30', 'Basic Computer Skills', 'Computer Lab']] } },
        answerSecs: [15, 15, 30], qno: ['Q8', 'Q9', 'Q10'],
        timing: { answerSec: 15, bufferSec: 3, materialReadSec: 45, questionPlayCount: 1 } },
      { taskType: 'EXPRESS_OPINION', subtitle: 'Express an Opinion', questionNo: 'Q11', title: '多益口說 表達意見', voice: 'us-female',
        audio: [['Some people think high school students should do volunteer work in their community.', 'Do you agree or disagree?', 'Give specific reasons and examples.']],
        timing: { answerSec: 60, prepareSec: 45 } },
    ],
  },
  {
    name: '新托福口說模擬卷：圖書館與科技生活', type: 'TOEFL',
    tasks: [
      { taskType: 'LISTEN_AND_REPEAT', subtitle: 'Listen and Repeat', title: '新托福口說 聽後複誦', voice: 'us-female', prompt: 'Library tour',
        sentences: [['Welcome to the university library.', 8], ['The front desk is right by the entrance.', 10], ['You can borrow up to ten books at a time.', 10],
          ['The quiet study area is on the second floor.', 12], ['Group study rooms must be reserved online.', 12],
          ['Please return your books before the due date to avoid a fine.', 14], ['If you need help finding a book, ask any librarian at the front desk.', 16]],
        content: { topic: 'Library tour', map: { type: 'campus-map', landmarks: ['Front Desk', 'Quiet Study Area', 'Computer Room', 'Group Study Rooms'] },
          instruction: '聽一個與圖書館導覽（Library tour）相關的句子，提示音後，請立刻用英文完整複誦，你只會聽到一次。' },
        timing: { answerSec: 12, questionPlayCount: 1 } },
      { taskType: 'TAKE_INTERVIEW', subtitle: 'Take an Interview', title: '新托福口說 訪談回答', voice: 'us-male',
        audio: [['How do you usually use your phone during a typical day?'], ['Tell me about a time technology helped you solve a problem.'],
          ['Do you think students should be allowed to use phones in class?', 'Why or why not?'], ['How might technology change the way people study in the future?']],
        content: { topic: 'Interview: Technology and daily life' }, answerSecs: [45, 45, 45, 45], qno: [1, 2, 3, 4],
        timing: { answerSec: 45, questionPlayCount: 1 } },
    ],
  },
  {
    name: '雅思口說模擬卷：家鄉與旅行', type: 'IELTS',
    tasks: [
      { taskType: 'IELTS_PART_1', subtitle: 'Part 1 · Introduction and Interview', title: '雅思口說 日常訪談', voice: 'uk-female',
        audio: [['Where is your hometown, and what is it known for?'], ['How do you usually travel around your city?'],
          ['Do you prefer travelling alone or with friends?'], ['Would you like to live in another country in the future?', 'Why?']],
        content: { topic: 'Hometown and travel' }, answerSecs: [30, 30, 30, 30], qno: [1, 2, 3, 4], timing: { partTotalSec: 300 } },
      { taskType: 'IELTS_PART_2', subtitle: 'Part 2 · Long Turn', title: '雅思口說 長篇口說', voice: 'uk-male',
        audio: [['Describe a memorable trip you have taken.']],
        content: { card: { title: 'Describe a memorable trip you have taken.', bullets: ['Where you went', 'Who you went with', 'What you did there', 'And explain why it was memorable'] }, notesEnabled: true },
        timing: { answerSec: 120, prepareSec: 60 } },
      { taskType: 'IELTS_PART_3', subtitle: 'Part 3 · Discussion', title: '雅思口說 深入討論', voice: 'uk-female',
        audio: [['How has tourism changed the place where you live?', 'Why?']],
        content: { topic: 'Tourism and society', extends: 'Part 2 主題', question: 'How has tourism changed the place where you live? Why?',
          followUp: 'Do you think tourism does more good than harm for local communities?' },
        timing: { partTotalSec: 300 } },
    ],
  },
];

class DemoError extends Error {}
const check = (ok, message) => { if (!ok) throw new DemoError(message); };
function credentials(path) { return JSON.parse(fs.readFileSync(path, 'utf8').replace(/^﻿/, '')).accounts; }
async function api(route, token, body, attempts = 4) {
  for (let n = 0; ; n++) {
    const response = await fetch(route.startsWith('http') ? route : API + route, {
      method: body === undefined ? 'GET' : 'POST', redirect: 'error', signal: AbortSignal.timeout(180000),
      headers: { ...(token && { Authorization: 'Bearer ' + token }), ...(body !== undefined && { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.ok) return response.json();
    const data = await response.json().catch(() => null);
    if (n + 1 < attempts && [429, 502, 503].includes(response.status)) { await new Promise(r => setTimeout(r, 3000 * 2 ** n)); continue; }
    throw new DemoError(`${route} ${response.status} ${JSON.stringify(data)}`);
  }
}

/** 把題目定義轉成 Task.content（不含音檔）與 audio 規格。 */
function shape(task) {
  if (task.taskType === 'READ_ALOUD') {
    return { prompt: task.chunks[0], audio: [task.chunks], content: { text: task.chunks.join(' / '), chunks: task.chunks, chunkSeparator: '/', completeness: 'complete' } };
  }
  if (task.taskType === 'LISTEN_AND_REPEAT') {
    return { prompt: task.prompt, audio: task.sentences.map(([text]) => [text]), content: { ...task.content, completeness: 'complete', totalSentences: task.sentences.length,
      sentences: task.sentences.map(([text, answerSec], i) => ({ index: i + 1, text, answerSec })) } };
  }
  const content = { ...task.content, completeness: 'complete' };
  if (task.answerSecs) content.questions = task.audio.map((parts, i) => q(task.qno[i], parts, task.answerSecs[i]));
  const prompt = task.content?.card?.title ?? task.content?.question ?? (task.taskType === 'DESCRIBE_PICTURE' || task.taskType === 'EXPRESS_OPINION' ? task.audio[0].join(' ') : content.questions[0].text);
  return { prompt, audio: task.audio, content };
}

async function speak(token, examId, text, voice, name) {
  const asset = await api(`/task-assets/exam/${examId}/tts`, token, { text, voice, name });
  check(asset.kind === 'audio' && asset.url, 'TTS did not return an audio asset');
  return asset.url;
}

async function buildAudio(token, examId, task, audio) {
  const result = [];
  for (const [index, parts] of audio.entries()) {
    const label = `${task.title} ${index + 1}`;
    const segments = [];
    for (const [i, text] of parts.entries()) segments.push({ text, url: await speak(token, examId, text, task.voice, parts.length > 1 ? `${label}-${i + 1}` : label) });
    const url = parts.length > 1 ? await speak(token, examId, parts.join(' '), task.voice, label) : segments[0].url;
    result.push({ index, url, segments });
    process.stdout.write('.');
  }
  return result;
}

async function main() {
  const database = new URL(process.env.DATABASE_URL);
  check(database.hostname === 'postgres' && database.pathname === '/speaking', 'Expected the local Speaking database');
  const teacher = credentials('/run/outwise-bootstrap.json')?.teacher;
  check(teacher?.email === TEACHER && teacher.password, 'Expected accounts.teacher in /run/outwise-bootstrap.json');
  // 登入走帳號中心；口說 API 直接接受帳號中心的 access token。
  const auth = await api(ACCOUNTS + '/auth/login', null, { account: TEACHER, password: teacher.password });
  const token = auth.accessToken;
  const status = await api('/task-assets/tts/status', token);
  check(status.enabled, 'Fish Audio is not configured in the Speaking API');

  const db = new PrismaClient();
  try {
    const me = await db.user.findUnique({ where: { identityId: auth.identity.id }, select: { id: true } });
    check(me, `${TEACHER} has not been synced to Speaking yet`);
    const classroom = await db.speakingClass.findFirst({ where: { name: CLASS_NAME, teacherId: me.id, deletedAt: null } });
    check(classroom, `Class ${CLASS_NAME} not found for ${TEACHER}`);

    // 學生由帳號中心同步：只檢查人數與 DEMO-33..50 的名字，不在這裡建立帳號。
    const members = await db.classMember.findMany({ where: { classId: classroom.id, removedAt: null }, select: { user: { select: { email: true, name: true } } } });
    check(members.length === TARGET_MEMBERS, `${CLASS_NAME} has ${members.length} students, expected ${TARGET_MEMBERS}; run reset-unified-accounts.cjs first`);
    const byEmail = new Map(members.map(m => [m.user.email, m.user.name]));
    NEW_NAMES.forEach((name, i) => {
      const email = `demo-${33 + i}@students.aienglishwise.local`;
      check(byEmail.get(email) === name, `Unexpected name for ${email}`);
    });
    console.log('students: active', members.length, '(from the account center)');

    for (const spec of EXAMS) {
      let exam = await db.exam.findFirst({ where: { name: spec.name, classId: classroom.id, archivedAt: null } });
      if (!exam) {
        exam = await db.exam.create({ data: { name: spec.name, type: spec.type, classId: classroom.id, createdBy: me.id, schoolName: SCHOOL, folderName: FOLDER } });
        for (const [i, task] of spec.tasks.entries()) {
          const section = await db.examSection.create({ data: { examId: exam.id, order: i + 1, title: task.subtitle } });
          const { prompt, content } = shape(task);
          await db.task.create({ data: { examId: exam.id, sectionId: section.id, order: i + 1, questionNo: task.questionNo ?? null, title: task.title,
            subtitle: task.subtitle, prompt, taskType: task.taskType, content, timing: task.timing, difficulty: 1 } });
        }
      }
      const tasks = await db.task.findMany({ where: { examId: exam.id }, orderBy: { order: 'asc' } });
      check(tasks.length === spec.tasks.length, `${spec.name} has unexpected tasks`);
      process.stdout.write(spec.name + ' ');
      for (const [i, row] of tasks.entries()) {
        if (Array.isArray(row.content?.audio) && row.content.audio.length) continue;
        const audio = await buildAudio(token, exam.id, spec.tasks[i], shape(spec.tasks[i]).audio);
        await db.task.update({ where: { id: row.id }, data: { content: { ...row.content, audio } } });
      }
      const publication = await db.examPublication.findUnique({ where: { classId_examId: { classId: classroom.id, examId: exam.id } } });
      if (!publication?.active) await api(`/teaching/classes/${classroom.id}/publications`, token, { examId: exam.id, maxRuns: MAX_RUNS, feedbackLocale: 'ZH_TW', active: true });
      console.log(' published', exam.id);
    }
    const assets = await db.taskAsset.count({ where: { exam: { classId: classroom.id, folderName: FOLDER }, archivedAt: null } });
    console.log('Summary: class', classroom.id, 'credits', (await db.speakingClass.findUnique({ where: { id: classroom.id } })).activityCredits, 'audio assets', assets);
  } finally { await db.$disconnect(); }
}
main().catch(error => { console.error('Mock exam seed failed:', error.message); process.exitCode = 1; });
