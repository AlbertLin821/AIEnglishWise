import { signInDetour } from './entryGuard';

async function bootstrap() {
  const entry = window.location.pathname;
  const detour = signInDetour(entry, window.location.search, localStorage);
  if (detour) {
    window.location.replace(detour);
    return;
  }
  if (entry === '/') {
    window.location.replace('/home/index.html' + window.location.search + window.location.hash);
    return;
  }
  if (entry === '/writing') {
    window.location.replace('/speaking/login?platform=writing');
    return;
  }
  if (/^\/teacher\/(overview|dashboard)\/?$/.test(entry) && localStorage.getItem('token')) {
    void import('./api').then(({ dashboardApi }) =>
      Promise.allSettled([dashboardApi.getStats(), dashboardApi.getOverview()]),
    ).catch(() => {});
  }
  // Stylesheets load in one fixed order. App.tsx imports ./styles/global first (index.css, polish.css,
  // astryx.css, aienglishwise-theme.css) and the staff chunk imports ./styles/staff, which pulls in
  // ./styles/global before its own sheets. Never import a stylesheet from here with import(): sheets
  // requested side by side land in a different order on every reload.
  const app = import('./App.tsx');
  const dashboard = /^\/teacher\/(overview|dashboard|exams|classes|publications|results|questions|credits|teachers|students|cheat|ai-queue|security|system|password-requests|adaptive|outcomes)\/?$/.test(entry)
    ? import('./pages/teacher/TeacherDashboard') : undefined;
  const [{ default: App }, { default: DesignProvider }, { default: StartupBoundary }, { createRoot }, { StrictMode, createElement }, initial] = await Promise.all([
    app, import('./components/DesignProvider'), import('./components/StartupBoundary'), import('react-dom/client'), import('react'), dashboard,
  ]);

  createRoot(document.getElementById('root')!).render(
    createElement(StrictMode, null, createElement(StartupBoundary, null, createElement(DesignProvider, null, createElement(App, { Dashboard: initial?.default })))),
  );
}
void bootstrap().catch(() => {
  const root = document.getElementById('root');
  if (!root) return;
  const section = document.createElement('section');
  section.className = 'startup-shell';
  section.setAttribute('role', 'alert');
  const title = document.createElement('h1'); title.textContent = 'AIEnglishWise';
  const message = document.createElement('p'); message.textContent = '頁面載入失敗，請確認網路連線後重新載入。';
  const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = '重新載入 / Reload';
  retry.onclick = () => window.location.reload();
  section.append(title, message, retry);
  root.replaceChildren(section);
});
export {};
