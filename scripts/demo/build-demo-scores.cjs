// Writes two SQL files that fill one showcase class with practice results on Writing and Speaking,
// without calling any AI. Scores are simulated per student (a starting level, a growth rate and
// some noise). The answer text, comments and corrections are borrowed from data/demo-pool.json,
// which holds answers an AI wrote while playing students on a local stack: for each activity the
// pool answer with the closest four scores is used. None of it is real student data.
//
//   node scripts/demo/build-demo-scores.cjs <output folder>
//
// Settings: DEMO_SCHOOL_CODE (DEMO), DEMO_CLASS_NAME (Demo Class), DEMO_COUNT (500), DEMO_NOW (ISO
// time the results end at, default now). Each file is one transaction and stops without changes
// when the class or its students are missing or the practice set already exists. Run them with
// psql on the writing and the speaking database after setup-demo-school.mjs has synced the class.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const OUT = process.argv[2];
const CODE = process.env.DEMO_SCHOOL_CODE || 'DEMO';
const CLASS = process.env.DEMO_CLASS_NAME || 'Demo Class';
const COUNT = Number(process.env.DEMO_COUNT || 500);
const NOW = new Date(process.env.DEMO_NOW || Date.now());
const WIDTH = Math.max(2, String(COUNT).length);
const pool = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'demo-pool.json'), 'utf8'));
if (!OUT) throw new Error('Usage: node build-demo-scores.cjs <output folder>');

const WRITING_KEYS = ['task', 'complexity', 'accuracy', 'pragmatics'];
const SPEAKING_KEYS = ['A', 'B', 'C', 'D'];
const ACTIVITIES = 5;

// ---- deterministic randomness: the same student always gets the same results ----
function random(seed) {
  let a = crypto.createHash('sha256').update(seed).digest().readUInt32LE(0);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const normal = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
// Same bands as Speaking's outcomes page: the rounded mean of the four scores.
const cefr = (scores) => ['A1', 'A1', 'A2', 'B1', 'B2', 'C1'][Math.round(mean(scores))];

/** One student on one platform: how many activities they did and four scores for each. */
function persona(account, platform) {
  const shared = random(account);
  const own = random(account + ':' + platform);
  const start = clamp(2.55 + 0.8 * normal(shared) + 0.25 * normal(own), 0.9, 4.5);
  // About one student in eight does not improve; the rest gain around half a band to a band.
  const growth = own() < 0.12 ? clamp(0.1 * normal(own), -0.3, 0.2) : clamp(0.75 + 0.4 * normal(own), 0.1, 1.7);
  const lean = [0, 1, 2, 3].map(() => 0.35 * normal(own));
  const roll = own();
  const done = roll < 0.07 ? 0 : roll < 0.16 ? 1 + Math.floor(own() * (ACTIVITIES - 1)) : ACTIVITIES;
  const scores = Array.from({ length: done }, (_, i) =>
    lean.map((offset) => Math.round(clamp(start + (growth * i) / (ACTIVITIES - 1) + offset + 0.35 * normal(own), 1, 5))));
  // Activity i happens about a week after the one before; the last one falls in the week before NOW.
  const dates = scores.map((_, i) => {
    const day = (ACTIVITIES - 1 - i) * 7 + 1 + Math.floor(own() * 5);
    const at = new Date(NOW.getTime() - day * 86400_000);
    at.setUTCHours(0 + Math.floor(own() * 9), Math.floor(own() * 60), Math.floor(own() * 60), 0); // 08:00-17:00 in Taipei
    return at;
  });
  return { scores, dates, own };
}

/** The pool answer for this activity whose four scores are closest; ties are broken at random. */
function nearest(items, order, scores, keysOf, r) {
  const ranked = items.filter((item) => item.order === order)
    .map((item) => ({ item, gap: keysOf(item).reduce((sum, s, i) => sum + Math.abs(s - scores[i]), 0) }))
    .sort((a, b) => a.gap - b.gap);
  const close = ranked.filter((x) => x.gap <= ranked[0].gap + 1);
  return close[Math.floor(r() * close.length)].item;
}

const stamp = (date) => date.toISOString().replace('T', ' ').replace('Z', '');
const text = (value) => "'" + String(value).replace(/'/g, "''") + "'";
function json(value) {
  const body = JSON.stringify(value);
  if (body.includes('$demo$')) throw new Error('Data contains the quoting tag');
  return '$demo$' + body + '$demo$::jsonb';
}
const accounts = Array.from({ length: COUNT }, (_, i) => CODE + '-' + String(i + 1).padStart(WIDTH, '0'));

// ---------------------------------------------------------------- Writing ----
function writing() {
  const { exam, questions, items } = pool.writing;
  const plan = accounts.map((account) => {
    const p = persona(account, 'writing');
    const acts = p.scores.map((scores, i) => {
      const source = nearest(items, i + 1, scores, (item) => WRITING_KEYS.map((key) => item.rows.find((row) => row.key === key).score), p.own);
      const rows = WRITING_KEYS.map((key, k) => ({ ...source.rows.find((row) => row.key === key), score: scores[k] }));
      const words = source.answer.trim().split(/\s+/).length;
      return {
        o: i + 1, done_at: stamp(p.dates[i]), rows, level: cefr(scores), answer: source.answer, corrections: source.corrections ?? [],
        scaffold: i === 0 ? 0 : p.scores[i - 1].filter((s) => s < 4).length,
        secs: 300 + Math.floor(p.own() * 600), words,
        feedback: rows.map((row) => `${row.key}: ${row.score}/5\n${row.en ?? ''}\n${row.zh ?? ''}`).join('\n\n'),
        sub: { taskCompletion: scores[0], lexicalResource: scores[1], grammaticalRangeAccuracy: scores[2], coherenceCohesion: scores[3] },
        pct: Math.round(mean(scores) * 20), avg: Math.round(mean(scores)),
      };
    });
    return { account, n: acts.length, acts };
  });
  const started = plan.filter((p) => p.n).length;
  const sql = `-- Showcase practice results for ${CLASS} (${CODE}) on Writing. Simulated scores, not real students.
begin;
set local lock_timeout = '15s';

create temp table _ctx on commit drop as
  select c.id as class_id, c.created_by as teacher_id from classes c
  where c.name = ${text(CLASS)} and c.roster_class_id is not null and c.deleted_at is null
    and exists (select 1 from student_classes sc join students s on s.id = sc.student_id where sc.class_id = c.id and s.account_key like ${text(CODE + '-%')});

create temp table _plan on commit drop as
  select x.account, x.n, x.acts, s.id as student_id
  from jsonb_to_recordset(${json(plan)}) as x(account text, n int, acts jsonb)
  left join students s on s.account_key = x.account and s.deleted_at is null and s.identity_id is not null;

do $check$
begin
  if (select count(*) from _ctx) <> 1 then raise exception 'Expected exactly one synced class named %', ${text(CLASS)}; end if;
  if exists (select 1 from _plan where student_id is null) then raise exception 'Some students are not synced to Writing yet'; end if;
  if (select count(*) from _plan p join student_classes sc on sc.student_id = p.student_id join _ctx on _ctx.class_id = sc.class_id where sc.removed_at is null) <> ${COUNT} then
    raise exception 'Not all % students are active members of the class', ${COUNT};
  end if;
  if exists (select 1 from exams e join exam_classes x on x.exam_id = e.id join _ctx c on c.class_id = x.class_id where e.title = ${text(exam.title)} and e.deleted_at is null) then raise exception 'The practice set already exists; nothing was changed'; end if;
end
$check$;

-- The practice set, published to the class the same way the editor stores it.
create temp table _exam on commit drop as
  with made as (
    insert into exams (title, time_limit, start_time, end_time, status, created_by, kind, ai_settings, max_runs, published_version)
    select ${text(exam.title)}, 0, 'epoch', 'epoch', 'published', teacher_id, 'practice', ${json(exam.ai_settings)}, ${Number(exam.max_runs) || 1}, 1 from _ctx
    returning *
  ) select * from made;

create temp table _q on commit drop as
  with made as (
    insert into questions (exam_id, type, content, content_html, content_json, order_num, max_points, time_limit)
    select e.id, q.type, q.content, q.content_html, q.content_json, q.order_num, q.max_points, q.time_limit
    from _exam e, jsonb_to_recordset(${json(questions)}) as q(type text, content text, content_html text, content_json jsonb, order_num int, max_points int, time_limit int)
    returning *
  ) select * from made;

insert into exam_classes (exam_id, class_id) select e.id, c.class_id from _exam e, _ctx c;

insert into exam_publication_versions (exam_id, version, content, created_by, class_ids)
select e.id, 1, jsonb_build_object(
    'exam', jsonb_build_object('id', e.id, 'kind', e.kind, 'title', e.title, 'status', e.status, 'maxRuns', e.max_runs,
      'startTime', '1970-01-01T00:00:00.000Z', 'endTime', '1970-01-01T00:00:00.000Z', 'timeLimit', e.time_limit,
      'createdAt', to_char(e.created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'createdBy', e.created_by, 'deletedAt', null,
      'aiSettings', e.ai_settings, 'difficulty', e.difficulty, 'folderName', e.folder_name, 'schoolName', e.school_name,
      'instructions', e.instructions, 'sourceExamId', e.source_exam_id, 'copyRequestId', e.copy_request_id,
      'publishedVersion', e.published_version, 'typeInstructions', e.type_instructions),
    'questions', (select jsonb_agg(jsonb_build_object('id', q.id, 'type', q.type, 'word1', q.word1, 'word2', q.word2, 'answer', q.answer,
      'examId', q.exam_id, 'content', q.content, 'options', q.options, 'imageAlt', q.image_alt, 'imageUrl', q.image_url,
      'orderNum', q.order_num, 'maxPoints', q.max_points, 'timeLimit', q.time_limit, 'contentHtml', q.content_html,
      'contentJson', q.content_json, 'learningMaterial', null) order by q.order_num) from _q q)),
  e.created_by, array[c.class_id]
from _exam e, _ctx c;

-- One practice run per student who started. A run with every activity done is graded.
create temp table _s on commit drop as
  with made as (
    insert into exam_sessions (student_id, exam_id, class_id, attempt_no, status, started_at, submitted_at, submission_reason,
      answered_question_count, ai_settings_snapshot, activity_graded_at)
    select p.student_id, e.id, c.class_id, 1,
      case when p.n = ${ACTIVITIES} then 'graded' else 'in_progress' end,
      (p.acts->0->>'done_at')::timestamp - interval '12 minutes',
      case when p.n = ${ACTIVITIES} then (p.acts->-1->>'done_at')::timestamp + interval '1 minute' end,
      case when p.n = ${ACTIVITIES} then 'manual' end,
      p.n, e.ai_settings,
      case when p.n = ${ACTIVITIES} then ((p.acts->-1->>'done_at')::timestamp + interval '2 minutes') at time zone 'UTC' end
    from _plan p, _exam e, _ctx c where p.n > 0
    returning id, student_id
  ) select * from made;

create temp table _a on commit drop as
  select s.id as session_id, q.id as question_id, a.*
  from _plan p join _s s on s.student_id = p.student_id,
    jsonb_to_recordset(p.acts) as a(o int, done_at timestamp, rows jsonb, level text, answer text, corrections jsonb, scaffold int, secs int, words int, feedback text, sub jsonb, pct int, avg int)
    join _q q on q.order_num = a.o;

insert into practice_activity_grades (session_id, question_id, rows, level, model, prompt_version, created_at, scaffold_count, answer, corrections)
select session_id, question_id, rows, level, 'demo-seed', 'practice-cefr-1', done_at at time zone 'UTC', scaffold, answer, corrections from _a;

insert into answers (session_id, question_id, content, ai_score, ai_feedback, ai_model, created_at, word_count, writing_score, cefr_level, time_spent_seconds, rubric_subscores)
select session_id, question_id, answer, pct, feedback, 'demo-seed', done_at, words, avg, level, secs, sub from _a;

do $done$
begin
  if (select count(*) from _s) <> ${started} then raise exception 'Unexpected number of runs'; end if;
  if (select count(*) from _a) <> ${plan.reduce((sum, p) => sum + p.n, 0)} then raise exception 'Unexpected number of activities'; end if;
end
$done$;

select 'writing: ' || (select count(*) from _s) || ' runs, ' || (select count(*) from _a) || ' graded activities, exam ' || (select id from _exam);
commit;
`;
  return { sql, started, complete: plan.filter((p) => p.n === ACTIVITIES).length, plan };
}

// --------------------------------------------------------------- Speaking ----
function speaking() {
  const { exam, section, tasks, items } = pool.speaking;
  const examId = crypto.randomUUID();
  const sectionId = crypto.randomUUID();
  const taskRows = tasks.map((task) => ({
    ...task, id: crypto.randomUUID(), aiSettings: task.aiSettings ?? {},
    // Same hash the API stores when a student starts a recording, so later real attempts line up.
    version: crypto.createHash('sha256').update(JSON.stringify({
      taskType: task.taskType, prompt: task.prompt, content: task.content, teacherReference: null,
      unit: { index: 0, prompt: task.prompt, answerSec: Math.max(1, task.timing.answerSec ?? 60), prepareSec: Math.max(0, task.timing.prepareSec ?? 0), readSec: 0, listenSec: Math.max(3, Math.ceil(task.prompt.split(/\s+/).length / 2)), bufferSec: 0 },
    })).digest('hex'),
  }));
  const plan = accounts.map((account) => {
    const p = persona(account, 'speaking');
    const acts = p.scores.map((scores, i) => {
      const source = nearest(items, i + 1, scores, (item) => SPEAKING_KEYS.map((key) => item.scores[key]), p.own);
      const map = Object.fromEntries(SPEAKING_KEYS.map((key, k) => [key, scores[k]]));
      const tiers = [...new Set(scores.filter((s) => s < 4))].sort((a, b) => a - b);
      const task = taskRows[i];
      const snapshot = { content: task.content, taskType: task.taskType, aiSettings: {}, rubricVersion: 'speakwise-v3', feedbackLocale: 'ZH_TW', questionVersion: task.version, learningMaterial: null, teacherReference: null };
      const seconds = source.durationMs / 1000;
      return {
        o: i + 1, done_at: stamp(p.dates[i]), said: source.text, ms: source.durationMs, bytes: source.sizeBytes, overall: Math.round(mean(scores) * 20),
        dims: map, snapshot,
        segments: [{ start: 0, end: Math.round(seconds * 10) / 10, text: source.text, confidence: null }],
        details: {
          provider: 'demo', strengths: [], improvements: [], timingEvidence: null, gradedTranscript: source.text, questionSnapshot: snapshot,
          speakWise: {
            kind: 5, version: '3.0', status: 'scored', scores: map, total: scores.reduce((a, b) => a + b, 0), evidence: source.evidence,
            primary: SPEAKING_KEYS.filter((key) => map[key] === tiers[0]), secondary: SPEAKING_KEYS.filter((key) => map[key] === tiers[1]),
          },
        },
      };
    });
    return { email: account.toLowerCase() + '@students.aienglishwise.local', n: acts.length, acts };
  });
  const total = plan.reduce((sum, p) => sum + p.n, 0);
  const sql = `-- Showcase practice results for ${CLASS} (${CODE}) on Speaking. Simulated scores, no audio, not real students.
begin;
set local lock_timeout = '15s';

create temp table _ctx on commit drop as
  select c.id as class_id, c."teacherId" as teacher_id,
    (select u."schoolName" from class_members m join users u on u.id = m."userId" where m."classId" = c.id and m."removedAt" is null limit 1) as school
  from speaking_classes c
  where c.name = ${text(CLASS)} and c."rosterClassId" is not null and c."deletedAt" is null
    and exists (select 1 from class_members m join users u on u.id = m."userId" where m."classId" = c.id and u.email like ${text(CODE.toLowerCase() + '-%@students.aienglishwise.local')});

create temp table _plan on commit drop as
  select x.email, x.n, x.acts, u.id as user_id
  from jsonb_to_recordset(${json(plan)}) as x(email text, n int, acts jsonb)
  left join users u on u.email = x.email and u."deletedAt" is null and u."identityId" is not null and u.role = 'STUDENT';

do $check$
begin
  if (select count(*) from _ctx) <> 1 then raise exception 'Expected exactly one synced class named %', ${text(CLASS)}; end if;
  if exists (select 1 from _plan where user_id is null) then raise exception 'Some students are not synced to Speaking yet'; end if;
  if (select count(*) from _plan p join class_members m on m."userId" = p.user_id join _ctx on _ctx.class_id = m."classId" where m."removedAt" is null) <> ${COUNT} then
    raise exception 'Not all % students are active members of the class', ${COUNT};
  end if;
  if exists (select 1 from exams e, _ctx c where e.name = ${text(exam.name)} and e."classId" = c.class_id and e."archivedAt" is null) then raise exception 'The practice set already exists; nothing was changed'; end if;
end
$check$;

insert into exams (id, type, name, locale, "classId", "createdBy", "schoolName", "folderName")
select ${text(examId)}, ${text(exam.type)}, ${text(exam.name)}, ${text(exam.locale)}, class_id, teacher_id, coalesce(school, ''), ${text(exam.folderName || '')} from _ctx;

insert into exam_sections (id, "examId", "order", title) values (${text(sectionId)}, ${text(examId)}, ${Number(section.order)}, ${text(section.title)});

create temp table _t on commit drop as
  select * from jsonb_to_recordset(${json(taskRows)}) as t(id uuid, "order" int, "questionNo" text, title text, prompt text, content jsonb, timing jsonb, difficulty int, "taskType" text, "aiSettings" jsonb, version text);

insert into tasks (id, "examId", "sectionId", "taskType", "order", "questionNo", title, prompt, content, timing, difficulty, "aiSettings", "updatedAt")
select id, ${text(examId)}, ${text(sectionId)}, "taskType"::"TaskType", "order", "questionNo", title, prompt, content, timing, difficulty, "aiSettings", now() at time zone 'UTC' from _t;

insert into exam_publications (id, "classId", "examId", "maxRuns", "feedbackLocale", active, snapshot, "updatedAt")
select gen_random_uuid(), c.class_id, ${text(examId)}, 1, 'ZH_TW', true, jsonb_build_object(
    'adviceLimit', 0, 'rubricVersion', 'speakwise-v3', 'publishedBy', c.teacher_id,
    'publishedAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'tasks', (select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'taskType', t."taskType", 'prompt', t.prompt, 'content', t.content,
      'teacherReference', null, 'aiSettings', jsonb_build_object('adviceLimit', 0, 'scoreLimit', 1), 'learningMaterial', null, 'timing', t.timing) order by t."order") from _t t)),
  now() at time zone 'UTC'
from _ctx c;

create temp table _a on commit drop as
  select gen_random_uuid() as attempt_id, gen_random_uuid() as recording_id, p.user_id, t.id as task_id, t.prompt, a.*
  from _plan p, jsonb_to_recordset(p.acts) as a(o int, done_at timestamp, said text, ms int, bytes int, overall int, dims jsonb, snapshot jsonb, segments jsonb, details jsonb)
    join _t t on t."order" = a.o;

insert into attempts (id, "userId", "taskId", mode, status, notes, "startedAt", "submittedAt", "questionIndex", "promptSnapshot", "assessmentSnapshot", "classId")
select attempt_id, user_id, task_id, 'PRACTICE', 'SCORED', '', done_at - make_interval(secs => ms / 1000.0 + 50), done_at, 0,
  prompt || E'\\nCurrent question:\\n' || prompt, snapshot, c.class_id from _a, _ctx c;

-- 'pending' is the key the API uses before an upload: the player then reports that there is no audio.
insert into recordings (id, "attemptId", "objectKey", "mimeType", "durationMs", "sizeBytes", status, "createdAt", "scoreRequestedAt", "scoreRequestId", "scoreQueuePending")
select recording_id, attempt_id, 'pending', 'audio/webm', ms, bytes, 'TRANSCRIBED', done_at, done_at + interval '3 seconds', recording_id, false from _a;

insert into transcripts (id, "recordingId", text, language, segments, words, provider, "createdAt")
select gen_random_uuid(), recording_id, said, 'en', segments, '[]'::jsonb, 'demo', done_at + interval '5 seconds' from _a;

insert into scores (id, "attemptId", overall, dimensions, details, model, "promptVersion", "createdAt")
select gen_random_uuid(), attempt_id, overall, dims, details, 'demo-seed', 'speakwise-v3', done_at + interval '20 seconds' from _a;

do $done$
begin
  if (select count(*) from _a) <> ${total} then raise exception 'Unexpected number of attempts'; end if;
end
$done$;

select 'speaking: ' || (select count(distinct user_id) from _a) || ' students, ' || (select count(*) from _a) || ' scored attempts, exam ${examId}';
commit;
`;
  return { sql, started: plan.filter((p) => p.n).length, complete: plan.filter((p) => p.n === ACTIVITIES).length, plan };
}

function summary(name, result, scoresOf) {
  const levels = {};
  const pre = [];
  const post = [];
  for (const p of result.plan) {
    if (p.n !== ACTIVITIES) continue;
    const first = scoresOf(p.acts[0]);
    const last = scoresOf(p.acts[ACTIVITIES - 1]);
    pre.push(mean(first));
    post.push(mean(last));
    levels[cefr(last)] = (levels[cefr(last)] || 0) + 1;
  }
  console.log(`${name}: ${COUNT} students, ${result.complete} finished, ${result.started - result.complete} in progress, ${COUNT - result.started} not started; ` +
    `first activity ${mean(pre).toFixed(2)} -> last ${mean(post).toFixed(2)}; last-activity levels ${JSON.stringify(Object.fromEntries(Object.entries(levels).sort()))}`);
}

fs.mkdirSync(OUT, { recursive: true });
const w = writing();
const s = speaking();
fs.writeFileSync(path.join(OUT, 'demo-writing.sql'), w.sql);
fs.writeFileSync(path.join(OUT, 'demo-speaking.sql'), s.sql);
summary('writing', w, (act) => act.rows.map((row) => row.score));
summary('speaking', s, (act) => SPEAKING_KEYS.map((key) => act.dims[key]));
