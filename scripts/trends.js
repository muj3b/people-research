'use strict';
const native = require('./people-research-native');
const DAY = 86400000;
const SORTS = ['newest', 'likes', 'views'];
const CREATIVE_CENTER = 'https://ads.tiktok.com/creative/creativeCenter/trends';
function day(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const n = Date.parse(s);
  return Number.isFinite(n) && new Date(n).toISOString().slice(0, 10) === s ? n : null;
}
function dateValue(s) {
  if (typeof s !== 'string' || day(s.slice(0, 10)) === null || (s.length > 10 && !/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(s))) return null;
  const n = Date.parse(s);
  return Number.isFinite(n) ? n : null;
}
function target(raw) {
  try {
    const u = new URL(raw);
    const m = u.pathname.match(/^\/@([\w.]{1,40})\/(video|photo)\/(\d{10,25})\/?$/);
    if (u.protocol !== 'https:' || !['tiktok.com', 'www.tiktok.com'].includes(u.hostname) || !m || u.port || u.username || u.password) return null;
    const [, author, kind, id] = m;
    return { id, author, kind, url: `https://www.tiktok.com/@${author}/${kind}/${id}` };
  } catch { return null; }
}
function count(x) {
  if (typeof x === 'string' && /^\d{1,16}$/.test(x)) x = Number(x);
  return Number.isSafeInteger(x) && x >= 0 ? x : null;
}
function stopped(r) { return ['rate_limited', 'blocked'].includes(r.retrievalStatus) || [401, 403, 429].includes(r.status) || !!r.backoffSeconds; }
function compareRows(list, sort) {
  return list.slice().sort((a, b) => {
    if (sort !== 'newest') {
      if (a[sort] === null && b[sort] !== null) return 1;
      if (b[sort] === null && a[sort] !== null) return -1;
      if (a[sort] !== b[sort]) return b[sort] - a[sort];
    }
    return dateValue(b.date) - dateValue(a.date) || a.id.localeCompare(b.id);
  });
}
async function inspect(t, cfg) {
  const r = await native.textRequest(t.url, {}, cfg);
  if (stopped(r)) return r;
  if (!r.ok) return { status: r.status, retrievalStatus: 'unavailable', error: r.error };
  if (native.detectChallenge(r.body, 'tiktok').challenged) return { retrievalStatus: 'blocked', error: 'challenge_detected' };
  const meta = native.parseTikTokHydration(r.body);
  if (meta?.id !== t.id) return { retrievalStatus: 'unavailable', error: 'matching_post_metadata_not_found' };
  return { retrievalStatus: 'retrieved', evidence: { date: meta.date, title: meta.title, likes: meta.engagement.diggCount, views: meta.engagement.playCount, route: 'tiktok_post_metadata', observedAt: new Date().toISOString() } };
}
async function trends({ queries = [], inputs = [], since, until, days = 7, sort = 'newest', limit = 12, seconds = 45, clock = new Date(), cfg = {} } = {}, { search = native.tiktokSearch, read = inspect } = {}) {
  const asOf = new Date(clock).toISOString();
  if (until != null && day(until) === null) throw Error('use a valid UTC date window: YYYY-MM-DD, since <= until');
  if (!since) since = new Date(Date.parse(until || asOf.slice(0, 10)) - (days - 1) * DAY).toISOString().slice(0, 10);
  until ||= asOf.slice(0, 10);
  if (day(since) === null || day(until) === null || since > until) throw Error('use a valid UTC date window: YYYY-MM-DD, since <= until');
  if (!SORTS.includes(sort)) throw Error('--sort must be newest, likes, or views');
  const future = Date.parse(asOf), deadline = Date.now() + seconds * 1000;
  const net = () => ({ minDelayMs: 600, ...cfg, attempts: 1, timeoutMs: Math.max(1, Math.min(7500, deadline - Date.now())) });
  const items = new Map(), prioritized = [], groups = [], discovery = [];
  let rejectedInputs = 0, stopReason = null;
  function add(row, label) {
    const t = target(typeof row === 'string' ? row : row?.url);
    if (!t) return null;
    if (!items.has(t.id)) items.set(t.id, { ...t, foundVia: [], visibleObservation: null });
    const x = items.get(t.id);
    if (!x.foundVia.includes(label)) x.foundVia.push(label);
    if (label === 'supplied_permalink' && row?.route === 'tiktok_post_browser' && dateValue(row.observedAt) !== null && dateValue(row.observedAt) <= future) {
      if (!x.visibleObservation || dateValue(row.observedAt) > dateValue(x.visibleObservation.observedAt)) x.visibleObservation = row;
    }
    return x;
  }
  for (const row of inputs) {
    const t = add(row, 'supplied_permalink');
    if (!t) rejectedInputs++;
    else prioritized.push(t.id);
  }
  for (const query of queries) {
    if (stopReason || Date.now() >= deadline) { discovery.push({ query, outcome: 'deferred', hits: 0 }); continue; }
    const r = await Promise.resolve().then(() => search(query, { ...net(), limit })).catch(() => ({ error: 'search_failed' }));
    const group = (r.candidates || []).map(x => add(x, query)?.id).filter(Boolean);
    groups.push(group);
    discovery.push({ query, outcome: r.retrievalStatus || 'unavailable', hits: group.length, upstreamStatus: r.status ?? null, error: r.error || null });
    if (stopped(r)) stopReason = 'native_search_access_limit';
  }
  // Round-robin discovery variants so one relevance-ranked list cannot fill the entire sample.
  for (let i = 0; i < limit; i++) for (const group of groups) if (group[i]) prioritized.push(group[i]);
  const results = [], unknownDates = [], unavailable = [];
  let attempted = 0, outsideWindow = 0;
  for (const id of new Set(prioritized)) {
    const t = items.get(id);
    const row = { id, url: t.url, author: t.author, kind: t.kind, foundVia: t.foundVia };
    let e = t.visibleObservation;
    if (!e) {
      if (stopReason || Date.now() >= deadline || attempted >= limit) {
        unavailable.push({ ...row, outcome: 'deferred', reason: stopReason || (attempted >= limit ? 'sample_budget' : 'time_budget') });
        continue;
      }
      attempted++;
      const r = await Promise.resolve().then(() => read(t, net())).catch(() => ({ error: 'post_read_failed' }));
      if (stopped(r)) stopReason = 'native_detail_access_limit';
      e = r.evidence;
      if (!e) { unavailable.push({ ...row, outcome: r.retrievalStatus || 'unavailable', reason: r.error || 'post_metadata_unavailable' }); continue; }
    }
    const date = dateValue(e.date);
    const record = { ...row, date: e.date ?? null, title: typeof e.title === 'string' ? e.title.slice(0, 2200) : '', likes: count(e.likes), views: count(e.views), route: e.route, observedAt: e.observedAt };
    const impossibleDate = date !== null && (date > future || (dateValue(e.observedAt) !== null && date > dateValue(e.observedAt)));
    if (date === null || impossibleDate) { unknownDates.push({ ...record, date: null, reason: impossibleDate ? 'future_date' : 'date_not_verified' }); continue; }
    if (date < day(since) || date >= day(until) + DAY) { outsideWindow++; continue; }
    results.push(record);
  }
  return { asOf, window: { since, until, timezone: 'UTC', inclusive: true }, sort, scope: 'matched_public_sample_not_platform_rank', discovery,
    counts: { uniqueCandidates: items.size, nativeDetailsAttempted: attempted, inWindow: results.length, outsideWindow, unknownDates: unknownDates.length, unavailable: unavailable.length, missingSortMetric: sort === 'newest' ? 0 : results.filter(r => r[sort] === null).length, rejectedInputs },
    stopReason, results: compareRows(results, sort), unknownDates, unavailable,
    next: { creativeCenter: CREATIVE_CENTER, note: 'Use native filters where offered, public creator feeds, or date-bounded index searches for more leads. Open original posts. Creative Center lists are regional signals, not arbitrary keyword rankings. Counts are snapshots, not growth; verify captions or frames before quoting a hook.' } };
}
module.exports = { trends, day, target, dateValue, compareRows, count, stopped };
