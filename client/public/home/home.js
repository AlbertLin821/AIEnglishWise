document.addEventListener('DOMContentLoaded', () => {
  const dictionary = {
    zh: { preview: '設計測試版 · 尚未套用正式首頁', current: '查看現有正式首頁 ↗', language: '介面語言', login: '登入平台', hero: '選擇你的練習，開始表達。', intro: '已有帳號可直接進入學習平台；想先了解課程，也可以瀏覽下方題型示範。', speakEntry: '口說平台', writeEntry: '寫作平台', accountRole: '帳號密碼登入，自動辨識身分', writingModes: '英文與中文寫作', accountNote: '教師與管理員若在兩個平台使用相同的電子郵件，請用原寫作密碼登入。學生請沿用原平台的帳號與密碼。', chineseLink: '了解中文寫作與獨立 AI 回饋 →', choose: '選擇登入平台', entryDescription: '先選擇口說或寫作，再輸入帳號密碼。系統會辨識學生、老師或管理員。', speakLogin: '口說登入 ↗', writeLogin: '英文／中文寫作登入 ↗', realNote: "教師與管理員若在兩個平台使用相同的電子郵件，請用原寫作密碼登入。學生請沿用原平台的帳號與密碼。", reviewNote: '本輪檢視：登入入口位置、題型導覽、中文寫作與展示標示。長篇介紹與題目內容暫保留中文，導覽及入口提供三語預覽。', demo: '互動示範 · 分數、圖表與報告為展示資料，不會錄音、正式批改或保存學習紀錄。', enter: '進入正式平台 ↗', nav: ['首頁總覽', '8 大口說', '七大寫作', '中文寫作', '核心理念', '學習軌跡與 CEFR', '各級教師方案', '研發團隊與試用'] },
    en: { preview: 'Design preview · Production unchanged', current: 'View current live site ↗', language: 'Language', login: 'Sign in', hero: 'Choose your practice. Find your voice.', intro: 'Already have an account? Enter your learning platform, or explore the demonstrations below.', speakEntry: 'Enter Speaking', writeEntry: 'Enter Writing', accountRole: 'Sign in; your role is detected automatically', writingModes: 'English and Chinese writing', accountNote: 'Teachers and administrators who used the same email on both platforms should use their Writing password. Students can keep using their original login for each platform.', chineseLink: 'Explore Chinese writing and dedicated AI feedback →', choose: 'Choose your platform', entryDescription: 'Choose Speaking or Writing, then sign in with your account and password. Your role is detected automatically.', speakLogin: 'Speaking sign-in ↗', writeLogin: 'English / Chinese writing sign-in ↗', realNote: "Teachers and administrators who used the same email on both platforms should use their Writing password. Students can keep using their original login for each platform.", reviewNote: 'Review the entry placement, navigation, Chinese writing and demo labels. Navigation and entry controls have three-language previews; detailed content remains in Chinese.', demo: 'Interactive demo · Scores, charts and reports are examples. No recording, real grading or learning records are saved.', enter: 'Open the live platform ↗', nav: ['Home', '8 speaking types', 'English writing', 'Chinese writing', 'Teaching approach', 'Learning & CEFR', 'For teachers', 'Team & trial'] },
    vi: { preview: 'Bản thiết kế thử · Chưa thay trang chính', current: 'Xem trang đang hoạt động ↗', language: 'Ngôn ngữ', login: 'Đăng nhập', hero: 'Chọn bài luyện tập. Bắt đầu thể hiện.', intro: 'Đã có tài khoản? Vào nền tảng học tập hoặc xem các ví dụ bên dưới.', speakEntry: 'Vào phần Nói', writeEntry: 'Vào phần Viết', accountRole: 'Đăng nhập; hệ thống tự nhận diện vai trò', writingModes: 'Viết tiếng Anh và tiếng Trung', accountNote: 'Giáo viên và quản trị viên dùng cùng email trên cả hai nền tảng hãy đăng nhập bằng mật khẩu phần Viết. Học viên tiếp tục dùng tài khoản và mật khẩu cũ của từng nền tảng.', chineseLink: 'Tìm hiểu viết tiếng Trung và phản hồi AI riêng →', choose: 'Chọn nền tảng', entryDescription: 'Chọn Nói hoặc Viết rồi nhập tài khoản và mật khẩu. Hệ thống tự nhận diện vai trò.', speakLogin: 'Đăng nhập phần Nói ↗', writeLogin: 'Đăng nhập viết Anh / Trung ↗', realNote: "Giáo viên và quản trị viên dùng cùng email trên cả hai nền tảng hãy đăng nhập bằng mật khẩu phần Viết. Học viên tiếp tục dùng tài khoản và mật khẩu cũ của từng nền tảng.", reviewNote: 'Xem bố trí đăng nhập, điều hướng, viết tiếng Trung và nhãn minh họa. Điều hướng và cổng vào có ba ngôn ngữ; nội dung chi tiết vẫn bằng tiếng Trung.', demo: 'Minh họa tương tác · Điểm, biểu đồ và báo cáo là dữ liệu mẫu. Không ghi âm, chấm bài thật hoặc lưu kết quả.', enter: 'Mở nền tảng chính ↗', nav: ['Trang chủ', '8 dạng nói', 'Viết tiếng Anh', 'Viết tiếng Trung', 'Phương pháp', 'Tiến trình & CEFR', 'Dành cho giáo viên', 'Nhóm & dùng thử'] },
  };
  let locale = 'zh';
  const dialog = document.getElementById('platform-entry');
  document.getElementById('preview-language').setAttribute('aria-label', '介面語言 / Language');
  document.addEventListener('pointerdown', () => { delete document.documentElement.dataset.keyboardFocus; }, { passive: true });
  document.addEventListener('keydown', event => {
    if (['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) document.documentElement.dataset.keyboardFocus = 'true';
  });
  const navKeys = ['home', 'speaking', 'writing', 'chinese', 'pedagogy', 'analytics', 'teachers', 'contact'];
  function applyLanguage(next) {
    locale = dictionary[next] ? next : 'zh';
    document.documentElement.lang = { zh: 'zh-Hant', en: 'en', vi: 'vi' }[locale];
    try {
      const platformLocale = locale === 'zh' ? 'zh-TW' : locale;
      localStorage.setItem('outwise-home-locale', platformLocale);
      localStorage.setItem('sw.locale', platformLocale);
      if (locale !== 'vi') {
        localStorage.setItem('writewise-global-locale', platformLocale);
        localStorage.setItem('writewise-student-locale', platformLocale);
        localStorage.setItem('writewise-teacher-locale', platformLocale);
      }
    } catch { /* The selected language still works without persistence. */ }
    document.querySelectorAll('[data-i18n]').forEach(element => {
      const text = dictionary[locale][element.dataset.i18n];
      if (text) element.textContent = text;
    });
    document.querySelectorAll('#desktopNavTabs [data-page]').forEach(element => {
      element.textContent = dictionary[locale].nav[navKeys.indexOf(element.dataset.page)];
    });
    if (window.HomeI18n) window.HomeI18n.setLocale(locale);
  }
  document.getElementById('preview-language').addEventListener('change', event => applyLanguage(event.target.value));
  for (const id of ['labSection', 'AnalyticsSection']) {
    const host = document.getElementById(id);
    const note = document.createElement('div');
    note.className = 'preview-demo-note';
    const text = document.createElement('span'); text.dataset.i18n = 'demo';
    const entry = document.createElement('button'); entry.type = 'button'; entry.dataset.openEntry = ''; entry.dataset.i18n = 'enter';
    note.append(text, entry); host.prepend(note);
  }
  document.getElementById('runLiveEvalBtn').textContent = '更新口說示範試算';
  document.getElementById('runWritingEvalBtn').textContent = '更新寫作示範試算';
  document.getElementById('wbTimerToggleBtn').insertAdjacentText('afterend', ' 示範倒數，沒有錄音');
  document.querySelectorAll('#heroSection [data-page] .text-xs.font-semibold').forEach(element => { element.textContent = '查看介紹 →'; });
  document.addEventListener('click', event => {
    const open = event.target.closest('[data-open-entry]');
    if (open) {
      const destination = { speaking: '/speaking/login', writing: '/speaking/writing/login' }[open.dataset.openEntry];
      if (destination) {
        window.location.assign(destination);
        return;
      }
      dialog.querySelectorAll('[data-platform]').forEach(link => link.dataset.selected = String(link.dataset.platform === open.dataset.openEntry));
      dialog.showModal();
    }
    const page = event.target.closest('[data-page]');
    if (page && PAGE_META[page.dataset.page] && location.hash !== '#' + page.dataset.page) {
      history.pushState(null, '', '#' + page.dataset.page);
    }
  });
  const restorePage = () => navigateToPage(PAGE_META[location.hash.slice(1)] ? location.hash.slice(1) : 'home');
  window.addEventListener('popstate', restorePage);
  window.addEventListener('hashchange', restorePage);
  const chineseHints = { 1: '先交代事情發生的背景，以及你原本的想法。', 2: '挑選一個具體事件，說明對方的觀點如何影響你。', 3: '依序安排背景、轉折與反思，檢查段落銜接。' };
  const hint = document.getElementById('chinese-hint');
  document.querySelectorAll('[data-chinese-hint]').forEach(button => button.addEventListener('click', () => {
    const collapse = button.getAttribute('aria-expanded') === 'true';
    document.querySelectorAll('[data-chinese-hint]').forEach(item => item.setAttribute('aria-expanded', 'false'));
    button.setAttribute('aria-expanded', String(!collapse));
    hint.hidden = collapse; hint.textContent = collapse ? '' : chineseHints[button.dataset.chineseHint];
  }));
  const draft = document.getElementById('chinese-draft');
  draft.addEventListener('input', () => document.getElementById('chinese-count').textContent = (draft.value.match(/\p{Script=Han}|[A-Za-z]+(?:[-'][A-Za-z]+)*/gu) || []).length);
  document.querySelectorAll('[data-chinese-ai]').forEach(button => button.addEventListener('click', () => {
    document.getElementById('chinese-ai-note').textContent = draft.value.trim()
      ? '這是介面示範，未送出任何 AI 請求。正式平台會依老師設定提供中文專用建議或評分。'
      : '請先輸入文章以體驗操作流程。此示範不會送出批改。';
  }));
  let savedLocale = 'zh';
  try {
    const stored = localStorage.getItem('outwise-home-locale') || localStorage.getItem('writewise-global-locale');
    savedLocale = stored === 'en' || stored === 'vi' ? stored : 'zh';
  } catch { /* Continue with the default when browser storage is unavailable. */ }
  document.getElementById('preview-language').value = savedLocale;
  applyLanguage(savedLocale);
  restorePage();
  const reducedPageMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const contentSections = {
    home: 'heroSection', speaking: 'labSection', writing: 'labSection',
    chinese: 'chinesePreviewSection', pedagogy: 'coreTechSection',
    analytics: 'AnalyticsSection', teachers: 'schoolStageSection', contact: 'teamContactSection',
  };
  const navigateWithoutMotion = navigateToPage;
  let pageMotion;
  navigateToPage = function (pageKey) {
    const previous = state.currentPage;
    navigateWithoutMotion(pageKey);
    if (previous === state.currentPage) return;
    pageMotion?.cancel();
    const section = document.getElementById(contentSections[state.currentPage]);
    if (!reducedPageMotion.matches && section?.animate) {
      pageMotion = section.animate([
        { opacity: 0.8, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ], { duration: 240, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
    }
  };
  reducedPageMotion.addEventListener('change', event => { if (event.matches) pageMotion?.cancel(); });
  const nav = document.getElementById('desktopNavTabs');
  const pageButtons = [...nav.querySelectorAll('[data-page]')];
  const indicator = document.createElement('span');
  indicator.className = 'preview-nav-indicator';
  indicator.setAttribute('aria-hidden', 'true');
  indicator.dataset.ready = 'false';
  nav.append(indicator);
  let pendingIndicator = 0;
  function updateIndicator() {
    cancelAnimationFrame(pendingIndicator);
    pendingIndicator = requestAnimationFrame(() => {
      const active = pageButtons.find(button => button.dataset.page === state.currentPage);
      if (!active) return;
      // Offsets are in layout pixels, so the pill stays aligned when the page is scaled with CSS zoom.
      indicator.style.width = `${active.offsetWidth}px`;
      indicator.style.height = `${active.offsetHeight}px`;
      indicator.style.transform = `translate(${active.offsetLeft}px, ${active.offsetTop}px)`;
      pageButtons.forEach(button => {
        if (button === active) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
      });
      requestAnimationFrame(() => { indicator.dataset.ready = 'true'; });
    });
  }
  new MutationObserver(updateIndicator).observe(nav, { subtree: true, attributes: true, attributeFilter: ['class'] });
  const sizeObserver = new ResizeObserver(updateIndicator);
  sizeObserver.observe(nav);
  pageButtons.forEach(button => sizeObserver.observe(button));
  updateIndicator();
});
