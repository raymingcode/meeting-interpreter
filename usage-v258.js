// V2.5.8: real OpenAI spend from the organization Costs API.
// Needs an ADMIN key (OPENAI_ADMIN_KEY in .env; never sent to the browser). OpenAI offers no API for
// the prepaid credit balance, so "remaining" is shown against an optional OPENAI_MONTHLY_BUDGET_USD.
const COSTS_URL = 'https://api.openai.com/v1/organization/costs';
const CACHE_MS = 10 * 60 * 1000;

export function utcDayStart(date) { return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / 1000; }
export function utcMonthStart(date) { return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) / 1000; }

/** Pure: turn Costs API buckets into the numbers the page shows. */
export function summarizeCosts(buckets, now = new Date(), budgetUsd = null) {
  const monthStart = utcMonthStart(now), dayStart = utcDayStart(now);
  let month = 0, today = 0, currency = 'usd';
  const items = new Map();
  for (const bucket of buckets || []) {
    const start = Number(bucket.start_time) || 0;
    if (start < monthStart) continue;
    for (const r of bucket.results || []) {
      const v = Number(r?.amount?.value) || 0;
      if (r?.amount?.currency) currency = String(r.amount.currency);
      month += v;
      if (start >= dayStart) today += v;
      const name = String(r.line_item || '其他');
      items.set(name, (items.get(name) || 0) + v);
    }
  }
  const round = (x) => Math.round(x * 10000) / 10000;
  const budget = Number(budgetUsd) > 0 ? Number(budgetUsd) : null;
  return {
    configured: true, currency,
    monthToDate: round(month), today: round(today),
    topItems: [...items].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, amount]) => ({ name, amount: round(amount) })),
    budget, remaining: budget === null ? null : round(budget - month),
    monthStartUtc: new Date(monthStart * 1000).toISOString(), dayStartUtc: new Date(dayStart * 1000).toISOString()
  };
}

export function createUsageService({ adminKey = '', budgetUsd = null, projectId = '', fetchImpl = fetch } = {}) {
  let cache = null, cachedAt = 0, inflight = null;
  const configured = Boolean(adminKey) && !/your-|replace/i.test(adminKey);
  async function load(now) {
    const buckets = [];
    let page = null;
    for (let i = 0; i < 3; i++) {
      const q = new URLSearchParams({ start_time: String(utcMonthStart(now)), bucket_width: '1d', limit: '31' });
      q.append('group_by', 'line_item');
      if (projectId) q.append('project_ids', projectId);
      if (page) q.set('page', page);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      let res, data;
      try {
        res = await fetchImpl(`${COSTS_URL}?${q}`, { headers: { Authorization: `Bearer ${adminKey}` }, signal: controller.signal });
        data = await res.json().catch(() => ({}));
      } finally { clearTimeout(timer); }
      if (!res.ok) {
        const msg = res.status === 401 || res.status === 403 ? '管理員金鑰無效或權限不足（需要 OpenAI Admin key）' : `OpenAI 花費查詢失敗（HTTP ${res.status}）`;
        throw new Error(msg);
      }
      buckets.push(...(data.data || []));
      if (!data.has_more || !data.next_page) break;
      page = data.next_page;
    }
    return buckets;
  }
  return {
    configured,
    async get({ force = false, now = new Date() } = {}) {
      if (!configured) return { configured: false };
      if (!force && cache && Date.now() - cachedAt < CACHE_MS) return { ...cache, cached: true };
      if (!inflight) inflight = (async () => {
        try {
          const summary = summarizeCosts(await load(now), now, budgetUsd);
          cache = { ...summary, projectScoped: Boolean(projectId), updatedAt: new Date().toISOString() };
          cachedAt = Date.now();
          return cache;
        } finally { inflight = null; }
      })();
      try { return await inflight; }
      catch (error) {
        // Keep showing the last good numbers, marked stale, rather than nothing.
        if (cache) return { ...cache, stale: true, error: error.message };
        return { configured: true, error: error.message };
      }
    }
  };
}
