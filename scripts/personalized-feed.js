'use strict';
const { target } = require('./social-trends');
const routes = Object.freeze({
  tiktok: { url: 'https://www.tiktok.com/foryou', surface: 'For You', hosts: ['tiktok.com', 'www.tiktok.com'] },
  x: { url: 'https://x.com/home', surface: 'For you', hosts: ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'] },
  instagram: { url: 'https://www.instagram.com/', surface: 'Home recommendations', hosts: ['instagram.com', 'www.instagram.com'] },
  youtube: { url: 'https://www.youtube.com/', surface: 'Home recommendations', hosts: ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'] }
});
const stops = new Set(['budget', 'feed_ended', 'login_required', 'no_session', 'browser_unavailable', 'wrong_surface', 'challenge', 'rate_limited', 'user_stopped']);
const unavailable = new Set(['login_required', 'no_session', 'browser_unavailable', 'wrong_surface']);
const kinds = new Set(['post', 'transcript', 'carousel', 'audio', 'visual']);
const MAX_MINUTES = 10;
const note = 'Personalized, non-representative sample. Feed order is not publish order, popularity or consensus. Keep separate from public search; no independent verification by this CLI.';
function feedPlan(source, { optedIn, limit = 30 } = {}) {
  if (optedIn !== true) throw Error('personalized feed requires explicit task opt-in (--personalized)');
  if (!Object.hasOwn(routes, source)) throw Error('choose one personalized feed: tiktok, x, instagram, youtube');
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw Error('feed item budget must be 1..100');
  const { url, surface } = routes[source];
  return { mode: 'personalized_feed', source, surface, url, limit, maxMinutes: MAX_MINUTES, status: 'browser_handoff', session: 'unverified',
    next: 'Use only the authorized native browser UI. Verify an existing sign-in and the selected surface in the UI before reading cards. Do not pass browser state to the CLI.', note };
}
function feedPost(source, raw) {
  try {
    const u = new URL(raw);
    if (!routes[source].hosts.includes(u.hostname) || u.username || u.password || u.port || u.protocol !== 'https:') return null;
    // A YouTube playlist/community/feed page with an attached v= value is not a video.
    if (source === 'youtube' && !(u.hostname === 'youtu.be' ? /^\/[\w-]{11}\/?$/ : /^\/(watch\/?|(?:shorts|live)\/[\w-]{11}\/?|embed\/[\w-]{11}\/?|v\/[\w-]{11}\/?|watch_popup\/?)$/).test(u.pathname)) return null;
    if (source !== 'youtube' && !/^\/[\w@./-]+\/?$/.test(u.pathname)) return null;
    const t = target(u.href);
    return t?.source === source ? t : null;
  } catch { return null; }
}
const timestamp = s => typeof s === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(s) ? Date.parse(s) : NaN;
const only = (record, keys) => record && typeof record === 'object' && !Array.isArray(record) && Object.keys(record).every(k => keys.includes(k));
function feedSample(rows, source, { optedIn, limit, now = Date.now() } = {}) {
  const plan = feedPlan(source, { optedIn, limit });
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > plan.limit + 1) throw Error('provide a feed header and at most the chosen number of observation rows');
  const [header, ...observations] = rows;
  if (!only(header, ['session', 'startedAt', 'endedAt', 'stopReason', 'cardsSeen', 'surface']) ||
    !['confirmed', 'unavailable'].includes(header.session) || !stops.has(header.stopReason)) throw Error('invalid feed header');
  const start = timestamp(header.startedAt), end = timestamp(header.endedAt);
  if (!(start <= end && end <= now && end - start <= MAX_MINUTES * 60000)) throw Error('invalid feed observation window');
  const active = header.session === 'confirmed';
  if (active ? header.surface !== plan.surface || unavailable.has(header.stopReason) : observations.length !== 0 || header.cardsSeen !== 0 || header.surface !== undefined || !unavailable.has(header.stopReason) && !['challenge', 'rate_limited', 'user_stopped'].includes(header.stopReason)) throw Error('feed evidence requires an existing signed-in session and verified surface');
  if (!Number.isInteger(header.cardsSeen) || header.cardsSeen < 0 || header.cardsSeen > plan.limit) throw Error('invalid number of feed cards');
  const deduped = new Map(), positions = new Set();
  let eligible = 0;
  for (const row of observations) {
    if (!only(row, ['position', 'url', 'type', 'observedAt', 'status', 'public', 'note']) || row.public !== true ||
      !['reviewed', 'candidate', 'out_of_scope'].includes(row.status) || !Number.isInteger(row.position) || row.position < 1 || row.position > header.cardsSeen || positions.has(row.position)) throw Error('invalid public feed observation');
    positions.add(row.position);
    const t = feedPost(source, row.url), at = timestamp(row.observedAt);
    if (!t || !(at >= start && at <= end)) throw Error('feed observation must use a matching native permalink within the sample window');
    if (row.status !== 'reviewed') continue;
    if (!kinds.has(row.type) || typeof row.note !== 'string' || !/\p{L}|\p{N}/u.test(row.note) || row.note.length > 500) throw Error('reviewed posts need a short note from inspected original content and an evidence type');
    eligible++;
    if (!deduped.has(t.id) || deduped.get(t.id).position > row.position) deduped.set(t.id, { url: t.url, position: row.position, observedAt: row.observedAt, type: row.type });
  }
  const reviewed = [...deduped.values()].sort((a, b) => a.position - b.position);
  return { mode: plan.mode, source, surface: active ? plan.surface : null, status: !active ? 'unavailable' : reviewed.length ? 'sampled' : 'no_reviewed_posts',
    startedAt: header.startedAt, endedAt: header.endedAt, stopReason: header.stopReason, cardsSeen: header.cardsSeen,
    visibleRange: header.cardsSeen ? [1, header.cardsSeen] : null, reviewedCount: reviewed.length, duplicateReviewed: eligible - reviewed.length, reviewed, note };
}
module.exports = { feedPlan, feedSample };
