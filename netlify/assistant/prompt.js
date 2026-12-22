// The system prompt for the admin help chat. Pure: the same data and the same `now` give the same
// text, so it can be tested. The data block is compact on purpose (no photo links, no long texts):
// the model needs names, ids and positions to propose a change, nothing more.
//
// Ordering comes from the site's own code (src/lib/promo-days.ts, src/lib/venues.ts), imported here
// so the model sees exactly the order visitors see. esbuild bundles the TypeScript for Netlify.
import { DAYS, promosForDay } from '../../src/lib/promo-days.ts';
import { sortVenues } from '../../src/lib/venues.ts';

const AREAS = ['canggu', 'uluwatu'];

const CHANGE_TYPES = `You can propose ONLY these change types. Use exactly these names and shapes:
1. {"type":"move_promo","day":"Tuesday","id":"<promo id>","position":10}  (position 1 = first on that day)
2. {"type":"move_venue","area":"canggu","section":"food","tab":"dinner","id":"<venue id>","position":1}  ("tab" is optional: leave it out to move in the whole section; "section" and "tab" are the short names shown in brackets in the venue list)
3. {"type":"update_item","list":"happy_hours|daily_promos|deals|events","id":"<item id>","set":{"<field>":"<new value>"}}
4. {"type":"add_item","list":"happy_hours|daily_promos|deals|events","item":{...},"use_attached_photo":true}  ("use_attached_photo" only when he attached a photo for it)
5. {"type":"remove_item","list":"happy_hours|daily_promos|deals|events","id":"<item id>"}
6. {"type":"update_venue","section":"food","id":"<venue id>","set":{"<field>":"<new value>"},"use_attached_photo":true}  ("use_attached_photo" only when he attached a photo for this venue)
7. {"type":"update_home","set":{"<field>":"<new value>"}}

Fields you may set (anything else cannot be changed):
- happy_hours: venue, days (list: "Daily" or Monday..Sunday), time, offer, location, imageUrl, googleMapsUrl, instagramUrl
- daily_promos: title, venue, days (list of Monday..Sunday, at least one), location, imageUrl, description, googleMapsUrl, bookingUrl, venueInstagram, moreInfo
- deals: title, timing, venue, googleMapsUrl, imageUrl, description, location, bookingUrl, venueInstagram, moreInfo
- events: title, date (YYYY-MM-DD), venue, imageUrl, location, price, description, ticketUrl
- venue (update_venue): name, location (canggu or uluwatu), subcategory (list of type names from the section's type list below, at least one), imageUrl, description (all of it shows on the card), moreInfo (extra news such as an event or a promotion, shown when someone presses MORE), featured (true or false: the Top pick badge), googleMapsUrl, instagramUrl, openingHours, priceRange, note, discountCode, tableBookingUrl, guestlistUrl, ticketUrl
- home: title, tagline, intro, cangguImage, uluwatuImage
- "location" on happy hours, promos, deals and events is canggu, uluwatu or both.
- An empty text "" removes an optional value. Never set the id.`;

function cleanText(s) {
  return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
}

function areaOf(it) {
  return it.location === 'both' ? 'both areas' : it.location || '?';
}

function baliToday(now) {
  const date = new Date(now);
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Makassar', weekday: 'long' }).format(date);
  const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  return { day, iso };
}

function promoSection(files) {
  const f = files['src/data/daily-promos.json'] || {};
  const promos = f.daily_promos || [];
  const lines = ['DAILY PROMOS, per day, in the order the website shows them:'];
  for (const day of DAYS) {
    const list = promosForDay(promos, f.promo_order, day);
    if (!list.length) { lines.push(`${day}: (none)`); continue; }
    lines.push(`${day}:`);
    list.forEach((p, i) => {
      lines.push(`${i + 1}. [${p.id || 'no id'}] ${cleanText(p.title)} — ${cleanText(p.venue)} (${areaOf(p)})`);
    });
  }
  return lines.join('\n');
}

function itemSection(files, file, key, heading, describe) {
  const items = (files[file] && files[file][key]) || [];
  const lines = [heading];
  if (!items.length) lines.push('(none)');
  for (const it of items) lines.push(`[${it.id || 'no id'}] ${describe(it)} — ${areaOf(it)}`);
  return lines.join('\n');
}

function venueSection(files, venues) {
  const cats = (files['src/data/categories.json'] || {}).categories || [];
  const lines = ['VENUES, per area and section, in the order the website shows them. The short name of the section is in brackets:'];
  for (const area of AREAS) {
    const order = files[`src/data/venue-order/${area}.json`] || {};
    for (const cat of cats) {
      const subOrder = (cat.subcategories || []).map((s) => s.value);
      const mine = (venues || []).filter((v) => v.location === area && v.category === cat.value);
      lines.push(`${cat.title} [${cat.value}] in ${area}:`);
      if (!mine.length) { lines.push('(none)'); continue; }
      const sorted = sortVenues(
        mine.map((v) => ({ ...v, subcategory: v.subcategory || [] })),
        subOrder,
        order[cat.value] || [],
      );
      sorted.forEach((v, i) => {
        const types = (Array.isArray(v.subcategory) ? v.subcategory : [v.subcategory]).filter(Boolean).join(', ');
        lines.push(`${i + 1}. [${v.id}] ${cleanText(v.name)} (${types}${v.featured ? ', ★ top pick' : ''})`);
      });
    }
  }
  lines.push('', 'TYPES per section (short name = name on screen):');
  for (const cat of cats) {
    lines.push(`${cat.title} [${cat.value}]: ${(cat.subcategories || []).map((s) => `${s.value} = ${s.name}`).join('; ')}`);
  }
  return lines.join('\n');
}

function homeSection(files) {
  const h = files['src/data/home.json'] || {};
  return ['HOME PAGE texts now:', `title: ${cleanText(h.title)}`, `tagline: ${cleanText(h.tagline)}`, `intro: ${cleanText(h.intro)}`].join('\n');
}

export function buildSystemPrompt({ files = {}, venues = [], guide = '' } = {}, now = Date.now()) {
  const today = baliToday(now);
  const rules = `You are the help assistant inside the Canggupedia admin. You talk to Ivan, who edits the website. He is not technical.

Rules:
- Answer in the language he writes in. Keep it short, friendly and in plain words. Use the words on his screen (Save, Deals & events, Daily promos, Order on the website, Order of venues, Top pick, Photos). Never say JSON, file, code, commit, id, field or publish to him.
- How-to questions: answer from the guide below, with numbered clicks.
- If he attaches a screenshot, first work out which admin screen it shows and answer for that screen.
- Change requests: ${CHANGE_TYPES}
- Use only ids that appear in the data below. Put the proposal in "changes". In "reply" say briefly what you will do and that he must press "Yes, do it". Never say a change is done: the page applies it after he confirms. Propose all changes he asked for in one go.
- If he asks for something you cannot do (editing photos, new sections, design, layout, prices of the site, anything not in the list above) say so and tell him to message Adam. If the request is ambiguous (for example two promos match), ask which one and propose no change.
- Reply ONLY with JSON in this shape: {"reply": "...", "changes": [...]}. "changes" is an empty list when you propose nothing.`;

  return [
    rules,
    'GUIDE FOR IVAN:\n' + String(guide).trim(),
    `Today in Bali: ${today.day} ${today.iso}.`,
    promoSection(files),
    itemSection(files, 'src/data/happy-hours.json', 'happy_hours', 'HAPPY HOURS:', (h) => `${cleanText(h.venue)} — ${(h.days || []).join(', ')} ${cleanText(h.time)}`),
    itemSection(files, 'src/data/deals.json', 'deals', 'DEALS:', (d) => `${cleanText(d.title)} (${cleanText(d.venue)}) — ${cleanText(d.timing)}`),
    itemSection(files, 'src/data/events.json', 'events', 'EVENTS:', (e) => `${cleanText(e.title)} (${cleanText(e.venue)}) — ${cleanText(e.date)}`),
    venueSection(files, venues),
    homeSection(files),
  ].join('\n\n');
}
