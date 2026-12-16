import { beforeAll, describe, expect, it } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { renderToStaticMarkup } from 'react-dom/server';
import { i18nOptions } from '@speakingwise/i18n';
import type { SpeakWiseResult } from '@speakingwise/shared';
import { PracticeScaffolds, usePracticeScaffolds } from './PracticeScaffolds';

const i18n = createInstance();
beforeAll(async () => { await i18n.init({ ...i18nOptions, lng: 'zh-TW' }); });

function render({ preTest = false, canPreview = true, matching = false, beforeRecording = true, result = null }: {
  preTest?: boolean; canPreview?: boolean; matching?: boolean; beforeRecording?: boolean;
  result?: SpeakWiseResult | null;
} = {}) {
  const client = new QueryClient();
  client.setQueryData(['scaffolds', undefined, 'task', 2], { preTest, canPreview, result });
  function Scaffold() {
    const state = usePracticeScaffolds('task', 2, false);
    return <PracticeScaffolds state={state} matching={matching} beforeRecording={beforeRecording} />;
  }
  return renderToStaticMarkup(<I18nextProvider i18n={i18n}>
    <QueryClientProvider client={client}><Scaffold /></QueryClientProvider>
  </I18nextProvider>);
}

describe('Optional baseline hints', () => {
  it('requires eligibility and an unstarted free response', () => {
    expect(render()).toContain('依前測看提示');
    expect(render({ preTest: true })).not.toContain('<button');
    expect(render({ canPreview: false })).not.toContain('<button');
    expect(render({ matching: true })).not.toContain('<button');
    expect(render({ beforeRecording: false })).not.toContain('<button');
    expect(render({ result: { version: '3.0', kind: 2, status: 'independent' } })).not.toContain('<button');
  });

  it('renders a saved preview in place of the button', () => {
    const output = render({ canPreview: false, result: { version: '3.0', kind: 5, status: 'ready',
      student: { quote: '', hint_zh: '想想原因', hint_en: 'Think of a reason.', cue_en: '' } } });
    expect(output).toContain('Think of a reason.');
    expect(output).not.toContain('<button');
    expect(output).not.toContain('undefined');
  });
});
