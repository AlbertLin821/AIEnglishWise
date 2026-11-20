import { describe, expect, it } from 'vitest';
import { phaseAt, taskUnits } from './assessment.js';
const task = { id: 'task', taskType: 'TAKE_INTERVIEW', title: 'Interview', prompt: 'Topic', content: { questions: [{ text: 'First question', answerSec: 15 }, { text: null, pending: true }, { text: 'Third question', answerSec: 30 }] }, timing: { prepareSec: 5, bufferSec: 3 } };
describe('assessment units and clock', () => {
  it('uses the verified uploaded audio duration for the listening phase', () => {
    const units = taskUnits({ ...task, content: { questions: [{ text: 'A short question' }], audio: [{ index: 0, url: '/speaking/api/task-assets/id', durationSeconds: 18.6 }] } });
    expect(units[0]?.listenSec).toBe(19);
  });
  it('preserves source question indexes instead of grading every answer as the main prompt', () => {
    expect(taskUnits(task).map((unit) => [unit.index, unit.prompt, unit.answerSec])).toEqual([[0, 'First question', 15], [2, 'Third question', 30]]);
  });
  it('uses sentence indexes even when the initial sentences are unavailable', () => {
    expect(taskUnits({ ...task, content: { sentences: [{ index: 3, text: 'Third sentence' }] } })[0]?.index).toBe(2);
  });
  it('does not expose unavailable material as a usable assessment', () => {
    expect(taskUnits({ ...task, content: { completeness: 'pending' } })).toEqual([]);
    expect(taskUnits({ ...task, taskType: 'DESCRIBE_PICTURE', content: {} })).toEqual([]);
  });
  it('anchors every phase to the same server timestamp across refreshes and exact boundaries', () => {
    const unit = { index: 0, prompt: 'Question', readSec: 2, listenSec: 3, prepareSec: 5, answerSec: 10, bufferSec: 2 };
    expect(phaseAt(unit, 1000, 2999)).toMatchObject({ phase: 'reading', remaining: 1 });
    expect(phaseAt(unit, 1000, 3000)).toMatchObject({ phase: 'listening', remaining: 3 });
    expect(phaseAt(unit, 1000, 6000)).toMatchObject({ phase: 'preparing', remaining: 5 });
    expect(phaseAt(unit, 1000, 11000)).toMatchObject({ phase: 'answering', remaining: 10 });
    expect(phaseAt(unit, 1000, 21000)).toMatchObject({ phase: 'buffer', remaining: 2 });
    expect(phaseAt(unit, 1000, 23000)).toMatchObject({ phase: 'complete', remaining: 0 });
  });
});
