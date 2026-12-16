import { describe, expect, it } from 'vitest';
import { draftSystemPrompt, draftToTask } from './task-draft.js';

describe('task drafts', () => {
  it('maps interview questions and model answer sentences into editor fields', () => {
    const task = draftToTask('TAKE_INTERVIEW', {
      title: 'Campus food', prompt: 'A student reporter asks about campus food.',
      questions: ['What do you usually eat?', 'Why?'], modelAnswer: ['I usually eat noodles.', 'They are cheap.'],
    });
    expect(task.content).toEqual({ questions: [{ no: 1, text: 'What do you usually eat?' }, { no: 2, text: 'Why?' }] });
    expect(task.modelAnswer).toHaveLength(2);
  });

  it('builds the table and repeat sentences for the types that need them', () => {
    expect(draftToTask('RESPOND_USING_INFORMATION', {
      title: 'Agenda', prompt: 'A caller asks about a workshop.', table: { columns: ['Time', 'Event'], rows: [['9:00', 'Welcome']] },
      questions: ['When does it start?'], modelAnswer: ['It starts at nine.'],
    }).content).toMatchObject({ material: { type: 'table', columns: ['Time', 'Event'], rows: [['9:00', 'Welcome']] } });
    expect(draftToTask('LISTEN_AND_REPEAT', { title: 'Museum', prompt: 'At a museum.', sentences: ['Welcome.', 'Tickets are here.'], modelAnswer: ['Welcome.'] }).content)
      .toEqual({ sentences: [{ index: 1, text: 'Welcome.' }, { index: 2, text: 'Tickets are here.' }], totalSentences: 2 });
  });

  it('rejects drafts that miss required parts or contain links or markup', () => {
    expect(() => draftToTask('READ_ALOUD', { title: 'x', prompt: 'Read it.', modelAnswer: ['A.'] })).toThrow(/text/);
    expect(() => draftToTask('EXPRESS_OPINION', { title: 'x', prompt: 'See https://example.com', modelAnswer: ['A.'] })).toThrow();
    expect(() => draftToTask('EXPRESS_OPINION', { title: '<b>x</b>', prompt: 'Why?', modelAnswer: ['A.'] })).toThrow();
  });

  it('names the type and level in the instructions', () => {
    expect(draftSystemPrompt('IELTS_PART_3', 'B2')).toMatch(/IELTS_PART_3[\s\S]*CEFR B2[\s\S]*followUp/);
  });
});

describe('task draft tables', () => {
  it('accepts a table sent as rows with the header first', () => {
    expect(draftToTask('RESPOND_USING_INFORMATION', {
      title: 'Agenda', prompt: 'A caller asks.', table: [['Time', 'Event'], ['9:00', 'Welcome']], questions: ['When?'], modelAnswer: ['At nine.'],
    }).content).toMatchObject({ material: { columns: ['Time', 'Event'], rows: [['9:00', 'Welcome']] } });
  });
});
