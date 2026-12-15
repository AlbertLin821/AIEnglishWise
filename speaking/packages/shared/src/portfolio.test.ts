import { describe, expect, it } from 'vitest';
import { portfolioDocument, type PortfolioData } from './portfolio.js';

const report: PortfolioData = {
  name: 'Test learner',
  platform: 'Speaking',
  generatedAt: '2026-12-15T01:00:00Z',
  items: [{
    id: 'one', title: 'Interview', mode: 'practice', startedAt: null, submittedAt: null,
    sections: [{
      title: 'Response 1', prompt: 'Describe your project.', score: '4 / 5',
      response: 'Model: my own design; Prompt: describe a house',
      feedback: 'Your examples were clear.\n\nModel: internal-id; Prompt: rubric-version',
      versions: [],
    }],
  }],
};

describe('learning portfolio', () => {
  it.each(['zh-TW', 'en', 'vi'] as const)('keeps learner content and omits service details in %s', locale => {
    const html = portfolioDocument(report, locale);
    expect(html).toContain('Your examples were clear.');
    expect(html).toContain('my own design');
    expect(html).not.toContain('internal-id');
    expect(html).not.toContain('rubric-version');
    expect(html).not.toContain('<footer>');
  });

  it('leaves other feedback intact', () => {
    const html = portfolioDocument({ ...report, platform: 'Writing' }, 'en');
    expect(html).toContain(report.items[0]!.sections[0]!.feedback);
  });
});
