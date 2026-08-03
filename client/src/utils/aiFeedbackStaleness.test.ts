import { describe, expect, it } from 'vitest';
import { isAiFeedbackOutdated } from './aiFeedbackStaleness';

describe('isAiFeedbackOutdated', () => {
  it('marks feedback stale after the answer changes', () => {
    expect(isAiFeedbackOutdated('feedback', 'Original answer', 'Edited answer')).toBe(true);
  });

  it('keeps feedback valid for the exact answer it evaluated', () => {
    expect(isAiFeedbackOutdated('feedback', 'Same answer', 'Same answer')).toBe(false);
  });
});
