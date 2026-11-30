import { describe, it, expect, vi, afterEach } from 'vitest';

const blobs = vi.hoisted(() => ({ setJSON: vi.fn(async () => undefined) }));
vi.mock('@netlify/blobs', () => ({ connectLambda: vi.fn(), getStore: vi.fn(() => ({ setJSON: blobs.setJSON })) }));

const USER = { email: 'ivan@example.com' };
const ctx = (user: unknown = USER) => ({ clientContext: user ? { user } : {} });
const post = (body: unknown, extra: Record<string, unknown> = {}) => ({
  httpMethod: 'POST',
  body: typeof body === 'string' ? body : JSON.stringify(body),
  ...extra,
});
const baseBody = () => ({
  messages: [{ role: 'user', text: 'move Noah to 5' }],
  files: {},
  venues: [],
  guide: 'Guide text',
});
const geminiReply = (parts: unknown[]) => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts } }] }) });

async function run(event: any, context: any, { key = 'test-key', fetchImpl }: { key?: string | null; fetchImpl?: any } = {}) {
  const saved = process.env.GEMINI_API_KEY;
  if (key === null) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = key;
  const mockFetch = fetchImpl || vi.fn().mockResolvedValue(geminiReply([{ text: '{"reply":"ok","changes":[]}' }]));
  vi.stubGlobal('fetch', mockFetch);
  try {
    const mod = await import('../netlify/functions/assistant.js');
    const result = await mod.handler(event, context);
    return { result, mockFetch, body: result.body ? JSON.parse(result.body) : null };
  } finally {
    if (saved === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = saved;
    vi.unstubAllGlobals();
    vi.resetModules();
  }
}

afterEach(() => { vi.useRealTimers(); blobs.setJSON.mockReset(); blobs.setJSON.mockImplementation(async () => undefined); });

describe('assistant function', () => {
  it('GET returns 405', async () => {
    const { result } = await run({ httpMethod: 'GET' }, ctx());
    expect(result.statusCode).toBe(405);
  });

  it('POST without a logged-in user returns 401 not-logged-in', async () => {
    const { result, body, mockFetch } = await run(post(baseBody()), ctx(null));
    expect(result.statusCode).toBe(401);
    expect(body.error).toBe('not-logged-in');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('no GEMINI_API_KEY returns 503 no-key', async () => {
    const { result, body } = await run(post(baseBody()), ctx(), { key: null });
    expect(result.statusCode).toBe(503);
    expect(body.error).toBe('no-key');
  });

  it('too big: body, message text, image type and image size all return 400 too-big', async () => {
    const cases: any[] = [
      post('x'.repeat(5 * 1024 * 1024 + 1)),
      post({ ...baseBody(), messages: [{ role: 'user', text: 'a'.repeat(4001) }] }),
      post({ ...baseBody(), image: { mimeType: 'image/gif', data: 'AAAA' } }),
      post({ ...baseBody(), image: { mimeType: 'image/jpeg', data: 'A'.repeat(4 * 1024 * 1024 + 1) } }),
    ];
    for (const ev of cases) {
      const { result, body, mockFetch } = await run(ev, ctx());
      expect(result.statusCode).toBe(400);
      expect(body.error).toBe('too-big');
      expect(mockFetch).not.toHaveBeenCalled();
    }
  });

  it('keeps only the last 30 messages', async () => {
    const messages = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? 'model' : 'user', text: 'm' + i }));
    const { mockFetch } = await run(post({ ...baseBody(), messages }), ctx());
    const sent = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(sent.contents.length).toBeLessThanOrEqual(30);
    expect(sent.contents[0].role).toBe('user');
    expect(sent.contents[sent.contents.length - 1].parts[0].text).toBe('m39');
  });

  it('happy path: fenced JSON from the model comes back as { reply, changes }', async () => {
    const text = 'Sure!\n```json\n{"reply":"I will move it. Press Yes, do it.","changes":[{"type":"move_promo","day":"Tuesday","id":"x","position":5}]}\n```';
    const { result, body } = await run(post(baseBody()), ctx(), { fetchImpl: vi.fn().mockResolvedValue(geminiReply([{ text }])) });
    expect(result.statusCode).toBe(200);
    expect(body.reply).toBe('I will move it. Press Yes, do it.');
    expect(body.changes).toEqual([{ type: 'move_promo', day: 'Tuesday', id: 'x', position: 5 }]);
  });

  it('skips thought parts', async () => {
    const parts = [{ text: 'secret reasoning {"reply":"wrong","changes":[]}', thought: true }, { text: '{"reply":"right","changes":[]}' }];
    const { body } = await run(post(baseBody()), ctx(), { fetchImpl: vi.fn().mockResolvedValue(geminiReply(parts)) });
    expect(body.reply).toBe('right');
  });

  it('falls back to the raw text, then to a sorry line, when the answer is not JSON', async () => {
    const raw = await run(post(baseBody()), ctx(), { fetchImpl: vi.fn().mockResolvedValue(geminiReply([{ text: '  Just words  ' }])) });
    expect(raw.body).toMatchObject({ reply: 'Just words', changes: [] });
    const empty = await run(post(baseBody()), ctx(), { fetchImpl: vi.fn().mockResolvedValue(geminiReply([])) });
    expect(empty.body.reply).toMatch(/Sorry/);
    expect(empty.body.changes).toEqual([]);
  });

  it('a Gemini 500 returns 502 model-500', async () => {
    const { result, body } = await run(post(baseBody()), ctx(), { fetchImpl: vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }) });
    expect(result.statusCode).toBe(502);
    expect(body.error).toBe('model-500');
  });

  it('an aborted call returns 504 slow', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    const { result, body } = await run(post(baseBody()), ctx(), { fetchImpl: vi.fn().mockRejectedValue(abort) });
    expect(result.statusCode).toBe(504);
    expect(body.error).toBe('slow');
  });

  it('really aborts a call that takes longer than 9 seconds', async () => {
    vi.useFakeTimers();
    const hang = vi.fn((_url: string, init: any) => new Promise((_res, rej) => {
      init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    }));
    const pending = run(post(baseBody()), ctx(), { fetchImpl: hang });
    await vi.advanceTimersByTimeAsync(9100);
    const { result } = await pending;
    expect(result.statusCode).toBe(504);
  });

  it('sends the model id, the key header, the image on the last user message and JSON mode', async () => {
    const event = post({
      ...baseBody(),
      messages: [{ role: 'user', text: 'first' }, { role: 'model', text: 'answer' }, { role: 'user', text: 'with photo' }],
      image: { mimeType: 'image/png', data: 'QUJD' },
    });
    const { mockFetch, result } = await run(event, ctx(), { key: 'sekret-123' });
    expect(result.statusCode).toBe(200);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toContain('gemini-3.8-flash:generateContent');
    expect(init.headers['x-goog-api-key']).toBe('sekret-123');
    const sent = JSON.parse(init.body);
    expect(sent.generationConfig.responseMimeType).toBe('application/json');
    expect(sent.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'low' });
    expect(sent.generationConfig.temperature).toBeUndefined();
    expect(sent.contents[2].parts[1]).toEqual({ inlineData: { mimeType: 'image/png', data: 'QUJD' } });
    expect(sent.contents[0].parts).toHaveLength(1);
    expect(sent.systemInstruction.parts[0].text).toContain('Guide text');
    expect(JSON.stringify(result)).not.toContain('sekret-123');
  });
});

describe('chat log', () => {
  it('logs each question with its answer and returns the log id', async () => {
    const reply = '{"reply":"Moving it","changes":[{"type":"move_promo","day":"Tuesday","id":"x","position":5}]}';
    const { result, body } = await run(post(baseBody()), ctx(), { fetchImpl: vi.fn().mockResolvedValue(geminiReply([{ text: reply }])) });
    expect(result.statusCode).toBe(200);
    expect(blobs.setJSON).toHaveBeenCalledTimes(1);
    const [key, rec] = blobs.setJSON.mock.calls[0] as any[];
    expect(key).toBe(body.logId);
    expect(rec).toMatchObject({ kind: 'exchange', user: 'ivan@example.com', question: 'move Noah to 5', reply: 'Moving it', hadPhoto: false, model: 'gemini-3.8-flash' });
    expect(rec.changes).toHaveLength(1);
  });

  it('a broken log store never breaks the chat', async () => {
    blobs.setJSON.mockImplementation(async () => { throw new Error('store down'); });
    const { result, body } = await run(post(baseBody()), ctx());
    expect(result.statusCode).toBe(200);
    expect(body.reply).toBe('ok');
  });

  it('logs a failed Gemini call too', async () => {
    const { result } = await run(post(baseBody()), ctx(), { fetchImpl: vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }) });
    expect(result.statusCode).toBe(502);
    expect((blobs.setJSON.mock.calls[0] as any[])[1]).toMatchObject({ kind: 'exchange', reply: null, error: 'model-500' });
  });

  it('stores what Ivan did with an answer, without calling Gemini', async () => {
    const id = '2026-11-30T05-30-00-000Z-abc123';
    const { result, mockFetch } = await run(post({ log: { id, event: 'shown', lines: ['Tuesday: Noah moves from 1 to 5'], errors: [] } }), ctx());
    expect(result.statusCode).toBe(204);
    expect(mockFetch).not.toHaveBeenCalled();
    const [key, rec] = blobs.setJSON.mock.calls[0] as any[];
    expect(key.startsWith(id + '.shown-')).toBe(true);
    expect(rec).toMatchObject({ kind: 'event', id, event: 'shown', lines: ['Tuesday: Noah moves from 1 to 5'] });
  });

  it('rejects a bad log event, and needs a login', async () => {
    const bad = await run(post({ log: { id: '../x', event: 'yes' } }), ctx());
    expect(bad.result.statusCode).toBe(400);
    const odd = await run(post({ log: { id: '2026-11-30T05-30-00-000Z-abc123', event: 'hack' } }), ctx());
    expect(odd.result.statusCode).toBe(400);
    const anon = await run(post({ log: { id: '2026-11-30T05-30-00-000Z-abc123', event: 'yes' } }), ctx(null));
    expect(anon.result.statusCode).toBe(401);
    expect(blobs.setJSON).not.toHaveBeenCalled();
  });
});
