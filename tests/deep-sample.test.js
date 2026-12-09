'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {deepSample,deepPlan}=require('../scripts/deep-sample');
const clock=Date.parse('2026-12-08T21:00:00Z'), observedAt='2026-12-08T20:59:50Z';
const row=(n,props={})=>({url:'https://x.com/host/status/'+(123400+n),status:'reviewed',type:'post',route:'original_connector',observedAt,text:`Original post ${n} that I opened and read directly on the public social feed here.`,...props});
test('fifty evidence originals, not leads, snippets, repeats, comments, or aliases',()=>{
 const data=Array.from({length:50},(_,i)=>row(i));
 data.push(row(54,{status:'candidate'}),row(55,{route:'web_index'}),row(56,{text:data[3].text}),row(57,{type:'comment',parentUrl:data[0].url,commentId:'c12'}),row(57,{type:'comment',parentUrl:data[0].url,commentId:'c12'}),row(58,{url:data[0].url.replace('x.com','twitter.com')+'?utm_source=search',type:'transcript'}),row(59,{status:'blocked'}));
 const a=deepSample(data,{clock,platforms:['x','youtube']});
 assert.equal(a.reviewedCount,50);assert.equal(a.targetStatus,'target_met');assert.equal(a.commentsReviewed,1);assert.equal(a.byPlatform.x.reposts,1);assert.deepEqual(a.unrepresentedPlatforms,['youtube']);assert(a.followUp.some(x=>x.reasons.includes('blocked')));
});
test('named research rejects collision, unverifiable identity, profile search and missing proof',()=>{
 const r=deepSample([row(1,{entityMatch:'mismatch'}),row(2,{entityMatch:'confirmed'}),row(3,{entityMatch:'confirmed',identityBasis:'Official brand domain links this account'}),row(4,{entityMatch:'confirmed',identityBasis:'Official page',observedAt:'2027-12-08T20:00:00Z'}),row(5,{url:'https://twitter.com/brand/'}),row(6,{url:'https://example.com/search?q=brand'})],{clock,entity:'brand',targetPosts:5});
 assert.equal(r.reviewedCount,1);assert.equal(r.remaining,4);assert.equal(r.rejected.invalid_permalink,2);assert.equal(r.byPlatform.x.reasons.entity_mismatch,1);assert.equal(r.byPlatform.x.reasons.entity_unconfirmed,1);
});
test('deep planning defaults to fifty and respects requested platforms and entity',()=>{
 const p=deepPlan('feedback',{entity:'Distinct Company',platforms:['instagram','reddit']});
 assert.equal(p.targetPosts,50);assert.deepEqual(p.routes.map(x=>x.source),['instagram','reddit']);assert.equal(p.queries[0],'feedback');assert(p.queries.some(x=>x.includes('complaints')&&x.includes('Distinct Company')));
});
