import { describe, expect, it } from 'vitest';
import {
  emailAnswerBody,
  hasEmailAnswerContent,
  parseEmailAnswer,
  serializeEmailAnswer,
} from './emailAnswerFormat';

describe('emailAnswerFormat', () => {
  it('round-trips to / subject / body', () => {
    const raw = serializeEmailAnswer({
      to: 'team@example.edu',
      subject: 'Project update',
      body: 'Dear all,\n\nPlease see below.',
    });
    expect(raw).toBe(
      'To: team@example.edu\nSubject: Project update\n\nDear all,\n\nPlease see below.',
    );
    expect(parseEmailAnswer(raw)).toEqual({
      to: 'team@example.edu',
      subject: 'Project update',
      body: 'Dear all,\n\nPlease see below.',
    });
  });

  it('treats legacy plain text as body only', () => {
    expect(parseEmailAnswer('Hello class')).toEqual({
      to: '',
      subject: '',
      body: 'Hello class',
    });
    expect(emailAnswerBody('Hello class')).toBe('Hello class');
  });

  it('stores empty string when all fields blank', () => {
    expect(serializeEmailAnswer({ to: '  ', subject: '', body: '\n' })).toBe('');
    expect(hasEmailAnswerContent('To: \nSubject: \n\n')).toBe(false);
    expect(hasEmailAnswerContent('To: a@b.c\nSubject: \n\n')).toBe(true);
  });

  it('preserves spaces while typing multi-word recipients and subjects', () => {
    const raw = serializeEmailAnswer({
      to: 'Professor Chen ',
      subject: 'Question about my midterm grade ',
      body: '',
    });

    expect(parseEmailAnswer(raw)).toEqual({
      to: 'Professor Chen ',
      subject: 'Question about my midterm grade ',
      body: '',
    });
  });
});
