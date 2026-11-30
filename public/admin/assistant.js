/**
 * The help chat in the admin: a round "Ask for help" button, a panel with the conversation, and the
 * glue between three things. The question goes to /.netlify/functions/assistant (a proxy to Gemini,
 * login required). The rules for what a change may be live in assistant-ops.js (pure, tested). The
 * write goes straight from this browser to GitHub through git-gateway with the editor's OWN login,
 * as ONE commit, exactly the way a Save does it. So the chat can never do more than Ivan can.
 *
 * Nothing the model says is trusted: its changes are checked against freshly read data before they
 * are shown, shown in plain words, and applied only after "Yes, do it", after a second fresh read
 * and a second check. All text from the model is put on the page as text, never as markup.
 *
 * Plain ES5-style, no build step. Needs window.CpHelpers and window.CpAssistantOps.
 */
(function () {
  var H = window.CpHelpers;
  var Ops = window.CpAssistantOps;
  if (!H || !Ops) return;

  var GG = '/.netlify/git/github/';
  var DATA_PATHS = [
    'src/data/daily-promos.json', 'src/data/happy-hours.json', 'src/data/deals.json', 'src/data/events.json',
    'src/data/home.json', 'src/data/categories.json', 'src/data/venue-order/canggu.json', 'src/data/venue-order/uluwatu.json'
  ];
  var MAX_MESSAGES = 30;
  var MAX_SIDE = 1600;
  var GREETING = 'Hi Ivan! Ask me how to do something, or tell me what to change, like ‘move Noah to number 5 on Tuesday’. You can also send a screenshot.';

  var history = [];          // what the model has seen: { role: 'user' | 'model', text }
  var photo = null;          // the photo waiting in the box: { dataUrl, mimeType, data }
  var busy = false;
  var extra = null;          // promise of /admin/assistant-data.json, kept for the page session
  var panel, button, list, input, thumbWrap, sendBtn, typingEl;

  /* ---------- small helpers ---------- */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function plainButton(label, cls, onClick) {
    var b = el('button', cls, label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  function scrollDown() { list.scrollTop = list.scrollHeight; }

  function addBubble(who, text, thumb) {
    var row = el('div', 'cp-chat-msg cp-chat-' + who);
    if (thumb) { var img = el('img', 'cp-chat-pic'); img.src = thumb; img.alt = 'Your photo'; row.appendChild(img); }
    if (text) row.appendChild(el('div', 'cp-chat-text', text));
    list.appendChild(row);
    scrollDown();
    return row;
  }

  function setBusy(on) {
    busy = on;
    sendBtn.disabled = on;
    if (on && !typingEl) { typingEl = el('div', 'cp-chat-msg cp-chat-bot cp-chat-typing', 'Thinking…'); list.appendChild(typingEl); scrollDown(); }
    if (!on && typingEl) { typingEl.parentNode.removeChild(typingEl); typingEl = null; }
  }

  function remember(role, text) {
    history.push({ role: role, text: String(text).slice(0, 4000) });
    if (history.length > MAX_MESSAGES) history = history.slice(-MAX_MESSAGES);
  }

  function bytesToBase64(bytes) {
    var bin = '', chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(bin);
  }
  function textToBase64(text) { return bytesToBase64(new TextEncoder().encode(text)); }

  /* ---------- login and GitHub (through git-gateway, with the editor's own login) ---------- */

  function getJwt() {
    var user = window.netlifyIdentity && window.netlifyIdentity.currentUser();
    if (!user) return Promise.reject({ expired: true });
    return user.jwt().catch(function () { throw { expired: true }; });
  }

  function gh(jwt, path, method, body) {
    var opts = { method: method || 'GET', cache: 'no-store', headers: { Authorization: 'Bearer ' + jwt } };
    if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    return fetch(GG + path, opts);
  }

  function ghJson(jwt, path, method, body) {
    return gh(jwt, path, method, body).then(function (res) {
      if (!res.ok) { var e = new Error('github ' + res.status); e.status = res.status; throw e; }
      return res.json();
    });
  }

  /** One data file from main, parsed. null when it does not exist. */
  function readFile(jwt, path) {
    var url = 'contents/' + path.split('/').map(encodeURIComponent).join('/') + '?ref=main';
    return gh(jwt, url).then(function (res) {
      if (res.status === 404) return null;
      if (!res.ok) { var e = new Error('github ' + res.status); e.status = res.status; throw e; }
      return res.json().then(function (j) { return JSON.parse(H.decodeBase64Utf8(j.content)); });
    });
  }

  function readFiles(jwt, paths, into) {
    return Promise.all(paths.map(function (p) {
      return readFile(jwt, p).then(function (obj) { if (obj) into[p] = obj; });
    })).then(function () { return into; });
  }

  function loadExtra() {
    if (!extra) {
      extra = fetch('/admin/assistant-data.json', { cache: 'no-store' }).then(function (res) {
        if (!res.ok) throw new Error('data ' + res.status);
        return res.json();
      }).catch(function (e) { extra = null; throw e; });
    }
    return extra;
  }

  /* ---------- photo ---------- */

  function shrinkImage(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('read')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('image')); };
        img.onload = function () {
          var scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
          var w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
          var canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); // a transparent PNG would turn black as a JPEG
          ctx.drawImage(img, 0, 0, w, h);
          var dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          resolve({ dataUrl: dataUrl, mimeType: 'image/jpeg', data: dataUrl.split(',')[1] });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function showThumb() {
    thumbWrap.textContent = '';
    thumbWrap.hidden = !photo;
    if (!photo) return;
    var img = el('img', 'cp-chat-thumb'); img.src = photo.dataUrl; img.alt = 'Photo to send';
    thumbWrap.appendChild(img);
    var x = plainButton('×', 'cp-chat-thumb-x', function () { photo = null; showThumb(); });
    x.setAttribute('aria-label', 'Remove the photo');
    thumbWrap.appendChild(x);
  }

  function attach(file) {
    if (!file || !/^image\//.test(file.type)) return;
    shrinkImage(file).then(function (p) { photo = p; showThumb(); }).catch(function () {
      addBubble('bot', 'I could not open that photo. Please try another one.');
    });
  }

  /* ---------- errors in plain words ---------- */

  function sayError(e) {
    var code = e && e.code;
    var msg = 'Something went wrong. Please try again, or message Adam.';
    if ((e && e.expired) || code === 'not-logged-in') msg = 'Your login has expired. Reload the page and log in again.';
    else if (code === 'slow') msg = 'That took too long. Please try again.';
    addBubble('bot', msg);
  }

  /* ---------- asking ---------- */

  function send() {
    if (busy) return;
    var text = input.value.trim();
    if (!text && !photo) return;
    var sentPhoto = photo;
    addBubble('me', text, sentPhoto && sentPhoto.dataUrl);
    remember('user', text || '(a photo)');
    input.value = '';
    photo = null; showThumb();
    setBusy(true);

    var jwt, files = {};
    getJwt().then(function (t) {
      jwt = t;
      return Promise.all([readFiles(jwt, DATA_PATHS, files), loadExtra()]);
    }).then(function (r) {
      var more = r[1];
      return fetch('/.netlify/functions/assistant', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: history.slice(-MAX_MESSAGES),
          image: sentPhoto ? { mimeType: sentPhoto.mimeType, data: sentPhoto.data } : undefined,
          files: files, venues: more.venues, guide: more.guide
        })
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (out) {
          if (!res.ok) { var err = new Error('assistant ' + res.status); err.code = out && out.error; throw err; }
          return { out: out, more: more };
        });
      });
    }).then(function (r) {
      var reply = String(r.out.reply || '');
      addBubble('bot', reply);
      remember('model', reply);
      var changes = Array.isArray(r.out.changes) ? r.out.changes : [];
      if (!changes.length) return null;
      return propose(jwt, changes, { files: files, venues: r.more.venues }, sentPhoto, r.out.logId);
    }).catch(sayError).then(function () { setBusy(false); });
  }

  /** Tells the chat log what happened to an answer. Best effort: never shows an error. */
  function logEvent(logId, event, extra) {
    if (!logId) return;
    getJwt().then(function (jwt) {
      var log = { id: logId, event: event };
      if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) log[k] = extra[k];
      return fetch('/.netlify/functions/assistant', {
        method: 'POST', keepalive: true,
        headers: { Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json' },
        body: JSON.stringify({ log: log })
      });
    }).catch(function () { /* the log is optional */ });
  }

  /* ---------- showing a proposal ---------- */

  function propose(jwt, changes, state, sentPhoto, logId) {
    return readFiles(jwt, Ops.neededVenueFiles(changes), state.files).then(function () {
      var opts = { hasPhoto: !!sentPhoto };
      var v = Ops.validateChanges(changes, state, opts);
      var card = el('div', 'cp-chat-card');
      logEvent(logId, 'shown', { lines: Ops.describeChanges(v.valid, state, opts), errors: v.errors });
      if (v.valid.length) {
        card.appendChild(el('strong', 'cp-chat-card-title', 'I will:'));
        var ul = el('ul', 'cp-chat-lines');
        Ops.describeChanges(v.valid, state, opts).forEach(function (line) { ul.appendChild(el('li', '', line)); });
        card.appendChild(ul);
      }
      if (v.errors.length) {
        card.appendChild(el('strong', 'cp-chat-card-title', 'I can’t do:'));
        var ue = el('ul', 'cp-chat-lines');
        v.errors.forEach(function (line) { ue.appendChild(el('li', '', line)); });
        card.appendChild(ue);
      }
      if (v.valid.length) {
        var row = el('div', 'cp-chat-card-actions');
        var yes = plainButton('Yes, do it', 'cp-chat-yes', function () {
          if (busy) { addBubble('bot', 'One moment, I am still working. Press Yes again when I am done.'); return; }
          disable(row);
          logEvent(logId, 'yes');
          confirmChanges(v.valid, sentPhoto, card, logId);
        });
        var no = plainButton('No', 'cp-chat-no', function () {
          disable(row);
          logEvent(logId, 'no');
          card.appendChild(el('div', 'cp-chat-note', 'OK, I did not change anything.'));
          remember('model', 'OK, nothing was changed.');
          scrollDown();
        });
        row.appendChild(yes); row.appendChild(no);
        card.appendChild(row);
      }
      list.appendChild(card);
      scrollDown();
    });
  }

  function disable(row) {
    Array.prototype.forEach.call(row.querySelectorAll('button'), function (b) { b.disabled = true; });
  }

  /* ---------- applying: one commit ---------- */

  function confirmChanges(changes, sentPhoto, card, logId) {
    if (busy) return;
    setBusy(true);
    attemptCommit(changes, sentPhoto, 1).then(function (done) {
      setBusy(false);
      logEvent(logId, done.ok ? 'done' : 'failed', { message: done.message });
      addBubble('bot', done.message);
      remember('model', done.ok ? 'Done. The changes were made.' : 'The changes were not made.');
      if (done.ok) {
        var row = el('div', 'cp-chat-card-actions');
        row.appendChild(plainButton('Reload page', 'cp-chat-yes', function () { window.location.reload(); }));
        list.lastChild.appendChild(row);
        window.dispatchEvent(new CustomEvent('cp:committed'));
      }
      scrollDown();
    }).catch(function (e) {
      setBusy(false);
      logEvent(logId, 'failed', { message: String((e && (e.code || e.message)) || 'error') });
      sayError(e);
    });
  }

  /** Reads fresh, checks again, writes one commit. Redoes it once if someone saved in between. */
  function attemptCommit(changes, sentPhoto, attempt) {
    var jwt, files = {}, venues;
    return getJwt().then(function (t) {
      jwt = t;
      return Promise.all([readFiles(jwt, Ops.touchedPaths(changes), files), loadExtra()]);
    }).then(function (r) {
      venues = r[1].venues;
      var state = { files: files, venues: venues };
      var opts = { hasPhoto: !!sentPhoto };
      var v = Ops.validateChanges(changes, state, opts);
      if (v.errors.length || v.valid.length !== changes.length) {
        return { ok: false, message: 'Something changed on the website since I looked, so I did not change anything. Please ask me again.' +
          (v.errors.length ? ' (' + v.errors.join(' ') + ')' : '') };
      }
      var lines = Ops.describeChanges(changes, state, opts);
      var photoPath = null;
      if (Ops.usesPhoto(changes) && sentPhoto) {
        photoPath = '/images/' + (H.slugify(Ops.photoBase(changes, state)) || 'photo') + '-' + Date.now().toString(36) + '.jpg';
      }
      var applied = Ops.applyChanges(changes, state, { photoPath: photoPath });
      var entries = [];
      Object.keys(applied.files).forEach(function (path) {
        var next = Ops.serialize(applied.files[path]);
        if (files[path] && Ops.serialize(files[path]) === next) return; // nothing really changed
        entries.push({ path: path, content: textToBase64(next) });
      });
      if (!entries.length) return { ok: false, message: 'That is already how it is, so I changed nothing.' };
      if (photoPath) entries.push({ path: 'public' + photoPath, content: sentPhoto.data });
      var message = 'Update via admin chat: ' + String(lines[0] || 'content change').replace(/[\[\]]/g, '').replace(/\s+/g, ' ').slice(0, 72);
      return commitAll(jwt, entries, message).then(function () {
        return { ok: true, message: 'Done. It goes live in about 2 minutes. If you have that screen open, reload the page before changing it again.' };
      });
    }).catch(function (e) {
      if (e && e.conflict) {
        if (attempt < 2) return attemptCommit(changes, sentPhoto, attempt + 1);
        return { ok: false, message: 'Someone else just saved. Please ask me again.' };
      }
      throw e;
    });
  }

  /** Git data API through git-gateway: blobs, a tree on top of main, one commit, move main. */
  function commitAll(jwt, entries, message) {
    var parent, baseTree;
    return ghJson(jwt, 'git/refs/heads/main').then(function (ref) {
      parent = ref.object.sha;
      return ghJson(jwt, 'git/commits/' + parent);
    }).then(function (commit) {
      baseTree = commit.tree.sha;
      return Promise.all(entries.map(function (e) {
        return ghJson(jwt, 'git/blobs', 'POST', { content: e.content, encoding: 'base64' }).then(function (b) {
          return { path: e.path, mode: '100644', type: 'blob', sha: b.sha };
        });
      }));
    }).then(function (tree) {
      return ghJson(jwt, 'git/trees', 'POST', { base_tree: baseTree, tree: tree });
    }).then(function (tree) {
      return ghJson(jwt, 'git/commits', 'POST', { message: message, tree: tree.sha, parents: [parent] });
    }).then(function (commit) {
      return gh(jwt, 'git/refs/heads/main', 'PATCH', { sha: commit.sha });
    }).then(function (res) {
      if (res.status === 422 || res.status === 409) throw { conflict: true };
      if (!res.ok) throw new Error('github ' + res.status);
    });
  }

  /* ---------- the panel ---------- */

  function placeAboveStrip() {
    var strip = document.getElementById('cp-strip');
    var bottom = (strip ? strip.offsetHeight : 56) + 12;
    button.style.bottom = bottom + 'px';
    panel.style.bottom = bottom + 'px';
  }

  function toggle(open) {
    panel.hidden = !open;
    button.hidden = open;
    if (open) { placeAboveStrip(); input.focus(); scrollDown(); }
    else button.focus();
  }

  function build() {
    button = el('button', 'cp-chat-open', 'Ask for help');
    button.type = 'button';
    button.id = 'cp-chat-btn';
    button.addEventListener('click', function () { toggle(true); });

    panel = el('div', '');
    panel.id = 'cp-chat';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Help');
    panel.hidden = true;

    var head = el('header', 'cp-chat-head');
    head.appendChild(el('strong', '', 'Help'));
    var close = plainButton('×', 'cp-chat-close', function () { toggle(false); });
    close.setAttribute('aria-label', 'Close help');
    head.appendChild(close);

    list = el('div', 'cp-chat-list');
    list.setAttribute('role', 'log');
    list.setAttribute('aria-live', 'polite');

    thumbWrap = el('div', 'cp-chat-thumbs');
    thumbWrap.hidden = true;

    var form = el('div', 'cp-chat-form');
    input = el('textarea', 'cp-chat-input');
    input.rows = 2;
    input.placeholder = 'Ask a question or tell me what to change';
    input.setAttribute('aria-label', 'Your message');
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
    });
    input.addEventListener('paste', function (e) {
      var items = (e.clipboardData && e.clipboardData.items) || [];
      for (var i = 0; i < items.length; i++) {
        if (items[i].kind === 'file' && /^image\//.test(items[i].type)) { e.preventDefault(); attach(items[i].getAsFile()); return; }
      }
    });
    var file = el('input'); file.type = 'file'; file.accept = 'image/*'; file.hidden = true;
    file.addEventListener('change', function () { attach(file.files && file.files[0]); file.value = ''; });
    var pick = plainButton('Photo', 'cp-chat-photo', function () { file.click(); });
    pick.setAttribute('aria-label', 'Add a photo');
    sendBtn = plainButton('Send', 'cp-chat-send', send);
    var buttons = el('div', 'cp-chat-buttons');
    buttons.appendChild(pick); buttons.appendChild(sendBtn);
    form.appendChild(input); form.appendChild(buttons); form.appendChild(file);

    panel.appendChild(head); panel.appendChild(list); panel.appendChild(thumbWrap); panel.appendChild(form);
    document.body.appendChild(panel);
    document.body.appendChild(button);

    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) toggle(false); });
    window.addEventListener('resize', placeAboveStrip);
    addBubble('bot', GREETING);
    // The bottom strip comes later in the page than this script, so measure it once the page is
    // parsed, and again whenever it changes height (on a phone it wraps to two or three lines).
    function watchStrip() {
      placeAboveStrip();
      var strip = document.getElementById('cp-strip');
      if (window.ResizeObserver && strip) new ResizeObserver(placeAboveStrip).observe(strip);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchStrip);
    else watchStrip();
  }

  if (document.body) build();
  else document.addEventListener('DOMContentLoaded', build);
})();
