import { mel } from '../layout/dom.js';
import { steelFromTable } from '../layout/steel.js';

// Rank Management (cmd=guild&subcmd=ranks) and the form that adds or edits a rank, for the Modern layout: a copy of the game's table made of
// divs (layout/tablediv.js). The game's table stays in the page, hidden in the Modern layout, so the Original layout is untouched. The forms
// are copies that work like the originals. The permissions of a rank, one long list in the game, are in two columns, and their names tick the box.

const CSS = 'html.ssh-modern [data-ssh-rk]{display:none!important}#ssh-rk{display:none}html.ssh-modern #ssh-rk{display:block}' +
  '#ssh-rk form{margin:0}#ssh-rk input[type=submit],#ssh-rk input[type=button]{cursor:pointer}#ssh-rk input[disabled]{opacity:.5;cursor:default}' +
  '#ssh-rk .tgc.rk-act{white-space:nowrap}' +
  '#ssh-rk .tgc.rk-perm{border-bottom:1px solid #2c2c2c}' +
  '#ssh-rk .rk-perm label{display:flex;align-items:center;gap:6px;cursor:pointer;text-align:left}#ssh-rk .rk-perm label input{margin:0;flex:none}' +
  '#ssh-rk .rk-perm label:hover{color:#fff}';

const find = () => document.getElementById('faction-rank-save') || document.querySelector('td[background*="header_rankmanagement"]');

export const isRanks = () => !!find();

// The table of the permissions: a checkbox a row, with a line between the rows -> two checkboxes a row, each with its name in a label.
function twoColumns(table) {
  const box = table.querySelector('input[type="checkbox"][name^="permission_"]');
  const t = box && box.closest('table');
  if (!t) return;
  const cells = [...t.rows].map((r) => [...r.cells].find((c) => c.querySelector('input[type="checkbox"]'))).filter(Boolean);
  const body = document.createElement('tbody');
  cells.forEach((cell, i) => {
    if (i % 2 === 0) body.insertRow();
    const td = body.rows[body.rows.length - 1].insertCell();
    td.setAttribute('width', '50%');
    td.dataset.tgClass = 'rk-perm';
    const label = document.createElement('label');
    label.append(...cell.childNodes);
    td.append(label);
  });
  t.replaceChildren(body);
  t.setAttribute('cellpadding', '5');
}

export function initRanks() {
  const at = find();
  const table = at && at.closest('table[width="640"]');
  if (!table || document.getElementById('ssh-rk')) return;
  const st = mel('style');
  st.textContent = CSS;
  document.head.append(st);
  const copy = table.cloneNode(true);
  copy.setAttribute('cellpadding', '6'); // the game puts 20 pixels around every part of this page
  twoColumns(copy);
  // the buttons of a rank in the list stay side by side
  const list = [...copy.querySelectorAll('table')].find((t) => t.rows[0] && /^Rank Name/.test(t.rows[0].textContent.trim()));
  if (list) [...list.rows].forEach((r) => { if (r.cells.length > 1) r.cells[r.cells.length - 1].dataset.tgClass = 'rk-act'; });
  const root = steelFromTable(copy);
  root.id = 'ssh-rk';
  table.setAttribute('data-ssh-rk', '1');
  table.after(root);
}
