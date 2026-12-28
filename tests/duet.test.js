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
  assert(q.rows.every(x=>x.status==='untested' && x.search.length && x.verify));
  assert(q.rows[0].open.endsWith('cats%20%26%20dogs'));
  assert(q.rows.find(x=>x.source==='tiktok').search.some(s=>s.includes('inurl:photo')));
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
