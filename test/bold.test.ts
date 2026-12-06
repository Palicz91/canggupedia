import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { boldParts, stripBold } from '../src/lib/bold';

// The admin runs the plain-script copy in public/admin/helpers.js; evaluate it like a browser does.
const H = (() => {
  const g: Record<string, unknown> = {};
  new Function('self', readFileSync('public/admin/helpers.js', 'utf8'))(g);
  return g.CpHelpers as {
    boldParts(text: string): { text: string; bold: boolean }[];
    toggleBold(value: string, start: number, end: number): { value: string; start: number; end: number } | null;
  };
})();

const CASES: [string, { text: string; bold: boolean }[]][] = [
  ['plain text', [{ text: 'plain text', bold: false }]],
  ['**PROMO DETAILS**\nDaily 7 AM', [{ text: 'PROMO DETAILS', bold: true }, { text: '\nDaily 7 AM', bold: false }]],
  ['Free **entry** for **ladies**!', [
    { text: 'Free ', bold: false }, { text: 'entry', bold: true }, { text: ' for ', bold: false },
    { text: 'ladies', bold: true }, { text: '!', bold: false },
  ]],
  // A pair never crosses a line break, and a lone or empty pair stays as typed.
  ['**open\nclose**', [{ text: '**open\nclose**', bold: false }]],
  ['5 ** 2 and ****', [{ text: '5 ** 2 and ****', bold: false }]],
  ['🎟️ **SPECIAL GUESTLIST**', [{ text: '🎟️ ', bold: false }, { text: 'SPECIAL GUESTLIST', bold: true }]],
  // One-letter bold words must not pair up with the next bold word.
  ['**a** and **b**', [{ text: 'a', bold: true }, { text: ' and ', bold: false }, { text: 'b', bold: true }]],
  ['', []],
];

describe('boldParts', () => {
  it.each(CASES)('splits %j', (input, expected) => {
    expect(boldParts(input)).toEqual(expected);
  });
  it.each(CASES)('the admin copy splits %j the same way', (input, expected) => {
    expect(H.boldParts(input)).toEqual(expected);
  });
  it('treats a missing text as empty', () => {
    expect(boldParts(undefined)).toEqual([]);
  });
});

describe('stripBold', () => {
  it('takes the stars out', () => {
    expect(stripBold('**PROMO** daily, **7 AM**')).toBe('PROMO daily, 7 AM');
  });
});

describe('toggleBold (the admin B button)', () => {
  it('wraps the selected words', () => {
    // "Hi PROMO DETAILS here": PROMO DETAILS is 3..16
    expect(H.toggleBold('Hi PROMO DETAILS here', 3, 16)).toEqual({ value: 'Hi **PROMO DETAILS** here', start: 5, end: 18 });
  });
  it('leaves spaces at the edges of the selection outside the stars', () => {
    expect(H.toggleBold('Hi PROMO here', 2, 9)!.value).toBe('Hi **PROMO** here');
  });
  it('takes the stars off when B is pressed on bold words', () => {
    expect(H.toggleBold('Hi **PROMO** here', 5, 10)).toEqual({ value: 'Hi PROMO here', start: 3, end: 8 });
    expect(H.toggleBold('Hi **PROMO** here', 3, 12)).toEqual({ value: 'Hi PROMO here', start: 3, end: 8 });
  });
  it('makes it all bold when the selection starts inside bold words', () => {
    // "foo **bar** baz" with "bar** baz" selected (6..15)
    expect(H.toggleBold('foo **bar** baz', 6, 15)!.value).toBe('foo **bar baz**');
  });
  it('takes the bold off two bold words selected together, leaving no stray stars', () => {
    expect(H.toggleBold('**open** **now**', 2, 14)!.value).toBe('open now');
  });
  it('makes a mixed selection all bold, as in a word processor', () => {
    expect(H.toggleBold('**a** and **b**', 2, 13)!.value).toBe('**a and b**');
  });
  it('takes the bold off part of a bold run', () => {
    expect(H.toggleBold('**PROMO**', 4, 7)!.value).toBe('**PR**OMO');
  });
  it('never touches other lines', () => {
    expect(H.toggleBold('**x**\nHi there\n5 ** 2', 6, 8)!.value).toBe('**x**\n**Hi** there\n5 ** 2');
  });
  it('wraps each line of a selection over several lines on its own', () => {
    expect(H.toggleBold('TABLE BOOKINGS\n\nDM us', 0, 21)!.value).toBe('**TABLE BOOKINGS**\n\n**DM us**');
  });
  it('does nothing without a selection', () => {
    expect(H.toggleBold('Hi there', 4, 4)).toBeNull();
    expect(H.toggleBold('Hi   there', 2, 5)).toBeNull();
  });
});
