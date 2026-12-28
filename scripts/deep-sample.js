'use strict';
const { target, DEFAULT, SOCIAL }=require('./social-trends');
const { plan,catalog }=require('./sources');
const { cleanUrl, hash }=require('./research-kit');
const { dateValue,day }=require('./trends');
const MEDIA=new Set(['post','transcript','carousel','audio','visual']);
const PRIMARY=new Set(['original_page','original_browser','original_connector','native_feed']);
const QUALIFIED=new Set(['verified_transcript','verified_slides','verified_original_media']);
const labels=new Set(['reviewed','candidate','blocked','unavailable','out_of_scope']);
const textKey=s=>String(s||'').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ')||'';
function identity(raw){
 const url=cleanUrl(raw);if(!url)return null;
 const item=target(url);if(item)return {key:item.source+':'+item.id,platform:item.source,url:item.url};
 const u=new URL(url);if(SOCIAL.some(source=>catalog[source].domains.some(d=>u.hostname===d||u.hostname.endsWith('.'+d))))return null;
 // General public forums can be supplied as exact permalinks. Root pages are not posts.
 if(u.pathname==='/'&&!u.search||/^\/(?:search|explore|trending|discover|login)(?:\/|$)/i.test(u.pathname))return null;
 u.hash='';return {key:u.href,platform:u.hostname.replace(/^www\./,''),url:u.href};
}
function deepPlan(query,{platforms=DEFAULT,targetPosts=50,entity,days=30,since,until}={}){
 if ((since!=null && day(since)===null) || (until!=null && day(until)===null) || (since && until && since>until)) throw Error('use a valid UTC date window: YYYY-MM-DD, since <= until');
 const clock=until?new Date(until):new Date();
 const terms=[query,`${query} firsthand experience`,`${query} complaints`,`${query} didn't work`,`${query} alternatives`,`${query} changed my mind`];
 const queries=[...new Set(entity?[...terms.slice(0,2),...terms.slice(2).map(q=>`${q} ${entity}`),`${entity} reviews`,`${entity} complaints`]:terms)];
 return {mode:'deep_public_research',targetPosts,days,entity:entity||null,queries,
  routes:platforms.map(source=>({source,...plan(source,queries[0],days,clock),...(since?{after:since}:{}),...(until?{before:until}:{}),acceptance:entity?'Check an official handle/domain, original link, or other specific identity context. Ambiguous keyword matches stay in the leads queue.':'Open and read the exact public post before counting it.'})),
  output:'Follow the requested format, scope, language and length. Keep the collection ledger separate unless requested.'};
}
function deepSample(rows,{targetPosts=50,platforms=DEFAULT,entity,clock=Date.now()}={}){
 const records=new Map(), comments=new Map(), rejected={invalid_permalink:0,invalid_status:0}, byPlatform=Object.create(null);
 const statsFor=p=>byPlatform[p]??={uniqueLeads:0,reviewed:0,reposts:0,comments:0,unresolved:0,reasons:{}};
 for(const row of rows){
  const comment=row?.type==='comment';
  const id=identity(comment&&row.parentUrl?row.parentUrl:row?.url);if(!id){rejected.invalid_permalink++;continue;}
  if(!labels.has(row.status)){rejected.invalid_status++;continue;}
  const key=id.key, earlier=records.get(key)||{...id,observations:[]};
  const type=row.type, route=row.route, asOf=dateValue(row.observedAt), entityMatch=row.entityMatch;
  const content=textKey(row.text), entityStatus=entityMatch==='mismatch' || entityMatch==='ambiguous' ? entityMatch : !entity?'not_required':entityMatch==='confirmed'&&typeof row.identityBasis==='string'&&row.identityBasis.trim()?'confirmed':'unconfirmed';
  const why=row.status!=='reviewed'?row.status:!comment&&!MEDIA.has(type)?'unsupported_evidence_type':asOf===null||asOf>clock||row.observedAt.length===10?'missing_or_invalid_observation_timestamp':!content?'no_inspected_content':!PRIMARY.has(route)&&!QUALIFIED.has(route)?'not_original_evidence':entityStatus==='mismatch'||entityStatus==='ambiguous'||entityStatus==='unconfirmed'?`entity_${entityStatus}`:null;
  if(comment){
   const raw=cleanUrl(row.url);const idHint=typeof row.commentId==='string'&&/^[\w.:-]{1,160}$/.test(row.commentId)?row.commentId:null;
   const hint=idHint||(raw&&raw!==id.url&&(row.parentUrl||/\/(?:c|comment)\//.test(new URL(raw).pathname))?raw:null);
   if(!why&&hint)comments.set(key+'|'+hint,id.platform);
   continue;
  }
  const fingerprint=content.split(' ').length>=12?hash(content):null;
  earlier.observations.push({why,fingerprint,route:typeof route==='string'?route.slice(0,100):null});records.set(key,earlier);
 }
 // Count each original once, regardless of the number of transcript segments/slides.
 const seenText=new Map(), reviewed=[], followUp=[];
 for(const platform of comments.values())statsFor(platform).comments++;
 for(const r of records.values()){
  const stats=statsFor(r.platform);stats.uniqueLeads++;
  const valid=r.observations.filter(x=>!x.why), fingerprints=[...new Set(valid.map(x=>x.fingerprint).filter(Boolean))];
  if(!valid.length){const why=[...new Set(r.observations.map(x=>x.why))];
   stats.unresolved++;for(const k of why)stats.reasons[k]=(stats.reasons[k]||0)+1;followUp.push({platform:r.platform,url:r.url,reasons:why});continue;}
  const match=fingerprints.length&&fingerprints.every(k=>seenText.has(k))?seenText.get(fingerprints[0]):null;
  if(match){stats.reposts++;followUp.push({platform:r.platform,url:r.url,reasons:['exact_copy'],matchedOriginal:match});continue;}
  for(const k of fingerprints)if(!seenText.has(k))seenText.set(k,r.url);
  stats.reviewed++;reviewed.push({platform:r.platform,url:r.url,routes:[...new Set(valid.map(x=>x.route))]});
 }
 const unrepresented=platforms.filter(p=>!byPlatform[p]?.reviewed);
 return {targetPosts,commentsReviewed:comments.size,reviewedCount:reviewed.length,targetStatus:reviewed.length>=targetPosts?'target_met':'below_target',remaining:Math.max(0,targetPosts-reviewed.length),expectedPlatforms:platforms,unrepresentedPlatforms:unrepresented,byPlatform,rejected,reviewed,followUp, note:'Audits supplied observations; it does not independently open posts. Leads, comments, unavailable records and detected copies do not count toward the post target. No count implies consensus or platform-wide access.'};
}
module.exports={deepPlan,deepSample};
