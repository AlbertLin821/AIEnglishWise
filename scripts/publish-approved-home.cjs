const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const source = path.join(root, 'preview/home');
const destination = path.join(root, 'client/public/home');
fs.mkdirSync(path.join(destination, 'assets'), { recursive: true });
const readSource = name => fs.readFileSync(path.join(source, name), 'utf8').replace(/\r\n/g, '\n');
let html = readSource('index.html');
let script = readSource('preview.js');
const css = readSource('preview.css');
const theme = fs.readFileSync(path.join(destination, 'home-theme.css'), 'utf8').replace(/\r\n/g, '\n');
const translations = ['i18n-site.js', 'i18n-lab.js', 'i18n.js'].map(name => [name, readSource(name)]);
html = html.replace('<span class="text-blue-800">AI</span>EnglishWise',
  '<span class="aew-mark" aria-hidden="true"></span><span class="aew-word">$&</span>')
  .replace(/<div class="preview-hero-entry">.*<\/div>/, `$&
      <div class="aew-intro-row">
        <a class="aew-intro-link" href="/home/redesign/index.html"><span>新版介紹</span><span aria-hidden="true">→</span></a>
      </div>`);
html = html.replace('進入口說平台</strong>', '口說平台</strong>').replace('進入寫作平台</strong>', '寫作平台</strong>');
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
  zh: '口說和寫作分別使用不同帳號。',
  en: 'Speaking and Writing use separate accounts.',
  vi: 'Phần Nói và phần Viết dùng tài khoản riêng.',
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
const version = crypto.createHash('sha256').update(html + script + css + theme + JSON.stringify(translations)).digest('hex').slice(0, 12);
html = html.replace('href="/preview.css" />', `href="/home/home.css?v=${version}" /><link rel="stylesheet" href="/home/home-theme.css?v=${version}" />`)
  .replace('src="/preview.js"', `src="/home/home.js?v=${version}"`)
  .replaceAll('"/assets/', '"/home/assets/');
for (const [name, content] of translations) {
  html = html.replace(`src="./${name}"`, `src="/home/${name}?v=${version}"`);
  fs.writeFileSync(path.join(destination, name), content);
}
fs.writeFileSync(path.join(destination, 'index.html'), html);
fs.writeFileSync(path.join(destination, 'home.js'), script);
fs.writeFileSync(path.join(destination, 'home.css'), css);
for (const asset of ['tailwind.css', 'chart.umd.min.js', 'lucide.min.js']) {
  fs.copyFileSync(path.join(source, 'assets', asset), path.join(destination, 'assets', asset));
}
console.log(`Published approved public homepage assets (${version}). Application routes and preview files were preserved.`);
