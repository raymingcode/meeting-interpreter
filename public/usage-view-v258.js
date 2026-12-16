// V2.5.8: show real OpenAI spend (from the Mac's /api/usage; the admin key never reaches the browser).
const $ = (id) => document.getElementById(id);
const chip = $('usage-chip'), body = $('usage-body'), refreshBtn = $('usage-refresh');
const money = (v, cur) => (cur && cur.toLowerCase() !== 'usd' ? `${Number(v).toFixed(2)} ${cur.toUpperCase()}` : `$${Number(v).toFixed(2)}`);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

function stat(label, value, warn = false) {
  const box = el('div', `usage-stat${warn ? ' warn' : ''}`);
  box.append(el('span', '', label), el('strong', '', value));
  return box;
}

function render(u) {
  body.replaceChildren();
  if (!u || u.configured === false) {
    chip.hidden = true;
    body.append(el('p', 'usage-note', '尚未設定。請在 Mac 的 .env 加入 OPENAI_ADMIN_KEY（OpenAI 後台 Settings → Admin keys 建立），重開伺服器後即可顯示本月實際花費。'));
    return;
  }
  if (u.error && u.monthToDate === undefined) {
    chip.hidden = true;
    body.append(el('p', 'usage-note usage-error', u.error));
    return;
  }
  const low = u.remaining !== null && u.budget && u.remaining < u.budget * 0.1;
  const grid = el('div', 'usage-grid');
  grid.append(stat('本月累計', money(u.monthToDate, u.currency)), stat('今日（UTC 日）', money(u.today, u.currency)));
  if (u.budget) grid.append(stat('每月預算', money(u.budget, u.currency)), stat('預算剩餘', money(u.remaining, u.currency), low));
  body.append(grid);
  if (u.topItems?.length) {
    const list = el('ul', 'usage-items');
    for (const item of u.topItems) { const li = el('li'); li.append(el('span', '', item.name), el('span', '', money(item.amount, u.currency))); list.append(li); }
    body.append(list);
  }
  const when = u.updatedAt ? new Date(u.updatedAt).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false }) : '';
  body.append(el('p', 'usage-note', `${u.projectScoped ? '僅此專案' : '整個 OpenAI 組織'}的實際花費，OpenAI 資料約延遲數分鐘至數小時；${when ? `更新於 ${when}` : ''}${u.stale ? '（暫時無法更新，顯示上次結果）' : ''}。`));
  if (u.stale && u.error) body.append(el('p', 'usage-note usage-error', u.error));
  chip.textContent = u.budget ? `本月 ${money(u.monthToDate, u.currency)} / ${money(u.budget, u.currency)}` : `本月 ${money(u.monthToDate, u.currency)}`;
  chip.classList.toggle('warn', Boolean(low));
  chip.hidden = false;
}

async function load(refresh = false) {
  try {
    refreshBtn.disabled = true;
    const res = await fetch(`/api/usage${refresh ? '?refresh=1' : ''}`, { credentials: 'same-origin', cache: 'no-store' });
    render(await res.json());
  } catch {
    body.replaceChildren(el('p', 'usage-note usage-error', '無法取得用量資料'));
  } finally { refreshBtn.disabled = false; }
}
refreshBtn.addEventListener('click', () => load(true));
load();
setInterval(load, 15 * 60 * 1000);
