(function () {
  'use strict';
  var h = Dash.h;
  Dash.nav('library');   // a product is opened from the library or the main page

  var key = new URLSearchParams(location.search).get('p');
  var product = null;        // {key, latest, notes, ...}
  var editing = false;
  var draft = null;          // what the inputs hold while editing
  var catCounts = {};        // every category in the library -> number of products, for the Category suggestions
  var armTimer = null;
  var showSrc = false;       // "Show slide sources" switch: Slide n / Desc n tags and the labels under the banners; off by default, remembered in settings

  var NOT_READ = 'Not read yet. Press "✨ Analyze with AI" at the top of this page.';
  var AI_FROM_WEB_MIN = '1.0.1';   // first extension version whose bridge passes Analyze through
  var aiBusy = false;
  var aiNote = null;               // {kind: 'busy' | 'err' | 'done', text} shown under the fact cards

  var NO_PDESC = 'Not captured yet. Run the AI reading again in the side panel, or use Edit to type it.';

  function aiOf(r) { return r.ai || null; }

  // Some saves picked up the shop button's caption ("View Shop", "Kunjungi Toko") instead of the shop name; treat those as empty.
  function realShopName(n) {
    n = String(n || '').replace(/\s+/g, ' ').trim();
    return /^(view shop|visit shop|kunjungi toko|lihat toko|shop|toko)$/i.test(n) ? '' : n;
  }
  var NETTO_UNITS = ['ml', 'g', 'kg', 'l', 'oz', 'fl oz'];
  function numIn(t) {               // "4,5" -> 4.5 ; "Rp 58.750" -> 58750 (price uses digits only)
    var v = parseFloat(String(t || '').replace(',', '.').replace(/[^\d.]/g, ''));
    return isFinite(v) && v > 0 ? v : null;
  }
  function draftNetto(d) { var v = numIn(d.nettoVal); return v ? { value: v, unit: d.nettoUnit, text: String(Math.round(v * 100) / 100) + ' ' + d.nettoUnit } : null; }
  function draftPrice(d) { var v = parseInt(String(d.price || '').replace(/\D/g, ''), 10); return v > 0 ? v : null; }

  // ---------- the working copy used by Edit ----------
  function makeDraft(p) {
    var r = p.latest, ai = aiOf(r) || {};
    return {
      title: r.title || '', brand: r.brand || '',
      skm: r.keyMessage || '',
      pdesc: r.productDescription || '',
      main: p.main || '',
      cat: p.latest.category || '',
      claims: Dash.items(ai.heroClaims), supClaims: Dash.items(ai.supportingClaims), rtb: Dash.items(ai.rtb), ing: Dash.items(ai.keyIngredients), how: Dash.items(ai.howToUse),
      texture: ai.texture || '', finish: ai.finish || '', skin: ai.targetSkin || '',
      shades: (r.variants || []).slice(),
      notes: p.notes || '',
      nettoVal: r.netto && r.netto.value ? String(r.netto.value) : '',
      nettoUnit: r.netto && NETTO_UNITS.indexOf(r.netto.unit) >= 0 ? r.netto.unit : 'ml',
      price: r.price ? String(r.price) : '',
      shop: realShopName(r.shopName), official: !!r.isOfficial,
      removed: {}          // picture ids (PDP.imgKey) of banner slides marked for removal; applied on Save changes
    };
  }

  async function saveChanges() {
    var btn = document.getElementById('save-changes');
    if (btn) btn.disabled = true;
    function clean(list) {
      return list.map(function (x) { return { text: String(x.text).replace(/\s+/g, ' ').trim(), source: x.source || '' }; }).filter(function (x) { return x.text; });
    }
    var shades = [];
    draft.shades.forEach(function (s) { s = String(s).trim(); if (s && shades.indexOf(s) < 0) shades.push(s); });
    var fields = { heroClaims: clean(draft.claims), supportingClaims: clean(draft.supClaims), rtb: clean(draft.rtb), keyIngredients: clean(draft.ing), howToUse: clean(draft.how),
      texture: draft.texture.trim(), finish: draft.finish.trim(), targetSkin: draft.skin.trim() };
    var removedNow = draft.removed || {};
    var anyAi = fields.heroClaims.length || fields.supportingClaims.length || fields.rtb.length || fields.keyIngredients.length || fields.howToUse.length || fields.texture || fields.finish || fields.targetSkin;
    try {
      await Dash.updateLatest(key, function (rec) {
        // Product name and Brand (website edit, 1.0.1). An empty box keeps the old value; the full Shopee title (pageTitle) is untouched.
        var nt = String(draft.title || '').replace(/\s+/g, ' ').trim(), nb = String(draft.brand || '').replace(/\s+/g, ' ').trim();
        if (nt) rec.title = nt;
        if (nb) rec.brand = nb;
        // Netto, Price, Shop (website 1.0.1). An empty Netto / Price box removes the value (shows "—").
        var nn = draftNetto(draft), np = draftPrice(draft);
        if (nn) rec.netto = nn; else delete rec.netto;
        if (np) rec.price = np; else delete rec.price;
        rec.shopName = String(draft.shop || '').replace(/\s+/g, ' ').trim();
        rec.isOfficial = !!draft.official;
        rec.keyMessage = draft.skm.trim();
        rec.productDescription = draft.pdesc.replace(/[ \t]+/g, ' ').trim();
        rec.variants = shades;
        rec.mainCategory = PDP.cleanMainCategory(draft.main);
        var cat = String(draft.cat || '').replace(/\s+/g, ' ').trim();
        if (cat) { var same = Object.keys(catCounts).filter(function (c) { return c.toLowerCase() === cat.toLowerCase(); })[0]; rec.category = same || cat; }   // an empty box keeps the old category; "lip serum" reuses the existing "Lip Serum"
        if (rec.ai || anyAi || draft.aiMeta) rec.ai = Object.assign({ audit: [] }, rec.ai || {}, draft.aiMeta || {}, fields);
        if (draft.aiMeta && draft.aiAudit && draft.aiAudit.length) rec.ai.audit = draft.aiAudit;   // from "Analyze with AI" on the website
        // banner slides removed in Edit (website 1.0.1). Compared by picture id, because the record keeps the Shopee
        // addresses while the page shows the Storage copies. slideTypes and imageCopy stay as they are (keyed by picture id).
        if (Object.keys(removedNow).length) {
          var keep = function (u) { return !removedNow[PDP.imgKey(u)]; };
          rec.images = (rec.images || []).filter(keep);
          if (rec.descImages) rec.descImages = rec.descImages.filter(keep);
        }
      }, draft.notes);
      editing = false; draft = null; aiNote = null;
      Dash.toast('Changes saved.');
      await refresh();
    } catch (e) {
      if (btn) btn.disabled = false;
      Dash.toast('Could not save: ' + (e && e.message || e));
    }
  }

  // ---------- small builders ----------
  function head(title, ai) { return h('div', { class: 'hd' }, h3(title), ai ? h('span', { class: 'ai' }, 'AI') : null); }
  function h3(t) { return h('h3', null, t); }
  function none(t) { return h('span', { class: 'none' }, t); }

  // read-only list: bullets, numbered steps or ingredient + function
  function readList(items, kind, emptyText) {
    if (!items.length) return none(emptyText);
    var lis = items.map(function (x) {
      if (kind === 'ing') {
        var g = Dash.ing(x.text);
        return h('li', null, h('span', null, h('b', null, g.name), g.fn ? h('span', { class: 'fn' }, ' · ' + g.fn) : null, showSrc && x.source ? ' ' : null, showSrc && x.source ? h('span', { class: 'src' }, '· ' + x.source) : null));
      }
      return h('li', null, h('span', null, x.text, showSrc && x.source ? ' ' : null, showSrc && x.source ? h('span', { class: 'src' }, '· ' + x.source) : null));
    });
    return h(kind === 'steps' ? 'ol' : 'ul', { class: kind === 'steps' ? 'steps' : 'dots' }, lis);
  }

  // editable list: inputs with × and + Add. Editing a line drops its source (as in the side panel).
  function editList(list, kind, label) {
    var box = h('div');
    function redraw(focusLast) {
      box.textContent = '';
      list.forEach(function (x, i) {
        var row = h('div', { class: 'ed' });
        if (kind === 'steps') row.appendChild(h('span', { class: 'n' }, String(i + 1)));
        if (kind === 'ing') {
          var g = Dash.ing(x.text);
          var nm = h('input', { class: 'f', type: 'text', value: g.name, 'aria-label': 'Ingredient', style: 'font-weight:700' });
          var fn = h('input', { class: 'f2', type: 'text', value: g.fn, 'aria-label': 'What it does' });
          var upd = function () { var t = nm.value.trim() + (fn.value.trim() ? ' — ' + fn.value.trim() : ''); if (t !== x.text) { x.text = t; x.source = ''; } };
          nm.addEventListener('input', upd); fn.addEventListener('input', upd);
          row.appendChild(nm); row.appendChild(fn);
        } else {
          var inp = h('input', { class: 'f', type: 'text', value: x.text, 'aria-label': label + ' ' + (i + 1) });
          inp.addEventListener('input', function () { if (inp.value !== x.text) { x.text = inp.value; x.source = ''; } });
          row.appendChild(inp);
          if (showSrc && x.source) row.appendChild(h('span', { class: 'chip' }, x.source));
        }
        row.appendChild(h('button', { type: 'button', class: 'x', 'aria-label': 'Remove', onclick: function () { list.splice(i, 1); redraw(); } }, '×'));
        box.appendChild(row);
      });
      box.appendChild(h('button', { type: 'button', class: 'add', onclick: function () { list.push({ text: '', source: '' }); redraw(true); } }, '+ Add'));
      if (focusLast) { var ins = box.querySelectorAll('input'); var t = kind === 'ing' ? ins[ins.length - 2] : ins[ins.length - 1]; if (t) t.focus(); }
    }
    redraw(false);
    return box;
  }

  function textInput(id, val, set) {
    var i = h('input', { class: 'f', id: id, type: 'text', value: val, style: 'height:38px;border:1px solid #E7C3D3;border-radius:10px;padding:0 12px;width:100%' });
    i.addEventListener('input', function () { set(i.value); });
    return i;
  }

  function section(title, ai, readNode, editNode) {
    return h('section', { class: 'card sec' }, head(title, ai), editing ? editNode : readNode);
  }

  // ---------- Category: type a new one or pick an existing one ----------
  var comboClose = null;
  document.addEventListener('mousedown', function (e) { if (comboClose && !(e.target.closest && e.target.closest('.combo'))) comboClose(); });
  function catCombo(d) {
    var input = h('input', { class: 'input', id: 'e-cat', type: 'text', role: 'combobox', 'aria-label': 'Category', 'aria-expanded': 'false', 'aria-controls': 'e-cat-list', 'aria-autocomplete': 'list', autocomplete: 'off', placeholder: 'Type or pick a category', value: d.cat || '' });
    var chev = h('button', { type: 'button', class: 'chev', tabindex: '-1', 'aria-label': 'Show existing categories' }, '▾');
    var list = h('div', { class: 'clist', id: 'e-cat-list', role: 'listbox', hidden: true });
    var wrap = h('div', { class: 'combo' }, input, chev, list);
    var items = [], hi = -1, isOpen = false, filtering = false;
    function close() { isOpen = false; list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); if (comboClose === close) comboClose = null; }
    function choose(v) { d.cat = v; input.value = v; close(); }
    function paint(filter) {
      filtering = filter;
      var q = filter ? input.value.trim().toLowerCase() : '';
      var names = Object.keys(catCounts).sort(function (a, b) { return a < b ? -1 : 1; });
      items = names.filter(function (n) { return !q || n.toLowerCase().indexOf(q) >= 0; }).map(function (n) { return { v: n, n: catCounts[n] }; });
      var typed = input.value.trim();
      if (filter && typed && !names.some(function (n) { return n.toLowerCase() === typed.toLowerCase(); })) items.push({ v: typed, add: true });
      list.textContent = '';
      if (!items.length) list.appendChild(h('div', { class: 'none', style: 'padding:7px 9px' }, 'No saved categories yet. Type one.'));
      items.forEach(function (it, i) {
        list.appendChild(h('div', { role: 'option', id: 'e-cat-o' + i, 'aria-selected': String(i === hi), class: i === hi ? 'on' : null, onmousedown: function (e) { e.preventDefault(); choose(it.v); } },
          it.add ? h('span', { class: 'new' }, '＋ Use “' + it.v + '” as a new category') : h('span', null, it.v),
          it.add ? null : h('span', { class: 'cnt' }, it.n + (it.n === 1 ? ' product' : ' products'))));
      });
      isOpen = true; list.hidden = false; input.setAttribute('aria-expanded', 'true'); comboClose = close;
      if (hi >= 0) input.setAttribute('aria-activedescendant', 'e-cat-o' + hi);
    }
    input.addEventListener('focus', function () { hi = -1; paint(false); });
    input.addEventListener('click', function () { if (!isOpen) { hi = -1; paint(false); } });   // clicking the box again after choosing reopens the list
    input.addEventListener('input', function () { d.cat = input.value; hi = -1; paint(true); });
    chev.addEventListener('mousedown', function (e) { e.preventDefault(); if (isOpen) close(); else { input.focus(); hi = -1; paint(false); } });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!isOpen) { hi = -1; paint(false); }
        if (!items.length) return;
        hi = e.key === 'ArrowDown' ? Math.min(items.length - 1, hi + 1) : Math.max(0, hi - 1);
        paint(filtering);
      } else if (e.key === 'Enter') { if (isOpen && hi >= 0 && items[hi]) { e.preventDefault(); choose(items[hi].v); } else close(); }
      else if (e.key === 'Escape' && isOpen) { e.preventDefault(); e.stopPropagation(); close(); }
      else if (e.key === 'Tab') close();
    });
    return wrap;
  }

  // ---------- the page ----------
  // ---------- "Analyze with AI" on the website (needs extension 1.0.1+; the extension does the Gemini call with its saved key) ----------
  function hasAi(ai) {
    return !!(ai && (Dash.items(ai.heroClaims).length || Dash.items(ai.supportingClaims).length || Dash.items(ai.rtb).length || Dash.items(ai.keyIngredients).length || Dash.items(ai.howToUse).length || ai.texture || ai.finish || ai.targetSkin));
  }
  async function analyzeOnWeb() {
    if (aiBusy || !product) return;
    var r = product.latest;
    var info = await Dash.extensionInfo();
    if (!info.installed) {
      aiNote = { kind: 'err', title: 'Extension not found. ', guide: true,
        text: 'Analyze needs the Civil War extension (version ' + AI_FROM_WEB_MIN + ' or newer) in this Chrome, with your Gemini key saved in it. Install it, refresh this page and try again.' };
      draw(); return;
    }
    if (!info.inside && Dash.versionOlder(info.version, AI_FROM_WEB_MIN)) {
      aiNote = { kind: 'err', title: 'Please update your extension. ', guide: true,
        text: 'You have version ' + (info.version || 'unknown') + '. Analyze from the website needs version ' + AI_FROM_WEB_MIN + ' or newer. Everything else on the website works as usual.' };
      draw(); return;
    }
    var nImg = (r.images || []).length + (r.descImages || []).length;
    aiBusy = true;
    aiNote = { kind: 'busy', title: 'Reading the product… ', text: 'The AI reads the saved description and ' + (nImg > 14 ? 'the first 14 of ' + nImg : (nImg ? 'all ' + nImg : 'no')) + ' banner pictures. This takes 20 to 60 seconds. Keep this page open.' };
    draw();
    var res;
    try {
      res = await Dash.ask({ type: 'PDP_AI_ANALYZE', payload: {
        title: r.title || '', pageTitle: r.pageTitle || r.title || '', shopName: realShopName(r.shopName), isOfficial: !!r.isOfficial,
        priceText: r.price ? 'Rp' + Math.round(r.price).toLocaleString('id-ID') : '',
        shadeCandidates: r.variantsRaw || r.variants || [], brand: r.brand || '', category: r.category || '',
        mainCategory: PDP.cleanMainCategory(product.main || r.mainCategory || ''), description: r.description || '',
        images: r.images || [], descImages: r.descImages || [], includeImages: true } });
    } catch (e) { res = { ok: false, error: String(e && e.message || e) }; }
    aiBusy = false;
    if (!res || !res.ok) {
      aiNote = { kind: 'err', title: 'AI reading failed. ', text: ((res && res.error) || 'No answer from the extension') + (/api key/i.test((res && res.error) || '') ? ' (open the extension side panel › ⚙️ AI Settings)' : '') + '. Nothing was changed.' };
      draw(); return;
    }
    editing = true; draft = makeDraft(product);
    var got = fillFromAi(draft, res.result || {});
    draft.aiMeta = { model: res.meta && res.meta.model, analyzedAt: res.meta && res.meta.analyzedAt, imagesSent: res.meta && res.meta.imagesSent, imagesSkipped: res.meta && res.meta.imagesSkipped };
    draft.aiAudit = (res.result && res.result.audit) || [];
    aiNote = { kind: 'done', title: 'AI result is ready, not saved yet. ',
      text: (got.filled.length ? 'Filled: ' + got.filled.join(', ') + '. ' : 'The AI found nothing new to add. ') +
        (got.kept.length ? 'Kept what was already there: ' + got.kept.join(', ') + '. ' : '') +
        'Check and fix the text below, then press Save changes. Cancel throws the AI result away.' };
    draw();
  }
  // put the AI answer into the Edit boxes, but only into empty ones (same rule as the side panel: never overwrite what is there)
  function fillFromAi(d, a) {
    var filled = [], kept = [];
    function text(name, prop, val) { if (!val) return; if (String(d[prop] || '').trim()) kept.push(name); else { d[prop] = val; filled.push(name); } }
    function list(name, prop, val) { var v = Dash.items(val); if (!v.length) return; if (d[prop] && d[prop].length && prop !== 'supClaims') kept.push(name); else { d[prop] = v; filled.push(name); } }
    text('Single key message', 'skm', a.singleKeyMessage);
    text('Product description', 'pdesc', a.productDescription);
    list('Hero claims', 'claims', a.heroClaims);
    list('Supporting claims', 'supClaims', a.supportingClaims);
    list('RTB', 'rtb', a.rtb);
    list('How to use', 'how', a.howToUse);
    list('Key ingredients', 'ing', a.keyIngredients);
    text('Texture', 'texture', a.texture);
    text('Finish', 'finish', a.finish);
    text('Target skin type', 'skin', a.targetSkin);
    if (a.shades && a.shades.length) { if (d.shades.length) kept.push('Shades'); else { d.shades = a.shades.slice(); filled.push('Shades'); } }
    if (a.mainCategory && !d.main) { d.main = a.mainCategory; filled.push('Main category'); }
    if (a.category && (!d.cat || d.cat === 'Uncategorised')) { d.cat = a.category; filled.push('Sub-category'); }
    if (a.price && !draftPrice(d)) { d.price = String(a.price); filled.push('Price'); }
    return { filled: filled, kept: kept };
  }

  function editFacts(r, d) {
    function box(id, label, ctl, hint) {
      return h('div', { class: 'fedit' }, h('label', { class: 'k', for: id }, label), ctl, hint ? h('div', { class: 'small fhint' }, hint) : null);
    }
    function input(id, val, attrs, onval) {
      var el = h('input', Object.assign({ id: id, type: 'text', class: 'input' }, attrs)); el.value = val;
      el.addEventListener('input', function () { onval(el.value); paintPpu(); });
      return el;
    }
    var ppu = h('b');
    function paintPpu() { var x = PDP.pricePerUnit(draftPrice(d), draftNetto(d)); ppu.textContent = x ? PDP.rupiah(x.perUnit) + ' / ' + x.unit : '—'; }
    var unit = h('select', { id: 'e-unit', class: 'select', 'aria-label': 'Netto unit' }, NETTO_UNITS.map(function (u) { return h('option', { value: u }, u); }));
    unit.value = d.nettoUnit;
    unit.addEventListener('change', function () { d.nettoUnit = unit.value; paintPpu(); });
    var off = h('input', { type: 'checkbox', id: 'e-official' }); off.checked = d.official;
    off.addEventListener('change', function () { d.official = off.checked; });
    paintPpu();
    return h('div', { class: 'factcards editing' },
      box('e-netto', 'Netto', h('div', { class: 'frow' },
        input('e-netto', d.nettoVal, { inputmode: 'decimal', placeholder: 'e.g. 4.5' }, function (v) { d.nettoVal = v; }), unit),
        r.netto ? null : 'Was: Not found'),
      box('e-price', 'Price', h('div', { class: 'frow' }, h('span', { class: 'rp' }, 'Rp'),
        input('e-price', d.price, { inputmode: 'numeric', placeholder: 'e.g. 58750' }, function (v) { d.price = v; })),
        'Numbers only, e.g. 58750'),
      h('div', { class: 'fauto' }, h('div', { class: 'k' }, 'Per ml/g'), ppu, h('div', { class: 'small fhint' }, 'Calculated automatically from Price and Netto')),
      box('e-shop', 'Shop', [input('e-shop', d.shop, { placeholder: 'Shop name' }, function (v) { d.shop = v; }),
        h('label', { class: 'fcheck', for: 'e-official' }, off, 'Official store')]),
      h('div', { class: 'fauto' }, h('div', { class: 'k' }, 'Saved'),
        h('b', { class: 's' }, PDP.fmtDate(r.capturedAt) + (r.savedBy ? ' by ' + r.savedBy : '')), h('div', { class: 'small fhint' }, 'Not editable (save history)')));
  }

  function editGallery(slides, r, d) {
    var count = h('span', { class: 'small', 'aria-live': 'polite' });
    function kept() { return slides.filter(function (s) { return !d.removed[PDP.imgKey(s.url)]; }).length; }
    function paintCount() { count.textContent = kept() + ' of ' + slides.length + ' slides kept'; }
    var tiles = slides.map(function (s, i) {
      var id = PDP.imgKey(s.url);
      var tile = h('div', { class: 'gtile' });
      var x = h('button', { type: 'button', class: 'gx', 'aria-label': 'Remove ' + s.label, title: 'Remove this slide' }, '×');
      var undo = h('button', { type: 'button', class: 'gundo' }, 'Undo');
      var zoom = h('button', { type: 'button', 'aria-label': 'Zoom ' + s.label, onclick: function () { Dash.lightbox(slides, i, r.brand || ''); } },
        Dash.img(s.url, s.label + ' of ' + r.title));
      function paint() {
        var off = !!d.removed[id];
        tile.classList.toggle('off', off);
        undo.setAttribute('aria-label', 'Undo removing ' + s.label);
        paintCount();
      }
      x.addEventListener('click', function () { d.removed[id] = 1; paint(); undo.focus(); });
      undo.addEventListener('click', function () { delete d.removed[id]; paint(); x.focus(); });
      tile.appendChild(zoom); tile.appendChild(x);
      tile.appendChild(h('div', { class: 'gmark' }, h('span', null, 'Will be removed'), undo));
      tile.appendChild(h('span', { class: 'lab' }, s.label));
      paint();
      return tile;
    });
    paintCount();
    return h('section', { class: 'card gal editing' },
      h('div', { style: 'display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:8px' },
        h('h2', null, 'Banner slides'), count),
      slides.length
        ? [h('p', { class: 'small gnote' }, 'Click × on a slide that isn\'t relevant. Nothing is deleted until you press Save changes.'),
           h('div', { class: 'tr', style: 'border:0' }, tiles)]
        : none('No banners were saved for this product.'));
  }

  function draw() {
    var app = document.getElementById('app');
    app.textContent = '';
    if (!product) {
      app.appendChild(h('a', { class: 'back', href: 'library.html' }, '← Back to Product library'));
      app.appendChild(h('div', { class: 'card empty' }, h('div', { class: 't' }, 'Product not found'), h('div', { class: 'd' }, 'It may have been deleted. Go back to the Product library and pick another one.')));
      return;
    }
    var r = product.latest, ai = aiOf(r), pp = Dash.price(r), slides = Dash.slides(r);
    var d = draft;

    app.appendChild(h('a', { class: 'back', href: 'library.html' }, '← Back to Product library'));

    // header
    var delBtn = h('button', { type: 'button', class: 'btn sm danger' }, 'Delete');
    delBtn.addEventListener('click', async function () {
      if (!delBtn.classList.contains('armed')) {
        delBtn.classList.add('armed'); delBtn.textContent = 'Click again to delete';
        armTimer = setTimeout(function () { delBtn.classList.remove('armed'); delBtn.textContent = 'Delete'; }, 4000);
        return;
      }
      clearTimeout(armTimer);
      await Dash.deleteProduct(key);
      location.href = 'library.html';
    });
    var acts = editing
      ? [h('button', { type: 'button', class: 'btn sm primary', id: 'save-changes', onclick: saveChanges }, 'Save changes'),
         h('button', { type: 'button', class: 'btn sm', onclick: function () { editing = false; draft = null; aiNote = null; draw(); } }, 'Cancel')]
      : [h('button', { type: 'button', class: 'btn sm ai', id: 'ai-web', disabled: aiBusy, onclick: analyzeOnWeb }, aiBusy ? 'Analyzing…' : (hasAi(ai) ? '✨ Re-analyze with AI' : '✨ Analyze with AI')),
         h('button', { type: 'button', class: 'btn sm primary', disabled: aiBusy, onclick: function () { editing = true; draft = makeDraft(product); aiNote = null; draw(); } }, '✏️ Edit'),
         h('button', { type: 'button', class: 'btn sm', onclick: function () { Dash.openTab(r.url); } }, 'Open on Shopee ↗'),
         h('button', { type: 'button', class: 'btn sm xp-open', id: 'export-ppt', onclick: openExport }, 'Export PPT (.pptx)'),
         delBtn];

    // Export PPT · build 1 slide (website 1.0.3): this product's pictures, specs and text, picked into one 16:9 slide
    function openExport() {
      var a = ai || {}, pp = Dash.price(r);
      var skinFinish = [a.targetSkin, a.finish || a.texture].filter(Boolean).join(' / ');
      CWX.openBuilder({ kind: 'detail', products: [{
        key: key, brand: r.brand || 'Brand not found', title: r.title, category: (product.main ? product.main + ' › ' : '') + (product.category || ''),
        netto: r.netto ? (r.netto.text || String(r.netto)) : '—', price: pp.total, ppu: pp.ppu, shop: realShopName(r.shopName) || '—',
        keyMessage: r.keyMessage || '', heroClaims: Dash.items(a.heroClaims).map(function (x) { return x.text; }),
        supportingClaims: Dash.items(a.supportingClaims).map(function (x) { return x.text; }),
        rtb: Dash.items(a.rtb).map(function (x) { return x.text; }),
        keyIngredients: Dash.items(a.keyIngredients).map(function (x) { return x.text; }),
        howToUse: Dash.items(a.howToUse).map(function (x) { return x.text; }),
        skinFinish: skinFinish,
        description: r.productDescription || '',
        images: Dash.slides(r) }] });
    }
    var fact = function (k, v, small) { return h('div', null, h('div', { class: 'k' }, k), h('b', { class: small ? 's' : null }, v)); };
    // 0.17.0: the header sits on the plum band; the facts are white cards right under it
    app.appendChild(h('section', { class: 'dhead' },
      h('div', { class: 'cov', role: 'img', 'aria-label': 'Slide 1 (cover) of ' + r.title, style: r.images && r.images[0] ? 'background-image:' + Dash.cssUrl(r.images[0]) : '' }),
      h('div', { class: 'body' },
        editing
          ? h('div', { class: 'dedit' },
              h('div', null, h('label', { class: 'lbl', for: 'e-brand' }, 'Brand'),
                h('input', { class: 'input', id: 'e-brand', type: 'text', value: d.brand, oninput: function (e) { d.brand = e.target.value; } })),
              h('div', null, h('label', { class: 'lbl', for: 'e-title' }, 'Product name'),
                h('input', { class: 'input', id: 'e-title', type: 'text', value: d.title, oninput: function (e) { d.title = e.target.value; } })))
          : null,
        editing ? null : h('div', { class: 'chips' }, h('span', { class: 'brandname' }, r.brand || 'Brand not found'), product.isNew ? Dash.newBadge() : null,
          product.isNew ? h('span', { class: 'small' }, 'badge ends ' + PDP.fmtDate(new Date(new Date(r.newLaunchMarkedAt).getTime() + Dash.NEW_DAYS * 86400000).toISOString())) : null),
        editing ? null : h('h1', null, r.title),
        // Main category › Sub-category, right under the product name (editable here in Edit mode)
        editing
          ? h('div', { class: 'crumbs edit' },
              h('select', { class: 'select', id: 'e-main', 'aria-label': 'Main category', onchange: function (e) { d.main = e.target.value; } },
                [['', 'Main category not set'], ['Skincare', 'Skincare'], ['Decorative', 'Decorative'], ['Personal Care', 'Personal Care']].map(function (o) { return h('option', { value: o[0], selected: d.main === o[0] ? true : null }, o[1]); })),
              h('span', { class: 'sep', 'aria-hidden': 'true' }, '›'), catCombo(d))
          : h('nav', { class: 'crumbs', 'aria-label': 'Category' },
              h('a', { class: 'crumb', href: 'library.html' }, product.main || 'Main category not set'),
              h('span', { class: 'sep', 'aria-hidden': 'true' }, '›'),
              h('a', { class: 'crumb on', href: 'library.html#cat=' + encodeURIComponent(product.category) }, product.category))),
      h('div', { class: 'dacts' }, acts)));
    // shop name as plain text (no link: "Open on Shopee" already opens the product). Some saves picked up the
    // shop button's caption ("View Shop", "Kunjungi Toko") instead of the name; those show as "—".
    var shopName = realShopName(r.shopName);
    if (editing) app.appendChild(editFacts(r, d));
    else app.appendChild(h('div', { class: 'factcards' },
          fact('Netto', r.netto ? r.netto.text : '—'),
          fact('Price', pp.total),
          fact('Per ml/g', pp.ppu),
          h('div', null, h('div', { class: 'k' }, 'Shop'),
            h('b', { class: 's' }, shopName || '—'),
            h('div', { class: 'small' }, 'Shopee' + (r.isOfficial ? ' · official store' : ''))),
          fact('Saved', PDP.fmtDate(r.capturedAt) + (r.savedBy ? ' by ' + r.savedBy : ''), true)));

    if (aiNote) app.appendChild(h('div', { class: 'ainote ' + aiNote.kind, role: aiNote.kind === 'err' ? 'alert' : 'status' },
      aiNote.kind === 'busy' ? h('span', { class: 'spin', 'aria-hidden': 'true' }) : null,
      h('div', null, aiNote.title ? h('b', null, aiNote.title) : null, h('span', null, aiNote.text),
        aiNote.guide ? h('a', { href: 'extension.html' }, ' Open the Guide →') : null)));

    // banner gallery (in Edit: × on each slide marks it for removal; nothing changes until Save changes)
    if (editing) app.appendChild(editGallery(slides, r, d));
    else app.appendChild(h('section', { class: 'card gal' },
      h('div', { style: 'display:flex;justify-content:space-between;align-items:baseline;margin-bottom:16px' },
        h('h2', null, 'Banner slides'), h('span', { class: 'small' }, Dash.pluralize(slides.length, 'image', 'images') + ' · click to zoom')),
      slides.length
        ? h('div', { class: 'tr', style: 'border:0' }, slides.map(function (s, i) {
            return h('button', { type: 'button', 'aria-label': 'Zoom ' + s.label, onclick: function () { Dash.lightbox(slides, i, r.brand || ''); } },
              Dash.img(s.url, s.label + ' of ' + r.title), showSrc ? h('span', { class: 'lab' }, s.label) : null);
          }))
        : none('No banners were saved for this product.')));

    // left and right columns
    var skm = h('section', { class: 'card sec tint' }, head('Single key message', true),
      editing
        ? (function () { var t = h('textarea', { class: 'f', rows: 2, 'aria-label': 'Single key message', style: 'font-weight:600' }); t.value = d.skm; t.addEventListener('input', function () { d.skm = t.value; }); return t; })()
        : (r.keyMessage ? h('p', { class: 'skm' }, r.keyMessage) : none(ai ? 'Not found' : NOT_READ)));

    var pdesc = h('section', { class: 'card sec desc' }, head('Product description', true),
      editing
        ? (function () { var t = h('textarea', { class: 'f', rows: 5, 'aria-label': 'Product description' }); t.value = d.pdesc; t.addEventListener('input', function () { d.pdesc = t.value; }); return t; })()
        : (r.productDescription ? h('p', { style: 'margin:0;line-height:1.6;white-space:pre-line' }, r.productDescription) : none(ai ? NO_PDESC : NOT_READ)));

    var left = h('div', { style: 'flex:1.15 1 560px' }, skm, pdesc,
      section('Hero claims', true, readList(Dash.items(ai && ai.heroClaims), 'bullets', ai ? 'Not found' : NOT_READ), editing ? editList(d.claims, 'bullets', 'Hero claim') : null),
      section('Supporting claims', true, readList(Dash.items(ai && ai.supportingClaims), 'bullets', ai ? 'Not found' : NOT_READ), editing ? editList(d.supClaims, 'bullets', 'Supporting claim') : null),
      section('RTB (reason to believe)', true, readList(Dash.items(ai && ai.rtb), 'bullets', ai ? 'Not found' : NOT_READ), editing ? editList(d.rtb, 'bullets', 'Reason to believe') : null),
      section('How to use', true, readList(Dash.items(ai && ai.howToUse), 'steps', ai ? 'Not found' : NOT_READ), editing ? editList(d.how, 'steps', 'Step') : null));

    var kvRead = ai
      ? h('div', { class: 'kv' },
          h('span', { class: 'k' }, 'Texture'), h('span', null, ai.texture || none('Not found')),
          h('span', { class: 'k' }, 'Finish'), h('span', null, ai.finish || none('Not found')),
          h('span', { class: 'k' }, 'Target skin type'), h('span', null, ai.targetSkin || none('Not found')))
      : none(NOT_READ);
    var kvEdit = editing ? h('div', { class: 'kv', style: 'align-items:center' },
      h('label', { class: 'k', for: 'e-tex' }, 'Texture'), textInput('e-tex', d.texture, function (v) { d.texture = v; }),
      h('label', { class: 'k', for: 'e-fin' }, 'Finish'), textInput('e-fin', d.finish, function (v) { d.finish = v; }),
      h('label', { class: 'k', for: 'e-skin' }, 'Target skin type'), textInput('e-skin', d.skin, function (v) { d.skin = v; })) : null;

    var shadeBox;
    if (!editing) {
      shadeBox = (r.variants || []).length ? h('ul', { class: 'shades' }, r.variants.map(function (s) { return h('li', null, s); })) : none('Not captured');
    } else {
      shadeBox = h('div');
      (function redrawShades(focusLast) {
        shadeBox.textContent = '';
        d.shades.forEach(function (sh, i) {
          var inp = h('input', { class: 'f', type: 'text', value: sh, 'aria-label': 'Shade ' + (i + 1) });
          inp.addEventListener('input', function () { d.shades[i] = inp.value; });
          shadeBox.appendChild(h('div', { class: 'ed' }, inp, h('button', { type: 'button', class: 'x', 'aria-label': 'Remove shade ' + sh, onclick: function () { d.shades.splice(i, 1); redrawShades(); } }, '×')));
        });
        shadeBox.appendChild(h('button', { type: 'button', class: 'add', onclick: function () { d.shades.push(''); redrawShades(true); } }, '+ Add shade'));
        if (focusLast) { var ins = shadeBox.querySelectorAll('input'); if (ins.length) ins[ins.length - 1].focus(); }
      })();
    }

    var notes;
    if (editing) { notes = h('textarea', { class: 'f', rows: 3, 'aria-label': 'Team notes', placeholder: 'Social media strategy, review sentiment, weaknesses…' }); notes.value = d.notes; notes.addEventListener('input', function () { d.notes = notes.value; }); }
    else notes = product.notes ? h('p', { style: 'margin:0;line-height:1.6;white-space:pre-wrap' }, product.notes) : none('No notes yet. Press Edit to add some.');

    var right = h('div', { style: 'flex:1 1 440px' },
      section('Key ingredients', true, readList(Dash.items(ai && ai.keyIngredients), 'ing', ai ? 'Not found' : NOT_READ), editing ? editList(d.ing, 'ing', 'Ingredient') : null),
      section('Product details', true, kvRead, kvEdit),
      h('section', { class: 'card sec' }, head('Shades / variants'), shadeBox),
      h('section', { class: 'card sec' }, head('Team notes'), notes, h('div', { class: 'small', style: 'padding-top:8px' }, 'Notes stay on your side. They are never sent to the AI.')));

    var sw = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(showSrc), 'aria-labelledby': 'srclabel', onclick: async function () {
      showSrc = !showSrc;
      try { await Dash.saveSetting({ showSources: showSrc }); } catch (e) { /* the switch still works for this visit */ }
      draw();
    } }, h('i'));
    app.appendChild(h('div', { class: 'srcrow' }, h('span', { class: 'lbl', id: 'srclabel' }, 'Show slide sources'), sw));
    app.appendChild(h('div', { class: 'cols' }, left, right));

    // raw description
    app.appendChild(h('details', { class: 'card raw' }, h('summary', null, 'Raw description (as written by the seller)'),
      r.description ? h('pre', null, r.description) : h('p', { class: 'none' }, 'No description text found.')));
  }

  async function refresh() {
    var data = await Dash.load();
    var list = Dash.products(data);
    showSrc = data.settings.showSources === true;
    catCounts = {};
    list.forEach(function (p) { if (p.category && p.category !== 'Uncategorised') catCounts[p.category] = (catCounts[p.category] || 0) + 1; });
    product = list.filter(function (p) { return p.key === key; })[0] || null;
    if (!product && !key && list.length) { product = list[0]; key = product.key; }
    draw();
  }

  refresh();
  Dash.watch(function (changes) {
    if (editing) return;                    // never redraw over what is being typed
    if (changes.snapshots || changes.notes) refresh();
  });
})();
