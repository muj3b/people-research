'use strict';
const { catalog, plan } = require('./sources');
const native = require('./people-research-native');
const { day, dateValue, compareRows, count, stopped } = require('./trends');
const SOCIAL = Object.keys(catalog).filter(s => catalog[s].tier === 'core' || ['trustpilot','soundcloud','medium','substack','stocktwits','discourse'].includes(s));
const DEFAULT = ['tiktok','youtube','instagram','facebook','reddit','x','threads','bluesky','linkedin'];
const patterns = {
  tiktok:/^\/@[^/]+\/(video|photo)\/(\d+)$/,
  instagram:/^\/(?:[^/]+\/)?(?:p|reel|tv)\/([\w-]+)$/,
  facebook:/^\/(?:[^/]+\/)*(?:posts|videos|reel|permalink)\/(?:[^/]+\/)?([\w.-]+)$/,
  reddit:/\/comments\/([a-z0-9]+)(?:\/[^/]*(?:\/([a-z0-9]+))?)?$/i,
  x:/^\/(?:\w+\/status|i\/web\/status)\/(\d+)$/,
  threads:/^\/@[^/]+\/post\/([\w-]+)$/,
  bluesky:/^\/profile\/([^/]+)\/post\/([\w-]+)$/,
  linkedin:/^\/(?:posts|feed\/update)\/([^/]+)$/
};
function target(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
    const h = u.hostname.replace(/^www\./,'');
    const source = SOCIAL.find(s => catalog[s].domains.some(d => h === d || h.endsWith('.'+d)) && !['fb.watch'].includes(h));
    if (!source) return null;
    const p = u.pathname.replace(/\/$/,'');
    let key;
    if (source === 'youtube') { key = native.extractYoutubeId(u.href); if (!/^[\w-]{11}$/.test(key || '')) return null; return { source, id:key, url:'https://www.youtube.com/watch?v='+key }; }
    if (source === 'facebook' && ['/story.php','/permalink.php','/watch','/photo','/photo.php'].includes(p)) {
      key = u.searchParams.get('story_fbid') || u.searchParams.get('v') || u.searchParams.get('fbid');
      if (!/^[\w.-]{5,100}$/.test(key || '')) return null;
      const owner = u.searchParams.get('id');
      return { source, id:key, url:`https://www.facebook.com${p}?${p==='/watch'?'v':p.startsWith('/photo')?'fbid':'story_fbid'}=${encodeURIComponent(key)}${owner&&/^\d+$/.test(owner)?'&id='+owner:''}` };
    }
    if (patterns[source]) {
      const m = p.match(patterns[source]); if (!m) return null;
      key = source==='tiktok'?m[2]:source==='bluesky'?m[1]+'/'+m[2]:source==='reddit'?(m[2]?m[1]+'/'+m[2]:m[1]):source==='linkedin'?(m[1].match(/activity[:-](\d+)/)?.[1]||m[1]):m[1];
    } else if (source==='hackernews' && p==='/item' && /^\d+$/.test(u.searchParams.get('id')||'')) { return { source, id:u.searchParams.get('id'),url:'https://news.ycombinator.com/item?id='+u.searchParams.get('id') }; }
    else { if (!p || /^\/(?:search|explore|trending|discover|login)(?:\/|$)/i.test(p)) return null; key = h+p; }
    return { source, id:key, url:u.origin+p };
  } catch { return null; }
}
const clean = s => String(s??'').replace(/&amp;/g,'&').replace(/&#39;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/\s+/g,' ').trim();
function attrs(tag) { return Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m=>[m[1].toLowerCase(),clean(m[2]??m[3])])); }
function parsePage(html,t) {
  const s=String(html||''), meta={}; let canonical=null;
  for(const m of s.matchAll(/<(?:meta|link)\b[^>]*>/gi)) {
    const a=attrs(m[0]); if(a.rel==='canonical'&&a.href)canonical=a.href;
    const k=a.property||a.name||a.itemprop; if(k&&a.content&&!(k in meta))meta[k]=a.content;
  }
  const identity = raw => { try { const x=target(new URL(raw,t.url).href);return x?.source===t.source&&x.id===t.id; }catch{return false;} };
  const pageMatches=(canonical&&identity(canonical))||(meta['og:url']&&identity(meta['og:url']));
  const getNodes=x=>Array.isArray(x)?x.flatMap(getNodes):x&&typeof x==='object'?[x,...getNodes(x['@graph']),...getNodes(x.mainEntity)]:[];
  const schema=[...s.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(m=>attrs(m[1]).type==='application/ld+json').flatMap(m=>{try{return getNodes(JSON.parse(m[2]));}catch{return [];}});
  const types=/^(?:VideoObject|SocialMediaPosting|DiscussionForumPosting|BlogPosting|Article|NewsArticle|ImageObject|Comment|Review|AudioObject|PodcastEpisode)$/;
  const candidates=schema.filter(x=>[x['@type']].flat().some(type=>types.test(type))&&[x.url,x['@id'],x.mainEntityOfPage?.['@id'],x.mainEntityOfPage].some(raw=>typeof raw==='string'&&identity(raw)));
  const x=candidates.find(x=>dateValue(x.datePublished||x.uploadDate||x.dateCreated)!==null);
  const date=x?.datePublished||x?.uploadDate||x?.dateCreated||(pageMatches?(meta['article:published_time']||meta.uploadDate||meta.datePublished):null);
  if(!date || dateValue(date)===null)return null;
  const interactions=[x?.interactionStatistic].flat().filter(Boolean);
  const metric=type=>interactions.find(r=>String(r.interactionType?.['@type']||r.interactionType||'').endsWith(type))?.userInteractionCount;
  return {date,title:clean(x?.headline||x?.name||(pageMatches?meta['og:title']:'')),likes:count(metric('LikeAction')),views:count(metric('WatchAction')??metric('ViewAction')),route:'original_page_structured_metadata'};
}
async function inspect(t,cfg){
  const r=await native.textRequest(t.url,{},cfg);
  if(stopped(r)||!r.ok)return {status:r.status,retrievalStatus:r.retrievalStatus||'unavailable',error:r.error};
  if(native.detectChallenge(r.body,t.source).challenged)return {retrievalStatus:'blocked',error:'challenge_detected'};
  if(t.source==='tiktok'){
    const m=native.parseTikTokHydration(r.body);
    if(m?.id===t.id)return {evidence:{date:m.date,title:m.title,likes:m.engagement.diggCount,views:m.engagement.playCount,route:'original_tiktok_metadata'}};
  }
  const e=parsePage(r.body,t);
  return e?{evidence:e}:{retrievalStatus:'unavailable',error:'matching_public_post_metadata_not_found'};
}
async function socialTrends({queries=[],sources=DEFAULT,inputs=[],since,until,days=7,sort='newest',limit=12,seconds=45,clock=new Date(),discover,cfg={}},{read=inspect}={}) {
  const asOf=new Date(clock).toISOString(), now=Date.parse(asOf), deadline=Date.now()+seconds*1000;
  if (until != null && day(until) === null) throw Error('use a valid UTC date window: YYYY-MM-DD, since <= until');
  since ??= new Date(Date.parse(until ?? asOf.slice(0,10))-(days-1)*86400000).toISOString().slice(0,10);
  until ??= asOf.slice(0,10);
  const lo=day(since), last=day(until);
  if(lo===null||last===null||lo>last)throw Error('use a valid UTC date window: YYYY-MM-DD, since <= until');
  if(!['newest','likes','views'].includes(sort))throw Error('--sort must be newest, likes, or views');
  const items=new Map(), discovery=[], stops=new Set(), lookup=new Set(), groups=[], results=[], unknownDates=[], unavailable=[];
  const priorities=[];let rejectedInputs=0,outsideWindow=0,attempted=0;
  const add=(row,from)=>{
    const t=target(typeof row==='string'?row:row?.url);if(!t||!sources.includes(t.source))return null;
    const key=t.source+':'+t.id;
    if(!items.has(key))items.set(key,{...t,foundVia:[],evidence:null});
    const item=items.get(key);if(!item.foundVia.includes(from))item.foundVia.push(from);
    if(from==='supplied_permalink'&&['original_browser','original_connector','tiktok_post_browser'].includes(row?.route)&&dateValue(row.observedAt)!==null&&dateValue(row.observedAt)<=now){
      if(!item.evidence||dateValue(row.observedAt)>dateValue(item.evidence.observedAt))item.evidence={...row,route:'supplied_'+row.route};
    }
    return key;
  };
  for(const row of inputs){const key=add(row,'supplied_permalink');if(key)priorities.push(key);else rejectedInputs++;}
  for(const query of queries){
    const active=sources.filter(s=>!stops.has(s)&&Date.now()<deadline), found=active.length&&discover?await Promise.resolve().then(()=>discover(query,active,{since,until,days,limit:Math.min(limit,12),pages:1,timeoutMs:Math.max(1,Math.min(4000,deadline-Date.now())),deadline,keepAllDates:true})).catch(()=>({})):{};
    for(const source of sources){
      const r=found[source];const group=(r?.candidates||[]).flatMap(x=>{const t=target(x.url);if(t?.source!==source)return [];const key=add(x,query);return key?[key]:[];});groups.push(group);
      if(r?.coverage==='rate_limited'||r?.coverage==='blocked'||stopped(r||{}))stops.add(source);
      discovery.push({source,query,outcome:r?.coverage||(active.includes(source)?'unavailable':'deferred'),hits:group.length,nativeSearch:plan(source,query,days).nativeUrl,indexQueries:plan(source,query,days).indexQueries, indexDateHint:{after:new Date(lo-86400000).toISOString().slice(0,10),before:new Date(last+86400000).toISOString().slice(0,10)}});
    }
  }
  // Rotate platforms and query groups rather than spending the entire detail budget on one feed.
  for(let i=0;i<limit;i++)for(const group of groups)if(group[i])priorities.push(group[i]);
  for(const key of priorities){
    if(lookup.has(key))continue;lookup.add(key);
    const {evidence,...t}=items.get(key);let e=evidence;
    if(!e){
      const why=stops.has(t.source)?'source_access_limit':attempted>=limit?'sample_budget':Date.now()>=deadline?'time_budget':null;
      if(why){unavailable.push({...t,outcome:'deferred',reason:why});continue;}
      attempted++;
      const r=await Promise.resolve().then(()=>read(t,{minDelayMs:400,...cfg,attempts:1,timeoutMs:Math.max(1,Math.min(6000,deadline-Date.now()))})).catch(()=>({error:'read_failed'}));
      if(stopped(r))stops.add(t.source);
      if(!r.evidence){unavailable.push({...t,outcome:r.retrievalStatus||'unavailable',reason:r.error||'post_unavailable'});continue;}
      e={...r.evidence,observedAt:asOf};
    }
    const d=dateValue(e.date);
    const record={...t,date:e.date??null,observedAt:e.observedAt,route:e.route,title:clean(e.title).slice(0,2200),likes:count(e.likes),views:count(e.views)};
    if(d===null||d>now||d>dateValue(e.observedAt)){unknownDates.push({...record,date:null,reason:'missing_or_invalid_publish_date'});continue;}
    if(d<lo||d>=last+86400000){outsideWindow++;continue;}
    results.push(record);
  }
  return {asOf,window:{since,until,timezone:'UTC',inclusive:true},sort,scope:'verified_public_sample_not_platform_rank',discovery,stoppedSources:[...stops],
    counts:{uniqueCandidates:items.size,nativeDetailsAttempted:attempted,inWindow:results.length,outsideWindow,unknownDates:unknownDates.length,unavailable:unavailable.length,rejectedInputs},
    results:sort==='newest'?compareRows(results,sort):null,
    byPlatform:Object.fromEntries(sources.map(s=>[s,compareRows(results.filter(r=>r.source===s),sort)])),unknownDates,unavailable,
    note:'Likes and views are snapshots with platform-specific definitions; engagement ranks are within platforms only. No missing date, index snippet, or update time is treated as a publish date.'};
}
module.exports={SOCIAL,DEFAULT,target,parsePage,socialTrends};
