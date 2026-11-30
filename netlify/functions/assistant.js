// The proxy behind the admin help chat. It only talks to Gemini: every write to the site happens in
// the editor's browser with their own login (see docs/admin-for-agents.md, section 9). It needs a
// logged-in Identity user, like deploy.js, and holds no GitHub token.
// ESM, not `exports.handler`: see the note in deploy.js.
import { buildSystemPrompt } from '../assistant/prompt.js';
import { askGemini, MODEL } from '../assistant/gemini.js';
import { writeLog, newLogId, exchangeRecord, eventRecord } from '../assistant/log.js';

const MAX_BODY = 5 * 1024 * 1024;
const MAX_MESSAGES = 30;
const MAX_TEXT = 4000;
const MAX_IMAGE = 4 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const json = (statusCode, obj) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) });
const tooBig = () => json(400, { error: 'too-big' });

export async function handler(event, context) {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: '' };

  const user = context.clientContext && context.clientContext.user;
  if (!user) return json(401, { error: 'not-logged-in' });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return json(503, { error: 'no-key' });

  const raw = event.body || '';
  const size = event.isBase64Encoded ? Math.ceil((raw.length * 3) / 4) : Buffer.byteLength(raw, 'utf8');
  if (size > MAX_BODY) return tooBig();

  let body;
  try {
    body = JSON.parse(event.isBase64Encoded ? Buffer.from(raw, 'base64').toString('utf8') : raw);
  } catch {
    return json(400, { error: 'bad-request' });
  }
  // The browser reports what Ivan did with an answer (preview shown, Yes, No, done, failed).
  if (body && body.log) {
    const ev = eventRecord({ user, log: body.log });
    if (!ev) return json(400, { error: 'bad-request' });
    await writeLog(event, ev.key, ev.record);
    return { statusCode: 204, body: '' };
  }

  if (!body || !Array.isArray(body.messages) || !body.messages.length) return json(400, { error: 'bad-request' });

  const messages = body.messages.slice(-MAX_MESSAGES);
  while (messages.length && messages[0] && messages[0].role === 'model') messages.shift(); // Gemini wants a user turn first
  if (!messages.length) return json(400, { error: 'bad-request' });
  for (const m of messages) {
    if (!m || (m.role !== 'user' && m.role !== 'model') || typeof m.text !== 'string') return json(400, { error: 'bad-request' });
    if (m.text.length > MAX_TEXT) return tooBig();
  }

  const image = body.image || null;
  if (image) {
    if (!IMAGE_TYPES.includes(image.mimeType) || typeof image.data !== 'string') return tooBig();
    if (image.data.length > MAX_IMAGE) return tooBig();
  }

  const system = buildSystemPrompt({ files: body.files || {}, venues: body.venues || [], guide: body.guide || '' });
  const started = Date.now();
  const out = await askGemini({ apiKey, system, messages, image });
  const ms = Date.now() - started;
  // Netlify stops the function at 10 s and Gemini may use up to 9, so the log gets what is left.
  const logId = newLogId();
  await writeLog(event, logId, exchangeRecord({ user, messages, image, out, ms, model: MODEL }), 9600 - ms);
  if (!out.ok) return json(out.error === 'slow' ? 504 : 502, { error: out.error, logId });
  return json(200, { reply: out.reply, changes: out.changes, logId });
}
