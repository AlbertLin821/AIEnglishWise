import { describe, expect, it } from 'vitest';

import { ready, render } from '../roster/testkit';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { MonitorRow, type MonitorItem } from './StaffMonitor';

const STATES = { FAILED: '處理失敗', SCORED: '已評分', TRANSCRIBED: '已轉錄' };
const zh = (text: string) => text;

function row(patch: Partial<MonitorItem>): MonitorItem {
  const base = { id: 'r1', date: '2026-12-18T09:05:01.000Z', name: '王小明', task: '朗讀短文', status: 'SCORED', className: '三年一班', exam: '期末考' };
  const item = { ...base, ...patch };
  return { ...item, original: item };
}

function html(item: MonitorItem, incidents = false) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ul>
        <MonitorRow row={item} incidents={incidents} locale="zh-TW" states={STATES} label={zh} />
      </ul>
    </QueryClientProvider>,
  );
}

describe('MonitorRow', () => {
  it('puts every status in the same kind of cell, so the column lines up', async () => {
    await ready;
    for (const status of ['SCORED', 'TRANSCRIBED', 'FAILED']) {
      const cells = html(row({ status })).match(/data-cell="status"/g) ?? [];
      expect(cells).toHaveLength(1);
    }
    expect(html(row({ status: 'SCORED' }))).toContain('已評分');
    expect(html(row({ status: 'SCORED' }))).not.toContain('<button');
  });

  it('makes a failed status the button that looks up the reason, with no second button beside it', async () => {
    await ready;
    const out = html(row({ status: 'FAILED' }));
    expect(out.match(/<button/g)).toHaveLength(1);
    // Both wordings are in the one button: the state at rest, the action under the pointer.
    expect(out).toMatch(/<button[^>]*aria-label="處理失敗，查詢原因"/);
    expect(out).toContain('data-rest');
    expect(out).toContain('data-act');
    expect(out).not.toContain('查詢失敗原因');
  });

  it('explains at once when a failed recording has no class to look it up by', async () => {
    await ready;
    const out = html(row({ status: 'FAILED', className: undefined }));
    expect(out).not.toContain('<button');
    expect(out).toContain('未能核對這筆錄音');
  });

  it('leaves a failed incident as a plain status', async () => {
    await ready;
    expect(html(row({ status: 'FAILED' }), true)).not.toContain('<button');
  });
});
