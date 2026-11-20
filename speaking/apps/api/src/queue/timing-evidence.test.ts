import { describe,expect,it } from 'vitest';
import { timingEvidence } from './timing-evidence.js';
describe('recognizer timing estimates',()=>{
  const transcript={text:'I enjoy reading.',language:'en',provider:'fixture-stt',segments:[],words:[{word:'I',start:0,end:0.2,confidence:null},{word:'enjoy',start:0.5,end:0.8,confidence:null},{word:'reading',start:0.9,end:1.5,confidence:null}]};
  it('never fabricates timings from text or zero placeholders',()=>{
    expect(timingEvidence({...transcript,words:[]},2000)).toBeNull();
    expect(timingEvidence({...transcript,words:transcript.words.map(row=>({...row,start:0,end:0}))},2000)).toBeNull();
  });
  it('reports explicit STT estimates without claiming pronunciation or altering scores',()=>{
    expect(timingEvidence(transcript,2000)).toMatchObject({source:'recognizer_word_timestamps',estimatedWordsPerMinute:120,pauses:[{start:0.2,end:0.5}],pronunciation:'not_assessed',stress:'not_assessed'});
  });
  it('rejects impossible durations and overlapping timestamps',()=>{
    expect(timingEvidence(transcript,1)).toBeNull();
    expect(timingEvidence({...transcript,words:[transcript.words[0]!,{...transcript.words[1]!,start:0.1},transcript.words[2]!] },2000)).toBeNull();
  });
});
