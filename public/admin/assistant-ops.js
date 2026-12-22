/**
 * The content changes the admin help chat is allowed to make. Pure: no DOM, no network, so the
 * rules can be tested (test/assistant-ops.test.ts) and the browser script (assistant.js) only has
 * to fetch, show and commit.
 *
 * The model proposes changes as small objects (see docs/admin-for-agents.md, section 9). Nothing it
 * says is trusted: every change is checked here against fresh data and a per-list whitelist of
 * fields before Ivan sees it, and again right before it is applied. Each rule mirrors what the
 * admin screens do on Save (public/admin/index.html preSave hooks, promo-order-widget.js,
 * venue-order-widget.js); ordering comes from CpHelpers, never re-implemented here.
 *
 * state = { files: { '<path>': <parsed file> }, venues: [{ id, name, location, category,
 * subcategory, featured }] }. Changes are checked and applied one after the other on a working
 * copy, so a second change sees the result of the first.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root.CpHelpers);
  else root.CpAssistantOps = factory(root.CpHelpers);
})(typeof self !== 'undefined' ? self : this, function (H) {
  var P_PROMOS = 'src/data/daily-promos.json';
  var P_CATS = 'src/data/categories.json';
  var P_HOME = 'src/data/home.json';
  var AREAS = ['canggu', 'uluwatu'];

  var LISTS = {
    happy_hours: { path: 'src/data/happy-hours.json', label: 'happy hour', nameKey: 'venue',
      required: ['venue', 'days', 'location'],
      fields: { venue: 's', days: 'hhdays', time: 's', offer: 's', location: 'loc3', imageUrl: 's', googleMapsUrl: 's', instagramUrl: 's' },
      plain: ['googleMapsUrl', 'ticketUrl'], insta: ['instagramUrl', 'venueInstagram'] },
    daily_promos: { path: P_PROMOS, label: 'daily promo', nameKey: 'title',
      required: ['title', 'venue', 'days', 'location'],
      fields: { title: 's', venue: 's', days: 'days', location: 'loc3', imageUrl: 's', description: 's', googleMapsUrl: 's', bookingUrl: 's', venueInstagram: 's', moreInfo: 's' },
      plain: ['googleMapsUrl', 'ticketUrl'], insta: ['instagramUrl', 'venueInstagram'] },
    deals: { path: 'src/data/deals.json', label: 'deal', nameKey: 'title',
      required: ['title', 'location'],
      fields: { title: 's', timing: 's', venue: 's', googleMapsUrl: 's', imageUrl: 's', description: 's', location: 'loc3', bookingUrl: 's', venueInstagram: 's', moreInfo: 's' },
      plain: ['googleMapsUrl', 'ticketUrl'], insta: ['instagramUrl', 'venueInstagram'] },
    events: { path: 'src/data/events.json', label: 'event', nameKey: 'title',
      required: ['title', 'date', 'location'],
      fields: { title: 's', date: 'date', venue: 's', imageUrl: 's', location: 'loc3', price: 's', description: 's', ticketUrl: 's' },
      plain: ['googleMapsUrl', 'ticketUrl'], insta: ['instagramUrl', 'venueInstagram'] }
  };
  var VENUE = {
    required: ['name', 'location', 'subcategory', 'googleMapsUrl'],
    fields: { name: 's', location: 'loc2', subcategory: 'subs', imageUrl: 's', description: 's', moreInfo: 's', featured: 'bool', googleMapsUrl: 's', instagramUrl: 's', openingHours: 's', priceRange: 's', note: 's', discountCode: 's', tableBookingUrl: 's', guestlistUrl: 's', ticketUrl: 's' },
    plain: ['googleMapsUrl', 'tableBookingUrl', 'guestlistUrl', 'ticketUrl'], insta: ['instagramUrl']
  };
  var HOME = {
    required: ['title', 'tagline', 'intro', 'cangguImage', 'uluwatuImage'],
    fields: { title: 's', tagline: 's', intro: 's', cangguImage: 's', uluwatuImage: 's' }
  };

  // What Ivan calls each thing, for the plain-English lines.
  var LABELS = {
    venue: 'venue name', days: 'days', time: 'time', offer: 'offer', location: 'area', imageUrl: 'photo',
    googleMapsUrl: 'Google Maps link', instagramUrl: 'Instagram link', title: 'title', description: 'description',
    bookingUrl: 'booking link', venueInstagram: 'Instagram link', moreInfo: 'more info', timing: 'timing',
    date: 'date', price: 'price', ticketUrl: 'tickets link', name: 'name', subcategory: 'type',
    featured: 'Top pick badge', openingHours: 'opening hours', priceRange: 'price range', note: 'note',
    discountCode: 'discount code', tableBookingUrl: 'table booking link', guestlistUrl: 'guest list link',
    tagline: 'tagline', intro: 'intro text', cangguImage: 'Canggu photo', uluwatuImage: 'Uluwatu photo'
  };
  var DAY_SHORT = { Monday: 'Mon', Tuesday: 'Tue', Wednesday: 'Wed', Thursday: 'Thu', Friday: 'Fri', Saturday: 'Sat', Sunday: 'Sun' };

  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function short(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function q(s) { return '"' + s + '"'; }
  function serialize(obj) { return JSON.stringify(obj, null, 2) + '\n'; }

  function venuePath(section, id) { return 'src/data/venues/' + section + '/' + id + '.json'; }
  function orderPath(area) { return 'src/data/venue-order/' + area + '.json'; }

  function categoriesOf(state) {
    var f = state.files[P_CATS];
    return (f && f.categories) || [];
  }
  function sectionOf(state, value) {
    var cats = categoriesOf(state);
    for (var i = 0; i < cats.length; i++) if (cats[i].value === value) return cats[i];
    return null;
  }
  function typeValues(section) {
    return (section.subcategories || []).map(function (s) { return s.value; });
  }
  function typeName(section, value) {
    var subs = section.subcategories || [];
    for (var i = 0; i < subs.length; i++) if (subs[i].value === value) return subs[i].name;
    return value;
  }
  function areaName(a) { return a === 'both' ? 'Canggu and Uluwatu' : cap(a); }

  function listArray(state, listKey) {
    var f = state.files[LISTS[listKey].path];
    return f && Array.isArray(f[listKey]) ? f[listKey] : null;
  }
  function findItem(arr, id) {
    if (typeof id !== 'string' || !id) return null;
    for (var i = 0; i < arr.length; i++) if (arr[i] && arr[i].id === id) return arr[i];
    return null;
  }
  function venueRow(state, section, id) {
    var vs = state.venues || [];
    for (var i = 0; i < vs.length; i++) if (vs[i].id === id && vs[i].category === section) return vs[i];
    return null;
  }

  /** Ids of one day's promos in website order (same call the order screen makes). */
  function dayIds(state, day) {
    var f = state.files[P_PROMOS] || {};
    return H.promosForDay(f.daily_promos || [], f.promo_order, day)
      .filter(function (p) { return p.id; })
      .map(function (p) { return p.id; });
  }

  /** The venue list one order list covers, as the venue-order widget builds it. */
  function venueIds(state, area, section, tab) {
    var sec = sectionOf(state, section);
    var file = state.files[orderPath(area)] || {};
    var venues = (state.venues || []).filter(function (v) { return v.location === area && v.category === section; });
    var key = tab ? section + '__' + tab : section;
    var stored = file[key] || [];
    var sectionOrder = tab ? (file[section] || []) : stored;
    return { key: key, ids: H.effectiveOrder(venues, stored, sectionOrder, tab || null, sec ? typeValues(sec) : []) };
  }

  function posOf(change) {
    var n = Number(change.position);
    return isFinite(n) && Math.floor(n) === n && n >= 1 ? n : null;
  }

  /* ---------- value checks ---------- */

  function checkValue(type, v, ctx) {
    var out, i;
    if (type === 's') {
      if (typeof v === 'number') v = String(v);
      if (typeof v !== 'string') return { error: 'wrong' };
      return { value: v.trim() };
    }
    if (type === 'bool') return typeof v === 'boolean' ? { value: v } : { error: 'wrong' };
    if (type === 'loc2' || type === 'loc3') {
      var ok = type === 'loc2' ? AREAS : AREAS.concat(['both']);
      return typeof v === 'string' && ok.indexOf(v.trim().toLowerCase()) !== -1 ? { value: v.trim().toLowerCase() } : { error: 'wrong' };
    }
    if (type === 'date') {
      if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v.trim())) return { error: 'wrong' };
      var d = new Date(v.trim() + 'T00:00:00Z');
      return isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v.trim() ? { error: 'wrong' } : { value: v.trim() };
    }
    if (type === 'days' || type === 'hhdays') {
      if (!Array.isArray(v) || !v.length) return { error: 'wrong' };
      var allowed = type === 'hhdays' ? ['Daily'].concat(H.DAYS) : H.DAYS;
      out = [];
      for (i = 0; i < v.length; i++) {
        if (allowed.indexOf(v[i]) === -1) return { error: 'wrong' };
        if (out.indexOf(v[i]) === -1) out.push(v[i]);
      }
      return { value: allowed.filter(function (d2) { return out.indexOf(d2) !== -1; }) };
    }
    if (type === 'subs') {
      if (!Array.isArray(v) || !v.length || !ctx.section) return { error: 'wrong' };
      var types = typeValues(ctx.section);
      out = [];
      for (i = 0; i < v.length; i++) {
        if (types.indexOf(v[i]) === -1) return { error: 'wrong' };
        if (out.indexOf(v[i]) === -1) out.push(v[i]);
      }
      return { value: out };
    }
    return { error: 'wrong' };
  }

  function fieldName(k) { return LABELS[k] || k; }

  /**
   * Checks a `set` object against a whitelist. Returns { clean, remove, errors } where `clean` holds
   * the new values and `remove` the keys to drop (an empty text removes a key unless it is required).
   */
  function checkSet(spec, set, ctx, opts) {
    var res = { clean: {}, remove: [], errors: [] };
    if (set === undefined && opts && opts.allowEmpty) set = {};
    if (!set || typeof set !== 'object' || Array.isArray(set)) { res.errors.push('I did not get what to change.'); return res; }
    var keys = Object.keys(set);
    if (!keys.length && !(opts && opts.allowEmpty)) res.errors.push('I did not get what to change.');
    keys.forEach(function (k) {
      if (opts && opts.skip && opts.skip.indexOf(k) !== -1) return;
      if (!has(spec.fields, k)) { res.errors.push('I can’t change "' + k + '".'); return; }
      var r = checkValue(spec.fields[k], set[k], ctx);
      if (r.error) { res.errors.push('The new value for ' + fieldName(k) + ' is not something I can use.'); return; }
      if (r.value === '') {
        if (spec.required.indexOf(k) !== -1) res.errors.push('The ' + fieldName(k) + ' can’t be empty.');
        else res.remove.push(k);
        return;
      }
      res.clean[k] = r.value;
    });
    return res;
  }

  /** Same link clean-up the admin does on Save; fixLinks wants a map with get/set, so lend it one. */
  function fixLinksOn(obj, plain, insta) {
    var shim = { get: function (k) { return obj[k]; }, set: function (k, v) { obj[k] = v; return shim; } };
    H.fixLinks(shim, plain, insta);
  }

  function applySet(obj, chk, spec, opts) {
    Object.keys(chk.clean).forEach(function (k) { obj[k] = chk.clean[k]; });
    chk.remove.forEach(function (k) { delete obj[k]; });
    if (opts && opts.photo) obj.imageUrl = opts.photo;
    if (spec.plain) fixLinksOn(obj, spec.plain, spec.insta);
  }

  /* ---------- one change: check + apply on a working state ---------- */

  function needsPhoto(c) { return c && c.use_attached_photo === true; }

  /**
   * Checks one change against `work` and applies it there. Returns { error } or { path: [paths] }.
   * `work` is mutated, so callers pass a copy.
   */
  function step(c, work, opts) {
    var i, arr, item, spec, chk, row, sec, path, f, n, list, from, to;
    if (!c || typeof c !== 'object') return { error: 'I did not understand one of the changes.' };
    var photo = opts && opts.photoPath ? opts.photoPath : null;
    var hasPhoto = !!(photo || (opts && opts.hasPhoto));
    if (needsPhoto(c) && !hasPhoto) return { error: 'You did not attach a photo, so I can’t use one.' };
    if (needsPhoto(c) && !photo) photo = '/images/photo-to-upload.jpg'; // validation only; the real path comes at apply time

    switch (c.type) {
      case 'move_promo': {
        if (H.DAYS.indexOf(c.day) === -1) return { error: 'I don’t know the day ' + q(c.day) + '.' };
        n = posOf(c);
        if (!n) return { error: 'I need a number for the new place.' };
        var ids = dayIds(work, c.day);
        from = ids.indexOf(c.id);
        if (from === -1) return { error: 'I can’t find that promo on ' + c.day + '.' };
        to = Math.min(n, ids.length) - 1;
        if (to === from) return { error: 'That promo is already number ' + (from + 1) + ' on ' + c.day + '.' };
        ids.splice(to, 0, ids.splice(from, 1)[0]);
        f = work.files[P_PROMOS];
        if (!f) return { error: 'I could not read the promos.' };
        if (!f.promo_order || typeof f.promo_order !== 'object') f.promo_order = {};
        f.promo_order[c.day] = ids;
        return { path: [P_PROMOS] };
      }
      case 'move_venue': {
        if (AREAS.indexOf(c.area) === -1) return { error: 'I don’t know the area ' + q(c.area) + '.' };
        sec = sectionOf(work, c.section);
        if (!sec) return { error: 'I don’t know the section ' + q(c.section) + '.' };
        if (c.tab && typeValues(sec).indexOf(c.tab) === -1) return { error: 'I don’t know the type ' + q(c.tab) + ' in ' + sec.title + '.' };
        n = posOf(c);
        if (!n) return { error: 'I need a number for the new place.' };
        path = orderPath(c.area);
        if (!work.files[path]) return { error: 'I could not read the venue order for ' + cap(c.area) + '.' };
        var vi = venueIds(work, c.area, c.section, c.tab);
        from = vi.ids.indexOf(c.id);
        if (from === -1) return { error: 'I can’t find that venue in ' + sec.title + ' (' + cap(c.area) + ').' };
        to = Math.min(n, vi.ids.length) - 1;
        if (to === from) return { error: 'That venue is already number ' + (from + 1) + '.' };
        vi.ids.splice(to, 0, vi.ids.splice(from, 1)[0]);
        // The venue list is from the last build, so a venue added in the last minutes is missing
        // from vi.ids. Put any stored id we don't know back right after the id it followed, so its
        // pin survives.
        var storedNow = work.files[path][vi.key] || [];
        storedNow.forEach(function (sid, i) {
          if (vi.ids.indexOf(sid) !== -1) return;
          var at = 0;
          for (var j = i - 1; j >= 0; j--) {
            var k = vi.ids.indexOf(storedNow[j]);
            if (k !== -1) { at = k + 1; break; }
          }
          vi.ids.splice(at, 0, sid);
        });
        work.files[path][vi.key] = vi.ids;
        return { path: [path] };
      }
      case 'update_item':
      case 'add_item':
      case 'remove_item': {
        list = LISTS[c.list];
        if (!list) return { error: 'I don’t know the list ' + q(c.list) + '.' };
        arr = listArray(work, c.list);
        if (!arr) return { error: 'I could not read the ' + list.label + ' list.' };
        if (c.type === 'add_item') {
          if (!c.item || typeof c.item !== 'object' || Array.isArray(c.item)) return { error: 'I did not get what to add.' };
          chk = checkSet(list, c.item, {}, { skip: ['id'] });
          if (chk.errors.length) return { error: chk.errors[0] };
          if (needsPhoto(c)) chk.clean.imageUrl = photo;
          for (i = 0; i < list.required.length; i++) {
            if (!has(chk.clean, list.required[i])) return { error: 'To add a ' + list.label + ' I still need the ' + fieldName(list.required[i]) + '.' };
          }
          var taken = arr.map(function (x) { return x && x.id; }).filter(Boolean);
          var base = H.slugify(chk.clean.title || chk.clean.venue) + '-' + (opts && opts.now ? opts.now : Date.now()).toString(36);
          item = { id: H.uniqueKey(base, taken, 'item') };
          applySet(item, chk, list);
          arr.push(item);
          return { path: [list.path] };
        }
        item = findItem(arr, c.id);
        if (!item) return { error: 'I can’t find that ' + list.label + '.' };
        if (c.type === 'remove_item') {
          arr.splice(arr.indexOf(item), 1);
          if (c.list === 'daily_promos') cleanOrder(work.files[P_PROMOS]);
          return { path: [list.path] };
        }
        chk = checkSet(list, c.set, {});
        if (chk.errors.length) return { error: chk.errors[0] };
        applySet(item, chk, list);
        if (c.list === 'daily_promos') {
          if (has(chk.clean, 'days')) delete item.day;
          cleanOrder(work.files[P_PROMOS]);
        }
        return { path: [list.path] };
      }
      case 'update_venue': {
        sec = sectionOf(work, c.section);
        if (!sec) return { error: 'I don’t know the section ' + q(c.section) + '.' };
        row = venueRow(work, c.section, c.id);
        if (!row) return { error: 'I can’t find that venue in ' + sec.title + '.' };
        path = venuePath(c.section, c.id);
        f = work.files[path];
        if (!f) return { error: 'I could not read ' + row.name + '.' };
        if (c.set && typeof c.set === 'object' && (has(c.set, 'id') || has(c.set, 'category'))) {
          return { error: 'I can’t change where ' + row.name + ' lives on the website.' };
        }
        chk = checkSet(VENUE, c.set, { section: sec }, { allowEmpty: needsPhoto(c) });
        if (chk.errors.length) return { error: chk.errors[0] };
        applySet(f, chk, VENUE, needsPhoto(c) ? { photo: photo } : null);
        return { path: [path] };
      }
      case 'update_home': {
        if (needsPhoto(c)) return { error: 'I can’t use an attached photo on the home page.' };
        f = work.files[P_HOME];
        if (!f) return { error: 'I could not read the home page.' };
        chk = checkSet(HOME, c.set, {});
        if (chk.errors.length) return { error: chk.errors[0] };
        applySet(f, chk, HOME);
        return { path: [P_HOME] };
      }
      default:
        return { error: 'I can’t do that kind of change (' + q(String(c.type)) + ').' };
    }
  }

  /** Drop ids from promo_order that no longer run that day; remove the key when nothing is left. */
  function cleanOrder(f) {
    var cleaned = H.cleanPromoOrder(f.daily_promos || [], f.promo_order);
    if (cleaned) f.promo_order = cleaned;
    else delete f.promo_order;
  }

  function workState(state) {
    return { files: copy(state.files || {}), venues: state.venues || [] };
  }

  /* ---------- public API ---------- */

  /** { valid, errors }. Changes are checked in order on a copy, so later ones see earlier ones. */
  function validateChanges(changes, state, opts) {
    var work = workState(state), valid = [], errors = [];
    (Array.isArray(changes) ? changes : []).forEach(function (c) {
      var r = step(c, work, opts);
      if (r.error) errors.push(r.error); else valid.push(c);
    });
    return { valid: valid, errors: errors };
  }

  /** { files: { path: newObject } } for the files the valid changes touch. Does not touch `state`. */
  function applyChanges(changes, state, opts) {
    var work = workState(state), touched = {}, out = {};
    (Array.isArray(changes) ? changes : []).forEach(function (c) {
      var r = step(c, work, opts);
      if (!r.error) r.path.forEach(function (p) { touched[p] = true; });
    });
    Object.keys(touched).forEach(function (p) { out[p] = work.files[p]; });
    return { files: out };
  }

  function neededVenueFiles(changes) {
    var out = [];
    (Array.isArray(changes) ? changes : []).forEach(function (c) {
      if (c && c.type === 'update_venue' && typeof c.section === 'string' && typeof c.id === 'string') {
        var p = venuePath(c.section, c.id);
        if (out.indexOf(p) === -1) out.push(p);
      }
    });
    return out;
  }

  /** Every file path a set of changes touches (data files only, no photo). Used to re-fetch fresh. */
  function touchedPaths(changes) {
    var out = [];
    function add(p) { if (out.indexOf(p) === -1) out.push(p); }
    (Array.isArray(changes) ? changes : []).forEach(function (c) {
      if (!c) return;
      if (c.type === 'move_promo') add(P_PROMOS);
      else if (c.type === 'move_venue' && AREAS.indexOf(c.area) !== -1) { add(orderPath(c.area)); add(P_CATS); }
      else if (LISTS[c.list] && (c.type === 'update_item' || c.type === 'add_item' || c.type === 'remove_item')) {
        add(LISTS[c.list].path);
        if (c.list === 'daily_promos') add(P_PROMOS);
      } else if (c.type === 'update_venue') { add(P_CATS); neededVenueFiles([c]).forEach(add); }
      else if (c.type === 'update_home') add(P_HOME);
    });
    return out;
  }

  /** The words a photo file is named after: the new item's title/venue, or the venue's name. */
  function photoBase(changes, state) {
    var list = Array.isArray(changes) ? changes : [];
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (!needsPhoto(c)) continue;
      if (c.type === 'add_item' && c.item) return c.item.title || c.item.venue || 'photo';
      if (c.type === 'update_venue') {
        var row = venueRow(state, c.section, c.id);
        return (row && row.name) || 'photo';
      }
    }
    return 'photo';
  }

  function usesPhoto(changes) {
    return (Array.isArray(changes) ? changes : []).some(needsPhoto);
  }

  /* ---------- plain-English lines ---------- */

  function promoLabel(p) {
    return q(p.title || p.venue || 'promo') + (p.venue && p.title ? ' (' + p.venue + ')' : '');
  }

  function itemLabel(listKey, it) {
    if (listKey === 'happy_hours') return 'happy hour at ' + (it.venue || 'a venue');
    if (listKey === 'daily_promos') return 'promo ' + promoLabel(it);
    return LISTS[listKey].label + ' ' + q(it.title || it.venue || '');
  }

  function valueText(k, v) {
    if (Array.isArray(v)) return v.map(function (d) { return DAY_SHORT[d] || d; }).join(', ');
    if (typeof v === 'boolean') return v ? 'on' : 'off';
    return short(v, 60);
  }

  function setClauses(set) {
    var parts = [];
    Object.keys(set || {}).forEach(function (k) {
      var label = fieldName(k), v = set[k];
      if (v === '' || v === null) parts.push(label + ' is removed');
      else if (k === 'imageUrl' || k === 'cangguImage' || k === 'uluwatuImage') parts.push(label + ' changes');
      else if (k === 'featured') parts.push(label + ' turns ' + valueText(k, v));
      else parts.push(label + ' changes to ' + q(valueText(k, v)));
    });
    return parts.join(', ');
  }

  /** One plain line for Ivan: names, never ids. Call it with the state from BEFORE the change. */
  function describeChange(c, state) {
    var f, arr, it, sec, row, ids, from, set, bits;
    if (!c) return 'A change I can’t describe';
    switch (c.type) {
      case 'move_promo': {
        ids = dayIds(state, c.day);
        from = ids.indexOf(c.id);
        f = state.files[P_PROMOS] || {};
        it = findItem(f.daily_promos || [], c.id) || {};
        return c.day + ': ' + promoLabel(it) + ' moves from ' + (from + 1) + ' to ' + Math.max(1, Math.min(posOf(c) || 1, ids.length));
      }
      case 'move_venue': {
        sec = sectionOf(state, c.section) || { title: c.section, subcategories: [] };
        var vi = venueIds(state, c.area, c.section, c.tab);
        row = venueRow(state, c.section, c.id) || { name: 'A venue' };
        var where = sec.title + ' (' + cap(c.area) + ')' + (c.tab ? ', ' + typeName(sec, c.tab) + ' tab' : '');
        return where + ': ' + row.name + ' moves from ' + (vi.ids.indexOf(c.id) + 1) + ' to ' + Math.max(1, Math.min(posOf(c) || 1, vi.ids.length));
      }
      case 'update_item': {
        arr = listArray(state, c.list) || [];
        it = findItem(arr, c.id) || {};
        return cap(itemLabel(c.list, it)) + ': ' + setClauses(c.set);
      }
      case 'add_item': {
        var item = c.item || {}, key = c.list;
        if (key === 'daily_promos') {
          return 'Add promo ' + q(item.title || '') + (item.venue ? ' at ' + item.venue : '') +
            (Array.isArray(item.days) && item.days.length ? ' on ' + item.days.join(', ') : '');
        }
        if (key === 'happy_hours') {
          return 'Add happy hour at ' + (item.venue || 'a venue') +
            (Array.isArray(item.days) && item.days.length ? ' on ' + item.days.map(function (d) { return DAY_SHORT[d] || d; }).join(', ') : '') +
            (item.time ? ' (' + item.time + ')' : '');
        }
        if (key === 'events') return 'Add event ' + q(item.title || '') + (item.date ? ' on ' + item.date : '') + (item.venue ? ' at ' + item.venue : '');
        return 'Add deal ' + q(item.title || '') + (item.venue ? ' at ' + item.venue : '');
      }
      case 'remove_item': {
        arr = listArray(state, c.list) || [];
        it = findItem(arr, c.id) || {};
        return 'Remove ' + itemLabel(c.list, it);
      }
      case 'update_venue': {
        row = venueRow(state, c.section, c.id) || { name: 'A venue' };
        sec = sectionOf(state, c.section);
        set = copy(c.set || {});
        if (sec && Array.isArray(set.subcategory)) set.subcategory = set.subcategory.map(function (v) { return typeName(sec, v); });
        bits = setClauses(set);
        return row.name + (sec ? ' (' + sec.title + ')' : '') + ': ' + bits;
      }
      case 'update_home':
        return 'Home page: ' + setClauses(c.set);
      default:
        return 'A change I can’t describe';
    }
  }

  /** describeChange for a whole list, each line seen against the result of the ones before it. */
  function describeChanges(changes, state, opts) {
    var work = workState(state), out = [];
    (Array.isArray(changes) ? changes : []).forEach(function (c) {
      out.push(describeChange(c, work));
      step(c, work, opts);
    });
    return out;
  }

  return {
    validateChanges: validateChanges,
    applyChanges: applyChanges,
    describeChange: describeChange,
    describeChanges: describeChanges,
    neededVenueFiles: neededVenueFiles,
    touchedPaths: touchedPaths,
    photoBase: photoBase,
    usesPhoto: usesPhoto,
    serialize: serialize,
    LISTS: Object.keys(LISTS)
  };
});
