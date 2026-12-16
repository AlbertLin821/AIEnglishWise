import { ConfigService } from '@nestjs/config';
import { Agent, fetch as campusFetch } from 'undici';
import { assess } from './adaptive';
import { NKUST_BASE_URL, writingAiFetch } from './nkust-fetch';
import { PracticeDraftGenerator } from './questions/practice-question-draft';
import { ScoringService } from './scoring/scoring.service';

jest.mock('undici', () => ({
  Agent: jest.fn(),
  fetch: jest.fn((...args: Parameters<typeof fetch>) => globalThis.fetch(...args)),
}));

const campus = { NKUST_AI_API_KEY: 'primary-fixture', NKUST_AI_MODEL: 'campus-model' };
const backup = { OPENAI_API_KEY: 'backup-fixture', AI_MODEL: 'gpt-4o-mini' };
const reply = (value: unknown) => Response.json({ choices: [{ message: { content: JSON.stringify(value) } }] });
const unavailable = () => Response.json({ error: { message: 'Service unavailable' } }, { status: 503 });

afterEach(() => jest.restoreAllMocks());

it('reuses a connection-only deadline on the exact campus host and preserves each caller signal', async () => {
  const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(reply({}));
  const init = { method: 'POST', signal: AbortSignal.timeout(60000) };
  await writingAiFetch(NKUST_BASE_URL, init);
  await writingAiFetch(new URL(NKUST_BASE_URL + '/chat/completions'), init);
  expect(Agent).toHaveBeenCalledTimes(1);
  expect(Agent).toHaveBeenCalledWith({ connect: { timeout: 3000 } });
  expect(campusFetch).toHaveBeenCalledTimes(2);
  const dispatcher = jest.mocked(Agent).mock.instances[0];
  for (const [, options] of fetch.mock.calls) {
    expect(options?.signal).toBe(init.signal);
    expect(options).toHaveProperty('dispatcher', dispatcher);
  }
  for (const url of ['https://api.openai.com/v1', 'https://www.iai.nkust.edu.tw.example.org/v1', 'https://campus.example/']) {
    await writingAiFetch(url, init);
    expect(fetch.mock.lastCall?.[1]).toBe(init);
    expect(fetch.mock.lastCall?.[1]).not.toHaveProperty('dispatcher');
  }
});

it('tries NKUST first on every batch and immediately switches to the backup on a retryable failure', async () => {
  jest.replaceProperty(process, 'env', { ...campus, ...backup });
  const fetch = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(unavailable())
    .mockResolvedValueOnce(reply({ sessions: [] }))
    .mockResolvedValueOnce(reply({ sessions: [] }));
  const service = new ScoringService({} as never, new ConfigService());
  const delay = jest.spyOn(service, 'delay' as never).mockResolvedValue(undefined as never);
  const run = () => service['callBatchGradingModel']('Grade the writing task.');
  await expect(run()).resolves.toMatchObject({ modelUsed: backup.AI_MODEL });
  await expect(run()).resolves.toMatchObject({ modelUsed: campus.NKUST_AI_MODEL });
  expect(delay).not.toHaveBeenCalled();
  expect(fetch.mock.calls.map(([url]) => new URL(String(url)).hostname)).toEqual([
    'www.iai.nkust.edu.tw', 'api.openai.com', 'www.iai.nkust.edu.tw',
  ]);
  expect(fetch.mock.calls[0][1]).toHaveProperty('dispatcher');
  expect(fetch.mock.calls[1][1]).not.toHaveProperty('dispatcher');
});

it('keeps ordinary batch retries if the campus provider is the only one available', async () => {
  jest.replaceProperty(process, 'env', { ...campus });
  const fetch = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(unavailable())
    .mockResolvedValueOnce(reply({ sessions: [] }));
  const service = new ScoringService({} as never, new ConfigService());
  const delay = jest.spyOn(service, 'delay' as never).mockResolvedValue(undefined as never);
  await expect(service['callBatchGradingModel']('Grade the task.')).resolves.toMatchObject({
    modelUsed: campus.NKUST_AI_MODEL,
  });
  expect(delay).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('shares the dispatcher across adaptive and draft calls and keeps the backup validation retry', async () => {
  jest.replaceProperty(process, 'env', { ...campus, ...backup });
  const advice = { corrections: [{ original: 'goes', fix: 'go', reason: 'Agreement', examples: ['I go home.'] }] };
  const fetch = jest.spyOn(globalThis, 'fetch')
    .mockRejectedValueOnce(new Error('Connection failed'))
    .mockResolvedValueOnce(reply({ corrections: [] }))
    .mockResolvedValueOnce(reply(advice))
    .mockResolvedValueOnce(reply({
      content: 'Should we walk home? Explain your choice.',
      hints: ['State your choice.', 'Give a reason.', 'Link your ideas.', 'Answer the whole task.'],
      suggestedWordCount: '80-120',
    }));
  await expect(assess('Write about your day.', 'I goes home.', true, false, null))
    .resolves.toMatchObject({ model: backup.AI_MODEL });
  await expect(new PracticeDraftGenerator().generate(1, { type: 'essay_writing', level: 'B1', keywords: 'walking' }))
    .resolves.toMatchObject({ model: campus.NKUST_AI_MODEL });
  expect(fetch.mock.calls.map(([, options]) => Boolean(options && 'dispatcher' in options))).toEqual([
    true, false, false, true,
  ]);
});
