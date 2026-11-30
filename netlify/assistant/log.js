// The chat log: every question, the answer, the changes it offered and what Ivan did with them, so
// the prompt can be improved later. Stored in Netlify Blobs (store "assistant-log"), one key per
// record. Read it with `node scripts/chat-log.mjs` (docs/admin-for-agents.md, section 9).
// Logging is best effort: a slow or broken store never blocks or breaks the chat.
import { connectLambda, getStore } from '@netlify/blobs';

export const STORE = 'assistant-log';
const MAX = 4000; // characters kept per text

const cut = (s) => (typeof s === 'string' ? s.slice(0, MAX) : s);

/** A sortable key: time first, so a listing comes out in order. */
export function newLogId(now = new Date()) {
  return now.toISOString().replace(/[:.]/g, '-') + '-' + Math.random().toString(36).slice(2, 8);
}

function store(event) {
  try {
    connectLambda(event);
  } catch {
    /* not on Netlify (tests, local): getStore below throws and we skip */
  }
  return getStore(STORE);
}

/** Writes one record. Resolves to true/false, never rejects, gives up after `timeoutMs`. */
export async function writeLog(event, key, record, timeoutMs = 1500) {
  let t;
  try {
    const s = store(event);
    const put = s.setJSON(key, record).then(() => true, () => false);
    const timer = new Promise((resolve) => { t = setTimeout(() => resolve(false), Math.max(100, timeoutMs)); });
    return await Promise.race([put, timer]);
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

/** The record for one question and answer. */
export function exchangeRecord({ user, messages, image, out, ms, model }) {
  const last = messages[messages.length - 1] || {};
  return {
    kind: 'exchange',
    at: new Date().toISOString(),
    user: (user && user.email) || null,
    question: cut(last.text || ''),
    hadPhoto: !!image,
    turns: messages.length,
    reply: out.ok ? cut(out.reply) : null,
    changes: out.ok ? out.changes : [],
    error: out.ok ? null : out.error,
    ms,
    model,
  };
}

const EVENTS = ['shown', 'yes', 'no', 'done', 'failed'];
const strList = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string').slice(0, 20).map(cut) : []);

/** What the browser reports after an answer: the preview it showed and what Ivan pressed. */
export function eventRecord({ user, log }) {
  if (!log || typeof log.id !== 'string' || !/^[0-9TZ-]+-[a-z0-9]+$/.test(log.id) || !EVENTS.includes(log.event)) return null;
  return {
    key: log.id + '.' + log.event + '-' + Date.now().toString(36),
    record: {
      kind: 'event',
      at: new Date().toISOString(),
      user: (user && user.email) || null,
      id: log.id,
      event: log.event,
      lines: strList(log.lines),
      errors: strList(log.errors),
      message: cut(typeof log.message === 'string' ? log.message : ''),
    },
  };
}
