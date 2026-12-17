import { decorateHeader, grabVars, setHeaderFrom } from '../banner.js';
import { SSH } from '../core/constants.js';
import { fetchText, isTravel, navigate } from '../core/net.js';
import { pageParts } from '../core/page.js';
import { S } from '../core/state.js';
import { store } from '../core/storage.js';
import { parseHtml, sleep } from '../core/util.js';
import { buildWorldPage } from '../layout/worldpage.js';
import { initPathfinder } from '../pathfinder/panel.js';
import { renderActions } from './actionlist.js';
import { loadDoppler, titanId } from './behemoths.js';
import { renderOverlays, renderWorld } from './map.js';
import { parseAreaMap, parseAreaUrl, parseLoc, parseMoves } from './parsing.js';
import { learnFrom } from './pathfinding.js';
import { attachViewer } from './viewer.js';

async function ensureArea() {
  if (S.areas.has(S.loc.area)) return true;
  if (!S.areaUrl) return false;
  try {
    const cached = store.get('area:' + S.loc.area, null);
    if (cached && cached.v === 3 && cached.a) {
      S.areas.set(S.loc.area, cached.a);
      return true;
    }
    const html = await fetchText(S.areaUrl);
    const a = parseAreaMap(html);
    if (!a) return false;
    S.areas.set(S.loc.area, a);
    store.set('area:' + S.loc.area, { v: 3, a: { ...a, ov: [] } }); // the tiles are kept; what stands on them is read again (see loadOverlays)
    return true;
  } catch (e) {
    return false;
  }
}

// What stands on the tiles of the area (behemoths ...) is read again from the area's map page: at most once in 45 seconds for an area, and
// the map shows it once it has arrived. A cached area has none until then.
const OV_EVERY = 45000;
export async function loadOverlays() {
  const area = S.areas.get(S.loc.area);
  if (!area || !S.areaUrl || area.ovBusy || Date.now() - (area.ovT || 0) < OV_EVERY) return;
  area.ovBusy = true;
  try {
    const a = parseAreaMap(await fetchText(S.areaUrl));
    if (a && a.cols === area.cols && a.rows === area.rows) {
      area.ov = a.ov;
      area.ovT = Date.now();
      renderOverlays();
      if (a.ov.some((o) => titanId(o.u))) { try { area.titans = await loadDoppler(); } catch (e) { /* the tooltip says only "Behemoth" */ } } // who the behemoths are
    }
  } catch (e) { /* the next move asks again */ }
  area.ovBusy = false;
}

// After a fight in an area that has a behemoth: it may be the one that died, and the next one is somewhere else. The map is read again now and
// once more a few seconds later (the game may need a moment to place the new one).
export function refreshTitans() {
  const area = S.areas.get(S.loc && S.loc.area);
  if (!area || !(area.ov || []).some((o) => titanId(o.u))) return;
  [0, 4000].forEach((ms) => setTimeout(() => { area.ovT = 0; loadOverlays(); }, ms));
}

export function read(doc) {
  const loc = parseLoc(doc);
  const td = doc.querySelector('td[background*="coord_bg"]');
  const bg = td ? (td.getAttribute('background') || '').replace(/^http:/, 'https:') : '';
  return { loc, moves: loc ? parseMoves(doc, loc) : [], areaUrl: parseAreaUrl(doc), bg };
}

// Copies the parts of a freshly fetched page that change (header stats and the centre column).
export function swapIn(doc) {
  const cur = pageParts();
  const nxt = pageParts(doc);
  if (!cur || !nxt) return false;
  const keep = S.viewer && S.viewer.parentNode ? S.viewer : null;
  if (keep) keep.parentNode.removeChild(keep);
  // The area chat's frame loads its page, scripts and styles as soon as it is put in. The page has it twice (the game's own, hidden
  // once the Modern layout has rebuilt the page, and the copy in the Location panel), so it is put in without an address and only
  // the frames that are shown get it (see startFrames).
  nxt.body.querySelectorAll('iframe[src]').forEach((f) => { f.setAttribute('data-ssh-src', f.getAttribute('src')); f.removeAttribute('src'); });
  setHeaderFrom(cur, nxt);
  cur.body.innerHTML = nxt.body.innerHTML;
  decorateHeader();
  return true;
}

// The frames that swapIn left without an address: those in the game's own table, hidden by the Modern layout, stay empty.
function startFrames() {
  document.querySelectorAll('iframe[data-ssh-src]').forEach((f) => {
    if (f.closest('[data-ssh-orig]') && document.getElementById('ssh-wp')) return;
    f.setAttribute('src', f.getAttribute('data-ssh-src'));
    f.removeAttribute('data-ssh-src');
  });
}

export async function show(info, prev) {
  S.loc = info.loc;
  S.locBg = info.bg;
  S.pan = { x: 0, y: 0 };
  S.moves = info.moves;
  if (info.areaUrl) S.areaUrl = info.areaUrl;
  const ok = (await ensureArea()) && attachViewer();
  if (ok) initPathfinder();
  if (!ok) return false;
  if (S.layout === 'modern') buildWorldPage(); // the Modern layout: the page content as divs, with the viewer in it
  learnFrom();
  if (prev) {
    // The viewer was re-inserted, which resets CSS transitions: put it back where it was,
    // force a reflow, then let renderWorld() move it so the map slides.
    const w = S.viewer.querySelector('#ssh-world');
    const me = S.viewer.querySelector('#ssh-me');
    if (w && me && prev.t) {
      w.style.transform = prev.t;
      me.style.left = prev.l;
      me.style.top = prev.tp;
      void w.offsetWidth;
    }
    if (prev.sy !== undefined) window.scrollTo(window.scrollX, prev.sy);
  }
  startFrames();
  S.slide = !!(prev && prev.t) && S.cfg.slide;
  renderWorld();
  renderActions();
  loadOverlays();
  return true;
}

// Puts the text of a world page in place of the current one (header, map, actions). False when it is not a normal world page.
export async function applyHtml(html) {
  grabVars(html);
  const doc = parseHtml(html);
  const info = read(doc);
  const pw = S.viewer && S.viewer.querySelector('#ssh-world');
  const pm = S.viewer && S.viewer.querySelector('#ssh-me');
  const prev = pw && pm ? { t: pw.style.transform, l: pm.style.left, tp: pm.style.top, sy: window.scrollY } : null;
  return !!(info.loc && doc.getElementById('mapDiv') && swapIn(doc) && (await show(info, prev)));
}

const WORLD = 'index.php?cmd=world';

// A move: the game answers the POST with a redirect to the world page. The redirect is not followed (the browser would ask for the world
// page only after the POST, and the page it gets is not used); the world page is asked for once the move request is over. Asking
// earlier does not help (measured): the game answers the requests of one player one after the other, so an early world request waits
// for the move and is then refused with a 409 ("Your location changed. Reload the world."), which was a wasted request that also
// held up the real one. Should a 409 come anyway (the game still busy) it is asked again after a moment. A message of the game in the
// answer of the move itself (not enough energy ...) is the page that is used.
const RETRY_AFTER = 150;
const RETRIES_MAX = 6;

async function travel(url) {
  const t0 = performance.now();
  const ms = () => Math.round(performance.now() - t0);
  let answer = null; // the page the move request itself answered with
  let postKind = '';
  try {
    const r = await fetch(url, { credentials: 'same-origin', redirect: 'manual' });
    postKind = r.type + ' ' + r.status;
    if (r.type !== 'opaqueredirect' && r.status < 300) answer = await r.text();
  } catch (e) {
    throw new Error('move failed');
  }
  const postEnd = ms();
  let html = answer;
  const statuses = [];
  for (let i = 0; html === null && i < RETRIES_MAX; i++) {
    const res = await fetch(WORLD, { credentials: 'same-origin' });
    statuses.push(res.status);
    if (res.ok) html = await res.text();
    else if (res.status === 409) await sleep(RETRY_AFTER);
    else break;
  }
  if (html === null) html = await fetchText(WORLD); // whatever the world page says now
  if (S.cfg.moveLog) console.log('[Sigmastorm Helper] move timing (ms from sending the move): the move request finished at ' + postEnd + ' (' + postKind + '); the page was ready at ' + ms() + '; world requests: ' + (statuses.join(', ') || 'none'));
  return html;
}

// Loads a world page in the background and swaps the map in place. `init` is extra fetch options (a POST for stairways) and
// `fallback(html)` what to do when the answer is not a normal world page (default: let the browser open the address); html is
// the answer, empty when the request itself failed.
export async function go(href, init, fallback) {
  if (S.busy || S.pending) return;
  S.busy = true;
  S.viewer && S.viewer.classList.add('ssh-busy');
  S.results = [];
  renderActions('Moving...');
  let moved = false; // a move was sent in the background (see travel)
  try {
    const url = new URL(href, location.href).href;
    moved = !init && isTravel(new URL(url));
    const html = moved ? await travel(url) : await (await fetch(url, Object.assign({ credentials: 'same-origin' }, init))).text();
    if (!(await applyHtml(html))) {
      if (fallback) fallback(html); else navigate(moved ? WORLD : url); // not a normal world page: let the browser handle it (a move was sent already: not again)
      return;
    }
  } catch (e) {
    if (fallback) fallback(); else navigate(moved ? WORLD : href);
  } finally {
    S.busy = false;
    S.viewer && S.viewer.classList.remove('ssh-busy');
  }
}

SSH.go = go;
