'use strict';
const extra = require('./extra-adapters');
const enc = encodeURIComponent;
const row = (source, id, url, date, title, body, author) => ({source,id:String(id),url,date:extra.dateValue(date),title:title||'',text:String(body||'').slice(0,12000),author:author||'',provenance:'public_platform_endpoint'});
function result(r, rows, cursor=null, note) {
  return { status:r.status, retrievalStatus:rows.length?'retrieved':'empty', candidates:rows, cursor, partial:!!cursor, note };
}
async function github(query,cfg) {
  const p = new URLSearchParams({q:`${query} created:${cfg.until ? cfg.since+".."+cfg.until : ">="+cfg.since}`,sort:'updated',order:'desc',per_page:String(cfg.limit),page:String(cfg.page||1)});
  const r = await extra.request('https://api.github.com/search/issues?'+p,cfg);
  // Some managed GitHub clients reject combined issue/PR search with 422.
  if (r.status===422 && !/\b(?:is|type):(?:issue|pr|pull-request)\b/i.test(query)) {
    const issues=await github(query+' is:issue',cfg);
    if (issues.error || issues.backoffSeconds || [401,403,429].includes(issues.status)) return issues;
    const prs=await github(query+' is:pull-request',cfg);
    const combined=[...(issues.candidates||[]),...(prs.candidates||[])];
    const candidates=Array.from(new Map(combined.map(c=>[c.url,c])).values())
      .sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt)).slice(0,cfg.limit);
    return {...prs,candidates,partial:true,cursor:issues.cursor||prs.cursor||null,
      note:'Separate public issue and pull request samples, not exhaustive. Host-managed transport may apply.'};
  }
  if (!r.ok) return r;
  if(!Array.isArray(r.data.items)) return { status:r.status,error:'unexpected_github_shape',candidates:[] };
  const rows = r.data.items.filter(x=>/^https:\/\/github\.com\/[^/]+\/[^/]+\/(issues|pull)\/\d+$/.test(x.html_url||'')).map(x=>({...row('github',x.id,x.html_url,x.created_at,x.title,x.body,x.user?.login),updatedAt:x.updated_at}));
  return result(r,rows,r.data.items.length===cfg.limit && (cfg.page||1)*cfg.limit<Math.min(r.data.total_count||0,1000)?(cfg.page||1)+1:null,r.data.incomplete_results?'GitHub response incomplete':undefined);
}
async function dailymotion(query,cfg) {
  const page=cfg.page||1, limit=cfg.limit||10;
  const params=new URLSearchParams({search:query,fields:'id,title,created_time',sort:'relevance',limit:String(limit),page:String(page)});
  if(cfg.since) params.set('created_after',String(Math.floor(Date.parse(cfg.since)/1000)-1));
  if(cfg.until) params.set('created_before',String(Math.floor(Date.parse(cfg.until)/1000)+86400));
  const r=await extra.request('https://api.dailymotion.com/videos?'+params,cfg);
  if(!r.ok)return r;
  if(!Array.isArray(r.data.list))return {status:r.status,error:'unexpected_dailymotion_shape',candidates:[]};
  const rows=r.data.list.filter(x=>typeof x?.id==='string'&&/^[a-z0-9]+$/i.test(x.id)&&typeof x.title==='string').slice(0,limit).map(x=>({
    ...row('dailymotion',x.id,'https://www.dailymotion.com/video/'+x.id,x.created_time,x.title,''),mediaKind:'video'
  }));
  return result(r,rows,r.data.has_more?page+1:null,'Public search leads, not speech. Verify the original video and caption track separately.');
}
async function devto(query,cfg) {
  const tag=cfg.tag?.toLowerCase();
  if(!tag || !/^[a-z0-9]{1,40}$/.test(tag)) return {status:'browser_or_connector_required',note:'use --tag for the public DEV feed, or index for arbitrary keywords',candidates:[]};
  const r=await extra.request(`https://dev.to/api/articles?tag=${enc(tag)}&per_page=${cfg.limit}&page=${cfg.page||1}`,cfg);
  if(!r.ok)return r;if(!Array.isArray(r.data))return {status:r.status,error:'unexpected_dev_shape',candidates:[]};
  const words=query.toLowerCase().split(/\s+/).filter(w=>w.length>1);
  const rows=r.data.filter(x=>words.some(w=>`${x.title} ${x.description} ${x.tag_list}`.toLowerCase().includes(w))).map(x=>row('devto',x.id,x.url,x.published_at,x.title,'',x.user?.username)).filter(x=>x.url?.startsWith('https://dev.to/'));
  return result(r,rows,r.data.length===cfg.limit?(cfg.page||1)+1:null,'Tag feed only; open posts for their full text and comments.');
}
async function polymarket(query,cfg) {
  const r=await extra.request('https://gamma-api.polymarket.com/public-search?'+new URLSearchParams({q:query,limit_per_type:String(cfg.limit),search_profiles:'false'}),cfg);
  if(!r.ok)return r;if(!Array.isArray(r.data.events))return {status:r.status,error:'unexpected_or_empty_market_shape',candidates:[]};
  return result(r,r.data.events.filter(x=>/^[a-z0-9-]+$/i.test(x.slug||'')).slice(0,cfg.limit).map(x=>({...row('polymarket',x.id,'https://polymarket.com/event/'+x.slug,x.creationDate||x.createdAt,x.title,x.description,''),evidenceKind:'market_context'})),null,'Market descriptions are context, not personal testimony.');
}
async function channelFeed(source,channel,query,cfg) {
  const term=query.toLowerCase(), cap=cfg.limit||10;
  if(source==='youtube') {
    const r=await extra.youtubeChannelRss(channel,cfg);
    if(!r.ok)return r;
    const rows=r.candidates.filter(x=>/^https:\/\/www\.youtube\.com\/(?:watch\?v=|shorts\/)[\w-]{11}$/.test(x.url)&&x.title.toLowerCase().includes(term));
    return {...r,candidates:rows.slice(0,cap),partial:true,postsScanned:r.candidates.length,note:'Recent channel feed; literal title filter. Not speech.'};
  }
  if(source!=='telegram'||!/^([a-z][a-z0-9_]{4,31})$/i.test(channel))throw Error('invalid_public_channel');
  const url='https://t.me/s/'+channel+(query?'?q='+enc(query):'');
  const r=await extra.request(url,cfg,'text');if(!r.ok)return r;
  const rows=[],seen=new Set();let postsScanned=0;
  const blocks=r.body.split(/<div\b[^>]*\bdata-post=["']/i).slice(1);
  for(const block of blocks.reverse()){
    const m=block.match(/^([a-z0-9_]+)\/(\d+)["']/i);
    if(!m||m[1].toLowerCase()!==channel.toLowerCase()||seen.has(m[2]))continue;
    seen.add(m[2]);postsScanned++;
    const html=block.match(/<div\b[^>]*class=["'][^"']*\btgme_widget_message_text\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1];
    const text=extra.text((html||'').replace(/&nbsp;/gi,' '));if(!text||!text.toLowerCase().includes(term))continue;
    const date=block.match(/<time\b[^>]*datetime=["']([^"']+)["']/i)?.[1];
    const timestamp=Date.parse(date);
    if(Number.isFinite(timestamp)&&((cfg.since&&timestamp<Date.parse(cfg.since))||(cfg.until&&timestamp>=Date.parse(cfg.until)+86400000)))continue;
    const id=m[1]+'/'+m[2];
    rows.push({...row('telegram',id,'https://t.me/'+id,date,'',text,m[1]),provenance:'public_channel_preview'});
    if(rows.length>=cap)break;
  }
  return {status:r.status,candidates:rows,postsScanned,partial:true,error:blocks.length?undefined:'no_public_channel_preview',note:'Named public channel only; no global Telegram search.'};
}
async function collect(fn,query,cfg) {
  const pages=Math.min(5,cfg.pages||1), candidates=[], seen=new Set(); let last;
  for(let page=1;page<=pages;page++) {
    last=await fn(query,{...cfg,page});
    for(const r of last.candidates||[]) if(r.url&&!seen.has(r.url)){seen.add(r.url);candidates.push(r);}
    if(last.error||last.backoffSeconds||last.status===429||!(last.cursor||last.hasMore)) break;
  }
  return {...last,candidates,partial:!!(last?.partial||last?.hasMore||last?.error&&candidates.length)};
}
const publicSources={github,dailymotion,devto,polymarket,lemmy:extra.lemmySearch,stackexchange:extra.stackSearch,discourse:extra.discourseSearch};
module.exports={publicSources,collect,channelFeed};
