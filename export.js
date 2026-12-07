/* Civil War – exports (website 1.0.4, 7 Dec 2026)
 * CWX.loadImage(url)       → Promise<{data:'data:image/…;base64,…', w, h, ok}>   never fails: a blocked picture becomes a placeholder
 * CWX.xlsxPictures(urls)   → Promise<[{bytes, ext, w, h, ok}]>                  pictures for Dash.xlsx (opts.images)
 * CWX.openBuilder(cfg)     → opens "Export PPT · build 1 slide" (Product detail, Compare PDP, Compare Description, Claim Matrix)
 * The slide layout (CWSlide) is the same code that drew the approved canvas previews, so the downloaded slide matches the preview.
 * PptxGenJS (pptxgen.bundle.js, MIT) is loaded only when a slide is downloaded.
 */
/* Civil War – 1-slide builder layout (shared by the live preview and the .pptx export)
 * CWSlide.detail(p, sel) / CWSlide.compare(list, sel) / CWSlide.pdp(list, sel) → { boxes: [...] } on a 13.333 × 7.5 in slide.
 * Box kinds: rect {x,y,w,h,fill,line,r} · text {x,y,w,h,t,size,bold,color,align,valign,caps,italic} · bullets {…,items} · img {x,y,w,h,ref}
 * Text is cut to what fits its box, so nothing can overflow or overlap in PowerPoint or in the preview.
 */
var CWSlide = (function () {
  'use strict';
  var W = 13.333, H = 7.5, M = 0.45, PLUM = '6E2B4B', INK = '231F24', MUTED = '6B6470', TINT = 'F7F0F4', LINE = 'E8DEE5';

  function clip(s, n) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    if (s.length <= n) return s;
    var c = s.slice(0, Math.max(1, n - 1)), sp = c.lastIndexOf(' ');
    return (sp > n * 0.6 ? c.slice(0, sp) : c).replace(/[\s,.;:–-]+$/, '') + '…';
  }
  function fit(t, w, h, size, lh, em) {
    var cpl = Math.max(4, Math.floor(w * 72 / (size * (em || 0.52)))), maxL = Math.max(1, Math.floor(h * 72 / (size * (lh || 1.22))));
    var words = String(t || '').replace(/\s+/g, ' ').trim().split(' '), lines = [], cur = '';
    for (var i = 0; i < words.length; i++) {
      var wd = words[i];
      if (!cur) cur = wd.length > cpl ? wd.slice(0, cpl) : wd;
      else if ((cur + ' ' + wd).length <= cpl) cur += ' ' + wd;
      else {
        lines.push(cur); cur = wd.length > cpl ? wd.slice(0, cpl) : wd;
        if (lines.length === maxL) { return clip(lines.join(' '), lines.join(' ').length - 1); }
      }
    }
    if (cur) lines.push(cur);
    return lines.slice(0, maxL).join(' ') + (lines.length > maxL ? '…' : '');
  }
  function linesNeeded(t, w, size) { return Math.max(1, Math.ceil(String(t || '').length / Math.max(6, Math.floor(w * 72 / (size * 0.52))))); }
  function hFor(lines, size, lh) { return lines * size * (lh || 1.22) / 72; }
  function T(b, o) { o.k = 'text'; b.push(o); }
  function caps1(t, w, size) {
    var u = String(t || '').toUpperCase().trim(), n = Math.max(3, Math.floor(w * 72 / (size * 0.7 + 1)));
    return u.length <= n ? u : u.slice(0, n - 1).trim() + '…';
  }
  function label(b, t, x, y, w) { T(b, { x: x, y: y, w: w, h: 0.2, t: caps1(t, w, 7.5), size: 7.5, bold: true, color: MUTED, caps: true }); }

  function grid(k, w, h, gap, cap) {
    var best = null;
    for (var c = 1; c <= k; c++) {
      var r = Math.ceil(k / c), s = Math.min((w - (c - 1) * gap) / c, (h - (r - 1) * gap - r * cap) / r);
      if (!best || s > best.s) best = { c: c, r: r, s: s };
    }
    return best;
  }
  function imgs(b, refs, x, y, w, h) {
    var g = grid(refs.length, w, h, 0.18, 0), used = g.c * g.s + (g.c - 1) * 0.18, x0 = x + (w - used) / 2;
    refs.forEach(function (ref, i) {
      var cx = x0 + (i % g.c) * (g.s + 0.18), cy = y + Math.floor(i / g.c) * (g.s + 0.18);
      b.push({ k: 'img', x: cx, y: cy, w: g.s, h: g.s, ref: ref });
    });
  }

  /* ---------- one product ---------- */
  function detail(p, sel) {
    var b = [], y = 0.4;
    if (sel.brandTitle) {
      T(b, { x: M, y: y, w: W - 2 * M, h: 0.26, t: caps1(p.brand, W - 2 * M, 11), size: 11, bold: true, color: PLUM, caps: true });
      var ts = p.title.length > 70 ? 20 : 24;
      T(b, { x: M, y: y + 0.28, w: W - 2 * M, h: 0.5, t: fit(p.title, W - 2 * M, 0.5, ts), size: ts, bold: true, color: INK });
      b.push({ k: 'rect', x: M, y: y + 0.9, w: 1.1, h: 0.05, fill: PLUM });
      y += 1.15;
    }
    var bottom = H - 0.4, bodyH = bottom - y;
    var specs = [
      ['Price', sel.price && p.price],
      ['Netto / ml', sel.np && (p.netto + (p.ppu && p.ppu !== '—' ? ' · ' + p.ppu : ''))],
      ['Skin / Finish', sel.sf && p.skinFinish]
    ].filter(function (s) { return s[1] && s[1] !== '—'; });
    var texts = [];
    if (sel.km) texts.push('km');
    if (sel.hc) texts.push('hc');
    if (sel.sc) texts.push('sc');
    if (sel.rtb) texts.push('rtb');
    if (sel.ki) texts.push('ki');
    if (sel.htu) texts.push('htu');
    var k = sel.images.length, right = specs.length || texts.length;
    var iw = k && right ? (k === 1 ? 5.2 : 6.6) : W - 2 * M;
    if (k) imgs(b, sel.images.map(function (i) { return i.ref; }), M, y, iw, bodyH);
    if (!right) return { boxes: b };
    var rx = k ? M + iw + 0.4 : M, rw = W - M - rx, ry = y;
    if (specs.length) {
      var cols = Math.min(specs.length, 3), cw = (rw - (cols - 1) * 0.14) / cols, rows = Math.ceil(specs.length / cols);
      specs.forEach(function (s, i) {
        var cx = rx + (i % cols) * (cw + 0.14), cy = ry + Math.floor(i / cols) * 0.72;
        b.push({ k: 'rect', x: cx, y: cy, w: cw, h: 0.6, fill: TINT, r: 0.08 });
        label(b, s[0], cx + 0.12, cy + 0.07, cw - 0.24);
        T(b, { x: cx + 0.12, y: cy + 0.27, w: cw - 0.24, h: 0.28, t: fit(s[1], cw - 0.24, 0.28, 12), size: 12, bold: true, color: INK });
      });
      ry += rows * 0.72 + 0.12;
    }
    var avail = bottom - ry;
    if (!texts.length || avail < 0.4) return { boxes: b };
    var gap = 0.12, need = {};
    if (sel.km) need.km = Math.min(1.35, 0.38 + hFor(linesNeeded(p.keyMessage || '—', rw - 0.28, 13.5), 13.5));
    var listMap = {
      hc: { title: 'Hero claims', items: (p.heroClaims || []).filter(Boolean) },
      sc: { title: 'Supporting claims', items: (p.supportingClaims || []).filter(Boolean) },
      rtb: { title: 'RTB', items: (p.rtb || []).filter(Boolean) },
      ki: { title: 'Key ingredients', items: (p.keyIngredients || []).filter(Boolean) },
      htu: { title: 'How to use', items: (p.howToUse || []).filter(Boolean) }
    };
    ['hc', 'sc', 'rtb', 'ki', 'htu'].forEach(function (key) {
      if (sel[key]) {
        var cnt = Math.max(1, listMap[key].items.length);
        need[key] = Math.min(1.6, 0.26 + cnt * 0.24);
      }
    });
    var total = texts.reduce(function (s, t) { return s + (need[t] || 0); }, 0) + gap * (texts.length - 1);
    var k2 = total > avail ? avail / total : 1;
    texts.forEach(function (t) {
      var h = need[t] * k2;
      if (t === 'km') {
        b.push({ k: 'rect', x: rx, y: ry, w: rw, h: h, fill: TINT, r: 0.1 });
        label(b, 'Key message', rx + 0.14, ry + 0.08, rw - 0.28);
        T(b, { x: rx + 0.14, y: ry + 0.29, w: rw - 0.28, h: h - 0.35, t: fit(p.keyMessage || '—', rw - 0.28, h - 0.35, 13.5), size: 13.5, bold: true, color: INK });
      } else {
        var info = listMap[t];
        label(b, info.title, rx, ry, rw);
        var lineH = 0.23 * Math.min(1, k2 + 0.12), fs = k2 < 0.75 ? 10.5 : 11.5;
        var fitN = Math.max(1, Math.floor((h - 0.23) / lineH));
        var items = info.items.length ? info.items.slice(0, fitN).map(function (c) { return clip(c, Math.floor((rw - 0.28) * 72 / (fs * 0.52))); }) : ['—'];
        b.push({ k: 'bullets', x: rx, y: ry + 0.23, w: rw, h: h - 0.23, size: fs, color: INK, items: items });
      }
      ry += h + gap;
    });
    return { boxes: b };
  }

  /* ---------- comparison table on one slide (Products across TOP as columns, Parameters down LEFT as rows) ----------
   * list: [{brand,title,price,netto,ppu,keyMessage,heroClaims[],rtb[],keyIngredients[],howToUse[],skinFinish,claims{group:text},ingredients{name:fn},images:[ref…]}]
   * sel: {title, cover, name, price, nettoPpu, keyMessage, heroClaims, rtb, keyIngredients, howToUse, skinFinish, bannerNo,
   *       claims, claimText, ingredients, pattern: [{h,t}], claimOrder, ingOrder} */
  function compare(list, sel) {
    var b = [], y = 0.35, n = list.length;
    if (!n) return { boxes: b };
    T(b, { x: M, y: y, w: W - 2 * M, h: 0.48, t: fit(sel.title || 'Competitor comparison', W - 2 * M, 0.48, 21), size: 21, bold: true, color: INK });
    T(b, { x: M, y: y + 0.5, w: W - 2 * M, h: 0.22, t: n + ' products · ' + clip(list.map(function (p) { return p.brand; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(', '), 140), size: 9.5, color: MUTED });
    y += 0.88;
    var lw = 1.35, cw = (W - 2 * M - lw) / n, avail = H - 0.35 - y;
    function union(key) { var g = []; list.forEach(function (p) { Object.keys(p[key] || {}).forEach(function (k) { if (g.indexOf(k) < 0) g.push(k); }); }); return g; }
    function ordered(key, order) {
      var u = union(key); if (!order) return u;
      return order.filter(function (k) { return u.indexOf(k) >= 0; });
    }
    var groups = sel.claims ? ordered('claims', sel.claimOrder).slice(0, 15) : [], ingr = sel.ingredients ? ordered('ingredients', sel.ingOrder).slice(0, 12) : [];

    // Competitor Pattern: horizontal 3-column summary callout box at the bottom of the slide
    var pat = (sel.pattern || []).filter(function (x) { return x && (x.h || x.t); }).slice(0, 3), patH = 0;
    if (pat.length) {
      patH = 0.92;
      avail -= patH + 0.12;
    }

    var img = Math.min(cw - 0.14, 1.55), rows = [];
    if (sel.cover) rows.push({ id: 'cover', h: img + 0.1, min: 0.48, img: true });
    if (sel.name) rows.push({ id: 'name', h: 0.58, min: 0.44 });
    if (sel.price) rows.push({ id: 'price', h: 0.34, min: 0.28 });
    if (sel.nettoPpu) rows.push({ id: 'np', h: 0.46, min: 0.42 });
    if (sel.keyMessage) rows.push({ id: 'km', h: 0.82, min: 0.44 });
    if (sel.heroClaims) rows.push({ id: 'hc', h: 0.82, min: 0.44 });
    if (sel.supportingClaims) rows.push({ id: 'sc', h: 0.78, min: 0.42 });
    if (sel.rtb) rows.push({ id: 'rtb', h: 0.82, min: 0.44 });
    if (sel.keyIngredients) rows.push({ id: 'ki', h: 0.68, min: 0.40 });
    if (sel.howToUse) rows.push({ id: 'htu', h: 0.72, min: 0.40 });
    if (sel.skinFinish) rows.push({ id: 'sf', h: 0.44, min: 0.34 });
    if (sel.bannerNo) rows.push({ id: 'banner', h: img + 0.1, min: 0.48, img: true });

    function matrix(src, labelTxt, keys, h, min) {
      if (!keys.length) return;
      rows.push({ id: 'hdr', t: labelTxt, h: 0.24, min: 0.22, src: src });
      keys.forEach(function (g) { rows.push({ id: 'cl', src: src, g: g, h: h, min: min }); });
    }
    matrix('claims', 'Claim matrix', groups, sel.claimText ? 0.42 : 0.28, sel.claimText ? 0.32 : 0.22);
    matrix('ingredients', 'Ingredients & Formula', ingr, 0.28, 0.22);

    function total() { return rows.reduce(function (s, r) { return s + r.h; }, 0); }
    function squeeze(filter) {
      var over = total() - avail; if (over <= 0) return;
      var room = rows.filter(filter).reduce(function (s, r) { return s + (r.h - r.min); }, 0); if (room <= 0) return;
      var k = Math.min(1, over / room);
      rows.forEach(function (r) { if (filter(r)) r.h -= (r.h - r.min) * k; });
    }
    squeeze(function (r) { return r.img; });
    squeeze(function (r) { return !r.img; });
    var dropped = 0;
    while (total() > avail + 0.001) {
      var last = -1; rows.forEach(function (r, i) { if (r.id === 'cl') last = i; });
      if (last < 0) break;
      rows.splice(last, 1); dropped++;
      if (rows[last - 1] && rows[last - 1].id === 'hdr' && (!rows[last] || rows[last].id !== 'cl')) rows.splice(last - 1, 1);
    }

    var fs = n > 7 ? 8.0 : n > 5 ? 9.0 : 10.0;
    var LAB = {
      cover: 'Cover',
      name: 'Product',
      price: 'Price',
      np: 'Netto · per ml/g',
      km: 'Key message',
      hc: 'Hero claims',
      sc: 'Supporting claims',
      rtb: 'RTB',
      ki: 'Key ingredients',
      htu: 'How to use',
      sf: 'Skin / Finish',
      banner: 'Banner'
    };
    var x0 = M + lw;
    function joinArr(arr) { return Array.isArray(arr) && arr.length ? arr.join(' · ') : ''; }

    rows.forEach(function (r, ri) {
      if (r.id === 'hdr') {
        T(b, { x: M, y: y + r.h - 0.19, w: W - 2 * M, h: 0.18, t: caps1(r.t, W - 2 * M, 7.5), size: 7.5, bold: true, color: PLUM, caps: true });
        y += r.h;
        return;
      }
      b.push({ k: 'rect', x: M, y: y + r.h - 0.01, w: W - 2 * M, h: 0.01, fill: LINE });
      if (r.id === 'cl') {
        b.push({ k: 'rect', x: M, y: y, w: W - 2 * M, h: r.h - 0.01, fill: ri % 2 ? 'FFFFFF' : 'FBF7FA' });
        T(b, { x: M + 0.05, y: y + (r.h - 0.2) / 2 + 0.01, w: lw - 0.1, h: 0.2, t: clip(r.g, 19), size: 8.2, bold: true, color: INK });
      } else {
        T(b, { x: M, y: y + (r.img ? 0.05 : 0.06), w: lw - 0.1, h: 0.2, t: caps1(LAB[r.id], lw - 0.1, 7.2), size: 7.2, bold: true, color: MUTED, caps: true });
      }
      list.forEach(function (p, i) {
        var cx = x0 + i * cw + 0.07, w = cw - 0.14;
        if (r.img) {
          var s = Math.min(w, r.h - 0.1), ref = r.id === 'cover' ? p.images[0] : p.images[sel.bannerNo - 1];
          if (ref == null) b.push({ k: 'rect', x: cx + (w - s) / 2, y: y + 0.05, w: s, h: s, fill: 'FBF7FA', r: 0.06 });
          else b.push({ k: 'img', x: cx + (w - s) / 2, y: y + 0.05, w: s, h: s, ref: ref });
        } else if (r.id === 'name') {
          T(b, { x: cx, y: y + 0.04, w: w, h: 0.17, t: caps1(p.brand, w, 7.2), size: 7.2, bold: true, color: PLUM, caps: true });
          T(b, { x: cx, y: y + 0.21, w: w, h: r.h - 0.23, t: fit(p.title, w, r.h - 0.23, fs), size: fs, bold: true, color: INK });
        } else if (r.id === 'price') {
          T(b, { x: cx, y: y + 0.06, w: w, h: r.h - 0.09, t: p.price || '—', size: fs + 0.5, bold: true, color: INK });
        } else if (r.id === 'np') {
          T(b, { x: cx, y: y + 0.04, w: w, h: 0.19, t: p.netto || '—', size: fs - 0.5, color: INK });
          T(b, { x: cx, y: y + 0.22, w: w, h: 0.21, t: p.ppu || '—', size: fs - 0.5, bold: true, color: PLUM });
        } else if (r.id === 'km') {
          T(b, { x: cx, y: y + 0.05, w: w, h: r.h - 0.09, t: fit(p.keyMessage || '—', w, r.h - 0.09, fs - 0.5), size: fs - 0.5, color: INK });
        } else if (r.id === 'hc') {
          var hcTxt = joinArr(p.heroClaims);
          T(b, { x: cx, y: y + 0.05, w: w, h: r.h - 0.09, t: fit(hcTxt || '—', w, r.h - 0.09, fs - 0.7), size: fs - 0.7, color: INK });
        } else if (r.id === 'sc') {
          var scTxt = joinArr(p.supportingClaims);
          T(b, { x: cx, y: y + 0.05, w: w, h: r.h - 0.09, t: fit(scTxt || '—', w, r.h - 0.09, fs - 0.7), size: fs - 0.7, color: INK });
        } else if (r.id === 'rtb') {
          var rtbTxt = joinArr(p.rtb);
          T(b, { x: cx, y: y + 0.05, w: w, h: r.h - 0.09, t: fit(rtbTxt || '—', w, r.h - 0.09, fs - 0.7), size: fs - 0.7, color: INK });
        } else if (r.id === 'ki') {
          var kiTxt = joinArr(p.keyIngredients);
          T(b, { x: cx, y: y + 0.05, w: w, h: r.h - 0.09, t: fit(kiTxt || '—', w, r.h - 0.09, fs - 0.7), size: fs - 0.7, color: INK });
        } else if (r.id === 'htu') {
          var htuTxt = joinArr(p.howToUse);
          T(b, { x: cx, y: y + 0.05, w: w, h: r.h - 0.09, t: fit(htuTxt || '—', w, r.h - 0.09, fs - 0.7), size: fs - 0.7, color: INK });
        } else if (r.id === 'sf') {
          T(b, { x: cx, y: y + 0.06, w: w, h: r.h - 0.09, t: fit(p.skinFinish || '—', w, r.h - 0.09, fs - 0.5), size: fs - 0.5, color: INK });
        } else if (r.id === 'cl') {
          var has = p[r.src] && p[r.src][r.g], words = r.src === 'claims' && sel.claimText && typeof has === 'string' && has;
          if (words) T(b, { x: cx, y: y + 0.04, w: w, h: r.h - 0.07, t: '✓ ' + fit(words, w - 0.15, r.h - 0.07, 8.2), size: 8.2, bold: true, color: PLUM, align: 'center' });
          else T(b, { x: cx, y: y + (r.h - 0.2) / 2 + 0.01, w: w, h: 0.2, t: has ? '✓' : '–', size: 10.5, bold: !!has, color: has ? PLUM : 'C9BEC6', align: 'center' });
        }
      });
      y += r.h;
    });

    if (pat.length) {
      var py = Math.max(y + 0.1, H - 0.35 - patH);
      b.push({ k: 'rect', x: M, y: py, w: W - 2 * M, h: patH, fill: TINT, r: 0.08 });
      b.push({ k: 'rect', x: M + 0.12, y: py + 0.12, w: 0.92, h: 0.22, fill: PLUM, r: 0.05 });
      T(b, { x: M + 0.12, y: py + 0.15, w: 0.92, h: 0.18, t: '✨ AI PATTERN', size: 7.2, bold: true, color: 'FFFFFF', align: 'center' });
      var px0 = M + 1.16, pwTotal = W - 2 * M - 1.28, colW = pwTotal / pat.length;
      pat.forEach(function (item, idx) {
        var cx = px0 + idx * colW;
        var headTxt = String(item.h || '').replace(/:$/, '');
        T(b, { x: cx, y: py + 0.1, w: colW - 0.14, h: 0.18, t: fit(headTxt, colW - 0.14, 0.18, 8.2), size: 8.2, bold: true, color: PLUM });
        T(b, { x: cx, y: py + 0.28, w: colW - 0.14, h: patH - 0.36, t: fit(item.t, colW - 0.14, patH - 0.36, 8.0, 1.18), size: 8.0, color: INK, lh: 1.18 });
      });
    }
    return { boxes: b, dropped: dropped };
  }

  /* ---------- visual PDP comparison: Products on the LEFT as rows, banners side by side ---------- */
  function pdp(list, sel) {
    var b = [];
    var rows = list.map(function (p, i) {
      var nums = sel.perProduct ? (sel.perProduct[i] || []) : (sel.slides || []);
      return { p: p, refs: nums.map(function (n) { return p.images[n - 1] == null ? null : p.images[n - 1]; }) };
    }).filter(function (r) { return r.refs.length; });
    var n = rows.length;
    if (!n) return { boxes: b };
    var k = Math.max.apply(null, rows.map(function (r) { return r.refs.length; }));
    T(b, { x: M, y: 0.35, w: W - 2 * M, h: 0.5, t: fit(sel.title || 'Visual PDP comparison', W - 2 * M, 0.5, 22), size: 22, bold: true, color: INK });
    T(b, { x: M, y: 0.87, w: W - 2 * M, h: 0.24, t: n + (n === 1 ? ' product · ' : ' products · ') + clip(rows.map(function (r) { return r.p.brand; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(', '), 140), size: 10, color: MUTED });
    var top = 1.3, avail = H - 0.35 - top, aw = W - 2 * M, g = 0.14, lab = sel.label || sel.price;
    var lwA = lab ? 2.05 : 0, sA = Math.min((aw - lwA - (k - 1) * g) / k, (avail - (n - 1) * g) / n);
    function prodLabel(p, x, y, w, h, fs) {
      var yy = y;
      if (sel.label) {
        T(b, { x: x, y: yy, w: w, h: 0.18, t: caps1(p.brand, w, 7.5), size: 7.5, bold: true, color: PLUM, caps: true }); yy += 0.19;
        var th = Math.max(0.2, h - (sel.price ? 0.47 : 0.21));
        T(b, { x: x, y: yy, w: w, h: th, t: fit(p.title, w, th, fs), size: fs, bold: true, color: INK }); yy += th + 0.02;
      }
      if (sel.price) T(b, { x: x, y: yy, w: w, h: 0.22, t: p.price || '—', size: fs, bold: true, color: PLUM });
    }
    function tile(ref, x, y, size) {
      if (ref == null) b.push({ k: 'rect', x: x, y: y, w: size, h: size, fill: 'FBF7FA', r: 0.06 });
      else b.push({ k: 'img', x: x, y: y, w: size, h: size, ref: ref });
    }
    var s = Math.max(0.45, sA), used = lwA + k * s + (k - 1) * g, x0 = M + Math.max(0, (aw - used) / 2);
    rows.forEach(function (r, i) {
      var y = top + i * (s + g);
      if (lab) prodLabel(r.p, x0, y + 0.04, lwA - 0.15, Math.min(s, 1.25), s < 0.9 ? 8.5 : 10);
      r.refs.forEach(function (ref, j) { tile(ref, x0 + lwA + j * (s + g), y, s); });
    });
    return { boxes: b };
  }

  function toPptx(pres, slide, boxes, images) {
    boxes.forEach(function (o) {
      if (o.k === 'rect') slide.addShape(o.r ? pres.ShapeType.roundRect : pres.ShapeType.rect, { x: o.x, y: o.y, w: o.w, h: o.h, fill: { color: o.fill }, line: { color: o.fill, width: 0 }, rectRadius: o.r || 0 });
      else if (o.k === 'text') slide.addText(o.t, { x: o.x, y: o.y, w: o.w, h: o.h, fontFace: 'Arial', fontSize: o.size, bold: !!o.bold, italic: !!o.italic, color: o.color, align: o.align || 'left', valign: 'top', margin: 0, charSpacing: o.caps ? 1 : 0, wrap: !o.caps, lineSpacingMultiple: o.lh || 1.05 });
      else if (o.k === 'bullets') slide.addText(o.items.map(function (t) { return { text: t, options: { bullet: { code: '25CF' }, breakLine: true } }; }), { x: o.x, y: o.y, w: o.w, h: o.h, fontFace: 'Arial', fontSize: o.size, color: o.color, valign: 'top', margin: 0, paraSpaceAfter: 3 });
      else if (o.k === 'img') {
        var im = images(o.ref);
        slide.addShape(pres.ShapeType.roundRect, { x: o.x, y: o.y, w: o.w, h: o.h, fill: { color: TINT }, line: { color: LINE, width: 0.75 }, rectRadius: 0.06 });
        var pad = 0.04, bw = o.w - 2 * pad, r = im.w / im.h, iw = bw, ih = bw / r;
        if (ih > bw) { ih = bw; iw = bw * r; }
        slide.addImage({ data: im.data.replace(/^data:/, ''), x: o.x + pad + (bw - iw) / 2, y: o.y + pad + (bw - ih) / 2, w: iw, h: ih });
      }
    });
  }
  return { W: W, H: H, detail: detail, compare: compare, pdp: pdp, toPptx: toPptx, clip: clip };
})();

(function () {
  'use strict';
  var h = Dash.h;

  var cache = {};
  function placeholder(label) {
    var c = document.createElement('canvas'); c.width = 600; c.height = 600;
    var g = c.getContext('2d');
    g.fillStyle = '#F3ECF0'; g.fillRect(0, 0, 600, 600);
    g.strokeStyle = '#D9C6D1'; g.lineWidth = 6; g.setLineDash([18, 12]); g.strokeRect(24, 24, 552, 552); g.setLineDash([]);
    g.fillStyle = '#B79AAB'; g.beginPath(); g.arc(300, 250, 70, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#6E2B4B'; g.font = '700 34px sans-serif'; g.textAlign = 'center'; g.fillText('Image unavailable', 300, 380);
    g.fillStyle = '#6B6470'; g.font = '500 24px sans-serif'; g.fillText(String(label || 'Blocked by the image host').slice(0, 34), 300, 424);
    return { data: c.toDataURL('image/png'), w: 600, h: 600, ok: false };
  }
  function toJpeg(img) {
    var w = img.naturalWidth || img.width, hh = img.naturalHeight || img.height, max = 1400;
    if (Math.max(w, hh) > max) { var k = max / Math.max(w, hh); w = Math.round(w * k); hh = Math.round(hh * k); }
    var c = document.createElement('canvas'); c.width = w; c.height = hh;
    var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, hh); g.drawImage(img, 0, 0, w, hh);
    return { data: c.toDataURL('image/jpeg', 0.88), w: w, h: hh, ok: true };
  }
  function imgEl(src, cors) {
    return new Promise(function (res, rej) {
      var im = new Image(); if (cors) im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer';
      var t = setTimeout(function () { rej(new Error('timeout')); }, 10000);
      im.onload = function () { clearTimeout(t); res(im); }; im.onerror = function () { clearTimeout(t); rej(new Error('load')); };
      im.src = src;
    });
  }
  function viaFetch(url) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null, t = setTimeout(function () { if (ctl) ctl.abort(); }, 10000);
    return fetch(url, { mode: 'cors', referrerPolicy: 'no-referrer', signal: ctl ? ctl.signal : undefined }).then(function (r) {
      clearTimeout(t); if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob();
    }).then(function (b) {
      var u = URL.createObjectURL(b);
      return imgEl(u, false).then(function (im) { var x = toJpeg(im); URL.revokeObjectURL(u); return x; }, function (e) { URL.revokeObjectURL(u); throw e; });
    });
  }
  function loadImage(url, label) {
    if (!url) return Promise.resolve(placeholder(label));
    if (cache[url]) return cache[url];
    var p = (/^data:/.test(url) ? imgEl(url, false).then(toJpeg) : viaFetch(url).catch(function () { return imgEl(url, true).then(toJpeg); }))
      .catch(function () { return placeholder(label); });
    cache[url] = p;
    return p;
  }
  function b64bytes(b64) { var s = atob(b64), out = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; }
  async function xlsxPictures(urls, onStep) {
    var out = new Array(urls.length), next = 0, done = 0;
    async function worker() {
      while (next < urls.length) {
        var i = next++, im = await loadImage(urls[i], 'Shopee image'), m = /^data:image\/(png|jpeg);base64,(.*)$/.exec(im.data);
        out[i] = m ? { bytes: b64bytes(m[2]), ext: m[1], w: im.w, h: im.h, ok: im.ok } : null;
        done++; if (onStep) onStep(done, urls.length);
      }
    }
    await Promise.all([1, 2, 3, 4, 5, 6].map(worker));
    return out;
  }

  var libP = null;
  function pptxLib() {
    if (window.PptxGenJS) return Promise.resolve(window.PptxGenJS);
    if (!libP) libP = new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = 'pptxgen.bundle.js';
      s.onload = function () { window.PptxGenJS ? res(window.PptxGenJS) : rej(new Error('PowerPoint library did not start')); };
      s.onerror = function () { libP = null; rej(new Error('Could not load pptxgen.bundle.js. Check that it was uploaded with the website files.')); };
      document.head.appendChild(s);
    });
    return libP;
  }

  var open = null;
  function clip(s, n) { return CWSlide.clip(s, n); }
  function short(label) { return String(label).replace(/^Slide /, '').replace(/^Desc /, 'D'); }

  function openBuilder(cfg) {
    if (open) open.close();
    var P = cfg.products.filter(function (p) { return p; });
    if (!P.length) return;
    var m = cfg.matrix || {}, tab = cfg.kind === 'detail' ? 'detail' : cfg.tab === 'pdp' ? 'pdp' : 'table';
    var keys = P.map(function (p) { return p.key; }), maxImg = Math.max.apply(null, P.map(function (p) { return p.images.length; }).concat([1]));
    var S = {
      d: tab === 'detail' ? { imgs: [0, 1].filter(function (i) { return i < P[0].images.length; }), cover: true, name: true, price: true, np: true,
        km: !!P[0].keyMessage, hc: !!P[0].heroClaims.length, sc: false, rtb: false, ki: false, htu: false, sf: false } : null,
      prods: keys.slice(),
      v: { mode: 'same', slides: [1, 3, 5].filter(function (n) { return n <= maxImg; }), per: {}, title: 'Visual PDP comparison', label: true, price: false },
      c: cfg.tab === 'claim'
        ? { title: m.formula ? 'Ingredients & formula' : 'Claim matrix', cover: true, name: true, price: false, np: false, km: false, hc: false, rtb: false, ki: false, htu: false, sf: false, banner: 0, claims: !m.formula && !!m.claimsReady, words: false, ingr: !!m.formula, pattern: !!(m.pattern && m.pattern.length) }
        : { title: 'Competitor comparison', cover: true, name: true, price: true, np: true, km: true, hc: false, sc: false, rtb: false, ki: false, htu: false, sf: false, banner: 0, claims: false, words: false, ingr: false, pattern: false },
      fold: { prods: false, imgs: true, specs: true, texts: true, rows: true, matrix: true, pdpMode: true, pdpLabels: true },
      busy: false
    };
    P.forEach(function (p) { S.v.per[p.key] = p.images.length ? [1] : []; });
    var last = document.activeElement;

    function list() { return P.filter(function (p) { return S.prods.indexOf(p.key) >= 0; }); }
    function layout() {
      if (tab === 'detail') {
        var p = P[0], d = S.d;
        var chosenImgs = d.cover ? d.imgs.map(function (i) { return { ref: p.images[i].url }; }) : [];
        return CWSlide.detail({ brand: p.brand, title: p.title, category: p.category, netto: p.netto, price: p.price, ppu: p.ppu, shop: p.shop,
            keyMessage: p.keyMessage, heroClaims: p.heroClaims || [], supportingClaims: p.supportingClaims || [], rtb: p.rtb || [], keyIngredients: p.keyIngredients || [], howToUse: p.howToUse || [], skinFinish: p.skinFinish || '' },
          { images: chosenImgs, brandTitle: d.name, price: d.price, np: d.np, km: d.km, hc: d.hc, sc: d.sc, rtb: d.rtb, ki: d.ki, htu: d.htu, sf: d.sf });
      }
      var L = list().map(function (p) {
        return { brand: p.brand, title: p.title, price: p.price, netto: p.netto, ppu: p.ppu, keyMessage: p.keyMessage,
          heroClaims: p.heroClaims || [], supportingClaims: p.supportingClaims || [], rtb: p.rtb || [], keyIngredients: p.keyIngredients || [], howToUse: p.howToUse || [], skinFinish: p.skinFinish || '',
          claims: p.claims, ingredients: p.ingredients, images: p.images.map(function (x) { return x.url; }) };
      });
      if (tab === 'pdp') {
        var v = S.v, per = v.mode === 'per';
        return CWSlide.pdp(L, { title: v.title, label: v.label, price: v.price, slides: per ? null : v.slides, perProduct: per ? list().map(function (p) { return v.per[p.key] || []; }) : null });
      }
      var c = S.c;
      return CWSlide.compare(L, { title: c.title, cover: c.cover, name: c.name, price: c.price, nettoPpu: c.np, keyMessage: c.km,
        heroClaims: c.hc, supportingClaims: c.sc, rtb: c.rtb, keyIngredients: c.ki, howToUse: c.htu, skinFinish: c.sf, bannerNo: c.banner,
        claims: c.claims, claimText: c.words, claimOrder: m.claimOrder, ingredients: c.ingr, ingOrder: m.ingOrder, pattern: c.pattern ? m.pattern : null });
    }

    // ----- compact accordion & 2-column mini-checkbox helpers -----
    function accSec(key, title, countTxt, body, extraCls) {
      var isOpen = !!S.fold[key];
      var hdr = h('button', { type: 'button', class: 'xp-acc-hd', 'aria-expanded': String(isOpen), onclick: function () { S.fold[key] = !S.fold[key]; paint(); } },
        h('span', { class: 'xp-acc-t' }, h('b', null, title), countTxt ? h('em', null, countTxt) : null),
        h('span', { class: 'xp-acc-arr', 'aria-hidden': 'true' }, isOpen ? '▴' : '▾'));
      return h('section', { class: 'xp-acc' + (isOpen ? ' open' : '') + (extraCls ? ' ' + extraCls : '') }, hdr, isOpen ? h('div', { class: 'xp-acc-bd' }, body) : null);
    }
    function chkItem(label, on, onToggle, disabledNote) {
      var cb = h('input', { type: 'checkbox', disabled: !!disabledNote });
      cb.checked = !!on;
      if (!disabledNote) {
        cb.addEventListener('change', function () { onToggle(cb.checked); });
      }
      return h('label', { class: 'xp-chk' + (disabledNote ? ' off' : ''), title: disabledNote || label },
        cb, h('span', null, label));
    }
    function toggleChk(obj, k, label, disabledNote) {
      return chkItem(label, obj[k], function (val) {
        obj[k] = val;
        if (k === 'words' && obj.words) obj.claims = true;
        if (k === 'claims' && !obj.claims) obj.words = false;
        paint();
      }, disabledNote);
    }
    function grid(cls, kids) { return h('div', { class: cls }, kids); }
    function thumb(url, cls, label, on, badge, order, pick) {
      return h('button', { type: 'button', class: cls, 'aria-pressed': String(on), 'aria-label': label, title: label, onclick: pick },
        Dash.img(url, ''), h('span', { class: 'xp-n' }, badge), on && order ? h('span', { class: 'xp-o' }, order) : null);
    }
    function titleBox(val, set) {
      var i = h('input', { class: 'xp-in', type: 'text', id: 'xp-title', 'aria-label': 'Slide title', maxlength: '120' }); i.value = val;
      i.addEventListener('input', function () { set(i.value); paintStage(); });
      return h('div', { class: 'xp-tsec' }, h('label', { class: 'xp-tlbl', for: 'xp-title' }, 'Slide title'), i);
    }
    function textBlock(key, label, rows) {
      var d = S.d, cb = h('input', { type: 'checkbox' }); cb.checked = !!d[key];
      cb.addEventListener('change', function () { d[key] = cb.checked; paint(); });
      var ta = null;
      if (d[key]) {
        ta = h('textarea', { class: 'xp-ta', rows: String(rows), 'aria-label': 'Edit ' + label }); ta.value = d[key + 'Text'];
        ta.addEventListener('input', function () { d[key + 'Text'] = ta.value; paintStage(); });
      }
      return h('div', { class: 'xp-tb' }, h('label', null, cb, label), ta);
    }
    function prodAcc() {
      var tools = h('div', { class: 'xp-qlinks' },
        h('button', { type: 'button', onclick: function () { S.prods = keys.slice(); paint(); } }, 'All'),
        h('button', { type: 'button', onclick: function () { S.prods = [keys[0]]; paint(); } }, 'First only'));
      var listEl = h('div', { class: 'xp-plist' }, P.map(function (p) {
        var on = S.prods.indexOf(p.key) >= 0;
        return chkItem(p.brand + ' · ' + p.title, on, function (val) {
          var a = S.prods, j = a.indexOf(p.key);
          if (!val) { if (a.length > 1 && j >= 0) a.splice(j, 1); }
          else if (j < 0) a.push(p.key);
          a.sort(function (x, y) { return keys.indexOf(x) - keys.indexOf(y); });
          paint();
        });
      }));
      return accSec('prods', 'Products', '(' + S.prods.length + '/' + P.length + ')', [tools, listEl]);
    }

    function pickDetail() {
      var p = P[0], d = S.d;
      var colFields = [
        ['cover', 'Cover image'], ['name', 'Brand & title'],
        ['price', 'Price'], ['np', 'Netto / ml'],
        ['km', 'Key message'], ['hc', 'Hero claims'],
        ['sc', 'Supporting claims'], ['rtb', 'RTB'], ['ki', 'Key ingredients'],
        ['htu', 'How to use'], ['sf', 'Skin / Finish']
      ];
      var colOn = colFields.filter(function (x) { return d[x[0]]; }).length;
      var qLinks = h('div', { class: 'xp-qlinks' },
        h('button', { type: 'button', onclick: function () { colFields.forEach(function (x) { d[x[0]] = true; }); if (!d.imgs.length && p.images.length) d.imgs = [0]; paint(); } }, 'All'),
        h('button', { type: 'button', onclick: function () { colFields.forEach(function (x) { d[x[0]] = false; }); paint(); } }, 'None'));
      return [
        accSec('imgs', 'PDP images', '(' + (d.cover ? d.imgs.length : 0) + '/' + p.images.length + ')', [
          grid('xp-thumbs', p.images.map(function (im, i) {
            var j = d.imgs.indexOf(i);
            return thumb(im.url, 'xp-th', im.label, d.cover && j >= 0, short(im.label), String(j + 1), function () {
              d.cover = true;
              if (j >= 0) d.imgs.splice(j, 1); else d.imgs.push(i);
              if (!d.imgs.length) d.cover = false;
              paint();
            });
          })),
          h('span', { class: 'xp-hint' }, 'Corner badge = order on slide.')]),
        accSec('specs', 'Content', '(' + colOn + '/' + colFields.length + ')', [
          qLinks,
          grid('xp-g2', colFields.map(function (x) {
            return chkItem(x[1], d[x[0]], function (val) {
              d[x[0]] = val;
              if (x[0] === 'cover' && val && !d.imgs.length && p.images.length) d.imgs = [0];
              paint();
            });
          }))
        ])
      ];
    }
    function typeOf(n) {
      var lp = list();
      for (var i = 0; i < lp.length; i++) { var t = lp[i].types && lp[i].types[n - 1]; if (t) return t; }
      return '';
    }
    function pickPdp() {
      var v = S.v, per = v.mode === 'per', lp = list();
      function modeBtn(k, label) { return h('button', { type: 'button', 'aria-pressed': String(v.mode === k), onclick: function () { v.mode = k; paint(); } }, label); }
      var imgBody = [h('div', { class: 'xp-seg', role: 'group', 'aria-label': 'How to pick images' }, modeBtn('same', 'Same slide for all'), modeBtn('per', 'Pick per product'))];
      var imgCount = '';
      if (!per) {
        imgCount = '(' + v.slides.length + ' picked)';
        var tiles = [];
        for (var n = 1; n <= maxImg; n++) (function (n) {
          var j = v.slides.indexOf(n), t = typeOf(n), lab = (P[0].images[n - 1] ? P[0].images[n - 1].label : 'Slide ' + n) + (t ? ' · ' + t : '');
          tiles.push(h('button', { type: 'button', class: 'xp-vs', 'aria-pressed': String(j >= 0), title: lab, onclick: function () { if (j >= 0) v.slides.splice(j, 1); else v.slides.push(n); paint(); } },
            h('span', { class: 'sw' }, lp.slice(0, 4).map(function (p) { return h('i', null, p.images[n - 1] ? Dash.img(p.images[n - 1].url, '') : null); })),
            h('span', { class: 'vt' }, lab), j >= 0 ? h('span', { class: 'xp-o' }, String(j + 1)) : null));
        })(n);
        imgBody.push(grid('xp-vgrid', tiles));
      } else {
        var total = 0;
        imgBody.push(h('div', { class: 'xp-stack' }, lp.map(function (p) {
          var picks = v.per[p.key] || (v.per[p.key] = []); total += picks.length;
          return h('div', { class: 'xp-prow' }, h('div', { class: 'hd' }, h('b', null, p.brand + ' · ' + p.title), h('span', null, picks.length + ' picked')),
            grid('xp-thumbs', p.images.map(function (im, i) {
              var num = i + 1, on = picks.indexOf(num) >= 0;
              return thumb(im.url, 'xp-th sm', p.brand + ' ' + im.label, on, short(im.label), '', function () {
                var j = picks.indexOf(num); if (j >= 0) picks.splice(j, 1); else { picks.push(num); picks.sort(function (a, b) { return a - b; }); } paint();
              });
            })));
        })));
        imgCount = '(' + total + ' total)';
      }
      var labOn = (v.label ? 1 : 0) + (v.price ? 1 : 0);
      return [
        titleBox(v.title, function (t) { v.title = t; }),
        prodAcc(),
        accSec('pdpMode', 'PDP images', imgCount, imgBody),
        accSec('pdpLabels', 'Labels', '(' + labOn + '/2)', grid('xp-g2', [toggleChk(v, 'label', 'Brand & title'), toggleChk(v, 'price', 'Price')]))
      ];
    }
    function pickTable() {
      var c = S.c, noClaims = m.claimsReady ? '' : (m.claimNote || 'Open Claim Matrix tab & run ✨ Analyze Claims Matrix first.');
      var noPattern = m.pattern && m.pattern.length ? '' : (noClaims || 'No Competitor Pattern generated yet.');
      var rowFields = [
        ['cover', 'Cover image'], ['name', 'Brand & title'],
        ['price', 'Price'], ['np', 'Netto / ml'],
        ['km', 'Key message'], ['hc', 'Hero claims'],
        ['sc', 'Supporting claims'], ['rtb', 'RTB'], ['ki', 'Key ingredients'],
        ['htu', 'How to use'], ['sf', 'Skin / Finish']
      ];
      var rowOn = rowFields.filter(function (x) { return c[x[0]]; }).length;
      var qLinks = h('div', { class: 'xp-qlinks' },
        h('button', { type: 'button', onclick: function () { rowFields.forEach(function (x) { c[x[0]] = true; }); paint(); } }, 'All'),
        h('button', { type: 'button', onclick: function () { rowFields.forEach(function (x) { c[x[0]] = false; }); paint(); } }, 'None'));

      var bans = [h('button', { type: 'button', class: 'xp-pill', 'aria-pressed': String(c.banner === 0), onclick: function () { c.banner = 0; paint(); } }, 'Off')];
      for (var n = 2; n <= Math.min(8, maxImg); n++) (function (n) { bans.push(h('button', { type: 'button', class: 'xp-pill', 'aria-pressed': String(c.banner === n), title: 'Slide ' + n, onclick: function () { c.banner = n; paint(); } }, String(n))); })(n);
      var bannerRow = h('div', { class: 'xp-subrow' }, h('span', { class: 'xp-sublbl' }, 'Extra banner slide'), grid('xp-g6', bans));

      var matOn = (c.claims ? 1 : 0) + (c.ingr ? 1 : 0) + (c.pattern ? 1 : 0);
      var matBody = [
        grid('xp-g2', [
          toggleChk(c, 'claims', 'Claim matrix', noClaims),
          toggleChk(c, 'ingr', 'Ingredients & Formula'),
          toggleChk(c, 'pattern', 'Competitor Pattern', noPattern),
          toggleChk(c, 'words', 'Claim wording', noClaims)
        ]),
        noClaims ? h('span', { class: 'xp-hint' }, noClaims) : null
      ];

      return [
        titleBox(c.title, function (t) { c.title = t; }),
        prodAcc(),
        accSec('rows', 'Columns', '(' + rowOn + '/' + rowFields.length + ')', [
          qLinks,
          grid('xp-g2', rowFields.map(function (x) { return toggleChk(c, x[0], x[1]); })),
          bannerRow
        ]),
        accSec('matrix', 'Matrix & AI', '(' + matOn + '/3)', matBody)
      ];
    }

    var stage = h('div', { class: 'xp-stage', 'aria-label': 'Slide preview' }), est = h('div', { class: 'xp-est', role: 'status' });
    var pick = h('div', { class: 'xp-pick' }), go = h('button', { type: 'button', class: 'btn primary' }, 'Download 1-Slide .pptx');
    var cancelBtn = h('button', { type: 'button', class: 'btn', onclick: function () { if (!S.busy) close(); } }, 'Cancel');
    var sub = h('span', { class: 'xp-sub' });
    function paintStage() {
      var L = layout(), k = (stage.clientWidth || 800) / CWSlide.W, pics = 0;
      stage.textContent = '';
      function px(v) { return (v * k).toFixed(1) + 'px'; }
      L.boxes.forEach(function (o) {
        var pos = 'left:' + px(o.x) + ';top:' + px(o.y) + ';width:' + px(o.w) + ';height:' + px(o.h) + ';';
        if (o.k === 'rect') stage.appendChild(h('div', { style: pos + 'background:#' + o.fill + ';border-radius:' + px(o.r || 0) }));
        else if (o.k === 'img') {
          pics++;
          var im = Dash.img(o.ref, ''); im.loading = 'eager';
          im.addEventListener('error', function () { im.replaceWith(h('span', { class: 'xp-bad' }, 'Image unavailable')); });
          stage.appendChild(h('div', { class: 'xp-im', style: pos }, im));
        } else {
          var f = pos + 'font-size:' + (o.size * k / 72).toFixed(2) + 'px;color:#' + o.color + ';font-weight:' + (o.bold ? 700 : 400) + ';text-align:' + (o.align || 'left') + ';' +
            (o.italic ? 'font-style:italic;' : '') + (o.caps ? 'letter-spacing:.06em;white-space:nowrap;' : '') + (o.lh ? 'line-height:' + o.lh + ';' : '');
          stage.appendChild(o.k === 'bullets'
            ? h('div', { class: 'xp-t', style: f }, h('ul', null, o.items.map(function (t) { return h('li', null, t); })))
            : h('div', { class: 'xp-t', style: f }, o.t));
        }
      });
      if (!L.boxes.length) stage.appendChild(h('div', { class: 'xp-empty' }, 'Pick at least one item on the left'));
      est.textContent = L.boxes.length
        ? '1 slide · ' + Dash.pluralize(pics, 'picture', 'pictures') + ' · 16:9 · pictures only, no slide captions' + (L.dropped ? ' · ' + L.dropped + " matrix rows didn't fit" : '')
        : '';
      go.disabled = S.busy || !L.boxes.length;
    }
    function paint() {
      var keep = document.activeElement && pick.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') || document.activeElement.title : null;
      pick.textContent = '';
      var items = tab === 'detail' ? pickDetail() : tab === 'pdp' ? pickPdp() : pickTable();
      items.forEach(function (x) { if (x) pick.appendChild(x); });
      pick.appendChild(h('div', { class: 'xp-side-actions' }, go, cancelBtn));
      sub.textContent = tab === 'detail' ? 'Product detail · ' + P[0].brand + ' · ' + P[0].title
        : tab === 'pdp' ? 'Compare PDP · ' + (S.v.mode === 'per' ? 'pick per product' : 'same slide for all')
        : (cfg.tab === 'claim' ? 'Claim Matrix' : 'Compare Description');
      if (keep) { var again = Array.prototype.filter.call(pick.querySelectorAll('button,label'), function (b) { return (b.getAttribute('aria-label') || b.title) === keep; })[0]; if (again) again.focus(); }
      paintStage();
    }

    async function download() {
      var L = layout(); if (!L.boxes.length) return;
      S.busy = true; go.disabled = true; var label = go.textContent;
      try {
        go.textContent = 'Loading…';
        var Lib = await pptxLib();
        var refs = []; L.boxes.forEach(function (o) { if (o.k === 'img' && refs.indexOf(o.ref) < 0) refs.push(o.ref); });
        go.textContent = 'Loading pictures…';
        var got = await Promise.all(refs.map(function (r) { return loadImage(r, 'Shopee image'); })), map = {};
        refs.forEach(function (r, i) { map[r] = got[i]; });
        go.textContent = 'Building slide…';
        var pres = new Lib(); pres.layout = 'LAYOUT_WIDE'; pres.author = 'Civil War'; pres.company = 'Civil War';
        var slide = pres.addSlide(); slide.background = { color: 'FFFFFF' };
        CWSlide.toPptx(pres, slide, L.boxes, function (r) { return map[r]; });
        var blob = await pres.write({ outputType: 'blob' });
        var name = 'Civil War ' + (tab === 'detail' ? P[0].brand + ' ' + clip(P[0].title, 50) : tab === 'pdp' ? 'Visual PDP ' + S.prods.length + ' products' : (cfg.tab === 'claim' ? 'Claim matrix ' : 'Compare ') + S.prods.length + ' products') + ' ' + Dash.today() + ' (1 slide).pptx';
        Dash.saveBlob(name.replace(/[\\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' '), blob);
        var bad = got.filter(function (x) { return !x.ok; }).length;
        close();
        Dash.toast('Slide saved: 1 widescreen slide, ' + Dash.pluralize(refs.length, 'picture', 'pictures') + '.' + (bad ? ' ' + bad + ' could not be loaded and show a placeholder box.' : ''));
      } catch (e) {
        Dash.toast('Could not build the slide: ' + (e && e.message || e));
      } finally { S.busy = false; go.textContent = label; if (open) paintStage(); }
    }
    go.addEventListener('click', download);

    function close() {
      if (!open) return;
      document.removeEventListener('keydown', onKey); ro.disconnect(); root.remove(); open = null;
      if (last && last.focus) last.focus();
    }
    function onKey(e) { if (e.key === 'Escape' && !S.busy) close(); }
    var closeBtn = h('button', { type: 'button', class: 'xp-x', 'aria-label': 'Close', onclick: close }, '×');
    var root = h('div', { class: 'xp-scrim', onclick: function (e) { if (e.target === root && !S.busy) close(); } },
      h('div', { class: 'xp-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'xp-h' },
        h('div', { class: 'xp-head' }, h('div', { class: 'xp-head-t' }, h('h2', { id: 'xp-h' }, 'Export PPT · build 1 slide'), sub), closeBtn),
        h('div', { class: 'xp-body' }, pick,
          h('div', { class: 'xp-right' }, stage, est))));
    var ro = new ResizeObserver(function () { paintStage(); });
    document.body.appendChild(root);
    ro.observe(stage);
    document.addEventListener('keydown', onKey);
    open = { close: close };
    paint();
    closeBtn.focus();
  }

  window.CWX = { loadImage: loadImage, xlsxPictures: xlsxPictures, openBuilder: openBuilder, pptxLib: pptxLib };
})();
