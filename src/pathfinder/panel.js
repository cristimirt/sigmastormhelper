// Sigmastorm Path Finder: a button on the map opens a panel where you search an area by name or level and it shows the
// shortest way from where you stand (stairs, world maps, portals). The route data is route.json of the website.
import { S } from '../core/state.js';
import { store } from '../core/storage.js';
import { floatPanel } from '../layout/floating.js';
import { create } from './route.js';
import { liveWalk, startsOnTile, stepMain, stepShort } from './steptext.js';
import { esc } from '../core/util.js';
import { addStyle } from '../game/styles.js';

const SITE = 'https://cristimirt.github.io/sspathfinder/';

const st = { open: false, dest: '', mode: 'name', router: null, error: '', loading: null, route: null, here: null, key: null, tile: null, timer: 0, sugg: [], active: 0 };

const siteUrl = () => store.get('pfurl', '') || SITE; // `SSH_pfurl` in localStorage points it elsewhere (a local copy of the website)

function loadRouter() {
  st.error = '';
  st.loading = (async () => {
    const url = siteUrl() + 'route.json';
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      st.router = create(await r.json());
    } catch (e) {
      st.error = 'Could not load the map data (' + e.message + ') from ' + url;
    }
    st.loading = null;
    recompute();
    draw();
  })();
  return st.loading;
}

// The route data for other parts of the helper (the stairs on the map): loaded once, null when it cannot be.
let tried = false;
export function getRouter() {
  if (st.router) return Promise.resolve(st.router);
  if (!st.loading && !tried) { tried = true; loadRouter(); }
  return (st.loading || Promise.resolve()).then(() => st.router);
}

function recompute() {
  st.route = null;
  const { router, dest, here, tile } = st;
  if (!router || !dest || !here || !router.byName[dest] || here.name === dest) return;
  st.route = router.findRoute(here.name, dest, tile, S.plevel); // only areas of the player's level or lower (S.plevel is 0 while it is not known: no limit)
}

// The character's level changed (read from the profile): the way is worked out again
export function pfLevelChanged() {
  if (!st.open || !st.router) return;
  recompute();
  draw();
}

// Called after every move (renderWorld) and when the panel opens: re-plans when the area changed, later when the tile did.
export function pfUpdate() {
  if (S.loc) store.set('lastloc', S.loc); // where the Path Finder starts on a page that has no map (a Transit Portal page)
  if (!st.open || !st.router || !S.loc) return;
  const area = st.router.byName[S.loc.area] || null;
  const tile = S.loc.x == null ? null : [S.loc.x, S.loc.y]; // a world map has no tile
  const key = area ? area.name : '?' + S.loc.area;
  const moved = !st.tile || !tile || st.tile[0] !== tile[0] || st.tile[1] !== tile[1];
  st.tile = tile;
  clearTimeout(st.timer);
  if (key !== st.key) {
    st.key = key;
    st.here = area;
    st.route = null;
    recompute();
    draw();
  } else if (moved) {
    draw(); // the step shown follows you right away; the way itself is worked out again once you stand still
    st.timer = setTimeout(() => { recompute(); draw(); }, 450);
  }
}

// "120" is one level, "100-120" (or "100 120") a range
function byLevel(text) {
  const n = text.match(/\d+/g);
  if (!n) return [];
  const lo = Math.min(+n[0], +n[n.length - 1]);
  const hi = Math.max(+n[0], +n[n.length - 1]);
  return st.router.realms.filter((a) => a.level >= lo && a.level <= hi).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
}

function setDest(name) {
  st.dest = name || '';
  store.set('pfdest', st.dest);
  recompute();
  draw();
}

function suggest(input) {
  const q = input.value;
  if (!st.router || !q.trim()) st.sugg = [];
  else st.sugg = st.mode === 'level' ? byLevel(q) : st.router.search(q, 8);
  st.active = 0;
  drawSugg();
}

function drawSugg() {
  const ul = document.querySelector('#ssh-pf .sg');
  if (!ul) return;
  ul.hidden = !st.sugg.length;
  ul.innerHTML = st.sugg.map((a, i) => '<li data-n="' + esc(a.name) + '"' + (i === st.active ? ' class="on"' : '') + '>' + esc(a.name) +
    '<span>' + (a.kind === 'master' ? 'World map' : 'Lv ' + a.level) + '</span></li>').join('');
}

// A small "W" that opens a zone's wiki page. The data names the page when the wiki calls the zone differently.
function wikiLink(name) {
  const a = st.router && st.router.byName[name];
  const page = encodeURIComponent(((a && a.wiki) || name).replace(/ /g, '_'));
  return ' <a class="wk" href="https://sigmastorm2.fandom.com/wiki/' + page + '" target="_blank" rel="noopener" title="Open ' + esc(name) + ' on the wiki">W</a>';
}

// On a Transit Portal page: `fn` is told where to teleport (a world map's name) each time the panel is drawn, '' when the way does not
// start with this portal or the panel is closed.
let portalWatch = null;
export function watchPortal(fn) {
  portalWatch = fn;
  draw();
}
const teleportTo = () => (st.open && st.route && st.route[0] && st.route[0].edge.kind === 'portal' ? st.route[0].edge.to : '');

function bodyHtml() {
  const { router, dest, here, route } = st;
  if (!dest) return '<div class="m">' + (st.mode === 'level' ? 'Type a level above, then pick one of its areas.' : 'Type an area name above to see the way there.') + '</div>';
  if (st.error) return '<div class="m er">' + esc(st.error) + '<br><a href="#" data-a="retry">Try again</a></div>';
  if (!router) return '<div class="m">Loading the map data…</div>';
  const to = router.byName[dest];
  if (!to) return '<div class="m er">“' + esc(dest) + '” is not in the map data.</div>';
  let h = '<div class="ds">Going to <b>' + esc(to.name) + '</b> <span>Lv ' + to.level + '</span>' + wikiLink(to.name) + '</div>';
  if (!here) return h + '<div class="m">Your current area is not in the map data' + (S.loc ? ' (' + esc(S.loc.area) + ')' : '') + '.</div>';
  if (here.name === to.name) return h + '<div class="dn">You have arrived.</div>';
  if (!route || !route.length) {
    // too high for the character: the area itself, or (when the way only goes through one) there is no way at all
    const high = S.plevel > 0 && [here, to].filter((x) => x.kind === 'realm' && x.level > S.plevel);
    return h + '<div class="m er">' + (high && high.length
      ? high.map((x) => '<b>' + esc(x.name) + '</b> needs level ' + x.level).join(' and ') + ', above your level (' + S.plevel + ').'
      : 'No known way from <b>' + esc(here.name) + '</b>' + (S.plevel > 0 ? ' using only areas of level ' + S.plevel + ' or lower' : ' in this data') + '.') + '</div>';
  }
  const first = route[0];
  const walk = liveWalk(first, st.tile);
  const moves = Math.max(0, Math.round(route.total - first.walk + walk));
  const atPortal = !!portalWatch && first.edge.kind === 'portal'; // you are looking at this portal's list: say what to pick in it
  const m = atPortal ? { lead: 'Teleport from this portal to', main: stepMain(router, first).main, sub: 'Travel Here in the highlighted row' } : stepMain(router, first);
  h += '<div class="ct"><b>' + route.length + '</b> step' + (route.length === 1 ? '' : 's') + ' · about <b>' + moves + '</b> moves</div>';
  h += '<div class="nx"><div class="in">Next, in ' + esc(first.from) + wikiLink(first.from) + '</div>' + (m.lead ? '<div class="ld">' + esc(m.lead) + '</div>' : '') +
    '<div class="bg">' + esc(m.main) + wikiLink(first.edge.to) + '</div>' + (m.sub ? '<div class="sb">' + esc(m.sub) + '</div>' : '') +
    (first.edge.note ? '<div class="nt">' + esc(first.edge.note) + '</div>' : '');
  if (startsOnTile(first) && !atPortal) h += walk === 0 ? '<div class="aw hr">You are on the tile</div>' : '<div class="aw">' + walk + ' move' + (walk === 1 ? '' : 's') + ' away</div>';
  h += '</div>';
  if (route.length > 1) {
    h += '<ol class="rs" start="2">' + route.slice(1).map((s) => '<li><span>' + esc(s.from) + '</span>' + esc(stepShort(router, s)) + wikiLink(s.edge.to) + '</li>').join('') + '</ol>';
  }
  return h;
}

function draw() {
  const p = document.getElementById('ssh-pf');
  if (!p) return;
  p.hidden = !st.open;
  const b = document.getElementById('ssh-pfbtn');
  if (b) b.classList.toggle('on', st.open);
  p.querySelector('.bd').innerHTML = bodyHtml();
  const area = st.here ? st.here.name : S.loc && S.loc.area; // the website opens on the area you are in
  p.querySelector('.ft a').href = siteUrl() + (area ? '#area=' + encodeURIComponent(area) : '');
  if (portalWatch) portalWatch(teleportTo());
}

function ensurePanel() {
  let p = document.getElementById('ssh-pf');
  if (p) return p;
  p = document.createElement('div');
  p.id = 'ssh-pf';
  p.hidden = true;
  p.innerHTML = '<div class="hd">Path Finder<span class="x" title="Close">&times;</span></div>' +
    '<div class="md"><button type="button" data-m="name">Name</button><button type="button" data-m="level">Level</button></div>' +
    '<div class="sr"><input type="text" autocomplete="off" spellcheck="false"><button type="button" class="cl" title="Clear the destination">Clear</button><ul class="sg" hidden></ul></div>' +
    '<div class="bd"></div>' +
    '<div class="ft"><a target="_blank" rel="noopener">Sigmastorm Path Finder website ↗</a></div>';
  document.body.appendChild(p);
  const input = p.querySelector('input');
  const setMode = (m) => {
    st.mode = m;
    p.querySelectorAll('.md button').forEach((b) => b.classList.toggle('on', b.dataset.m === m));
    input.placeholder = m === 'level' ? 'Level, e.g. 120 or 100-120' : 'Where to? e.g. Data Store';
    input.inputMode = m === 'level' ? 'numeric' : 'text';
  };
  setMode('name');
  p.querySelector('.md').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.dataset.m === st.mode) return;
    setMode(b.dataset.m);
    input.value = '';
    st.sugg = [];
    drawSugg();
    draw();
  });
  // typing here must not walk the character: the game listens to the keyboard on the whole page
  ['keydown', 'keyup', 'keypress'].forEach((t) => input.addEventListener(t, (e) => e.stopPropagation()));
  input.addEventListener('input', () => suggest(input));
  input.addEventListener('focus', () => suggest(input));
  input.addEventListener('blur', () => setTimeout(() => { st.sugg = []; drawSugg(); }, 150));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!st.sugg.length) return;
      e.preventDefault();
      st.active = (st.active + (e.key === 'ArrowDown' ? 1 : st.sugg.length - 1)) % st.sugg.length;
      drawSugg();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const pick = st.sugg.length ? st.sugg[st.active].name : st.mode === 'name' && st.router && st.router.byName[input.value.trim()] ? input.value.trim() : '';
      if (pick) { input.value = pick; st.sugg = []; drawSugg(); setDest(pick); }
    } else if (e.key === 'Escape') {
      st.sugg = [];
      drawSugg();
    }
  });
  // mousedown, so it happens before the input loses focus
  p.querySelector('.sg').addEventListener('mousedown', (e) => {
    const li = e.target.closest('li');
    if (!li) return;
    e.preventDefault();
    input.value = li.dataset.n;
    st.sugg = [];
    drawSugg();
    setDest(li.dataset.n);
  });
  p.querySelector('.cl').addEventListener('click', () => { input.value = ''; st.sugg = []; drawSugg(); setDest(''); });
  p.querySelector('.x').addEventListener('click', closePanel);
  p.querySelector('.bd').addEventListener('click', (e) => {
    if (e.target.closest('[data-a="retry"]')) { e.preventDefault(); loadRouter(); draw(); }
  });
  input.value = st.dest;
  // draggable anywhere on the page, like the Action List
  floatPanel(p, { key: 'pfpos', skip: '.x', home: (r) => ({ x: Math.max(8, r.left + window.scrollX + 38), y: Math.max(8, r.top + window.scrollY + 76) }) });
  return p;
}

function openPanel() {
  st.open = true;
  store.set('pfopen', true);
  ensurePanel();
  st.key = null;
  draw();
  if (st.router) pfUpdate();
  else if (!st.loading) loadRouter().then(() => { st.key = null; pfUpdate(); });
}

function closePanel() {
  st.open = false;
  store.set('pfopen', false);
  clearTimeout(st.timer);
  draw();
}

// The button of the map's top row; clicking it opens or closes the panel.
export function initPathfinder() {
  const btn = document.getElementById('ssh-pfbtn');
  if (!btn || btn.sshPf) return;
  btn.sshPf = true;
  btn.addEventListener('click', () => (st.open ? closePanel() : openPanel()));
  st.dest = store.get('pfdest', '');
  if (store.get('pfopen', false)) openPanel();
}

// A page without the map (a Transit Portal page, a world map): a button above `anchor` opens the same panel. `loc` is where the player is
// ({ area, x, y }, no x and y on a world map); without it the position is the one the map was left at (kept by pfUpdate), which is where
// the portal is.
const BAR = '#ssh-pfbar{display:none}html.ssh-modern #ssh-pfbar{display:block;max-width:640px;margin:0 auto 6px;text-align:right}html.ssh-modern #ssh-pfbar[style]{max-width:none}#ssh-pfbar #ssh-pfbtn{position:static;display:inline-block}';
export function initPathfinderPage(anchor, loc, below) {
  if (!S.cfg.pathfinder || !anchor || document.getElementById('ssh-pfbtn')) return;
  addStyle();
  const css = document.createElement('style');
  css.textContent = BAR;
  document.head.append(css);
  S.pfAnchor = anchor;
  const last = store.get('lastloc', null);
  if (loc) S.loc = loc; else if (!S.loc && last) S.loc = last;
  const bar = document.createElement('div');
  bar.id = 'ssh-pfbar';
  bar.innerHTML = '<button type="button" id="ssh-pfbtn" title="Find the way to an area">Path Finder</button>';
  if (below) { bar.style.cssText = 'text-align:center;margin:10px 0'; anchor.after(bar); } else anchor.before(bar); // below: under the anchor, in the middle
  initPathfinder();
}
