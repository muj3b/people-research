'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const {quoteCheck,curve,calendar,parseFed,parseBea,parseNyse,session,costs}=require('../scripts/market-lab');
const clock=Date.parse('2026-12-08T20:00:00Z'), source='https://example.com/data', asOf='2026-12-08T19:59:50Z';
const a={symbol:'AAPL',provider:'A',exchange:'NASDAQ',currency:'USD',basis:'trade',value:100,asOf,source};
test('cross-check distinguishes divergence, staleness, and quote basis',()=>{
 const status=b=>quoteCheck([a,{...a,provider:'B',...b}],{clock}).pairs[0].status;
 assert.equal(status({value:101}),'price_disagreement');assert.equal(status({value:100.01}),'within_tolerance');assert.equal(status({asOf:'2026-12-07T19:59:50Z'}),'stale');assert.equal(status({basis:'close'}),'price_basis_mismatch');assert.equal(status({currency:'EUR'}),'instrument_currency_or_venue_mismatch');assert.equal(status({asOf:'2026-12-08'}),'timestamp_precision_mismatch');assert.equal(status({asOf:'2026-12-08T19:55:50Z'}),'timestamp_skew');
});
test('curve compares aligned exact contracts only and preserves negative prices',()=>{
 const q={...a,exchange:'NYMEX',value:-2};
 const c=curve([{...q,symbol:'CLF2027',expiry:'2027-01-05'},{...q,symbol:'CLG2027',expiry:'2027-02-05',value:3},{...q,symbol:'CL1!',expiry:'2027-01-05'},{...q,symbol:'NGG2027',expiry:'2027-02-05'},{...q,symbol:'CLH2027',expiry:'2027-03-05',asOf:'2026-12-08'}],{clock});
 assert.equal(c.spreads.length,1);assert.equal(c.spreads[0].farMinusNear,5);assert.equal(c.rows[2].reason,'exact_contract_required');assert.equal(c.rows[4].reason,'timestamp_unverified');
});
test('event kinds merge with provenance and do not relabel expiry as roll',async()=>{
 const k=await calendar([{kind:'earnings',title:'Issuer results',source,date:'2026-12-10'},{kind:'roll',title:'Chosen roll',source,date:'2026-12-09'},{kind:'expiry',title:'Bad date',source,date:'2026-12-32'}],[],{offline:true,since:'2026-12-08',until:'2026-12-15'});
 assert.deepEqual(k.rows.map(r=>r.kind),['roll','earnings']);assert.equal(k.rejected,1);assert.equal(k.rows[0].provenance,'supplied_source_not_refetched');
 assert.equal(parseFed('<a>2027 FOMC Meetings</a><div class="fomc-meeting__month"><strong>January</strong></div><div class="fomc-meeting__date">26-27</div>')[0].endDate,'2027-01-27');
 assert.equal(parseBea('<tr><td><div class="release-date">December 23</div><small>8:30 AM</small></td><td class="release-title">GDP</td></tr>',2026)[0].title,'GDP');
});
const nyse='<table><tr><th>Holiday</th><th>2026</th></tr>'+[['New Year','January 1'],['MLK','January 19'],['Presidents','February 16'],['Good Friday','April 3'],['Juneteenth','June 19'],['Labor','September 7'],['Thanksgiving','November 26'],['Christmas','December 25']].map(([name,date])=>`<tr><th>${name}</th><td>Friday, ${date}</td></tr>`).join('')+'</table><p>Each market will close early at 1:00 p.m. (1:15 p.m. for eligible options) on Friday, November 27, 2026, November 26, 2027, and November 24, 2028, respectively.</p>';
test('NYSE honors holiday, published early close and DST; bad calendar fails closed',async()=>{
 assert.equal(parseNyse(nyse).early['2026-11-27'],'13:00');
 assert.equal((await session('NYSE',{at:'2026-11-27T18:01:00Z',scheduleHtml:nyse,asOf:'2026-11-27'})).status,'outside_core_session');
 assert.equal((await session('NYSE',{at:'2026-06-22T13:31:00Z',scheduleHtml:nyse})).status,'scheduled_open');
 assert.equal((await session('NYSE',{at:'2026-12-25T15:00:00Z',scheduleHtml:nyse})).status,'scheduled_closed');
 assert.equal((await session('NYSE',{at:'2026-12-25T15:00:00Z',scheduleHtml:'partial'})).status,'schedule_unverified');
});
test('CME never assumes generic product hours; round-trip costs use both legs',async()=>{
 assert.equal((await session('CME',{at:asOf})).status,'schedule_unverified');
 assert.equal((await session('CME',{at:asOf,scheduleRows:[{source,open:'2026-12-08T15:00:00Z',close:'2026-12-08T21:00:00Z'}]})).status,'inside_supplied_product_session');
 const c=costs({entry:100,exit:98,side:'short',quantity:2,multiplier:50,feePerUnitPerSide:2,spread:0.25,slippageBps:5});assert.equal(c.gross,200);assert.equal(c.value,42.9);assert.equal(c.net,157.1);assert.throws(()=>costs({entry:10,quantity:-1}));
});
