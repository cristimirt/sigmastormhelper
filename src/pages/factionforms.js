import { mel } from '../layout/dom.js';
import { steelFromTable } from '../layout/steel.js';

// The small forms of Manage Faction for the Modern layout: Modify Faction History (cmd=guild&subcmd=history), Modify Faction Website
// (cmd=guild&subcmd=changewebsite) and Modify Faction Logo (cmd=guild&subcmd=changeimage). A copy of
// the game's table is made of divs (layout/tablediv.js). The game's table stays in the page,
// hidden in the Modern layout, so the Original layout is untouched. The form is a copy that works like the original. The box for the text
// is as wide as the page, with the help on the tags in a panel under it; the box for the address is as wide as its row.

const CSS = 'html.ssh-modern [data-ssh-ff]{display:none!important}#ssh-ff{display:none}html.ssh-modern #ssh-ff{display:block}' +
  '#ssh-ff form{margin:0}#ssh-ff input[type=submit],#ssh-ff input[type=button]{cursor:pointer}' +
  '#ssh-ff textarea{display:block;width:100%;min-height:220px;box-sizing:border-box;resize:vertical;padding:6px 8px;line-height:1.45}' +
  '#ssh-ff input[name=website]{width:100%;height:26px;box-sizing:border-box;padding:0 8px}' +
  '#ssh-ff .ff-help{border:1px dashed #333}' +
  '#ssh-ff .ff-logo{position:relative;width:200px;height:200px;margin:0 auto}#ssh-ff .ff-logo div{position:absolute;inset:0}' +
  '#ssh-ff .ff-arrows>div{display:flex;flex-direction:column;align-items:center;gap:6px}#ssh-ff .ff-arrows input{width:34px;height:26px;cursor:pointer}';

const find = () => document.getElementById('faction-history') || document.getElementById('faction-website') || document.getElementById('faction-logo');

export const isFactionForm = () => !!find();

// The logo's designer. The game's script finds the layers and their values by id, so it only ever changes its own (hidden) table: the
// copy's arrows press the game's own, and the copy shows what that table then has. -> a function that starts this, once the copy is made
function logoDesigner(form, copy) {
  const ids = [0, 1, 2];
  const preview = copy.querySelector('#logo_0_img');
  const arrows = [...copy.querySelectorAll('#faction-logo input[type="button"]')];
  if (!preview || !arrows.length) return null;
  const stack = mel('div', 'ff-logo');
  ids.forEach(() => stack.append(mel('div')));
  preview.closest('table').replaceWith(stack);
  const values = ids.map((i) => copy.querySelector('#logo_' + i + '_id'));
  values.forEach((v) => v && v.removeAttribute('id'));
  arrows.forEach((b, i) => {
    b.removeAttribute('onclick');
    b.dataset.arrow = i;
    const cell = b.closest('td');
    cell.dataset.tgClass = 'ff-arrows';
    cell.querySelectorAll('br').forEach((br) => br.remove());
  });
  return (root) => {
    const layers = root.querySelectorAll('.ff-logo>div'); // of the page: the copy is copied again when it is made of divs
    const show = () => ids.forEach((i) => {
      const img = form.querySelector('#logo_' + i + '_img');
      const val = form.querySelector('#logo_' + i + '_id');
      if (img) layers[i].style.backgroundImage = getComputedStyle(img).backgroundImage;
      const mine = root.querySelector('input[name="logo_' + i + '_id"]');
      if (val && mine) mine.value = val.value;
    });
    root.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('input[data-arrow]');
      const own = b && form.querySelectorAll('input[type="button"]')[+b.dataset.arrow];
      if (own) own.click();
    });
    new MutationObserver(show).observe(form, { subtree: true, attributes: true }); // also what is changed in the Original layout
    show();
  };
}

export function initFactionForm() {
  const form = find();
  const table = form && form.closest('table[width="640"]');
  if (!table || document.getElementById('ssh-ff')) return;
  const st = mel('style');
  st.textContent = CSS;
  document.head.append(st);
  const copy = table.cloneNode(true);
  copy.setAttribute('cellpadding', '6'); // the game puts 20 pixels around every part of these pages
  // the table of the text box takes the page's width, not its own 550 pixels
  const box = copy.querySelector('textarea');
  const inner = box && box.closest('table');
  if (inner) inner.setAttribute('width', '100%');
  // the help on the tags: a dashed frame (the game draws it with an attribute and a style the copy would lose its colour from)
  const help = [...copy.querySelectorAll('table')].find((t) => /Advanced Editing/.test(t.textContent) && !t.querySelector('table'));
  if (help) {
    help.removeAttribute('style');
    [...help.rows].forEach((r) => [...r.cells].forEach((c) => { c.dataset.tgClass = 'ff-help'; }));
  }
  const logo = form.getAttribute('id') === 'faction-logo';
  const designer = logo ? logoDesigner(form, copy) : null;
  const note = logo && [...copy.querySelectorAll('table')].find((t) => t.querySelector('p') && !t.querySelector('table'));
  if (note) note.setAttribute('width', '100%');
  const root = steelFromTable(copy);
  root.id = 'ssh-ff';
  table.setAttribute('data-ssh-ff', '1');
  table.after(root);
  if (designer) designer(root);
}
