'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {catalog,core,plan}=require('../scripts/sources');
const {publicInput}=require('../scripts/browser');
const {mediaTarget}=require('../scripts/media-targets');
const {quote}=require('../scripts/markets');
const {publicSources,collect}=require('../scripts/public-sources');
const {batch}=require('../scripts/people-research');
const ok=(body,status=200)=>new Response(JSON.stringify(body),{status});
const cfg={since:'2026-11-01',limit:2,pages:2,minDelayMs:0};

test('broad English public plan includes finance context only when requested, not Chinese platforms',()=>{
  for(const s of ['youtube','tiktok','instagram','facebook','reddit','x','threads','linkedin','bluesky','pinterest','telegram','hackernews','github','devto'])assert(core.includes(s));
  for(const s of ['bilibili','douyin','xiaohongshu','juejin','v2ex','xiaoyuzhou','xueqiu','boss'])assert(!Object.hasOwn(catalog,s));
  assert.equal(catalog.stocktwits.tier,'context');
  assert(!core.includes('polymarket'));
  assert.deepEqual(plan('threads','headphones',30,new Date('2026-12-08')).indexQueries,['site:threads.com headphones','site:threads.net headphones']);
  assert.equal(plan('threads','headphones',30,new Date('2026-12-08')).after,'2026-11-08');
});

test('anonymous browser blocks credentials, local addresses and private Telegram inputs',()=>{
  for(const u of ['http://reddit.com/r/linux','https://reddit.com:8443/r/linux','https://user:pw@reddit.com/r/linux','https://reddit.com.evil.invalid/r/linux','https://reddit.com/r/linux?access_token=x','https://x.com/i/flow/login','https://t.me/+abc','https://192.168.0.1/','https://www.facebook.com/checkpoint'])assert.equal(publicInput(u),null,u);
  assert.equal(publicInput('https://t.me/s/publicchannel/10').source,'telegram');
});

test('extension media stays local and never hits the limited third-party transcript provider',async()=>{
  const url='https://vimeo.com/123456';
  assert.equal(mediaTarget(url).remoteSupported,false);
  assert.equal(mediaTarget('https://www.bilibili.com/video/BV1KGpXzvEZw').ok,false);
  assert.equal(mediaTarget('https://x.com/a/status/20').ok,false);
  const [x]=await batch([{url,publicValidated:true}],{language:'en',limit:1,model:'tiny',remote:true,whisper:true},{captions:async()=>({status:'no_captions'}),pyJson:async()=>({status:'ok',text:'Words',segments:[]}),remoteBatch:()=>{throw Error('must not call provider for Vimeo');}});
  assert.equal(x.provenance,'local_asr');
});

test('anonymous GitHub pagination collects real distinct links and omits credentials',async()=>{
  const calls=[];
  const x=await collect(publicSources.github,'Linux',{...cfg,fetchImpl:async (url,opts)=>{
    assert.equal(opts.credentials,'omit'); assert.equal(opts.redirect,'error'); assert(!opts.headers.authorization);
    const p=new URL(url).searchParams.get('page');calls.push(p);
    return ok({total_count:4,items:[{id:10,html_url:'https://github.com/foo/bar/issues/10',created_at:'2026-11-12',title:'Existing'},{id:20+Number(p),html_url:'https://github.com/foo/bar/pull/'+(20+Number(p)),created_at:'2026-11-14',title:'Another'}]});
  }});
  assert.deepEqual(calls,['1','2']);assert.equal(x.candidates.length,3);
});

test('market quotes distinguish source and timestamp; invalid input never calls network',async()=>{
  const x=await quote('ETF:SPY',{...cfg,fetchImpl:async()=>ok({chart:{result:[{meta:{symbol:'SPY',currency:'USD',regularMarketPrice:550,regularMarketTime:1700000000}}]}})});
  assert.equal(x.status,'retrieved');assert.equal(x.timestampBasis,'exchange_reported');assert.equal(x.evidenceKind,'market_data_not_sentiment');
  const y=await quote('CRYPTO:BTC',{...cfg,fetchImpl:async()=>ok({data:{base:'BTC',amount:'72000.25'}})});
  assert.equal(y.status,'retrieved');assert.equal(y.value,72000.25);
  assert.equal((await quote('https://abc.test',{fetchImpl:()=>{throw Error('network');}})).status,'rejected');
});

test('market fallback accepts a properly labeled close, not partial HTML or a mismatched symbol',async()=>{
  const fetchImpl=async url=>url.includes('yahoo')?ok({},403):new Response('Symbol,Date,Close\nSPY.US,2026-12-07,550.5\n');
  const x=await quote('ETF:SPY',{...cfg,fetchImpl});
  assert.equal(x.status,'retrieved');assert.equal(x.asOf,'2026-12-07');assert.equal(x.timestampBasis,'provider_close_date');
  const y=await quote('ETF:QQQ',{...cfg,fetchImpl});assert.notEqual(y.status,'retrieved');
});
