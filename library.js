(function () {
  'use strict';
  var h = Dash.h;
  Dash.nav('library');

  var GROUP_KEY = 'cw_lib_group';
  var state = { main: Dash.getMain(), cat: 'All', q: '', sort: 'latest', group: (function () { try { return sessionStorage.getItem(GROUP_KEY) || 'none'; } catch (e) { return 'none'; } })() };
  var m = location.hash.match(/cat=([^&]+)/);
  if (m) { try { state.cat = decodeURIComponent(m[1]); } catch (e) { /* ignore */ } }
  var mq = location.hash.match(/q=([^&]+)/);
  if (mq) { try { state.q = decodeURIComponent(mq[1]); } catch (e) { /* ignore */ } }

  var products = [];
  var MAX_CMP = 10, SEL_KEY = 'cw_lib_sel';      // the ticked products live for this browser tab only
  function loadSel() { try { var v = JSON.parse(sessionStorage.getItem(SEL_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  var picked = loadSel();
  function saveSel() { try { sessionStorage.setItem(SEL_KEY, JSON.stringify(picked)); } catch (e) { /* ignore */ } }
  function toggle(key) {
    var at = picked.indexOf(key);
    if (at >= 0) picked.splice(at, 1); else if (picked.length < MAX_CMP) picked.push(key);
    saveSel(); draw();
  }
  function goCompare() {
    if (picked.length < 2) return;
    try { sessionStorage.setItem('cw_compare_sel', JSON.stringify(picked)); } catch (e) { /* ignore */ }
    location.href = 'compare.html';
  }
  // floating bar at the bottom of the screen; lives outside #app so a redraw of the list does not flicker it
  function drawBar() {
    var old = document.getElementById('selbar'); if (old) old.remove();
    if (!picked.length) return;
    var n = picked.length, ok = n >= 2;
    document.body.appendChild(h('div', { class: 'selbar', id: 'selbar', role: 'region', 'aria-label': 'Selected products' },
      h('span', null, h('b', null, String(n)), n === 1 ? ' product selected' : ' products selected', ' · ', n >= MAX_CMP ? h('span', { class: 'hint' }, 'maximum ' + MAX_CMP) : (ok ? h('span', { class: 'hint' }, 'max ' + MAX_CMP) : h('span', { class: 'hint' }, 'tick at least 1 more'))),
      h('button', { type: 'button', class: 'go', disabled: ok ? null : true, onclick: goCompare }, 'Compare now →'),
      h('button', { type: 'button', class: 'clr', onclick: function () { picked = []; saveSel(); draw(); } }, 'Clear')));
  }

  function aiTexts(r) {
    var ai = r.ai || {};
    var out = [];
    [['Claim', ai.heroClaims], ['RTB', ai.rtb], ['Ingredient', ai.keyIngredients], ['How to use', ai.howToUse]].forEach(function (g) {
      (g[1] || []).forEach(function (x) { var t = Dash.text(x); if (t) out.push({ kind: g[0], text: t }); });
    });
    if (r.keyMessage) out.push({ kind: 'Key message', text: r.keyMessage });
    return out;
  }

  // search covers brand, product, category, shop, shades, key message, claims, RTB and ingredients
  function match(p) {
    if (!Dash.inMain(p, state.main)) return null;
    if (state.cat === 'New Launch' && !p.isNew) return null;
    if (state.cat !== 'All' && state.cat !== 'New Launch' && p.category !== state.cat) return null;
    if (!state.q) return { hit: '' };
    var q = state.q.toLowerCase(), r = p.latest;
    var basic = [r.title, r.brand, p.category, r.shopName, (r.variants || []).join(' ')].join(' ').toLowerCase();
    if (basic.indexOf(q) >= 0) return { hit: '' };
    var found = aiTexts(r).filter(function (x) { return x.text.toLowerCase().indexOf(q) >= 0; })[0];
    return found ? { hit: found.kind + ': ' + found.text } : null;
  }

  function sorted(list) {
    var l = list.slice();
    function nm(p) { return (p.latest.title || '').toLowerCase(); }
    function br(p) { return (p.latest.brand || '\uffff').toLowerCase(); }
    if (state.sort === 'name') l.sort(function (a, b) { return nm(a) < nm(b) ? -1 : nm(a) > nm(b) ? 1 : 0; });
    else if (state.sort === 'brand') l.sort(function (a, b) { return br(a) < br(b) ? -1 : br(a) > br(b) ? 1 : (nm(a) < nm(b) ? -1 : nm(a) > nm(b) ? 1 : 0); });
    else if (state.sort === 'price') l.sort(function (a, b) { return (a.latest.price || Infinity) - (b.latest.price || Infinity); });
    else if (state.sort === 'ppu') l.sort(function (a, b) { var x = Dash.price(a.latest).perUnit, y = Dash.price(b.latest).perUnit; return (x === null ? Infinity : x) - (y === null ? Infinity : y); });
    return l;
  }

  // Group by (like grouping files in a folder view): brand, sub-category or price range. Groups keep the chosen sort inside.
  var PRICE_BANDS = [[50000, 'Under Rp 50.000'], [100000, 'Rp 50.000 – 100.000'], [200000, 'Rp 100.000 – 200.000'], [Infinity, 'Above Rp 200.000']];
  function groupOf(p) {
    if (state.group === 'brand') return { k: (p.latest.brand || '').toLowerCase() || '\uffff', label: p.latest.brand || 'Brand not found' };
    if (state.group === 'cat') return { k: (p.category || '').toLowerCase(), label: p.category || 'Uncategorised' };
    if (state.group === 'price') {
      var v = p.latest.price;
      if (!v) return { k: '9', label: 'Price not found' };
      for (var i = 0; i < PRICE_BANDS.length; i++) if (v < PRICE_BANDS[i][0] || (i === 1 && v === 100000)) return { k: String(i), label: PRICE_BANDS[i][1] };
    }
    return { k: '', label: '' };
  }
  function grouped(list) {
    if (state.group === 'none') return [{ label: '', items: list }];
    var map = {}, keys = [];
    list.forEach(function (p) { var g = groupOf(p); if (!map[g.k]) { map[g.k] = { label: g.label, items: [] }; keys.push(g.k); } map[g.k].items.push(p); });
    return keys.sort().map(function (k) { return map[k]; });
  }

  function rowFor(p, hit) {
    var r = p.latest, pp = Dash.price(r);
    var on = picked.indexOf(p.key) >= 0, off = !on && picked.length >= MAX_CMP;
    var cb = h('input', { type: 'checkbox', 'aria-label': 'Select ' + (r.brand ? r.brand + ' ' : '') + r.title + ' to compare', checked: on ? true : null, disabled: off ? true : null });
    cb.addEventListener('change', function () { toggle(p.key); });
    var row = h('a', { class: 'lrow', href: 'detail.html?p=' + encodeURIComponent(p.key), title: 'Open ' + r.title },
      h('div', { class: 'th', style: r.images && r.images[0] ? 'background-image:' + Dash.cssUrl(r.images[0]) : '' }),
      h('div', { class: 'mid' },
        h('div', { class: 'top' }, h('span', { class: 'eyebrow' }, r.brand || 'Brand not found'), h('span', { class: 'badge' }, p.category), p.isNew ? Dash.newBadge() : null),
        h('div', { class: 'nm' }, r.title),
        hit ? h('div', { class: 'hit' }, 'Matches ' + hit) : null),
      h('div', null, h('span', { class: 'small' }, r.netto ? r.netto.text : '—')),
      h('div', { class: 'price' }, h('b', null, pp.total), h('span', null, pp.ppu)),
      h('div', { class: 'small' }, (r.variants || []).length ? Dash.pluralize(r.variants.length, 'shade', 'shades') : '—'),
      h('span', { class: 'go' }, 'View details'));
    return h('div', { class: 'lline' + (on ? ' on' : '') }, h('label', { class: 'lck', title: off ? 'Maximum ' + MAX_CMP + ' products to compare' : 'Select to compare' }, cb), row);
  }

  // website 1.0.3: a real Excel file. Same columns as the old CSV, plus "Product image" on the far left with each product's Slide 1 (cover) photo.
  var XL_WIDTHS = { ProductKey: 22, Category: 16, Brand: 16, ProductName: 36, KeyMessage: 40, Netto: 10, Variants: 26, Price: 12, PriceBeforeDiscount: 12, PricePerUnit: 12, Unit: 7,
    Shop: 22, OfficialShop: 9, Rating: 8, RatingCount: 9, Sold: 9, BannerCount: 9, DescriptionImageCount: 9, ShopeeLink: 30, SavedBy: 14, SavedAt: 20, DataQuality: 10, Notes: 30, Description: 60 };
  async function exportXlsx(list, btn) {
    if (!list.length) { Dash.toast('Nothing to download: no product matches the search and filters.'); return; }
    var label = btn.textContent; btn.disabled = true;
    try {
      var urls = list.map(function (p) { return (p.latest.images || [])[0] || ''; });
      var pics = await CWX.xlsxPictures(urls, function (d, t) { btn.textContent = 'Adding pictures ' + d + '/' + t + '…'; });
      var rows = [['Product image'].concat(PDP.CSV_COLUMNS)].concat(list.map(function (p) {
        return [''].concat(PDP.recordToCsvRow(Object.assign({}, p.latest, { category: p.category }), p.notes));
      }));
      var heights = {}; list.forEach(function (p, i) { heights[i + 1] = 98; });
      Dash.saveBlob('Product library ' + Dash.today() + '.xlsx', Dash.xlsx(rows, { sheet: 'Product library', widths: [20].concat(PDP.CSV_COLUMNS.map(function (c) { return XL_WIDTHS[c] || 14; })),
        rowHeights: heights, exactRows: true, images: pics.map(function (pic, i) { return { row: i + 1, col: 0, pic: pic }; }) }));
      var bad = pics.filter(function (x) { return x && !x.ok; }).length;
      Dash.toast('Excel file saved: ' + Dash.pluralize(list.length, 'product', 'products') + ' with cover photos.' + (bad ? ' ' + bad + ' picture(s) could not be loaded and show a placeholder.' : ''));
    } catch (e) { Dash.toast('Could not build the Excel file: ' + (e && e.message || e)); }
    finally { btn.disabled = false; btn.textContent = label; }
  }

  function draw() {
    var app = document.getElementById('app');
    var typing = document.activeElement && document.activeElement.id === 'q';
    var caret = typing ? document.activeElement.selectionStart : 0;
    app.textContent = '';

    var shown = [];
    products.forEach(function (p) { var mt = match(p); if (mt) shown.push({ p: p, hit: mt.hit }); });
    var byKey = {}; shown.forEach(function (s) { byKey[s.p.key] = s.hit; });
    var ordered = sorted(shown.map(function (s) { return s.p; }));

    var search = h('input', { class: 'input', id: 'q', type: 'search', placeholder: 'Search brand, product, claim or ingredient', 'aria-label': 'Search brand, product, claim or ingredient', value: state.q });
    search.addEventListener('input', function () { state.q = search.value; draw(); });
    var sort = h('select', { class: 'select', id: 'lib-sort', onchange: function (e) { state.sort = e.target.value; draw(); } },
      [['latest', 'Latest saved'], ['name', 'Product name A–Z'], ['brand', 'Brand A–Z'], ['price', 'Price, low to high'], ['ppu', 'Price per ml/g, low to high']].map(function (o) { return h('option', { value: o[0], selected: state.sort === o[0] ? true : null }, o[1]); }));
    var group = h('select', { class: 'select', id: 'lib-group', onchange: function (e) { state.group = e.target.value; try { sessionStorage.setItem(GROUP_KEY, state.group); } catch (x) { /* ignore */ } draw(); } },
      [['none', 'None'], ['brand', 'Brand'], ['cat', 'Sub-category'], ['price', 'Price range']].map(function (o) { return h('option', { value: o[0], selected: state.group === o[0] ? true : null }, o[1]); }));

    app.appendChild(h('div', { class: 'bar' },
      h('div', null, h('h1', null, 'Product library'), h('div', { class: 'sub' }, 'Every product the team saved from Shopee. Search, filter, then open or compare.')),
      h('div', { class: 'tools' },
        h('button', { type: 'button', class: 'btn', onclick: function (e) { exportXlsx(ordered, e.currentTarget); } }, 'Download Excel (.xlsx)'),
        h('button', { type: 'button', class: 'btn primary', disabled: picked.length >= 2 ? null : true, title: picked.length >= 2 ? '' : 'Tick 2 or more products first', onclick: goCompare }, 'Compare selected →'))));

    var inMain = products.filter(function (p) { return Dash.inMain(p, state.main); });
    var newCount = inMain.filter(function (p) { return p.isNew; }).length;
    // top tabs: All | New Launch | Skincare | Decorative | Personal Care (the sub-category pill row was removed in 0.17.1; Group by covers it)
    var tabs = Dash.mainTabs(products, state.main, function (t) { state.main = t; Dash.setMain(t); state.cat = 'All'; draw(); });
    if (newCount || state.cat === 'New Launch') {
      var nl = h('button', { type: 'button', 'aria-pressed': String(state.cat === 'New Launch'), onclick: function () { state.cat = state.cat === 'New Launch' ? 'All' : 'New Launch'; draw(); } }, 'New Launch', h('b', null, String(newCount)));
      tabs.insertBefore(nl, tabs.children[1] || null);
      if (state.cat === 'New Launch') Array.prototype.forEach.call(tabs.children, function (b) { if (b !== nl) b.setAttribute('aria-pressed', 'false'); });
    }
    app.appendChild(h('div', { class: 'row2' }, tabs));

    if (!products.length) { app.appendChild(Dash.emptyState()); drawBar(); return; }
    var card = h('section', { class: 'card libcard' },
      h('div', { class: 'small' }, 'Tick 2 or more products to compare them.'),
      h('div', { class: 'libtools' }, search,
        h('label', { class: 'eyebrow', for: 'lib-sort' }, 'Sort'), sort,
        h('label', { class: 'eyebrow', for: 'lib-group' }, 'Group by'), group,
        state.cat !== 'All' && state.cat !== 'New Launch'
          ? h('span', { class: 'chipx' }, 'Sub-category: ' + state.cat, h('button', { type: 'button', 'aria-label': 'Show all sub-categories', onclick: function () { state.cat = 'All'; history.replaceState(null, '', location.pathname); draw(); } }, '×'))
          : null,
        h('span', { class: 'small cnt' }, 'Showing ' + Dash.pluralize(ordered.length, 'product', 'products'))));
    if (!ordered.length) card.appendChild(h('div', { class: 'empty' }, h('div', { class: 't' }, 'No products match'), h('div', { class: 'd' }, 'Try another category or clear the search.')));
    else grouped(ordered).forEach(function (g) {
      if (g.label) card.appendChild(h('div', { class: 'lgroup' }, h('h3', null, g.label), h('span', { class: 'cnt' }, String(g.items.length))));
      card.appendChild(h('div', { class: 'list' }, g.items.map(function (p) { return rowFor(p, byKey[p.key]); })));
    });
    app.appendChild(card);

    if (picked.length) app.appendChild(h('div', { style: 'height:56px', 'aria-hidden': 'true' }));
    app.appendChild(h('div', { class: 'msg' }, 'The NEW LAUNCH badge shows for 28 days after you tick "Mark as New Product Launch" in the side panel, then it disappears by itself. To compare products, tick them and click Compare selected.'));

    drawBar();
    if (typing) { var q = document.getElementById('q'); q.focus(); try { q.setSelectionRange(caret, caret); } catch (e) { /* ignore */ } }
  }

  async function refresh() {
    var data = await Dash.load();
    products = Dash.products(data);
    var have = products.map(function (p) { return p.key; });
    picked = picked.filter(function (k) { return have.indexOf(k) >= 0; }).slice(0, MAX_CMP); saveSel();     // a deleted product leaves the selection
    var pool = products.filter(function (p) { return Dash.inMain(p, state.main); });
    if (state.cat !== 'All' && state.cat !== 'New Launch' && !pool.some(function (p) { return p.category === state.cat; })) state.cat = 'All';
    if (state.cat === 'New Launch' && !pool.some(function (p) { return p.isNew; })) state.cat = 'All';
    draw();
  }

  refresh();
  Dash.watch(function (changes) {
    if (changes.snapshots || changes.settings) refresh();   // notes-only changes don't need a redraw
  });
})();
