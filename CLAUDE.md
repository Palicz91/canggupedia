# Canggupedia

Astro static site (canggupedia.netlify.app). All content is JSON in `src/data/`, and the editor
(Ivan) changes it through the Decap CMS admin at `/admin/`. Every push to `main` goes live on
Netlify in about 2 minutes.

- **Answering Ivan or changing content (promos, venues, order, events):** read
  `docs/admin-for-agents.md` first. It maps each admin screen to its file, explains the save hooks
  and ordering, and gives recipes and the rules a hand edit must keep.
- Ivan's own how-to, in his words: `docs/ivan-guide.md`.
- The admin help chat (Gemini, `GEMINI_API_KEY` in Netlify): `docs/admin-for-agents.md` section 9. Its question log: `node scripts/chat-log.mjs`.
- How a save goes live, and the publishing traps: `docs/publishing.md`.
- Development and history: `README.md`.

Never put `[skip netlify]` or `[skip ci]` in a commit message, not even quoted.
