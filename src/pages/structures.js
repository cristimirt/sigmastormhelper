import { mel } from '../layout/dom.js';
import { steelFromTable } from '../layout/steel.js';

// Faction Structures (cmd=guild&subcmd=structures) for the Modern layout: a copy of the game's table made of divs (layout/tablediv.js). The
// game's table stays in the page, hidden in the Modern layout, so the Original layout is untouched. The forms are copies that work like the
// originals (the game asks "Are you sure" before it sends one). Why a structure cannot be built, written under its greyed button in the game
// (a word a line, which makes every row tall), is the button's tooltip here.

const CSS = 'html.ssh-modern [data-ssh-st]{display:none!important}#ssh-st{display:none}html.ssh-modern #ssh-st{display:block}' +
  '#ssh-st form{margin:0}#ssh-st input[type=submit],#ssh-st input[type=button]{cursor:pointer}#ssh-st input:disabled{opacity:.45;cursor:default}' +
  '#ssh-st .st-off{display:inline-block;cursor:not-allowed}#ssh-st .st-off input{pointer-events:none}' + // a disabled button gets no mouse events: the tooltip is on what is around it
  '#ssh-st .st-list{border:1px solid #3a3a39}#ssh-st .st-row{border-bottom:1px solid #262625}' +
  '#ssh-st .st-row.rt>div{display:flex;flex:1;align-items:center;justify-content:flex-end}'; // the button in the middle of its row

const head = () => document.querySelector('td[background*="header_structures"]');

export const isStructures = () => !!head();

// the reason under a greyed button -> the tooltip around it
function reasons(copy) {
  copy.querySelectorAll('input:disabled').forEach((b) => {
    const cell = b.closest('td');
    const why = cell && [...cell.querySelectorAll('small')];
    if (!why || !why.length) return;
    const off = document.createElement('span');
    off.className = 'st-off';
    off.title = why.map((s) => s.textContent.trim()).join(' ');
    why.forEach((s) => s.remove());
    b.removeAttribute('title');
    b.replaceWith(off);
    off.append(b);
  });
}

export function initStructures() {
  const table = head() && head().closest('table[width="640"]');
  if (!table || document.getElementById('ssh-st')) return;
  const st = mel('style');
  st.textContent = CSS;
  document.head.append(st);
  const copy = table.cloneNode(true);
  copy.setAttribute('cellpadding', '4');
  reasons(copy);
  // a row of one cell is as wide as the page (some of the game's span one of its three columns only, which put the lists off centre)
  [...copy.rows].forEach((r) => { if (r.cells.length === 1) r.cells[0].colSpan = 3; });
  // the two lists (Available, Built): as wide as the page, with a quiet frame, and a line under every structure
  [...copy.querySelectorAll('table')].forEach((t) => {
    const title = t.rows[0] && t.rows[0].cells[0];
    if (!title || title.getAttribute('bgcolor') !== '#313130') return;
    t.setAttribute('width', '100%');
    t.removeAttribute('style');
    t.dataset.tgList = '1';
    const rows = t.querySelector('table');
    if (rows) [...rows.rows].slice(1).forEach((r) => [...r.cells].forEach((c) => { c.dataset.tgClass = 'st-row'; }));
  });
  const lists = [...copy.querySelectorAll('table[data-tg-list]')].map((t) => t.closest('td'));
  lists.forEach((c) => { if (c) c.dataset.tgClass = 'st-lists'; });
  const root = steelFromTable(copy);
  root.id = 'ssh-st';
  // the frame goes on the grids made from the lists
  root.querySelectorAll('.st-lists > div > .tg').forEach((g) => g.classList.add('st-list'));
  table.setAttribute('data-ssh-st', '1');
  table.after(root);
}
