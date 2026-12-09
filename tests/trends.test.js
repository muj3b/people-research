'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const { trends, target } = require('../scripts/trends');
const link = (id, kind = 'video') => `https://www.tiktok.com/@creator/${kind}/${1000000000 + id}`;
const clock = '2026-12-08T22:00:00Z';
const evidence = (date, likes, views) => ({ retrievalStatus: 'retrieved', evidence: { date, likes, views, observedAt: clock, route: 'tiktok_post_metadata' } });

test('ranks only dated posts within inclusive UTC window and distinguishes zero from missing', async () => {
  const rows = [evidence('2026-12-02', 0, 1), evidence('2026-12-08T21:59:59Z', null, 5), evidence('2026-12-07', 9, 33), evidence('2026-12-01T23:59:59Z', 99, 99), evidence(null, 100, 90), evidence('2026-12-08T23:00:00Z', 999, 200), evidence('2026-12-08T03:00:00+06:00', 4, 90)];
  const r = await trends({ inputs: rows.map((_, i) => link(i)), sort: 'likes', clock }, { read: async t => rows[Number(t.id) - 1000000000] });
  assert.deepEqual(r.window, { since: '2026-12-02', until: '2026-12-08', timezone: 'UTC', inclusive: true });
  assert.deepEqual(r.results.map(x => x.likes), [9, 4, 0, null]);
  assert.equal(r.counts.outsideWindow, 1);
  assert.equal(r.counts.unknownDates, 2);
  assert.equal(r.counts.missingSortMetric, 1);
  assert.equal(r.scope, 'matched_public_sample_not_platform_rank');
});

test('round-robin variants and deduped public links retain query provenance', async () => {
  const groups = { first: [1, 2, 3], second: [4, 2, 5] };
  const visits = [];
  const r = await trends({ queries: ['first', 'second'], limit: 3, sort: 'views', clock }, {
    search: async q => ({ retrievalStatus: 'retrieved', candidates: groups[q].map(i => ({ url: link(i) })) }),
    read: async t => { visits.push(Number(t.id) - 1000000000); return evidence('2026-12-07', 0, Number(t.id)); }
  });
  assert.deepEqual(visits, [1, 4, 2]);
  assert.deepEqual(r.results[1].foundVia, ['first', 'second']);
  assert.equal(r.counts.uniqueCandidates, 5);
  assert.equal(r.unavailable[0].reason, 'sample_budget');
});

test('a native search challenge stops further native requests but preserves verified browser input', async () => {
  const notes = { url: link(1, 'photo'), route: 'tiktok_post_browser', date: '2026-12-07', observedAt: clock, likes: 0 };
  const r = await trends({ queries: ['a', 'b'], inputs: [notes, link(2), 'https://tiktok.com.evil.test/@creator/video/1234567890'], clock }, {
    search: async q => { assert.equal(q, 'a'); return { retrievalStatus: 'blocked', error: 'challenge_detected' }; },
    read: async () => assert.fail('no more native access')
  });
  assert.equal(r.discovery[1].outcome, 'deferred');
  assert.equal(r.results[0].kind, 'photo');
  assert.equal(r.results[0].route, 'tiktok_post_browser');
  assert.equal(r.unavailable[0].outcome, 'deferred');
  assert.equal(r.counts.rejectedInputs, 1);
});

test('native detail validates exact post metadata, strips tracking and stops at HTTP 429', async () => {
  const url = link(1);
  const item = { id: '1000000001', desc: 'Real description', createTime: Date.parse('2026-12-06') / 1000, stats: { playCount: 10, diggCount: 0 } };
  const hydration = id => `<script id="SIGI_STATE" type="application/json">${JSON.stringify({ ItemModule: { [id]: { ...item, id } } })}</script>`;
  const requests = [];
  const r = await trends({ inputs: [url + '?utm_source=share', link(2), link(3), link(4)], clock, cfg: { minDelayMs: 0,
    fetchImpl: async (url, init) => {
      requests.push(url);
      assert.equal(init.redirect, 'error');
      assert(!init.headers.cookie);
      const limited = url === link(3);
      return { ok: !limited, status: limited ? 429 : 200, headers: new Headers(), text: async () => hydration('1000000001') };
    }
  } });
  assert.deepEqual(requests, [url, link(2), link(3)]);
  assert.equal(r.results[0].views, 10);
  assert.deepEqual(r.unavailable.map(x => x.outcome), ['unavailable', 'rate_limited', 'deferred']);
  assert.equal(r.stopReason, 'native_detail_access_limit');
  assert.equal(target('https://u:p@www.tiktok.com/@creator/video/1000000001'), null);
  assert.equal(target('https://www.tiktok.com/@creator/video/1000000001/extra'), null);
});

test('CLI rejects impossible dates, unknown sorts and missing input without network requests', () => {
  for (const args of [['--since', '2026-02-30', '--query', 'foo'], ['--sort', 'top', '--query', 'foo'], []]) {
    const r = spawnSync(process.execPath, ['scripts/people-research.js', 'trends', ...args], { encoding: 'utf8' });
    assert.equal(r.status, 1, r.stdout + r.stderr);
  }
});

test('README puts the copyable prompt immediately under the original GIF and benchmark immediately after', () => {
  const s = readFileSync('README.md', 'utf8');
  assert.match(s, /intro\.gif\?v=3[^\n]*\n<\/p>\n\n## 🚨 Send this prompt to your bot agent\n\n```text\n[\s\S]*?\n```\n\n## How it stacks up\n\n\|/);
  for (const name of ['Monid Free Social API', 'Last 30 Days', 'Agent Reach', 'Sherlock', 'Maigret', 'Social Analyzer']) assert(s.includes(`[${name}]`));
});
