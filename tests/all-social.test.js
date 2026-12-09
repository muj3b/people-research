'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const {target,parsePage,socialTrends}=require('../scripts/social-trends');
const ig='https://www.instagram.com/p/DgdLcSqDfQW', fb='https://www.facebook.com/reel/2238956036967016', yt='https://youtu.be/dRPjtoYaFJs', x='https://x.com/rahul_singh07/status/2130370057268244920';
const clock='2026-12-08T22:00:00Z';
test('known permalink variants keep canonicals and reject unsafe or ambiguous links',()=>{
 assert.equal(target(yt).id,target('https://www.youtube.com/shorts/dRPjtoYaFJs').id);
 assert.equal(target(fb).id,target('https://www.facebook.com/Spotify/videos/slug/2238956036967016').id);
 assert.equal(target('https://instagram.com/boardroom/p/DgdLcSqDfQW/').id,target(ig).id);
 assert.notEqual(target('https://www.reddit.com/r/test/comments/abc/title/xyz').id,target('https://www.reddit.com/r/test/comments/abc/title').id);
 assert.equal(target('https://instagram.com.evil.test/p/DgdLcSqDfQW'),null);
 assert.equal(target('https://www.instagram.com/explore/'),null);
});
test('only matching content dates qualify; date modified and related cards do not',()=>{
 const meta='<link rel="canonical" href="'+ig+'"><meta property="article:modified_time" content="2026-12-04">';
 const related='<script type="application/ld+json">{"@type":"VideoObject","url":"'+yt+'","uploadDate":"2026-12-05"}</script>';
 assert.equal(parsePage(meta+related,target(ig)),null);
 assert.equal(parsePage(meta+'<meta itemprop="uploadDate" content="2026-12-02">',target(ig)).date,'2026-12-02');
 assert.equal(parsePage(related,target(yt)).date,'2026-12-05');
});
test('platform stops isolate faults; verified browser input retains labels; no global engagement ranking',async()=>{
 const sources=['youtube','instagram','facebook','x'];const visited=[];
 const r=await socialTrends({sources,queries:['q'],clock,sort:'views',inputs:[{url:ig,route:'original_browser',date:'2026-12-02',observedAt:clock,views:9000},{url:fb,route:'original_browser',date:'2026-11-01',observedAt:clock},x],discover:async()=>({youtube:{candidates:[{url:yt},{url:'https://www.youtube.com/watch?v=dRPjtoYaFJs'}],coverage:'retrieved'},instagram:{coverage:'blocked',candidates:[{url:ig}]}})},{read:async t=>{visited.push(t.source);return{evidence:{date:t.source==='x'?null:'2026-12-08',views:12,route:'original_page_structured_metadata'}};}});
 assert.deepEqual(visited,['x','youtube']);assert.deepEqual(r.stoppedSources,['instagram']);assert.equal(r.results,null);assert.equal(r.counts.inWindow,2);assert.equal(r.counts.outsideWindow,1);assert.equal(r.counts.unknownDates,1);assert.equal(r.byPlatform.instagram[0].route,'supplied_original_browser');
});
