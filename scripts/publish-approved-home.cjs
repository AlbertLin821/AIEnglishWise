const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const source = path.join(root, 'preview/home');
const destination = path.join(root, 'client/public/home');
fs.mkdirSync(path.join(destination, 'assets'), { recursive: true });
let html = fs.readFileSync(path.join(source, 'index.html'), 'utf8');
let script = fs.readFileSync(path.join(source, 'preview.js'), 'utf8');
const css = fs.readFileSync(path.join(source, 'preview.css'), 'utf8') + `
@media(max-width:640px){.preview-entry-actions{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.preview-entry-actions button{min-width:0;min-height:112px;padding:24px 6px;gap:8px}.preview-entry-actions strong{font-size:clamp(18px,5vw,23px);white-space:nowrap}.preview-entry-actions .preview-entry-arrow{width:24px;height:20px}}
`;
html = html.replaceAll('進入口說平台', '口說平台').replaceAll('進入寫作平台', '寫作平台');
script = script.replace("speakEntry: '進入口說平台'", "speakEntry: '口說平台'")
  .replace("writeEntry: '進入寫作平台'", "writeEntry: '寫作平台'");
html = html.replace(/(data-page="writing"[^>]*>)英文寫作(<\/button>)/g, '$1七大寫作$2')
  .replace(/(id="openReportBtnTop"[^>]*>)報告樣張(<\/button>)/g, '$1學習報告範例$2');
script = script.replace("'首頁總覽', '8 大口說', '英文寫作'", "'首頁總覽', '8 大口說', '七大寫作'");
html = html.replace(/<div class="preview-top">[\s\S]*?<\/div>/, '')
  .replace(/<footer class="preview-review-footer">[\s\S]*?<\/footer>/, '')
  .replace('<meta name="robots" content="noindex,nofollow" />', '')
  .replace('測試版｜', '')
  .replace('<title>', '<link rel="icon" href="/favicon.svg" type="image/svg+xml" /><link rel="canonical" href="https://outwiseai.mizul.org/" /><meta name="description" content="AIEnglishWise 口說與寫作學習平台，提供英文與中文寫作、教學引導與學習回饋。" /><title>')
  .replaceAll('https://ourwiseai.mizul.org/speaking/writing/login', '/speaking/writing/login')
  .replaceAll('https://ourwiseai.mizul.org/speaking/login', '/speaking/login')
  .replaceAll('https://ourwiseai.mizul.org', 'https://outwiseai.mizul.org')
  .replaceAll(' target="_blank" rel="noopener noreferrer"', '')
  .replaceAll('本測試頁不會送出批改', '此示範不會送出批改')
  .replaceAll('本測試頁不收集帳號密碼，也不改變正式網站。', '請於所選平台輸入帳號密碼。')
  .replaceAll('以上連結會另開現有正式平台。', '選擇口說或寫作平台，系統會於登入後辨識身分。');
html = html.replace(/data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)/g, (_uri, format, base64) => {
  const bytes = Buffer.from(base64, 'base64');
  const digest = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 16);
  const name = `image-${digest}.${format === 'jpeg' ? 'jpg' : format}`;
  fs.writeFileSync(path.join(destination, 'assets', name), bytes);
  return '/home/assets/' + name;
}).replace(/<img\b(?![^>]*\bloading=)/g, '<img loading="lazy"');
const productionNotes = {
  zh: '請在所選平台輸入帳號密碼；系統會自動辨識學生、老師或管理員。口說與寫作帳號維持分開。',
  en: 'Sign in on your selected platform. Your student, teacher or administrator role is detected automatically. Speaking and Writing accounts remain separate.',
  vi: 'Đăng nhập trên nền tảng đã chọn. Hệ thống tự nhận diện học viên, giáo viên hoặc quản trị viên. Tài khoản Nói và Viết vẫn tách biệt.',
};
let noteIndex = 0;
const entryHandler = "    if (open) {\n";
if (!script.includes(entryHandler)) throw new Error('Platform entry handler was not found');
script = script.replace(entryHandler, `${entryHandler}      const destination = { speaking: '/speaking/login', writing: '/speaking/writing/login' }[open.dataset.openEntry];
      if (destination) {
        window.location.assign(destination);
        return;
      }
`);
script = script.replace(/realNote: '[^']*'/g, () => `realNote: ${JSON.stringify(Object.values(productionNotes)[noteIndex++])}`);
if (noteIndex !== 3) throw new Error('Expected three login notices');
script = script.replace(/    const mail = event\.target\.closest\('a\[href\^="mailto:"\]'\);\n    if \(mail\) \{[^\n]*\}\n/, '');
script = script.replace("  applyLanguage('zh');", `  let savedLocale = 'zh';
  try {
    const stored = localStorage.getItem('outwise-home-locale') || localStorage.getItem('writewise-global-locale');
    savedLocale = stored === 'en' || stored === 'vi' ? stored : 'zh';
  } catch { /* Continue with the default when browser storage is unavailable. */ }
  document.getElementById('preview-language').value = savedLocale;
  applyLanguage(savedLocale);`);
script = script.replace("    document.documentElement.lang = { zh: 'zh-Hant', en: 'en', vi: 'vi' }[locale];", `    document.documentElement.lang = { zh: 'zh-Hant', en: 'en', vi: 'vi' }[locale];
    try {
      const platformLocale = locale === 'zh' ? 'zh-TW' : locale;
      localStorage.setItem('outwise-home-locale', platformLocale);
      localStorage.setItem('sw.locale', platformLocale);
      if (locale !== 'vi') {
        localStorage.setItem('writewise-global-locale', platformLocale);
        localStorage.setItem('writewise-student-locale', platformLocale);
        localStorage.setItem('writewise-teacher-locale', platformLocale);
      }
    } catch { /* The selected language still works without persistence. */ }`);
script = script.replaceAll('本測試頁不會送出批改', '此示範不會送出批改');
const version = crypto.createHash('sha256').update(html + script + css).digest('hex').slice(0, 12);
html = html.replace('href="/preview.css"', `href="/home/home.css?v=${version}"`)
  .replace('src="/preview.js"', `src="/home/home.js?v=${version}"`)
  .replaceAll('"/assets/', '"/home/assets/');
fs.writeFileSync(path.join(destination, 'index.html'), html);
fs.writeFileSync(path.join(destination, 'home.js'), script);
fs.writeFileSync(path.join(destination, 'home.css'), css);
for (const asset of ['tailwind.css', 'chart.umd.min.js', 'lucide.min.js']) {
  fs.copyFileSync(path.join(source, 'assets', asset), path.join(destination, 'assets', asset));
}
console.log(`Published approved public homepage assets (${version}). Application routes and preview files were preserved.`);
