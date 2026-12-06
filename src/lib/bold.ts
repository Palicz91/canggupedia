/**
 * Bold words in Ivan's texts (2026-12-06). The admin's B button wraps the selected words in
 * double stars; the site shows them bold and never shows the stars. A pair never spans a line
 * break, and a lone or empty pair stays as typed. public/admin/helpers.js carries a hand port
 * (CpHelpers.boldParts) for the admin preview; test/bold.test.ts keeps the two equal.
 */
export interface TextPart {
  text: string;
  bold: boolean;
}

// The bold words may not start or end with a space or a star, so "5 ** 2" or "****" stay as typed.
const PAIR = /\*\*([^\s*](?:[^\n]*?[^\s*])??)\*\*/g;

export function boldParts(text: string | undefined | null): TextPart[] {
  const s = text ?? '';
  const parts: TextPart[] = [];
  let last = 0;
  for (const m of s.matchAll(PAIR)) {
    const at = m.index ?? 0;
    if (at > last) parts.push({ text: s.slice(last, at), bold: false });
    parts.push({ text: m[1], bold: true });
    last = at + m[0].length;
  }
  if (last < s.length) parts.push({ text: s.slice(last), bold: false });
  return parts;
}

/** The text with the bold markers taken out, for search engines and plain-text places. */
export function stripBold(text: string | undefined | null): string {
  return boldParts(text).map((p) => p.text).join('');
}
