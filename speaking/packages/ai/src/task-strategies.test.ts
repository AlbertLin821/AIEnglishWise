import { describe, expect, it } from 'vitest';
import { TASK_TYPES } from '@speakingwise/shared';
import { TASK_STRATEGIES } from './task-strategies.js';
import { buildScorePrompt } from './schema.js';
describe('ten-type CAFP strategies',()=>{
  it.each(TASK_TYPES)('maps %s to its own criteria while retaining evidence and audio limits',taskType=>{
    const prompt=buildScorePrompt({taskType,transcript:'I enjoy reading.',prompt:'Describe your experience.',locale:'en'});
    expect(prompt).toContain(TASK_STRATEGIES[taskType]);
    expect(prompt).toContain('exact nonempty excerpt');
    expect(prompt).toContain('Do not claim measured pronunciation');
  });
  it('does not introduce an eleventh type or omit one',()=>expect(Object.keys(TASK_STRATEGIES).sort()).toEqual([...TASK_TYPES].sort()));
});
