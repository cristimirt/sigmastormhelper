import { updateHeader } from '../banner.js';
import { SSH } from '../core/constants.js';
import { fetchDoc, fetchText, postHref } from '../core/net.js';
import { S } from '../core/state.js';
import { store } from '../core/storage.js';
import { alertBad, alertText, parseHtml } from '../core/util.js';
import { csFields, csOpen } from './combatsets.js';
import { mel, mq } from './dom.js';
import { alertModal, gAlerts, mModal } from './modal.js';
import { profBusy, refreshProfile } from './profile.js';
import { pfComp, pfSections } from './sections.js';

// ---- backpack: a small app of its own. The folders, items and pages are read from the page's markup (or from a freshly
// fetched copy of the page), drawn by bpRender, and everything the player does (open a folder or page, refresh, move,
// combine, split, destroy) is sent with fetch, so the page never reloads.
S.bp = Object.assign({ size: 100 }, store.get('bp', {}));

export const BP = { box: null, data: null, url: '', sel: new Set(), req: 0, msgT: 0 };

const BP_SIZES = [50, 75, 100];

const SVG = (inner) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>';

const BP_ICON = {
  gear: SVG('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
  refresh: SVG('<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>'),
};

// The backpack section of a page (the live one or a fetched copy) as plain data.
export function bpParse(rows) {
  const d = { folders: [], items: [], slots: [], pages: [], opts: [], help: [], cur: '-1' };
  mq(rows, 'img').filter((i) => /\/folder(_on)?\.gif/.test(i.getAttribute('src') || '')).forEach((i) => {
    const a = i.closest('a');
    const m = a && (a.getAttribute('href') || '').match(/folder_id=(-?\d+)/);
    d.folders.push({ id: m ? m[1] : '', name: i.closest('td').textContent.trim(), on: /folder_on/.test(i.getAttribute('src')), src: i.getAttribute('src') });
  });
  const on = d.folders.find((f) => f.on);
  if (on) d.cur = on.id;
  // the slots table: its cells are 45 wide (a folder with nothing in it has no checkboxes, only empty cells)
  const itab = mq(rows, 'table').find((t) => (t.querySelector('input[type="checkbox"]') || t.querySelector('td[width="45"]')) && !t.querySelector('table'));
  let prev = null;
  for (const tr of itab ? itab.rows : []) {
    if (tr.querySelector('input[type="checkbox"]')) {
      // the value of a checkbox is "<inventory id>:<one-time key>" now: the id alone names the item, the whole value is what the game's forms take
      [...tr.cells].forEach((td, i) => { const ck = td.querySelector('input'); if (ck && prev && prev[i]) { prev[i].val = ck.value; prev[i].inv = ck.value.split(':')[0]; } });
      prev = null;
    } else {
      prev = [...tr.cells].map((td) => {
        const im = td.querySelector('img');
        if (!im) { if (td.getAttribute('width') === '45') d.slots.push(null); return null; } // an empty slot: kept, so the free space shows (spacer cells are not slots)
        const a = td.querySelector('a');
        const btn = td.querySelector('button[form]'); // use / equip is a button of a POST form now
        const frm = btn && td.ownerDocument.getElementById(btn.getAttribute('form'));
        const it = { inv: '', src: im.getAttribute('src'), tip: im.getAttribute('onmouseover') || '', href: frm ? postHref(frm) : a ? a.getAttribute('href') : '', count: ((td.querySelector('font') || {}).textContent || '').replace(/ /g, ' ').trim() };
        const m = ((it.href || '') + ' ' + it.tip).match(/inventory_id=(\d+)|ajaxLoadItem\(\s*\d+\s*,\s*(\d+)/);
        if (m) it.inv = m[1] || m[2];
        d.items.push(it);
        d.slots.push(it);
        return it;
      });
    }
  }
  const pg = mq(rows, 'b').find((b) => /^Page$/i.test(b.textContent.trim()));
  if (pg && pg.closest('center')) pg.closest('center').querySelectorAll('a').forEach((a) => d.pages.push({ n: a.textContent.trim(), href: a.getAttribute('href') }));
  const actor = rows[0] && rows[0].ownerDocument.querySelector('#profile-backpack input[name="actor_id"]');
  d.actor = actor ? actor.value : '';
  // the folder box of the move form (folderSelectBox): its values are "<folder id>:<one-time key>" now, and the whole value is what the form sends
  const sel = mq(rows, 'select').find((s) => /^(folder_id|folderSelectBox)$/.test(s.name));
  if (sel) d.opts = [...sel.options].map((o) => ({ value: o.value, id: o.value.split(':')[0], text: o.text }));
  else d.opts = d.folders.map((f) => ({ value: f.id, id: f.id, text: f.name }));
  d.help = mq(rows, 'a').filter((a) => a.textContent.trim() === '?').map((a) => a.outerHTML);
  return d;
}

// A section of a page's profile (found by its head picture), from the live page or a fetched copy.
function secFromDoc(doc, name) {
  const t = doc.querySelector('table[background*="large_content_bg"]');
  if (!t) return null;
  for (const col of [...t.querySelectorAll('table')].filter((x) => /profile_sub_bg/.test(x.getAttribute('background') || ''))) {
    const s = pfSections(col).find((x) => x.name === name);
    if (s) return s;
  }
  return null;
}

export function bpFromDoc(doc) {
  const s = secFromDoc(doc, 'backpack');
  return s ? bpParse(s.rows) : null;
}

// Dim the bag and the components under it while either is being (re)loaded.
function bpBusy(on) {
  if (BP.box) BP.box.classList.toggle('busy', on);
  const c = document.querySelector(':is(#ssh-prof,#ssh-mm) .s-components .bd');
  if (c) c.classList.toggle('busy', on);
}

function bpMsg(text, bad) {
  const m = BP.box && BP.box.querySelector('.bp-msg');
  if (!m) return;
  m.textContent = text;
  m.className = 'bp-msg' + (bad ? ' bad' : '');
  m.hidden = false;
  clearTimeout(BP.msgT);
  BP.msgT = setTimeout(() => { m.hidden = true; }, 6000);
}

// the selected items that a click would extract a component from (resources)
const extractable = () => BP.data.items.filter((i) => BP.sel.has(i.inv) && /subcmd=extractitem/.test(i.href));

// Show or hide the buttons that work on the selected items, and mark the selected ones.
function bpSync() {
  const bar = BP.box && BP.box.querySelector('.bp-act');
  if (!bar) return;
  bar.hidden = !BP.sel.size;
  bar.querySelector('.cnt').textContent = BP.sel.size + ' selected';
  // Extract is there only when something selected can be extracted; it says how many of the selected that are
  const n = extractable().length;
  const ex = bar.querySelector('[data-a="extract"]');
  ex.parentElement.style.display = n ? '' : 'none';
  ex.value = 'Extract Selected (' + n + ')';
  BP.box.querySelectorAll('.bp-c:not(.empty)').forEach((c) => c.classList.toggle('sel', BP.sel.has(c.querySelector('.bp-ck').dataset.inv)));
}

// Item size: the items are scaled with CSS zoom; below 100% the count is drawn over the picture so it stays readable.
function bpApplySize() {
  if (!BP.box) return;
  BP.box.style.setProperty('--z', String(S.bp.size / 100));
  BP.box.classList.toggle('sm', S.bp.size < 100);
  BP.box.classList.toggle('xs', S.bp.size <= 50);
}

function bpRender() {
  const box = BP.box;
  const d = BP.data;
  bpApplySize();
  const have = new Set(d.items.map((i) => i.inv));
  [...BP.sel].forEach((v) => { if (!have.has(v)) BP.sel.delete(v); });
  box.textContent = '';
  const msg = mel('div', 'bp-msg');
  msg.hidden = true;
  box.append(msg);
  const fold = mel('div', 'bp-f');
  d.folders.forEach((f) => {
    const a = mel('a', f.on ? 'on' : '');
    a.href = 'index.php?cmd=profile&folder_id=' + f.id;
    a.dataset.folder = f.id;
    const im = document.createElement('img');
    im.src = f.src;
    im.alt = '';
    const nm = mel('span');
    nm.textContent = f.name;
    a.append(im, nm);
    fold.append(a);
  });
  if (fold.firstChild) box.append(fold);
  const grid = mel('div', 'bp-g');
  d.slots.forEach((it) => {
    const w = mel('div', 'bp-w');
    if (!it) { w.append(mel('div', 'bp-c empty')); grid.append(w); return; }
    const c = mel('div', 'bp-c');
    const im = document.createElement('img');
    im.src = it.src;
    im.setAttribute('border', '0');
    if (it.tip) im.setAttribute('onmouseover', it.tip); // the game's own item tooltip
    let el = im;
    if (it.href) { el = document.createElement('a'); el.href = it.href; el.append(im); }
    const cnt = mel('div', 'cnt');
    const cm = it.count.match(/^(\S+)\s*(\/\s*\S+)$/);
    if (cm) { cnt.append(mel('span', 'a', cm[1]), mel('span', 'b', ' ' + cm[2])); } else cnt.textContent = it.count;
    const ck = document.createElement('input');
    ck.type = 'checkbox';
    ck.className = 'bp-ck';
    ck.dataset.inv = it.inv;
    ck.checked = BP.sel.has(it.inv);
    c.append(el, cnt, ck);
    w.append(c);
    grid.append(w);
  });
  if (!d.slots.length) grid.append(mel('div', 'bp-none', 'Nothing in this folder.'));
  box.append(grid);
  if (d.pages.length) {
    const p = mel('div', 'pg');
    p.append('Page: ');
    d.pages.forEach((pg) => {
      const a = document.createElement('a');
      a.href = pg.href;
      a.dataset.href = pg.href;
      a.textContent = pg.n;
      p.append(a, ' ');
    });
    box.append(p);
  }
  const bar = mel('div', 'bp-act');
  bar.hidden = true;
  bar.innerHTML = '<div class="r"><b class="cnt"></b><a href="#" data-a="clear">clear</a></div>' +
    '<div class="r"><input type="button" class="custombutton" data-a="extract" value="Extract Selected"></div>' +
    '<div class="r">Move selected to: <select class="bp-to"></select><input type="button" class="custombutton" data-a="go" value="Go"></div>' +
    '<div class="r"><input type="button" class="custombutton" data-a="combine" value="Combine Selected"><span class="h1"></span></div>' +
    '<div class="r"><input type="text" class="custominput bp-qty" size="3"><input type="button" class="custombutton" data-a="split" value="Split Selected"><span class="h2"></span></div>' +
    '<div class="r"><input type="button" class="custombutton bp-del" data-a="destroy" value="Destroy Selected"></div>';
  const to = bar.querySelector('.bp-to');
  d.opts.forEach((o) => { const op = document.createElement('option'); op.value = o.value; op.textContent = o.text; to.append(op); });
  const other = d.opts.find((o) => o.id !== d.cur);
  if (other) to.value = other.value;
  if (d.help[0]) bar.querySelector('.h1').innerHTML = '[' + d.help[0] + ']';
  if (d.help[1]) bar.querySelector('.h2').innerHTML = '[' + d.help[1] + ']';
  box.append(bar);
  bpSync();
}

// Load a page of the backpack (a folder, another page, or the same one again) without leaving the page.
async function bpLoad(url, note, bad) {
  const my = ++BP.req;
  const rb = document.querySelector('#ssh-prof [data-hb="refresh"]');
  bpBusy(true);
  if (rb) rb.classList.add('spin');
  let ok = false;
  try {
    const res = await fetch(url, { credentials: 'same-origin' });
    const doc = parseHtml(await res.text());
    const d = bpFromDoc(doc);
    if (!d) throw new Error('no backpack');
    if (my !== BP.req) return false;
    BP.data = d;
    BP.url = url;
    store.set('bpFolder', d.cur); // the bag opens on this folder the next time the page loads
    if (window.ajaxLoadItem && window.ajaxLoadItem.clear) window.ajaxLoadItem.clear(); // item data may have changed
    bpRender();
    const cs = secFromDoc(doc, 'components'); // the components under the bag are refreshed together with it
    if (cs) compUpdate(cs.rows);
    if (note) bpMsg(note, bad);
    ok = true;
    if (BP.onChange) BP.onChange(); // whoever shows the bag outside the profile (the world page) can update its count
  } catch (e) {
    console.error('[SSH] backpack load failed', e);
    if (my === BP.req) bpMsg('Could not load the backpack.', true);
  } finally {
    if (my === BP.req) { bpBusy(false); if (rb) rb.classList.remove('spin'); }
  }
  return ok;
}

export function bpNote(doc) {
  return alertText(gAlerts(doc)).slice(0, 240);
}

const bpBad = (doc) => alertBad(gAlerts(doc));

// Use an item without leaving the page: consumables and resources reload the bag (and the components); gear
// reloads the whole profile content, since the stats change too. The game's message, if any, is shown in the line above the bag.
export async function bpUse(a) {
  const href = a.getAttribute('href') || '';
  const gear = /subcmd=(un)?equipitem/.test(href); // equipping or unequipping: the stats change too
  bpBusy(true);
  if (gear) profBusy(true); // the whole content is about to be replaced
  let html = '';
  try {
    html = await fetchText(href);
  } catch (e) {
    bpBusy(false);
    profBusy(false);
    bpMsg('The request failed.', true);
    return;
  }
  const doc = parseHtml(html);
  const note = bpNote(doc);
  const bad = bpBad(doc);
  updateHeader(html);
  if (gear) {
    let ok = false;
    try { ok = await refreshProfile(); } catch (e) { ok = false; }
    if (!ok) await bpLoad(BP.url, note, bad);
    else if (note) bpMsg(note, bad);
    profBusy(false);
  } else await bpLoad(BP.url, note, bad);
}

// Components: the picture under the bag. A click destroys one (as in the game); paging works in place.
function compUpdate(rows) {
  const sec = document.querySelector(':is(#ssh-prof,#ssh-mm) .s-components');
  const old = sec && sec.querySelector('.bd');
  const nb = old && pfComp(rows);
  if (!nb) return;
  nb.classList.add('bd');
  old.replaceWith(nb);
  if (sec.closest('#ssh-mm')) compSync(nb);
  if (rows[0] && rows[0].ownerDocument !== document) BP.compDoc = rows[0].ownerDocument; // the new buttons' forms are in the page it was read from
}

export async function compLoad(href) {
  try {
    const doc = await fetchDoc(href);
    const cs = secFromDoc(doc, 'components');
    if (cs) compUpdate(cs.rows);
  } catch (e) { bpMsg('Could not load the components.', true); }
}

export async function compDestroy(href) {
  if (!BP.box) return;
  bpBusy(true);
  let doc = null;
  try {
    doc = await fetchDoc(href);
  } catch (e) {
    bpBusy(false);
    bpMsg('The request failed.', true);
    return;
  }
  await bpLoad(BP.url, bpNote(doc), bpBad(doc));
}

// A picture of a "destroy these?" question, with the item's own tooltip: without its line about what a click does ("[Click to Destroy]"),
// which is the last text the game gives its tooltip call.
function askPicture(src, tip) {
  const im = document.createElement('img');
  im.src = src;
  if (tip) im.setAttribute('onmouseover', tip.replace(/'(?:[^'\\]|\\.)*\[Click(?:[^'\\]|\\.)*'(\s*\))/i, "''$1"));
  return im;
}

// Destroying several components at once (on the profile and in the backpack dialog). Ctrl+Click selects one, Shift+Click everything from the last one clicked to
// this one; while something is selected a plain click selects too, so no component is destroyed by a slip. The game has no command for
// several: the Destroy button sends each one's own, all at once. The selection is the cells marked `sel`, so new cells start empty.
const COMP_FORM = 'component-action-';
let compLast = ''; // the component Shift+Click selects from

// the form of a component: the one of the page the cells were last read from, which has the newest one-time values
export const compForm = (id) => (BP.compDoc && BP.compDoc.getElementById(id)) || document.getElementById(id);

function compId(cell) {
  const b = cell.querySelector('button[form^="' + COMP_FORM + '"]');
  if (b) return b.getAttribute('form').slice(COMP_FORM.length);
  const a = cell.querySelector('a[href*="subcmd=destroycomponent"]');
  return ((a && a.getAttribute('href').match(/component_id=(\d+)/)) || [])[1] || '';
}

function compSync(box) {
  const picked = [...box.querySelectorAll('.cs1.sel')];
  let bar = box.querySelector('.comp-act');
  if (!bar) {
    bar = mel('div', 'comp-act');
    bar.innerHTML = '<b class="cnt"></b><a href="#" data-c="clear">clear</a><input type="button" class="custombutton bp-del" data-c="destroy" value="Destroy">';
    box.append(bar);
  }
  bar.hidden = !picked.length;
  bar.querySelector('.cnt').textContent = picked.length + ' selected';
  box.classList.toggle('picking', !!picked.length);
}

// A click in the components. True when it was a click of the selection (nothing else is to be done with it).
export function compPick(e) {
  const t = e.target;
  const box = t.closest('.comp');
  if (!box || e.button) return false;
  const act = t.closest('[data-c]');
  if (act) {
    e.preventDefault();
    if (act.dataset.c === 'destroy') compDestroyAsk(box);
    else { box.querySelectorAll('.cs1.sel').forEach((c) => c.classList.remove('sel')); compSync(box); }
    return true;
  }
  const cell = t.closest('.cs1');
  const id = cell && compId(cell);
  const keys = e.ctrlKey || e.metaKey || e.shiftKey;
  if (!id || (!keys && !box.querySelector('.cs1.sel'))) return false; // a plain click with nothing selected: as in the game
  e.preventDefault();
  const cells = [...box.querySelectorAll('.cs1')].filter(compId);
  const from = e.shiftKey ? cells.findIndex((c) => compId(c) === compLast) : -1;
  if (from >= 0) {
    const to = cells.indexOf(cell);
    cells.slice(Math.min(from, to), Math.max(from, to) + 1).forEach((c) => c.classList.add('sel'));
  } else cell.classList.toggle('sel');
  if (cell.classList.contains('sel')) compLast = id;
  compSync(box);
  return true;
}

function compDestroyAsk(box) {
  // what is to be sent is read now: it is what the question shows
  const list = [...box.querySelectorAll('.cs1.sel')].map((c) => {
    const id = compId(c);
    const form = compForm(COMP_FORM + id);
    const a = c.querySelector('a[href*="subcmd=destroycomponent"]');
    const img = c.querySelector('img');
    return { id, href: form ? postHref(form) : a ? a.getAttribute('href') : '', src: img ? img.src : '', tip: img ? img.getAttribute('onmouseover') : '' };
  }).filter((c) => c.href);
  if (!list.length) return;
  const body = mel('div');
  body.append(mel('div', '', 'Destroy ' + list.length + ' selected component' + (list.length === 1 ? '' : 's') + '? This cannot be undone.'));
  const row = mel('div', 'mm-th');
  list.forEach((c) => row.append(askPicture(c.src, c.tip)));
  body.append(row);
  mModal('Destroy components', body, [{ text: 'Cancel' }, { text: 'Destroy', cls: 'bp-del', fn: () => compDestroyAll(list) }]);
}

async function compDestroyAll(list) {
  if (!BP.box) return;
  bpBusy(true);
  const cnt = document.querySelector(':is(#ssh-prof,#ssh-mm) .comp-act .cnt');
  if (cnt) cnt.textContent = 'Destroying ' + list.length + '...';
  let failed = 0;
  let why = '';
  await Promise.all(list.map(async (c) => {
    try {
      const res = await fetch(c.href, { credentials: 'same-origin' });
      const text = await res.text();
      const answer = parseHtml(text);
      // a refusal of the request itself (a 409, say) is a short plain text, not a message box of the game
      if (!res.ok) { failed++; why = answer.body.textContent.trim().slice(0, 240); } else if (bpBad(answer)) { failed++; why = bpNote(answer); }
    } catch (e) { failed++; why = 'The request failed.'; }
  }));
  if (!(await bpLoad(BP.url))) return;
  // the ones the page still shows were not destroyed, whatever their answers said
  failed = Math.max(failed, list.filter((c) => document.querySelector(':is(#ssh-prof,#ssh-mm) .comp [form="' + COMP_FORM + c.id + '"]')).length);
  bpMsg(failed ? failed + ' component' + (failed === 1 ? '' : 's') + ' could not be destroyed.' + (why ? ' ' + why : '') : 'Destroyed ' + list.length + ' component' + (list.length === 1 ? '' : 's') + '.', !!failed);
}

// Send a form post; resolves to the game's message ('' if none) or null when the request failed.
async function bpPost(fields) {
  bpBusy(true);
  try {
    const res = await fetch('index.php', { method: 'POST', body: fields, credentials: 'same-origin' });
    return bpNote(parseHtml(await res.text()));
  } catch (e) {
    bpBusy(false);
    bpMsg('The request failed.', true);
    return null;
  }
}

// The same fields the game's own backpack form sends (move / combine / split), or the drop form (destroy).
function bpFields(kind, ids, to, qty) {
  const f = new URLSearchParams();
  f.append('cmd', 'profile');
  const val = (i) => { const it = BP.data.items.find((x) => x.inv === i); return it && it.val ? it.val : i; };
  if (BP.data.actor) f.append('actor_id', BP.data.actor);
  if (kind === 'destroy') {
    f.append('subcmd', 'dodropitems');
    f.append('folder_id', BP.data.cur);
    ids.forEach((i) => f.append('removeIndex[]', val(i)));
    return f;
  }
  f.append('subcmd', 'backpackaction');
  ids.forEach((i) => f.append('folderItem[]', val(i)));
  f.append('folderSelectBox', to);
  f.append('split_amount', qty);
  f.append('submit', { go: 'Go', combine: 'Combine Selected', split: 'Split Selected' }[kind]);
  return f;
}

async function bpAct(kind) {
  const ids = [...BP.sel];
  if (!ids.length) return;
  const to = BP.box.querySelector('.bp-to').value;
  const qty = BP.box.querySelector('.bp-qty').value.trim();
  if (kind === 'go' && to.split(':')[0] === BP.data.cur) { bpMsg('Pick another folder to move the items to.', true); return; }
  if (kind === 'split' && !/^\d+$/.test(qty)) { bpMsg('Enter how many to split off.', true); BP.box.querySelector('.bp-qty').focus(); return; }
  const note = await bpPost(bpFields(kind, ids, to, qty));
  if (note !== null) await bpLoad(BP.url, note || 'Done.');
}

async function bpDestroy(ids) {
  const note = await bpPost(bpFields('destroy', ids));
  if (note === null) return;
  if (!(await bpLoad(BP.url))) return;
  const left = ids.filter((i) => BP.data.items.some((x) => x.inv === i)).length;
  bpMsg(left ? left + ' item' + (left === 1 ? '' : 's') + ' could not be destroyed.' + (note ? ' ' + note : '') : 'Destroyed ' + ids.length + ' item' + (ids.length === 1 ? '' : 's') + '.', !!left);
}

function bpDestroyAsk() {
  const ids = [...BP.sel];
  if (!ids.length) return;
  const body = mel('div');
  body.append(mel('div', '', 'Destroy ' + ids.length + ' selected item' + (ids.length === 1 ? '' : 's') + '? This cannot be undone.'));
  const row = mel('div', 'mm-th');
  BP.data.items.filter((i) => BP.sel.has(i.inv)).forEach((i) => row.append(askPicture(i.src, i.tip)));
  body.append(row);
  mModal('Destroy items', body, [{ text: 'Cancel' }, { text: 'Destroy', cls: 'bp-del', fn: () => bpDestroy(ids) }]);
}

// Extracting several resources at once. The game has no command for several: each one's own is sent, all at once, and a dialog shows
// what the game answers for each, as the answers arrive. The bag is read again when they all have.
async function bpExtract() {
  const list = extractable();
  if (!list.length) return;
  const many = (n) => n + ' item' + (n === 1 ? '' : 's');
  const body = mel('div', 'mm-ex');
  const head = mel('div', 'mm-h');
  const rows = mel('div', 'rs');
  body.append(head, rows);
  const lines = list.map((i) => {
    const line = mel('div', 'l wait');
    const text = mel('span', '', 'Extracting...');
    line.append(askPicture(i.src, i.tip), text);
    rows.append(line);
    return { line, text };
  });
  let done = 0;
  const count = () => { head.textContent = 'Extracting ' + many(list.length) + ': ' + done + ' / ' + list.length; };
  const say = (l, text, bad) => { l.text.textContent = text; l.line.className = 'l' + (bad ? ' bad' : ''); };
  count();
  mModal('Extract components', body, [{ text: 'Close' }]);
  bpBusy(true);
  const ok = new Array(list.length).fill(false);
  await Promise.all(list.map(async (i, n) => {
    try {
      const res = await fetch(i.href, { credentials: 'same-origin' });
      const answer = parseHtml(await res.text());
      // a refusal of the request itself (a 409, say) is a short plain text, not a message box of the game
      const note = res.ok ? bpNote(answer) : answer.body.textContent.trim().slice(0, 240);
      ok[n] = res.ok && !bpBad(answer);
      say(lines[n], note || (ok[n] ? 'Done.' : 'The game did not do it.'), !ok[n]);
    } catch (e) { say(lines[n], 'The request failed.', true); }
    done++;
    count();
  }));
  const loaded = await bpLoad(BP.url);
  // an item the bag still shows was not extracted, whatever its answer said
  if (loaded) list.forEach((i, n) => { if (ok[n] && BP.data.items.some((x) => x.inv === i.inv)) { ok[n] = false; say(lines[n], 'Still in the backpack. ' + lines[n].text.textContent, true); } });
  const got = ok.filter(Boolean).length;
  head.textContent = 'Extracted ' + got + ' of ' + many(list.length) + (got < list.length ? ', ' + (list.length - got) + ' not' : '') + '.';
}

function bpSettings() {
  const body = mel('div');
  body.innerHTML = '<div class="mm-h">Item size</div>' + BP_SIZES.map((v) => '<label class="mm-o"><input type="radio" name="bpsize" value="' + v + '"' + (S.bp.size === v ? ' checked' : '') + '> ' + v + '%' + (v === 100 ? ' (original size)' : '') + '</label>').join('');
  body.addEventListener('change', (e) => {
    const v = +e.target.value;
    if (!BP_SIZES.includes(v)) return;
    S.bp.size = v;
    store.set('bp', S.bp);
    bpApplySize();
  });
  mModal('Backpack settings', body, [{ text: 'Close' }]);
}

export function bpHeadBtns() {
  const d = mel('div', 'hb');
  d.innerHTML = '<button type="button" data-hb="settings" title="Backpack settings">' + BP_ICON.gear + '</button><button type="button" data-hb="refresh" title="Refresh the backpack">' + BP_ICON.refresh + '</button>';
  d.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !BP.box) return;
    if (b.dataset.hb === 'settings') bpSettings(); else bpLoad(BP.url);
  });
  return d;
}

// The backpack in a dialog (the world page's backpack button): the profile page is read, and the same app as on the profile is built
// from its backpack section: folders, pages, selecting, move / combine / split / destroy, use and equip. It opens on the folder last used.
export async function bpPopup(host, onChange) {
  let box = null;
  let doc = null;
  try {
    doc = await fetchDoc('index.php?cmd=profile');
    const s = secFromDoc(doc, 'backpack');
    BP.restored = false;
    box = s ? pfBack(s.rows) : null;
  } catch (e) { box = null; }
  host.textContent = '';
  if (!box) { host.textContent = 'Could not load the backpack.'; return false; }
  const top = mel('div', 'bp-top');
  top.append(bpHeadBtns());
  host.append(top, box);
  // the components under the bag, as on the profile page (a click destroys one, the page links page through them)
  const cs = secFromDoc(doc, 'components');
  const comp = cs && pfComp(cs.rows);
  BP.compDoc = doc; // the page the component buttons' forms are in
  if (comp) {
    comp.classList.add('bd');
    compSync(comp); // the dialog keeps the room of the Destroy bar: it is centred, and growing would move the components under the pointer
    const sec = mel('div', 'sec s-components');
    sec.append(mel('div', 'qb-sh', 'Components'), comp);
    host.append(sec);
  }
  // no text selection while Shift / Ctrl select components
  host.addEventListener('mousedown', (e) => { if ((e.shiftKey || e.ctrlKey || e.metaKey) && e.target.closest && e.target.closest('.comp')) e.preventDefault(); });
  host.addEventListener('click', (e) => {
    if (e.target && typeof e.target.closest === 'function' && compPick(e)) return; // selecting components to destroy
    // a component is a button of a POST form now: the form is in the fetched page (not in this one), so its fields are read from there
    const cb = e.target && typeof e.target.closest === 'function' ? e.target.closest('.comp button[form^="component-action"]') : null;
    const fc = cb && BP.compDoc && BP.compDoc.getElementById(cb.getAttribute('form'));
    if (fc && !e.button && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); compDestroy(postHref(fc)); return; }
    const ca = e.target && typeof e.target.closest === 'function' ? e.target.closest('.comp a[href]') : null;
    if (!ca || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const h = ca.getAttribute('href') || '';
    if (/subcmd=destroycomponent/.test(h)) { e.preventDefault(); compDestroy(h); } else if (/component_page=/.test(h)) { e.preventDefault(); compLoad(h); }
  });
  BP.onChange = onChange || null;
  return true;
}

export function pfBack(rows) {
  const d = bpParse(rows);
  if (!d.items.length && !d.folders.length) return null;
  const box = mel('div', 'bp');
  BP.box = box;
  BP.data = d;
  BP.sel = new Set();
  BP.last = '';
  const pm = location.search.match(/backpack_page=(\d+)/);
  BP.url = 'index.php?cmd=profile&folder_id=' + d.cur + (pm ? '&backpack_page=' + pm[1] : '');
  box.addEventListener('change', (e) => {
    const ck = e.target.closest && e.target.closest('.bp-ck');
    if (!ck) return;
    if (ck.checked) { BP.sel.add(ck.dataset.inv); BP.last = ck.dataset.inv; } else BP.sel.delete(ck.dataset.inv);
    bpSync();
  });
  // no text selection or link drag while Shift / Ctrl select
  box.addEventListener('mousedown', (e) => { if ((e.shiftKey || e.ctrlKey || e.metaKey) && e.target.closest && e.target.closest('.bp-c')) e.preventDefault(); });
  box.addEventListener('click', (e) => {
    const t = e.target;
    if (!t || typeof t.closest !== 'function') return;
    // Ctrl+Click selects the item instead of using it; Shift+Click selects everything from the last selected item to this one
    const cell = t.closest('.bp-c:not(.empty)');
    if (cell && !t.closest('.bp-ck') && !e.button && (e.ctrlKey || e.metaKey || e.shiftKey)) {
      e.preventDefault();
      const cks = [...box.querySelectorAll('.bp-c:not(.empty) .bp-ck')];
      const me = cell.querySelector('.bp-ck');
      const from = e.shiftKey ? cks.findIndex((c) => c.dataset.inv === BP.last) : -1;
      if (from >= 0) {
        const to = cks.indexOf(me);
        cks.slice(Math.min(from, to), Math.max(from, to) + 1).forEach((c) => { c.checked = true; BP.sel.add(c.dataset.inv); });
      } else {
        me.checked = !me.checked;
        if (me.checked) BP.sel.add(me.dataset.inv); else BP.sel.delete(me.dataset.inv);
      }
      if (me.checked) BP.last = me.dataset.inv;
      bpSync();
      return;
    }
    const ua = t.closest('.bp-c a[href]');
    if (ua && /subcmd=(use|equip)item|ssh_post=1/.test(ua.getAttribute('href') || '')) { // use, equip, extract, ...: any item action is a POST form now
      if (!e.button && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); bpUse(ua); }
      return;
    }
    const fa = t.closest('a[data-folder]');
    if (fa) { e.preventDefault(); bpLoad('index.php?cmd=profile&folder_id=' + fa.dataset.folder); return; }
    const pa = t.closest('a[data-href]');
    if (pa) { e.preventDefault(); bpLoad(pa.dataset.href); return; }
    const ac = t.closest('[data-a]');
    if (!ac) return;
    e.preventDefault();
    const a = ac.dataset.a;
    if (a === 'clear') { BP.sel.clear(); BP.last = ''; box.querySelectorAll('.bp-ck').forEach((c) => { c.checked = false; }); bpSync(); } else if (a === 'destroy') bpDestroyAsk(); else if (a === 'extract') bpExtract(); else bpAct(a);
  });
  bpRender();
  // The page always loads with the Main folder; open the one that was open last instead (once per page load).
  if (!BP.restored) {
    BP.restored = true;
    const last = String(store.get('bpFolder', d.cur));
    if (last !== d.cur && !/[?&]folder_id=/.test(location.search) && d.folders.some((f) => f.id === last)) setTimeout(() => bpLoad('index.php?cmd=profile&folder_id=' + last), 0);
  }
  return box;
}

SSH.bp = { BP, bpFields, bpUse, gAlerts, alertModal, refreshProfile, csOpen, csFields };
