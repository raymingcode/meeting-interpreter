// V2.5.8 + V2.5.9: API spend and prepaid balance.
// - estimate: computed on the Mac from the usage numbers of every OpenAI call (no admin key needed)
// - balance: the user types the OpenAI Billing balance; the estimate is subtracted from it
// - actual: optional OpenAI Costs API figures when OPENAI_ADMIN_KEY is set (the key never reaches the browser)
const $ = (id) => document.getElementById(id);
const chip = $('usage-chip'), body = $('usage-body'), refreshBtn = $('usage-refresh');
const form = $('balance-form'), input = $('balance-input'), clearBtn = $('balance-clear'), msg = $('balance-msg');
const money = (v, cur) => (cur && cur.toLowerCase() !== 'usd' ? `${Number(v).toFixed(2)} ${cur.toUpperCase()}` : `$${Number(v).toFixed(2)}`);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const hhmm = (iso) => new Date(iso).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

function stat(label, value, cls = '') {
  const box = el('div', `usage-stat${cls ? ' ' + cls : ''}`);
  box.append(el('span', '', label), el('strong', '', value));
  return box;
}

function render(u) {
  body.replaceChildren();
  const est = u?.estimate;
  const bal = est?.balance;
  const hasActual = u && u.configured !== false && u.monthToDate !== undefined;

  if (bal) {
    const low = bal.remaining < Math.max(2, bal.amount * 0.1);
    const grid = el('div', 'usage-grid');
    grid.append(stat('剩餘餘額（估算）', money(bal.remaining), `big${low ? ' warn' : ''}`),
      stat('儲值金額', money(bal.amount)), stat('之後已用（估算）', money(bal.spent)));
    body.append(grid);
    body.append(el('p', 'usage-note', `餘額於 ${hhmm(bal.setAt)} 輸入。${low ? '餘額偏低，請考慮儲值。' : ''}`));
    if (document.activeElement !== input && !input.value) input.placeholder = `目前約 ${bal.remaining.toFixed(2)}`;
  }

  if (est) {
    body.append(el('div', 'usage-section', '本機估算'));
    const grid = el('div', 'usage-grid');
    grid.append(stat('今日', money(est.today)), stat('本月', money(est.month)));
    body.append(grid);
  }

  if (hasActual) {
    body.append(el('div', 'usage-section', 'OpenAI 實際帳單'));
    const grid = el('div', 'usage-grid');
    grid.append(stat('本月累計', money(u.monthToDate, u.currency)), stat('今日（UTC 日）', money(u.today, u.currency)));
    if (u.budget) grid.append(stat('每月預算', money(u.budget, u.currency)), stat('預算剩餘', money(u.remaining, u.currency)));
    body.append(grid);
    if (u.topItems?.length) {
      const list = el('ul', 'usage-items');
      for (const item of u.topItems) { const li = el('li'); li.append(el('span', '', item.name), el('span', '', money(item.amount, u.currency))); list.append(li); }
      body.append(list);
    }
    body.append(el('p', 'usage-note', `${u.projectScoped ? '僅此專案' : '整個 OpenAI 組織'}，OpenAI 資料約延遲數分鐘至數小時${u.stale ? '（暫時無法更新，顯示上次結果）' : ''}。`));
    if (u.stale && u.error) body.append(el('p', 'usage-note usage-error', u.error));
  } else if (u?.error && u.configured !== false) {
    body.append(el('p', 'usage-note usage-error', u.error));
  } else {
    body.append(el('p', 'usage-note', '估算依每次呼叫回傳的用量 × 單價計算，可能與帳單略有出入。若要顯示 OpenAI 實際帳單，可在 Mac 的 .env 加入 OPENAI_ADMIN_KEY。'));
  }

  // Top-bar chip: balance first, then real monthly spend, then today's estimate.
  let text = '', warn = false;
  if (bal) { text = `餘額 ≈ ${money(bal.remaining)}`; warn = bal.remaining < Math.max(2, bal.amount * 0.1); }
  else if (hasActual) text = u.budget ? `本月 ${money(u.monthToDate, u.currency)} / ${money(u.budget, u.currency)}` : `本月 ${money(u.monthToDate, u.currency)}`;
  else if (est) text = `今日 ≈ ${money(est.today)}`;
  chip.textContent = text;
  chip.classList.toggle('warn', warn);
  chip.hidden = !text;
}

let last = null;
async function load(refresh = false) {
  try {
    refreshBtn.disabled = true;
    const res = await fetch(`/api/usage${refresh ? '?refresh=1' : ''}`, { credentials: 'same-origin', cache: 'no-store' });
    last = await res.json();
    render(last);
  } catch {
    body.replaceChildren(el('p', 'usage-note usage-error', '無法取得用量資料'));
  } finally { refreshBtn.disabled = false; }
}

async function saveBalance(amount) {
  msg.textContent = '儲存中…';
  try {
    const res = await fetch('/api/usage/balance', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { msg.textContent = data.error || '儲存失敗'; return; }
    msg.textContent = amount === null ? '已清除餘額。' : `已儲存：${money(amount)}`;
    input.value = '';
    last = { ...(last || {}), estimate: data.estimate };
    render(last);
  } catch { msg.textContent = '儲存失敗，請確認連線'; }
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const raw = input.value.replace(/[$,\s]/g, '');
  const n = Number(raw);
  if (!raw || !Number.isFinite(n) || n < 0 || n > 100000) { msg.textContent = '請輸入 0 到 100000 之間的金額，例如 25.00'; return; }
  saveBalance(n);
});
clearBtn.addEventListener('click', () => saveBalance(null));

// Tapping the chip opens the settings panel at the usage section (side tab on desktop, bottom nav elsewhere).
chip.addEventListener('click', () => {
  const wide = window.matchMedia('(min-width:1100px)').matches;
  const target = wide ? document.querySelector('.side-tabs [data-tab="settings"]') : document.querySelector('.bottom-nav [data-nav="settings"]');
  target?.click();
  setTimeout(() => $('usage-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
});

refreshBtn.addEventListener('click', () => load(true));
load();
setInterval(load, 60 * 1000); // local estimate is cheap; the OpenAI Costs query stays cached for 10 minutes
