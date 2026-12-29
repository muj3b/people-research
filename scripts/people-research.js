#!/usr/bin/env node
'use strict';
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { existsSync,readFileSync } = require('node:fs');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { parseArgs } = require('node:util');
const native = require('./people-research-native');
const remote = require('./transcript-batch');
const extra = require('./extra-adapters');
const {catalog, core, plan} = require('./sources');
const {publicSources, collect, channelFeed} = require('./public-sources');
const {mediaTarget} = require('./media-targets');
const {trade} = require('./trading');
const kit=require('./research-kit');
const ops=require('./operations');
const dashboard=require('./dashboard');
const { trends, day } = require('./trends');
const social = require('./social-trends');
const lab = require('./market-lab');
const depth = require('./deep-sample');
const feeds = require('./personalized-feed');
const photoImports = require('./tiktok-photo-import');
const run = promisify(execFile);
const bin = path.resolve(__dirname, '../.people-research/venv/bin');
const yt = path.join(bin, 'yt-dlp');
const python = path.join(bin, 'python');
function whisperPython() {
  if (process.env.WHISPER_PYTHON) return process.env.WHISPER_PYTHON;
  try { return readFileSync(path.resolve(bin,'../../whisper-python'),'utf8').trim() || python; } catch { return python; }
}
const cfg = { attempts: 1, timeoutMs: 12000, minDelayMs: 600 };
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
  const [ytDlp, galleryDl, youtubeCaptions, whisper, ffmpeg, tesseract] = await Promise.all([
    check(yt, ['--version']), check(path.join(bin, 'gallery-dl'), ['--version']),
    check(python, ['-c', 'import youtube_transcript_api']), check(whisperPython(), ['-c', 'import faster_whisper, yt_dlp']), check('ffmpeg', ['-version']), check('tesseract',['--version'])
  ]);
  const tests = { native: await native.selfTest(), adapters: extra.selfTest(), remote: await remote.selfTest() };
  const revision=await ops.revision();
  return { revision, mode: ytDlp ? 'cli_with_media_tools' : 'native_cli_only', tools: { node: process.version, ytDlp, galleryDl, youtubeCaptions, whisper, ffmpeg: !!ffmpeg, tesseract: !!tesseract, anonymousBrowserPackage: existsSync(path.resolve(bin,'../../browser/node_modules/playwright-core/package.json')) }, tests, whisperModelCachePresent: existsSync(path.resolve(bin,'../../models')),
    live: probe ? await discover('public libraries', ['youtube', 'tiktok', 'reddit', 'bluesky', 'hackernews', 'github', 'lemmy', 'stackexchange'], { limit: 3, pages: 1 }) : 'not_run',
    note: 'Install/self-tests do not prove live platform coverage. Browser/connector access is checked by your agent. Whisper first use downloads a model.' };
}
async function youtubeSearch(query, limit, timeout = 30000, opts) {
  if (!existsSync(yt)) return require('./youtube-public').youtubePublic(query, opts);
  try {
    const r = await run(yt, [...ytdlpFlags, '--flat-playlist', '--dump-single-json', `ytsearch${limit}:${query}`], { timeout, maxBuffer: 4e6 });
    const x = JSON.parse(r.stdout);
    if (!Array.isArray(x.entries)) return { status: 'unavailable', error: 'unexpected_search_response' };
    const candidates = x.entries.filter(e => /^[\w-]{11}$/.test(e.id || '')).map(e => ({ source: 'youtube', id: e.id, url: `https://www.youtube.com/watch?v=${e.id}`, title: e.title || '', date: null, mediaKind: 'video', provenance: 'platform_search' }));
    return { status: candidates.length ? 'retrieved' : 'empty', candidates };
  } catch (e) { return processError(e); }
}
async function creatorDiscovery(handle,cfg={}) {
  if(!/^[a-z0-9_][a-z0-9_.]{0,23}$/i.test(handle))throw Error('invalid_creator');
  const r=await extra.request('https://www.tiktok.com/embed/@'+handle,cfg,'text');
  if(!r.ok)return r;
  if(r.body.length>4000000)return {error:'creator_response_too_large',candidates:[]};
  const found=new Map();let lists=0,scanned=0;
  for(const [,attrs,body] of r.body.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if(!/\b(?:id=["']__FRONTITY_CONNECT_STATE__["']|type=["']application\/json["'])/i.test(attrs))continue;
    let data;try{data=JSON.parse(body)}catch{continue}
    const stack=[data];let budget=20000;
    while(stack.length&&budget-->0){
      const obj=stack.pop();if(!obj||typeof obj!=='object')continue;
      for(const [key,value] of Object.entries(obj)){
        if(key!=='videoList'||!Array.isArray(value)){if(value&&typeof value==='object')stack.push(value);continue;}
        lists++;
        for(const v of value){
          scanned++;
          if(!v||v.privateItem!==false||typeof v.id!=='string'||!/^\d{15,22}$/.test(v.id)||
             typeof v.authorUniqueId!=='string'||v.authorUniqueId.toLowerCase()!==handle.toLowerCase())continue;
          const title=typeof v.desc==='string'?v.desc.slice(0,500):'';
          found.set(v.id,{source:'tiktok',id:v.id,author:v.authorUniqueId,title,date:null,mediaKind:'video',
            url:'https://www.tiktok.com/@'+v.authorUniqueId+'/video/'+v.id,provenance:'public_creator_embed'});
        }
      }
    }
  }
  return {status:r.status,candidates:[...found.values()].slice(0,cfg.limit||12),postsScanned:scanned,partial:true,
    error:!lists?'creator_video_list_missing':scanned&&!found.size?'no_verified_public_creator_items':undefined,
    note:'One creator embed sample only. Dates unknown until the individual video is verified.'};
}
async function authorDiscovery(query,opts) {
  const match=query.toLowerCase(),candidates=[],seen=new Set();
  let cursor, response, postsScanned=0, skippedVisibility=0;
  for(let page=0; page<(opts.pages||1); page++) {
    response=await native.blueskyAuthorFeed(opts.actor,{...opts,cursor});
    skippedVisibility+=response.skippedVisibility||0;postsScanned+=(response.candidates||[]).length+(response.skippedVisibility||0);
    for(const item of response.candidates||[]) {
      if(seen.has(item.id)||!item.snippet.toLowerCase().includes(match))continue;
      seen.add(item.id);candidates.push({...item,text:item.snippet,provenance:'public_author_feed'});
    }
    if(response.error||!response.cursor||response.cursor===cursor||[401,403,429].includes(response.status))break;
    cursor=response.cursor;
  }
  return {...response,candidates,postsScanned,skippedVisibility,partial:!!response?.cursor,note:'Known public Bluesky author feed; literal match, not global search.'};
}
async function discover(query, sources, options) {
  const out = {};
  const days = options.days || 30;
  const since = options.since || new Date((options.until ? Date.parse(options.until) : Date.now()) - days*86400000).toISOString().slice(0,10);
  const opts = { ...cfg, ...options, since };
  // Bound cross-host fan-out. For each source retain its own outcome and next route.
  for (let offset=0;offset<sources.length;offset+=5) await Promise.all(sources.slice(offset,offset+5).map(async source => {
    if(opts.deadline && Date.now()>=opts.deadline){out[source]={coverage:"deferred",candidates:[]};return;}
    const next = { ...plan(source,query,days), after: since, ...(opts.until?{before:opts.until}:{}) };
    let r;
    try {
      r = opts.channel ? await channelFeed(source,opts.channel,query,opts) : source==='tiktok' && opts.creator ? await creatorDiscovery(opts.creator,opts) : source==='bluesky' && opts.actor ? await authorDiscovery(query,opts) : source === 'youtube' ? await youtubeSearch(query, opts.limit, opts.timeoutMs, opts) : nativeSources[source] ? await nativeSources[source](query, opts)
          : publicSources[source] ? await collect(publicSources[source],query,opts)
          : source==='mastodon' && opts.tag ? await extra.mastodonTag(opts.tag,opts)
          : { status: 'browser_or_connector_required' };
    } catch { r = { status: 'unavailable', error: 'collector_failed' }; }
    const errorStatus = r.errors?.at(-1)?.status;
    const access = r.retrievalStatus==='rate_limited'||r.status===429||errorStatus===429?'rate_limited':r.retrievalStatus==='blocked'||[401,403].includes(r.status)||[401,403].includes(errorStatus)?'blocked':null;
    const candidates = (r.candidates || []).filter(x=>opts.keepAllDates || !x.date || Date.parse(x.date)>=Date.parse(since) && (!opts.until || Date.parse(x.date)<Date.parse(opts.until)+86400000)).map(x=>({...x,dateStatus:x.date?'known':'date_unknown'}));
    const coverage = candidates.length ? (r.partial ? 'partial' : 'retrieved') : access || (r.status==='browser_or_connector_required'?'browser_or_connector_required':r.error||r.errors?.length||r.status==='tool_unavailable'?'unavailable':'no_results');
    out[source] = { ...r, candidates, coverage, fallback: { ...next, indexQuery:next.indexQueries[0] } };
  }));
  return Object.fromEntries(sources.map(source=>[source,out[source]]));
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
  const executable=script==='local-video-transcribe.py'?whisperPython():python;
  if (!existsSync(executable) && executable.includes(path.sep)) return missing('python_runtime_not_installed');
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'people-research-python-'));
  try { return JSON.parse((await run(executable, [path.join(__dirname, script), ...args], { timeout, env: { ...env, TMPDIR: tmp, TMP: tmp, TEMP: tmp }, maxBuffer: 4e6 })).stdout); }
  catch (e) { return processError(e); }
  finally { await fs.rm(tmp, { recursive: true, force: true }); }
}
function languageBase(code) {
  const tag=String(code||'').replaceAll('_','-');
  try { return new Intl.Locale(tag).language; } catch { return tag.split('-')[0].toLowerCase(); }
}
async function tiktokCaption(target, language, readVideo=native.tiktokVideo) {
  const x = await readVideo(target.url, { ...cfg, language });
  if (!x.transcript && x.tracksTried?.length) {
    const track=x.tracksTried.at(-1);
    const status=track.status===429||track.retrievalStatus==='rate_limited'?'rate_limited':
      [401,403].includes(track.status)||track.retrievalStatus==='blocked'?'blocked':'unavailable';
    return {status,error:'caption_track_unavailable',captionHost:track.host,httpStatus:track.status};
  }
  if (x.transcript?.trim() && languageBase(x.language) === languageBase(language)) {
    return { status: 'ok', text: x.transcript, segments: x.segments, language: x.language, visibility:x.metadata?.visibility||'unknown', provenance: 'platform_tiktok_vtt' };
  }
  return { status: x.captionStatus === 'native_vtt' ? 'other_language' : x.retrievalStatus === 'retrieved' ? 'no_captions' : x.retrievalStatus, error: x.error || x.captionStatus };
}
async function dailyCaptions(target,language,opts=cfg) {
  const id=target.key.split(':')[1];
  if(!/^[a-z0-9]+$/i.test(id))return {status:'rejected',error:'invalid_video_id'};
  const failure=(r,stage)=>({status:r.status===429?'rate_limited':r.retrievalStatus==='blocked'||[401,403].includes(r.status)?'blocked':'unavailable',httpStatus:r.status,error:stage+'_unavailable'});
  const r=await extra.request('https://api.dailymotion.com/video/'+id+'/subtitles?fields=id,language,url&limit=50',opts);
  if(!r.ok)return failure(r,'subtitle_list');
  const tracks=r.data.list;
  if(!Array.isArray(tracks))return {status:'unavailable',error:'invalid_subtitle_list'};
  if(r.data.total===0&&!tracks.length)return {status:'no_captions',error:'no_listed_captions'};
  const match=tracks.find(t=>t?.language&&languageBase(t.language)===languageBase(language));
  if(!match)return {status:tracks.length&&!r.data.has_more?'other_language':'unavailable',error:'requested_track_not_listed'};
  let u;try{u=new URL(match.url)}catch{return {status:'unavailable',error:'invalid_caption_url'}}
  if(u.protocol!=='https:'||u.username||u.password||u.port||!['www.dailymotion.com','api.dailymotion.com','dailymotion.com'].includes(u.hostname))return {status:'unavailable',error:'unverified_caption_host'};
  const file=await extra.request(u.href,opts,'text');if(!file.ok)return failure(file,'caption_file');
  if(/<html\b|<!doctype/i.test(file.body))return {status:'unavailable',error:'invalid_caption_file'};
  const vtt=file.body.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g,'$1.$2');
  const parsed=native.parseVtt(vtt,true);
  if(!parsed.text||!parsed.segments.length)return {status:'unavailable',error:'no_timed_cues'};
  return {status:'ok',text:parsed.text,segments:parsed.segments,language:match.language,provenance:'dailymotion_public_subtitles'};
}
const defaultDeps = { dailyCaptions, captions, tiktokCaption, pyJson, remoteBatch: remote.runBatch };
async function batch(input, options, deps = defaultDeps) {
  const out = new Array(input.length), seen = new Map(), targets = [];
  for (let i = 0; i < input.length; i++) {
    const row = typeof input[i] === 'string' ? { url: input[i] } : input[i] || {};
    const v = mediaTarget(row.url, row.videoValidated === true);
    if (!v.ok) { out[i] = { inputIndex: i, status: 'rejected', error: v.error }; continue; }
    const first = seen.get(v.key);
    if (first) { first.duplicates.push(i); first.publicValidated ||= row.publicValidated === true; continue; }
    const t = { ...v, publicValidated: row.publicValidated === true, videoValidated: row.videoValidated === true, index: i, duplicates: [], attempts: [] };
    seen.set(v.key, t);
    targets.push(t);
  }
  const pending = [], deferredPlatforms = new Map();
  const finish = (t, r) => {
    const result = { url: t.url, platform: t.platform, attempts: t.attempts, ...r, inputIndex: t.index };
    out[t.index] = result;
    for (const i of t.duplicates) out[i] = { ...result, inputIndex: i, duplicateOf: t.index };
  };
  for (const t of targets.slice(0, options.limit)) {
    if (deferredPlatforms.has(t.platform)) { finish(t, { status: deferredPlatforms.get(t.platform), error: 'platform_deferred_for_batch' }); continue; }
    const routes = [];
    if (t.platform === 'dailymotion' && deps.dailyCaptions) routes.push(['dailymotion_public_subtitles',()=>deps.dailyCaptions(t,options.language)]);
    if (t.platform === 'tiktok') routes.push(['tiktok_vtt', () => deps.tiktokCaption(t, options.language)]);
    routes.push(['yt_dlp_captions', () => deps.captions(t, options.language)]);
    if (t.platform === 'youtube') routes.push(['youtube_transcript_api', () => deps.pyJson('captions.py', [t.key.split(':')[1], options.language], 22000)]);
    let finished = false;
    for (const [route, call] of routes) {
      const r = await call();
      t.attempts.push({ route, status: r.status, error: r.error, ...(r.captionHost?{captionHost:r.captionHost,httpStatus:r.httpStatus}:{}) });
      if (r.status === 'ok' && r.text?.trim()) { finish(t, { provenance: route, ...r }); finished = true; break; }
      if (route==='dailymotion_public_subtitles' && ['no_captions','other_language'].includes(r.status) && !options.whisper) {finish(t,r);finished=true;break;}
      if (r.status === 'rejected') { finish(t,r); finished=true; break; }
      if (blocked(r)) {
        if (r.status === 'rate_limited' || options.stopOnGate) deferredPlatforms.set(t.platform,r.status);
        finish(t, r); finished = true; break;
      }
    }
    if (!finished) pending.push(t);
    if (deps === defaultDeps) await new Promise(resolve => setTimeout(resolve, 700));
  }
  for (const t of targets.slice(options.limit)) finish(t, { status: 'deferred', error: 'batch_limit' });
  const eligible = pending.filter(t => options.remote && t.remoteSupported !== false && t.publicValidated && t.attempts.some(x => x.status !== 'tool_unavailable') && !deferredPlatforms.has(t.platform));
  const remoteRows = eligible.length ? await deps.remoteBatch(eligible.map(t => ({ url: t.url, videoValidated: t.videoValidated, publicValidated: true, nativeMiss: true, lang: options.language })), { approvedPublicProcessing: true, maxUrls: 10, concurrency: 1, staggerMs: 1000, attempts: 1 }) : [];
  const results = new Map(eligible.map((t,i) => [t, remoteRows[i]]));
  let whisperUsed = 0;
  for (const t of pending) {
    if (deferredPlatforms.has(t.platform)) { finish(t, { status: deferredPlatforms.get(t.platform), error: 'platform_deferred_for_batch' }); continue; }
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
  if (String(p.id) !== id || !imageList.length || imageList.some((x,i) => x.index !== i) || imageList.length !== p.expectedSlideCount) return { status: 'browser_required', note: 'Could not confirm complete native order.' };
  return { status: 'ordered_image_links', url, slides: imageList, note: 'Open each image to read it. The links alone are not slide evidence.' };
}
// Read only fixed public API hosts. Never forward input query strings or fragments.
function postReader(host,path,opts) {
  const same=(url)=>{try{const x=new URL(url);return x.protocol==='https:'&&x.hostname===host&&x.pathname.replace(/\/$/,'')===path;}catch{return false}};
  const build=(route,url,decode)=>({route,id:path,get:async()=>{
    const r=await extra.request(url,opts);
    if(!r.ok)return r;
    const entry=decode(r.data);
    if(!entry||typeof entry.text!=='string'||!entry.text.trim())return {status:r.status,error:'unverified_or_empty_public_post'};
    return {status:r.status,evidence:{...entry,url:'https://'+host+path,provenance:route}};
  }});
  let m;
  if(host==='dev.to'&&/^\/[a-z0-9_-]+\/[a-z0-9_-]+$/i.test(path))return build('devto_public','https://dev.to/api/articles'+path,x=>same(x.url)&&{articleId:x.id,replyTotal:x.comments_count,title:x.title,text:x.body_markdown||extra.text(x.body_html),author:x.user?.username,date:x.published_at});
  if(host==='mastodon.social'&&(m=path.match(/^\/@[a-z0-9_]+\/(\d+)$/i)))return build('mastodon_public','https://mastodon.social/api/v1/statuses/'+m[1],x=>x.visibility==='public'&&!x.reblog&&same(x.url)&&{replyTotal:x.replies_count,text:extra.text(x.content),author:x.account?.acct,date:x.created_at});
  if(host==='lemmy.world'&&(m=path.match(/^\/post\/(\d+)$/)))return build('lemmy_public','https://lemmy.world/api/v3/post?id='+m[1],x=>{
    const p=x.post_view?.post;
    return p&&String(p.id)===m[1]&&!p.deleted&&!p.removed&&{replyTotal:x.post_view.counts?.comments,title:p.name,text:p.body,date:p.published,author:x.post_view.creator?.name};
  });
  if(host==='github.com'&&(m=path.match(/^\/([\w-]+)\/([\w.-]+)\/(issues|pull)\/(\d+)$/)))return build('github_public','https://api.github.com/repos/'+m[1]+'/'+m[2]+'/issues/'+m[4],x=>same(x.html_url)&&{replyTotal:x.comments,title:x.title,text:x.body,date:x.created_at,author:x.user?.login});
  if(host==='bsky.app'&&(m=path.match(/^\/profile\/([\w.-]+|did:plc:[a-z0-9]+)\/post\/([a-z0-9]+)$/i)))return {
    route:'bluesky_public',id:path,get:async()=>{
      const api='https://public.api.bsky.app/xrpc/';
      const profile=await extra.request(api+'app.bsky.actor.getProfile?actor='+encodeURIComponent(m[1]),opts);
      if(!profile.ok)return profile;
      const hidden={status:200,error:'guest_visibility_restricted',skippedVisibility:1};
      if(native.hiddenFromGuests(profile.data))return hidden;
      const {handle,did}=profile.data;
      if(!/^did:(plc|web):[\w.:%-]+$/.test(did)||![handle,did].includes(m[1]))return {error:'author_mismatch'};
      const uri='at://'+did+'/app.bsky.feed.post/'+m[2];
      const r=await extra.request(api+'app.bsky.feed.getPosts?uris='+encodeURIComponent(uri),opts);
      if(!r.ok)return r;
      const post=r.data.posts?.find(p=>p.uri===uri&&p.author?.did===did);
      if(native.hiddenFromGuests(post))return hidden;
      if(!post?.record?.text?.trim())return {status:r.status,error:'unverified_or_empty_public_post'};
      return {status:r.status,evidence:{uri,replyTotal:post.replyCount,text:post.record.text,author:handle,date:post.record.createdAt,url:'https://bsky.app'+path,provenance:'bluesky_public'}};
    }
  };
  return null;
}
async function posts(inputs, limit, opts=cfg) {
  const out = [], seen = new Map(), limited = new Set();
  for (let i = 0; i < inputs.length; i++) {
    const raw = typeof inputs[i] === 'string' ? inputs[i] : inputs[i]?.url;
    let u;
    try { u = new URL(raw); } catch { out.push({ status: 'rejected', index: i }); continue; }
    if (u.protocol !== 'https:' || u.port || u.username || u.password) { out.push({ status: 'rejected', index: i }); continue; }
    const host = u.hostname.replace(/^www\./, '');
    let id, route, get;
    const reader=postReader(host,u.pathname.replace(/\/$/,''),opts);
    if(reader)({id,route,get}=reader);
    else if (['x.com','twitter.com'].includes(host) && (id = u.pathname.match(/^\/\w+\/status\/(\d{1,25})\/?$/)?.[1])) {
      route = 'x_public_mirror'; get = () => extra.fxStatus(id, cfg);
    } else if (host === 'news.ycombinator.com' && u.pathname === '/item' && /^\d{1,12}$/.test(u.searchParams.get('id') || '')) {
      id = u.searchParams.get('id'); route = 'hackernews_native';
      get = async () => { const r = await native.hnItem(id, cfg); const x = r.data; return { status: r.status, error: r.error, evidence: r.ok && !x.dead && !x.deleted ? { title: x.title || '', text: extra.text(x.text || ''), author: x.by, date: native.parseDateSafe(x.time) } : null }; };
    } else { out.push({ status: 'browser_required', index: i, host }); continue; }
    const key = route + ':' + id;
    if (seen.has(key)) { const j = seen.get(key); out.push({ ...out[j], index: i, duplicateOf: j }); continue; }
    if (seen.size >= limit || limited.has(route)) { out.push({ status: 'deferred', index: i, route }); continue; }
    seen.set(key, i);
    let r;
    try{r=await get()}catch{r={error:'public_post_unavailable'}}
    if ([401,403,429].includes(r.status)||r.retrievalStatus==='blocked'||r.backoffSeconds)limited.add(route);
    const evidence = r.evidence || r.items?.[0] || r.candidates?.[0];
    out.push({ index: i, route, id, status: evidence ? 'retrieved' : r.status===429?'rate_limited':limited.has(route)?'blocked':'unavailable', http: r.status, error: r.error, skippedVisibility:r.skippedVisibility||0, evidence });
  }
  return out;
}
async function publicReplies(reader,cap,opts){
  const source=reader.route.replace(/_public$/,''), path=reader.id;
  const result={source,comments:[],commentCount:0,skippedVisibility:0,skippedEmpty:0,skippedDuplicate:0,skippedCap:0,partial:true};
  const fail=r=>({...result,status:r.status===429?'rate_limited':[401,403].includes(r.status)||r.retrievalStatus==='blocked'?'blocked':'unavailable',error:r.error||'public_reply_list_unavailable'});
  const original=await reader.get();
  if(!original.evidence)return {...fail(original),skippedVisibility:original.skippedVisibility||0};
  const total=original.evidence.replyTotal;
  if(Number.isInteger(total)&&total>=0)result.reportedTotal=total;
  const seen=new Set();
  function add(url,text,date,author){
    if(!url)return;
    if(typeof text!=='string'||!text.trim()){result.skippedEmpty++;return;}
    if(seen.has(url)){result.skippedDuplicate++;return;}
    if(seen.size>=cap){result.skippedCap++;return;}
    seen.add(url);result.comments.push({url,text,date:extra.dateValue(date),author});
  }
  let r;
  if(source==='github'){
    const [,owner,repo,,id]=path.split('/');
    const base='https://api.github.com/repos/'+owner+'/'+repo+'/issues/'+id;
    r=await extra.request(base+'/comments?per_page='+cap,opts);
    if(!r.ok||!Array.isArray(r.data))return fail(r);
    for(const x of r.data)if(x.issue_url===base&&Number.isSafeInteger(x.id))add(original.evidence.url+'#issuecomment-'+x.id,x.body,x.created_at,x.user?.login);
  }else if(source==='lemmy'){
    const id=path.split('/').pop();
    r=await extra.request('https://lemmy.world/api/v3/comment/list?post_id='+id+'&limit='+cap+'&sort=Top',opts);
    if(!r.ok||!Array.isArray(r.data.comments))return fail(r);
    for(const view of r.data.comments){const c=view.comment;
      if(c&&!c.removed&&!c.deleted&&String(c.post_id)===id&&Number.isSafeInteger(c.id))add('https://lemmy.world/comment/'+c.id,c.content,c.published,view.creator?.name);
    }
  }else if(source==='mastodon'){
    const id=path.split('/').pop();
    r=await extra.request('https://mastodon.social/api/v1/statuses/'+id+'/context',opts);
    if(!r.ok||!Array.isArray(r.data.descendants))return fail(r);
    result.skippedVisibility=r.data.descendants.filter(x=>x.in_reply_to_id===id&&x.visibility!=='public').length;
    for(const x of r.data.descendants)if(x.visibility==='public'&&!x.reblog&&x.in_reply_to_id===id&&/^https:\/\/[\w.-]+\//.test(x.url))add(x.url,extra.text(x.content),x.created_at,x.account?.acct);
  }else if(source==='bluesky'){
    const uri=original.evidence.uri;
    r=await extra.request('https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?depth=1&parentHeight=0&uri='+encodeURIComponent(uri),opts);
    if(!r.ok||r.data.thread?.post?.uri!==uri||!Array.isArray(r.data.thread?.replies))return fail(r);
    if(native.hiddenFromGuests(r.data.thread.post))return {...fail({error:'guest_visibility_restricted'}),skippedVisibility:1};
    for(const item of r.data.thread.replies){const p=item.post;
      if(native.hiddenFromGuests(p)){result.skippedVisibility++;continue;}
      const m=p?.uri?.match(/^at:\/\/(did:(?:plc|web):[\w.:%-]+)\/app\.bsky\.feed\.post\/([a-z0-9]+)$/i);
      if(m&&m[1]===p.author?.did&&p.record?.reply?.parent?.uri===uri)add('https://bsky.app/profile/'+m[1]+'/post/'+m[2],p.record.text,p.record.createdAt,p.author.handle);
    }
  }else if(source==='devto'){
    const id=original.evidence.articleId;
    if(!Number.isSafeInteger(id))return fail({error:'missing_article_id'});
    r=await extra.request('https://dev.to/api/comments?a_id='+id,opts);
    if(!r.ok||!Array.isArray(r.data))return fail(r);
    const queue=r.data.slice();
    for(let i=0;i<queue.length&&i<250&&seen.size<cap;i++){
      const c=queue[i];if(!c)continue;
      if(/^[a-z0-9]+$/i.test(c.id_code||'')&&/^[\w-]+$/.test(c.user?.username||''))add('https://dev.to/'+c.user.username+'/comment/'+c.id_code,extra.text(c.body_html),c.created_at,c.user.username);
      if(Array.isArray(c.children))queue.push(...c.children.slice(0,250));
    }
  }
  const accounted=seen.size+result.skippedVisibility+result.skippedEmpty+result.skippedCap;
  if(result.reportedTotal!==undefined)result.unaccounted=Math.max(0,result.reportedTotal-accounted);
  result.partial=result.reportedTotal===undefined||result.reportedTotal!==seen.size||accounted!==seen.size;
  return {...result,status:seen.size?'retrieved':'empty',commentCount:seen.size};
}
async function comments(inputs, cap, opts=cfg) {
  const seen = new Map(), out = [], deferred = new Set();
  for (let i = 0; i < inputs.length; i++) {
    const raw = typeof inputs[i] === 'string' ? inputs[i] : inputs[i]?.url;
    let u;
    try { u = new URL(raw); } catch { out.push({ index: i, status: 'rejected' }); continue; }
    if (u.protocol !== 'https:' || u.username || u.password || u.port) { out.push({ index: i, status: 'rejected' }); continue; }
    const v = remote.validate(raw);
    const hnId = u.hostname === 'news.ycombinator.com' && u.pathname === '/item' ? u.searchParams.get('id') : '';
    const reader=postReader(u.hostname.replace(/^www\./,''),u.pathname.replace(/\/$/,''),opts);
    const source = reader ? reader.route : /^\d{1,12}$/.test(hnId || '') ? 'hackernews' : v.ok && v.platform === 'youtube' ? 'youtube' : null;
    if (!source) { out.push({ index: i, status: 'browser_required', host: u.hostname }); continue; }
    const key = reader ? reader.route+':'+reader.id : source === 'youtube' ? v.key : 'hn:' + hnId;
    if (seen.has(key)) { const j = seen.get(key); out.push({ ...out[j], index: i, duplicateOf: j }); continue; }
    if (seen.size >= 10 || deferred.has(source)) { out.push({ index: i, status: 'deferred', source }); continue; }
    seen.set(key, i);
    let result;
    if(reader){
      try{result=await publicReplies(reader,cap,opts)}catch{result={status:'unavailable',error:'public_reply_list_unavailable'}}
      if(['blocked','rate_limited'].includes(result.status))deferred.add(source);
    } else if (source === 'hackernews') {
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
async function bulk(queries,sources,inputs,opts,{search=discover,transcribe=batch,canRead=platform=>['tiktok','dailymotion'].includes(platform)||existsSync(yt)||(platform==='youtube'&&existsSync(python))}={}) {
  const seen=new Set(), media=new Map(), stopped=new Set(), reports=[];
  function add(item) {
    const row=typeof item==='string'?{url:item}:item;
    const target=mediaTarget(row?.url,row?.videoValidated===true);
    if(!target.ok)return false;
    if(!media.has(target.key))media.set(target.key,{url:target.url,videoValidated:row.videoValidated===true});
    return true;
  }
  let rejected=0,duplicateInputs=0;
  for(const item of inputs){
    const size=media.size;
    if(!add(item))rejected++;
    else if(media.size===size)duplicateInputs++;
  }
  for(const q of queries) {
    const active=sources.filter(s=>!stopped.has(s));
    if(!active.length)break;
    const result=await search(q,active,opts);
    for(const [source,r] of Object.entries(result)) {
      if(['rate_limited','blocked'].includes(r.coverage)||r.backoffSeconds||[401,403,429].includes(r.status))stopped.add(source);
      const leads=[];
      for(const c of r.candidates||[]) {
        if(!c.url)continue;
        const key=source+':'+(c.id||c.url);
        if(seen.has(key))continue;
        seen.add(key);
        leads.push({url:c.url,title:c.title,date:c.date,dateStatus:c.dateStatus});
        if(!stopped.has(source)&&['youtube','tiktok','dailymotion','vimeo','twitch','rumble','soundcloud'].includes(source))add({url:c.url});
      }
      reports.push({query:q,source,postsScanned:r.postsScanned,skippedVisibility:r.skippedVisibility||0,coverage:r.coverage,error:r.error||r.errors?.at(-1)?.error,leads});
    }
  }
  const videos=[...media.values()].filter(x=>!stopped.has(mediaTarget(x.url,x.videoValidated).platform));
  const skippedNoReader=[], readable=[];
  for(const video of videos){
    const {platform}=mediaTarget(video.url,video.videoValidated);
    if(canRead(platform))readable.push(video);
    else skippedNoReader.push({url:video.url,platform,reason:'native_caption_reader_not_installed'});
  }
  const selected=readable.slice(0,opts.maxItems);
  const transcripts=selected.length?await transcribe(selected,{language:opts.language,limit:opts.maxItems,remote:false,whisper:false,stopOnGate:true}):[];
  return {mode:'terminal_only',uniqueLeads:seen.size,rejectedInputs:rejected,stoppedSources:[...stopped],reports,
    duplicateInputs,skippedNoReader,eligibleVideos:readable.length,skippedAfterGate:media.size-videos.length,remaining:readable.slice(selected.length),
    transcriptsWithText:transcripts.filter(r=>r.status==='ok'&&r.text?.trim()).length,transcripts};
}
// Explicit public-topic search only. No accounts, paid fill, stored cursors or destination fetches.
const indexes={x:'x/search_posts',facebook:'facebook/search_posts',tiktok:'tiktok/search_top',telegram:'telegram/search_channels'};
function indexLink(source,raw){
  let u;try{u=new URL(raw)}catch{return null}
  if(u.protocol!=='https:'||u.port||u.username||u.password)return null;
  const h=u.hostname.replace(/^www\./,''),p=u.pathname.replace(/\/$/,'');
  if(source==='x'&&['x.com','twitter.com'].includes(h)&&/^\/[a-z0-9_]{1,25}\/status\/\d{1,25}$/i.test(p))return 'https://x.com'+p;

  if(source==='facebook'&&h==='facebook.com'&&/^\/(?:[\w.-]+\/(?:posts|videos)\/(?:[\w%-]+\/)?[\w-]+|reel\/\d+)$/i.test(p))return 'https://www.facebook.com'+p;
  if(source==='tiktok'&&h==='tiktok.com'&&/^\/@[\w][\w.]{0,23}$/.test(p))return 'https://www.tiktok.com'+p;
  if(source==='tiktok'&&h==='tiktok.com'&&/^\/@[\w.]+\/(?:video|photo)\/\d{15,22}$/.test(p))return 'https://www.tiktok.com'+p;
  if(source==='telegram'&&h==='t.me'&&/^\/[a-z][a-z0-9_]{4,31}$/i.test(p)&&!/^\/(joinchat|share|proxy|login|addstickers|socks|boost|invoice)$/i.test(p))return 'https://t.me'+p;
  return null;
}
async function indexSearch(query,sources,cfg={}){
  if(!query?.trim()||query.length>200||/[\r\n@]|:\/\//.test(query)||!sources.length||sources.some(s=>!Object.hasOwn(indexes,s)))throw Error('use a public topic and supported index sources');
  const reports=[],limit=Math.min(50,cfg.limit||10);
  let stopped=false;
  for(const source of new Set(sources)){
    if(stopped){reports.push({source,status:'deferred',leads:[]});continue;}
    const params=new URLSearchParams({query,limit:String(limit),fill:'false'});
    const r=await extra.request('https://socialtap.dev/v1/'+indexes[source]+'?'+params,cfg);
    if(!r.ok||r.data?.error||!Array.isArray(r.data?.data)){
      stopped=true;
      reports.push({source,status:r.ok?'invalid_response':r.retrievalStatus||'unavailable',http:r.status,error:r.error||'unexpected_index_response',leads:[]});continue;
    }
    const urls=new Set();
    for(const item of r.data.data){
      if(item?.platform!==source||item.details!=null)continue;
      const url=indexLink(source,item.url)||indexLink(source,item.matched_url);
      if(url)urls.add(url);
      if(urls.size>=limit)break;
    }
    reports.push({source,status:urls.size?'leads_only':'no_verified_links',rows:r.data.data.length,partial:true,
      leads:[...urls].map(url=>({url,kind:source==='telegram'?'channel':source==='tiktok'&&!/\/(video|photo)\//.test(url)?'profile':'post',verifiedOriginal:false}))});
  }
  return {provider:'socialtap_public_web_index',verifiedOriginals:0,reports};
}
// Literal matching stays inside the terminal. Only offsets and page sizes leave it.
async function archiveScan(query,{offset=0,pages=1,limit=5,...opts}={}){
  const term=query?.trim().toLowerCase();
  if(!term||term.length>200||/[\r\n]/.test(term)||![offset,pages,limit].every(Number.isSafeInteger)||offset<0||offset>2000000||pages<1||pages>10||limit<1||limit>25)throw Error('invalid archive scan');
  const out={dataset:'common-pile/youtube',partial:true,offset,nextOffset:offset,scanned:0,eligible:0,skipped:0,skipReasons:{},matchMode:'case_insensitive_literal_substring',viewerRows:null,verifiedOriginals:0,matches:[],stop:'page_limit'};
  const seen=new Set();
  for(let i=0;i<pages;i++){
    const url='https://datasets-server.huggingface.co/rows?dataset=common-pile%2Fyoutube&config=default&split=train&length=25&offset='+out.nextOffset;
    const r=await extra.request(url,opts);
    if(!r.ok){out.stop=r.retrievalStatus||'error';out.http=r.status;out.error=r.error;break;}
    const {rows,num_rows_total:total}=r.data||{};
    if(!Array.isArray(rows)||rows.length>25||!Number.isSafeInteger(total)||total<0||(!rows.length&&out.nextOffset<total)){out.stop='invalid_response';break;}
    out.viewerRows=total;
    for(const entry of rows){
      if(entry?.row_idx!==out.nextOffset||out.nextOffset>=total){out.stop='invalid_offset';return out;}
      out.scanned++;out.nextOffset++;
      const a=entry.row,m=a?.metadata;
      const reason=!Array.isArray(entry.truncated_cells)||entry.truncated_cells.length?'truncated_or_unknown':
        typeof a?.text!=='string'||!a.text.trim()?'empty_text':
        typeof a.id!=='string'||!/^[-\w]{11}$/.test(a.id)?'invalid_id':
        m?.license!=='Creative Commons - Attribution - https://creativecommons.org/licenses/by/4.0/'?'license':
        m.url!=='https://www.youtube.com/watch?v='+a.id?'source_mismatch':seen.has(a.id)?'duplicate':null;
      if(reason){out.skipped++;out.skipReasons[reason]=(out.skipReasons[reason]||0)+1;continue;}
      seen.add(a.id);out.eligible++;
      const mentions=a.text.toLowerCase().split(term).length-1;
      if(mentions)out.matches.push({id:a.id,url:m.url,license:m.license,channelId:a.channel_id??null,creatorName:null,title:a.title,published:a.published_time,cataloged:a.cataloged_time,mentions,provenance:'archived_plain_text',timed:false,verifiedOriginal:false,text:a.text});
      if(out.matches.length===limit){out.stop='match_limit';return out;}
    }
    if(out.nextOffset>=total){out.stop='viewer_end';break;}
  }
  return out;
}

function archiveVideoId(value){
  const raw=typeof value==='string'?value:value?.url;
  if(typeof raw!=='string')throw Error('expected a public YouTube URL or ID');
  if(/^[-\w]{11}$/.test(raw))return raw;
  const u=new URL(raw),h=u.hostname;let id;
  if(u.protocol==='https:'&&!u.port&&!u.username&&!u.password){
    if(h==='youtu.be')id=u.pathname.match(/^\/([-\w]{11})\/?$/)?.[1];
    if(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com'].includes(h)){
      id=u.pathname==='/watch'&&u.searchParams.getAll('v').length===1?u.searchParams.get('v'):u.pathname.match(/^\/(?:shorts|live|embed)\/([-\w]{11})\/?$/)?.[1];
    }
  }
  if(!id||!/^[-\w]{11}$/.test(id))throw Error('invalid YouTube link');return id;
}
async function youtubeArchive(inputs,query,{limit=5,offset=0,...opts}={}){
  const ids=[...new Set(inputs.map(archiveVideoId))],term=query?.trim();
  if(ids.length>25||!!ids.length===(query!==undefined)||!Number.isSafeInteger(offset)||offset<0||offset>2000000||!Number.isInteger(limit)||limit<1||limit>25)throw Error('use 1-25 public video IDs or a single public topic');
  if(!ids.length&&!/^[\p{L}\p{N}][\p{L}\p{N} .-]{1,99}$/u.test(term||''))throw Error('use 2-100 letters, digits, spaces, dots or hyphens');
  const where=ids.length?ids.map(id=>`"id"='${id}'`).join(' OR '):`"text" LIKE '%${term}%'`;
  const length=ids.length||limit;
  const params=new URLSearchParams({dataset:'common-pile/youtube',config:'default',split:'train',where,length:String(length),offset:String(offset)});
  const out={dataset:'common-pile/youtube',partial:true,verifiedOriginals:0,mode:ids.length?'exact_id':'case_sensitive_substring',matches:[],excluded:[]};
  const r=await extra.request('https://datasets-server.huggingface.co/filter?'+params,{...opts,timeoutMs:ids.length?35000:60000});
  if(!r.ok)return {...out,status:r.retrievalStatus||'error',error:r.error,http:r.status};
  const {rows,num_rows_total:total}=r.data||{};
  if(!Array.isArray(rows)||!Number.isSafeInteger(total)||total<0||rows.length!==Math.min(length,Math.max(0,total-offset))||ids.length&&total>length)return {...out,status:'invalid_response'};
  const seen=new Set();
  for(const entry of rows){
    const a=entry?.row,m=a?.metadata;
    if(typeof a?.id!=='string'||!/^[-\w]{11}$/.test(a.id)||ids.length&&!ids.includes(a.id))return {...out,matches:[],status:'invalid_response'};
    if(seen.has(a.id)){out.excluded.push({id:a.id,reason:'duplicate'});continue;}
    seen.add(a.id);
    const reason=!Array.isArray(entry.truncated_cells)||entry.truncated_cells.length?'truncated_or_unknown':
      typeof a.text!=='string'||!a.text.trim()?'empty_text':
      m?.license!=='Creative Commons - Attribution - https://creativecommons.org/licenses/by/4.0/'?'license':
      m.url!=='https://www.youtube.com/watch?v='+a.id?'source_mismatch':term&&!a.text.includes(term)?'term_mismatch':null;
    if(reason){out.excluded.push({id:a.id,reason});continue;}
    out.matches.push({mentions:term?a.text.split(term).length-1:null,id:a.id,url:m.url,license:m.license,channelId:a.channel_id??null,creatorName:null,title:a.title,published:a.published_time,cataloged:a.cataloged_time,provenance:'archived_plain_text',timed:false,verifiedOriginal:false,text:a.text});
  }
  if(ids.length){out.notInViewer=ids.filter(id=>!seen.has(id));out.matches.sort((a,b)=>ids.indexOf(a.id)-ids.indexOf(b.id));}
  else out.nextOffset=offset+rows.length<total?offset+rows.length:null;
  return {...out,status:'ok',viewerMatches:total};
}

// Publisher-owned timed text, not a request to YouTube or a transcript index.
async function publisherCaptions(video,pageUrl,opts=cfg){
  const id=archiveVideoId(video);
  const pageMatch=typeof pageUrl==='string'&&pageUrl.match(/^https:\/\/ocw\.mit\.edu(\/courses\/[a-z0-9_-]+\/)resources\/[a-z0-9_-]+\/$/i);
  if(!pageMatch)throw Error('expected a canonical MIT OpenCourseWare resource URL');
  const failure=(r,stage)=>({status:r.retrievalStatus||'unavailable',error:r.error,http:r.status,stage});
  const page=await extra.request(pageUrl,opts,'text');if(!page.ok)return failure(page,'publisher_page');
  const html=page.body.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
  const attr=(s,k)=>new RegExp('\\s'+k+'\\s*=\\s*(["\x27])([\\s\\S]*?)\\1','i').exec(s)?.[2]?.replace(/&quot;/g,'"').replace(/&amp;/g,'&');
  const tracks=[];
  for(const [,tag,body] of html.matchAll(/<video\b([^>]*)>([\s\S]*?)<\/video>/gi)){
    if(!attr(tag,'id')?.startsWith('video-player-'+id+'-'))continue;
    let setup;try{setup=JSON.parse(attr(tag,'data-setup').replace(/&#(?:0*34|x0*22);/gi,'"'))}catch{continue}
    if(!setup?.sources?.some?.(x=>x?.type==='video/youtube'&&x.src==='https://www.youtube.com/embed/'+id))continue;
    for(const [track] of body.matchAll(/<track\b[^>]*>/gi)){
      if(attr(track,'srclang')!=='en'||attr(track,'kind')!=='captions')continue;
      const path=attr(track,'src');if(!path?.startsWith(pageMatch[1]))continue;
      const name=path.slice(pageMatch[1].length);
      if(name!==id+'_captions.webvtt'&&name.replace(/^[a-f0-9]{32}_/i,'')!==id+'.vtt')continue;
      tracks.push({url:'https://ocw.mit.edu'+path,preferred:/\sdefault(?:\s|=|\/?>)/i.test(track)});
    }
  }
  const candidates=tracks.some(t=>t.preferred)?tracks.filter(t=>t.preferred):tracks;
  if(candidates.length!==1)return {status:'unavailable',error:'no_unique_verified_english_track'};
  const track=candidates[0].url,file=await extra.request(track,opts,'text');
  if(!file.ok)return failure(file,'publisher_track');
  const body=file.body.replace(/^\uFEFF/,'');
  if(!/^WEBVTT(?:\s|$)/.test(body)||/<html\b|<!doctype/i.test(body))return {status:'unavailable',error:'invalid_vtt'};
  const {text,segments}=native.parseVtt(body,true);
  if(!text||!segments.length||segments.some((s,i)=>s.end<=s.start||i&&s.start<segments[i-1].start))return {status:'unavailable',error:'invalid_timing'};
  return {status:'ok',id,provenance:'publisher_vtt',publisher:'MIT OpenCourseWare',pageUrl,track,language:'en',youtubeAccessed:false,license:html.includes('creativecommons.org/licenses/by-nc-sa/4.0')?'CC BY-NC-SA 4.0':null,text,segments};
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === '--help') return console.log('people-research.js doctor [--live] | publisher-captions --url VIDEO_ID --publisher MIT_RESOURCE_URL | youtube-archive --url URL_OR_ID [--url URL_OR_ID] | youtube-archive --query PUBLIC_TOPIC | archive --query TERM [--pages 4 --offset 0] | web-index --query PUBLIC_TOPIC --sources x,facebook,tiktok,telegram | discover --sources telegram|youtube --channel NAME_OR_ID [--query TERM] | bulk --creator HANDLE --sources tiktok | bulk --query TOPIC [--file videos.txt] [--maxItems 25] | discover --query TOPIC [--query VARIANT] [--sources all|youtube,tiktok,...] | trends --query TOPIC [--url TIKTOK_URL] [--since YYYY-MM-DD --until YYYY-MM-DD] [--sort newest|likes|views] | duet --query TOPIC [--sources all|youtube,tiktok,...] | browser-plan --query TOPIC | deep-plan --query TOPIC | deep-sample --file observations.jsonl | feed-plan --personalized --sources tiktok | feed-sample --personalized --sources tiktok --file feed.jsonl | quote-check | curve | calendar | session | costs | markets --symbol FUTURES:ESH2027 | research --file EVIDENCE.jsonl | audit --file EVIDENCE.jsonl | coverage [--live] | dashboard --file DESK.json | update [--apply] | recover --query TOPIC | transcripts --url URL [--file URLS.jsonl] [--remote] [--whisper] | posts --file URLS.txt | comments --file URLS.txt | import-tiktok-photo --photo-export PAGE.json [--photo-export PAGE2.json] | slides --url TIKTOK_PHOTO_URL | hn-comments --id ID');
  const { values } = parseArgs({ args, options: {
    publisher:{type:'string'}, offset:{type:'string'}, 'photo-export': { type: 'string', multiple: true }, personalized: { type: 'boolean' }, live: { type: 'boolean' }, query: { type: 'string', multiple:true }, sources: { type: 'string' }, pages: { type: 'string' }, limit: { type: 'string' }, sort: { type: 'string' }, entity:{type:'string'}, targetPosts:{type:'string'}, at:{type:'string'}, asOf:{type:'string'}, venue:{type:'string'}, schedule:{type:'string'}, maxAge:{type:'string'}, maxSkew:{type:'string'}, toleranceBps:{type:'string'}, since: { type: 'string' }, until: { type: 'string' }, days:{type:'string'}, tag:{type:'string'}, actor:{type:'string'}, channel:{type:'string'}, creator:{type:'string'}, subreddit:{type:'string'}, symbol:{type:'string',multiple:true},
    url: { type: 'string', multiple: true }, file: { type: 'string' }, language: { type: 'string', default: 'en' }, model: { type: 'string', default: 'base' },
    whisper: { type: 'boolean' }, remote: { type: 'boolean' }, id: { type: 'string' }, apply:{type:'boolean'}, offline:{type:'boolean'}, localOnly:{type:'boolean'}, expiry:{type:'string'}, format:{type:'string'}, before:{type:'string'}, checkpoint:{type:'string'}, seconds:{type:'string'}, maxItems:{type:'string'}, dir:{type:'string'}
  } });
  const number = (x, def, max) => { const n = x === undefined ? def : Number(x); if (!Number.isInteger(n) || n < 1 || n > max) throw Error(`expected integer in 1..${max}`); return n; };
  const read=async(file)=>{if(!file)throw Error('missing --file or --before');return kit.read(file);};
  if(command==='feed-plan'||command==='feed-sample'){
    const settings={optedIn:values.personalized,limit:number(values.limit,30,100)};
    const plan=feeds.feedPlan(values.sources,settings);
    if(command==='feed-plan')return json(plan);
    return json(feeds.feedSample(await read(values.file),values.sources,settings));
  }
  if(values.personalized)throw Error('--personalized is only for feed-plan or feed-sample');
  if(command==='publisher-captions'){
    if(values.url?.length!==1||!values.publisher||values.language!=='en'||Object.keys(values).some(k=>!['url','publisher','language','model'].includes(k)))throw Error('use one --url VIDEO_ID and --publisher MIT_RESOURCE_URL');
    return json(await publisherCaptions(values.url[0],values.publisher));
  }
  if(command==='youtube-archive'){
    const lookup=values.query===undefined;
    if(Object.keys(values).some(k=>!['language','model',...(lookup?['url','file']:['query','limit','offset'])].includes(k))||!lookup&&values.query.length!==1)throw Error('use --url/--file OR --query with optional --limit and --offset');
    return json(await youtubeArchive(lookup?await readItems(values):[],values.query?.[0],{...cfg,limit:number(values.limit,5,25),offset:Number(values.offset??0)}));
  }
  if(command==='archive'||command==='web-index'){
    const allowed=['language','model','query','limit',...(command==='archive'?['offset','pages']:['sources'])];
    if(values.query?.length!==1||Object.keys(values).some(k=>!allowed.includes(k)))throw Error('use one public topic and supported options only');
    if(command==='web-index')return json(await indexSearch(values.query[0],(values.sources||'').split(',').map(x=>x.trim()),{...cfg,limit:number(values.limit,5,25)}));
    return json(await archiveScan(values.query[0],{...cfg,offset:Number(values.offset??0),pages:number(values.pages,1,10),limit:number(values.limit,5,25)}));
  }
  if(command==='import-tiktok-photo'){
    if(Object.keys(values).some(k=>!['photo-export','language','model'].includes(k)))throw Error('use only --photo-export for this local import');
    const receipt=photoImports.photoLeads(await photoImports.readPages(values['photo-export']));
    console.error(`Imported ${receipt.urls.length} unique TikTok slideshow leads; ${receipt.duplicates} duplicates, ${receipt.skipped} skipped. Verify originals before citing.`);
    return process.stdout.write(receipt.urls.map(url=>url+'\n').join(''));
  }
  if(values['photo-export'])throw Error('--photo-export is only for import-tiktok-photo');
  if(command==='update')return json(await ops.update(values.apply));
  if(command==='recover')return json({...(await ops.update(false)),recovery:ops.recovery(values.query?.[0])});
  if(command==='slide-ocr'){if(!values.dir)throw Error('provide --dir');return json(await ops.slideOcr(values.dir));}
  if(command==='dashboard'){if(!values.file)throw Error('provide --file with one JSON desk object');if((await fs.stat(values.file)).size>10e6)throw Error('desk file too large');return console.log(dashboard.render(JSON.parse(await fs.readFile(values.file,'utf8'))));}
  if(command==='coverage'){
    const query=values.query?.[0]||'public libraries';
    const base=values.file?await read(values.file):[];
    if(values.live){const src=values.sources?values.sources.split(','):core;if(src.some(s=>!Object.hasOwn(catalog,s)))throw Error('unknown source');const r=await discover(query,src,{limit:2,pages:1,timeoutMs:7000});for(const [source,x] of Object.entries(r))base.push({source,outcome:x.coverage,at:new Date().toISOString(),detail:{candidateCount:x.candidates.length,sourceError:x.error||x.errors?.at(-1)?.error||null}});}
    return json(kit.coverage(query,base));
  }
  if(['research','audit','changes','compare-transcripts','overlap','roll-chart','speakers'].includes(command)){
    const rows=await read(values.file);if(!Array.isArray(rows)||rows.length>1000)throw Error('expected 1,000 or fewer rows');
    if(command==='audit')return json(await ops.auditJson(rows));
    if(command==='changes')return json(kit.changes(await read(values.before),rows));
    if(command==='compare-transcripts')return json(kit.compare(rows[0]?.text,rows[1]?.text));
    if(command==='overlap')return json(kit.overlap(await read(values.before),rows));
    if(command==='speakers')return json(kit.speakers(rows,await read(values.before)));
    if(command==='roll-chart')return json(kit.rollChart(rows));
    const report=kit.summary(rows);return values.format==='csv'?process.stdout.write(kit.csv(report.evidence)):json(report);
  }
  if(command==='deep-plan'||command==='deep-sample'){
    const platforms=values.sources==='all'?social.SOCIAL:values.sources?[...new Set(values.sources.split(',').map(s=>s.trim()))]:social.DEFAULT;
    if(platforms.some(s=>!social.SOCIAL.includes(s)))throw Error('unknown social platform');
    const entity=values.entity?.trim();if(entity&&entity.length>160)throw Error('short entity name or primary handle required');
    const settings={platforms,targetPosts:number(values.targetPosts,50,1000),entity,days:number(values.days,30,3650)};
    if(command==='deep-plan'){
      const q=values.query?.[0]?.trim();if(!q||q.length>250||/[\r\n]/.test(q)||values.query.length!==1)throw Error('use a single one-line --query');
      return json(depth.deepPlan(q,{...settings,since:values.since,until:values.until}));
    }
    const rows=await read(values.file);if(!Array.isArray(rows)||rows.length>3000)throw Error('limit to 3,000 observations');
    return json(depth.deepSample(rows,settings));
  }
  if(['quote-check','curve','calendar','session','costs'].includes(command)){
    const input=values.file?await read(values.file):[];
    if(!Array.isArray(input)||input.length>100||input.some(x=>!x||typeof x!=='object'||Array.isArray(x)))throw Error('use at most 100 JSON object records');
    const symbols=values.symbol||[];
    if(symbols.length>12)throw Error('limit to 12 instruments');
    for(const k of ['maxAge','maxSkew','toleranceBps'])if(values[k]!==undefined&&!/^\d{1,7}$/.test(values[k]))throw Error('invalid '+k);
    const settings={...cfg,timeoutMs:7500, ...(values.maxAge===undefined?{}:{maxAge:Number(values.maxAge)}),...(values.maxSkew===undefined?{}:{maxSkew:Number(values.maxSkew)}),...(values.toleranceBps===undefined?{}:{toleranceBps:Number(values.toleranceBps)}),seconds:number(values.seconds,45,120)};
    if(command==='quote-check'){
      if(!input.length&&symbols.length!==1)throw Error('use --symbol CRYPTO:BTC or --file quotes.jsonl');
      if(input.length>30)throw Error('limit to 30 quote observations');
      return json(input.length?lab.quoteCheck(input,settings):await lab.liveCheck(symbols[0],settings));
    }
    if(command==='curve'){
      if(!input.length&&symbols.length<2)throw Error('provide at least two exact expiry symbols or --file quotes.jsonl');
      return json(input.length?lab.curve(input,settings):await lab.liveCurve(symbols,settings));
    }
    if(command==='calendar')return json(await lab.calendar(input,symbols,{...settings,since:values.since,until:values.until,offline:values.offline}));
    if(command==='session'){
      let scheduleHtml;
      if(values.schedule){const stat=await fs.stat(values.schedule);if(!stat.isFile()||stat.size>3000000)throw Error('NYSE schedule must be a regular HTML file of at most 3 MB');scheduleHtml=await fs.readFile(values.schedule,'utf8');}
      return json(await lab.session((values.venue||'NYSE').toUpperCase(),{...settings,at:values.at,asOf:values.asOf,scheduleRows:input,scheduleHtml}));
    }
    if(input.length!==1)throw Error('costs requires one JSON object via --file');
    return json(lab.costs(input[0]));
  }
  if (command === 'markets' || command==='trading') {
    if (!values.symbol?.length || values.symbol.length>20) throw Error('provide one to twenty --symbol arguments');
    if(values.expiry&&(!/^\d{4}-\d\d-\d\d$/.test(values.expiry)||!Number.isFinite(Date.parse(values.expiry))))throw Error('use YYYY-MM-DD for --expiry');
    const settings={expiry:values.expiry,limit:number(values.limit,15,100)};
    return json(await ops.resumable([...new Set(values.symbol)],(s,left)=>trade(s,{...cfg,...settings,timeoutMs:Math.min(10000,left)}),{command,settings,file:values.checkpoint,ttlMs:5*60000,seconds:number(values.seconds,90,300),maxItems:number(values.maxItems,20,20)}));
  }
  if (command === 'doctor') return json(await doctor(values.live));
  if (command === 'trends') {
    const queries=[...new Set((values.query||[]).map(q=>q.trim()))];
    if(queries.length>6||queries.some(q=>!q||q.length>250||/[\r\n]/.test(q))) throw Error('use up to six one-line --query values of 250 characters max');
    const inputs = values.file || values.url?.length ? await readItems(values) : [];
    if (!queries.length && !inputs.length) throw Error('supply at least one --query, --url, or --file');
    const options={queries,inputs,since:values.since,until:values.until,days:number(values.days,7,3650),sort:values.sort,limit:number(values.limit,12,25),seconds:number(values.seconds,45,120)};
    if(values.sources==='tiktok')return json(await trends(options));
    const detected=inputs.map(x=>social.target(typeof x==='string'?x:x?.url)?.source).filter(Boolean);
    const sources=values.sources==='all'?social.SOCIAL:values.sources?[...new Set(values.sources.split(',').map(x=>x.trim()))]:[...new Set([...(queries.length?social.DEFAULT:[]),...detected])];
    if(sources.some(s=>!social.SOCIAL.includes(s)))throw Error('unknown social source');
    return json(await social.socialTrends({...options,sources,discover}));
  }
  if (command === 'bulk' || command === 'discover' || command === 'browser-plan' || command === 'duet') {
    const queries=[...new Set((values.query||[]).map(x=>x.trim()))];
    if(values.channel!==undefined){
      if(!['bulk','discover'].includes(command)||!(values.sources==='telegram'?/^[a-z][a-z0-9_]{4,31}$/i.test(values.channel):values.sources==='youtube'&&/^UC[\w-]{22}$/.test(values.channel)))throw Error('use --channel with one public telegram username or youtube channel ID');
      if(!queries.length)queries.push('');
    }
    if(values.creator!==undefined){
      if(!/^[a-z0-9_][a-z0-9_.]{0,23}$/i.test(values.creator)||!['bulk','discover'].includes(command)||values.sources!=='tiktok'||queries.length)throw Error('use --creator HANDLE with --sources tiktok instead of --query');
      queries.push('@'+values.creator);
    }
    if((!queries.length&&!(command==='bulk'&&(values.file||values.url?.length)))||queries.length>8||queries.some(q=>(!q&&!values.channel)||q.length>250||/[\r\n]/.test(q))) throw Error('supply one to eight one-line --query options of up to 250 characters');
    const sources = values.sources==='all' ? Object.keys(catalog) : values.sources ? [...new Set(values.sources.split(',').map(x => x.trim()))] : core;
    if (sources.some(s => !Object.hasOwn(catalog, s))) throw Error('unknown source');
    const days = number(values.days,30,3650);
    if(values.actor!==undefined&&(!/^(?=.{3,253}$)(?:[a-z0-9-]+\.)+[a-z]{2,63}$/i.test(values.actor)||!sources.includes('bluesky')))throw Error('use --actor with a public Bluesky handle and --sources bluesky');
    if(values.subreddit&&!/^[A-Za-z0-9_]{1,21}$/.test(values.subreddit)) throw Error('use --subreddit without the r/ prefix');
    for (const d of [values.since, values.until].filter(Boolean)) if (day(d) === null) throw Error('use YYYY-MM-DD for dates');
    if(values.since && values.until && values.since>values.until) throw Error('--since must be on or before --until');
    if (command === 'duet') {
      const queues = queries.map(q=>require('./duet').duetQueue(q,sources,days,values.since,values.until));
      return json(queues.length === 1 ? queues[0] : queues);
    }
    if (command === 'browser-plan') {
      const clock = values.until ? new Date(values.until) : new Date();
      const rows = query => sources.map(source=>({...plan(source,query,days,clock),
        ...(values.since ? {after:values.since} : {}), ...(values.until ? {before:values.until} : {})}));
      return json(queries.length===1 ? rows(queries[0]) : queries.map(query=>({query,rows:rows(query)})));
    }
    const opts={limit:number(values.limit,10,25),pages:number(values.pages,2,5),since:values.since,until:values.until,days,channel:values.channel,creator:values.creator,actor:values.actor,tag:values.tag,subreddit:values.subreddit};
    if(command==='bulk') {
      if(values.remote||values.whisper||values.checkpoint||values.seconds)throw Error('bulk is direct-only; use transcripts for checkpointed jobs');
      if(!/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})?$/.test(values.language))throw Error('invalid language');
      const inputs=values.file||values.url?.length?await readItems(values):[];
      return json(await bulk(queries,sources,inputs,{...opts,maxItems:number(values.maxItems,10,25),language:values.language}));
    }
    if(values.checkpoint||values.seconds||values.maxItems)return json(await ops.resumable(queries,async (query,left)=>{const results=await discover(query,sources,{...opts,timeoutMs:Math.min(12000,left)});return {status:Object.values(results).some(x=>x.candidates.length)?'retrieved':'no_results',query,results};},{command,settings:{opts,sources},file:values.checkpoint,seconds:number(values.seconds,90,300),maxItems:number(values.maxItems,8,8)}));
    if(queries.length===1)return json(await discover(queries[0],sources,opts));
    const seen=new Set(), defer=new Set(), results=[];
    for(const query of queries){
      const rows=await discover(query,sources.filter(s=>!defer.has(s)),opts);
      for(const [source,r] of Object.entries(rows)){
        if(r.coverage==='rate_limited'||r.status===429||r.errors?.some(e=>e.status===429)||r.backoffSeconds)defer.add(source);
        r.newCandidates=(r.candidates||[]).filter(x=>{const key=source+':'+(x.id||x.url);if(seen.has(key))return false;seen.add(key);return true;});
      }
      results.push({query,sources:rows,deferred:[...defer]});
    }
    return json({queries:results,uniqueCandidates:seen.size});
  }
  if (command === 'transcripts') {
    if (!/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})?$/.test(values.language) || !['tiny','base','small'].includes(values.model)) throw Error('invalid language or model');
    if(values.localOnly&&values.remote)throw Error('--localOnly cannot send URLs to remote providers');
    const inputs=await readItems(values);
    // Resume whole bounded batches without wasting completed provider work across restarts.
    if(values.checkpoint&&values.remote)throw Error('checkpoint mode is local/native only; run remote as a separate bounded batch');
    if(values.checkpoint){const settings={language:values.language,model:values.model,whisper:values.whisper,remote:values.remote,localOnly:values.localOnly};return json(await ops.resumable(inputs,async (item)=> (await batch([item],{...settings,limit:1}))[0],{command,settings,file:values.checkpoint,seconds:number(values.seconds,90,300),maxItems:number(values.maxItems,number(values.limit,10,25),25)}));}
    return json(await batch(inputs,{...values,limit:number(values.limit,10,25)}));
  }
  if (command === 'comments') return json(await comments(await readItems(values), number(values.limit, 15, 50)));
  if (command === 'posts') return json(await posts(await readItems(values), number(values.limit, 10, 25)));
  if (command === 'slides' && values.url?.length === 1) return json(await slides(values.url[0]));
  if (command === 'hn-comments' && /^\d{1,12}$/.test(values.id || '')) return json(await native.hnCommentTree(values.id, { ...cfg, includeComments: true, max: number(values.limit, 20, 50) }));
  throw Error('unknown command or missing arguments; see --help');
}
module.exports = { publisherCaptions, youtubeArchive, archiveScan, indexSearch, batch, discover, posts, slides, comments, bulk, tiktokCaption, creatorDiscovery, dailyCaptions };
if (require.main === module) main().catch(e => { console.error(e.message); process.exitCode = 1; });
