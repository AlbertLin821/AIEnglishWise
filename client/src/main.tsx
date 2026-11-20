async function bootstrap() {
  const entry = window.location.pathname;
  if (entry === '/writing') {
    window.location.replace('/speaking/writing/login');
    return;
  }
  const [{ default: App }, { default: DesignProvider }, { createRoot }, { StrictMode, createElement }] = await Promise.all([
    import('./App.tsx'), import('./components/DesignProvider'), import('react-dom/client'), import('react'),
  ]);
  await import('./styles/astryx.css');
  createRoot(document.getElementById('root')!).render(
    createElement(StrictMode, null, createElement(DesignProvider, null, createElement(App))),
  );
}
void bootstrap();
export {};
