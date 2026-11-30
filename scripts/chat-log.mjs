#!/usr/bin/env node
// Prints the admin help chat log (Netlify Blobs store "assistant-log"): each question, the answer,
// the changes it offered, and what Ivan did (shown / yes / no / done / failed).
//
//   node scripts/chat-log.mjs            last 50 questions
//   node scripts/chat-log.mjs --all      everything
//   node scripts/chat-log.mjs --json     raw records, one per line (for analysis)
//
// Needs a Netlify token with access to the site: NETLIFY_AUTH_TOKEN, or the logged-in netlify CLI.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { getStore } from '@netlify/blobs';

const SITE_ID = '629c19a1-92ee-4359-9e29-c888e879a9d6';
const STORE = 'assistant-log';

function token() {
  if (process.env.NETLIFY_AUTH_TOKEN) return process.env.NETLIFY_AUTH_TOKEN;
  for (const p of [`${homedir()}/.config/netlify/config.json`, `${homedir()}/Library/Preferences/netlify/config.json`]) {
    try {
      const cfg = JSON.parse(readFileSync(p, 'utf8'));
      const t = cfg.users?.[cfg.userId]?.auth?.token;
      if (t) return t;
    } catch { /* try the next one */ }
  }
  throw new Error('No Netlify token: set NETLIFY_AUTH_TOKEN or run `netlify login`.');
}

const args = process.argv.slice(2);
const store = getStore({ name: STORE, siteID: SITE_ID, token: token() });
const { blobs } = await store.list();
const keys = blobs.map((b) => b.key).sort();
const exchanges = keys.filter((k) => !k.includes('.'));
const shown = args.includes('--all') ? exchanges : exchanges.slice(-50);

for (const id of shown) {
  const rec = await store.get(id, { type: 'json' });
  const events = [];
  for (const k of keys.filter((k) => k.startsWith(id + '.'))) events.push(await store.get(k, { type: 'json' }));
  if (args.includes('--json')) {
    console.log(JSON.stringify({ id, ...rec, events }));
    continue;
  }
  console.log(`\n=== ${rec.at}  ${rec.user || '?'}  ${rec.ms} ms${rec.hadPhoto ? '  [photo]' : ''}`);
  console.log(`Q: ${rec.question}`);
  console.log(rec.error ? `ERROR: ${rec.error}` : `A: ${rec.reply}`);
  if (rec.changes && rec.changes.length) console.log(`Offered: ${JSON.stringify(rec.changes)}`);
  for (const e of events) {
    const extra = [...(e.lines || []), ...(e.errors || []).map((x) => `can't: ${x}`), e.message].filter(Boolean).join(' | ');
    console.log(`  -> ${e.event}${extra ? ': ' + extra : ''}`);
  }
}
console.error(`\n${exchanges.length} questions in the log, ${shown.length} shown.`);
