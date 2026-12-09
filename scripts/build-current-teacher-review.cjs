const fs = require('node:fs');
const path = require('node:path');
const render = require('./ui-review/render.cjs');
const source = path.resolve(__dirname, '../_codex_artifacts/teacher-review-current');
const manifest = JSON.parse(fs.readFileSync(path.join(source, 'catalog.json'), 'utf8'));
if (manifest.failures.length) throw new Error('Resolve capture failures before building');
const definitions = [
  ['intro', '首頁與登入', '兩個平台', '訪客', 'intro', ['首頁與登入']],
  ['writing-admin', 'Writing 管理員', 'Writing', '管理員', 'admin', ['Writing 管理員']],
  ['writing-teacher', 'Writing 老師', 'Writing', '老師', 'teacher', ['Writing 老師']],
  ['writing-student', 'Writing 學生', 'Writing', '學生', 'student', ['Writing 學生']],
  ['speaking-admin', 'Speaking 管理員', 'Speaking', '管理員', 'admin', ['Speaking 管理員']],
  ['speaking-teacher', 'Speaking 老師', 'Speaking', '老師', 'teacher', ['Speaking 老師']],
  ['speaking-student', 'Speaking 學生與題型', 'Speaking', '學生', 'student', ['Speaking 學生', 'Speaking 學生題型']],
];
const journeys = definitions.map(([id, label, platform, role, stage, groups]) => ({
  id, label, platform, role, stage,
  description: '請逐頁查看桌機與手機畫面，於左側標記結果及填寫意見。',
  steps: manifest.screens.filter(screen => groups.includes(screen.group)).map(screen => screen.id),
})).filter(journey => journey.steps.length);
const screens = manifest.screens.map(screen => ({
  ...screen,
  journeyIds: journeys.filter(journey => journey.steps.includes(screen.id)).map(journey => journey.id),
  images: Object.fromEntries(Object.entries(screen.images).map(([variant, relative]) => [variant,
    'data:image/png;base64,' + fs.readFileSync(path.join(source, relative)).toString('base64')])),
}));
const html = render({ screens, offline: true, reviewJourneys: journeys, packageId: 'current-20261209', offlineNotesKey: 'outwise-review-current-20261209', leftReview: true });
const destination = path.resolve(__dirname, '../_codex_artifacts/teacher-review/OutWise-AI-老師審查-2026-12-09.html');
fs.writeFileSync(destination, html);
fs.writeFileSync(path.join(source, 'package.json'), JSON.stringify({ file: destination, screens: screens.length, images: screens.length * 2, bytes: Buffer.byteLength(html) }, null, 2));
console.log(JSON.stringify({ file: destination, screens: screens.length, images: screens.length * 2, bytes: Buffer.byteLength(html) }));
