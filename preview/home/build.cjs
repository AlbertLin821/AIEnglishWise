const fs = require('node:fs');
const path = require('node:path');
const source = process.argv[2] || 'C:/Users/Administrator/Desktop/outwise_ai_ai_ai_8_7.html';
let html = fs.readFileSync(source, 'utf8').replace(/\r\n/g, '\n');
function replaceOnce(before, after) {
  if (!html.includes(before)) throw new Error(`Source marker missing: ${before.slice(0, 70)}`);
  html = html.replace(before, after);
}
replaceOnce('<title>', '<meta name="robots" content="noindex,nofollow" /><title>測試版｜');
replaceOnce('<script src="https://cdn.tailwindcss.com/3.4.17"></script>', '<link rel="stylesheet" href="/assets/tailwind.css" /><link rel="stylesheet" href="/preview.css" /><script defer src="/preview.js"></script>');
html = html.replace('https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js', '/assets/chart.umd.min.js').replace('https://unpkg.com/lucide@0.460.0/dist/umd/lucide.min.js', '/assets/lucide.min.js');
html = html.replaceAll('7 大寫作', '英文寫作').replaceAll('7大寫作', '英文寫作');
const tools = `<div class="preview-top"><span data-i18n="preview">設計測試版 · 尚未套用正式首頁</span><a href="https://ourwiseai.mizul.org/" target="_blank" rel="noopener noreferrer" data-i18n="current">查看現有正式首頁 ↗</a></div>`;
html = html.replace(/(<body[^>]*>)/, `$1${tools}`);
replaceOnce('      <!-- Sub-Page Options Placed Directly Underneath the Name -->', `      <div class="preview-account"><label for="preview-language" data-i18n="language">介面語言</label><select id="preview-language"><option value="zh">繁體中文</option><option value="en">English</option><option value="vi">Tiếng Việt</option></select><button type="button" data-open-entry class="preview-login" data-i18n="login">登入平台</button></div>
      <!-- Sub-Page Options Placed Directly Underneath the Name -->`);
replaceOnce('        <button type="button" data-page="pedagogy" class="nav-tab-btn', '        <button type="button" data-page="chinese" class="nav-tab-btn px-3.5 py-2 rounded-xl text-xs sm:text-sm text-slate-600 hover:text-slate-900 hover:bg-white/70 transition">中文寫作</button>\n        <button type="button" data-page="pedagogy" class="nav-tab-btn');
replaceOnce('      <!-- Clean 6-Block Sub-Page Portal Grid', `<div class="preview-hero-entry"><h1 data-i18n="hero">選擇你的練習，開始表達。</h1><p data-i18n="intro">已有帳號可直接進入學習平台；想先了解課程，也可以瀏覽下方題型示範。</p><div class="preview-entry-actions"><button class="preview-primary" type="button" data-open-entry="speaking"><span>Speaking</span><strong data-i18n="speakEntry">進入口說平台</strong><small data-i18n="accountRole">帳號密碼登入，自動辨識身分</small></button><button class="preview-secondary" type="button" data-open-entry="writing"><span>Writing</span><strong data-i18n="writeEntry">進入寫作平台</strong><small data-i18n="writingModes">英文與中文寫作</small></button></div><p class="preview-entry-foot" data-i18n="accountNote">學生、老師、管理員使用同一登入入口；口說與寫作帳號維持分開。</p><button type="button" data-page="chinese" class="preview-text-link" data-i18n="chineseLink">了解中文寫作與獨立 AI 回饋 →</button></div>
      <!-- Clean 6-Block Sub-Page Portal Grid`);
const chinese = `<section id="chinesePreviewSection" class="hidden preview-chinese"><div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8"><div class="preview-section-title"><div><h1>中文寫作</h1><p>題目、寫作情境與引導、寫作區域，保留三個主要區塊。</p></div><button type="button" data-open-entry="writing" class="preview-login">進入 Writing 平台</button></div><div class="preview-demo-note">中文作答介面示意 · 提示可操作；本頁不批改、不扣額度、不保存作答。</div><section class="preview-paper"><h2>題目</h2><p>一次讓我改變想法的經驗</p></section><section class="preview-paper"><h2>寫作情境與引導</h2><p>回想一次與他人意見不同的經驗。交代事情的背景、你的想法如何改變，以及從中得到的收穫。</p></section><section class="preview-paper"><div class="preview-write-heading"><label for="chinese-draft">寫作區域</label><div class="preview-writing-tools"><button type="button" data-chinese-hint="1" aria-expanded="false" aria-controls="chinese-hint">提示 1</button><button type="button" data-chinese-hint="2" aria-expanded="false" aria-controls="chinese-hint">提示 2</button><button type="button" data-chinese-hint="3" aria-expanded="false" aria-controls="chinese-hint">提示 3</button><button type="button" data-chinese-ai="advice">AI 建議</button><button type="button" data-chinese-ai="score">AI 評分</button></div></div><p id="chinese-hint" class="preview-hint" hidden aria-live="polite"></p><textarea id="chinese-draft" rows="9" placeholder="請在此試寫中文。離開或重新整理後不保留。"></textarea><p class="preview-word-count">字數：<output id="chinese-count">0</output> 字</p><p id="chinese-ai-note" role="status"></p></section><div class="preview-chinese-explainer"><h2>同樣的練習流程，中文專用的回饋</h2><p>提示由老師依中文題目設定。AI 建議及評分使用中文專用指令與獨立 API；使用次數依每位學生、每題計算。正式功能請登入 Writing 平台。</p></div></div></section>`;
replaceOnce('</header>', '</header>\n  <main>');
replaceOnce('  <footer class="border-t', `  ${chinese}\n  </main>\n  <footer class="border-t`);
html = html.replaceAll('text-blue-900/70', 'text-blue-900').replaceAll('text-slate-500', 'text-slate-600');
replaceOnce("      contact: { title:", "      chinese: { title: '中文寫作｜介面與功能示範', nextKey: 'contact', nextLabel: '前往團隊與試用 →' },\n      contact: { title:");
replaceOnce("'teamContactSection'];", "'teamContactSection', 'chinesePreviewSection'];");
replaceOnce("        if (pageKey === 'pedagogy') {", "        if (pageKey === 'chinese') { document.getElementById('chinesePreviewSection').classList.remove('hidden'); } else if (pageKey === 'pedagogy') {");
html = html.replaceAll('已完成口說 AI 即時評測與 CAFP 弱點更新！', '已更新示範試算，這不是實際錄音或 AI 評測。').replaceAll('已完成寫作 AI 即時評測與修訂診斷更新！', '已更新示範試算，這不是正式 AI 批改。').replaceAll('口說作答時間結束！系統已完成即時語音與語構診斷。', '示範倒數結束。本頁沒有錄音或產生真實診斷。');
const dialogs = `<dialog id="platform-entry" aria-labelledby="entry-title" aria-describedby="entry-description" closedby="any"><div class="preview-dialog-top"><h1 id="entry-title" data-i18n="choose">選擇登入平台</h1><form method="dialog"><button autofocus class="preview-close" aria-label="關閉 / Close">×</button></form></div><p id="entry-description" data-i18n="entryDescription">先選擇口說或寫作，再輸入帳號密碼。系統會辨識學生、老師或管理員。</p><div class="preview-entry-links"><a data-platform="speaking" href="https://ourwiseai.mizul.org/speaking/login" target="_blank" rel="noopener noreferrer"><strong>Speaking</strong><span data-i18n="speakLogin">口說登入 ↗</span></a><a data-platform="writing" href="https://ourwiseai.mizul.org/speaking/writing/login" target="_blank" rel="noopener noreferrer"><strong>Writing</strong><span data-i18n="writeLogin">英文／中文寫作登入 ↗</span></a></div><p class="preview-real-note" data-i18n="realNote">以上連結會另開現有正式平台。本測試頁不收集帳號密碼，也不改變正式網站。</p></dialog><footer class="preview-review-footer"><p data-i18n="reviewNote">本輪檢視：登入入口位置、題型導覽、中文寫作與展示標示。長篇介紹與題目內容暫保留中文，導覽及入口提供三語預覽。</p><button type="button" class="preview-login" data-open-entry data-i18n="login">登入平台</button></footer>`;
replaceOnce('</body>', `${dialogs}\n</body>`);
// Keep the generated page reproducible when rebuilding from the supplied HTML.
const account = html.match(/<div class="preview-account">[\s\S]*?<\/div>/)?.[0];
if (!account) throw new Error('Preview account controls missing');
const languageOnly = account.replace(/<label\b[^>]*>[\s\S]*?<\/label>/, '').replace(/<button\b[^>]*>[\s\S]*?<\/button>/, '');
html = html.replace(account, '').replace(/(<header\b[^>]*>)/, `$1${languageOnly}`);
html = html.replace(/<nav\b[^>]*id="desktopNavTabs"[^>]*>([\s\S]*?)<\/nav>/, (nav, contents) => {
  const buttons = contents.match(/<button\b[\s\S]*?<\/button>/g);
  if (buttons?.length !== 9) throw new Error('Expected nine navigation items');
  const home = buttons.find(button => button.includes('data-page="home"'));
  const rest = buttons.filter(button => button !== home);
  return nav.replace(contents, `<div class="preview-nav-side">${rest.slice(0, 4).join('')}</div><div class="preview-nav-home">${home}</div><div class="preview-nav-side">${rest.slice(4).join('')}</div>`);
});
html = html.replace(/<p data-i18n="intro">[\s\S]*?<\/p>/, '')
  .replace(/<p class="preview-entry-foot" data-i18n="accountNote">[\s\S]*?<\/p>/, '')
  .replace(/<button\b[^>]*data-i18n="chineseLink"[^>]*>[\s\S]*?<\/button>/, '');
html = html.replace(/(<footer class="preview-review-footer">[\s\S]*?)<button\b[^>]*>[\s\S]*?<\/button>(<\/footer>)/, '$1$2');
html = html.replace(/(<div class="preview-entry-actions">)([\s\S]*?)(<\/div>)/, (_, start, contents, end) => {
  const cleaned = contents.replace(/<span>[\s\S]*?<\/span>/g, '').replace(/<small\b[^>]*>[\s\S]*?<\/small>/g, '');
  const leftArrow = '<svg class="preview-entry-arrow" viewBox="0 0 48 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M45 12H3m10-9L3 12l10 9"/></svg>';
  const rightArrow = '<svg class="preview-entry-arrow" viewBox="0 0 48 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 12h42M35 3l10 9-10 9"/></svg>';
  return start + cleaned.replace(/(<button\b[^>]*data-open-entry="speaking"[^>]*>)/, '$1' + leftArrow).replace(/(<\/strong>)(<\/button>)/g, '$1$2').replace(/(<strong data-i18n="writeEntry">[\s\S]*?<\/strong>)/, '$1' + rightArrow) + end;
});
replaceOnce('      <div class="rounded-2xl bg-slate-50 border border-slate-200/80 px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs sm:text-sm text-slate-600">', '      <div class="preview-team-link">');
html = html.replace(/<div>\s*研發單位：<strong\b[^>]*>[\s\S]*?<\/strong>\s*<\/div>/, '');
replaceOnce('認識研發團隊與申請免費試用 →', '研發團隊與試用 →');
html = html.replace(/  <!-- SUB-PAGE BREADCRUMB & RETURN BAR[\s\S]*?(?=  <!-- PAGE 0)/, '');
html = html.replace(/^\s*(?:var bcBar = document\.getElementById\('subpageBreadcrumbBar'\);|bcBar\.classList\.[^\n]+|document\.getElementById\('subpage(?:CurrentTitle|NextLabel)'\)[^\n]+|var nextBtn = document\.getElementById\('subpageNextBtn'\);|nextBtn\.setAttribute\([^\n]+)\s*$/gm, '');
fs.writeFileSync(path.join(__dirname, 'index.html'), html, 'utf8');
console.log('Generated isolated homepage preview. Original HTML and production files were not modified.');
