import { mel, proxify } from '../layout/dom.js';
import { steelContainer } from '../layout/steel.js';

// The Medal Guide (cmd=profile&subcmd=medalguide, "Progress Guide" on the profile) for the Modern layout: the medals as a list of divs, the
// tiers of one medal (Bronze, Silver, ...) in one frame, and the progress written beside its bar (in the game it is only in the bar's
// tooltip). The game's table stays in the page, hidden in the Modern layout, so the Original layout is untouched.

const CSS = 'html.ssh-modern [data-ssh-mg]{display:none!important}#ssh-mg{display:none}html.ssh-modern #ssh-mg{display:block}' +
  '#ssh-mg{color:#fff;font:11px/1.4 Verdana,Arial,sans-serif;text-align:left}' +
  '#ssh-mg .mg-back{text-align:center;padding:0 0 10px}' +
  '#ssh-mg .mg-g{border:1px solid #3a3a39;background:rgba(0,0,0,.25);margin-bottom:8px}' +
  '#ssh-mg .mg-r{display:grid;grid-template-columns:30px minmax(0,1fr) minmax(0,1.35fr) 150px;align-items:center;gap:10px;padding:6px 10px}' +
  '#ssh-mg .mg-r+.mg-r{border-top:1px solid #262625}#ssh-mg .mg-r:hover{background:rgba(159,224,255,.07)}' +
  '#ssh-mg .mg-r img{display:block;margin:0 auto}#ssh-mg .mg-n{font-weight:bold}#ssh-mg .mg-q{color:#cfcfcf;font-size:10px}' +
  '#ssh-mg .mg-p{display:flex;align-items:center;gap:8px}' +
  '#ssh-mg .mg-bar{flex:1;height:10px;border:1px solid #4a4a49;background:#000}#ssh-mg .mg-bar div{height:100%;background:#3f7fb0}' +
  '#ssh-mg .mg-won{flex:1}#ssh-mg .mg-pc{width:38px;text-align:right;font-size:10px;color:#8b8b8b}' +
  '#ssh-mg .mg-r.some .mg-pc{color:#fff}#ssh-mg .mg-r.done .mg-bar div{background:#3f9e57}#ssh-mg .mg-r.done .mg-pc{color:#4fdc6a}';

const head = () => document.querySelector('td[background*="header_medalguide"]');

export const isMedalGuide = () => !!head();

// a row of the game's table -> a medal, or nothing for the rows that only draw the lines between them
function medal(tr) {
  const [icon, name, need, progress] = tr.cells;
  if (tr.cells.length !== 4 || !icon.querySelector('img')) return null;
  const row = mel('div', 'mg-r');
  const pic = mel('div');
  pic.append(proxify(icon.querySelector('img')));
  const n = mel('div', 'mg-n');
  n.textContent = name.textContent.trim();
  const q = mel('div', 'mg-q');
  q.textContent = need.textContent.trim();
  const p = mel('div', 'mg-p');
  const tip = progress.querySelector('[onmouseover]');
  const m = tip && tip.getAttribute('onmouseover').match(/Progress\D*?(\d+(?:\.\d+)?)%/);
  if (m) {
    const done = Math.min(100, +m[1]);
    const bar = mel('div', 'mg-bar');
    const fill = mel('div');
    fill.style.width = done + '%';
    bar.append(fill);
    const pc = mel('div', 'mg-pc');
    pc.textContent = m[1] + '%';
    p.append(bar, pc);
    if (done) row.classList.add(done >= 100 ? 'done' : 'some');
  } else { // a medal that is won has the game's tick instead of a bar: in the bar's place
    const won = progress.querySelector('img[src*="quest_complete"]');
    if (won) {
      const at = mel('div', 'mg-won');
      at.append(proxify(won));
      p.append(at, mel('div', 'mg-pc'));
    } else [...progress.childNodes].forEach((k) => p.append(proxify(k)));
  }
  row.append(pic, n, q, p);
  return { row, kind: n.textContent.replace(/\s+\S+$/, '') }; // the name without its last word: the tier
}

export function initMedalGuide() {
  const table = head() && head().closest('table[width="640"]');
  if (!table || document.getElementById('ssh-mg')) return;
  const medals = [...table.querySelectorAll('tr')].map(medal).filter(Boolean);
  if (!medals.length) return;
  const st = mel('style');
  st.textContent = CSS;
  document.head.append(st);
  const root = steelContainer({ header: head().getAttribute('background') });
  root.id = 'ssh-mg';
  const back = table.querySelector('a[href*="cmd=profile"]');
  if (back) {
    const b = mel('div', 'mg-back');
    b.append('[ ', proxify(back), ' ]');
    root.body.append(b);
  }
  let group, kind;
  medals.forEach((m) => {
    if (m.kind !== kind) {
      kind = m.kind;
      group = mel('div', 'mg-g');
      root.body.append(group);
    }
    group.append(m.row);
  });
  table.setAttribute('data-ssh-mg', '1');
  table.after(root);
}
