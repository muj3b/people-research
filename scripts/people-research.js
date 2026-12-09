#!/usr/bin/env node
'use strict';
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { existsSync } = require('node:fs');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { parseArgs } = require('node:util');
const native = require('./people-research-native');
const remote = require('./transcript-batch');
const extra = require('./extra-adapters');
const run = promisify(execFile);
const bin = path.resolve(__dirname, '../.people-research/venv/bin');
const yt = path.join(bin, 'yt-dlp');
const python = path.join(bin, 'python');
const cfg = { attempts: 1, timeoutMs: 12000, minDelayMs: 600 };
const tools = { youtube: 'youtube.com', tiktok: 'tiktok.com', instagram: 'instagram.com', facebook: 'facebook.com', x: 'x.com', reddit: 'reddit.com', threads: 'threads.com', linkedin: 'linkedin.com', bluesky: 'bsky.app', hackernews: 'news.ycombinator.com' };
const nativeSources = { tiktok: native.tiktokSearch, reddit: native.collectRedditPages, bluesky: native.collectBlueskyPages, hackernews: native.collectHnPages };
const ytdlpFlags = ['--ignore-config', '--no-cache-dir', '--no-playlist', '--no-warnings', '--socket-timeout', '12', '--retries', '0', '--js-runtimes', 'node'];
const json = x => console.log(JSON.stringify(x, null, 2));
const missing = error => ({ status: 'tool_unavailable', error });
function processError(e) {
  const s = String(e.stderr || e.message || '');
  if (/\b429\b|rate.?limit/i.test(s)) return { status: 'rate_limited', error: 'upstream_rate_limit' };
  if (/sign in|captcha|private|log.?in|not a bot|HTTP Error 403|geo.?restrict/i.test(s)) return { status: 'blocked', error: 'platform_access_block' };
  return { status: 'unavailable', error: e.killed ? 'timeout' : /no subtitles|no captions/i.test(s) ? 'no_captions' : 'extractor_unavailable' };
}
const blocked = r => ['blocked', 'rate_limited', 'auth_required', 'forbidden'].includes(r?.status);
async function doctor(probe) {
  async function check(exe, args) { try { return (await run(exe, args, { timeout: 5000 })).stdout.trim() || true; } catch { return false; } }
  const [ytDlp, galleryDl, youtubeCaptions, whisper, ffmpeg] = await Promise.all([
    check(yt, ['--version']), check(path.join(bin, 'gallery-dl'), ['--version']),
    check(python, ['-c', 'import youtube_transcript_api']), check(python, ['-c', 'import faster_whisper']), check('ffmpeg', ['-version'])
  ]);
  const tests = { native: await native.selfTest(), adapters: extra.selfTest(), remote: await remote.selfTest() };
  return { mode: ytDlp ? 'cli_with_media_tools' : 'native_cli_only', tools: { node: process.version, ytDlp, galleryDl, youtubeCaptions, whisper, ffmpeg: !!ffmpeg }, tests,
    live: probe ? await discover('public libraries', ['youtube', 'tiktok', 'reddit', 'bluesky', 'hackernews'], { limit: 3, pages: 1 }) : 'not_run',
    note: 'Install/self-tests do not prove live platform coverage. Browser/connector access is checked by your agent. Whisper first use downloads a model.' };
}
async function youtubeSearch(query, limit) {
  if (!existsSync(yt)) return missing('yt_dlp_not_installed');
  try {
    const r = await run(yt, [...ytdlpFlags, '--flat-playlist', '--dump-single-json', `ytsearch${limit}:${query}`], { timeout: 30000, maxBuffer: 4e6 });
    const x = JSON.parse(r.stdout);
    if (!Array.isArray(x.entries)) return { status: 'unavailable', error: 'unexpected_search_response' };
    const candidates = x.entries.filter(e => /^[\w-]{11}$/.test(e.id || '')).map(e => ({ source: 'youtube', id: e.id, url: `https://www.youtube.com/watch?v=${e.id}`, title: e.title || '', date: null, mediaKind: 'video', provenance: 'platform_search' }));
    return { status: candidates.length ? 'retrieved' : 'empty', candidates };
  } catch (e) { return processError(e); }
}
async function discover(query, sources, options) {
  return Object.fromEntries(await Promise.all(sources.map(async source => {
    const indexQuery = `site:${tools[source]} ${query}`;
    let result;
    try {
      result = source === 'youtube' ? await youtubeSearch(query, options.limit) : nativeSources[source] ? await nativeSources[source](query, { ...cfg, ...options }) : { status: 'browser_or_connector_required' };
    } catch { result = { status: 'unavailable', error: 'collector_failed' }; }
    const coverage = result.candidates?.length ? (result.partial ? 'partial' : 'retrieved') : result.error || result.errors?.length ? 'unavailable' : result.status === 'browser_or_connector_required' ? 'browser_or_connector_required' : 'no_results';
    return [source, { ...result, coverage, fallback: { try: 'installed connector or site UI; then web index; verify primary links', indexQuery } }];
  })));
}
async function captions(target, language) {
  if (!existsSync(yt)) return missing('yt_dlp_not_installed');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'people-research-captions-'));
  try {
    await run(yt, [...ytdlpFlags, '--skip-download', '--write-subs', '--write-auto-subs', '--sub-langs', `${language},${language}-orig`, '--sub-format', 'vtt', '--playlist-items', '1', '-o', path.join(dir, 'captions.%(ext)s'), '--', target.url], { timeout: 45000, maxBuffer: 1e6 });
    for (const file of (await fs.readdir(dir)).sort((a,b) => Number(b.includes('-orig'))-Number(a.includes('-orig')))) {
      if (!file.endsWith('.vtt')) continue;
      const p = path.join(dir, file);
      if ((await fs.stat(p)).size > 2e6) continue;
      const parsed = native.parseVtt(await fs.readFile(p, 'utf8'), true);
      if (parsed.text?.trim()) return { status: 'ok', text: parsed.text, segments: parsed.segments, language, provenance: 'platform_captions_via_yt_dlp' };
    }
    return { status: 'no_captions' };
  } catch (e) { return processError(e); }
  finally { await fs.rm(dir, { recursive: true, force: true }); }
}
async function pyJson(script, args, timeout, env = process.env) {
  if (!existsSync(python)) return missing('python_venv_not_installed');
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'people-research-python-'));
  try { return JSON.parse((await run(python, [path.join(__dirname, script), ...args], { timeout, env: { ...env, TMPDIR: tmp, TMP: tmp, TEMP: tmp }, maxBuffer: 4e6 })).stdout); }
  catch (e) { return processError(e); }
  finally { await fs.rm(tmp, { recursive: true, force: true }); }
}
async function tiktokCaption(target, language) {
  const x = await native.tiktokVideo(target.url, { ...cfg, language });
  if (x.transcript?.trim() && x.language?.toLowerCase().split(/[-_]/)[0] === language.toLowerCase().split('-')[0]) {
    return { status: 'ok', text: x.transcript, segments: x.segments, language: x.language, provenance: 'platform_tiktok_vtt' };
  }
  return { status: x.captionStatus === 'native_vtt' ? 'other_language' : x.retrievalStatus === 'retrieved' ? 'no_captions' : x.retrievalStatus, error: x.error || x.captionStatus };
}
const defaultDeps = { captions, tiktokCaption, pyJson, remoteBatch: remote.runBatch };
async function batch(input, options, deps = defaultDeps) {
  const out = new Array(input.length), seen = new Map(), targets = [];
  for (let i = 0; i < input.length; i++) {
    const row = typeof input[i] === 'string' ? { url: input[i] } : input[i] || {};
    const v = remote.validate(row.url, null, { videoValidated: row.videoValidated === true });
    if (!v.ok) { out[i] = { inputIndex: i, status: 'rejected', error: v.error }; continue; }
    const first = seen.get(v.key);
    if (first) { first.duplicates.push(i); continue; }
    const t = { ...v, publicValidated: row.publicValidated === true, videoValidated: row.videoValidated === true, index: i, duplicates: [], attempts: [] };
    seen.set(v.key, t);
    targets.push(t);
  }
  const pending = [], deferredPlatforms = new Set();
  const finish = (t, r) => {
    const result = { url: t.url, platform: t.platform, attempts: t.attempts, ...r, inputIndex: t.index };
    out[t.index] = result;
    for (const i of t.duplicates) out[i] = { ...result, inputIndex: i, duplicateOf: t.index };
  };
  for (const t of targets.slice(0, options.limit)) {
    if (deferredPlatforms.has(t.platform)) { finish(t, { status: 'rate_limited', error: 'platform_deferred_for_batch' }); continue; }
    const routes = [];
    if (t.platform === 'tiktok') routes.push(['tiktok_vtt', () => deps.tiktokCaption(t, options.language)]);
    routes.push(['yt_dlp_captions', () => deps.captions(t, options.language)]);
    if (t.platform === 'youtube') routes.push(['youtube_transcript_api', () => deps.pyJson('captions.py', [t.key.split(':')[1], options.language], 22000)]);
    let finished = false;
    for (const [route, call] of routes) {
      const r = await call();
      t.attempts.push({ route, status: r.status, error: r.error });
      if (r.status === 'ok' && r.text?.trim()) { finish(t, { provenance: route, ...r }); finished = true; break; }
      if (blocked(r)) {
        if (r.status === 'rate_limited') deferredPlatforms.add(t.platform);
        finish(t, r); finished = true; break;
      }
    }
    if (!finished) pending.push(t);
    if (deps === defaultDeps) await new Promise(resolve => setTimeout(resolve, 700));
  }
  for (const t of targets.slice(options.limit)) finish(t, { status: 'deferred', error: 'batch_limit' });
  const eligible = pending.filter(t => options.remote && t.publicValidated && t.attempts.some(x => x.status !== 'tool_unavailable') && !deferredPlatforms.has(t.platform));
  const remoteRows = eligible.length ? await deps.remoteBatch(eligible.map(t => ({ url: t.url, videoValidated: t.videoValidated, publicValidated: true, nativeMiss: true, lang: options.language })), { approvedPublicProcessing: true, maxUrls: 10, concurrency: 1, staggerMs: 1000, attempts: 1 }) : [];
  const results = new Map(eligible.map((t,i) => [t, remoteRows[i]]));
  let whisperUsed = 0;
  for (const t of pending) {
    if (deferredPlatforms.has(t.platform)) { finish(t, { status: 'rate_limited', error: 'platform_deferred_for_batch' }); continue; }
    const r = results.get(t);
    if (r) {
      t.attempts.push({ route: 'public_url_provider', status: r.status, error: r.error });
      if (r.ok) { finish(t, { status: 'ok', text: r.text || r.segments.map(s => s.text).join(' '), segments: r.segments, provenance: r.origin, method: r.method, sourceService: r.sourceService }); continue; }
      if (r.status === 'async_pending') { finish(t, { status: 'async_pending', jobId: r.job_id ?? r.jobId }); continue; }
    }
    if (options.whisper && t.publicValidated && whisperUsed < 5) {
      whisperUsed++;
      const local = await deps.pyJson('local-video-transcribe.py', [t.url, '--model', options.model], 900000);
      t.attempts.push({ route: 'local_whisper', status: local.status, error: local.error });
      finish(t, { ...local, provenance: local.status === 'ok' ? 'local_asr' : undefined });
    } else finish(t, { status: 'unavailable', error: !t.publicValidated && (options.remote || options.whisper) ? 'public_visibility_not_verified' : options.whisper && whisperUsed >= 5 ? 'local_asr_batch_limit' : 'no_usable_transcript' });
  }
  return out;
}
async function readItems(values) {
  const list = [...(values.url || [])];
  if (values.file) {
    const stat = await fs.stat(values.file);
    if (!stat.isFile() || stat.size > 128000) throw Error('batch file must be a regular file of at most 128 KB');
    const lines = (await fs.readFile(values.file, 'utf8')).split(/\r?\n/).filter(x => x.trim());
    list.push(...lines.map(x => x.trim().startsWith('{') ? JSON.parse(x) : x.trim()));
  }
  if (!list.length || list.length > 100) throw Error('provide 1 to 100 inputs via --url or --file');
  return list;
}
async function slides(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.search || u.hash || !['www.tiktok.com', 'tiktok.com'].includes(u.hostname) || !/^\/@[^/]+\/photo\/\d+\/?$/.test(u.pathname)) {
    return { status: 'browser_required', note: 'Verify post and navigate Next/Previous in native order; only clean TikTok /photo/ URLs supported by this CLI route.' };
  }
  const res = await native.textRequest(u.toString(), {}, cfg);
  if (!res.ok) return { status: res.retrievalStatus, error: res.error };
  const p = native.parseTikTokImagePost(res.body);
  const id = u.pathname.replace(/\/$/, '').split('/').at(-1);
  const imageList = p.slides.map(x => ({ index: x.index, url: x.url })).filter(x => {
    try { const u = new URL(x.url); return u.protocol === 'https:' && !u.port && !u.username && !u.password && /(^|\.)(tiktokcdn(?:-us|-eu)?\.com|tiktokv\.com|byteoversea\.com)$/.test(u.hostname); } catch { return false; }
  });
  if (String(p.id) !== id || !imageList.length || imageList.some((x,i) => x.index !== i) || imageList.length !== p.slides.length) return { status: 'browser_required', note: 'Could not confirm complete native order.' };
  return { status: 'ordered_image_links', url, slides: imageList, note: 'Open each image to read it. The links alone are not slide evidence.' };
}
async function posts(inputs, limit) {
  const out = [], seen = new Map(), limited = new Set();
  for (let i = 0; i < inputs.length; i++) {
    const raw = typeof inputs[i] === 'string' ? inputs[i] : inputs[i]?.url;
    let u;
    try { u = new URL(raw); } catch { out.push({ status: 'rejected', index: i }); continue; }
    if (u.protocol !== 'https:' || u.port || u.username || u.password) { out.push({ status: 'rejected', index: i }); continue; }
    const host = u.hostname.replace(/^www\./, '');
    let id, route, get;
    if (['x.com','twitter.com'].includes(host) && (id = u.pathname.match(/^\/\w+\/status\/(\d{1,25})\/?$/)?.[1])) {
      route = 'x_public_mirror'; get = () => extra.fxStatus(id, cfg);
    } else if (host === 'news.ycombinator.com' && u.pathname === '/item' && /^\d{1,12}$/.test(u.searchParams.get('id') || '')) {
      id = u.searchParams.get('id'); route = 'hackernews_native';
      get = async () => { const r = await native.hnItem(id, cfg); const x = r.data; return { status: r.status, error: r.error, evidence: r.ok && !x.dead && !x.deleted ? { title: x.title || '', text: extra.text(x.text || ''), author: x.by, date: native.parseDateSafe(x.time) } : null }; };
    } else { out.push({ status: 'browser_required', index: i, host }); continue; }
    const key = route + ':' + id;
    if (seen.has(key)) { const j = seen.get(key); out.push({ ...out[j], index: i, duplicateOf: j }); continue; }
    if (seen.size >= limit || limited.has(route)) { out.push({ status: 'deferred', index: i, route }); continue; }
    seen.set(key, i);
    const r = await get();
    if (r.status === 429) limited.add(route);
    const evidence = r.evidence || r.items?.[0] || r.candidates?.[0];
    out.push({ index: i, route, id, status: evidence ? 'retrieved' : 'unavailable', http: r.status, error: r.error, evidence });
  }
  return out;
}
async function comments(inputs, cap) {
  const seen = new Map(), out = [], deferred = new Set();
  for (let i = 0; i < inputs.length; i++) {
    const raw = typeof inputs[i] === 'string' ? inputs[i] : inputs[i]?.url;
    let u;
    try { u = new URL(raw); } catch { out.push({ index: i, status: 'rejected' }); continue; }
    if (u.protocol !== 'https:' || u.username || u.password || u.port) { out.push({ index: i, status: 'rejected' }); continue; }
    const v = remote.validate(raw);
    const hnId = u.hostname === 'news.ycombinator.com' && u.pathname === '/item' ? u.searchParams.get('id') : '';
    const source = /^\d{1,12}$/.test(hnId || '') ? 'hackernews' : v.ok && v.platform === 'youtube' ? 'youtube' : null;
    if (!source) { out.push({ index: i, status: 'browser_required', host: u.hostname }); continue; }
    const key = source === 'youtube' ? v.key : 'hn:' + hnId;
    if (seen.has(key)) { const j = seen.get(key); out.push({ ...out[j], index: i, duplicateOf: j }); continue; }
    if (seen.size >= 10 || deferred.has(source)) { out.push({ index: i, status: 'deferred', source }); continue; }
    seen.set(key, i);
    let result;
    if (source === 'hackernews') {
      const r = await native.hnCommentTree(hnId, { ...cfg, includeComments: true, max: cap });
      if (r.errors.some(x => x.status === 429)) deferred.add(source);
      result = { source, status: r.commentCount ? 'retrieved' : r.errors.length ? 'unavailable' : 'empty', ...r };
    } else if (!existsSync(yt)) result = missing('yt_dlp_not_installed');
    else {
      try {
        const r = await run(yt, [...ytdlpFlags, '--skip-download', '--dump-single-json', '--get-comments', '--extractor-args', 'youtube:max_comments=' + cap, '--', v.url], { timeout: 45000, maxBuffer: 5e6 });
        const x = JSON.parse(r.stdout), id = v.key.split(':')[1];
        if (x.id !== id) throw Error('wrong_post');
        const rows = (Array.isArray(x.comments) ? x.comments : []).filter(c => c.text?.trim() && /^[\w.-]+$/.test(c.id || '')).slice(0, cap).map(c => ({ text: c.text, author: c.author, date: native.parseDateSafe(c.timestamp), parentId: c.parent, url: 'https://www.youtube.com/watch?v=' + id + '&lc=' + c.id }));
        result = { status: rows.length ? 'retrieved' : 'empty_or_unavailable', comments: rows, commentCount: rows.length, partial: true };
      } catch (e) {
        result = processError(e);
        if (result.status === 'rate_limited') deferred.add(source);
      }
    }
    out.push({ index: i, source, ...result });
  }
  return out;
}
async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === '--help') return console.log('people-research.js doctor [--live] | discover --query TOPIC [--sources youtube,tiktok,...] | transcripts --url URL [--file URLS.jsonl] [--remote] [--whisper] | posts --file URLS.txt | comments --file URLS.txt | slides --url TIKTOK_PHOTO_URL | hn-comments --id ID');
  const { values } = parseArgs({ args, options: {
    live: { type: 'boolean' }, query: { type: 'string' }, sources: { type: 'string' }, pages: { type: 'string' }, limit: { type: 'string' }, since: { type: 'string' }, until: { type: 'string' },
    url: { type: 'string', multiple: true }, file: { type: 'string' }, language: { type: 'string', default: 'en' }, model: { type: 'string', default: 'base' },
    whisper: { type: 'boolean' }, remote: { type: 'boolean' }, id: { type: 'string' }
  } });
  const number = (x, def, max) => { const n = x === undefined ? def : Number(x); if (!Number.isInteger(n) || n < 1 || n > max) throw Error(`expected integer in 1..${max}`); return n; };
  if (command === 'doctor') return json(await doctor(values.live));
  if (command === 'discover') {
    const query = values.query?.trim();
    if (!query || query.length > 250 || /[\r\n]/.test(query)) throw Error('provide a one-line --query of up to 250 characters');
    const sources = [...new Set((values.sources || Object.keys(tools).join(',')).split(',').map(x => x.trim()))];
    if (sources.some(s => !Object.hasOwn(tools, s))) throw Error('unknown source');
    for (const d of [values.since, values.until].filter(Boolean)) if (!/^\d{4}-\d\d-\d\d$/.test(d) || !Number.isFinite(Date.parse(d))) throw Error('use YYYY-MM-DD for dates');
    return json(await discover(query, sources, { limit: number(values.limit, 10, 25), pages: number(values.pages, 2, 5), since: values.since, until: values.until }));
  }
  if (command === 'transcripts') {
    if (!/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})?$/.test(values.language) || !['tiny','base','small'].includes(values.model)) throw Error('invalid language or model');
    return json(await batch(await readItems(values), { ...values, limit: number(values.limit, 10, 25) }));
  }
  if (command === 'comments') return json(await comments(await readItems(values), number(values.limit, 15, 50)));
  if (command === 'posts') return json(await posts(await readItems(values), number(values.limit, 10, 25)));
  if (command === 'slides' && values.url?.length === 1) return json(await slides(values.url[0]));
  if (command === 'hn-comments' && /^\d{1,12}$/.test(values.id || '')) return json(await native.hnCommentTree(values.id, { ...cfg, includeComments: true, max: number(values.limit, 20, 50) }));
  throw Error('unknown command or missing arguments; see --help');
}
module.exports = { batch, discover, slides, comments };
if (require.main === module) main().catch(e => { console.error(e.message); process.exitCode = 1; });
