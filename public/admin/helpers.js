(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CpHelpers = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  /**
   * Hand port of boldParts from src/lib/bold.ts (test/bold.test.ts keeps them equal): splits a
   * text into plain and bold pieces at double-star pairs that stay on one line.
   */
  function boldParts(text) {
    var s = text == null ? '' : String(text);
    var re = /\*\*([^\s*](?:[^\n]*?[^\s*])??)\*\*/g, parts = [], last = 0, m;
    while ((m = re.exec(s)) !== null) {
      if (m.index > last) parts.push({ text: s.slice(last, m.index), bold: false });
      parts.push({ text: m[1], bold: true });
      last = m.index + m[0].length;
    }
    if (last < s.length) parts.push({ text: s.slice(last), bold: false });
    return parts;
  }

  /**
   * What the admin's B button does to a text box (text-bold-widget.js). Works on the selected
   * letters, not on the stars: if every selected word is already bold, B takes the bold off;
   * otherwise it makes them all bold. The touched lines are then written out again with one pair
   * of stars round each bold stretch, spaces kept outside, so a selection that starts inside bold
   * words or runs across two of them can never leave stray stars (code review, 2026-12-06).
   * Returns the new text and the selection to restore (round the words, stars outside), or null
   * when nothing but spaces is selected.
   */
  function toggleBold(value, start, end) {
    var v = value == null ? '' : String(value);
    var s = Math.max(0, Math.min(start, end)), e = Math.min(v.length, Math.max(start, end));
    while (s < e && /\s/.test(v[s])) s++;
    while (e > s && /\s/.test(v[e - 1])) e--;
    if (s >= e) return null;
    // Pairs never cross a line, so only the touched lines need rewriting.
    var from = v.lastIndexOf('\n', s - 1) + 1;
    var to = v.indexOf('\n', e);
    if (to === -1) to = v.length;
    var seg = v.slice(from, to);
    // Each visible letter with its bold flag and its place in the segment.
    var chars = [];
    var re = /\*\*([^\s*](?:[^\n]*?[^\s*])??)\*\*/g, last = 0, m, i;
    function plain(a, b) { for (var k = a; k < b; k++) chars.push({ c: seg[k], bold: false, at: k }); }
    while ((m = re.exec(seg)) !== null) {
      plain(last, m.index);
      for (i = 0; i < m[1].length; i++) chars.push({ c: m[1][i], bold: true, at: m.index + 2 + i });
      last = m.index + m[0].length;
    }
    plain(last, seg.length);
    var ps = 0, pe = 0;
    for (i = 0; i < chars.length; i++) {
      if (chars[i].at < s - from) ps = i + 1;
      if (chars[i].at < e - from) pe = i + 1;
    }
    var allBold = true, any = false;
    for (i = ps; i < pe; i++) {
      if (/\s/.test(chars[i].c)) continue;
      any = true;
      if (!chars[i].bold) allBold = false;
    }
    if (!any) return null;
    for (i = ps; i < pe; i++) chars[i].bold = !allBold;
    // Write the segment out again; out[i] = where letter i lands.
    var text = '', out = [], j;
    i = 0;
    while (i < chars.length) {
      if (!chars[i].bold || chars[i].c === '\n') { out[i] = text.length; text += chars[i].c; i++; continue; }
      j = i;
      while (j < chars.length && chars[j].bold && chars[j].c !== '\n') j++;
      var a = i, b = j;
      while (a < b && /\s/.test(chars[a].c)) a++;
      while (b > a && /\s/.test(chars[b - 1].c)) b--;
      for (var k = i; k < j; k++) {
        if (k === a && a < b) text += '**';
        out[k] = text.length; text += chars[k].c;
        if (k === b - 1 && a < b) text += '**';
      }
      i = j;
    }
    return { value: v.slice(0, from) + text + v.slice(to), start: from + out[ps], end: from + out[pe - 1] + 1 };
  }

  function slugify(s) {
    return String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
      .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
  function fixUrl(v, kind) {
    if (v === undefined || v === null) return v;
    v = String(v).trim();
    if (!v) return '';
    if (/^https?:\/\//i.test(v)) return v;
    if (/^(mailto|tel):/i.test(v)) return v;
    if (kind === 'instagram') {
      var handle = v.replace(/^@/, '').replace(/^(www\.)?instagram\.com\//i, '').replace(/[\/?#].*$/, '');
      if (/^[A-Za-z0-9._]{1,30}$/.test(handle)) return 'https://instagram.com/' + handle;
    }
    if (!/\s/.test(v) && v.indexOf('.') !== -1) return 'https://' + v.replace(/^\/+/, '');
    return v;
  }
  function fixLinks(map, plain, insta) {
    plain.forEach(function (k) { if (map.get(k)) map = map.set(k, fixUrl(map.get(k))); });
    insta.forEach(function (k) { if (map.get(k)) map = map.set(k, fixUrl(map.get(k), 'instagram')); });
    return map;
  }

  /**
   * A hand port of parseOpeningHours from src/lib/hours.ts, kept byte-for-byte equivalent in
   * behaviour so the CMS preview shows what the website will actually render.
   *
   * Why a copy at all: the website renderer is TypeScript compiled by Astro, and this file is a
   * plain script the admin page loads straight from /admin/. There is no build step between them
   * to share through. Before this existed the preview printed the raw string, so Ivan pasted a
   * week out of Google, saw one run-on line, and reported the hours as broken — while the live
   * page was already showing a correct day-by-day table.
   *
   * The drift risk is real and is covered by a test: test/hours.test.ts runs this function and
   * the TypeScript one over every opening-hours string in src/data plus every fixture, and fails
   * if they ever disagree. Change one, change both.
   */
  var DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

  var DAY_PATTERN =
    /\b(monday|mon|tuesday|tues|tue|wednesday|wednes|weds|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat|sunday|sun)\b/gi;

  var CANONICAL = {
    mon: 'Monday', monday: 'Monday',
    tue: 'Tuesday', tues: 'Tuesday', tuesday: 'Tuesday',
    wed: 'Wednesday', weds: 'Wednesday', wednes: 'Wednesday', wednesday: 'Wednesday',
    thu: 'Thursday', thur: 'Thursday', thurs: 'Thursday', thursday: 'Thursday',
    fri: 'Friday', friday: 'Friday',
    sat: 'Saturday', saturday: 'Saturday',
    sun: 'Sunday', sunday: 'Sunday'
  };

  var CLOCK = '\\d{1,2}(?:[:.]\\d{2})?\\s*(?:am|pm)?';
  var DASH = '(?:[-–—−‐]+|to|till|til|until)';
  var OPEN_ENDED = '(?:late(?:\\s*night)?|midnight|close|closing)';
  var RANGE = CLOCK + '\\s*' + DASH + '\\s*(?:' + CLOCK + '|' + OPEN_ENDED + ')';
  var SEPARATOR = '(?:[,&/;+]|and)';
  var HOURS_TEXT = new RegExp(
    '^(?:closed|' + RANGE + '(?:\\s*' + SEPARATOR + '\\s*' + RANGE + ')*)$',
    'i'
  );

  function cleanHours(raw) {
    return raw
      .replace(/\s+/g, ' ')
      .replace(/^[\s:\-–—−‐,;|]+/, '')
      .replace(/[\s,;|.]+$/, '')
      .trim();
  }

  function parseOpeningHours(input) {
    if (!input) return null;

    var matches = [];
    DAY_PATTERN.lastIndex = 0;
    var m;
    while ((m = DAY_PATTERN.exec(input)) !== null) matches.push(m);
    if (matches.length < 2) return null;

    // Anything written before the first day name has nowhere to go in a table, so it would
    // simply vanish from the page. Printing the line as typed beats silently dropping it.
    if (/[a-z0-9]/i.test(input.slice(0, matches[0].index || 0))) return null;

    var found = {};
    for (var i = 0; i < matches.length; i++) {
      var start = (matches[i].index || 0) + matches[i][0].length;
      var end = i + 1 < matches.length ? (matches[i + 1].index || input.length) : input.length;
      var hours = cleanHours(input.slice(start, end));

      if (!hours || !HOURS_TEXT.test(hours)) return null;

      var day = CANONICAL[matches[i][1].toLowerCase()];
      if (Object.prototype.hasOwnProperty.call(found, day)) return null;
      found[day] = hours;
    }

    return DAYS.filter(function (d) {
      return Object.prototype.hasOwnProperty.call(found, d);
    }).map(function (d) {
      return { day: d, hours: found[d] };
    });
  }

  /**
   * A hand port of subsOf / mergeOrder / sortVenues from src/lib/venues.ts, for the same reason
   * as parseOpeningHours above: the venue-order widget is a plain script and cannot import the
   * TypeScript the website sorts with.
   *
   * This one matters more than the hours port. The widget shows Ivan a numbered list and tells
   * him that is the order the page will use, so if the two rules disagree the CMS is lying about
   * the one thing it exists to control. test/venue-order-parity.test.ts runs this and the
   * TypeScript over every area, section and tab in src/data and fails on any difference.
   * **Change one, change both.**
   */
  function subsOf(v) {
    if (Array.isArray(v.subcategory)) return v.subcategory;
    return v.subcategory ? [v.subcategory] : [];
  }

  function mergeOrder(typeOrder, sectionOrder) {
    if (!typeOrder || !typeOrder.length) return sectionOrder;
    var pinned = {};
    var head = [];
    typeOrder.forEach(function (id) {
      if (Object.prototype.hasOwnProperty.call(pinned, id)) return;
      pinned[id] = true;
      head.push(id);
    });
    return head.concat(
      sectionOrder.filter(function (id) {
        return !Object.prototype.hasOwnProperty.call(pinned, id);
      })
    );
  }

  function sortVenues(venues, subOrder, orderIds) {
    // First occurrence wins, so a venue listed twice keeps its highest position.
    var rank = {};
    (orderIds || []).forEach(function (id, i) {
      if (!Object.prototype.hasOwnProperty.call(rank, id)) rank[id] = i;
    });
    function rankOf(id) {
      return Object.prototype.hasOwnProperty.call(rank, id) ? rank[id] : undefined;
    }
    function trailing(id) {
      var m = String(id).match(/-(\d+)$/);
      return m ? parseInt(m[1], 10) : NaN;
    }
    return venues.slice().sort(function (a, b) {
      var ra = rankOf(a.id);
      var rb = rankOf(b.id);
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined) return -1;
      if (rb !== undefined) return 1;

      if (a.featured && !b.featured) return -1;
      if (!a.featured && b.featured) return 1;
      var subDiff = subOrder.indexOf(subsOf(a)[0]) - subOrder.indexOf(subsOf(b)[0]);
      if (subDiff !== 0) return subDiff;
      var aNum = trailing(a.id);
      var bNum = trailing(b.id);
      if (!isNaN(aNum) && !isNaN(bNum) && aNum !== bNum) return aNum - bNum;
      if (isNaN(aNum) !== isNaN(bNum)) return isNaN(aNum) ? 1 : -1;
      return String(a.name).localeCompare(String(b.name));
    });
  }

  /**
   * The venues one order list is responsible for, in the order the website will show them.
   *
   * `venues` is every venue of that section, already narrowed to the area. `stored` is what the
   * list holds today and is allowed to be empty: an untouched tab list inherits the section
   * order, exactly as subOrdersFor + mergeOrder do on the site. For a section's own list `stored`
   * IS the section order and `sectionOrder` is unused.
   */
  function effectiveOrder(venues, stored, sectionOrder, sub, subOrder) {
    var candidates = sub
      ? venues.filter(function (v) {
          return subsOf(v).indexOf(sub) !== -1;
        })
      : venues.slice();
    var orderIds = sub ? mergeOrder(stored, sectionOrder || []) : stored || [];
    return sortVenues(candidates, subOrder || [], orderIds).map(function (v) {
      return v.id;
    });
  }

  /**
   * `base`, or `base-2`, `base-3`… whichever is not in `taken`. An empty base (a name made only of
   * symbols or emoji) becomes `fallback`. Mirrors uniqueKeys in src/data/category-config.ts: two
   * types with the same key give the order screen two fields with one name, and the admin stops
   * loading.
   */
  function uniqueKey(base, taken, fallback) {
    base = base || fallback;
    var key = base;
    for (var n = 2; taken.indexOf(key) !== -1; n++) key = base + '-' + n;
    return key;
  }

  /** Daily promos in week order, Monday first. Same-day promos keep the order they were in. */
  function sortByWeekday(items, dayOf) {
    var rank = function (it) { var i = DAYS.indexOf(dayOf(it)); return i === -1 ? DAYS.length : i; };
    return items
      .map(function (it, i) { return { it: it, i: i }; })
      .sort(function (a, b) { return rank(a.it) - rank(b.it) || a.i - b.i; })
      .map(function (x) { return x.it; });
  }

  /** Daily promos in week order, and within a day in the order Ivan set on the order screen
   *  (`order` is { Monday: [ids] }). A promo missing from its day's list (new, or moved from another
   *  day) goes after the listed ones, keeping the order it was already in. */
  function orderPromos(items, order, dayOf, idOf) {
    order = order || {};
    var dayRank = function (it) { var i = DAYS.indexOf(dayOf(it)); return i === -1 ? DAYS.length : i; };
    var posRank = function (it) {
      var ids = order[dayOf(it)] || [];
      var i = ids.indexOf(idOf(it));
      return i === -1 ? ids.length : i;
    };
    return items
      .map(function (it, i) { return { it: it, i: i }; })
      .sort(function (a, b) { return dayRank(a.it) - dayRank(b.it) || posRank(a.it) - posRank(b.it) || a.i - b.i; })
      .map(function (x) { return x.it; });
  }

  /** Days a daily promo runs: `days` (since 2026-11-10) or the older single `day`, in week order.
   *  Line-for-line mirror of src/lib/promo-days.ts; test/promo-days.test.ts runs both. */
  function promoDays(promo) {
    var list = Array.isArray(promo.days) && promo.days.length ? promo.days : promo.day ? [promo.day] : [];
    return DAYS.filter(function (d) { return list.indexOf(d) !== -1; });
  }

  /** One day's promos: the ids in order[day] first, in that order, then the rest in file order. */
  function promosForDay(promos, order, day) {
    var ids = (order && order[day]) || [];
    var rank = function (p) {
      var i = p.id ? ids.indexOf(p.id) : -1;
      return i === -1 ? ids.length : i;
    };
    return promos
      .map(function (p, i) { return { p: p, i: i }; })
      .filter(function (x) { return promoDays(x.p).indexOf(day) !== -1; })
      .sort(function (a, b) { return rank(a.p) - rank(b.p) || a.i - b.i; })
      .map(function (x) { return x.p; });
  }

  /** The stored per-day order, cleaned for saving: only ids of promos that still run that day,
   *  no duplicates, no empty days. Returns null when nothing is left to store. */
  function cleanPromoOrder(promos, order) {
    var out = {}, any = false;
    DAYS.forEach(function (day) {
      var list = (order && order[day]) || [];
      var running = promos.filter(function (p) { return p.id && promoDays(p).indexOf(day) !== -1; })
        .map(function (p) { return p.id; });
      var kept = [];
      list.forEach(function (id) { if (running.indexOf(id) !== -1 && kept.indexOf(id) === -1) kept.push(id); });
      if (kept.length) { out[day] = kept; any = true; }
    });
    return any ? out : null;
  }

  /** One string per JSON value whatever its key order, spacing or trailing newline, so two copies
   *  of a data file compare equal when only formatting differs. Text that is not JSON compares as
   *  trimmed text. */
  function canonical(v) {
    if (typeof v === 'string') {
      try { v = JSON.parse(v); } catch (e) { return 'text:' + v.trim(); }
    }
    return JSON.stringify(sortKeys(v === undefined ? null : v));
  }
  function sortKeys(v) {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (!v || typeof v !== 'object') return v;
    var out = {};
    Object.keys(v).sort().forEach(function (k) { if (v[k] !== undefined) out[k] = sortKeys(v[k]); });
    return out;
  }

  /** The text of a GitHub contents-API file (base64, wrapped every 60 characters, UTF-8). */
  function decodeBase64Utf8(b64) {
    var bin = atob(String(b64 || '').replace(/\s/g, '')), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  return {
    canonical: canonical,
    decodeBase64Utf8: decodeBase64Utf8,
    uniqueKey: uniqueKey,
    sortByWeekday: sortByWeekday,
    orderPromos: orderPromos,
    promoDays: promoDays,
    promosForDay: promosForDay,
    cleanPromoOrder: cleanPromoOrder,
    slugify: slugify,
    fixUrl: fixUrl,
    fixLinks: fixLinks,
    parseOpeningHours: parseOpeningHours,
    boldParts: boldParts,
    toggleBold: toggleBold,
    subsOf: subsOf,
    mergeOrder: mergeOrder,
    sortVenues: sortVenues,
    effectiveOrder: effectiveOrder,
    DAYS: DAYS
  };
});
