'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {catalog} = require('../scripts/sources');
const {youtubePublic} = require('../scripts/youtube-public');
const run = (...args)=>JSON.parse(execFileSync(process.execPath,[require.resolve('../scripts/people-research'),'duet',...args],{stdio:['ignore','pipe','pipe']}));
test('Duet: whole catalog offline, no implied access',()=>{
  const q = run('--query','cats & dogs','--sources','all','--since','2026-01-01');
  assert.deepEqual(q.rows.map(x=>x.source),Object.keys(catalog));
  assert.equal(q.since,'2026-01-01');
  assert(q.rows.filter(x=>x.source!=='reddit').every(x=>x.status==='untested' && x.operatorFallback.length && x.verify));
  assert(q.rows[0].open.endsWith('cats%20%26%20dogs'));
  assert(q.rows.find(x=>x.source==='tiktok').operatorFallback.some(s=>s.includes('inurl:photo')));
});
test('Duet: preserve narrow requests and reject unknown sources',()=>{
  const qs=run('--query','a','--query','b','--sources','reddit,reddit');
  assert.deepEqual(qs.map(x=>x.rows.map(r=>r.source)),[['reddit'],['reddit']]);
  assert.throws(()=>run('--query','a','--sources','constructor'));
});
test('YouTube public discovery: real IDs only, no sidebar, no execution, no cookies',async()=>{
  const videoRenderer={videoId:'0123456789A',title:{runs:[{text:'Public '},{text:'Libraries'}]}};
  const contents=[{itemSectionRenderer:{contents:[{videoRenderer},{videoRenderer},{videoRenderer:{...videoRenderer,videoId:'bad'}}]}}];
  const data={contents:{twoColumnSearchResultsRenderer:{primaryContents:{sectionListRenderer:{contents}}}},sidebar:{videoRenderer:{...videoRenderer,videoId:'0123456789B'}}};
  const r=await youtubePublic('a&b',{fetchImpl:async(url,opts)=>{
    assert(url.endsWith('a%26b'));assert.equal(opts.credentials,'omit');
    return new Response(`<script>var ytInitialData = ${JSON.stringify(data)};</script>`);
  }});
  assert.equal(r.candidates.length,1);assert.equal(r.candidates[0].title,'Public Libraries');assert.equal(r.candidates[0].date,null);
});
test('YouTube public discovery: stop on 429, challenge, or unknown markup',async()=>{
  for(const [status,body,error] of [[429,'slow','http_429'],[200,'<html><title>Access denied</title></html>','challenge_page'],[200,'<html></html>','youtube_search_shape_unavailable']]){
    let calls=0;
    const r=await youtubePublic('test',{minDelayMs:0,fetchImpl:async()=>{calls++;return new Response(body,{status});}});
    assert.equal(calls,1);assert.equal(r.error,error);assert.deepEqual(r.candidates,[]);
  }
});
test('Duet domain filters are separate from unsupported inline operators',()=>{
  const {rows}=run('--query','public libraries','--sources','linkedin,reddit,threads,web');
  assert.deepEqual(rows.map(x=>x.webSearch?.domains),[['linkedin.com'],undefined,['threads.com','threads.net'],[]]);
  assert.equal(rows[1].status,'approval_required');assert.equal(rows[1].open,null);assert.deepEqual(rows[1].operatorFallback,[]);
  assert(rows.filter(x=>x.source!=='reddit').every(x=>x.webSearch.query==='public libraries'));
});
test('Duet uses the historical end date as its lookback anchor',()=>{
  const q=run('--query','libraries','--until','2026-01-15');
  assert.equal(q.since,'2025-12-16');
  assert.equal(run('--query','libraries','--since','2026-01-01','--until','2026-01-15').since,'2026-01-01');
});
test('Duet distinguishes landing pages, filtered search and missing search',()=>{
  const {rows}=run('--query','libraries','--sources','all');
  assert.deepEqual(rows.filter(r=>r.openKind==='browse_only').map(r=>r.source),['instagram','snapchat','digg','dripstack','techmeme']);
  assert.equal(rows.find(r=>r.source==='youtube').openKind,'query');
  assert.equal(rows.find(r=>r.source==='telegram').openKind,'no_native_search');
});
test('Historical windows reach browser plans, discovery and the GitHub API',async()=>{
  const opts={until:'2026-01-15',days:7,limit:2,pages:1};
  const [p]=JSON.parse(execFileSync(process.execPath,[require.resolve('../scripts/people-research'),'browser-plan','--query','test','--sources','github','--until',opts.until,'--days','7']));
  assert.equal(p.after,'2026-01-08');assert.equal(p.before,opts.until);
  let sent;
  const r=await require('../scripts/people-research').discover('test',['github'],{...opts,fetchImpl:async url=>{
    sent=new URL(url).searchParams.get('q');
    return Response.json({total_count:1,items:[{html_url:'https://github.com/a/b/issues/1',id:1,created_at:'2026-01-15T23:59:59Z'}]});
  }});
  assert.equal(sent,'test created:2026-01-08..2026-01-15');assert.equal(r.github.candidates.length,1);
});
test('Both trend engines count seven inclusive days back from the supplied end',async()=>{
  for(const fn of [require('../scripts/trends').trends,require('../scripts/social-trends').socialTrends]){
    const r=await fn({until:'2026-01-15',days:7});
    assert.equal(r.window.since,'2026-01-09');assert.equal(r.window.until,'2026-01-15');
  }
});
test('Native end dates: HN inclusive final second, Bluesky exclusive next midnight',async()=>{
  const native=require('../scripts/people-research-native');
  for(const until of ['2026-01-15','2026-01-15T12:00:00Z']){
    const sent=[];
    const opts={since:'2026-01-08',until,attempts:1,minDelayMs:0,fetchImpl:async url=>{
      sent.push(new URL(url));return Response.json({hits:[],posts:[],nbPages:0});
    }};
    await native.hnSearch('test',opts);await native.blueskySearch('test',opts);
    assert.equal(sent.length,2);
    const dateOnly=until.length===10;
    assert(sent[0].searchParams.get('numericFilters').endsWith('created_at_i<='+(Date.parse(until)/1000+(dateOnly?86399:0))));
    assert.equal(sent[1].searchParams.get('until'),dateOnly?'2026-01-16T00:00:00.000Z':until);
  }
});
test('Deep plans preserve both bounds on every route and reject impossible dates',()=>{
  const deep=(...args)=>JSON.parse(execFileSync(process.execPath,[require.resolve('../scripts/people-research'),'deep-plan','--query','test',...args],{stdio:['ignore','pipe','pipe']}));
  assert(deep('--until','2026-01-15','--days','7').routes.every(r=>r.after==='2026-01-08'&&r.before==='2026-01-15'));
  assert(deep('--since','2026-01-01','--until','2026-01-15').routes.every(r=>r.after==='2026-01-01'));
  assert.throws(()=>deep('--until','2026-02-30'));
});

const {publisherCaptions,youtubeArchive,discover,archiveScan,indexSearch,bulk,tiktokCaption}=require('../scripts/people-research');
const {publicSources}=require('../scripts/public-sources');
test('TikTok ISO language and blocked track host without URLs',async()=>{
  const ok=await tiktokCaption({},'en',async()=>({transcript:'speech',language:'eng-US',segments:[]}));
  assert.equal(ok.status,'ok');
  const r=await tiktokCaption({},'en',async()=>({tracksTried:[{status:403,host:'caption.example',url:'private'}]}));
  assert.equal(r.status,'blocked');assert.equal(r.captionHost,'caption.example');assert(!JSON.stringify(r).includes('private'));
});
test('Bulk dedupes before caps and skips missing readers and gated sources',async()=>{
  const a='https://www.youtube.com/watch?v=_4QxDOCagxg',b='https://www.youtube.com/watch?v=P3bYCYSIBGA';
  const r=await bulk(['a','b'],['dailymotion','youtube'],['https://www.dailymotion.com/video/x6ev32z',a,a,b,'invalid'],{maxItems:1,language:'en'}, {
    search:async(q,sources)=>{if(q==='b')assert.deepEqual(sources,['youtube']);return q==='a'?{dailymotion:{coverage:'blocked'}}:{};},
    canRead:p=>p==='youtube',transcribe:async(items,opts)=>{assert.equal(items.length,1);assert.equal(opts.remote,false);return [{status:'ok',text:'one'}];}
  });
  assert.equal(r.skippedAfterGate,1);assert.equal(r.rejectedInputs,1);assert.equal(r.duplicateInputs,1);
  assert.equal(r.remaining.length,1);assert.equal(r.transcriptsWithText,1);
  const skip=await bulk([],[],[a],{maxItems:1},{canRead:()=>false});assert.equal(skip.skippedNoReader.length,1);
});
test('Dailymotion ranks by relevance and rejects malformed IDs',async()=>{
  const r=await publicSources.dailymotion('libraries',{limit:3,fetchImpl:async url=>{
    assert.equal(new URL(url).searchParams.get('sort'),'relevance');
    return Response.json({list:[{id:'x6ev32z',title:'Libraries'},{id:'bad/id',title:'bad'}],has_more:true});
  }});
  assert.equal(r.candidates.length,1);assert.equal(r.cursor,2);assert.equal(r.candidates[0].text,'');
});
test('GitHub 422 splits issue/PR queries, 403 stops immediately',async()=>{
  for(const code of [422,403]){
    const seen=[];
    await publicSources.github('libraries',{since:'2026-01-01',limit:3,minDelayMs:0,fetchImpl:async url=>{
      seen.push(new URL(url).searchParams.get('q'));
      return seen.length===1?new Response('refused',{status:code}):Response.json({items:[],total_count:0});
    }});
    assert.equal(seen.length,code===422?3:1);
    if(code===422){assert.match(seen[1],/is:issue/);assert.match(seen[2],/is:pull-request/);}
  }
});

test('TikTok creator discovery checks privacy, attribution, exact string IDs and duplication',async()=>{
  const {creatorDiscovery}=require('../scripts/people-research');
  const v={id:'7123456789012345678',authorUniqueId:'demo',privateItem:false,desc:'One',playAddr:'not-for-output'};
  const videoList=[v,v,{...v,id:'7123456789012345679',privateItem:true},{...v,id:'7123456789012345680',authorUniqueId:'other'},
    {...v,id:'7123456789012345681',privateItem:undefined},{...v,id:7123456789012345678}];
  const r=await creatorDiscovery('demo',{fetchImpl:async()=>new Response('<script type="application/json">'+JSON.stringify({nested:{videoList}})+'</script>')});
  assert.equal(r.postsScanned,6);assert.equal(r.candidates.length,1);assert.equal(r.candidates[0].id,v.id);
  assert(!JSON.stringify(r).includes('not-for-output'));
  await assert.rejects(creatorDiscovery('bad/handle'));
});

test('Reject one bad TikTok without trying alternate readers or deferring the next',async()=>{
  const {batch}=require('../scripts/people-research');
  const rows=await batch(['https://www.tiktok.com/@demo/video/7123456789012345678','https://www.tiktok.com/@demo/video/7123456789012345679'],{limit:2,language:'en',stopOnGate:true},{
    tiktokCaption:async t=>t.index===0?{status:'rejected',error:'video_identity_or_visibility_mismatch'}:{status:'ok',text:'valid'},
    captions:async()=>{throw Error('unexpected fallback')}
  });
  assert.deepEqual(rows.map(r=>r.status),['rejected','ok']);
  const result=await tiktokCaption({},'en',async()=>({transcript:'words',language:'en'}));
  assert.equal(result.visibility,'unknown');
});

const {channelFeed}=require('../scripts/public-sources');
const {dailyCaptions}=require('../scripts/people-research');
test('Telegram channel reader rejects unrelated and invite links and deduplicates',async()=>{
  const block=who=>'<div data-post="'+who+'/42"><div class="tgme_widget_message_text js-message_text">Public &amp; open</div><time datetime="2026-12-01T05:00:00Z"></time></div>';
  const r=await channelFeed('telegram','sample','open',{fetchImpl:async(url,opts)=>{
    assert.equal(url,'https://t.me/s/sample?q=open');assert.equal(opts.credentials,'omit');return new Response(block('other')+block('sample')+block('sample'));
  }});
  assert.equal(r.candidates.length,1);assert.equal(r.candidates[0].url,'https://t.me/sample/42');assert.equal(r.candidates[0].text,'Public & open');
  await assert.rejects(channelFeed('telegram','+invite','',{}));
});
test('YouTube public Atom feed is scoped to the channel, not a transcript',async()=>{
  const r=await channelFeed('youtube','UCabcdefghijklmnopqrstuv','libraries',{since:'2026-01-01',fetchImpl:async()=>new Response('<feed><entry><title>Libraries</title><link href="https://www.youtube.com/watch?v=4klH63b-vKU"/><published>2026-12-01</published></entry></feed>')});
  assert.equal(r.candidates.length,1);assert.equal(r.candidates[0].title,'Libraries');
});
test('Dailymotion reports empty, denied and unverified track hosts without media requests',async()=>{
  for(const [data,code,status] of [[{total:0,list:[]},200,'no_captions'],[{},429,'rate_limited'],[{},403,'blocked'],[{list:[{language:'en',url:'https://other.example/cue.vtt'}]},200,'unavailable']]){
    let calls=0;
    const r=await dailyCaptions({key:'dailymotion:x123'},'en',{minDelayMs:0,fetchImpl:async()=>{calls++;return Response.json(data,{status:code})}});
    assert.equal(r.status,status);assert.equal(calls,1);
  }
});
test('Dailymotion handles SRT cue times without returning temporary caption URLs',async()=>{
  const r=await dailyCaptions({key:'dailymotion:x123'},'en',{minDelayMs:0,fetchImpl:async url=>url.includes('subtitles?')?Response.json({list:[{language:'en',url:'https://www.dailymotion.com/test.srt'}]}):new Response('1\n00:00:01,000 --> 00:00:02,500\nHello\n')});
  assert.equal(r.text,'Hello');assert.equal(r.segments[0].end,2.5);assert(!JSON.stringify(r).includes('test.srt'));
});

test('Telegram filters the window before limiting newest matching messages',async()=>{
  const html=Array.from({length:10},(_,i)=>'<div data-post="sample/'+(i+1)+'"><div class="tgme_widget_message_text">new&nbsp;update</div><time datetime="2026-01-'+String(i+1).padStart(2,'0')+'T18:00:00Z"></time></div>').join('');
  const r=await channelFeed('telegram','sample','new update',{since:'2026-01-06',until:'2026-01-09',limit:3,minDelayMs:0,fetchImpl:async()=>new Response(html)});
  assert.deepEqual(r.candidates.map(x=>x.id),['sample/9','sample/8','sample/7']);assert.equal(r.candidates[0].text,'new update');
});
const {posts}=require('../scripts/people-research');
test('Direct post reads verify identity, strip input parameters, deduplicate and stop at denial',async()=>{
  const seen=[];
  const rows=await posts(['https://dev.to/a/story?tracking=1','https://dev.to/a/story','https://dev.to/a/mismatch','https://dev.to/a/blocked','https://dev.to/a/after'],10,{minDelayMs:0,fetchImpl:async url=>{
    seen.push(url);return url.endsWith('/blocked')?new Response('no',{status:403}):Response.json({url:'https://dev.to/a/story',body_markdown:'actual text'});
  }});
  assert.equal(seen.length,3);assert.equal(seen[0],'https://dev.to/api/articles/a/story');assert.equal(rows[1].duplicateOf,0);
  assert.deepEqual(rows.map(x=>x.status),['retrieved','retrieved','unavailable','blocked','deferred']);
});
test('Bluesky checks DID and exact post URI; private and removed posts are not evidence',async()=>{
  const rows=await posts(['https://bsky.app/profile/demo.example/post/abc','https://mastodon.social/@demo/123','https://lemmy.world/post/321'],10,{minDelayMs:0,fetchImpl:async url=>Response.json(url.includes('getProfile')?{did:'did:plc:abc',handle:'demo.example'}:url.includes('getPosts')?{posts:[{author:{did:'did:plc:abc'},uri:'at://did:plc:abc/app.bsky.feed.post/abc',record:{text:'post'}}]}:url.includes('lemmy')?{post_view:{post:{id:321,removed:true,body:'removed'}}}:{visibility:'private',url:'https://mastodon.social/@demo/123',content:'private'})});
  assert.equal(rows[0].evidence.text,'post');assert(!rows[1].evidence&&!rows[2].evidence);
});

const {comments}=require('../scripts/people-research');
test('Only matching public replies count, caps and duplicate markers survive',async()=>{
  const link='https://mastodon.social/@demo/123';
  const reply={visibility:'public',in_reply_to_id:'123',content:'<p>First</p>',url:'https://mastodon.social/@other/125'};
  const [r,dup]=await comments([link,link],1,{minDelayMs:0,fetchImpl:async url=>Response.json(url.endsWith('/context')?{descendants:[{...reply,visibility:'private',content:'hidden'},{...reply,in_reply_to_id:'122',content:'unrelated'},reply,{...reply,url:reply.url+'1'}]}:{visibility:'public',url:link,content:'parent'})});
  assert.equal(r.commentCount,1);assert.equal(r.comments[0].text,'First');assert.equal(dup.duplicateOf,0);
});
test('GitHub repository denial is distinguished without copying provider bodies',async()=>{
  const [r]=await comments(['https://github.com/demo/project/issues/2'],4,{minDelayMs:0,fetchImpl:async()=>new Response('GitHub access to this repository is not enabled for this session. do not echo',{status:403})});
  assert.equal(r.error,'host_repository_permission_required');assert.equal(r.status,'blocked');assert(!JSON.stringify(r).includes('do not echo'));
});
test('Lemmy reply list excludes removed and unrelated entries',async()=>{
  const c={post_id:12,content:'first',id:23};
  const [r]=await comments(['https://lemmy.world/post/12'],5,{minDelayMs:0,fetchImpl:async url=>Response.json(url.includes('comment/list')?{comments:[c,{...c,post_id:13,id:26},{...c,removed:true,id:25}].map(comment=>({comment}))}:{post_view:{post:{id:12,body:'parent'}}})});
  assert.equal(r.commentCount,1);assert.equal(r.comments[0].url,'https://lemmy.world/comment/23');
});

test('Guest opt-outs never return post text from a Bluesky profile or feed',async()=>{
  const native=require('../scripts/people-research-native');
  const author={did:'did:plc:abc',handle:'demo.example',labels:[{val:'!no-unauthenticated'}]};
  const post={uri:'at://did:plc:abc/app.bsky.feed.post/abc',author,record:{text:'excluded'}};
  const opts={minDelayMs:0,attempts:1,fetchImpl:async url=>Response.json(url.includes('getProfile')?author:{feed:[{post}],posts:[post]})};
  const [r]=await posts(['https://bsky.app/profile/demo.example/post/abc'],1,opts);
  const a=await native.blueskyAuthorFeed('demo.example',opts), b=await native.blueskySearch('example',opts);
  for(const row of [r,a,b]){assert.equal(row.skippedVisibility,1);assert(!JSON.stringify(row).includes('excluded'));}
});
test('Direct replies respect visibility and compare actual counts with reported totals',async()=>{
  const author={did:'did:plc:abc',handle:'demo.example'},uri='at://did:plc:abc/app.bsky.feed.post/abc';
  const post={uri,author,replyCount:1,record:{text:'parent'}};
  for(const hide of [true,false]){
    const child={uri:uri+'x',author:{...author,labels:hide?[{val:'!no-unauthenticated'}]:[]},record:{reply:{parent:{uri}},text:'response'}};
    const [r]=await comments(['https://bsky.app/profile/demo.example/post/abc'],5,{minDelayMs:0,fetchImpl:async url=>Response.json(url.includes('getProfile')?author:url.includes('getPostThread')?{thread:{post,replies:[{post:child}]}}:{posts:[post]})});
    assert.equal(r.commentCount,hide?0:1);assert.equal(r.partial,hide);assert.equal(r.skippedVisibility,hide?1:0);
    if(hide)assert(!JSON.stringify(r).includes('response'));
  }
});

test('Do not guess missing reply bodies or count them as visible text',async()=>{
  const url='https://mastodon.social/@demo/123';
  const item={visibility:'public',in_reply_to_id:'123',url:url+'1',content:''};
  const [r]=await comments([url],5,{minDelayMs:0,fetchImpl:async link=>Response.json(link.endsWith('/context')?{descendants:[item,{...item,visibility:'unlisted'},{...item,url:url+'2',content:'shown'}]}:{visibility:'public',url,content:'parent',replies_count:4})});
  assert.equal(r.skippedEmpty,1);assert.equal(r.skippedVisibility,1);assert.equal(r.unaccounted,1);assert.equal(r.commentCount,1);assert(r.partial);
});

const fakeCloud=fetchImpl=>({minDelayMs:0,fetchImpl});
const archiveEntry=row_idx=>({row_idx,truncated_cells:[],row:{id:'abcdefghij0',title:'libraries',text:'Libraries and LIBRARIES',metadata:{license:'Creative Commons - Attribution - https://creativecommons.org/licenses/by/4.0/',url:'https://www.youtube.com/watch?v=abcdefghij0'}}});
test('archive filters incomplete or unlicensed rows and resumes after a hit',async()=>{
  const rows=[9,10,11,12,13].map(archiveEntry);rows[0].truncated_cells=['text'];rows[1].row.metadata.license='unknown';rows[2].row.metadata.url='https://invalid.example';
  const r=await archiveScan('libraries',{offset:9,limit:1,...fakeCloud(async url=>{
    assert.equal(new URL(url).searchParams.get('offset'),'9');assert.ok(!url.includes('libraries'));
    return Response.json({rows,num_rows_total:14});
  })});
  assert.equal(r.skipped,3);assert.equal(r.nextOffset,13);assert.equal(r.matches[0].mentions,2);assert.equal(r.matches[0].timed,false);assert.equal(r.verifiedOriginals,0);assert.ok(r.partial);
});
test('archive ignores title hits and stops on HTTP failure',async()=>{
  const a=archiveEntry(0);a.row.text='unrelated';let n=0;
  const r=await archiveScan('libraries',{pages:4,...fakeCloud(async()=>++n===1?Response.json({rows:[a],num_rows_total:100}):new Response('',{status:503}))});
  assert.equal(n,2);assert.equal(r.http,503);assert.equal(r.nextOffset,1);assert.equal(r.matches.length,0);
});
test('index strips tracking, rejects lookalikes and never requests fills',async()=>{
  const url='https://x.com/demo/status/12',urls=[url+'?track=1',url,'https://x.com.fake.example/demo/status/12','https://x.com/demo'];
  const r=await indexSearch('libraries',['x','x'],fakeCloud(async link=>{
    const u=new URL(link);assert.equal(u.origin,'https://socialtap.dev');assert.equal(u.searchParams.get('fill'),'false');
    return Response.json({data:urls.map(url=>({platform:'x',url,post:{text:'not an original'}}))});
  }));
  assert.deepEqual(r.reports[0].leads,[{url,kind:'post',verifiedOriginal:false}]);assert.equal(r.verifiedOriginals,0);assert.equal(r.reports.length,1);
});
test('index distinguishes profiles and channels from posts',async()=>{
  const links={facebook:'https://www.facebook.com/demo/posts/12',tiktok:'https://www.tiktok.com/@example',telegram:'https://t.me/example'};
  const r=await indexSearch('libraries',Object.keys(links),fakeCloud(async link=>{const platform=new URL(link).pathname.split('/')[2];return Response.json({data:[{platform,matched_url:links[platform]}]})}));
  assert.deepEqual(r.reports.map(x=>x.leads[0].kind),['post','profile','channel']);
});
test('index stops after refusal or malformed result and rejects unsupported inputs',async()=>{
  for(const status of [401,403,429,200]){
    let n=0;const r=await indexSearch('libraries',['x','telegram'],fakeCloud(async()=>{n++;return Response.json({unexpected:true},{status})}));
    assert.equal(n,1);assert.equal(r.reports[1].status,'deferred');assert.equal(r.reports[0].http,status);
  }
  await assert.rejects(indexSearch('topic',['linkedin']));await assert.rejects(indexSearch('a@example.org',['x']));
});

test('exact video lookup filters by ID only and distinguishes missing IDs',async()=>{
  const r=await youtubeArchive(['https://youtu.be/abcdefghij0?t=12','https://www.youtube.com/shorts/abcdefghij0','https://www.youtube.com/watch?v=abcdefghij1'],undefined,fakeCloud(async url=>{
    const u=new URL(url);assert.equal(u.origin,'https://datasets-server.huggingface.co');assert.equal(u.searchParams.get('length'),'2');assert.equal(u.searchParams.get('where'),`"id"='abcdefghij0' OR "id"='abcdefghij1'`);
    return Response.json({rows:[archiveEntry(9)],num_rows_total:1});
  }));
  assert.deepEqual(r.notInViewer,['abcdefghij1']);assert.equal(r.matches.length,1);assert.equal(r.verifiedOriginals,0);
});
test('video lookup rejects lookalikes, ambiguous IDs and wildcard terms',async()=>{
  for(const x of ['https://youtu.be.evil.example/abcdefghij0','https://www.youtube.com/watch?v=abcdefghij0&v=abcdefghij1','bad'])await assert.rejects(youtubeArchive([x]));
  for(const x of ['ab%','ab_',"a'b"])await assert.rejects(youtubeArchive([],x));
});
test('video filter never counts excluded or duplicated rows as reads',async()=>{
  const bad=archiveEntry(7);bad.row.id='abcdefghij1';bad.row.metadata.license='unknown';
  const r=await youtubeArchive([],'Libraries',{limit:3,...fakeCloud(async()=>Response.json({rows:[archiveEntry(1),archiveEntry(1),bad],num_rows_total:4}))});
  assert.equal(r.nextOffset,3);assert.equal(r.matches[0].mentions,1);assert.deepEqual(r.excluded.map(e=>e.reason),['duplicate','license']);
});
test('video filter never treats a 429 or wrong ID as no hits',async()=>{
  let calls=0;const r=await youtubeArchive(['abcdefghij1'],undefined,fakeCloud(async()=>{calls++;return new Response('',{status:429})}));
  assert.equal(calls,1);assert.equal(r.status,'rate_limited');assert.equal(r.notInViewer,undefined);
  const wrong=await youtubeArchive(['abcdefghij1'],undefined,fakeCloud(async()=>Response.json({rows:[archiveEntry(0)],num_rows_total:1})));
  assert.equal(wrong.status,'invalid_response');assert.deepEqual(wrong.matches,[]);
});
test('Reddit discovery makes zero requests and reports approval, not empty results',async()=>{
  let calls=0;const r=await discover('libraries',['reddit'],fakeCloud(async()=>{calls++;return new Response('')}));
  assert.equal(calls,0);assert.equal(r.reddit.coverage,'blocked');assert.equal(r.reddit.error,'reddit_approval_required');assert.deepEqual(r.reddit.fallback.indexQueries,[]);
});

const ocwPage='https://ocw.mit.edu/courses/sample/resources/lesson/';
const ocwTrack='<track kind="captions" srclang="en" default src="/courses/sample/0123456789abcdef0123456789abcdef_IPSaG9RRc-k.vtt">';
const ocwPlayer=tracks=>'<video id="video-player-IPSaG9RRc-k-test" data-setup=\'{&#34;sources&#34;:[{"type":"video/youtube","src":"https://www.youtube.com/embed/IPSaG9RRc-k"}]}\'>'+tracks+'</video>';
test('publisher matches player, setup and track; only reads the default on MIT',async()=>{
  const calls=[];const alt=ocwTrack.replace(' default','').replace('0123456789abcdef0123456789abcdef_IPSaG9RRc-k.vtt','IPSaG9RRc-k_captions.webvtt');
  const r=await publisherCaptions('https://youtu.be/IPSaG9RRc-k',ocwPage,fakeCloud(async url=>{
    calls.push(url);return new Response(url===ocwPage?ocwPlayer(alt+ocwTrack):'WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nExample\n');
  }));
  assert.equal(r.status,'ok');assert.equal(r.segments.length,1);assert.equal(r.youtubeAccessed,false);assert.deepEqual(calls,[ocwPage,'https://ocw.mit.edu/courses/sample/0123456789abcdef0123456789abcdef_IPSaG9RRc-k.vtt']);
});
test('publisher rejects wrong IDs, ambiguous tracks, spoofed hosts and cross-course paths',async()=>{
  const id='IPSaG9RRc-k';await assert.rejects(publisherCaptions(id,ocwPage.replace('edu','edu.example')));
  for(const html of [ocwPlayer(ocwTrack).replace('embed/'+id,'embed/abcdefghij0'),ocwPlayer(ocwTrack.replace(id,'abcdefghij0')),ocwPlayer(ocwTrack+ocwTrack),ocwPlayer(ocwTrack.replace('/courses/sample/','/courses/other/')),ocwPlayer(ocwTrack.replace('/courses/','https://example.org/courses/'))]){
    let calls=0;const r=await publisherCaptions(id,ocwPage,fakeCloud(async()=>{calls++;return new Response(html)}));assert.equal(calls,1);assert.equal(r.status,'unavailable');
  }
});
test('publisher stops on refusal and never treats HTML as captions',async()=>{
  let calls=0;const blocked=await publisherCaptions('IPSaG9RRc-k',ocwPage,fakeCloud(async()=>{calls++;return new Response('',{status:429})}));assert.equal(calls,1);assert.equal(blocked.status,'rate_limited');
  const bad=await publisherCaptions('IPSaG9RRc-k',ocwPage,fakeCloud(async url=>new Response(url===ocwPage?ocwPlayer(ocwTrack):'<html>Not a track</html>')));assert.equal(bad.error,'invalid_vtt');
});
