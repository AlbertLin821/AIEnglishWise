import { describe, expect, it, vi } from 'vitest';

import { createAiGateway, createSyntheticGateway, withFallback } from './index.js';
import { SCORE_SCHEMA } from './schema.js';

describe('SpeakWise JSON assessments', () => {
  it('separates instructions from the transcript and tries the backup after an incomplete response', async () => {
    const fetchMock=vi.fn()
      .mockResolvedValueOnce(Response.json({choices:[{finish_reason:'length',message:{content:'{}'}}]}))
      .mockResolvedValueOnce(Response.json({choices:[{finish_reason:'stop',message:{content:'{"status":"review"}'}}]}));
    vi.stubGlobal('fetch',fetchMock);
    try {
      const gateway=createAiGateway({provider:'auto',nkustApiKey:'campus',openaiApiKey:'backup'});
      const payload={answer:'sample speech'};
      expect(await gateway.generateJson!('Return JSON',payload)).toMatchObject({provider:'openai',result:{status:'review'}});
      expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).toMatchObject({
        store:false,response_format:{type:'json_object'},
        messages:[{role:'system',content:'Return JSON'},{role:'user',content:JSON.stringify(payload)}],
      });
    } finally {vi.unstubAllGlobals();}
  });
  it('supports Gemini JSON without falling back to a synthetic score',async()=>{
    const fetchMock=vi.fn()
      .mockResolvedValueOnce(Response.json({candidates:[{content:{parts:[{text:'{"status":"retest"}'}]}}]}))
      .mockResolvedValueOnce(Response.json({candidates:[]}));
    vi.stubGlobal('fetch',fetchMock);
    try {
      const gateway=createAiGateway({provider:'gemini',geminiApiKey:'test'});
      expect(await gateway.generateJson!('Return JSON',{})).toMatchObject({provider:'gemini',result:{status:'retest'}});
      expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toMatchObject({
        systemInstruction:{parts:[{text:'Return JSON'}]},generationConfig:{responseMimeType:'application/json'},
      });
      await expect(gateway.generateJson!('Return JSON',{})).rejects.toThrow();
    } finally {vi.unstubAllGlobals();}
  });
});

describe('評分 schema', () => {
  it('OpenAI strict 模式要求 required 涵蓋所有 properties', () => {
    const properties = Object.keys(SCORE_SCHEMA.properties);

    for (const key of properties) {
      expect(SCORE_SCHEMA.required, key).toContain(key);
    }
  });
});

describe('合成供應者', () => {
  it('逐字稿明確標示為 synthetic', async () => {
    const gateway = createSyntheticGateway();
    const result = await gateway.transcribe({
      audio: Buffer.alloc(32000),
      mimeType: 'audio/webm',
      locale: 'zh-TW',
    });

    expect(result.provider).toBe('synthetic');
    expect(result.text).toContain('合成供應者');
    expect(result.segments.length).toBeGreaterThan(0);
  });

  it('評分結果標示為 synthetic 且不給假分數', async () => {
    const gateway = createSyntheticGateway();
    const result = await gateway.score({
      transcript: 'hello world',
      taskType: 'IELTS_PART_1',
      prompt: 'Do you work or are you a student?',
      locale: 'zh-TW',
    });

    expect(result.provider).toBe('synthetic');
    expect(result.overall).toBe(0);
    expect(result.improvements.length).toBeGreaterThan(0);
    expect(result.improvements.join(' ')).toContain('合成供應者');
  });
});

describe('gateway 選擇', () => {
  it('tries NKUST before the independent OpenAI backup', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: JSON.stringify({
        overall_evaluation: 'Clear reading.',
        dimension_scores: ['complexity', 'accuracy', 'fluency', 'pragmaticsCohesion'].map(
          dimension => ({ dimension, score: 4, comment: 'Clear.', evidence: '1' }),
        ),
        revision_feedback: [],
        revision_exception: 'Single word reading has no applicable revisions.',
      }) } }] }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const gateway = createAiGateway({ provider: 'gemini', nkustApiKey: 'campus', nkustModel: 'campus-model', openaiApiKey: 'backup', openaiModel: 'gpt-4o-mini' });
      const result = await gateway.score({ transcript: 'Hello', taskType: 'READ_ALOUD', prompt: 'Hello', locale: 'en' });
      expect(fetchMock.mock.calls[0][0]).toBe('https://www.iai.nkust.edu.tw/aihub/v1/chat/completions');
      expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer campus');
      expect(fetchMock.mock.calls[1][0]).toBe('https://api.openai.com/v1/chat/completions');
      expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer backup');
      expect(result.cafp?.dimensions.map(row => row.evidence)).toEqual(Array(4).fill('Hello'));
      expect(result.model).toBe('gpt-4o-mini');
      expect(result.provider).toBe('openai');
    } finally { vi.unstubAllGlobals(); }
  });
  it('falls back on provider failure and preserves the actual provider metadata', async () => {
    const failed = { ...createSyntheticGateway(), score: vi.fn().mockRejectedValue(new Error('quota')), transcribe: vi.fn().mockRejectedValue(new Error('unavailable')) };
    const backup = createSyntheticGateway();
    const gateway = withFallback(failed, backup);
    expect((await gateway.score({ transcript: 'Hello', taskType: 'READ_ALOUD', prompt: 'Hello', locale: 'en' })).provider).toBe('synthetic');
    expect((await gateway.transcribe({ audio: Buffer.alloc(4), mimeType: 'audio/wav', locale: 'en' })).provider).toBe('synthetic');
    await expect(withFallback(failed, failed).score({ transcript: '', taskType: '', prompt: '', locale: 'en' })).rejects.toThrow('quota');
  });
  it('identifies transcripts produced by the campus service', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ text: 'Hello' })));
    try {
      const gateway = createAiGateway({ provider: 'auto', nkustApiKey: 'campus', nkustTranscriptionModel: 'Asr' });
      const result = await gateway.transcribe({ audio: Buffer.alloc(16), mimeType: 'audio/wav', locale: 'en' });
      expect(result.provider).toBe('nkust');
    } finally { vi.unstubAllGlobals(); }
  });
  it('沒有金鑰時退回合成供應者', () => {
    const gateway = createAiGateway({ provider: 'gemini' });

    expect(gateway.name).toBe('synthetic');
  });

  it('有 Gemini 金鑰時使用 gemini', () => {
    const gateway = createAiGateway({
      provider: 'gemini',
      geminiApiKey: 'test-key',
      geminiModel: 'gemini-2.5-flash',
    });

    expect(gateway.name).toBe('gemini');
  });

  it('有 OpenAI 金鑰時使用 openai', () => {
    const gateway = createAiGateway({
      provider: 'openai',
      openaiApiKey: 'test-key',
    });

    expect(gateway.name).toBe('openai');
  });

  it('auto 模式會選有金鑰的那一個', () => {
    expect(createAiGateway({ provider: 'auto', openaiApiKey: 'k' }).name).toBe('openai');
    expect(createAiGateway({ provider: 'auto', geminiApiKey: 'k' }).name).toBe('gemini');
  });

  it('auto 模式兩把鑰匙都有時優先 Gemini', () => {
    const gateway = createAiGateway({
      provider: 'auto',
      geminiApiKey: 'k',
      openaiApiKey: 'k',
    });

    expect(gateway.name).toBe('gemini');
  });

  it('指定供應者但沒有金鑰時退回合成供應者', () => {
    const gateway = createAiGateway({ provider: 'openai' });

    expect(gateway.name).toBe('synthetic');
  });
});
