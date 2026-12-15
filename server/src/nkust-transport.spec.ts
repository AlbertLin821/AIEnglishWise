import { ConfigService } from '@nestjs/config';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { ScoringService } from './scoring/scoring.service';

// Use actual HTTP for both SDK clients. A mocked fetch cannot catch a transport
// rejecting the SDK's Content-Length before sending a single byte on Node 22.
it('posts multibyte revision requests through the SDK and native fetch', async () => {
  const requests: Array<{ declared: number; actual: number }> = [];
  const server = createServer(async (req, res) => {
    let length = 0;
    for await (const chunk of req) length += chunk.length;
    requests.push({ declared: Number(req.headers['content-length']), actual: length });
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ score: 80, feedback: 'ZH: 你的例子很具體，請說明原因。' }) } }],
    }));
  });
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Missing test listener');
    const baseURL = 'http://127.0.0.1:' + addr.port + '/v1';
    const service = new ScoringService({} as never, new ConfigService({
      CHINESE_AI_API_KEY: 'fixture', CHINESE_AI_MODEL: 'fixture', CHINESE_AI_BASE_URL: baseURL,
      OPENAI_API_KEY: '', NKUST_AI_API_KEY: '', GEMINI_API_KEY: '',
    }));
    const result = await service.scoreChineseAI('請針對寫作給予具體建議。');
    expect(result.feedback).toContain('說明原因');
    const response = await fetch(baseURL, { method: 'POST', body: '模擬第二次請求' });
    await response.text();
    expect(requests).toHaveLength(2);
    for (const row of requests) {
      expect(row.actual).toBeGreaterThan(0);
      expect(row.declared).toBe(row.actual);
    }
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
