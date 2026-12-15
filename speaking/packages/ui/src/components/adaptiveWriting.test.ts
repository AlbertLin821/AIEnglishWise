import { describe, expect, it } from 'vitest';
import { readPromptText } from './adaptiveWriting.js';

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
