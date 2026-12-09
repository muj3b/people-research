'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs/promises');const path=require('node:path');const os=require('node:os');
const t=require('../scripts/trading'), k=require('../scripts/research-kit'), o=require('../scripts/operations'), d=require('../scripts/dashboard');
const text=s=>new Response(s,{headers:{'content-type':'text/html'}});
const j=x=>new Response(JSON.stringify(x));
const clean={minDelayMs:0,timeoutMs:1000};
const html=(symbol,price,expiry='2099-01-01T00:00:00Z')=>`<!doctype html><html><title>Futures</title><script>const captchaFooterLabel='captcha';</script><script type="application/ld+json">${JSON.stringify({'@type':'FinancialProduct',tickerSymbol:symbol,offers:{price,priceCurrency:'USD',priceValidUntil:expiry}})}</script></html>`;
const listing=`<html><script>const x={"fullname":"CME_MINI:ESH2027","short_name":"ESH2027","exchange_for_display":"CME","expiration":"20270319"};</script></html>`;

test('market exact contract verifies identity and listing, not assumed dates',async()=>{
 const r=await t.trade('FUTURES:ESH2027',{...clean,fetchImpl:async u=>text(u.includes('contract=')?html('ESH2027','6150.25'):listing)});
 assert.equal(r.value,6150.25);assert.equal(r.expiry,'2027-03-19');assert.equal(r.contractKind,'specific_expiry');assert.equal(r.asOf,null);assert.equal(r.referenceTickValue,12.5);
 const wrong=await t.trade('FUTURES:ESH2027',{...clean,fetchImpl:async u=>text(u.includes('contract=')?html('ES1!','6000'):listing)});
 assert.equal(wrong.status,'contract_verified_quote_unavailable');assert.equal(wrong.value,undefined);
});
test('expired snapshot, continuous identity, and challenge pages stay distinct',async()=>{
 const r=await t.trade('FUTURES:ES1!',{...clean,fetchImpl:async()=>text(html('ES1!',6250,'2020-01-01'))});
 assert.equal(r.status,'stale_snapshot');assert.equal(r.contractKind,'continuous_not_tradeable');
 const blocked=await t.trade('FUTURES:ES1!',{...clean,fetchImpl:async()=>text('<html><title>Access Denied</title></html>')});
 assert.equal(blocked.value,undefined);assert.equal(blocked.providerAccess,'blocked');
});
test('derivatives join venue quote to exact metadata, keep funding and quote units',async()=>{
 const x=await t.trade('PERP:BTC',{...clean,fetchImpl:async u=>j({result:u.includes('/ticker')?{instrument_name:'BTC-PERPETUAL',last_price:70000,timestamp:1700000000000,funding_8h:.0001,open_interest:25}:{instrument_name:'BTC-PERPETUAL',settlement_period:'perpetual',quote_currency:'USD'}})});
 assert.equal(x.status,'retrieved');assert.equal(x.expiry,null);assert.equal(x.funding8h,.0001);assert.equal(x.currency,'USD');
});
test('regulated options identity, FX and rates fallback labels',async()=>{
 const x=await t.trade('OPTIONS:SPY',{...clean,fetchImpl:async()=>j({optionChain:{result:[{underlyingSymbol:'QQQ'}]}})});assert.notEqual(x.status,'retrieved');assert.match(x.fallback,/cboe/);
 const fx=await t.trade('FX:USD/EUR',{...clean,fetchImpl:async()=>j({base:'USD',date:'2026-12-08',rates:{EUR:.9}})});assert.equal(fx.note.includes('not an executable'),true);
 const rate=await t.trade('RATE:DGS10',{...clean,fetchImpl:async()=>new Response('observation_date,DGS10\n2026-12-07,4.2\n2026-12-08,.\n')});assert.equal(rate.value,4.2);
});
test('issuer ETF parsing and overlap correctly treat percentages',()=>{
 const x=t.holdingsCsv('\uFEFFFund Holdings as of,"Dec 08, 2026"\nTicker,Name,Weight (%)\nAAA,"Name, Inc.",5.2\nBBB,Other,3.1');assert.equal(x.rows[0].name,'Name, Inc.');assert.equal(x.asOf,'Dec 08, 2026');assert.equal(k.overlap(x.rows,[{ticker:'AAA',weightPct:3}]).overlapLowerBoundPct,3);
});
test('roll chart marks discontinuities and rejects ambiguous same-day rows',()=>{
 const a={date:'2026-12-08',close:11,contract:'Z'};const b={date:'2026-12-09',close:13,contract:'H'};
 assert.equal(k.rollChart([b,a]).rolls[0].rollFrom,'Z');assert.throws(()=>k.rollChart([a,a]));
});
test('evidence tracks support, dissent, quote matches and safe direct links',()=>{
 const origin='https://www.youtube.com/watch?v=jNQXAC9IVRw', words='On my laptop it boots and runs but battery life is poor and I had to replace the WiFi card on the first day';
 const samples=[{url:origin,id:'first',type:'transcript',timestamp:20,quote:'battery life is poor',text:words,stance:'support',claim:'battery drain',platform:'youtube',evidenceType:'firsthand'},{url:'https://www.reddit.com/r/test/comments/abc',id:'copy',text:words,type:'post',platform:'reddit',stance:'support',claim:'battery drain'},{url:'https://example.com/reviews',id:'opp',text:'my battery worked',stance:'dissent',claim:'battery drain'}];
 const x=k.summary(samples);assert.equal(x.independentUpperBound,2);assert.equal(x.duplicates[0].kind,'same_normalized_text');assert.equal(x.dissentQueue.length,0);assert.equal(x.audits[0].quoteMatchesRecord,true);assert.match(x.audits[0].open,/t=20s/);assert.equal(k.cleanUrl('https://x.com/a?token=a'),null);
 assert.match(k.csv([{text:'=HYPERLINK("x")'}]),/'=HYPERLINK/);assert.equal(k.changes(samples,samples.slice(0,2)).missingFromCurrentSample[0].id,'opp');
});
test('speaker alignment does not guess overlapping and undated speakers',()=>{
 const x=k.speakers([{start:1,end:2},{start:3,end:4},{text:'Missing time'}],[{start:0,end:5,speaker:'Host'},{start:3,end:6,speaker:'Guest'}]);assert.equal(x[0].speaker,'Host');assert.equal(x[1].speaker,'Unknown');assert.equal(x[2].speaker,'Unknown');assert(k.compare('good at tasks now','poor at tasks now').reviewRecommended);
});
test('resume skips completed items and caps work, rejects a changed plan',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'pr-test-'));
 try{const f=path.join(dir,'checkpoint.json'), settings={file:f,command:'test',settings:{x:1}};let n=0;const job=async s=>{n++;return{status:'retrieved',s};};
 let x=await o.resumable(['a','b'],job,{...settings,maxItems:1});assert.equal(x[1].status,'deferred_budget');
 x=await o.resumable(['a','b'],job,settings);assert.equal(x[0].fromCheckpoint,true);assert.equal(n,2);await assert.rejects(o.resumable(['c'],job,settings),/inputs changed/);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
test('desk renders accessible tabs and escapes untrusted source labels',()=>{
 const html=d.render({title:'<img src=x onerror=alert(1)>',market:[{tab:'Futures',status:'stale_snapshot',symbol:'ESH2027',value:10,source:'javascript:evil()'}],evidence:[],coverage:[]});
 assert.equal((html.match(/role="tab"/g)||[]).length,t.TABS.length);assert(!html.includes('<img src=x'));assert(!html.includes('href="javascript:'));assert(html.includes('aria-selected="true"'));assert(html.includes('stale_snapshot'));
});
test('third-party route rejection cannot abort a bounded batch',async()=>{
 const x=await o.resumable(['bad','good'],async s=>{if(s==='bad')throw Error('network');return {status:'retrieved',s};});
 assert.equal(x[0].status,'unavailable');assert.equal(x[1].s,'good');
});
test('second continuous quote cannot use first continuous history',async()=>{
 const x=await t.trade('HISTORY:ES2!',{...clean,fetchImpl:()=>{throw Error('wrong feed');}});assert.equal(x.status,'unavailable');assert.equal(x.symbol,'ES2!');
});

test('pinned releases report their own valid SHA; unpinned nested folders do not inherit a revision',async t=>{
 const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
 const p=await fs.mkdtemp(path.join(os.tmpdir(),'pr-revision-test-'));
 t.after(()=>fs.rm(p,{recursive:true,force:true}));
 const file=path.join(p,'UPSTREAM_COMMIT'), expected='a'.repeat(40);
 await fs.writeFile(file,expected+'\n');
 assert.equal(await o.revision(p),expected);
 await fs.writeFile(file,'invalid');
 assert.equal(await o.revision(p),null);
 assert.equal(await o.revision(path.join(__dirname,'../scripts')),null);
});
