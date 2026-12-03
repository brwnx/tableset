/* TableSet · photo to miniature paint palette
   Made by Mikkel Bruun · https://github.com/brwnx/tableset
   Everything runs in the browser; photos are never uploaded. */
(() => {
'use strict';
const SITE = 'brwnx.github.io/tableset';
const BRANDS = ['Citadel', 'Army Painter', 'Vallejo'];
const ROLES = ['Main colour', 'Secondary', 'Third colour', 'Accent'];
// Ranges that are not solid, regular paints (washes, contrasts, primers, effects)
const SKIP = /wash|shade|spray|primer|technical|glaze|contrast|speedpaint|warpaints tone|fx|liquid gold|fluor|weathering/i;
const SKIP_NAME = /thinner|medium|varnish|pigment toner|\bink\b|glaze|wash/i; // non paint products inside regular ranges
const SAMPLE_PX = 160;     // photo is downsampled to this many pixels on its long side
const MERGE_DE = 20;       // colours closer than this (ΔE) are treated as one
const MIN_FOURTH = 0.05;   // a fourth colour must cover at least 5% of the photo

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = {
  get(k, d) { try { return localStorage.getItem('tableset.' + k) ?? d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('tableset.' + k, v); } catch (e) {} }
};
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 2200); }

/* ---------- colour maths ---------- */
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rgbHex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
function lab([r, g, b]) {
  [r, g, b] = [r, g, b].map(v => { v /= 255; return v > .04045 ? ((v + .055) / 1.055) ** 2.4 : v / 12.92; });
  let x = (r * .4124 + g * .3576 + b * .1805) / .95047, y = r * .2126 + g * .7152 + b * .0722, z = (r * .0193 + g * .1192 + b * .9505) / 1.08883;
  const f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  x = f(x); y = f(y); z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
function hsl(h) {
  const [r, g, b] = hexRgb(h).map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let hu = 0;
  if (d) { hu = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hu *= 60; if (hu < 0) hu += 360; }
  return [hu, d, (mx + mn) / 2];
}
const de = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const inkOn = L => L > 60 ? '#111' : '#fff';

/* ---------- palette extraction ---------- */
function kmeans(pts, k) {
  const C = [pts[Math.floor(Math.random() * pts.length)]];
  while (C.length < k) { // k-means++ seeding
    const d = pts.map(p => Math.min(...C.map(c => de(p, c))) ** 2), s = d.reduce((a, b) => a + b, 0);
    let r = Math.random() * s, i = 0;
    while ((r -= d[i]) > 0 && i < pts.length - 1) i++;
    C.push(pts[i]);
  }
  const A = new Int32Array(pts.length);
  let cs = C.map(c => c.slice(0, 6));
  for (let it = 0; it < 18; it++) {
    const sum = cs.map(() => [0, 0, 0, 0, 0, 0, 0]);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]; let bi = 0, bd = 1e9;
      for (let j = 0; j < cs.length; j++) { const d = de(p, cs[j]); if (d < bd) { bd = d; bi = j; } }
      A[i] = bi; const s = sum[bi]; for (let t = 0; t < 6; t++) s[t] += p[t]; s[6]++;
    }
    cs = cs.map((c, j) => sum[j][6] ? sum[j].slice(0, 6).map(v => v / sum[j][6]) : c);
  }
  const n = new Array(cs.length).fill(0); for (const a of A) n[a]++;
  let sse = 0; for (let i = 0; i < pts.length; i++) sse += de(pts[i], cs[A[i]]) ** 2;
  return { sse, cols: cs.map((c, j) => ({ lab: c.slice(0, 3), rgb: c.slice(3, 6), w: n[j] / pts.length })) };
}
function merge(r) {
  r = r.filter(c => c.w > 0).map(c => ({ ...c }));
  for (;;) {
    if (r.length <= 3) break;
    let bi = -1, bj = -1, bd = MERGE_DE;
    for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) { const d = de(r[i].lab, r[j].lab); if (d < bd) { bd = d; bi = i; bj = j; } }
    if (bi < 0) break;
    const a = r[bi], b = r[bj], w = a.w + b.w, mix = (x, y) => x.map((v, t) => (v * a.w + y[t] * b.w) / w);
    r[bi] = { lab: mix(a.lab, b.lab), rgb: mix(a.rgb, b.rgb), w }; r.splice(bj, 1);
  }
  return r.sort((a, b) => b.w - a.w);
}
function findPalette(pts) {
  let best = null;
  for (let t = 0; t < 4; t++) { const r = kmeans(pts, Math.min(7, pts.length)); if (!best || r.sse < best.sse) best = r; }
  let cols = merge(best.cols).slice(0, 4);
  if (cols.length === 4 && cols[3].w < MIN_FOURTH) cols = cols.slice(0, 3);
  for (const c of cols) { // marker: the pixel closest to each colour
    let bd = 1e9; for (const p of pts) { const d = de(p, c.lab); if (d < bd) { bd = d; c.x = p[6]; c.y = p[7]; } }
  }
  return cols;
}

/* ---------- state ---------- */
let P = [], byBrand = {};
let brand = store.get('brand', 'Citadel'); if (!BRANDS.includes(brand)) brand = 'Citadel';
let src = null, px = [], area = null, cols = [], picks = [], photoUrl = null;

/* ---------- tabs ---------- */
function route() {
  const h = location.hash.slice(1);
  if (h.startsWith('p=')) { loadShared(h.slice(2)); return show('palette'); }
  show(['palette', 'codes', 'about'].includes(h) ? h : 'palette');
}
function show(v) {
  $$('[data-view]').forEach(s => s.hidden = s.dataset.view !== v);
  $$('nav.tabs a').forEach(a => { if (a.dataset.tab === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (v === 'codes' && P.length && !$('#rack').children.length) { codeRanges(); renderCodes(); }
}
window.addEventListener('hashchange', route);

/* ---------- photo input ---------- */
function loadFile(f) { if (!f || !f.type.startsWith('image/')) { toast('That file is not an image'); return; } loadUrl(URL.createObjectURL(f)); }
function loadUrl(u) {
  const im = $('#img');
  setBusy(true);
  im.onload = () => {
    if (photoUrl && photoUrl.startsWith('blob:') && photoUrl !== u) URL.revokeObjectURL(photoUrl);
    photoUrl = u;
    const s = Math.min(1, SAMPLE_PX / Math.max(im.naturalWidth, im.naturalHeight));
    src = document.createElement('canvas');
    src.width = Math.max(1, Math.round(im.naturalWidth * s)); src.height = Math.max(1, Math.round(im.naturalHeight * s));
    const x = src.getContext('2d', { willReadFrequently: true });
    x.drawImage(im, 0, 0, src.width, src.height);
    const d = x.getImageData(0, 0, src.width, src.height).data;
    px = [];
    for (let i = 0, n = 0; i < d.length; i += 4, n++) {
      if (d[i + 3] < 128) continue;
      const rgb = [d[i], d[i + 1], d[i + 2]];
      px.push([...lab(rgb), ...rgb, n % src.width, Math.floor(n / src.width)]);
    }
    area = null; $('#sel').hidden = true;
    $('#drop').hidden = true; $('#stage').hidden = false; $('#tools').hidden = false; $('#tip').hidden = false; $('#samples').hidden = true;
    if (location.hash.startsWith('#p=')) history.replaceState(null, '', '#palette');
    extract();
  };
  im.onerror = () => { setBusy(false); toast('Could not open that image'); };
  im.src = u;
}
function setBusy(b) { $('#busy').hidden = !b; }
function extract() {
  if (!px.length) return;
  setBusy(true);
  setTimeout(() => {
    const pts = area ? px.filter(p => p[6] >= area.x0 && p[6] <= area.x1 && p[7] >= area.y0 && p[7] <= area.y1) : px;
    if (pts.length < 30) { setBusy(false); toast('Select a bigger area'); return; }
    cols = findPalette(pts); picks = cols.map(() => 0);
    setBusy(false); renderPalette();
  }, 30);
}

/* drag to select an area, tap to pick a colour */
let drag = null;
const stage = $('#stage');
function rel(e) { const r = $('#img').getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)), r }; }
stage.addEventListener('pointerdown', e => { if (!src) return; drag = { a: rel(e), sx: e.clientX, sy: e.clientY }; stage.setPointerCapture(e.pointerId); });
stage.addEventListener('pointermove', e => {
  if (!drag) return;
  if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 8 && !drag.moved) return;
  drag.moved = true; const b = rel(e); drawSel(drag.a, b);
});
stage.addEventListener('pointerup', e => {
  if (!drag) return; const b = rel(e), a = drag.a, moved = drag.moved; drag = null;
  if (!moved) return pickAt(b);
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  if ((x1 - x0) < .05 || (y1 - y0) < .05) { $('#sel').hidden = !area; return; }
  area = { x0: Math.floor(x0 * src.width), x1: Math.ceil(x1 * src.width), y0: Math.floor(y0 * src.height), y1: Math.ceil(y1 * src.height), f: { x0, x1, y0, y1 } };
  placeSel(area.f); $('#resetArea').hidden = false; extract();
});
stage.addEventListener('pointercancel', () => { drag = null; });
function imgBox() { const im = $('#img'), sr = stage.getBoundingClientRect(), r = im.getBoundingClientRect(); return { l: r.left - sr.left, t: r.top - sr.top, w: r.width, h: r.height }; }
function drawSel(a, b) { placeSel({ x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) }); }
function placeSel(f) {
  const bx = imgBox(), s = $('#sel');
  Object.assign(s.style, { left: bx.l + f.x0 * bx.w + 'px', top: bx.t + f.y0 * bx.h + 'px', width: (f.x1 - f.x0) * bx.w + 'px', height: (f.y1 - f.y0) * bx.h + 'px' });
  s.hidden = false;
}
function pickAt(p) {
  if (!cols.length) return;
  const x = Math.min(src.width - 1, Math.floor(p.x * src.width)), y = Math.min(src.height - 1, Math.floor(p.y * src.height));
  const d = src.getContext('2d').getImageData(Math.max(0, x - 1), Math.max(0, y - 1), 3, 3).data;
  const s = [0, 0, 0]; let n = 0; for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; n++; }
  const rgb = s.map(v => v / n), c = { lab: lab(rgb), rgb, x, y, picked: true };
  let bi = 0, bd = 1e9; cols.forEach((o, i) => { const dd = de(o.lab, c.lab); if (dd < bd) { bd = dd; bi = i; } });
  c.w = cols[bi].w; cols[bi] = c; picks[bi] = 0; renderPalette();
  toast('Swapped in the colour you tapped');
}
$('#resetArea').addEventListener('click', () => { area = null; $('#sel').hidden = true; $('#resetArea').hidden = true; extract(); });
new ResizeObserver(() => { if (area) placeSel(area.f); }).observe(stage);

$('#drop').addEventListener('click', () => $('#file').click());
$('#drop').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#file').click(); } });
$('#file').addEventListener('change', e => { loadFile(e.target.files[0]); e.target.value = ''; });
$('#newPhoto').addEventListener('click', () => $('#file').click());
['dragover', 'dragenter'].forEach(t => $('#drop').addEventListener(t, e => { e.preventDefault(); $('#drop').classList.add('over'); }));
['dragleave', 'drop'].forEach(t => $('#drop').addEventListener(t, () => $('#drop').classList.remove('over')));
$('#drop').addEventListener('drop', e => { e.preventDefault(); loadFile(e.dataTransfer.files[0]); });
$$('#samples button').forEach(b => b.addEventListener('click', () => loadUrl('samples/' + b.dataset.s + '.jpg')));

/* ---------- matching + palette view ---------- */
function pool() { const reg = $('#opq').checked; return (byBrand[brand] || []).filter(p => !reg || !(SKIP.test(p.r) || SKIP_NAME.test(p.n))); }
function matches(c) {
  const seen = new Set(), out = [];
  for (const m of pool().map(p => [p, de(p.l, c.lab)]).sort((a, b) => a[1] - b[1])) {
    const k = m[0].n.toLowerCase(); if (seen.has(k)) continue; // same paint in another format (Air, spray…)
    seen.add(k); out.push(m); if (out.length === 4) break;
  }
  return out;
}
function chosen() { return cols.map((c, i) => { const m = matches(c); return { c, m, pick: m[picks[i]] || m[0] }; }); }
function renderPalette() {
  if (!cols.length || !P.length) return;
  $('#strip').hidden = false;
  $('#strip').innerHTML = cols.map(c => `<div style="background:${rgbHex(c.rgb)};flex:${Math.max(c.w || .1, .08)}"></div>`).join('');
  $('#pal').innerHTML = chosen().map(({ c, m, pick: [p, d] }, i) => `
    <article class="card">
      <div class="dab"><div style="background:${rgbHex(c.rgb)};color:${inkOn(c.lab[0])}">Photo</div><div style="background:${p.h};color:${inkOn(p.l[0])}">Paint</div></div>
      <div class="info">
        <div class="role"><b>${i + 1}</b>${ROLES[i]}${c.w ? ' · ' + Math.round(c.w * 100) + '% of photo' : ''}${c.picked ? ' · your pick' : ''}</div>
        <h3>${esc(p.n)}</h3>
        <div class="m">${esc(p.r)}${p.c ? ' · ' + esc(p.c) : ''} · ${p.h} · ΔE ${d.toFixed(1)}${d > 12 ? ' · no close match' : ''}</div>
        <div class="alts">${m.map(([q, dd], j) => j === (picks[i] || 0) ? '' : `<button data-c="${i}" data-j="${j}"><i style="background:${q.h}"></i>${esc(q.n)} <span>${dd.toFixed(1)}</span></button>`).join('')}</div>
      </div>
    </article>`).join('');
  $('#marks').innerHTML = src && cols[0].x !== undefined ? cols.map((c, i) => `<div class="mk" data-i="${i}" style="background:${rgbHex(c.rgb)};color:${inkOn(c.lab[0])}">${i + 1}</div>`).join('') : '';
  placeMarks();
  $('#actions').hidden = false;
  if (typeof updateInstallUI === 'function') updateInstallUI();
}
function placeMarks() {
  if (!src) return; const bx = imgBox();
  $$('.mk').forEach(m => { const c = cols[+m.dataset.i]; m.style.left = bx.l + (c.x + .5) / src.width * bx.w + 'px'; m.style.top = bx.t + (c.y + .5) / src.height * bx.h + 'px'; });
}
new ResizeObserver(placeMarks).observe(stage);
$('#pal').addEventListener('click', e => { const b = e.target.closest('.alts button'); if (b) { picks[+b.dataset.c] = +b.dataset.j; renderPalette(); } });
function setBrand(b) {
  brand = b; store.set('brand', b);
  $$('#brands button').forEach(x => x.setAttribute('aria-pressed', x.dataset.b === b));
  picks = cols.map(() => 0); renderPalette();
}
$$('#brands button').forEach(b => b.addEventListener('click', () => setBrand(b.dataset.b)));
$('#opq').addEventListener('change', () => { picks = cols.map(() => 0); renderPalette(); });

/* ---------- share link ---------- */
function shareCode() { return encodeURIComponent(brand) + '~' + cols.map(c => rgbHex(c.rgb).slice(1) + '.' + Math.round((c.w || 0) * 100)).join('~'); }
function loadShared(code) {
  const parts = decodeURIComponent(code).split('~'), b = parts.shift();
  if (BRANDS.includes(b)) { brand = b; $$('#brands button').forEach(x => x.setAttribute('aria-pressed', x.dataset.b === b)); }
  const cs = parts.map(s => { const [h, w] = s.split('.'); if (!/^[0-9A-Fa-f]{6}$/.test(h)) return null; const rgb = hexRgb('#' + h); return { rgb, lab: lab(rgb), w: (+w || 0) / 100 }; }).filter(Boolean).slice(0, 4);
  if (!cs.length) return;
  cols = cs; picks = cols.map(() => 0); src = null; $('#marks').innerHTML = '';
  if (P.length) renderPalette();
}
$('#shareLink').addEventListener('click', async () => {
  const url = location.origin + location.pathname + '#p=' + shareCode();
  try { if (navigator.share) { await navigator.share({ title: 'My TableSet palette', url }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch (e) { prompt('Copy this link', url); }
});
$('#copyList').addEventListener('click', async () => {
  const t = chosen().map(({ pick: [p] }, i) => `${ROLES[i]}: ${p.n} (${p.r}${p.c ? ', ' + p.c : ''}) ${p.h}`).join('\n');
  try { await navigator.clipboard.writeText(`${brand} palette from TableSet\n${t}\n${SITE}`); toast('Shopping list copied'); } catch (e) { toast('Copy failed'); }
});

/* ---------- palette image card ---------- */
function rr(x, X, Y, W, H, R) { x.beginPath(); x.roundRect ? x.roundRect(X, Y, W, H, R) : x.rect(X, Y, W, H); x.fill(); }
function fitText(x, t, max) { if (x.measureText(t).width <= max) return t; while (t.length > 1 && x.measureText(t + '…').width > max) t = t.slice(0, -1); return t + '…'; }
async function cardBlob() {
  try { await document.fonts.ready; } catch (e) {}
  const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d'), F = 'Archivo, system-ui, sans-serif', list = chosen();
  x.fillStyle = '#f2f2f0'; x.fillRect(0, 0, W, H);
  const top = 560; const im = $('#img');
  if (src && im.naturalWidth) {
    const s = Math.max(W / im.naturalWidth, top / im.naturalHeight), w = im.naturalWidth * s, h = im.naturalHeight * s;
    x.save(); x.beginPath(); x.rect(0, 0, W, top); x.clip();
    x.drawImage(im, (W - w) / 2, (top - h) / 2, w, h);
    x.restore();
  } else { let X = 0; cols.forEach(c => { const w = W * (c.w || 1 / cols.length) / cols.reduce((a, b) => a + (b.w || 1 / cols.length), 0); x.fillStyle = rgbHex(c.rgb); x.fillRect(X, 0, w + 1, top); X += w; }); }
  const rowH = (H - top - 150) / list.length;
  list.forEach(({ c, pick: [p] }, i) => {
    const y = top + 40 + i * rowH;
    x.fillStyle = rgbHex(c.rgb); rr(x, 60, y, rowH - 30, rowH - 30, 18);
    x.fillStyle = p.h; rr(x, 60 + rowH - 10, y, rowH - 30, rowH - 30, 18);
    const tx = 60 + 2 * rowH;
    x.fillStyle = '#5b5d62'; x.font = `600 26px ${F}`; x.fillText(ROLES[i], tx, y + 34);
    x.fillStyle = '#141414'; x.font = `800 42px ${F}`; x.fillText(fitText(x, p.n, W - tx - 60), tx, y + 82);
    x.fillStyle = '#5b5d62'; x.font = `500 26px ${F}`; x.fillText(fitText(x, `${p.r}${p.c ? ' · ' + p.c : ''} · ${p.h}`, W - tx - 60), tx, y + 120);
  });
  x.fillStyle = '#18191b'; x.fillRect(0, H - 96, W, 96);
  x.fillStyle = '#fff'; x.font = `800 34px ${F}`; x.fillText('TableSet', 60, H - 36);
  x.font = `500 26px ${F}`; x.fillStyle = '#c9cacd'; x.textAlign = 'right'; x.fillText(`${brand} palette · ${SITE}`, W - 60, H - 38);
  return new Promise(r => cv.toBlob(r, 'image/png'));
}
$('#saveImg').addEventListener('click', async () => {
  const blob = await cardBlob(), file = new File([blob], 'tableset-palette.png', { type: 'image/png' });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'My TableSet palette' }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'tableset-palette.png'; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Palette image saved');
});

/* ---------- paint codes tab ---------- */
let cBrand = '', shown = 120, cur = null;
function codeRanges() {
  const s = $('#rng'), v = s.value, rs = [...new Set(P.filter(p => !cBrand || p.b === cBrand).map(p => p.r))].sort();
  s.innerHTML = '<option value="">All ranges</option>' + rs.map(r => `<option${r === v ? ' selected' : ''}>${esc(r)}</option>`).join('');
}
function codeList() {
  const q = $('#q').value.trim().toLowerCase().replace(/^#/, ''), r = $('#rng').value, so = $('#sort').value;
  const L = P.filter(p => (!cBrand || p.b === cBrand) && (!r || p.r === r) && (!q || p.k.includes(q)));
  if (so === 'hue') L.sort((a, b) => (a.s[1] < .08) - (b.s[1] < .08) || a.s[0] - b.s[0] || a.s[2] - b.s[2]);
  else if (so === 'light') L.sort((a, b) => b.l[0] - a.l[0]);
  else L.sort((a, b) => a.n.localeCompare(b.n));
  return L;
}
function renderCodes() {
  const L = codeList();
  $('#count').textContent = L.length.toLocaleString('en') + ' paints';
  $('#rack').innerHTML = L.length ? L.slice(0, shown).map(p => `<button class="chip" data-i="${p.i}"><div class="sw" style="background:${p.h}"></div><div class="meta"><b>${esc(p.n)}</b><span class="r">${esc(p.b)} · ${esc(p.r)}${p.c ? ' · ' + esc(p.c) : ''}</span><div class="hx">${p.h}</div></div></button>`).join('') : '<p class="empty">No paints match that search.</p>';
  $('#more').hidden = L.length <= shown;
  $('#more').textContent = `Show more (${(L.length - shown).toLocaleString('en')} left)`;
}
function openPaint(p) {
  cur = p; $('#dbig').style.background = p.h; $('#dhex').textContent = p.h; $('#dn').textContent = p.n;
  $('#dsub').textContent = `${p.b} · ${p.r}${p.c ? ' · ' + p.c : ''} · RGB ${hexRgb(p.h).join(', ')}`;
  $('#dmatch').innerHTML = BRANDS.filter(b => b !== p.b).map(b => {
    const m = byBrand[b].map(q => [q, de(q.l, p.l)]).sort((a, c) => a[1] - c[1]).slice(0, 3);
    return `<h4>Closest ${esc(b)}</h4>` + m.map(([q, d]) => `<div class="match" data-i="${q.i}"><i style="background:${q.h}"></i><div>${esc(q.n)}<small>${esc(q.r)}${q.c ? ' · ' + esc(q.c) : ''} · ${q.h}</small></div><span class="d">ΔE ${d.toFixed(1)}</span></div>`).join('');
  }).join('');
  $('#cpHex').textContent = 'Copy hex'; $('#cpRgb').textContent = 'Copy RGB';
  if (!$('#dlg').open) $('#dlg').showModal();
}
async function copyBtn(btn, t) { try { await navigator.clipboard.writeText(t); btn.textContent = 'Copied'; } catch (e) { btn.textContent = t; } }
$('#rack').addEventListener('click', e => { const c = e.target.closest('.chip'); if (c) openPaint(P[+c.dataset.i]); });
$('#dmatch').addEventListener('click', e => { const c = e.target.closest('.match'); if (c) openPaint(P[+c.dataset.i]); });
$('#cpHex').addEventListener('click', e => copyBtn(e.currentTarget, cur.h));
$('#cpRgb').addEventListener('click', e => copyBtn(e.currentTarget, hexRgb(cur.h).join(', ')));
$('#dClose').addEventListener('click', () => $('#dlg').close());
$('#dlg').addEventListener('click', e => { if (e.target === $('#dlg')) $('#dlg').close(); });
$('#q').addEventListener('input', () => { shown = 120; renderCodes(); });
$('#rng').addEventListener('change', () => { shown = 120; renderCodes(); });
$('#sort').addEventListener('change', renderCodes);
$('#more').addEventListener('click', () => { shown += 240; renderCodes(); });
$$('#cbrands button').forEach(b => b.addEventListener('click', () => {
  cBrand = b.dataset.b; $$('#cbrands button').forEach(x => x.setAttribute('aria-pressed', x === b));
  shown = 120; codeRanges(); renderCodes();
}));


/* ---------- install / add to home screen ---------- */
const ua = navigator.userAgent;
const isIOS = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isMacSafari = !isIOS && /Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|Firefox|OPR/.test(ua);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let installEvt = null;
const SHARE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m0 0-4 4m4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
const PLUS_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/></svg>';
function canInstall() { return !isStandalone() && (installEvt || isIOS || isMacSafari); }
function updateInstallUI() {
  const ok = canInstall();
  $('#installBtn').hidden = !ok;
  $('#installCard').hidden = !(ok && cols.length && store.get('installCardDismissed', '') !== '1');
}
async function doInstall() {
  if (installEvt) {
    installEvt.prompt();
    const r = await installEvt.userChoice.catch(() => null);
    installEvt = null; updateInstallUI();
    if (r && r.outcome === 'accepted') toast('TableSet is installed');
    return;
  }
  showInstallHelp();
}
function showInstallHelp() {
  let steps, note = '';
  if (isIOS) {
    steps = [`Tap the Share button ${SHARE_ICON} in the browser toolbar (at the bottom in Safari, or in the address bar on iPad).`,
             `Scroll down and tap <b>Add to Home Screen</b> ${PLUS_ICON}.`,
             'Tap <b>Add</b>. TableSet now opens from your home screen like an app.'];
    note = 'On iPhone and iPad this works in Safari, and in Chrome or Edge on iOS 16.4 or later.';
  } else if (isMacSafari) {
    steps = ['In the menu bar, open <b>File</b>.', 'Choose <b>Add to Dock</b>.', 'Click <b>Add</b>. TableSet now opens from your Dock like an app.'];
  } else {
    steps = ['Open the browser menu (the ⋮ or … button).', 'Choose <b>Install app</b> or <b>Add to Home screen</b>.', 'Confirm, and TableSet opens like an app from now on.'];
    note = 'If you don\'t see the option, try Chrome, Edge or Samsung Internet. Firefox on desktop does not support installing web apps.';
  }
  $('#instSteps').innerHTML = steps.map(s => `<li>${s}</li>`).join('');
  $('#instNote').textContent = note;
  $('#instDlg').showModal();
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; updateInstallUI(); });
window.addEventListener('appinstalled', () => { installEvt = null; updateInstallUI(); toast('TableSet is installed'); });
$('#installBtn').addEventListener('click', doInstall);
$('#installCardBtn').addEventListener('click', doInstall);
$('#installAbout').addEventListener('click', () => installEvt ? doInstall() : (isStandalone() ? toast('TableSet is already installed') : showInstallHelp()));
$('#installCardX').addEventListener('click', () => { store.set('installCardDismissed', '1'); updateInstallUI(); });
$('#instClose').addEventListener('click', () => $('#instDlg').close());
$('#instDlg').addEventListener('click', e => { if (e.target === $('#instDlg')) $('#instDlg').close(); });
updateInstallUI();

/* ---------- start ---------- */
$$('#brands button').forEach(x => x.setAttribute('aria-pressed', x.dataset.b === brand));
route();
fetch('data/paints.json').then(r => r.json()).then(d => {
  P = d.map(([b, r, c, n, h], i) => ({ i, b, r, c, n, h, k: (n + ' ' + c + ' ' + h + ' ' + r).toLowerCase(), l: lab(hexRgb(h)), s: hsl(h) }));
  BRANDS.forEach(b => byBrand[b] = P.filter(p => p.b === b));
  $('#status') && ($('#status').textContent = 'Add a photo, or try a sample, to build your palette.');
  if (cols.length) renderPalette();
  if (!$('#v-codes').hidden) { codeRanges(); renderCodes(); }
}).catch(() => { $('#status') && ($('#status').textContent = 'Could not load the paint list. Check your connection and reload.'); });

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
