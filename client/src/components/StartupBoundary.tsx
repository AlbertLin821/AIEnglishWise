import { Component, type ReactNode } from 'react';

export default class StartupBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <section className="startup-shell" role="alert">
      <h1>AIEnglishWise</h1>
      <h2>頁面未能載入</h2>
      <p>請確認網路連線，再重新載入。你的資料不會因此刪除。</p>
      <button type="button" onClick={() => window.location.reload()}>重新載入 / Reload</button>
    </section>;
  }
}
