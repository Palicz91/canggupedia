import { readFileSync, readdirSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { buildSystemPrompt } from '../netlify/assistant/prompt.js';
import { promosForDay } from '../src/lib/promo-days';

const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

function realInput() {
  const files: Record<string, any> = {};
  for (const f of ['daily-promos', 'happy-hours', 'deals', 'events', 'home', 'categories']) files[`src/data/${f}.json`] = read(`src/data/${f}.json`);
  for (const a of ['canggu', 'uluwatu']) files[`src/data/venue-order/${a}.json`] = read(`src/data/venue-order/${a}.json`);
  const venues: any[] = [];
  for (const section of readdirSync('src/data/venues')) {
    for (const file of readdirSync(`src/data/venues/${section}`).filter((f) => f.endsWith('.json'))) {
      const v = read(`src/data/venues/${section}/${file}`);
      venues.push({ id: v.id, name: v.name, location: v.location, category: v.category, subcategory: v.subcategory, featured: !!v.featured });
    }
  }
  return { files, venues, guide: readFileSync('docs/ivan-guide.md', 'utf8') };
}

const NOW = Date.UTC(2026, 10, 30, 12, 0, 0); // Monday 30 Nov 2026, 20:00 in Bali

describe('buildSystemPrompt', () => {
  const input = realInput();
  const prompt = buildSystemPrompt(input, NOW);

  it('lists Tuesday promos in website order', () => {
    const f = input.files['src/data/daily-promos.json'];
    const first = promosForDay(f.daily_promos, f.promo_order, 'Tuesday')[0];
    const line = prompt.split('\n').find((l) => l.startsWith('1. [' + first.id + ']'));
    expect(line, 'first Tuesday promo line').toBeTruthy();
    expect(prompt.indexOf('\nTuesday:')).toBeGreaterThan(-1);
    expect(prompt.indexOf(line!)).toBeGreaterThan(prompt.indexOf('\nTuesday:'));
  });

  it('follows promo_order when it exists', () => {
    const f = structuredClone(input.files['src/data/daily-promos.json']);
    const ids = promosForDay(f.daily_promos, undefined, 'Tuesday').map((p: any) => p.id);
    const last = ids[ids.length - 1];
    f.promo_order = { Tuesday: [last] };
    const p = buildSystemPrompt({ ...input, files: { ...input.files, 'src/data/daily-promos.json': f } }, NOW);
    expect(p).toContain('1. [' + last + ']');
  });

  it('contains the guide, the date in Bali, the change types and the venues', () => {
    expect(prompt).toContain(input.guide.trim());
    expect(prompt).toContain('Monday 2026-11-30');
    expect(prompt).toContain('"type":"move_promo"');
    expect(prompt).toContain('"type":"update_home"');
    expect(prompt).toContain(`[${input.venues[0].id}]`);
    expect(prompt).toContain('Reply ONLY with JSON');
  });

  it('has no image links and stays small', () => {
    expect(prompt).not.toMatch(/\/images\//);
    expect(prompt).not.toMatch(/https?:\/\//);
    expect(prompt.length).toBeLessThan(60000);
  });

  it('is deterministic for a fixed date', () => {
    expect(buildSystemPrompt(input, NOW)).toBe(prompt);
  });
});
