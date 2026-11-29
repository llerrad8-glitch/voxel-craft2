// The villager trade screen. The server sends { t: 'trade', id, name, offers } when you right-click a villager (offers: [[[item, n] you pay, [item, n] you get], ...]);
// clicking an offer sends { t: 'trade', id, i } and the server does the swap (and tells you if you cannot pay).
import { itemInfo } from './shared/items.js';
import { iconURL } from './icons.js';

const el = (tag, cls, parent, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.append(e); if (text !== undefined) e.textContent = text; return e; };
const CSS = `
#trd{position:fixed;inset:0;z-index:30;display:flex;align-items:center;justify-content:center;padding:12px;background:rgba(8,14,20,.55)}
#trd .tp{width:min(520px,100%);max-height:calc(100vh - 24px);display:flex;flex-direction:column;background:#101a24;border:3px solid #04080c;box-shadow:inset 0 0 0 2px rgba(255,255,255,.06);padding:14px;color:#dfe8ee;font-family:"Trebuchet MS",sans-serif}
#trd .th{display:flex;align-items:center;gap:12px;margin-bottom:6px}#trd .tt{font:900 22px/1 "Trebuchet MS",sans-serif;color:#ffe27a;text-shadow:2px 2px 0 #1b2a1a}
#trd .tx{margin-left:auto;padding:5px 12px}
#trd .ts{font-size:12px;color:#8fa3b5;margin-bottom:8px}
#trd .tl{overflow:auto;display:flex;flex-direction:column;gap:6px}
#trd .to{display:flex;align-items:center;gap:10px;padding:8px 10px;background:#16222d;border:2px solid #0b141c}
#trd .ti{display:flex;align-items:center;gap:6px;min-width:0}
#trd .ic{flex:none;width:36px;height:36px;background:#0a121a;border:2px solid #04080c;background-size:80%;background-repeat:no-repeat;background-position:center;image-rendering:pixelated}
#trd .tn{font-size:13px;line-height:1.15}#trd .tn b{color:#fff}
#trd .ar{color:#8fa3b5;font-size:20px;flex:none}
#trd .tb{margin-left:auto;padding:6px 14px;background:#3f7a2a}
`;

export function createTrade({ send, onClose } = {}) {
  el('style', '', document.head, CSS);
  const root = el('div', '', document.body); root.id = 'trd'; root.hidden = true;
  const panel = el('div', 'tp', root), head = el('div', 'th', panel), title = el('div', 'tt', head), closeBtn = el('button', 'tx', head, 'Close (Esc)');
  const sub = el('div', 'ts', panel, 'Right-click a villager to trade. Click a trade to make it.'), list = el('div', 'tl', panel);
  let open = false, vid = 0;
  const name = (id) => (itemInfo(id) && itemInfo(id).n) || 'Item ' + id;
  const slot = (parent, [id, n]) => { const w = el('div', 'ti', parent), ic = el('div', 'ic', w); ic.style.backgroundImage = `url(${iconURL(id)})`; const t = el('div', 'tn', w); el('b', '', t, n + ' x '); t.append(name(id)); };
  function close(silent) { if (!open) return; open = false; root.hidden = true; if (!silent && onClose) onClose(); }
  closeBtn.onclick = () => close();
  root.addEventListener('mousedown', (e) => { if (e.target === root) close(); });
  return {
    show(m) {
      vid = m.id; title.textContent = m.name + ' (villager)'; list.textContent = '';
      m.offers.forEach((o, i) => {
        const row = el('div', 'to', list); slot(row, o[0]); el('div', 'ar', row, '\u2192'); slot(row, o[1]);
        const b = el('button', 'tb', row, 'Trade'); b.onclick = () => send({ t: 'trade', id: vid, i });
      });
      open = true; root.hidden = false;
    },
    close, get isOpen() { return open; },
  };
}
