import { readFileSync, readdirSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const g: Record<string, any> = {};
new Function('self', readFileSync('public/admin/helpers.js', 'utf8'))(g);
new Function('self', readFileSync('public/admin/assistant-ops.js', 'utf8'))(g);
const H = g.CpHelpers;
const Ops = g.CpAssistantOps;

const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

function realState() {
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
  return { files, venues };
}

// A small world for the exact-behaviour tests.
function tiny(extra: Record<string, any> = {}) {
  return {
    files: {
      'src/data/daily-promos.json': {
        daily_promos: [
          { id: 'a', title: 'Alpha', venue: 'V-A', days: ['Tuesday'], location: 'canggu' },
          { id: 'b', title: 'Beta', venue: 'V-B', days: ['Tuesday', 'Wednesday'], location: 'canggu' },
          { id: 'c', title: 'Gamma', venue: 'V-C', days: ['Tuesday'], location: 'uluwatu' },
          { id: 'd', title: 'Delta', venue: 'V-D', days: ['Wednesday'], location: 'canggu' },
        ],
        ...extra,
      },
      'src/data/happy-hours.json': { happy_hours: [{ id: 'hh-1', venue: 'Pretty Poison', days: ['Daily'], time: '5PM - 7PM', location: 'canggu' }] },
      'src/data/deals.json': { deals: [] },
      'src/data/events.json': { events: [{ id: 'e1', title: 'Gala Night', date: '2026-12-31', location: 'canggu', venue: 'Hall' }] },
      'src/data/home.json': { title: 'T', tagline: 'G', intro: 'I', cangguImage: '/images/a.jpg', uluwatuImage: '/images/b.jpg' },
      'src/data/categories.json': {
        categories: [{ value: 'food', title: 'Food & Dining', subcategories: [{ name: 'Brunch', value: 'brunch' }, { name: 'Dinner', value: 'dinner' }] }],
      },
      'src/data/venue-order/canggu.json': { food: ['v3', 'v1'] },
      'src/data/venue-order/uluwatu.json': {},
      'src/data/venues/food/v1.json': { id: 'v1', name: 'Uma Garden', location: 'canggu', category: 'food', subcategory: ['brunch'], googleMapsUrl: 'https://maps.app.goo.gl/x' },
    } as Record<string, any>,
    venues: [
      { id: 'v1', name: 'Uma Garden', location: 'canggu', category: 'food', subcategory: ['brunch'], featured: false },
      { id: 'v2', name: 'Billy Ho', location: 'canggu', category: 'food', subcategory: ['dinner', 'brunch'], featured: true },
      { id: 'v3', name: 'Cove', location: 'canggu', category: 'food', subcategory: ['dinner'], featured: false },
      { id: 'v4', name: 'Elsewhere', location: 'uluwatu', category: 'food', subcategory: ['dinner'], featured: false },
    ],
  };
}

const apply = (changes: any[], state: any, opts?: any) => Ops.applyChanges(changes, state, opts).files;

describe('move_promo', () => {
  it('with no promo_order yet, writes the whole day list with the item moved', () => {
    const files = apply([{ type: 'move_promo', day: 'Tuesday', id: 'c', position: 1 }], tiny());
    expect(files['src/data/daily-promos.json'].promo_order).toEqual({ Tuesday: ['c', 'a', 'b'] });
  });

  it('respects an existing promo_order', () => {
    const s = tiny({ promo_order: { Tuesday: ['b', 'c'] } });
    // website order is b, c, a
    const files = apply([{ type: 'move_promo', day: 'Tuesday', id: 'a', position: 2 }], s);
    expect(files['src/data/daily-promos.json'].promo_order.Tuesday).toEqual(['b', 'a', 'c']);
  });

  it('a two-day promo moves on that day only', () => {
    const files = apply([{ type: 'move_promo', day: 'Wednesday', id: 'd', position: 1 }], tiny());
    const order = files['src/data/daily-promos.json'].promo_order;
    expect(order).toEqual({ Wednesday: ['d', 'b'] });
    expect(order.Tuesday).toBeUndefined();
  });

  it('clamps a too-big position to the end', () => {
    const files = apply([{ type: 'move_promo', day: 'Tuesday', id: 'a', position: 99 }], tiny());
    expect(files['src/data/daily-promos.json'].promo_order.Tuesday).toEqual(['b', 'c', 'a']);
  });

  it('rejects a promo that does not run that day, a bad day and a bad position', () => {
    const r = Ops.validateChanges([
      { type: 'move_promo', day: 'Wednesday', id: 'a', position: 1 },
      { type: 'move_promo', day: 'Funday', id: 'a', position: 1 },
      { type: 'move_promo', day: 'Tuesday', id: 'a', position: 'x' },
      { type: 'move_promo', day: 'Tuesday', id: 'nope', position: 1 },
    ], tiny());
    expect(r.valid).toEqual([]);
    expect(r.errors).toHaveLength(4);
  });

  it('a second move sees the result of the first', () => {
    const files = apply([
      { type: 'move_promo', day: 'Tuesday', id: 'c', position: 1 },
      { type: 'move_promo', day: 'Tuesday', id: 'b', position: 1 },
    ], tiny());
    expect(files['src/data/daily-promos.json'].promo_order.Tuesday).toEqual(['b', 'c', 'a']);
  });
});

describe('move_venue', () => {
  it('moves inside a section using the website order (stored list first, then the rest)', () => {
    // canggu food: stored v3, v1 first, then v2 (unlisted, featured)
    const files = apply([{ type: 'move_venue', area: 'canggu', section: 'food', id: 'v2', position: 1 }], tiny());
    expect(files['src/data/venue-order/canggu.json'].food).toEqual(['v2', 'v3', 'v1']);
  });

  it('keeps a stored venue the chat does not know yet (added after the last build) in its place', () => {
    const s = tiny();
    s.files['src/data/venue-order/canggu.json'] = { food: ['v3', 'vNew', 'v1'] };
    const files = apply([{ type: 'move_venue', area: 'canggu', section: 'food', id: 'v2', position: 1 }], s);
    expect(files['src/data/venue-order/canggu.json'].food).toEqual(['v2', 'v3', 'vNew', 'v1']);
  });

  it('a change without an id matches nothing', () => {
    const s = tiny();
    s.files['src/data/happy-hours.json'].happy_hours.push({ venue: 'No Id Bar', days: ['Daily'], location: 'canggu' });
    const v = Ops.validateChanges([{ type: 'update_item', list: 'happy_hours', set: { time: '6PM' } }], s, {});
    expect(v.valid).toHaveLength(0);
    expect(v.errors).toHaveLength(1);
  });

  it('a tab list starts from the section order and only lists that tab', () => {
    const files = apply([{ type: 'move_venue', area: 'canggu', section: 'food', tab: 'dinner', id: 'v2', position: 1 }], tiny());
    const file = files['src/data/venue-order/canggu.json'];
    expect(file.food__dinner).toEqual(['v2', 'v3']);
    expect(file.food).toEqual(['v3', 'v1']); // the section list is left alone
  });

  it('rejects an unknown area, section, tab, and a venue from another area', () => {
    const r = Ops.validateChanges([
      { type: 'move_venue', area: 'ubud', section: 'food', id: 'v1', position: 1 },
      { type: 'move_venue', area: 'canggu', section: 'nope', id: 'v1', position: 1 },
      { type: 'move_venue', area: 'canggu', section: 'food', tab: 'nope', id: 'v1', position: 1 },
      { type: 'move_venue', area: 'canggu', section: 'food', id: 'v4', position: 1 },
    ], tiny());
    expect(r.valid).toEqual([]);
    expect(r.errors).toHaveLength(4);
  });

  it('parity: for every area, section and tab of the real data, a move lands where it was asked', () => {
    const state = realState();
    const cats = state.files['src/data/categories.json'].categories;
    let checked = 0;
    for (const area of ['canggu', 'uluwatu']) {
      for (const cat of cats) {
        const tabs: (string | undefined)[] = [undefined, ...cat.subcategories.map((s: any) => s.value)];
        for (const tab of tabs) {
          const venues = state.venues.filter((v: any) => v.location === area && v.category === cat.value);
          const subOrder = cat.subcategories.map((s: any) => s.value);
          const file = state.files[`src/data/venue-order/${area}.json`];
          const before = H.effectiveOrder(venues, tab ? file[`${cat.value}__${tab}`] || [] : file[cat.value] || [], file[cat.value] || [], tab || null, subOrder);
          if (before.length < 2) continue;
          const id = before[before.length - 1];
          const changes = [{ type: 'move_venue', area, section: cat.value, ...(tab ? { tab } : {}), id, position: 1 }];
          expect(Ops.validateChanges(changes, state).errors).toEqual([]);
          const out = Ops.applyChanges(changes, state).files[`src/data/venue-order/${area}.json`];
          const key = tab ? `${cat.value}__${tab}` : cat.value;
          const after = H.effectiveOrder(venues, out[key], tab ? out[cat.value] || [] : out[key], tab || null, subOrder);
          expect(after[0], `${area}/${key}`).toBe(id);
          expect(after.slice(1)).toEqual(before.slice(0, -1));
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(5);
  });
});

describe('update_item', () => {
  it('sets whitelisted fields, trims, fixes links and removes a key on empty text', () => {
    const s = tiny();
    s.files['src/data/happy-hours.json'].happy_hours[0].instagramUrl = 'https://instagram.com/old';
    const files = apply([{ type: 'update_item', list: 'happy_hours', id: 'hh-1', set: { instagramUrl: '@pretty', offer: '  2 for 1 ', time: '' } }], s);
    const it = files['src/data/happy-hours.json'].happy_hours[0];
    expect(it.instagramUrl).toBe('https://instagram.com/pretty');
    expect(it.offer).toBe('2 for 1');
    expect('time' in it).toBe(false);
  });

  it('rejects a field that is not on the list, a bad days value, and an empty required value', () => {
    const r = Ops.validateChanges([
      { type: 'update_item', list: 'daily_promos', id: 'a', set: { id: 'zzz' } },
      { type: 'update_item', list: 'daily_promos', id: 'a', set: { days: ['Funday'] } },
      { type: 'update_item', list: 'daily_promos', id: 'a', set: { title: '' } },
      { type: 'update_item', list: 'daily_promos', id: 'a', set: { days: [] } },
      { type: 'update_item', list: 'events', id: 'e1', set: { date: '31-12-2026' } },
      { type: 'update_item', list: 'events', id: 'e1', set: { location: 'ubud' } },
    ], tiny());
    expect(r.valid).toEqual([]);
    expect(r.errors).toHaveLength(6);
  });

  it('accepts location both and a Daily happy hour', () => {
    const r = Ops.validateChanges([
      { type: 'update_item', list: 'events', id: 'e1', set: { location: 'both' } },
      { type: 'update_item', list: 'happy_hours', id: 'hh-1', set: { days: ['Daily'] } },
    ], tiny());
    expect(r.errors).toEqual([]);
  });

  it('changing the days of a promo cleans promo_order for days it no longer runs', () => {
    const s = tiny({ promo_order: { Tuesday: ['a', 'b'] } });
    const files = apply([{ type: 'update_item', list: 'daily_promos', id: 'a', set: { days: ['Wednesday'] } }], s);
    expect(files['src/data/daily-promos.json'].promo_order).toEqual({ Tuesday: ['b'] });
  });
});

describe('add_item', () => {
  it('builds the id like the admin does and appends', () => {
    const files = apply([{ type: 'add_item', list: 'daily_promos', item: { title: 'Taco Tuesday', venue: "Ling Ling's", days: ['Tuesday'], location: 'canggu' } }], tiny(), { now: 1700000000000 });
    const arr = files['src/data/daily-promos.json'].daily_promos;
    expect(arr).toHaveLength(5);
    expect(arr[4].id).toBe('taco-tuesday-' + (1700000000000).toString(36));
    expect(arr[4].title).toBe('Taco Tuesday');
  });

  it('needs the required values', () => {
    const r = Ops.validateChanges([{ type: 'add_item', list: 'events', item: { title: 'No date', location: 'canggu' } }], tiny());
    expect(r.valid).toEqual([]);
    expect(r.errors[0]).toMatch(/date/);
  });

  it('use_attached_photo needs a photo, and then sets imageUrl to photoPath', () => {
    const c = [{ type: 'add_item', list: 'deals', item: { title: 'Deal', location: 'canggu' }, use_attached_photo: true }];
    expect(Ops.validateChanges(c, tiny()).errors).toHaveLength(1);
    expect(Ops.validateChanges(c, tiny(), { hasPhoto: true }).errors).toEqual([]);
    const files = apply(c, tiny(), { photoPath: '/images/deal-abc.jpg' });
    expect(files['src/data/deals.json'].deals[0].imageUrl).toBe('/images/deal-abc.jpg');
  });
});

describe('remove_item', () => {
  it('removes a promo and cleans promo_order (and drops the key when empty)', () => {
    const s = tiny({ promo_order: { Tuesday: ['c', 'a'] } });
    const files = apply([{ type: 'remove_item', list: 'daily_promos', id: 'c' }], s);
    expect(files['src/data/daily-promos.json'].promo_order).toEqual({ Tuesday: ['a'] });
    const s2 = tiny({ promo_order: { Tuesday: ['c'] } });
    const f2 = apply([{ type: 'remove_item', list: 'daily_promos', id: 'c' }], s2);
    expect('promo_order' in f2['src/data/daily-promos.json']).toBe(false);
  });

  it('removes an event', () => {
    const files = apply([{ type: 'remove_item', list: 'events', id: 'e1' }], tiny());
    expect(files['src/data/events.json'].events).toEqual([]);
  });
});

describe('update_venue and update_home', () => {
  it('can write the More info box of a venue', () => {
    const files = apply([{ type: 'update_venue', section: 'food', id: 'v1', set: { moreInfo: 'Live music on Friday' } }], tiny());
    expect(JSON.stringify(files)).toContain('Live music on Friday');
  });

  it('changes whitelisted venue values and leaves id and category alone', () => {
    const files = apply([{ type: 'update_venue', section: 'food', id: 'v1', set: { instagramUrl: 'umagarden', featured: true, subcategory: ['dinner'] } }], tiny());
    const v = files['src/data/venues/food/v1.json'];
    expect(v.instagramUrl).toBe('https://instagram.com/umagarden');
    expect(v.featured).toBe(true);
    expect(v.subcategory).toEqual(['dinner']);
    expect(v.id).toBe('v1');
    expect(v.category).toBe('food');
  });

  it('rejects id, category, an unknown type and an empty required value', () => {
    const r = Ops.validateChanges([
      { type: 'update_venue', section: 'food', id: 'v1', set: { id: 'x' } },
      { type: 'update_venue', section: 'food', id: 'v1', set: { category: 'byob' } },
      { type: 'update_venue', section: 'food', id: 'v1', set: { subcategory: ['nope'] } },
      { type: 'update_venue', section: 'food', id: 'v1', set: { googleMapsUrl: '' } },
      { type: 'update_venue', section: 'food', id: 'v1', set: { location: 'both' } },
    ], tiny());
    expect(r.valid).toEqual([]);
    expect(r.errors).toHaveLength(5);
  });

  it('a venue whose file was not read is an error, and neededVenueFiles lists the paths', () => {
    const s = tiny();
    delete s.files['src/data/venues/food/v1.json'];
    const c = [{ type: 'update_venue', section: 'food', id: 'v1', set: { note: 'x' } }];
    expect(Ops.validateChanges(c, s).errors).toHaveLength(1);
    expect(Ops.neededVenueFiles(c)).toEqual(['src/data/venues/food/v1.json']);
  });

  it('update_home sets the texts', () => {
    const files = apply([{ type: 'update_home', set: { tagline: 'New tagline' } }], tiny());
    expect(files['src/data/home.json'].tagline).toBe('New tagline');
    expect(Ops.validateChanges([{ type: 'update_home', set: { foo: 'x' } }], tiny()).errors).toHaveLength(1);
  });
});

describe('validate, describe, apply, serialize', () => {
  it('rejects an unknown type or list or id', () => {
    const r = Ops.validateChanges([
      { type: 'launch_rocket' },
      { type: 'update_item', list: 'menus', id: 'a', set: {} },
      { type: 'update_item', list: 'events', id: 'nope', set: { title: 'x' } },
      null,
    ], tiny());
    expect(r.valid).toEqual([]);
    expect(r.errors).toHaveLength(4);
  });

  it('describes changes with names, never ids, and none of the forbidden words', () => {
    const s = tiny();
    const changes = [
      { type: 'move_promo', day: 'Tuesday', id: 'c', position: 1 },
      { type: 'move_venue', area: 'canggu', section: 'food', id: 'v2', position: 1 },
      { type: 'move_venue', area: 'canggu', section: 'food', tab: 'dinner', id: 'v2', position: 2 },
      { type: 'update_item', list: 'happy_hours', id: 'hh-1', set: { time: '6PM - 8PM' } },
      { type: 'add_item', list: 'daily_promos', item: { title: 'Taco Tuesday', venue: "Ling Ling's", days: ['Tuesday'], location: 'canggu' } },
      { type: 'remove_item', list: 'events', id: 'e1' },
      { type: 'update_venue', section: 'food', id: 'v1', set: { instagramUrl: 'https://instagram.com/uma' } },
      { type: 'update_home', set: { tagline: 'Hi' } },
    ];
    const lines: string[] = Ops.describeChanges(changes, s);
    expect(lines).toHaveLength(changes.length);
    expect(lines[0]).toBe('Tuesday: "Gamma" (V-C) moves from 3 to 1');
    expect(lines[1]).toBe('Food & Dining (Canggu): Billy Ho moves from 3 to 1');
    expect(lines[2]).toContain('Dinner tab');
    expect(lines[4]).toBe('Add promo "Taco Tuesday" at Ling Ling\'s on Tuesday');
    expect(lines[5]).toBe('Remove event "Gala Night"');
    expect(lines[6]).toContain('Uma Garden');
    for (const line of lines) {
      expect(line).not.toMatch(/\b(JSON|file|commit|id|field|publish|widget)\b/i);
      for (const id of ['hh-1', 'e1', 'v1', 'v2']) expect(line).not.toContain(id);
    }
  });

  it('applyChanges does not change what it was given and returns only touched files', () => {
    const s = tiny();
    const snapshot = JSON.stringify(s);
    const out = Ops.applyChanges([{ type: 'move_promo', day: 'Tuesday', id: 'c', position: 1 }, { type: 'remove_item', list: 'events', id: 'e1' }], s);
    expect(JSON.stringify(s)).toBe(snapshot);
    expect(Object.keys(out.files).sort()).toEqual(['src/data/daily-promos.json', 'src/data/events.json']);
  });

  it('serialize matches the exact format of the data files', () => {
    for (const f of ['happy-hours', 'daily-promos', 'events', 'deals', 'home', 'categories']) {
      const text = readFileSync(`src/data/${f}.json`, 'utf8');
      expect(Ops.serialize(JSON.parse(text)), f).toBe(text);
    }
    const order = readFileSync('src/data/venue-order/canggu.json', 'utf8');
    expect(Ops.serialize(JSON.parse(order))).toBe(order);
  });
});
