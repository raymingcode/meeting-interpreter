// V2.5.3 layout switching: side-panel tabs (desktop) and bottom nav (Fold / phone).
// Pure UI state; does not touch interpreter logic in app.js.
const PANELS = ['settings', 'meeting', 'glossary', 'test'];
const VIEWS = ['interpret', ...PANELS];
const STORE_KEY = 'meeting-ui-panel';
const body = document.body;
const tabs = [...document.querySelectorAll('.side-tabs [data-tab]')];
const navs = [...document.querySelectorAll('.bottom-nav [data-nav]')];

function setPanel(panel) {
  if (!PANELS.includes(panel)) panel = 'settings';
  body.dataset.panel = panel;
  for (const t of tabs) {
    const on = t.dataset.tab === panel;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  }
  try { localStorage.setItem(STORE_KEY, panel); } catch {}
}

function setView(view) {
  if (!VIEWS.includes(view)) view = 'interpret';
  body.dataset.view = view;
  if (view !== 'interpret') setPanel(view);
  for (const n of navs) {
    if (n.dataset.nav === view) n.setAttribute('aria-current', 'page');
    else n.removeAttribute('aria-current');
  }
  window.scrollTo({ top: 0 });
}

for (const t of tabs) t.addEventListener('click', () => setPanel(t.dataset.tab));
for (const n of navs) n.addEventListener('click', () => setView(n.dataset.nav));

document.querySelector('.side-tabs')?.addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const i = PANELS.indexOf(body.dataset.panel);
  const next = PANELS[(i + (e.key === 'ArrowRight' ? 1 : PANELS.length - 1)) % PANELS.length];
  setPanel(next);
  tabs.find((t) => t.dataset.tab === next)?.focus();
});

let saved = 'settings';
try { saved = localStorage.getItem(STORE_KEY) || 'settings'; } catch {}
setPanel(saved);
setView('interpret');
