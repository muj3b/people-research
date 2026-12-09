'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { batch, discover, slides } = require('../scripts/people-research');
const Y = 'https://youtu.be/jNQXAC9IVRw';
const T = 'https://www.tiktok.com/@artist/video/1234567890123456789';
const I = 'https://www.instagram.com/reel/CaSe/';
const miss = async () => ({ status: 'no_captions' });
const ok = { status: 'ok', text: 'I actually said this.', segments: [{ text: 'I actually said this.', start: 0 }] };
const options = { language: 'en', model: 'tiny', limit: 10 };
const base = { captions: miss, tiktokCaption: miss, pyJson: miss, remoteBatch: async () => [] };
const pub = url => ({ url, publicValidated: true });

test('native TikTok hit does not call download, provider or Whisper', async () => {
  const unexpected = () => { throw Error('unexpected fallback'); };
  const [r] = await batch([pub(T)], { ...options, remote:true, whisper:true }, { tiktokCaption: async () => ok, pyJson:unexpected, remoteBatch:unexpected, captions:unexpected });
  assert.equal(r.provenance, 'tiktok_vtt');
});
test('captions then supplemental YouTube captions, no provider for native hit', async () => {
  const calls = [];
  const rows = await batch([Y, 'https://www.youtube.com/watch?v=jNQXAC9IVRw&si=tracking'], options, { ...base,
    captions: async () => { calls.push('caption'); return { status:'ok', text:'   ' }; },
    pyJson: async (script,args) => { calls.push(script); assert.equal(args[0], 'jNQXAC9IVRw'); return ok; } });
  assert.deepEqual(calls, ['caption','captions.py']);
  assert.equal(rows[1].duplicateOf, 0);
  assert.equal(rows[0].provenance, 'youtube_transcript_api');
});
test('native miss then remote then local ASR, with one attempt per route', async () => {
  const [r] = await batch([pub(I)], { ...options, remote:true, whisper:true }, { ...base,
    remoteBatch: async (rows,cfg) => { assert.equal(rows[0].nativeMiss, true); assert.equal(rows[0].publicValidated, true); assert.equal(cfg.attempts, 1); return [{status:429,error:'rate_limited'}]; },
    pyJson: async (script,args) => { assert.equal(script, 'local-video-transcribe.py'); assert.deepEqual(args, [I,'--model','tiny']); return ok; } });
  assert.equal(r.provenance, 'local_asr');
  assert.deepEqual(r.attempts.map(a=>a.route), ['yt_dlp_captions','public_url_provider','local_whisper']);
});
test('no external upload for unverified items, no partial host matching, no ambiguous photo posts', async () => {
  const fail = () => { throw Error('must not use ASR'); };
  const rows = await batch([I, 'https://instagram.com.evil.test/reel/CaSe/', 'https://www.instagram.com/p/CaSe/', 'https://user:pw@instagram.com/reel/CaSe/', 'https://instagram.com/reel/CaSe/?token=secret'], { ...options, remote:true, whisper:true }, { ...base, remoteBatch:fail, pyJson:fail });
  assert.equal(rows[0].error, 'public_visibility_not_verified');
  assert.deepEqual(rows.slice(1).map(r=>r.status), Array(4).fill('rejected'));
  assert(!JSON.stringify(rows).includes('secret'));
});
test('explicit platform limit short-circuits same platform but leaves others running', async () => {
  const calls = [];
  const rows = await batch([pub(I), pub('https://instagram.com/reel/Diff/'), pub(Y)], { ...options, remote:true }, { ...base, captions:async t=>{calls.push(t.platform);return t.platform==='instagram'?{status:'rate_limited'}:ok;} });
  assert.deepEqual(calls,['instagram','youtube']);
  assert.deepEqual(rows.map(r=>r.status), ['rate_limited','rate_limited','ok']);
});
test('provider jobs remain pending, not fake success or duplicate ASR', async () => {
  const [row] = await batch([pub(I)], { ...options, remote:true, whisper:true }, { ...base, remoteBatch:async()=>[{status:'async_pending',jobId:'p'}],pyJson:()=>{throw Error('must not duplicate pending job');} });
  assert.equal(row.status,'async_pending');
  assert.equal(row.jobId,'p');
});
test('coverage gives handoffs instead of fake results and slide routes reject non-photo input', async () => {
  const x = await discover('fountain pen', ['instagram','threads','linkedin'], { limit:3 });
  assert.equal(x.instagram.coverage,'browser_or_connector_required');
  assert.equal(x.threads.fallback.indexQuery,'site:threads.com fountain pen');
  assert.equal((await slides(T)).status,'browser_required');
});
test('README and setup prompt are identical', () => {
  const prompt = f=>fs.readFileSync(f,'utf8').match(/```text\n([\s\S]+?)```/)[1];
  assert.equal(prompt('README.md'), prompt('SETUP_PROMPT.md'));
});
test('non-supported comment URLs hand off to the browser without fetching', async () => {
  const { comments } = require('../scripts/people-research');
  const [a,b] = await comments([T, 'https://user:pass@youtube.com/watch?v=jNQXAC9IVRw'],15);
  assert.equal(a.status,'browser_required');
  assert.equal(b.status,'rejected');
});
test('real creator-prefixed media URLs normalize without tracking and canonicalize duplicates', async () => {
  const rows = await batch(['https://www.instagram.com/nasa/reel/DggJ6HXJodo?igsh=tracking', 'https://instagram.com/reel/DggJ6HXJodo/', 'https://www.facebook.com/nasamars/videos/nasas-perseverance-rover-lands-on-mars/2403331563452891/?__tn__=tracking', 'https://www.facebook.com/reel/2403331563452891/', 'https://www.instagram.com/nasa/p/Abc/'],options,{...base,captions:async()=>ok});
  assert.equal(rows[0].url,'https://www.instagram.com/reel/DggJ6HXJodo/');
  assert.equal(rows[1].duplicateOf,0);
  assert(!rows[2].url.includes('?'));
  assert.equal(rows[3].duplicateOf,2);
  assert.equal(rows[4].status,'rejected');
});
