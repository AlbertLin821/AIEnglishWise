document.addEventListener('DOMContentLoaded', () => {
  const dictionary = {
    zh: { preview: '設計測試版 · 尚未套用正式首頁', current: '查看現有正式首頁 ↗', language: '介面語言', login: '登入平台', hero: '選擇你的練習，開始表達。', intro: '已有帳號可直接進入學習平台；想先了解課程，也可以瀏覽下方題型示範。', speakEntry: '進入口說平台', writeEntry: '進入寫作平台', accountRole: '帳號密碼登入，自動辨識身分', writingModes: '英文與中文寫作', accountNote: '學生、老師、管理員使用同一登入入口；口說與寫作帳號維持分開。', chineseLink: '了解中文寫作與獨立 AI 回饋 →', choose: '選擇登入平台', entryDescription: '登入後會自動辨識學生、老師或管理員身分。', speakLogin: '口說登入 ↗', writeLogin: '英文／中文寫作登入 ↗', realNote: '以上連結會另開現有正式平台。本測試頁不收集帳號密碼，也不改變正式網站。', reviewNote: '本輪檢視：登入入口位置、題型導覽、中文寫作與展示標示。長篇介紹與題目內容暫保留中文，導覽及入口提供三語預覽。', demo: '互動示範 · 分數、圖表與報告為展示資料，不會錄音、正式批改或保存學習紀錄。', enter: '進入正式平台 ↗', nav: ['首頁總覽', '8 大口說', '英文寫作', '中文寫作', '核心理念', '學習軌跡與 CEFR', '各級教師方案', '研發團隊與試用'] },
    en: { preview: 'Design preview · Production unchanged', current: 'View current live site ↗', language: 'Language', login: 'Sign in', hero: 'Choose your practice. Find your voice.', intro: 'Already have an account? Enter your learning platform, or explore the demonstrations below.', speakEntry: 'Enter Speaking', writeEntry: 'Enter Writing', accountRole: 'Sign in; your role is detected automatically', writingModes: 'English and Chinese writing', accountNote: 'Students, teachers and administrators use the same sign-in entry. Speaking and Writing accounts remain separate.', chineseLink: 'Explore Chinese writing and dedicated AI feedback →', choose: 'Choose your platform', entryDescription: 'Sign in to access your student, teacher or administrator account.', speakLogin: 'Speaking sign-in ↗', writeLogin: 'English / Chinese writing sign-in ↗', realNote: 'These links open the existing live platform in a new tab. This preview does not collect credentials or change the live site.', reviewNote: 'Review the entry placement, navigation, Chinese writing and demo labels. Navigation and entry controls have three-language previews; detailed content remains in Chinese.', demo: 'Interactive demo · Scores, charts and reports are examples. No recording, real grading or learning records are saved.', enter: 'Open the live platform ↗', nav: ['Home', 'Speaking', 'English writing', 'Chinese writing', 'Teaching', 'Progress & CEFR', 'For teachers', 'Team & trial'] },
    vi: { preview: 'Bản thiết kế thử · Chưa thay trang chính', current: 'Xem trang đang hoạt động ↗', language: 'Ngôn ngữ', login: 'Đăng nhập', hero: 'Chọn bài luyện tập. Bắt đầu thể hiện.', intro: 'Đã có tài khoản? Vào nền tảng học tập hoặc xem các ví dụ bên dưới.', speakEntry: 'Vào phần Nói', writeEntry: 'Vào phần Viết', accountRole: 'Đăng nhập; hệ thống tự nhận diện vai trò', writingModes: 'Viết tiếng Anh và tiếng Trung', accountNote: 'Học viên, giáo viên và quản trị viên dùng chung cổng đăng nhập. Tài khoản Nói và Viết vẫn tách biệt.', chineseLink: 'Tìm hiểu viết tiếng Trung và phản hồi AI riêng →', choose: 'Chọn nền tảng', entryDescription: 'Đăng nhập để vào tài khoản học viên, giáo viên hoặc quản trị viên.', speakLogin: 'Đăng nhập phần Nói ↗', writeLogin: 'Đăng nhập viết Anh / Trung ↗', realNote: 'Các liên kết mở nền tảng đang hoạt động trong thẻ mới. Bản thử không thu thập mật khẩu hoặc thay đổi trang chính.', reviewNote: 'Xem bố trí đăng nhập, điều hướng, viết tiếng Trung và nhãn minh họa. Điều hướng và cổng vào có ba ngôn ngữ; nội dung chi tiết vẫn bằng tiếng Trung.', demo: 'Minh họa tương tác · Điểm, biểu đồ và báo cáo là dữ liệu mẫu. Không ghi âm, chấm bài thật hoặc lưu kết quả.', enter: 'Mở nền tảng chính ↗', nav: ['Trang chủ', '8 dạng nói', 'Viết tiếng Anh', 'Viết tiếng Trung', 'Phương pháp', 'Tiến bộ & CEFR', 'Dành cho giáo viên', 'Nhóm & dùng thử'] },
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
  const timer = document.getElementById('wbTimerDisplay').parentElement;
  const report = document.getElementById('reportModal');
  function openReportModal() {
    report.showModal();
    report.firstElementChild.scrollTop = 0;
    document.getElementById('closeReportModalBtn').focus({ preventScroll: true });
  }
  document.getElementById('openReportBtnTop').addEventListener('click', openReportModal);
  document.getElementById('openReportBtnAnalytics').addEventListener('click', openReportModal);
  const reportTitleBar = report.firstElementChild.firstElementChild;
  new ResizeObserver(() => {
    report.style.setProperty('--report-heading-height', reportTitleBar.offsetHeight + 'px');
  }).observe(reportTitleBar);
  timer.classList.add('demo-timer');
  timer.insertAdjacentHTML('beforeend', '<span id="timerNote" role="status">示範倒數，沒有錄音</span>');
  document.getElementById('wbTimerResetBtn').setAttribute('aria-label', '重設計時');
  document.querySelectorAll('#reportModal table').forEach(table => {
    const headings = table.tHead.rows[0].cells;
    for (const row of table.tBodies[0].rows) {
      for (const col of [1, 2]) {
        const caption = document.createElement('span');
        caption.setAttribute('aria-hidden', 'true');
        caption.className = 'report-caption';
        caption.textContent = headings[col].textContent;
        row.cells[col].prepend(caption);
      }
    }
  });
  for (const slider of document.querySelectorAll('#AnalyticsSection input[type="range"]')) {
    const label = slider.previousElementSibling.firstElementChild;
    label.id = slider.id + '-label';
    slider.setAttribute('aria-labelledby', label.id);
  }
  document.querySelectorAll('#heroSection [data-page] .text-xs.font-semibold').forEach(element => { element.textContent = '查看介紹 →'; });
  document.addEventListener('click', event => {
    const open = event.target.closest('[data-open-entry]');
    if (open) {
      dialog.querySelectorAll('[data-platform]').forEach(link => link.dataset.selected = String(link.dataset.platform === open.dataset.openEntry));
      dialog.showModal();
    }
    const mail = event.target.closest('a[href^="mailto:"]');
    if (mail) { event.preventDefault(); showToast('測試版不開啟寄信。你仍可檢視洽詢草稿與聯絡資料。'); }
  });
  const restorePage = () => {
    document.querySelectorAll('dialog[open]').forEach(panel => panel.close());
    const page = location.hash.slice(1);
    navigateToPage(page === 'report' ? 'analytics' : page, true);
    if (page === 'report') openReportModal();
  };
  report.addEventListener('close', () => {
    if (location.hash === '#report' && !report.open) history.replaceState(null, '', '#analytics');
  });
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
  const draftNote = document.getElementById('chinese-ai-note');
  draft.setAttribute('aria-describedby', draftNote.id);
  draft.addEventListener('input', () => {
    document.getElementById('chinese-count').textContent = (draft.value.match(/\p{Script=Han}|[A-Za-z]+(?:[-'][A-Za-z]+)*/gu) || []).length;
    draft.removeAttribute('aria-invalid');
    draftNote.textContent = '';
  });
  document.querySelectorAll('[data-chinese-ai]').forEach(button => button.addEventListener('click', () => {
    const empty = !draft.value.trim();
    draft.setAttribute('aria-invalid', String(empty));
    if (empty) draft.focus({ preventScroll: true });
    draftNote.textContent = !empty
      ? '這是介面示範，未送出任何 AI 請求。正式平台會依老師設定提供中文專用建議或評分。'
      : '請先輸入文章以體驗操作流程。本測試頁不會送出批改。';
  }));
  applyLanguage('zh');
  restorePage();
  const reducedPageMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const contentSections = {
    home: 'heroSection', speaking: 'labSection', writing: 'labSection',
    chinese: 'chinesePreviewSection', pedagogy: 'coreTechSection',
    analytics: 'AnalyticsSection', teachers: 'schoolStageSection', contact: 'teamContactSection',
  };
  const navigateWithoutMotion = navigateToPage;
  let pageMotion;
  navigateToPage = function (pageKey, restoring) {
    const previous = state.currentPage;
    navigateWithoutMotion(pageKey, restoring);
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
  const header = document.querySelector('header');
  new ResizeObserver(() => {
    document.documentElement.style.setProperty('--home-header-height', header.offsetHeight + 'px');
  }).observe(header);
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
      const box = active.getBoundingClientRect();
      const parent = nav.getBoundingClientRect();
      indicator.style.width = `${box.width}px`;
      indicator.style.height = `${box.height}px`;
      const x = box.left - parent.left - nav.clientLeft + nav.scrollLeft;
      indicator.style.transform = `translate(${x}px, ${box.top - parent.top - nav.clientTop}px)`;
      if (box.left < parent.left || box.right > parent.right) {
        nav.scrollLeft = x - (nav.clientWidth - box.width) / 2;
      }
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
