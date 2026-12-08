import { parseItem } from '../tooltips/compare.js';

// What an item's tooltip says (fetchitem.php), as a small record: name, colour of the name, type, rarity, class, quality, level,
// durability, bonuses, whether it belongs to a set.

// the item classes (Core, Psi, ...) of gear; the other items have none
export const CLASSES = ['Core', 'Psi', 'Battlesuit', 'Rad', 'Hardwired'];
const BYCOLOR = { '#40FFFF': 'Rare', '#FF40FF': 'Unique', '#FFFF40': 'Legendary', '#FFFFFF': 'Common' };

// The colour the tooltip gives the quality (Perfect, Excellent, ...): the last coloured word of the header line
function gearQ(hdr, parts) {
  if (!hdr || parts.length !== 3) return '';
  const f = [...hdr.querySelectorAll('font[color]')].reverse().find((x) => x.textContent.trim() === parts[2]);
  return f ? f.getAttribute('color') : '';
}

export function readDetail(html) {
  const it = parseItem(html);
  const d = it.doc;
  const text = d.body.textContent.replace(/\s+/g, ' ');
  const b = d.querySelector('b');
  const fc = b && b.closest('font[color]');
  const hdr = d.querySelector('td[colspan="6"]');
  let rest = hdr ? hdr.textContent.replace(/\s+/g, ' ') : '';
  const at = it.type ? rest.lastIndexOf(it.type) : -1; // the name may hold the type too ("... Body Armor"): the last one is the type
  rest = at >= 0 ? rest.slice(at + it.type.length) : '';
  const parts = rest.split(' - ').map((s) => s.trim());
  // gear says "Rarity - Category - Quality"; other things (stims, drones, mission items) say less, and may add a line like "Bound (Non-Tradable)"
  const gear = parts.length === 3;
  // gear that cannot be crafted has no quality: "Common - Core"
  const noQ = parts.length === 2 && CLASSES.includes(parts[1]);
  const col = fc ? fc.getAttribute('color') : '';
  // gear says its rarity first, and it may be a condition like "HK" or "Fragile (Non-Repairable)"; for the rest it is the first word, if any;
  // with none, the colour of the name says it (cyan Rare, magenta Unique, yellow Legendary, white Common)
  const rar = (gear || noQ ? parts[0].replace(/\s*\(.*$/, '') : (rest.match(/^(Common|Uncommon|Rare|Unique|Epic|Legendary|Super Elite|Crystalline)/) || [''])[0]) || BYCOLOR[col.toUpperCase()] || '';
  const qf = gearQ(hdr, parts);
  // the upgrade level is shown as a row of pictures under "Upgrade Level"
  const ul = [...d.querySelectorAll('td')].find((td) => !td.querySelector('td') && td.textContent.trim() === 'Upgrade Level');
  const up = ul ? (ul.closest('table').innerHTML.match(/forgelevel/g) || []).length : 0;
  const lv = text.match(/Min Level:\s*(\d+)/);
  const du = text.match(/Durability:\s*(\d+)\s*\/\s*(\d+)/);
  return {
    n: it.name, k: col, v: 4, qc: qf, u: up, t: it.type, r: rar, c: gear || noQ ? parts[1] : '', q: gear ? parts[2] : '',
    l: lv ? +lv[1] : 0, d: du ? +du[1] : -1, m: du ? +du[2] : 0, b: it.stats.Bonuses || {}, s: /Set Details/.test(text) ? 1 : 0, ts: Date.now(),
  };
}

// The part of a record that is the same for every copy of an item: what the answer for the base item (t=2) says. Kept by the item's number,
// and built into the helper (data/items.json). q is only there to say that the item can have a quality.
export const baseOf = (r) => ({ n: r.n, k: r.k, t: r.t, r: r.r, c: r.c, q: r.q, l: r.l, m: r.m, b: r.b, s: r.s });
