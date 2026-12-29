#!/usr/bin/env node
/* Optional public-source adapters. No paid dependencies, account tokens, or media downloads. */
(function(root){
'use strict';
const NL = '\n';
const hostStarts = new Map();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const windowStart = cfg => cfg.since || new Date(Date.now()-30*86400000).toISOString();
function publicOrigin(input){
  const u = new URL(input);
  if(u.protocol !== 'https:' || u.username || u.password || u.port || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) || /(^|\.)(localhost|local|internal|test|invalid)$/i.test(u.hostname)) throw new Error('public_https_origin_required');
  return u.origin;
}
function dateValue(value){
  if(value == null || value === '') return null;
  const ms = typeof value === 'number' ? (value < 1e12 ? value*1000 : value) : Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}
function text(html){
  return String(html||'').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'').replace(/<[^>]+>/g,' ').replace(/&#(\d+);/g,(_,n)=>{const v=Number(n);return v<=0x10ffff?String.fromCodePoint(v):'';}).replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;|&#39;/g,"'").replace(/\s+/g,' ').trim();
}
function candidate(source, raw){
  const out = {source,id:String(raw.id??raw.url??''),url:raw.url||null,date:dateValue(raw.date),title:text(raw.title),text:text(raw.text),query:raw.query||null,mediaKind:raw.mediaKind||'text',provenance:raw.provenance||'native_public_api'};
  if(raw.author) out.author=raw.author;
  if(!out.date) out.dateStatus='unknown';
  for(const key of ['language','originalUrl','newsSource','topicId','parentId','position']) if(raw[key]!=null) out[key]=raw[key];
  return out;
}
function filterWindow(rows,cfg={}){
  const since=Date.parse(windowStart(cfg)),until=cfg.until?Date.parse(cfg.until)+(/^\d{4}-\d{2}-\d{2}$/.test(cfg.until)?86399999:0):Infinity;
  return rows.filter(x=>!x.date || (Date.parse(x.date)>=since && Date.parse(x.date)<=until));
}
function errorResult(error,status=0){return {ok:false,status,retrievalStatus:status===429?'rate_limited':status===401||status===403?'blocked':status===404?'unavailable':'upstream_error',error,candidates:[],cursor:null,hasMore:false};}
function retryAfter(value){if(!value)return 0;const n=Number(value);return Number.isFinite(n)?Math.max(0,n*1000):Math.max(0,Date.parse(value)-Date.now())||0;}
async function request(url,cfg={},kind='json'){
  const u=new URL(url); publicOrigin(url);
  for(const key of u.searchParams.keys())if(/^(?:access[_-]?token|refresh[_-]?token|auth|authorization|password|secret|session|api[_-]?key|token)$/i.test(key))return errorResult('credential_bearing_url_rejected');
  const delay=Math.max(0,Number(cfg.minDelayMs??250));
  const at=Math.max(Date.now(),hostStarts.get(u.hostname)||0); hostStarts.set(u.hostname,at+delay);
  await sleep(Math.max(0,at-Date.now()));
  const controller=typeof AbortController!=='undefined'?new AbortController():null; let timer;
  try{
    const work=(async()=>{const response=await (cfg.fetchImpl||fetch)(url,{redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',headers:{accept:kind==='json'?'application/json':'application/xml,text/xml,text/html;q=0.8'},...(controller?{signal:controller.signal}:{})});if(/^(?:audio|video|image)\//i.test(response.headers?.get?.('content-type')||''))throw Error('unexpected_media_response');const max=5_000_000; if(Number(response.headers?.get?.('content-length')||0)>max)throw Error('response_too_large'); let body=''; if(response.body?.getReader){const reader=response.body.getReader(), decoder=new TextDecoder(); let size=0; for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw Error('response_too_large');}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}else{body=await response.text();if(body.length>max)throw Error('response_too_large');}return {response,body};})();
    const limit=Math.max(1,Math.min(60000,Number(cfg.timeoutMs??15000)));
    const result=await Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>{controller?.abort();reject(new Error('request_timeout'));},limit);})]);
    const {response,body}=result;
    if(response.url&&new URL(response.url).origin!==u.origin)return errorResult('unexpected_redirect_rejected',response.status);
    const wait=retryAfter(response.headers?.get?.('retry-after'));
    if(!response.ok){if(response.status===403&&u.hostname==='api.github.com'&&body.includes('GitHub access to this repository is not enabled for this session'))return errorResult('host_repository_permission_required',403);let providerError='';try{providerError=JSON.parse(body)?.error||'';}catch(_){}const err=errorResult(/timeout/i.test(providerError)?'upstream_timeout':'http_'+response.status,response.status);if(wait)err.retryAfterMs=wait;return err;}
    if(!body.trim())return errorResult('empty_response',response.status);
    if(/<html[\s>]/i.test(body) && (/<(?:title|h1)[^>]*>[^<]{0,100}(?:access denied|just a moment|verify you are human|checking your browser|security verification|captcha)[^<]*<\//i.test(body)||/<(?:form|div)\b[^>]*(?:id|class)=["'](?:cf-challenge|challenge-form|captcha-container|px-captcha)\b/i.test(body)))return {...errorResult('challenge_page',response.status),retrievalStatus:'blocked'};
    if(kind==='text')return {ok:true,status:response.status,body};
    let data;try{data=JSON.parse(body);}catch(_){return errorResult('invalid_json',response.status);}
    if(!data || typeof data!=='object')return errorResult('invalid_json_shape',response.status);
    return {ok:true,status:response.status,data};
  }catch(e){return errorResult(e.message||'request_failed');}finally{clearTimeout(timer);}
}
function rowsResult(r,rows,extra={}){if(!r.ok)return r;return {ok:true,status:r.status,retrievalStatus:rows.length?'ok':'empty',candidates:rows,...extra};}
async function arcticSearch(query,cfg={}){
  const kind=cfg.kind==='comments'?'comments':'posts';
  if(kind==='comments' && cfg.includeComments!==true)return errorResult('comments_not_requested');
  if(query && !cfg.author && !cfg.subreddit && !(kind==='comments'&&(cfg.linkId||cfg.parentId)))return errorResult('arctic_keyword_scope_required');
  const p=new URLSearchParams({limit:String(Math.max(1,Math.min(100,cfg.limit||100))),sort:'desc',after:String(Math.floor(Date.parse(windowStart(cfg))/1000))});
  if(query)p.set(kind==='comments'?'body':'query',query);
  for(const [key,value] of [['author',cfg.author],['subreddit',cfg.subreddit],['link_id',cfg.linkId],['parent_id',cfg.parentId],['before',cfg.before]])if(value!=null)p.set(key,String(value));
  const r=await request('https://arctic-shift.photon-reddit.com/api/'+kind+'/search?'+p,cfg);
  if(!r.ok)return r;if(!Array.isArray(r.data.data))return errorResult('arctic_invalid_shape',r.status);
  const rows=filterWindow(r.data.data.map(x=>candidate('reddit',{id:(kind==='comments'?'t1_':'t3_')+x.id,url:x.permalink?'https://www.reddit.com'+x.permalink:kind==='posts'?'https://www.reddit.com/comments/'+x.id:null,date:x.created_utc,title:x.title,text:kind==='comments'?x.body:x.selftext,author:x.author,query,provenance:'third_party_archive',parentId:x.parent_id})),cfg);
  const last=r.data.data.at(-1)?.created_utc;
  return rowsResult(r,rows,{cursor:last||null,hasMore:r.data.data.length===Number(p.get('limit')),paginationKind:'before_timestamp',paginationWarning:'Timestamp boundary ties may omit items. Coverage is not exhaustive; archive retention/deletions apply.'});
}
async function fxStatus(input,cfg={}){
  const id=String(input).match(/^(\d+)$/)?.[1] || String(input).match(/^https:\/\/(?:www\.)?(?:x|twitter)\.com\/[^/?#]+\/status\/(\d+)(?:[/?#]|$)/)?.[1];
  if(!id)return errorResult('numeric_x_post_id_required');
  const r=await request('https://api.fxtwitter.com/2/status/'+id,cfg);if(!r.ok)return r;
  const x=r.data.status;if(r.data.code!==200||!x||!x.text)return errorResult('fx_post_unavailable',r.status);
  const url=x.url||'https://x.com/i/status/'+id;
  return rowsResult(r,[candidate('x',{id:x.id||id,url,date:x.created_at||x.created_timestamp,title:'',text:x.text,author:x.author?.screen_name||x.author?.name,provenance:'third_party_public_mirror'})]);
}
async function mastodonTag(tag,cfg={}){
  if(!/^[\p{L}\p{N}_-]+$/u.test(String(tag)))return errorResult('single_hashtag_required');
  const origin=publicOrigin(cfg.origin||'https://mastodon.social');
  const p=new URLSearchParams({limit:String(Math.max(1,Math.min(40,cfg.limit||20)))});if(cfg.cursor)p.set('max_id',cfg.cursor);
  const r=await request(origin+'/api/v1/timelines/tag/'+encodeURIComponent(tag)+'?'+p,cfg);if(!r.ok)return r;
  if(!Array.isArray(r.data))return errorResult('mastodon_invalid_shape',r.status);
  const rows=filterWindow(r.data.map(x=>candidate('mastodon',{id:origin+':'+x.id,url:x.url||x.uri,date:x.created_at,text:x.content,author:x.account?.acct,query:'#'+tag})),cfg);
  return rowsResult(r,rows,{cursor:r.data.at(-1)?.id||null,hasMore:r.data.length===Number(p.get('limit')),scope:origin+' visible hashtag timeline; not full-text federation search'});
}
function mastodonSearch(){return Promise.resolve(errorResult('anonymous_full_text_status_search_unavailable_use_hashtag_timeline'));}
async function lemmySearch(query,cfg={}){
  const origin=publicOrigin(cfg.origin||'https://lemmy.world');
  const page=Math.max(1,Number(cfg.page)||1),limit=Math.max(1,Math.min(50,cfg.limit||20));
  const p=new URLSearchParams({q:query,type_:cfg.includeComments?'All':'Posts',sort:'New',page:String(page),limit:String(limit)});
  if(cfg.creatorId)p.set('creator_id',String(cfg.creatorId));
  const r=await request(origin+'/api/v3/search?'+p,cfg);if(!r.ok)return r;
  if(!Array.isArray(r.data.posts))return errorResult('lemmy_v3_unsupported_or_invalid_shape',r.status);
  const rows=r.data.posts.map(view=>{const x=view.post||{};return candidate('lemmy',{id:origin+':post:'+x.id,url:x.ap_id||origin+'/post/'+x.id,date:x.published,title:x.name,text:x.body,author:view.creator?.name,query});});
  if(cfg.includeComments===true)for(const view of r.data.comments||[]){const x=view.comment||{};rows.push(candidate('lemmy',{id:origin+':comment:'+x.id,url:x.ap_id||origin+'/comment/'+x.id,date:x.published,text:x.content,author:view.creator?.name,query,parentId:x.post_id}));}
  return rowsResult(r,filterWindow(rows,cfg),{cursor:rows.length>=limit?page+1:null,hasMore:rows.length>=limit,scope:origin+' API v3 only; public instance/version dependent'});
}
async function stackSearch(query,cfg={}){
  const p=new URLSearchParams({site:cfg.site||'stackoverflow',q:query,sort:'creation',order:'desc',filter:'withbody',pagesize:String(Math.max(1,Math.min(100,cfg.limit||30))),page:String(Math.max(1,cfg.page||1)),fromdate:String(Math.floor(Date.parse(windowStart(cfg))/1000))});
  if(cfg.until)p.set('todate',String(Math.floor(Date.parse(cfg.until)/1000)+(/^\d{4}-\d{2}-\d{2}$/.test(cfg.until)?86399:0)));
  if(cfg.authorId)return errorResult('use_native_user_questions_endpoint_for_stack_author_filter');
  const r=await request('https://api.stackexchange.com/2.3/search/advanced?'+p,cfg);if(!r.ok)return r;
  if(r.data.error_id)return errorResult('stack_'+r.data.error_name,r.status);
  if(!Array.isArray(r.data.items))return errorResult('stack_invalid_shape',r.status);
  const rows=r.data.items.map(x=>candidate('stackexchange',{id:(cfg.site||'stackoverflow')+':'+x.question_id,url:x.link,date:x.creation_date,title:x.title,text:x.body,author:x.owner?.display_name,query}));
  return rowsResult(r,filterWindow(rows,cfg),{cursor:r.data.has_more?(Number(cfg.page)||1)+1:null,hasMore:!!r.data.has_more,backoffSeconds:r.data.backoff||0,quotaRemaining:r.data.quota_remaining});
}
async function stackAnswers(ids,cfg={}){
  if(cfg.site&&cfg.site!=='stackoverflow'&&!cfg.publicHost)return errorResult('nondefault_stack_site_requires_verified_public_host');
  const list=Array.isArray(ids)?ids:String(ids).split(';');if(!list.length||list.length>100||list.some(x=>!/^\d+$/.test(String(x))))return errorResult('one_to_100_numeric_question_ids_required');
  const p=new URLSearchParams({site:cfg.site||'stackoverflow',filter:'withbody',pagesize:String(Math.min(100,cfg.limit||30)),page:String(cfg.page||1)});
  const r=await request('https://api.stackexchange.com/2.3/questions/'+list.join(';')+'/answers?'+p,cfg);if(!r.ok)return r;
  if(!Array.isArray(r.data.items))return errorResult('stack_answers_invalid_shape',r.status);
  return rowsResult(r,r.data.items.map(x=>candidate('stackexchange',{id:(cfg.site||'stackoverflow')+':answer:'+x.answer_id,url:'https://'+(cfg.site==='stackoverflow'||!cfg.site?'stackoverflow.com':publicOrigin('https://'+(cfg.publicHost||'stackoverflow.com')).slice(8))+'/a/'+x.answer_id,date:x.creation_date,text:x.body,author:x.owner?.display_name,parentId:x.question_id})),{cursor:r.data.has_more?(Number(cfg.page)||1)+1:null,hasMore:!!r.data.has_more,backoffSeconds:r.data.backoff||0,quotaRemaining:r.data.quota_remaining});
}
async function discourseSearch(query,cfg={}){
  if(!cfg.origin)return errorResult('discourse_origin_required');const origin=publicOrigin(cfg.origin);
  const q=[query,'after:'+windowStart(cfg).slice(0,10),cfg.author?'@'+cfg.author:'','order:latest'].filter(Boolean).join(' ');
  const p=new URLSearchParams({q,page:String(cfg.page||1)});
  const r=await request(origin+'/search.json?'+p,cfg);if(!r.ok)return r;if(!Array.isArray(r.data.posts))return errorResult('discourse_invalid_shape',r.status);
  const topics=new Map((r.data.topics||[]).map(x=>[x.id,x]));
  const rows=r.data.posts.map(x=>{const t=topics.get(x.topic_id)||{};return candidate('discourse',{id:origin+':'+x.id,url:origin+'/t/'+encodeURIComponent(t.slug||'topic')+'/'+x.topic_id+'/'+(x.post_number||1),date:x.created_at,title:t.title,text:x.blurb||x.cooked||'',author:x.username,query,topicId:x.topic_id,position:x.post_number});});
  const more=!!r.data.grouped_search_result?.more_full_page_results;
  return rowsResult(r,filterWindow(rows,cfg),{cursor:more?(Number(cfg.page)||1)+1:null,hasMore:more,textStatus:'search_excerpt_open_topic_for_full_body'});
}
async function discourseTopic(id,cfg={}){
  if(!cfg.origin||!/^\d+$/.test(String(id)))return errorResult('discourse_origin_and_topic_id_required');const origin=publicOrigin(cfg.origin);
  const r=await request(origin+'/t/'+id+'.json',cfg);if(!r.ok)return r;if(!Array.isArray(r.data.post_stream?.posts))return errorResult('discourse_topic_invalid_shape',r.status);
  const posts=r.data.post_stream.posts.filter(x=>cfg.includeComments===true || x.post_number===1).slice(0,Math.min(100,cfg.maxPosts||20));
  const rows=posts.map(x=>candidate('discourse',{id:origin+':'+x.id,url:origin+'/t/'+encodeURIComponent(r.data.slug||'topic')+'/'+id+'/'+x.post_number,date:x.created_at,title:r.data.title,text:x.cooked,author:x.username,topicId:id,position:x.post_number}));
  return rowsResult(r,rows,{hasMore:cfg.includeComments===true&&(r.data.post_stream.stream||[]).length>posts.length,coverage:'Only returned post_stream posts, not an exhaustive comment tree'});
}
function parseFeed(body,source='rss',query=''){
  if(!/<(?:rss|feed|rdf:RDF)\b/i.test(body))return null;
  const blocks=body.match(/<(?:item|entry)\b[^>]*>[\s\S]*?<\/(?:item|entry)>/gi)||[];
  const get=(x,k)=>{const match=x.match(new RegExp('<'+k+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+k+'>','i'));return match?match[1].replace(/^<!\[CDATA\[|\]\]>$/g,''):'';};
  return blocks.map(x=>{const url=get(x,'link')||x.match(/<link\b[^>]*href=["']([^"']+)/i)?.[1]||'';return candidate(source,{id:get(x,'guid')||get(x,'id')||url,url:text(url),title:get(x,'title'),text:(get(x,'description')||get(x,'summary')||get(x,'content')).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&nbsp;/g,' '),date:get(x,'pubDate')||get(x,'published')||get(x,'updated'),query,newsSource:get(x,'source'),provenance:source==='google_news'?'aggregator_feed':'public_feed'});});
}
async function googleNewsRss(query,cfg={}){
  const q=query+' after:'+windowStart(cfg).slice(0,10);const p=new URLSearchParams({q,hl:cfg.hl||'en-US',gl:cfg.gl||'US',ceid:cfg.ceid||'US:en'});
  const r=await request('https://news.google.com/rss/search?'+p,cfg,'text');if(!r.ok)return r;const rows=parseFeed(r.body,'google_news',query);if(!rows)return errorResult('invalid_feed',r.status);
  return rowsResult(r,filterWindow(rows,cfg).slice(0,cfg.limit||50),{hasMore:false,coverage:'Optional news discovery, not people transcripts or exhaustive publisher coverage. Redirect links require opening publisher source before quotation.'});
}
async function youtubeChannelRss(channelId,cfg={}){
  if(!/^UC[A-Za-z0-9_-]{22}$/.test(String(channelId)))return errorResult('youtube_channel_id_required');const r=await request('https://www.youtube.com/feeds/videos.xml?channel_id='+channelId,cfg,'text');if(!r.ok)return r;const rows=parseFeed(r.body,'youtube');if(!rows)return errorResult('invalid_feed',r.status);
  return rowsResult(r,filterWindow(rows,cfg),{hasMore:false,coverage:'Small recent upload feed only; use native connector for transcripts and wider search'});
}
async function collectPages(adapter,query,cfg={}){
  const pages=Math.max(1,Math.min(10,Number(cfg.maxPages)||3)),max=Math.max(1,Math.min(500,cfg.maxItems||150));const out=[],seen=new Set(),gaps=[];let cursor=cfg.cursor||cfg.page||null,completed=0,attempted=0,last=null;
  for(let i=0;i<pages&&out.length<max;i++){
    const c={...cfg,cursor,page:typeof cursor==='number'?cursor:cfg.page,before:adapter===arcticSearch?cursor:cfg.before};attempted++;
    const r=await adapter(query,c);last=r;if(!r.ok){gaps.push({error:r.error,status:r.status});break;}completed++;
    for(const row of r.candidates||[]){if(!out.some(x=>x.id===row.id&&x.source===row.source))out.push(row);if(out.length>=max)break;}
    if(r.backoffSeconds||r.quotaRemaining===0){gaps.push({error:r.backoffSeconds?'server_backoff':'quota_exhausted',backoffSeconds:r.backoffSeconds});cursor=r.cursor;break;}
    if(!r.hasMore||r.cursor==null){cursor=null;break;}const key=String(r.cursor);if(seen.has(key)){gaps.push({error:'repeated_cursor'});cursor=r.cursor;break;}seen.add(key);cursor=r.cursor;
  }
  return {ok:completed>0,partial:gaps.length>0||cursor!=null,candidates:out,cursor,pagesAttempted:attempted,pagesCompleted:completed,gaps,status:last?.status||0,scope:last?.scope||last?.coverage||null};
}
function orderedImages(source,payload){
  let children=null,method=null;
  if(source==='instagram'){
    if(Array.isArray(payload?.edge_sidecar_to_children?.edges)){children=payload.edge_sidecar_to_children.edges.map(x=>x.node);method='edge_sidecar_to_children';}
    else if(Array.isArray(payload?.carousel_media)){children=payload.carousel_media;method='carousel_media';}
  }else if(source==='facebook'){
    const a=payload?.attachments?.data?.[0]||payload?.attachments?.[0];if(Array.isArray(a?.subattachments?.data)){children=a.subattachments.data;method='subattachments';}
  }
  if(!children)return {ok:false,error:'ordered_carousel_payload_unavailable',slides:[]};
  const slides=children.map((x,index)=>{const isVideo=x.is_video===true||x.media_type===2||x.type==='video';const url=x.display_url||x.image_versions2?.candidates?.[0]?.url||x.media?.image?.src||x.image?.src||null;return {position:index+1,kind:isVideo?'video':'image',url:isVideo?null:url,alt:x.accessibility_caption||x.alt_text||x.caption?.text||null,status:isVideo?'video_needs_transcript':url?'image_available':'image_url_missing'};});
  return {ok:slides.some(x=>x.url),method,slides,coverage:'Ordering copied from verified carousel-child array. Image resolution candidates are not slides.'};
}
function publicLinkedinUrls(urls){return [...new Set(urls.filter(value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&/^(?:www\.)?linkedin\.com$/i.test(u.hostname)&&/^\/(posts|pulse|feed\/update|in|company)\//.test(u.pathname);}catch(_){return false;}}).map(value=>{const u=new URL(value);u.hash='';for(const key of [...u.searchParams.keys()])if(/^utm_|^trk$|^trackingId$/.test(key))u.searchParams.delete(key);return u.toString();}))];}
async function discoverSitemaps(originInput,cfg={}){
  const origin=publicOrigin(originInput),r=await request(origin+'/robots.txt',cfg,'text');if(!r.ok)return r;
  const sitemaps=[];for(const match of r.body.matchAll(/^Sitemap:\s*(\S+)/gmi)){try{const u=new URL(match[1]);publicOrigin(u.origin);if(u.origin===origin&&!/\.gz(?:$|\?)/i.test(u.href))sitemaps.push(u.href);}catch(_){}}
  return {ok:true,status:r.status,sitemaps:[...new Set(sitemaps)].slice(0,Math.min(10,cfg.maxSitemaps||3)),coverage:'Only same-origin uncompressed sitemaps explicitly advertised in robots.txt. Robots policy still applies.'};
}
async function sitemapCandidates(urls,cfg={}){
  const maxFiles=Math.max(1,Math.min(10,cfg.maxSitemaps||3)),maxUrls=Math.max(1,Math.min(500,cfg.maxUrls||150)),queue=[...urls],seen=new Set(),out=[],gaps=[];
  while(queue.length&&seen.size<maxFiles&&out.length<maxUrls){const url=queue.shift();if(seen.has(url))continue;seen.add(url);let origin;try{origin=publicOrigin(new URL(url).origin);}catch(_){gaps.push({error:'invalid_sitemap_url'});continue;}
    if(/\.gz(?:$|\?)/i.test(url)){gaps.push({url,error:'compressed_sitemap_not_supported'});continue;}
    const r=await request(url,cfg,'text');if(!r.ok){gaps.push({url,error:r.error,status:r.status});continue;}const isIndex=/<sitemapindex\b/i.test(r.body);
    if(!isIndex&&!/<urlset\b/i.test(r.body)){gaps.push({url,error:'invalid_sitemap_xml'});continue;}
    for(const block of r.body.matchAll(/<(?:url|sitemap)\b[^>]*>([\s\S]*?)<\/(?:url|sitemap)>/gi)){const loc=block[1].match(/<loc>([\s\S]*?)<\/loc>/i)?.[1];if(!loc)continue;const link=text(loc);try{const u=new URL(link);publicOrigin(u.origin);if(u.origin!==origin)continue;if(isIndex){if(!seen.has(u.href))queue.push(u.href);continue;}out.push({...candidate('sitemap',{id:u.href,url:u.href,provenance:'sitemap_discovery'}),lastModified:dateValue(block[1].match(/<lastmod>([\s\S]*?)<\/lastmod>/i)?.[1]),dateStatus:'publication_date_unknown'});if(out.length>=maxUrls)break;}catch(_){} }
  }
  return {ok:out.length>0,candidates:[...new Map(out.map(x=>[x.url,x])).values()],sitemapsFetched:seen.size,partial:queue.length>0||out.length>=maxUrls,gaps,coverage:'URL discovery only. lastmod is not publication date or verbatim evidence.'};
}
function selfTest(){
  const checks=[];const assert=(c,n)=>{if(!c)throw Error('selftest:'+n);checks.push(n);};
  assert(dateValue('bad')===null,'invalid_date');assert(filterWindow([{date:null},{date:'2000-01-01T00:00:00Z'}]).length===1,'window_unknown_dates');
  assert(text('<b>Hi</b> &amp; goodbye')==='Hi & goodbye','html_text');
  assert(parseFeed('<rss><channel><item><title>X</title><link>https://example.com/a</link><pubDate>Tue, 15 Sep 2026 10:00:00 GMT</pubDate></item></channel></rss>').length===1,'rss');
  const slides=orderedImages('instagram',{edge_sidecar_to_children:{edges:[{node:{display_url:'https://example.com/1'}},{node:{is_video:true,display_url:'https://example.com/2'}}]}}).slides;assert(slides.length===2&&slides[1].kind==='video'&&!slides[1].url,'mixed_carousel');
  assert(orderedImages('facebook',{images:[{uri:'a'},{uri:'b'}]}).ok===false,'resolution_variants_not_slides');
  assert(publicLinkedinUrls(['https://linkedin.com.evil.com/posts/1','https://www.linkedin.com/posts/AbC?utm_source=x']).length===1,'linkedin_allowlist');
  let unsafe=false;try{publicOrigin('http://localhost:8080');}catch(_){unsafe=true;}assert(unsafe,'public_origin_guard');
  return {ok:true,checks};
}
const api={publicOrigin,dateValue,text,candidate,request,filterWindow,arcticSearch,fxStatus,mastodonTag,mastodonSearch,lemmySearch,stackSearch,stackAnswers,discourseSearch,discourseTopic,parseFeed,googleNewsRss,youtubeChannelRss,collectPages,orderedImages,publicLinkedinUrls,discoverSitemaps,sitemapCandidates,selfTest};
root.PeopleResearchExtra=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof process!=='undefined'&&process.argv?.[1]?.endsWith('extra-adapters.js')&&process.argv.includes('--self-test')){try{console.log(JSON.stringify(selfTest(),null,2));}catch(e){console.error(e.message);process.exitCode=1;}}
})(globalThis);
