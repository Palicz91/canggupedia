import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { VenueCard, type Venue } from '../src/components/VenueCard';

// Ivan, 2026-12-22: "I prefer when they open the section it's already all details about the place
// and when they click more then more information. Basically like the WHATS ON section".
const venue: Venue = {
  id: 'canggu-test-gym',
  name: 'Test Gym',
  description: 'Line one\nLine two\nLine three\nLine four with the **sauna**',
  category: 'wellness',
  subcategory: ['gym'],
  location: 'canggu',
  googleMapsUrl: 'https://maps.app.goo.gl/x',
  instagramUrl: 'https://instagram.com/testgym',
};
const render = (extra: Partial<Venue> = {}) =>
  renderToStaticMarkup(
    createElement(VenueCard, { venue: { ...venue, ...extra }, today: 'Monday', onMore: () => {} }),
  );

describe('VenueCard', () => {
  it('shows the whole description, line breaks kept, never cut off', () => {
    const html = render();
    expect(html).toContain('Line four with the ');
    expect(html).toContain('<strong>sauna</strong>');
    expect(html).toMatch(/<p class="[^"]*whitespace-pre-line[^"]*"><span>Line one\n/);
    expect(html).not.toContain('line-clamp');
  });

  it('shows hours, price, note, discount code and booking buttons on the card itself', () => {
    const html = render({
      openingHours: 'Monday 9 am–5 pm Tuesday 10 am–6 pm',
      priceRange: '$$',
      note: 'Closed on Nyepi',
      discountCode: 'PEDIA10',
      tableBookingUrl: 'wa.me/62811',
      guestlistUrl: 'https://example.com/list',
      ticketUrl: 'https://example.com/ticket',
    });
    expect(html).toContain('<dt>Tuesday</dt><dd class="text-right">10 am–6 pm</dd>');
    for (const text of ['Price Range: ', '$$', 'Closed on Nyepi', 'TICKETS DISCOUNT CODE: PEDIA10', 'Table Booking', 'Guestlist', 'Ticket<']) {
      expect(html).toContain(text);
    }
  });

  it('has no MORE button until something is written in More info', () => {
    expect(render()).not.toContain('MORE');
    expect(render({ moreInfo: '  \n ' })).not.toContain('MORE');
    expect(render({ moreInfo: 'Free class this Friday' })).toContain('MORE');
  });
});

it('the events page shows the whole description too', () => {
  const src = readFileSync('src/pages/events.astro', 'utf8');
  const line = src.split('\n').find((l) => l.includes('event.description'));
  expect(line).toContain('whitespace-pre-line');
  expect(src).not.toContain('line-clamp');
});
