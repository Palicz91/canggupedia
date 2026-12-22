# The admin panel, for an AI agent

Written 2026-11-30 for an AI agent that answers Ivan's questions about the admin panel and makes the
content changes he asks for. Read this first. Then read `docs/ivan-guide.md`, which explains the panel
in Ivan's own words. `docs/publishing.md` covers how a save goes live, and the README covers the
development history.

Line numbers below were checked against commit `0b4557e`. They drift over time, so search for the
name if a line does not match.

## 1. What it is, in one paragraph

Canggupedia (canggupedia.netlify.app) is a static Astro site listing venues, promos, deals and events
for Canggu and Uluwatu in Bali. All of its content lives in JSON files under `src/data/`. The admin
panel at `/admin/` is Decap CMS 3.15.1. It edits those JSON files and commits each Save straight to
`main` on GitHub (`Palicz91/canggupedia`). Netlify builds every push, and the change is live in about
2 minutes. **The admin has no database.** Changing the site therefore always means changing a JSON
file in `src/data/` (or a photo in `public/images/`) and pushing it to `main`. An agent can do exactly
what the admin does by editing the same files, as long as it follows the rules in section 6.

Who uses it: **Ivan** (editor, non-technical, logs in with Netlify Identity, invite only) and Adam
(owner).

## 2. The screens and the files behind them

The CMS config is generated at build time by `src/pages/admin/config.yml.ts`. There is no
`config.yml` file in the repo. The left sidebar ("What you can edit") shows these screens:

| Screen Ivan sees | File(s) it writes | Shape |
|---|---|---|
| Home page | `src/data/home.json` | `{ title, tagline, intro, cangguImage, uluwatuImage }` |
| Food & Dining, Hangout Spots, Wellness, Fun & Family, Coffee & Matcha, Co Working, BYOB, Services (8 venue screens) | one file per venue: `src/data/venues/<section>/<id>.json`. Sections: `food`, `hangout`, `wellness`, `fun-family`, `coffee-matcha`, `co-working`, `byob`, `services` | see 2.1 |
| Order of venues → Canggu / Uluwatu | `src/data/venue-order/canggu.json`, `src/data/venue-order/uluwatu.json` | `{ "<section>": [venue ids], "<section>__<type>": [venue ids] }` |
| Deals & events → Happy hours | `src/data/happy-hours.json` | `{ happy_hours: [...] }` |
| Deals & events → Daily promos | `src/data/daily-promos.json` | `{ daily_promos: [...], promo_order?: { "Tuesday": [ids], ... } }` |
| Deals & events → Deals | `src/data/deals.json` | `{ deals: [...] }` |
| Deals & events → Events | `src/data/events.json` | `{ events: [...] }` |
| Categories & types | `src/data/categories.json` | `{ categories: [{ value, title, description, subcategories: [{ name, value }] }] }` |

Photos are uploaded under the **Photos** tab (Decap's media library) into `public/images/`. They are
stored in JSON as `/images/<file>`.

### 2.1 Venue fields (`config.yml.ts` ~51-82)

| Label on screen | JSON key | Notes |
|---|---|---|
| Venue name | `name` | required |
| Area | `location` | `canggu` or `uluwatu` only (never `both` for venues) |
| Type | `subcategory` | **array** of type `value`s from `categories.json` for this section, at least 1; a section with no types (BYOM) has a hidden empty list `[]` |
| Photo | `imageUrl` | `/images/<file>`, optional |
| Description | `description` | shown whole on the card, line breaks kept |
| More info | `moreInfo` | optional, every section; the card has a MORE button only when this is filled in, and MORE opens only this text |
| Show "Our Top Pick" badge | `featured` | boolean, default false; also sorts the venue first (see 4.1) |
| Google Maps link | `googleMapsUrl` | required |
| Instagram | `instagramUrl` | full https URL |
| Opening hours | `openingHours` | free text; shown as a day table when it parses (`src/lib/hours.ts`) |
| Price range | `priceRange` | |
| Note | `note` | |
| Discount code | `discountCode` | |
| Table booking / Guest list / Tickets links | `tableBookingUrl`, `guestlistUrl`, `ticketUrl` | |
| (hidden) | `id` | equals the file name without `.json` |
| (hidden) | `category` | the section, equals the folder name |

**Wellness is a short screen (2026-12-02, Ivan's request):** only Venue name, Area, Type, Photo,
Description, More info (since 2026-12-22), Top Pick, Google Maps and Instagram. Opening hours, price range, note, discount code and the
three booking links are left off (`SIMPLE_DROPS` in `config.yml.ts`); Ivan writes hours into the
description instead. The section was renamed from "Wellness & Fitness" to "Wellness" (`categories.json`).

**Ivan's change of 2026-12-22, venue cards work like What's On:** the card (`src/components/VenueCard.tsx`)
shows everything about the place: whole description, opening hours, price range, note, discount code, and
the Map, IG, Table Booking, Guestlist and Ticket buttons. MORE opens only `moreInfo` (an event, a
promotion) and is hidden while that is empty. The label "Short description" became "Description" in every
section. The admin preview in `public/admin/index.html` mirrors the card. Events show their whole
description too (they were cut at 3 lines with no way to read the rest).

**Ivan's changes of 2026-12-06:**
- Food & Dining has Table booking and Ticket links but no Guestlist field (`SECTION_DROPS`).
- BYOB is now **BYOM** (Build Your Own Meal): title and line in `categories.json`; the folder, URL
  (`/canggu/byob/`) and key `byob` stay. Its only type, Bowls, is gone, so the section has no types: the
  admin Type field is hidden with an empty list, the page shows no tab row, and the area box shows no tag
  (Coming Soon only when the area has no BYOM venue). Adding a type under Categories & types brings the
  Type field back after the next build.
- **Bold words (B button):** venue description, promo/deal description and More info, and event
  description use the custom `text_bold` widget (`public/admin/text-bold-widget.js`): a plain text box
  with a B button (and Ctrl/Cmd+B) that wraps the selection in `**...**` (`CpHelpers.toggleBold`).
  The site prints those words in `<strong>` via `src/lib/bold.ts` (`BoldText.astro` / `BoldText.tsx`)
  and strips the stars in JSON-LD (`stripBold`). A pair never spans a line break and the bold words
  can't start or end with a space or star, so stray stars stay as typed. The admin copy of the parser
  in `helpers.js` is kept equal by `test/bold.test.ts`.
  The Note stays a plain text box: the site already prints the whole note bold. B works on letters, not
  stars: all selected words bold → unbold, otherwise all bold; the touched lines are rewritten with one
  pair per bold stretch, so overlapping selections never leave stray stars.

Example: `src/data/venues/food/canggu-billy-ho.json` →
`{ "id": "canggu-billy-ho", "name": "Billy Ho", "location": "canggu", "category": "food", "subcategory": ["dinner","brunch"], "featured": true, ... }`

### 2.2 Deals & events item fields

- **Happy hour:** `id`, `venue`, `days` (array of `Daily` or `Monday`…`Sunday`), `time` ("5PM – 7PM"), `offer`, `location`, `imageUrl`, `googleMapsUrl`, `instagramUrl`.
- **Daily promo:** `id`, `title`, `venue`, `days` (array, `Monday`…`Sunday`), `location`, `imageUrl`, `description`, `googleMapsUrl?`, `bookingUrl?` (wa.me link or booking site; adds a green Book button), `venueInstagram`, `moreInfo?`.
- **Deal:** like a promo but with `timing` ("Every day", "20 to 26 December") instead of `days`.
- **Event:** `id`, `title`, `date` (`YYYY-MM-DD`), `venue`, `imageUrl`, `location`, `price?`, `description?`, `ticketUrl`. The site also reads an optional `endDate`, which the admin cannot edit. An event disappears by itself once its last day has passed (Bali time, `src/lib/events.ts`).
- `location` on these four may be `canggu`, `uluwatu` or `both` ("Canggu and Uluwatu").

Ids: the admin generates `slugify(title or venue) + '-' + base36 timestamp`, for example
`taco-tuesday-mi3k2x1a`. Older items carry ids like `promo-mon-1`. Any unique string works, and the
admin keeps an id it finds.

## 3. What happens when Ivan presses Save

1. `public/admin/one-click-save.js` clicks the hidden "Save now" item. Decap's Save is a dropdown;
   without this script Ivan clicks Save, sees a menu, and thinks it is broken.
2. The `preSave` hooks in `public/admin/index.html` run in this order:
   - **Stale-save guard** (~300-326): reads the file from `main` and refuses the save if it changed
     since Ivan opened the screen. The bottom strip then tells him to copy his change, reload and
     redo it. New entries are not checked, and a network error lets the save through.
   - **Category keys** (~341-361): a new section or type gets `value = slugify(name)`. Renaming
     keeps the old `value`.
   - **Item ids** (~363-376): a promo, deal, event or happy hour without an id (or with a
     duplicate one) gets a generated id. Links are cleaned: an `@handle` in an Instagram field
     becomes `https://instagram.com/handle`.
   - **Daily promos** (~383-413): an old single `day` becomes `days: [day]`; the `daily_promos`
     array is re-sorted (by first day, then `promo_order`, then file order); `promo_order` is
     cleaned (ids that no longer run that day are dropped, empty days removed, and the whole key is
     removed if empty).
   - **Venues** (~415-425): `featured` defaults to false, a string `subcategory` becomes an array,
     links are cleaned, and a new venue gets `id = slugify(location)-slugify(name)` (with `-2`,
     `-3` if taken).
3. Decap commits to `main` via git-gateway as `canggupedia <canggupedia@gmail.com>`, with a message
   like `Update Deals & events: daily-promos` or `Upload photo: ...`.
4. Netlify builds that commit (`npm run build`, publish `dist`). The status strip polls `/build.json`
   and shows "Live on the website" once the build is up, about 2 minutes.
5. Fallback: the help panel button **Update the website now** calls `netlify/functions/deploy.js`,
   which triggers the build hook (`BUILD_HOOK_URL`, Netlify env, not in the repo). Use it when a
   save went to GitHub but the site did not update.

## 4. Order: how the site decides what comes first

### 4.1 Venues

Source: `src/lib/venues.ts`, mirrored in `public/admin/helpers.js`. `test/venue-order-parity.test.ts`
keeps the two identical.

1. If the venue's id is in `venue-order/<area>.json` under its section key (for example `"food"`), its
   index there decides. Listed venues come before unlisted ones.
2. Unlisted venues come after, sorted by: featured first, then type order (tab order in
   `categories.json`, first subcategory only), then the number at the end of the id, then name.
3. **Tab lists** (`"food__dinner"` and so on) are a *prefix*: the ids listed are pinned on top of that
   tab, and the rest follow the section order. A missing or empty tab list means "same as the
   section". To put one venue first on one tab, write just `["that-id"]`; do not copy the whole
   section.
4. The **All** tab uses the section list.

Today (2026-11-30) only section keys exist, with no tab lists.

### 4.2 Daily promos (this is what Ivan asks about most)

Source: `promosForDay` in `src/lib/promo-days.ts` (mirror in `helpers.js`).

- For each day, promos whose id is in `promo_order[<Day>]` come first, in that order. The rest follow
  in file order (their position in the `daily_promos` array).
- Day keys are capitalised English: `Monday` … `Sunday`.
- A promo running on two days has a separate place on each day.
- In the admin, this is **Deals & events → Daily promos → "Order on the website"** at the top of the
  screen (`public/admin/promo-order-widget.js`). It shows one line per day ("▶ Tuesday — 19
  promos"). Clicking it opens that day's promos, each with a number box. Typing a number and pressing
  Enter moves the promo, and Save stores the **whole** day's list in `promo_order[Day]`.
- Dragging in the long "Daily promos" list below *does* change file order, so it moves promos only on
  days with no `promo_order` entry. It is ignored on a day that has been numbered. Tell Ivan to use
  the numbers.
- As of 2026-11-30, `promo_order` is absent: no day has been numbered, so every day shows file order.

### 4.3 Others

- Events: soonest first; past ones drop off.
- Happy hours and deals: file order (array order), filtered by area in the browser.

## 5. Recipes: doing Ivan's requests by editing files

Always `git pull` first, because Ivan's saves land on `main` at any time. Edit, validate (section 7),
commit and push. Bundle several changes into one commit: each push is one Netlify build. Tell Ivan not
to have the same screen open while you edit, or his next save on it will be refused by the stale
guard. That refusal is safe, just annoying.

**Move a promo on one day** (e.g. "I don't want Noah first on Tuesday"):
1. List the day's promos in their current order: those in `promo_order.Tuesday` (if any) in that
   order, then every other promo whose `days` contains `"Tuesday"`, in array order.
2. Reorder that list as asked and write the **full** list of ids to `promo_order.Tuesday`. Writing the
   full list is what the admin does, and it keeps the result exactly what you intended.
3. Leave the `daily_promos` array alone.

**Add a daily promo:** append an object to `daily_promos` with a new unique `id`, `title`, `venue`,
`days` (array), `location`, `description`, `imageUrl` (upload the photo to `public/images/` first, or
leave it empty) and, if given, `bookingUrl` / `googleMapsUrl` / `venueInstagram`. It shows last on
its days unless you add it to `promo_order`.

**Remove a promo, deal, event or happy hour:** delete the object from its array, and remove its id from
every `promo_order` day.

**Edit a venue:** change the field in `src/data/venues/<section>/<id>.json`. Never change `id` or
`category`, and never rename the file.

**Add a venue:** create `src/data/venues/<section>/<location>-<slug-of-name>.json` with `id` equal to
the file name (without `.json`), `category` equal to the folder, and `subcategory` as an array of
existing type values. Check that the id is not used in any section. It shows at the bottom of its
section until you add it to the order file.

**Move a venue in a section:** in `venue-order/<area>.json`, move its id inside the section array. If
the id is not listed, insert it. **Pin on one tab only:** set `"<section>__<type>": ["id", ...]`.

**Change home page text:** edit `src/data/home.json`.

**Add a type** (e.g. a new "Lunch" tab under Food): add `{ "name": "Lunch", "value": "lunch" }` to
that section's `subcategories` in `categories.json`. The value must be unique within the section. Adding a
new *section* needs code (routes, config). Ask Adam.

**Explain something to Ivan:** answer from `docs/ivan-guide.md` and the labels in section 2. He is not
technical: use the words on his screen (Save, Order on the website, Deals & events, Top pick), never
JSON, file names, commits or "publish". Give numbered clicks. He writes in short WhatsApp messages and
sends phone photos of his laptop screen. Work out from the photo which screen he is on before
answering. (Example, 2026-11-30: he scrolled past "Order on the website" and circled the drag
handle of the long list.)

## 6. Rules a hand edit must keep (or the admin or site breaks)

1. Venue file name equals its `id`; ids are unique across all sections and both areas.
2. Venue `category` equals its folder; every `subcategory` value exists in `categories.json` for that
   section; `subcategory` is always an array.
3. Venue `location` is `canggu` or `uluwatu`. Only happy hours, promos, deals and events may use
   `both`.
4. A venue's id goes in its own area's order file. An id in the wrong area's file is ignored.
5. Promos use `days` (array), never the old single `day`.
6. `promo_order` day keys are `Monday` … `Sunday`, and only list ids that run that day.
7. Images are `/images/<file>` and the file exists in `public/images/`. Keep uploads under 2 MB.
8. Links are full `https://` URLs. Instagram is `https://instagram.com/<handle>`.
9. Keep the JSON formatted like the admin writes it (2-space indent). The stale guard compares
   content, not formatting, so formatting alone will not trip it.
10. Event `date` is `YYYY-MM-DD`.
11. **Never put `[skip netlify]` or `[skip ci]` anywhere in a commit message**, not even quoted. The
    build is then skipped and the change never goes live (`test/admin-config.test.ts` guards the CMS
    side only).
12. Don't change files outside `src/data/` and `public/images/` for a content request. Code changes are
    a separate job.
13. Bold words are `**words**` on one line, no space just inside the stars. Anything else prints as typed.
14. Not yet checked: Decap may drop JSON keys that are not admin fields (e.g.
    `signatureNights` in one venue file, `endDate` on events) when Ivan next saves that entry. Don't
    rely on an extra key surviving his saves.

## 7. Check before pushing, and after

- `node -e "JSON.parse(require('fs').readFileSync('<file>','utf8'))"` on every file you touched.
- `npm test` (vitest) covers data shape and ordering, including `test/venue-data.test.ts` and
  `test/promo-days.test.ts`. Run it for anything beyond a one-field edit.
- After the push, confirm it is live: `curl -s https://canggupedia.netlify.app/build.json` shows the
  deployed commit. It should equal `git rev-parse HEAD` within about 3 minutes. Then open the page
  (e.g. `/daily-promos`) and check the change.
- If the build did not run, see `docs/publishing.md` → "Publishing manually".

## 8. Where things are

| Thing | Path |
|---|---|
| CMS config (screens, fields, labels, hints) | `src/pages/admin/config.yml.ts` |
| Admin page, save hooks, status strip, help panel | `public/admin/index.html` |
| Shared admin logic (ids, ordering, links, hours) | `public/admin/helpers.js` |
| Promo order screen | `public/admin/promo-order-widget.js` |
| Venue order screen | `public/admin/venue-order-widget.js` |
| One-click Save | `public/admin/one-click-save.js` |
| Manual build button function | `netlify/functions/deploy.js` |
| Admin chat (help assistant) | `public/admin/assistant.js`, `public/admin/assistant-ops.js`, `netlify/functions/assistant.js`, `netlify/assistant/`, `src/pages/admin/assistant-data.json.ts` |
| Site ordering and parsing | `src/lib/venues.ts`, `src/lib/promo-days.ts`, `src/lib/events.ts`, `src/lib/hours.ts`, `src/lib/links.ts` |
| Pages | `src/pages/daily-promos.astro`, `happy-hour.astro`, `deals.astro`, `events.astro`, `canggu/`, `uluwatu/` |
| Tests | `test/*.test.ts` (vitest), `e2e/*.spec.ts` (Playwright; admin screens run against a test backend via `npm run build:e2e`) |
| Ivan's own guide | `docs/ivan-guide.md` |
| Publishing and traps | `docs/publishing.md` |
| Admin UX history | `docs/admin-ux-audit.md` |

## 9. Admin chat (help assistant)

Added 2026-11-30. A round **Ask for help** button at the bottom right of `/admin/` opens a chat for
Ivan. He can ask how to do something (answered from `docs/ivan-guide.md`, also from a screenshot or a
pasted photo of his screen) or ask for a content change. A change is shown as plain English lines and
applied only after he presses **Yes, do it**, as ONE commit to `main` made from his own browser with
his own login, the same way a Save commits. Netlify builds it and the status strip counts down to
"Live on the website" (the chat fires the `cp:committed` event, which `index.html` listens for).

### Files

| Thing | Path |
|---|---|
| Browser UI, data fetch, commit flow | `public/admin/assistant.js` |
| Rules for every change (pure, tested) | `public/admin/assistant-ops.js` (`window.CpAssistantOps`) |
| Proxy to Gemini (login required) | `netlify/functions/assistant.js` |
| Prompt and Gemini call/parse (outside `netlify/functions` on purpose: every file there becomes a function) | `netlify/assistant/prompt.js`, `netlify/assistant/gemini.js` |
| Guide text + flat venue list, built at deploy time | `src/pages/admin/assistant-data.json.ts` → `/admin/assistant-data.json` |
| Chat log (Netlify Blobs) and its reader | `netlify/assistant/log.js`, `scripts/chat-log.mjs` |
| Tests | `test/assistant-ops.test.ts`, `test/assistant-function.test.ts`, `test/assistant-prompt.test.ts` |

### Change types (the contract with the model)

`validateChanges` rejects anything else, anything with an unknown id/day/area/section/tab, and any value
outside the per-list whitelist (same lists and fields as section 2). Lists: `happy_hours`, `daily_promos`,
`deals`, `events`.

1. `move_promo { day, id, position }`: writes the WHOLE day list to `promo_order[day]`, like the order screen.
2. `move_venue { area, section, tab?, id, position }`: same list the venue order screen shows (`effectiveOrder`), writes `venue-order/<area>.json` under `<section>` or `<section>__<tab>`.
3. `update_item { list, id, set }`
4. `add_item { list, item, use_attached_photo? }`: id is `slugify(title or venue)-<base36 time>`, appended to the array. Needs the required values of that list (including `location`).
5. `remove_item { list, id }`: for promos also cleans `promo_order`.
6. `update_venue { section, id, set, use_attached_photo? }`: never `id` or `category`.
7. `update_home { set }`

An empty text removes an optional value; required ones (title, venue name, days, area, date, venue link and type) can't be emptied. Links get the same clean-up as a Save. An attached photo is
downscaled to 1600 px JPEG and uploaded in the same commit as `public/images/<name>-<base36 time>.jpg`.

### Security model

- The function is only a proxy: it needs a logged-in Identity user (401 without), holds no GitHub token and
  never returns or logs `GEMINI_API_KEY`.
- All writes happen in the browser through git-gateway (`/.netlify/git/github/...`) with the editor's own
  JWT, so only invited editors can write.
- Every proposal is validated in the browser against freshly read files before it is shown, and again
  (fresh read) after "Yes, do it". Anything invalid is dropped and told to Ivan in plain words.
- The commit uses the git data API (blobs, tree, commit, then move `refs/heads/main`). If the move fails
  because someone saved meanwhile (409/422) the whole flow is redone once from fresh files.
- A commit message never contains `[skip netlify]` or `[skip ci]`: brackets are stripped from model text.

### Model and settings

- Model `gemini-3.8-flash` (constant `MODEL` in `netlify/assistant/gemini.js`), JSON mode, thinking level low.
- Env var `GEMINI_API_KEY`: Netlify, scope **Functions**. Not in the repo. Without it the function answers 503
  `no-key` and the chat says something went wrong.
- Netlify stops a synchronous function at 10 s; the Gemini call is aborted at 9 s (504 `slow`).
- Limits: body 5 MB, 30 messages, 4000 characters per message, image jpeg/png/webp up to 4 MB.

### Chat log (for improving the prompt)

Every question is logged (added 2026-11-30, Adam's ask) in the Netlify Blobs store `assistant-log`
(`netlify/assistant/log.js`). The function writes one `exchange` record per question: time, editor email,
the question, whether a photo was attached, the answer, the changes offered, error, Gemini time in ms and
the model. The key is a time-sortable `logId`, which the function returns to the browser. The browser then
reports what happened to the answer as `event` records under `<logId>.<event>-<time>`: `shown` (the preview
lines and the "I can't do" lines), `yes`, `no`, `done` or `failed` (with the message). The photo itself is
not stored. Logging is best effort: a slow or broken store never blocks or breaks the chat, and the log
write gets only the time left before Netlify's 10 s limit.

Read it: `node scripts/chat-log.mjs` (last 50), `--all`, or `--json` (one record per line, for analysis).
It needs `NETLIFY_AUTH_TOKEN` or a logged-in netlify CLI. Things to look for: answers that offered no
change where Ivan wanted one, `can't` lines, `no` after a preview (wrong proposal), `failed`, slow `ms`.

### Testing

`npm test` covers the rules, the function (mocked Gemini and log store) and the prompt. The browser flow itself (button,
upload, commit) is not covered by an automated test: try it on the live admin with a harmless change.

