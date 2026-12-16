import { PrismaClient, Prisma } from '@prisma/client';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { speakingExamName, TASK_TYPE_LABEL_ZH, taskUnits, type ExamType } from '@speakingwise/shared';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// 題庫包含介面稿題目及自行編寫的練習素材，不是官方試題。

const DEMO_USER = {
  email: 'student@speakingwise.ai',
  password: 'speakingwise2026',
  name: 'Demo Student',
  locale: 'ZH_TW' as const,
};

async function upsertExam(type: ExamType, previousName: string) {
  const name = speakingExamName(type, 'en');
  const subtitle = speakingExamName(type, 'zh-TW');
  const existing = await prisma.exam.findFirst({ where: { type, name: { in: [name, previousName] }, classId: null } });
  if (existing) return existing;
  return prisma.exam.create({ data: { type, name, subtitle } });
}

async function upsertSection(examId: string, order: number, title: string) {
  const existing = await prisma.examSection.findUnique({
    where: { examId_order: { examId, order } },
  });
  if (existing) return existing;
  return prisma.examSection.create({ data: { examId, order, title } });
}

type TaskInput = {
  examId: string;
  sectionId?: string;
  taskType:
    | 'READ_ALOUD'
    | 'DESCRIBE_PICTURE'
    | 'RESPOND_QUESTIONS'
    | 'RESPOND_USING_INFORMATION'
    | 'EXPRESS_OPINION'
    | 'LISTEN_AND_REPEAT'
    | 'TAKE_INTERVIEW'
    | 'IELTS_PART_1'
    | 'IELTS_PART_2'
    | 'IELTS_PART_3';
  order: number;
  questionNo?: string;
  title: string;
  prompt: string;
  subtitle?: string;
  content: Record<string, unknown>;
  timing: Record<string, unknown>;
  assets?: Record<string, unknown>;
};

async function upsertTask(input: TaskInput) {
  const existing = await prisma.task.findUnique({
    where: {
      examId_taskType_order: {
        examId: input.examId,
        taskType: input.taskType,
        order: input.order,
      },
    },
  });

  const data = {
    sectionId: input.sectionId ?? null,
    questionNo: input.questionNo ?? null,
    title: input.title,
    prompt: input.prompt,
    subtitle: input.subtitle ?? null,
    content: input.content,
    timing: input.timing,
    assets: input.assets ?? undefined,
    difficulty: 1,
    isOfficial: false,
  };

  if (existing) {
    return prisma.task.update({ where: { id: existing.id }, data });
  }

  return prisma.task.create({
    data: {
      ...data,
      examId: input.examId,
      taskType: input.taskType,
      order: input.order,
    },
  });
}

async function upsertHint(taskId: string, level: number, locale: 'ZH_TW' | 'EN', text: string) {
  return prisma.hint.upsert({
    where: { taskId_level_locale: { taskId, level, locale } },
    create: { taskId, level, locale, text, source: 'curated' },
    update: { text },
  });
}

async function main() {
  if (process.env.SKIP_DEMO_STUDENT !== '1') {
    const passwordHash = await bcrypt.hash(DEMO_USER.password, 10);

    await prisma.user.upsert({
      where: { email: DEMO_USER.email },
      create: {
        email: DEMO_USER.email,
        name: DEMO_USER.name,
        locale: DEMO_USER.locale,
        passwordHash,
      },
      update: { name: DEMO_USER.name },
    });
  }

  // ── TOEIC ────────────────────────────────────────────
  const toeic = await upsertExam('TOEIC', 'TOEIC Speaking');

  const toeicRead = await upsertSection(toeic.id, 1, 'Read a Text Aloud');
  const toeicPhoto = await upsertSection(toeic.id, 2, 'Describe a Picture');
  const toeicQuestions = await upsertSection(toeic.id, 3, 'Respond to Questions');
  const toeicInformation = await upsertSection(toeic.id, 4, 'Respond Using Information');
  const toeicOpinion = await upsertSection(toeic.id, 5, 'Express an Opinion');

  const readAloud = await upsertTask({
    examId: toeic.id,
    sectionId: toeicRead.id,
    taskType: 'READ_ALOUD',
    order: 1,
    questionNo: 'Q1–Q2',
    title: TASK_TYPE_LABEL_ZH.READ_ALOUD,
    prompt: 'Welcome to Harbor Conference Center.',
    subtitle: 'Read a Text Aloud',
    content: {
      text: 'Welcome to Harbor Conference Center. / Registration begins at nine in the main lobby. / Please have your confirmation email ready.',
      chunks: [
        'Welcome to Harbor Conference Center.',
        'Registration begins at nine in the main lobby.',
        'Please have your confirmation email ready.',
      ],
      chunkSeparator: '/',
      completeness: 'complete',
    },
    timing: { prepareSec: 45, answerSec: 45 },
  });

  await upsertHint(readAloud.id, 1, 'ZH_TW', '依標點停頓，注意關鍵詞重音。');
  await upsertHint(readAloud.id, 1, 'EN', 'Pause at the punctuation and stress the key words.');

  const describePicture = await upsertTask({
    examId: toeic.id,
    sectionId: toeicPhoto.id,
    taskType: 'DESCRIBE_PICTURE',
    order: 1,
    questionNo: 'Q3–Q4',
    title: TASK_TYPE_LABEL_ZH.DESCRIBE_PICTURE,
    prompt: 'Describe the picture in as much detail as possible.',
    subtitle: 'Describe a Picture',
    content: { completeness: 'complete', imageUrl: '/speaking/assets/community-workshop.svg', imageAlt: 'An illustrated community workshop' },
    timing: { prepareSec: 45, answerSec: 30 },
  });

  await upsertHint(describePicture.id, 1, 'ZH_TW', '先說整體場景，再描述人物動作與位置。');
  await upsertHint(
    describePicture.id,
    1,
    'EN',
    'Start with the overall scene, then the people, their actions and their positions.',
  );

  const respondQuestions = await upsertTask({
    examId: toeic.id,
    sectionId: toeicQuestions.id,
    taskType: 'RESPOND_QUESTIONS',
    order: 1,
    questionNo: 'Q5–Q7',
    title: TASK_TYPE_LABEL_ZH.RESPOND_QUESTIONS,
    prompt: 'How often do you shop online?',
    subtitle: 'Respond to Questions',
    content: {
      topic: 'Shopping habits',
      questions: [
        { no: 'Q5', text: 'How often do you shop online?', answerSec: 15 },
        { no: 'Q6', text: 'What do you usually buy online?', answerSec: 15 },
        { no: 'Q7', text: 'Do you prefer shopping online or in a store? Explain your reasons.', answerSec: 30 },
      ],
      completeness: 'partial',
    },
    timing: { answerSec: 15, questionPlayCount: 1, bufferSec: 3 },
  });

  await upsertHint(respondQuestions.id, 1, 'ZH_TW', '直接回答頻率，再補充簡短細節。');
  await upsertHint(
    respondQuestions.id,
    1,
    'EN',
    'Answer the frequency directly, then add a short detail.',
  );

  const respondInformation = await upsertTask({
    examId: toeic.id,
    sectionId: toeicInformation.id,
    taskType: 'RESPOND_USING_INFORMATION',
    order: 1,
    questionNo: 'Q8–Q10',
    title: TASK_TYPE_LABEL_ZH.RESPOND_USING_INFORMATION,
    prompt: 'What time does the opening talk begin?',
    subtitle: 'Respond Using Information',
    content: {
      material: {
        type: 'table',
        title: 'Workshop Schedule',
        columns: ['Time', 'Activity', 'Location'],
        rows: [
          ['09:00', 'Registration', 'Lobby'],
          ['09:30', 'Opening Talk', 'Room A'],
          ['10:30', 'Team Activity', 'Room B'],
        ],
      },
      questions: [
        { no: 'Q8', text: 'What time does the opening talk begin?', answerSec: 15 },
        { no: 'Q9', text: 'I heard the team activity is in Room A. Is that correct?', answerSec: 15 },
        { no: 'Q10', text: 'Could you tell me about the activities after registration?', answerSec: 30 },
      ],
      completeness: 'partial',
    },
    timing: { materialReadSec: 45, bufferSec: 3, answerSec: 15, questionPlayCount: 1 },
  });

  await upsertHint(respondInformation.id, 1, 'ZH_TW', '先定位活動名稱，再核對開始時間。');
  await upsertHint(
    respondInformation.id,
    1,
    'EN',
    'Locate the activity in the table first, then check its start time.',
  );

  const expressOpinion = await upsertTask({
    examId: toeic.id,
    sectionId: toeicOpinion.id,
    taskType: 'EXPRESS_OPINION',
    order: 1,
    questionNo: 'Q11',
    title: TASK_TYPE_LABEL_ZH.EXPRESS_OPINION,
    prompt: 'Do you prefer working alone or in a team? Explain why.',
    subtitle: 'Express an Opinion',
    content: { completeness: 'complete' },
    timing: { prepareSec: 45, answerSec: 60 },
  });

  await upsertHint(expressOpinion.id, 1, 'ZH_TW', '先表達立場，再補充原因與具體例子。');
  await upsertHint(
    expressOpinion.id,
    1,
    'EN',
    'State your position first, then give a reason and a concrete example.',
  );

  // ── TOEFL ────────────────────────────────────────────
  const toefl = await upsertExam('TOEFL', 'TOEFL iBT Speaking');

  const toeflRepeat = await upsertSection(toefl.id, 1, 'Listen and Repeat');
  const toeflInterview = await upsertSection(toefl.id, 2, 'Take an Interview');

  const listenAndRepeat = await upsertTask({
    examId: toefl.id,
    sectionId: toeflRepeat.id,
    taskType: 'LISTEN_AND_REPEAT',
    order: 1,
    title: TASK_TYPE_LABEL_ZH.LISTEN_AND_REPEAT,
    prompt: 'Campus tour',
    subtitle: 'Listen and Repeat',
    content: {
      topic: 'Campus tour',
      instruction:
        '聽一個與校園導覽（Campus tour）相關的句子，提示音後，請立刻用英文完整複誦，你只會聽到一次。',
      map: {
        type: 'campus-map',
        landmarks: ['Library', 'Student Center', 'Lecture Hall', 'Cafeteria'],
      },
      sentences: [
        { index: 1, text: 'Welcome to our campus.', answerSec: 8 },
        { index: 2, text: 'The main entrance is on your left.', answerSec: 10 },
        { index: 3, text: 'The library is next to the student center.', answerSec: 12 },
        { index: 4, text: 'Students can borrow books with their university cards.', answerSec: 12 },
        { index: 5, text: 'The cafeteria serves breakfast and lunch on weekdays.', answerSec: 12 },
        { index: 6, text: 'Please keep your belongings with you during the tour.', answerSec: 14 },
        { index: 7, text: 'If you need assistance, the information desk is opposite the lecture hall.', answerSec: 16 },
      ],
      totalSentences: 7,
      completeness: 'partial',
    },
    timing: { answerSec: 12, questionPlayCount: 1 },
  });

  await upsertHint(listenAndRepeat.id, 1, 'ZH_TW', '以意群重聽，注意位置資訊與句尾。');
  await upsertHint(
    listenAndRepeat.id,
    1,
    'EN',
    'Listen again by phrase groups and watch the location words and the end of the sentence.',
  );

  const takeInterview = await upsertTask({
    examId: toefl.id,
    sectionId: toeflInterview.id,
    taskType: 'TAKE_INTERVIEW',
    order: 1,
    title: TASK_TYPE_LABEL_ZH.TAKE_INTERVIEW,
    prompt: 'What skill would you like to improve, and why?',
    subtitle: 'Take an Interview',
    content: {
      topic: 'Interview: Learning a new skill',
      questions: [
        { no: 1, text: 'What skill would you like to improve, and why?', answerSec: 45 },
        { no: 2, text: 'Tell me about a time you learned something difficult.', answerSec: 45 },
        { no: 3, text: 'Is it better to learn a new skill alone or with other people? Why?', answerSec: 45 },
        { no: 4, text: 'How could schools help students learn practical skills?', answerSec: 45 },
      ],
      completeness: 'partial',
    },
    timing: { answerSec: 45, questionPlayCount: 1 },
  });

  await upsertHint(takeInterview.id, 1, 'ZH_TW', '選一項技能，說明原因並補充實際情境。');
  await upsertHint(
    takeInterview.id,
    1,
    'EN',
    'Pick one skill, explain why, and add a real situation you ran into.',
  );

  // ── IELTS ────────────────────────────────────────────
  const ielts = await upsertExam('IELTS', 'IELTS Speaking');

  const ieltsPart1 = await upsertSection(ielts.id, 1, 'Part 1 · Introduction and Interview');
  const ieltsPart2 = await upsertSection(ielts.id, 2, 'Part 2 · Long Turn');
  const ieltsPart3 = await upsertSection(ielts.id, 3, 'Part 3 · Discussion');

  const part1 = await upsertTask({
    examId: ielts.id,
    sectionId: ieltsPart1.id,
    taskType: 'IELTS_PART_1',
    order: 1,
    title: TASK_TYPE_LABEL_ZH.IELTS_PART_1,
    prompt: 'Do you work or are you a student?',
    subtitle: 'Part 1 · Introduction and Interview',
    content: {
      topic: 'Work and studies',
      questions: [
        { no: 1, text: 'Where do you live, and what do you like about the area?', answerSec: 30 },
        { no: 2, text: 'Do you work or are you a student?', answerSec: 30 },
        { no: 3, text: 'What do you enjoy doing in your free time?', answerSec: 30 },
        { no: 4, text: 'Would you like to change your daily routine? Why?', answerSec: 30 },
      ],
      completeness: 'partial',
    },
    timing: { partTotalSec: 300 },
  });

  await upsertHint(part1.id, 1, 'ZH_TW', '直接回答身分，再補充系所或日常安排。');
  await upsertHint(
    part1.id,
    1,
    'EN',
    'Answer the identity directly, then add your department or daily routine.',
  );

  const part2 = await upsertTask({
    examId: ielts.id,
    sectionId: ieltsPart2.id,
    taskType: 'IELTS_PART_2',
    order: 1,
    title: TASK_TYPE_LABEL_ZH.IELTS_PART_2,
    prompt: 'Describe a skill you would like to learn.',
    subtitle: 'Part 2 · Long Turn',
    content: {
      card: {
        title: 'Describe a skill you would like to learn.',
        bullets: ['What the skill is', 'How you would learn it', 'Why it interests you'],
      },
      notesEnabled: true,
      completeness: 'complete',
    },
    timing: { prepareSec: 60, answerSec: 120 },
  });

  await upsertHint(part2.id, 1, 'ZH_TW', '選定技能，依題卡組織內容，再補充原因與例子。');
  await upsertHint(
    part2.id,
    1,
    'EN',
    'Choose a skill, follow the card order, then add a reason and an example.',
  );

  const part3 = await upsertTask({
    examId: ielts.id,
    sectionId: ieltsPart3.id,
    taskType: 'IELTS_PART_3',
    order: 1,
    title: TASK_TYPE_LABEL_ZH.IELTS_PART_3,
    prompt: 'Should schools teach more practical skills? Why?',
    subtitle: 'Part 3 · Discussion',
    content: {
      topic: 'Learning and society',
      extends: 'Part 2 主題',
      question: 'Should schools teach more practical skills? Why?',
      followUp: 'How might this change in the future?',
      completeness: 'complete',
    },
    timing: { partTotalSec: 300 },
  });

  await upsertHint(part3.id, 1, 'ZH_TW', '表達觀點，解釋原因，加入比較或社會層面的例子。');
  await upsertHint(
    part3.id,
    1,
    'EN',
    'Give your view, explain why, then add a comparison or a social example.',
  );

  const seededTasks = await prisma.task.findMany({ where: { id: { in: [readAloud.id, describePicture.id, respondQuestions.id, respondInformation.id, expressOpinion.id, listenAndRepeat.id, takeInterview.id, part1.id, part2.id, part3.id] } } });
  for (const task of seededTasks) {
    const content = task.content as Record<string, unknown>;
    const manifestPath = fileURLToPath(new URL('../../web/public/assets/audio/manifest.json', import.meta.url));
    const audioManifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};
    const complete = { ...content, completeness: 'complete' };
    const audio = taskUnits({ ...task, content: complete }).flatMap((unit) => audioManifest[unit.prompt] ? [{ ...audioManifest[unit.prompt], index: unit.index }] : []);
    await prisma.task.update({ where: { id: task.id }, data: { content: { ...complete, audio } as Prisma.InputJsonValue } });
    const texts = {
      ZH_TW: ['先辨識題目要求，再用具體細節支持回答。', '可依「直接回答、原因、例子」安排內容。朗讀與複誦題應保留原句，不改寫。', '錄音後核對是否切題、語句是否完整，再重做比較。'],
      EN: ['Identify what the question asks, then support your answer with specific details.', 'Organize your response as an answer, a reason and an example. Read-aloud and repetition tasks require the original words.', 'After recording, check relevance and complete sentences, then retake and compare.'],
      VI: ['Xác định yêu cầu của câu hỏi rồi trả lời bằng chi tiết cụ thể.', 'Trả lời trực tiếp, nêu lý do và ví dụ. Với bài đọc và lặp lại, giữ nguyên câu gốc.', 'Sau khi ghi âm, kiểm tra độ liên quan và câu hoàn chỉnh, rồi làm lại để so sánh.'],
    };
    for (const [locale, levels] of Object.entries(texts)) for (let index = 0; index < 3; index++) {
      await prisma.hint.upsert({ where: { taskId_level_locale: { taskId: task.id, level: index + 1, locale: locale as 'ZH_TW' | 'EN' | 'VI' } }, update: {}, create: { taskId: task.id, level: index + 1, locale: locale as 'ZH_TW' | 'EN' | 'VI', text: levels[index]!, source: 'curated' } });
    }
  }
  const counts = {
    exams: await prisma.exam.count(),
    tasks: await prisma.task.count(),
    hints: await prisma.hint.count(),
    users: await prisma.user.count(),
  };

  console.log('seed 完成', counts);
  if (process.env.SKIP_DEMO_STUDENT !== '1') console.log(`示範帳號: ${DEMO_USER.email} / ${DEMO_USER.password}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
