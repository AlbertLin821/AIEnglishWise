import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  StaffBadge,
  StaffDialog,
  StaffEmpty,
  StaffField,
  StaffPageHeader,
  StaffPager,
  StaffStats,
  pageRangeText,
  pageWindow,
  usePagination,
} from './StaffPatterns.js';

describe('pageWindow', () => {
  it('gives the rows of a middle page', () => {
    expect(pageWindow(49, 25, 1)).toEqual({ page: 1, pageCount: 2, from: 1, to: 25, start: 0, end: 25 });
    expect(pageWindow(49, 25, 2)).toEqual({ page: 2, pageCount: 2, from: 26, to: 49, start: 25, end: 49 });
  });

  it('pulls a page that no longer exists back into range', () => {
    expect(pageWindow(10, 25, 4).page).toBe(1);
    expect(pageWindow(60, 25, 9)).toMatchObject({ page: 3, from: 51, to: 60 });
    expect(pageWindow(60, 25, 0).page).toBe(1);
  });

  it('reports an empty list as page 1 of 1 with no rows', () => {
    expect(pageWindow(0, 25, 1)).toEqual({ page: 1, pageCount: 1, from: 0, to: 0, start: 0, end: 0 });
  });
});

describe('StaffPager', () => {
  it('shows the range and both buttons, with the previous one off on page 1', () => {
    const html = renderToStaticMarkup(<StaffPager page={1} pageSize={25} total={49} onPage={() => {}} />);
    expect(html).toContain('第 1–25 筆，共 49 筆');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>上一頁<\/button>/);
    expect(html).toMatch(/<button type="button" class="staff-btn staff-btn--compact">下一頁<\/button>/);
    expect(html).toContain('aria-label="分頁"');
  });

  it('turns the next button off on the last page', () => {
    const html = renderToStaticMarkup(<StaffPager page={2} pageSize={25} total={49} onPage={() => {}} />);
    expect(html).toContain('第 26–49 筆，共 49 筆');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>下一頁<\/button>/);
  });

  it('renders nothing when everything fits on one page, unless asked to', () => {
    expect(renderToStaticMarkup(<StaffPager page={1} pageSize={25} total={25} onPage={() => {}} />)).toBe('');
    expect(renderToStaticMarkup(<StaffPager page={1} pageSize={25} total={3} onPage={() => {}} always />)).toContain('第 1–3 筆，共 3 筆');
  });

  it('follows the interface language', () => {
    expect(pageRangeText('en', 1, 25, 49)).toBe('1–25 of 49');
    const html = renderToStaticMarkup(<StaffPager page={1} pageSize={25} total={49} onPage={() => {}} locale="vi" />);
    expect(html).toContain('Trước');
    expect(html).toContain('Sau');
  });
});

describe('usePagination', () => {
  function Probe({ count, size }: { count: number; size?: number }) {
    const items = Array.from({ length: count }, (_, index) => index + 1);
    const paging = usePagination(items, size);
    return <output data-from={paging.from} data-to={paging.to} data-pages={paging.pageCount}>{paging.pageItems.join(',')}</output>;
  }

  it('starts on page 1 with 25 rows by default', () => {
    const html = renderToStaticMarkup(<Probe count={49} />);
    expect(html).toContain('data-from="1" data-to="25" data-pages="2"');
    expect(html).toContain('>1,2,3,');
    expect(html).not.toContain(',26<');
  });

  it('takes a page size', () => {
    expect(renderToStaticMarkup(<Probe count={5} size={2} />)).toContain('data-from="1" data-to="2" data-pages="3">1,2<');
  });
});

describe('StaffPageHeader', () => {
  it('puts the breadcrumb above one h1 and the actions after the text', () => {
    const html = renderToStaticMarkup(
      <StaffPageHeader
        title="Demo Class"
        description="32 位學生"
        breadcrumb={[{ label: '班級與學生', href: '/speaking/roster' }, { label: 'Demo Class' }]}
        actions={<button type="button" className="staff-btn staff-btn--primary">新增學生</button>}
      />,
    );
    expect(html.match(/<h1>/g)).toHaveLength(1);
    expect(html.indexOf('staff-crumbs')).toBeLessThan(html.indexOf('<h1>'));
    expect(html).toContain('<a href="/speaking/roster">班級與學生</a>');
    expect(html).toContain('<span aria-current="page">Demo Class</span>');
    expect(html).toContain('<p class="staff-heading__desc">32 位學生</p>');
    expect(html.indexOf('staff-heading__actions')).toBeGreaterThan(html.indexOf('</h1>'));
  });

  it('renders only the title when nothing else is given', () => {
    expect(renderToStaticMarkup(<StaffPageHeader title="考卷" />)).toBe(
      '<div class="staff-heading"><div class="staff-heading__text"><h1>考卷</h1></div></div>',
    );
  });

  it('lets the app render its own router link', () => {
    const html = renderToStaticMarkup(
      <StaffPageHeader title="x" breadcrumb={[{ label: '考卷', href: '/teacher/exams' }, { label: 'x' }]} link={(href, label) => <a data-router href={href}>{label}</a>} />,
    );
    expect(html).toContain('<a data-router="true" href="/teacher/exams">考卷</a>');
  });
});

describe('StaffBadge, StaffEmpty, StaffField, StaffStats', () => {
  it('marks the badge tone with a data attribute', () => {
    expect(renderToStaticMarkup(<StaffBadge tone="warn">待覆核</StaffBadge>)).toBe('<span class="staff-badge" data-tone="warn">待覆核</span>');
    expect(renderToStaticMarkup(<StaffBadge>草稿</StaffBadge>)).toContain('data-tone="neutral"');
  });

  it('renders an empty state with title, sentence and action', () => {
    const html = renderToStaticMarkup(<StaffEmpty title="還沒有考卷" description="建立第一份考卷後會列在這裡。" action={<button type="button">新增考卷</button>} plain />);
    expect(html).toContain('class="staff-empty staff-empty--plain"');
    expect(html).toContain('<p class="staff-empty__title">還沒有考卷</p>');
    expect(html).toContain('<p class="staff-empty__text">建立第一份考卷後會列在這裡。</p>');
    expect(html).toContain('<div class="staff-empty__action"><button type="button">新增考卷</button></div>');
  });

  it('writes 必填 after the label and shows the error in place of the help text', () => {
    const withHelp = renderToStaticMarkup(<StaffField label="考卷名稱" htmlFor="exam-name" required help="學生會看到這個名稱"><input id="exam-name" /></StaffField>);
    expect(withHelp).toContain('<label class="staff-field__label" for="exam-name">考卷名稱<span class="staff-field__required">必填</span></label>');
    expect(withHelp).toContain('<p class="staff-field__help" id="exam-name-help">學生會看到這個名稱</p>');
    const withError = renderToStaticMarkup(<StaffField label="考卷名稱" htmlFor="exam-name" help="x" error="請輸入考卷名稱"><input id="exam-name" /></StaffField>);
    expect(withError).toContain('<p class="staff-field__error" role="alert" id="exam-name-error">請輸入考卷名稱</p>');
    expect(withError).not.toContain('staff-field__help');
    expect(renderToStaticMarkup(<StaffField label="Name" required locale="en"><input /></StaffField>)).toContain('>Required<');
  });

  it('keeps a stat tile quiet when its value is zero', () => {
    const html = renderToStaticMarkup(<StaffStats label="今日" items={[{ label: '待覆核', value: 0 }, { label: '今日交卷', value: 12, tone: 'success' }, { label: '異常', value: '0', onClick: () => {} }]} />);
    expect(html).toContain('role="group" aria-label="今日"');
    expect(html.match(/data-zero="true"/g)).toHaveLength(2);
    expect(html).toContain('<div class="staff-stat" data-zero="false" data-tone="success"><span class="staff-stat__value">12</span><span class="staff-stat__label">今日交卷</span></div>');
    expect(html).toContain('<button type="button" class="staff-stat" data-zero="true">');
  });
});

describe('StaffDialog', () => {
  it('renders nothing inside while closed', () => {
    expect(renderToStaticMarkup(<StaffDialog open={false} title="新增班級" onClose={() => {}}>內容</StaffDialog>)).toMatch(/^<dialog class="staff-dialog" aria-labelledby="[^"]+"><\/dialog>$/);
  });

  it('has a title, a close button, a body and a footer', () => {
    const html = renderToStaticMarkup(
      <StaffDialog open title="新增班級" onClose={() => {}} wide footer={<><button type="button">取消</button><button type="submit">建立班級</button></>} onSubmit={() => {}}>
        <input name="name" />
      </StaffDialog>,
    );
    expect(html).toContain('class="staff-dialog staff-dialog--wide"');
    expect(html).toMatch(/<h2 class="staff-dialog__title" id="([^"]+)-title">新增班級<\/h2>/);
    expect(html).toContain('class="staff-dialog__close" aria-label="關閉"');
    expect(html).toContain('<form><div class="staff-dialog__body"><input name="name"/></div><div class="staff-dialog__footer"><button type="button">取消</button><button type="submit">建立班級</button></div></form>');
  });

  it('marks a confirmation so its danger button may be filled', () => {
    expect(renderToStaticMarkup(<StaffDialog open confirm title="刪除班級" onClose={() => {}}>無法復原</StaffDialog>)).toContain('class="staff-dialog staff-confirm"');
  });
});
