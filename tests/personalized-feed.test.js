'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { feedPlan, feedSample } = require('../scripts/personalized-feed');
const optedIn = { optedIn: true, now: Date.parse('2026-01-01T12:10:00Z') };
const header = { session: 'confirmed', surface: 'For You', startedAt: '2026-01-01T12:00:00Z', endedAt: '2026-01-01T12:04:00Z', stopReason: 'budget', cardsSeen: 6 };
const post = { position: 3, url: 'https://www.tiktok.com/@example/video/123', type: 'transcript', observedAt: '2026-01-01T12:02:00Z', status: 'reviewed', public: true, note: 'Original speech inspected.' };
const audit = (rows, opts = optedIn) => feedSample(rows, 'tiktok', opts);
const cli = (...args) => spawnSync(process.execPath, [path.join(__dirname, '../scripts/people-research.js'), ...args], { encoding: 'utf8' });

test('public planning stays public; feed audit rejects before opening a file unless opted in', () => {
  assert.equal(JSON.parse(cli('deep-plan', '--query', 'sample').stdout).mode, 'deep_public_research');
  assert.match(cli('feed-sample', '--sources', 'tiktok', '--file', 'nonexistent').stderr, /explicit task opt-in/);
  assert.match(cli('deep-plan', '--personalized', '--query', 'sample').stderr, /only for feed-plan or feed-sample/);
  assert.throws(() => audit([header, post], {}), /opt-in/);
});
test('feed plans are bounded handoffs, not logged-in results', () => {
  for (const source of ['tiktok', 'x', 'youtube', 'instagram']) {
    const plan = feedPlan(source, optedIn);
    assert.equal(plan.session, 'unverified');
    assert.equal(plan.status, 'browser_handoff');
    assert.equal(plan.limit, 30);
  }
  assert.throws(() => feedPlan('x,tiktok', optedIn), /choose one/);
  assert.throws(() => feedPlan('x', { ...optedIn, limit: 101 }), /item budget/);
});
test('unavailable session or wrong surface cannot produce feed coverage', () => {
  const { surface, ...rest } = header;
  const missing = { ...rest, session: 'unavailable', cardsSeen: 0, stopReason: 'no_session' };
  assert.equal(audit([missing]).status, 'unavailable');
  assert.throws(() => audit([missing, post]), /signed-in session/);
  assert.throws(() => audit([{ ...header, surface: 'Following' }, post]), /verified surface/);
});
test('counts inspected originals once and preserves visible order, not notes or tracking', () => {
  const r = audit([header, post, { ...post, position: 2, status: 'candidate', url: 'https://www.tiktok.com/@example/photo/456' }, { ...post, position: 1, url: `${post.url}?track=synthetic#fragment` }]);
  assert.equal(r.status, 'sampled');
  assert.equal(r.reviewedCount, 1);
  assert.equal(r.duplicateReviewed, 1);
  assert.deepEqual(r.visibleRange, [1, 6]);
  assert.deepEqual(r.reviewed, [{ url: post.url, position: 1, observedAt: post.observedAt, type: post.type }]);
  assert.match(r.note, /non-representative/);
});
test('rejects private, wrong-platform, non-post and credential-bearing records', () => {
  assert.throws(() => audit([header, { ...post, public: false }]), /invalid public/);
  assert.throws(() => audit([header, { ...post, cookie: 'synthetic' }]), /invalid public/);
  for (const url of ['https://www.tiktok.com/foryou', 'https://x.com/sample/status/1', 'https://fake.tiktok.com/@sample/video/1', 'https://synthetic@example@www.tiktok.com/@sample/video/1']) assert.throws(() => audit([header, { ...post, url }]), /native permalink/);
});
test('validates card and time boundaries and never counts a candidate as reviewed', () => {
  assert.throws(() => audit([header, post], { ...optedIn, limit: 5 }), /number of feed cards/);
  assert.throws(() => audit([header, post, post]), /invalid public/);
  assert.throws(() => audit([header, { ...post, position: 7 }]), /invalid public/);
  assert.throws(() => audit([header, { ...post, observedAt: '2026-01-01T12:06:00Z' }]), /sample window/);
  assert.throws(() => audit([header, { ...post, note: '' }]), /short note/);
  assert.equal(audit([header, { ...post, status: 'candidate' }]).status, 'no_reviewed_posts');
});
