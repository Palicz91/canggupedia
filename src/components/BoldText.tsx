import { boldParts } from '../lib/bold';

/** Ivan's text with the words he marked with the B button in bold (src/lib/bold.ts). */
export function BoldText({ text }: { text?: string | null }) {
  return (
    <>
      {boldParts(text?.trim()).map((p, i) => (p.bold ? <strong key={i}>{p.text}</strong> : <span key={i}>{p.text}</span>))}
    </>
  );
}
