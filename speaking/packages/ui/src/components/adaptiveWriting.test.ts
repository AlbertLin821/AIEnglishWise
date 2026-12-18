import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AdaptiveWritingEditor } from './AdaptiveWritingEditor.js';
import {
  diagnosisText,
  editorHints,
  legacyScaffolds,
  readPromptText,
  scaffolds,
  scaffoldLabel,
  taskDescription,
  usedHintLabels,
  validPracticeHints,
  type Translate,
  type WritingSequence,
} from './adaptiveWriting.js';

describe('teacher prompt import', () => {
  it('keeps line breaks and Unicode in an editable UTF-8 prompt', async () => {
    const file = new File(['\uFEFF  Describe Taipei.\r\nMention 大稻埕.\r\n'], 'prompt.TXT');
    await expect(readPromptText(file)).resolves.toBe('Describe Taipei.\nMention 大稻埕.');
  });

  it('never truncates prompts at the field limit', async () => {
    const prompt = '字'.repeat(3000);
    await expect(readPromptText(new File([prompt], 'ok.txt'))).resolves.toBe(prompt);
    await expect(readPromptText(new File([prompt + 'x'], 'long.txt'))).rejects.toThrow(
      'promptLength',
    );
  });

  it('rejects binary, non-UTF-8, empty and non-text files', async () => {
    for (const file of [
      new File(['a\0b'], 'binary.txt'),
      new File([new Uint8Array([0xff])], 'bad.txt'),
      new File([' \r\n'], 'empty.txt'),
      new File(['plain text'], 'wrong.pdf'),
    ]) {
      await expect(readPromptText(file)).rejects.toThrow();
    }
  });
});

const zh: Translate = (text) => text;
const teacherForm = (initial?: WritingSequence) =>
  renderToStaticMarkup(
    createElement(AdaptiveWritingEditor, {
      t: zh,
      rooms: [{ id: 'A', name: 'Class A' }],
      publish: () => {},
      initial,
    }),
  );

describe('teacher writing criteria', () => {
  it('offers one common target, defaulting to 4, and four fields for every practice', () => {
    const html = teacherForm();
    expect(html).toContain('name="threshold"');
    expect(html).toContain('value="4" selected=""');
    expect(scaffolds.map((key) => scaffoldLabel(key, zh))).toEqual([
      '任務完成',
      '連貫與銜接',
      '詞彙',
      '文法',
    ]);
    for (const key of scaffolds) {
      expect(html).toContain('name="practice-1-' + key + '"');
      expect(html).toContain('name="practice-2-' + key + '"');
      expect(html).not.toContain('name="pre-' + key + '"');
      expect(html).not.toContain('name="post-' + key + '"');
    }
  });

  it('keeps current hints editable and rejects incomplete or malformed AI drafts', () => {
    const hints = ['task', 'transition', 'vocabulary', 'grammar'];
    expect(editorHints({ prompt: 'Write.', hints, variants: [] })).toEqual({
      editable: hints,
      reference: [],
    });
    expect(validPracticeHints(hints)).toBe(true);
    for (const invalid of [
      undefined,
      hints.slice(1),
      [...hints, 'extra'],
      ['a', 'b', 'c', ' '],
      ['a', 'b', 'c', 1],
      ['a', 'b', 'c', 'x'.repeat(1001)],
    ]) {
      expect(validPracticeHints(invalid)).toBe(false);
    }
  });

  it('keeps older hints for reference without reassigning them to a new criterion', () => {
    const original = { prompt: 'Main prompt.', hints: ['who', 'what', 'how'] };
    const numbered = editorHints(original);
    expect(numbered.reference.map((item) => item.kind)).toEqual([undefined, undefined, undefined]);
    const typed = editorHints({ ...original, variants: [] });
    expect(typed.reference.map((item) => item.kind)).toEqual(legacyScaffolds);
    expect(typed.editable).toEqual(['', '', '', '']);
    const html = teacherForm({
      room: 'A',
      title: 'Copy',
      threshold: 3,
      steps: [
        { prompt: 'Before', hints: [] },
        {
          ...original,
          variants: [
            {
              ...original,
              prompt: 'Alternative prompt.',
              focus: 'organization',
              difficulty: 'standard',
            },
          ],
        },
        { prompt: 'After', hints: [] },
      ],
    });
    expect(html).toContain('value="3" selected=""');
    expect(html).toContain('Alternative prompt.');
    expect(html).toContain('組織寫作 · how');
    expect(html).toContain('原練習重點與難度 · 組織寫作 · 標準');
    expect(html).toContain('請重新選擇重點與難度');
    for (const key of scaffolds) expect(html).toContain('name="variant-0-' + key + '"');
  });
});

describe('writing practice history', () => {
  it('shows all unmet criteria and handles a fully successful attempt with no next focus', () => {
    const diagnosis = { reasonZh: '原因', reasonEn: 'Reason', threshold: 4 };
    expect(
      diagnosisText(
        { ...diagnosis, priority: ['grammaticalRangeAccuracy', 'lexicalResource'] },
        zh,
      ),
    ).toBe('未達標項目 · 文法、詞彙 · 達標門檻 4/5\n原因');
    expect(diagnosisText({ ...diagnosis, priority: [] }, zh)).toBe('四項皆已達標 · 達標門檻 4/5');
    expect(diagnosisText({ ...diagnosis, priority: [], unscored: true }, zh)).toBe(
      '已評分項目均達標 · 達標門檻 4/5',
    );
    expect(taskDescription({ difficulty: 'challenge' }, zh)).toBe('進階');
  });

  it('pairs an opened fourth hint with its actual category, even in a reordered assignment', () => {
    expect(
      usedHintLabels(
        {
          hintKinds: [
            'grammaticalRangeAccuracy',
            'taskCompletion',
            'coherenceCohesion',
            'lexicalResource',
          ],
          opened: 0b1001,
          hints: ['verbs', 'word choice'],
        },
        zh,
      ),
    ).toEqual(['文法 · verbs', '詞彙 · word choice']);
  });

  it('keeps old priority lists distinct from unmet criteria', () => {
    expect(
      diagnosisText(
        {
          priority: ['content', 'understanding', 'organization'],
          reasonZh: '原因',
          reasonEn: 'Reason',
        },
        zh,
      ),
    ).toBe('AI 建議優先練習 · 內容整理\n原因');
    expect(taskDescription({ focus: 'organization', difficulty: 'guided' }, zh)).toBe(
      '基礎 · 段落組織',
    );
  });
});
