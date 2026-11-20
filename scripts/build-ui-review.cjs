const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../_codex_artifacts/ui-review');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const unique = new Map(manifest.screens.map((screen) => [screen.id, screen]));
const screens = [...unique.values()].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
const findings = [...new Map(manifest.findings.map((finding) => [JSON.stringify(finding), finding])).values()];
for (const screen of screens) {
  if (!screen.capturedAt) screen.note = '【前批畫面，本輪未重拍】' + (screen.note || '');
  if (screen.brandVersion !== 'outwise-sections-v1') screen.note = '【品牌更新前的歷史截圖】目前網站統一為 OutWise AI，區塊左上角顯示 Speaking／Writing；此圖保留供比對舊版設計。' + (screen.note || '');
  if (screen.id.startsWith('60-')) screen.group = '口說十種題型';
  if (screen.id === '32-viewer-overview') screen.title = '舊 viewer 登入已停用（目前提示）';
  try {
    const destination = new URL(screen.url);
    if (['localhost', '127.0.0.1'].includes(destination.hostname)) {
      destination.protocol = 'http:'; destination.hostname = '127.0.0.1'; destination.port = '5196';
      if (/^\/speaking\/practice\//.test(destination.pathname)) destination.pathname = '/speaking/practice';
      if (/^\/speaking\/progress\//.test(destination.pathname)) destination.pathname = '/speaking/progress';
      if (/^\/student\/(exam|practice|result)\//.test(destination.pathname)) destination.pathname = '/student/exams';
      if (/^\/teacher\/result\//.test(destination.pathname)) destination.pathname = '/teacher/students';
      if (destination.pathname === '/teacher/questions') destination.pathname = '/teacher/exams';
      for (const key of ['session', 'class', 'attempt', 'sessionId', 'newRun', 'classPage', 'resultFrom', 'resultTo', 'resultExam', 'resultStudent', 'resultMode', 'resultRun']) destination.searchParams.delete(key);
      for (const key of ['classId','classIds','examId','examIds','from']) destination.searchParams.delete(key);
      screen.liveUrl = destination.href;
    }
  } catch { screen.liveUrl = 'http://127.0.0.1:5196/'; }
  screen.keys = [...new Set((screen.visibleText || '').match(/\b(?:classes|questions|accounts|exams|results|practice|system)\.[A-Za-z][\w.]*/g) || [])];
  screen.issues = findings.filter((finding) => finding.id === screen.id).map((finding) => finding.detail);
  if (screen.keys.length) screen.issues.push('缺漏翻譯：' + screen.keys.join('、'));
  if (screen.id === '46-writing-practice') {
    screen.title = '寫作練習首次進入／AI 輔助';
    screen.note = '首次建立工作階段的競態錯誤已修正，60 次並行請求回歸通過。';
  }
  if (screen.id === '52-speaking-mock' && (screen.visibleText || '').includes('coming soon')) screen.issues.push('此截圖仍是舊版佔位畫面，請重新擷取。');
  if (screen.id.startsWith('48-answer-')) screen.note += ' 擷取時僅在獨立測試資料庫調整測驗起始時間以切換題型，未更動產品計時邏輯。';
  if (screen.id === '70-recording') screen.note = '使用 Chrome 合成麥克風，非實體裝置錄音。';
  screen.beforeImages = Object.fromEntries(Object.entries(screen.images).filter(([, file]) => fs.existsSync(path.join(root, 'before', file))).map(([variant, file]) => [variant, `before/${file}`]));
}
const enriched = require('./ui-review/journeys.cjs').attachJourneys(screens);
const images = screens.reduce((sum, screen) => sum + Object.keys(screen.images).length, 0);
const html = require('./ui-review/render.cjs')({ screens: enriched.map(({ visibleText, ...screen }) => screen) });
fs.writeFileSync(path.join(root, 'index.html'), html);
fs.writeFileSync(path.join(root, 'catalog.json'), JSON.stringify(enriched.map(({ visibleText, ...screen }) => screen), null, 2));
console.log(JSON.stringify({ screens: screens.length, images, index: path.join(root, 'index.html') }));
