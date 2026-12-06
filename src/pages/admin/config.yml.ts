import type { APIRoute } from 'astro';
import { stringify } from 'yaml';
import { categories, locations } from '../../data/category-config';
import { subOrderKey } from '../../lib/venues';
import { BOTH_AREAS } from '../../lib/areas';

// Only areas that have a page. A Seminyak option used to sit here, and a venue saved with it showed
// on no page at all (Mirror Bali, until 2026-10-12).
const areaOptions = Object.entries(locations).map(([value, label]) => ({ label, value }));

const imageField = (label = 'Photo') => ({
  label, name: 'imageUrl', widget: 'image', choose_url: false,
  // Optional: every page shows a placeholder without one. Required forced made-up photos, and a
  // venue that had none could not be saved at all.
  required: false,
  // "the library" was the media library, which is a name only the CMS uses — there is no door on
  // this screen labelled Library, so it named nothing Ivan could look for.
  hint: 'Click **Choose an image**, then **Upload** to pick a photo from your computer. Or pick one you uploaded before.',
});

// A field with nothing useful to say gets no hint at all rather than an empty grey line.
const linkField = (label: string, name: string, hint = '', required = false) => ({
  label, name, widget: 'string', required, ...(hint ? { hint } : {}),
});

// Admin fields a "simple" section leaves out. Ivan asked on 2026-12-02 for Wellness to have only
// name, area, type, photo, description, top pick, Maps and Instagram; opening hours and the rest
// go in the description, which the venue popup shows with its line breaks.
const SIMPLE_DROPS = new Set(['openingHours', 'priceRange', 'note', 'discountCode', 'tableBookingUrl', 'guestlistUrl', 'ticketUrl']);

// Fields one section leaves out. Food & Dining takes table bookings and tickets but no guestlist
// (Ivan, 2026-12-06: restaurants pay him commission on bookings and sometimes sell event tickets).
const SECTION_DROPS: Record<string, Set<string>> = { food: new Set(['guestlistUrl']) };

function venueCollection(cat: (typeof categories)[number], folder: string, singular: string, hoursExample: string, simple = false) {
  const drops = SECTION_DROPS[cat.value];
  const allFields = venueFields(cat, hoursExample, simple).filter((f) => !drops?.has(f.name));
  const types = cat.subcategories.length > 0 ? ' and one or more types' : '';
  return {
    name: `${cat.value}-venues`,
    label: cat.title,
    label_singular: singular,
    description: `${cat.title} venues. Every venue has an Area (Canggu or Uluwatu)${types}. To find one fast, type its name in the search box at the top.`,
    folder,
    format: 'json',
    extension: 'json',
    create: true,
    delete: true,
    identifier_field: 'name',
    slug: '{{id}}',
    summary: "{{name}}   ·   {{location | upper}}   {{featured | ternary('⭐ Top pick', '')}}",
    sortable_fields: [
      { field: 'name', label: 'Name', default_sort: 'asc' },
      { field: 'location', label: 'Area' },
      { field: 'featured', label: 'Top pick' },
    ],
    view_filters: [
      { label: 'Canggu only', field: 'location', pattern: '^canggu$' },
      { label: 'Uluwatu only', field: 'location', pattern: '^uluwatu$' },
      { label: 'Top picks only', field: 'featured', pattern: true },
    ],
    view_groups: [{ label: 'Area', field: 'location' }],
    fields: simple ? allFields.filter((f) => !SIMPLE_DROPS.has(f.name)) : allFields,
  };
}

function venueFields(cat: (typeof categories)[number], hoursExample: string, simple: boolean) {
  return [
      { label: 'Venue name', name: 'name', widget: 'string' },
      { label: 'Area', name: 'location', widget: 'select', default: 'canggu', options: areaOptions,
        hint: 'Decides which page the venue shows on (Canggu or Uluwatu).' },
      // A section with no types (BYOM since 2026-12-06) gets a hidden empty Type list: a required
      // select with nothing to pick blocked every Save. Adding a type under Categories & types
      // brings the select back.
      cat.subcategories.length > 0
        ? { label: 'Type', name: 'subcategory', widget: 'select', multiple: true, min: 1,
            options: cat.subcategories.map((s) => ({ label: s.name, value: s.value })),
            hint: 'Pick one or more. Missing a type? Add it under **Categories & types** in the left menu.' }
        : { label: 'Type', name: 'subcategory', widget: 'hidden', default: [] },
      imageField(),
      simple
        ? { label: 'Description', name: 'description', widget: 'text_bold',
            hint: 'The first lines show on the venue card. The whole text, line breaks and emojis included, shows when someone clicks **More**. Opening hours and prices can go here too.' }
        : { label: 'Short description', name: 'description', widget: 'text_bold', hint: '2 to 3 sentences. This shows on the venue card.' },
      { label: 'Show "Our Top Pick" badge', name: 'featured', widget: 'boolean', required: false, default: false,
        hint: 'Only for a few favourites. This adds the badge on the card. To move a venue up or down, use **Order of venues** in the left menu.' },
      linkField('Google Maps link', 'googleMapsUrl', 'Paste the link from Google Maps (Share → Copy link).', true),
      linkField('Instagram', 'instagramUrl', 'Paste the profile link or just the username, e.g. @cratecafe'),
      { label: 'Opening hours', name: 'openingHours', widget: 'string', required: false,
        // Was three sentences describing two ways in and what each one does to the page. The short
        // version leads with the thing he actually does — copy off Google, paste.
        hint: `Copy the whole week off Google and paste it here — the website lays it out day by day. One line like ${hoursExample} works too.` },
      { label: 'Price range', name: 'priceRange', widget: 'string', required: false, hint: 'e.g. $$ or 150k–300k IDR' },
      { label: 'Note', name: 'note', widget: 'text', required: false,
        hint: 'Shows as a yellow box when someone opens the venue. Good for "closed on Mondays" or "book ahead".' },
      // "popup" was the only name this panel gave that panel; the Note hint two lines up already
      // called the same thing "when someone opens the venue", so both say it that way now.
      { label: 'Discount code', name: 'discountCode', widget: 'string', required: false,
        hint: 'Shows in bold when someone opens the venue.' },
      // No leading "Optional." on these three: the CMS already prints "(optional)" in the label of
      // every field that is not required, so the hint was saying it a second time.
      linkField('Table booking link', 'tableBookingUrl', 'Adds a green "Table Booking" button. WhatsApp links work: wa.me/62812…'),
      linkField('Guestlist link', 'guestlistUrl', 'Adds a blue "Guestlist" button.'),
      linkField('Ticket link', 'ticketUrl', 'Adds a purple "Ticket" button.'),
      { label: 'Ref', name: 'id', widget: 'hidden' },
      { label: 'Section', name: 'category', widget: 'hidden', default: cat.value },
  ];
}

const byValue = Object.fromEntries(categories.map((c) => [c.value, c]));
const venueCollections = [
  venueCollection(byValue['food'], 'src/data/venues/food', 'food venue', '8AM – 10PM'),
  venueCollection(byValue['hangout'], 'src/data/venues/hangout', 'hangout venue', '5PM – 2AM'),
  venueCollection(byValue['wellness'], 'src/data/venues/wellness', 'wellness venue', '6AM – 10PM', true),
  venueCollection(byValue['fun-family'], 'src/data/venues/fun-family', 'fun & family venue', '9AM – 6PM'),
  venueCollection(byValue['coffee-matcha'], 'src/data/venues/coffee-matcha', 'coffee & matcha venue', '7AM – 5PM'),
  venueCollection(byValue['co-working'], 'src/data/venues/co-working', 'co working venue', '8AM – 8PM'),
  venueCollection(byValue['byob'], 'src/data/venues/byob', 'BYOM venue', '8AM – 9PM'),
  venueCollection(byValue['services'], 'src/data/venues/services', 'service', '9AM – 6PM'),
];

/**
 * Decap cannot drag-reorder entries across a folder collection, so the running order lives
 * in its own file per area: a list of venue ids that Ivan drags. src/lib/venues.ts sorts by
 * that list, and anything missing from it falls to the bottom.
 */
function orderListField(
  name: string,
  label: string,
  collectionValue: string,
  hint: string,
  area: string,
  subOrder: string[],
  subcategory?: string,
) {
  return {
    label,
    name,
    // Not Decap's `list`. That widget cannot start closed, cannot number its rows, cannot be
    // reordered by anything except dragging, and shows only the ids already stored — so a tab
    // nobody has ordered yet renders as an empty box. All four were reported on 2026-08-31.
    // public/admin/venue-order-widget.js does the lot and explains why each of the obvious
    // config-only answers (`collapsed`, `summary`, `minimize_collapsed`) does not work.
    // The stored value is unchanged: a plain array of venue ids, empty until one is moved.
    widget: 'venue_order',
    required: false,
    hint,
    // Everything below is read by the widget off its own field definition. It queries the venue
    // collection through Decap's own search action, so the list is whatever is in the CMS right
    // now — a venue created a minute ago included.
    collection: `${collectionValue}-venues`,
    // One order file covers one area, so the list is narrowed to it. This used to be a Decap
    // relation `filters` entry and had to be, because without it the Canggu lists offered Uluwatu
    // venues: picking one saved happily and changed nothing, since the id never matches on that
    // page. The widget now derives the list instead of offering a picker, so the same guarantee
    // comes from the filter below rather than from Decap.
    area,
    // The sibling field holding the section order. A tab list inherits it until it has one of its
    // own, exactly as mergeOrder does on the site.
    section: collectionValue,
    // Left off the section's own list. Note this is applied by the widget, not by Decap: Decap's
    // relation filter cannot match inside an array, and `subcategory` is an array — probed
    // directly, a subcategory-filtered relation control offered 0 venues where the unfiltered one
    // offered 12.
    ...(subcategory ? { subcategory } : {}),
    // The tab order from category-config, used by the tie-break rule that ranks venues no one has
    // placed by hand. Without it the widget's order drifts from the website's for those venues.
    sub_order: subOrder,
  };
}

/**
 * One main list per section, then one optional list per type within it.
 *
 * The per-type lists start empty and empty means "use the main order", so nothing about the
 * site changes until Ivan actually drags something. That matters: he only wants a custom
 * Dinner order, and should not have to rebuild the other sixteen type lists to get it.
 *
 * This is 21 lists per area rather than 4. An empty list is only a label and an Add button,
 * so the screen stays short until the lists are used.
 */
function orderFieldsFor(areaLabel: string, areaValue: string) {
  return categories.flatMap((cat) => {
    const subOrder = cat.subcategories.map((s) => s.value);
    return [
      orderListField(
        cat.value,
        `${cat.title} — whole section`,
        cat.value,
        // Short on purpose. There are 21 of these lists per area, so a paragraph on each one
        // buries the actual controls under a wall of near-identical grey text — which is the
        // state that made this screen unusable in the first place. The full explanation lives
        // once, in the collection description at the top of the page.
        `The order on the ${areaLabel} ${cat.title} page, All tab.`,
        areaValue,
        subOrder,
      ),
      ...cat.subcategories.map((sub) =>
        orderListField(
          subOrderKey(cat.value, sub.value),
          `${cat.title} — ${sub.name} tab only`,
          cat.value,
          `Only the ${sub.name} tab. Until you move one here, it follows the section order above.`,
          areaValue,
          subOrder,
          sub.value,
        ),
      ),
    ];
  });
}

const venueOrderCollection = {
  name: 'venue-order',
  // "Venue order" reads as an order someone placed for a venue. This says what the screen is.
  label: 'Order of venues',
  description:
    'The order venues show up on the website. Open a list, type a new number next to a venue and ' +
    'press Enter — it jumps to that place and the rest shift down by one. Then press Save. ' +
    'Every list already holds every venue that belongs in it, including ones you added a minute ' +
    'ago, so there is nothing here to add. ' +
    'Each section has one list for the whole section plus one list per tab. A tab follows the ' +
    'section order until you move something inside it, and keeps its own order from then on.',
  editor: { preview: false },
  files: [
    {
      name: 'canggu', label: 'Canggu', file: 'src/data/venue-order/canggu.json', format: 'json',
      fields: orderFieldsFor('Canggu', 'canggu'),
    },
    {
      name: 'uluwatu', label: 'Uluwatu', file: 'src/data/venue-order/uluwatu.json', format: 'json',
      fields: orderFieldsFor('Uluwatu', 'uluwatu'),
    },
  ],
};

// Deals only: one promo can run in both areas, so Ivan posts it once (2026-10-20).
const areaSelect = {
  label: 'Area', name: 'location', widget: 'select', default: 'canggu',
  options: [...areaOptions, { label: 'Canggu and Uluwatu', value: BOTH_AREAS }],
  hint: 'Pick Canggu and Uluwatu to show it on both pages.',
};

// text_bold = a text box with a B button (public/admin/text-bold-widget.js, Ivan 2026-12-06); the
// website prints the starred words bold (src/lib/bold.ts).
const moreInfoField = {
  label: 'More info', name: 'moreInfo', widget: 'text_bold', required: false,
  hint: 'Shows when someone presses MORE, e.g. how to book a table. Leave empty and the card has no MORE button.',
};

// Right under Venue on purpose: Ivan missed it lower down, below Description and Area (2026-11-10).
// Empty is fine when the venue has its own page: the card borrows that link (src/lib/promo-maps.ts).
const promoMapsField = linkField(
  '📍 Google Maps link (Map button)',
  'googleMapsUrl',
  'Google Maps → the venue → Share → Copy link, paste it here. Empty: the card uses the venue page\'s link if the venue is on the site, otherwise it has no Map button.',
);

const dealsCollection = {
  name: 'deals',
  label: 'Deals & events',
  description: 'Happy hours, daily promos, deals and upcoming events. Open one, add or change an item, then Save. It goes on the website by itself about 2 minutes later.',
  editor: { preview: false },
  files: [
    {
      name: 'happy-hours', label: 'Happy hours', file: 'src/data/happy-hours.json', format: 'json',
      fields: [{
        label: 'Happy hours', name: 'happy_hours', label_singular: 'happy hour', widget: 'list',
        summary: '{{fields.venue}} — {{fields.time}}',
        fields: [
          { label: 'Venue', name: 'venue', widget: 'string' },
          imageField(),
          { label: 'Days', name: 'days', widget: 'select', multiple: true,
            options: ['Daily', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] },
          { label: 'Time', name: 'time', widget: 'string', hint: 'e.g. 5PM – 7PM' },
          { label: 'Offer', name: 'offer', widget: 'string', hint: 'e.g. 2-for-1 cocktails' },
          areaSelect,
          linkField('Google Maps link', 'googleMapsUrl', 'Paste the link from Google Maps.', true),
          linkField('Instagram', 'instagramUrl', 'Profile link or username, e.g. @prettypoisonbali'),
          { label: 'Ref', name: 'id', widget: 'hidden' },
        ],
      }],
    },
    {
      name: 'daily-promos', label: 'Daily promos', file: 'src/data/daily-promos.json', format: 'json',
      fields: [{
        // Above the list on purpose: with 50 promos the list is a long scroll. Never stored — the
        // admin's preSave puts the promos in this order and drops the field (promo-order-widget.js).
        label: 'Order on the website', name: 'promo_order', widget: 'promo_order', required: false,
        hint: 'Open a day, type a new number next to a promo and press Enter. It jumps to that place and the rest shift down by one. Then Save. New promos go to the bottom of their day.',
      }, {
        label: 'Daily promos', name: 'daily_promos', label_singular: 'promo', widget: 'list',
        summary: '{{fields.days}} — {{fields.title}}',
        fields: [
          { label: 'Title', name: 'title', widget: 'string', hint: 'e.g. Taco Tuesday' },
          { label: 'Days', name: 'days', widget: 'select', multiple: true, options: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], hint: 'Pick every day it runs (e.g. Tuesday and Thursday). The promo shows on each of those days.' },
          { label: 'Venue', name: 'venue', widget: 'string' },
          promoMapsField,
          imageField(),
          { label: 'Description', name: 'description', widget: 'text_bold' },
          areaSelect,
          linkField('Booking link', 'bookingUrl', 'Adds a green Book button. A WhatsApp link opens a chat: wa.me/62812…'),
          linkField('Venue Instagram', 'venueInstagram', 'Profile link or username, e.g. @labrisabali'),
          moreInfoField,
          { label: 'Ref', name: 'id', widget: 'hidden' },
        ],
      }],
    },
    {
      name: 'deals', label: 'Deals', file: 'src/data/deals.json', format: 'json',
      fields: [{
        label: 'Deals', name: 'deals', label_singular: 'deal', widget: 'list',
        summary: '{{fields.title}} — {{fields.venue}}',
        fields: [
          { label: 'Title', name: 'title', widget: 'string', hint: 'e.g. Christmas Set Menu' },
          { label: 'When', name: 'timing', widget: 'string', required: false, hint: 'e.g. Every day, or 20 to 26 December' },
          { label: 'Venue', name: 'venue', widget: 'string' },
          promoMapsField,
          imageField(),
          { label: 'Description', name: 'description', widget: 'text_bold' },
          areaSelect,
          linkField('Booking link', 'bookingUrl', 'Adds a green Book button. A WhatsApp link opens a chat: wa.me/62812…'),
          linkField('Venue Instagram', 'venueInstagram', 'Profile link or username, e.g. @labrisabali'),
          moreInfoField,
          { label: 'Ref', name: 'id', widget: 'hidden' },
        ],
      }],
    },
    {
      name: 'events', label: 'Events', file: 'src/data/events.json', format: 'json',
      fields: [{
        label: 'Events', name: 'events', label_singular: 'event', widget: 'list',
        summary: '{{fields.date}} — {{fields.title}}',
        fields: [
          { label: 'Title', name: 'title', widget: 'string' },
          { label: 'Date', name: 'date', widget: 'datetime', format: 'YYYY-MM-DD', date_format: 'YYYY-MM-DD', time_format: false, picker_utc: true },
          { label: 'Venue', name: 'venue', widget: 'string' },
          imageField(),
          areaSelect,
          { label: 'Price', name: 'price', widget: 'string', required: false, hint: 'e.g. Free, or 150k IDR' },
          { label: 'Description', name: 'description', widget: 'text_bold', required: false },
          linkField('Ticket link', 'ticketUrl'),
          { label: 'Ref', name: 'id', widget: 'hidden' },
        ],
      }],
    },
  ],
};

const categoriesCollection = {
  name: 'settings',
  // Kept as "Categories" at Adam's request (2026-08-31) after a pass that had renamed it to
  // "Sections & types" for consistency with the order screen. It is the name he and Ivan use out
  // loud, which beats matching the rest of the panel. Do not rename it again.
  label: 'Categories & types',
  description: 'The types you can pick on a venue (Brunch, Padel, Yoga…). Add or rename them here. A new type appears on every venue about 2 minutes after you press Save — reload this page to see it.',
  editor: { preview: false },
  files: [{
    name: 'categories', label: 'Categories & types', file: 'src/data/categories.json', format: 'json',
    fields: [{
      label: 'Sections', name: 'categories', label_singular: 'section', widget: 'list',
      allow_add: false, allow_remove: false, collapsed: true, summary: '{{fields.title}}',
      hint: 'The main sections of the website. Open one to add or rename its types. To add a whole new section, ask Adam.',
      fields: [
        { label: 'Section name', name: 'title', widget: 'string' },
        { label: 'Line under the section name', name: 'description', widget: 'string' },
        { label: 'Types', name: 'subcategories', label_singular: 'type', widget: 'list', summary: '{{fields.name}}',
          fields: [
            { label: 'Type name', name: 'name', widget: 'string', hint: 'e.g. Brunch, Padel, Rooftop' },
            { label: 'Key', name: 'value', widget: 'hidden' },
          ] },
        { label: 'Key', name: 'value', widget: 'hidden' },
      ],
    }],
  }],
};

/**
 * The front page. Only the parts Ivan should be able to change are here — the two area photos and
 * the three lines above them. The rest of that page is navigation and stays in the template, so
 * there is nothing on this screen he can press that breaks a link.
 */
const homeCollection = {
  name: 'home',
  label: 'Home page',
  description: 'The front page of the website: the three lines at the top and the two photos for Canggu and Uluwatu. Change what you need, press Save. The website updates about 2 minutes later.',
  editor: { preview: false },
  files: [{
    name: 'home', label: 'Home page', file: 'src/data/home.json', format: 'json',
    // The three lines are named by where they sit, top to bottom, because that is the only way to
    // tell them apart on the screen: "Big heading / Line under it / Short intro" left two of them
    // describing the same place.
    fields: [
      { label: 'Big heading', name: 'title', widget: 'string', hint: 'The large title at the very top.' },
      { label: 'Second line', name: 'tagline', widget: 'string', hint: 'Right under the big heading.' },
      { label: 'Third line', name: 'intro', widget: 'text', hint: 'One sentence, under the two lines above.' },
      { ...imageField('Canggu photo'), name: 'cangguImage',
        hint: 'The photo on the Canggu card. Wide photos look best.' },
      { ...imageField('Uluwatu photo'), name: 'uluwatuImage',
        hint: 'The photo on the Uluwatu card. Wide photos look best.' },
    ],
  }],
};

export const GET: APIRoute = ({ site }) => {
  const siteUrl = (site?.toString() || 'https://canggupedia.netlify.app').replace(/\/$/, '');
  const backend =
    process.env.CMS_BACKEND === 'test-repo'
      ? { name: 'test-repo' }
      : {
          name: 'git-gateway',
          branch: process.env.HEAD || 'main',
          // No [skip netlify]: every Save builds and goes live on its own. The old two-step flow (save,
          // then press "Put online now") left Ivan's 2026-10-06 promo unpublished for six days.
          commit_messages: {
            create: 'Add {{collection}}: {{slug}}',
            update: 'Update {{collection}}: {{slug}}',
            delete: 'Remove {{collection}}: {{slug}}',
            uploadMedia: 'Upload photo: {{path}}',
            deleteMedia: 'Delete photo: {{path}}',
          },
        };

  const config = {
    backend,
    publish_mode: 'simple',
    site_url: siteUrl,
    display_url: siteUrl,
    logo: { src: '/logo.svg', show_in_header: true },
    media_folder: 'public/images',
    public_folder: '/images',
    slug: { encoding: 'ascii', clean_accents: true },
    collections: [homeCollection, ...venueCollections, venueOrderCollection, dealsCollection, categoriesCollection],
  };

  return new Response(stringify(config, { lineWidth: 0, aliasDuplicateObjects: false }), {
    headers: { 'Content-Type': 'text/yaml; charset=utf-8' },
  });
};
