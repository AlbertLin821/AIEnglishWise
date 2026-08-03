import { describe, expect, it } from 'vitest';
import { structuredPlainTextToHtml } from './questionRichText';

describe('structuredPlainTextToHtml', () => {
  it('turns one-line packed bullets into a vertical ul', () => {
    const input =
      '• 描述圖片中人物正在進行的動作。 • 自然使用 create 與 task，表達「為作業建立／規劃」的意思。 • 可使用現在進行式 be + V-ing 描述正在發生的動作';
    const html = structuredPlainTextToHtml(input);
    expect(html).toContain('<ul>');
    expect(html.match(/<li>/g)?.length).toBe(3);
    expect(html).toContain('描述圖片中人物正在進行的動作。');
    expect(html).toContain('自然使用 create 與 task');
    expect(html).toContain('可使用現在進行式');
  });

  it('keeps multiline bullets as separate list items', () => {
    const input = ['• 第一點', '• 第二點', '• 第三點'].join('\n');
    const html = structuredPlainTextToHtml(input);
    expect(html.match(/<li>/g)?.length).toBe(3);
  });
});
