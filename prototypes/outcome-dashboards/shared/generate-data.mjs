// Deterministic mock data for the outcome-dashboard prototypes.
// Run: node generate-data.mjs  -> writes data.json and data.js next to this file.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
let seed = 20261217;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const gauss = () => {
  const u = rand() || 1e-9, v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const r1 = (x) => Math.round(x * 10) / 10;

const CRITERIA = [
  { key: 'task', zh: '內容發展', en: 'Task & Content' },
  { key: 'complexity', zh: '語言複雜度', en: 'Complexity' },
  { key: 'accuracy', zh: '語言準確度', en: 'Accuracy' },
  { key: 'pragmatics', zh: '語用適切性', en: 'Pragmatics' },
];
const CEFR = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const cefrOf = (mean) =>
  mean < 1.5 ? 'A1' : mean < 2.3 ? 'A2' : mean < 3.1 ? 'B1' : mean < 3.9 ? 'B2' : mean < 4.6 ? 'C1' : 'C2';

const SURNAMES = '陳林黃張李王吳劉蔡楊許鄭謝郭洪曾邱廖賴周徐蘇葉莊呂江何蕭羅高'.split('');
const GIVEN = ['宥廷', '品妍', '承恩', '子晴', '柏翰', '語彤', '冠宇', '芷瑜', '彥廷', '思妤', '宇翔', '詠晴', '睿哲', '佳穎', '俊宏', '雅涵', '家豪', '欣妤', '哲維', '亭妤', '昱辰', '筱涵', '博宇', '書瑋', '芯語', '承翰', '可欣', '品睿', '以恩', '晨希'];
const TEACHER_GIVEN = ['美玲', '志明', '淑芬', '建宏', '怡君', '俊傑', '雅婷', '家瑋', '佩珊', '文彬', '惠如', '宗翰'];
const name = () => pick(SURNAMES) + pick(GIVEN);

const SCHOOLS = [
  { name: '臺北市立明德高級中學', city: '臺北市', type: '公立高中', base: 2.35 },
  { name: '新北市立海山高級中學', city: '新北市', type: '公立高中', base: 2.0 },
  { name: '臺中市私立光華高級中學', city: '臺中市', type: '私立高中', base: 2.6 },
];
const PRACTICES = [
  { title: '描述圖表：臺灣能源結構', skill: 'writing', genre: '圖表描述' },
  { title: '學術討論：AI 該不該進教室', skill: 'writing', genre: '學術討論' },
  { title: '電子郵件：向國外筆友介紹夜市', skill: 'writing', genre: '電子郵件' },
  { title: '看圖敘事：週末的意外', skill: 'writing', genre: '看圖寫作' },
  { title: '口說：介紹我的家鄉', skill: 'speaking', genre: '主題口說' },
  { title: '口說：表達意見與理由', skill: 'speaking', genre: '意見表達' },
];
const TERM_START = Date.UTC(2026, 8, 7); // 2026-09-07
const DAY = 86400000;
const iso = (t) => new Date(t).toISOString().slice(0, 10);

let ids = { teacher: 0, class: 0, student: 0, practice: 0 };
const schools = SCHOOLS.map((s, si) => {
  const teacherCount = 3 + (si === 0 ? 1 : 0);
  const teachers = Array.from({ length: teacherCount }, (_, ti) => {
    const teacherEffect = gauss() * 0.12 + 0.05 * ti; // how much this teacher's classes improve
    const classCount = 2 + (rand() < 0.5 ? 1 : 0);
    const classes = Array.from({ length: classCount }, (_, ci) => {
      const grade = pick(['高一', '高二', '高三']);
      const classNo = 100 + Math.floor(rand() * 20) + 1;
      const n = 24 + Math.floor(rand() * 13);
      const classLevel = s.base + gauss() * 0.25;
      const students = Array.from({ length: n }, () => ({
        id: ++ids.student,
        name: name(),
        ability: clamp(classLevel + gauss() * 0.55, 0.6, 4.6),
        crit: CRITERIA.map(() => gauss() * 0.3),
        engagement: clamp(0.82 + gauss() * 0.15, 0.3, 1),
      }));
      const practiceCount = 3 + (rand() < 0.4 ? 1 : 0);
      const chosen = [...PRACTICES].sort(() => rand() - 0.5).slice(0, practiceCount);
      const practices = chosen.map((p, pi) => {
        const start = TERM_START + (pi * 21 + Math.floor(rand() * 7)) * DAY;
        const activityCount = 4 + Math.floor(rand() * 3); // pre-test + practice activities + post-test
        const gainBase = 0.35 + teacherEffect + pi * 0.06 + gauss() * 0.08;
        const results = students.map((st) => {
          const started = rand() < 0.9 + st.engagement * 0.08;
          if (!started) return { studentId: st.id, status: 'not_started', activitiesDone: 0, activityCount };
          const pre = {};
          CRITERIA.forEach((c, k) => {
            pre[c.key] = r1(clamp(st.ability + st.crit[k] + gauss() * 0.3 + (c.key === 'accuracy' ? -0.15 : 0), 0, 5));
          });
          const preMean = CRITERIA.reduce((a, c) => a + pre[c.key], 0) / 4;
          const completed = rand() < 0.55 + st.engagement * 0.42;
          const activitiesDone = completed ? activityCount : 1 + Math.floor(rand() * (activityCount - 1));
          const scaffolds = Array.from({ length: activitiesDone }, (_, a) => {
            const lvl = preMean + gainBase * (a / activityCount);
            // a criterion needs a scaffold while the student is still below the threshold on it;
            // students grow through the set, so later activities need fewer scaffolds
            const growth = ((1.7 * a) / (activityCount - 1)) * (0.55 + st.engagement * 0.5);
            const weak = CRITERIA.filter((c, k) => st.ability + st.crit[k] + growth < 3.4 + gauss() * 0.4).length;
            return clamp(Math.round(weak - (lvl > 3.5 ? 1 : 0)), 0, 4);
          });
          let post = null;
          if (completed) {
            post = {};
            CRITERIA.forEach((c) => {
              const headroom = (5 - pre[c.key]) / 5;
              const g = gainBase * (0.6 + headroom) * (0.6 + st.engagement * 0.6) + gauss() * 0.35 + (c.key === 'complexity' ? 0.12 : 0);
              post[c.key] = r1(clamp(pre[c.key] + g, 0, 5));
            });
          }
          const withCefr = (x) => x && { ...x, cefr: cefrOf(CRITERIA.reduce((a, c) => a + x[c.key], 0) / 4 + gauss() * 0.12) };
          const finished = start + Math.floor(3 + rand() * 14) * DAY;
          return {
            studentId: st.id,
            status: completed ? 'completed' : 'in_progress',
            activitiesDone,
            activityCount,
            pre: withCefr(pre),
            post: withCefr(post),
            scaffoldsPerActivity: scaffolds,
            aiAdviceUsed: Math.floor(rand() * 3),
            minutesSpent: Math.round(activitiesDone * (9 + rand() * 9)),
            preDate: iso(start + Math.floor(rand() * 3) * DAY),
            postDate: completed ? iso(finished) : null,
          };
        });
        return {
          id: ++ids.practice,
          title: p.title,
          skill: p.skill,
          genre: p.genre,
          startDate: iso(start),
          endDate: iso(start + 20 * DAY),
          activityCount,
          results,
        };
      });
      return {
        id: ++ids.class,
        name: `${grade} ${classNo} 班`,
        grade,
        students: students.map(({ id, name }) => ({ id, name })),
        practices,
      };
    });
    return { id: ++ids.teacher, name: pick(SURNAMES) + TEACHER_GIVEN[(si * 4 + ti) % TEACHER_GIVEN.length] + ' 老師', classes };
  });
  return { id: si + 1, name: s.name, city: s.city, type: s.type, teachers };
});

const data = {
  meta: {
    product: 'AIEnglishWise',
    term: '115 學年度第一學期',
    generatedAt: '2026-12-17',
    note: '示範用模擬資料，非真實學生成績',
    scoreScale: { min: 0, max: 5 },
    criteria: CRITERIA,
    cefrBands: CEFR,
  },
  schools,
};
const json = JSON.stringify(data);
writeFileSync(join(here, 'data.json'), json);
writeFileSync(join(here, 'data.js'), 'window.AEW_DATA = ' + json + ';\n');

// quick summary for the console
let st = 0, res = 0, done = 0, pre = 0, post = 0;
for (const s of schools) for (const t of s.teachers) for (const c of t.classes) {
  st += c.students.length;
  for (const p of c.practices) for (const r of p.results) {
    res++;
    if (r.post) { done++; pre += r.pre.task + r.pre.complexity + r.pre.accuracy + r.pre.pragmatics; post += r.post.task + r.post.complexity + r.post.accuracy + r.post.pragmatics; }
  }
}
console.log({ schools: schools.length, teachers: ids.teacher, classes: ids.class, students: st, results: res, completed: done, preMean: (pre / done / 4).toFixed(2), postMean: (post / done / 4).toFixed(2), kb: Math.round(json.length / 1024) });
