// The Gemini call and the parsing of its answer for the admin help chat. Uses the global fetch (or
// one passed in) so tests can mock it. The key never leaves this file's caller: it is not logged
// and not returned.
export const MODEL = 'gemini-3.8-flash';
export const TIMEOUT_MS = 9000; // Netlify stops a synchronous function at 10 s
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

const SORRY = "Sorry, I didn't get that. Please say it again.";

export function buildGeminiBody({ system, messages, image }) {
  const contents = messages.map((m) => ({ role: m.role === 'model' ? 'model' : 'user', parts: [{ text: m.text }] }));
  if (image) {
    for (let i = contents.length - 1; i >= 0; i--) {
      if (contents[i].role === 'user') {
        contents[i].parts.push({ inlineData: { mimeType: image.mimeType, data: image.data } });
        break;
      }
    }
  }
  return {
    systemInstruction: { parts: [{ text: system }] },
    contents,
    generationConfig: {
      responseMimeType: 'application/json',
      maxOutputTokens: 4096,
      thinkingConfig: { thinkingLevel: 'low' },
    },
  };
}

/** The first JSON object in a text, tolerating ``` fences and chatter around it. */
export function extractJson(text) {
  const t = String(text || '').replace(/```(?:json)?/gi, '');
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a === -1 || b <= a) return null;
  try {
    return JSON.parse(t.slice(a, b + 1));
  } catch {
    return null;
  }
}

export function parseAnswer(data) {
  const parts = (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
  const text = parts.filter((p) => p && !p.thought && typeof p.text === 'string').map((p) => p.text).join('').trim();
  const obj = extractJson(text);
  if (obj && typeof obj.reply === 'string' && Array.isArray(obj.changes)) return { reply: obj.reply, changes: obj.changes };
  if (obj && typeof obj.reply === 'string') return { reply: obj.reply, changes: [] };
  return { reply: text || SORRY, changes: [] };
}

/**
 * Asks Gemini. Resolves to { ok: true, reply, changes } or { ok: false, error: 'slow' | 'model-<status>' }.
 */
export async function askGemini({ apiKey, system, messages, image, fetchImpl = fetch, timeoutMs = TIMEOUT_MS }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(buildGeminiBody({ system, messages, image })),
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, error: 'model-' + res.status };
    const data = await res.json();
    return { ok: true, ...parseAnswer(data) };
  } catch (e) {
    if (e && e.name === 'AbortError') return { ok: false, error: 'slow' };
    return { ok: false, error: 'model-0' };
  } finally {
    clearTimeout(timer);
  }
}
