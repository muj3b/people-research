'use strict';
const fs=require('node:fs/promises');
const crypto=require('node:crypto');
const path=require('node:path');
const {catalog,core,plan}=require('./sources');
const hash=x=>crypto.createHash('sha256').update(String(x)).digest('hex');
const words=x=>String(x||'').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
const compact=x=>words(x).join(' ');
const take=(s,n=24000)=>String(s??'').slice(0,n);
const allowedKinds=new Set(['firsthand','expert','sponsorship','repost','speculation','unknown']);
function cleanUrl(x){try{let u=new URL(x);if(u.protocol!=='https:'||u.port||u.username||u.password||!u.hostname.includes('.')||/^(?:\d+\.){3}\d+$|\.(localhost|local|internal|test)$/i.test(u.hostname))return null;for(const k of [...u.searchParams.keys()]){if(/token|secret|signature|session|auth|password|api.?key|x-amz-/i.test(k))return null;if(/^utm_|^fbclid$|^igsh$|^si$/i.test(k))u.searchParams.delete(k);}return u.href;}catch{return null;}}
function normalize(x){
 if(!x||typeof x!=='object')return null; const url=cleanUrl(x.url); if(!url)return null;
 const type=['post','comment','transcript','slide','audio','market','visual'].includes(x.type)?x.type:'post';
 const evidenceType=allowedKinds.has(x.evidenceType)?x.evidenceType:'unknown';
 const p={id:take(x.id||hash(url+'|'+x.type+'|'+(x.timestamp??'')+'|'+(x.slide??'')).slice(0,18),180),url,platform:take(x.platform||x.source||new URL(url).hostname,80),type,text:take(x.text),quote:take(x.quote,2000),claim:take(x.claim,500),evidenceType,stance:['support','dissent','mixed','neutral'].includes(x.stance)?x.stance:'neutral',author:take(x.author,160),date:take(x.date,32),provenance:take(x.provenance,160),speaker:take(x.speaker,160),retrievedAt:take(x.retrievedAt,32)};
 if(Number.isFinite(x.timestamp)&&x.timestamp>=0)p.timestamp=x.timestamp;
 if(Number.isInteger(x.slide)&&x.slide>0)p.slide=x.slide;
 if(x.commentSample&&type==='comment')p.commentSample={read:Number.isInteger(x.commentSample.read)&&x.commentSample.read>=0?x.commentSample.read:null,sort:take(x.commentSample.sort,100)||'unknown',reportedTotal:Number.isInteger(x.commentSample.reportedTotal)&&x.commentSample.reportedTotal>=0?x.commentSample.reportedTotal:null};
 if(/\b(?:sponsored|paid partnership|#ad|affiliate link)\b/i.test(p.text.slice(0,2500)))p.classificationHint='possible_sponsorship';
 if(p.quote)p.quoteVerifiedInRecord=compact(p.text).includes(compact(p.quote))&&words(p.quote).length>0;
 return p;
}
function sample(rows){
 const exact=new Set(), clusters=new Map(), evidence=[], duplicates=[];
 for(const [index,v] of rows.entries()){
  const x=normalize(v);if(!x)continue;
  const identity=[x.url,x.type,x.timestamp??'',x.slide??'',x.type==='comment'?x.id:''].join('|');
  if(exact.has(identity)){duplicates.push({index,url:x.url,kind:'exact_permalink'});continue;}exact.add(identity);
  const key=words(x.text); const signature=key.length>=18?hash(key.join(' ')):null;
  if(signature&&clusters.has(signature)){x.repostOf=clusters.get(signature);duplicates.push({index,url:x.url,kind:'same_normalized_text',clusterId:x.repostOf});}
  else if(signature)clusters.set(signature,x.id);
  evidence.push(x);
 }
 return {evidence,duplicates,independentUpperBound:evidence.filter(x=>!x.repostOf).length};
}
function audit(x){
 const row=normalize(x);if(!row)return null;const u=new URL(row.url);
 if(row.timestamp!==undefined&&/(^|\.)youtube\.com$|^youtu\.be$/.test(u.hostname))u.searchParams.set('t',Math.floor(row.timestamp)+'s');
 return {id:row.id,open:u.href,quote:row.quote,quoteMatchesRecord:row.quoteVerifiedInRecord??null,timestamp:row.timestamp,slide:row.slide,provenance:row.provenance,action:'Reopen primary link, match creator/date, then verify actual quoted text, timestamp or slide. Local quote match ≠ live verification.'};
}
function compare(a,b){
 const x=words(a),y=words(b);if(Math.max(x.length,y.length)>3000)return {status:'split_into_shorter_segments',maxWords:3000};
 const limit=Math.max(x.length,y.length);if(!limit)return {status:'no_text'};
 // Bounded edit distance; not an ASR accuracy score without human reference.
 let prev=Array.from({length:y.length+1},(_,i)=>i);
 for(let i=0;i<x.length;i++){const next=[i+1];for(let j=0;j<y.length;j++)next.push(Math.min(next[j]+1,prev[j+1]+1,prev[j]+Number(x[i]!==y[j])));prev=next;}
 const disagreement=prev[y.length]/limit;
 return {status:'compared',wordDisagreement:Math.round(disagreement*1000)/1000,reviewRecommended:disagreement>=.15,notes:'Compare against audio before quoting. This measures disagreement, not accuracy.',inputs:[x.length,y.length]};
}
function summary(rows){
 const {evidence,duplicates,independentUpperBound}=sample(rows);
 const byPlatform=Object.create(null), byClaim=Object.create(null);
 for(const x of evidence){const p=byPlatform[x.platform]??={support:0,dissent:0,mixed:0,neutral:0,verifiedQuotes:0,commentRecords:0,repostFlags:0,kinds:{}};if(x.repostOf){p.repostFlags++;continue;} p[x.stance]++;if(x.quoteVerifiedInRecord)p.verifiedQuotes++;if(x.type==='comment')p.commentRecords++;p.kinds[x.evidenceType]=(p.kinds[x.evidenceType]||0)+1;
 if(x.claim){const c=byClaim[x.claim]??={support:[],dissent:[],mixed:[],neutral:[]};c[x.stance].push(x.id);}}
 return {evidence,duplicates,independentUpperBound,byPlatform,byClaim,dissentQueue:Object.entries(byClaim).filter(([,x])=>x.support.length&&!x.dissent.length&&!x.mixed.length).map(([claim])=>({claim,queries:[`${claim} drawbacks`,`${claim} criticism`,`${claim} alternatives`]})),audits:evidence.map(audit),note:'Sample counts are not social consensus. Stance and categories are analyst labels; automated markers are hints only.'};
}
function changes(before,after){const a=new Map(sample(before).evidence.map(x=>[x.id,x])),b=new Map(sample(after).evidence.map(x=>[x.id,x]));return {new:[...b.values()].filter(x=>!a.has(x.id)),missingFromCurrentSample:[...a.values()].filter(x=>!b.has(x.id)).map(x=>({id:x.id,url:x.url})),changed:[...b.values()].filter(x=>a.has(x.id)&&JSON.stringify([x.text,x.claim,x.stance,x.quote])!==JSON.stringify([a.get(x.id).text,a.get(x.id).claim,a.get(x.id).stance,a.get(x.id).quote])),note:'Missing from this sample does not mean deleted.'};}
function overlap(a,b){
 const valid=rows=>new Map(rows.filter(x=>x.ticker&&Number.isFinite(x.weightPct)&&x.weightPct>0).map(x=>[String(x.ticker).toUpperCase(),x]));
 const x=valid(a),y=valid(b), common=[...x.keys()].filter(k=>y.has(k)).map(k=>({ticker:k,weightA:x.get(k).weightPct,weightB:y.get(k).weightPct}));
 return {common,overlapLowerBoundPct:common.reduce((n,x)=>n+Math.min(x.weightA,x.weightB),0),note:'Lower bound for supplied snapshots only. Same ticker must be the same security; use verified identifiers for multi-country funds.'};
}
function rollChart(rows){
 const clean=rows.filter(x=>/^\d{4}-\d\d-\d\d$/.test(x.date||'')&&Number.isFinite(x.close)&&typeof x.contract==='string').sort((a,b)=>a.date.localeCompare(b.date));
 const dates=new Set();let prior=null; const bars=[];
 for(const x of clean){if(dates.has(x.date))throw Error('supply one selected active contract per date');dates.add(x.date);const roll=prior&&prior.contract!==x.contract;bars.push({date:x.date,contract:x.contract,close:x.close,rollFrom:roll?prior.contract:null});prior=x;}
 return {bars,method:'user-selected contracts; unadjusted; gaps at rolls are not returns',rolls:bars.filter(x=>x.rollFrom)};
}
function csv(rows){const fields=['id','platform','type','url','date','timestamp','slide','speaker','evidenceType','stance','claim','quote','text','provenance'];const cell=x=>{let s=String(x??'');if(/^[\s]*[=+\-@]|^[\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};return fields.join(',')+'\n'+rows.map(x=>fields.map(k=>cell(x[k])).join(',')).join('\n')+'\n';}
async function read(file){const st=await fs.stat(file);if(!st.isFile()||st.size>5e6)throw Error('expected regular file under 5 MB');const s=(await fs.readFile(file,'utf8')).trim();if(!s)return [];if(s[0]==='[')return JSON.parse(s);return s.split(/\r?\n/).filter(Boolean).map(s=>JSON.parse(s));}
async function atomic(file,obj){const t=path.join(path.dirname(file),'.'+path.basename(file)+'.'+crypto.randomUUID()+'.tmp');try{await fs.writeFile(t,JSON.stringify(obj),{mode:0o600,flag:'wx'});await fs.rename(t,file);}finally{await fs.rm(t,{force:true}).catch(()=>{});}}
function speakers(rows,track){
 if(!Array.isArray(track)||track.length>1000)throw Error('invalid speaker track');
 const named=track.filter(x=>Number.isFinite(x.start)&&Number.isFinite(x.end)&&x.end>x.start&&x.start>=0&&typeof x.speaker==='string'&&x.speaker.trim()).map(x=>({...x,speaker:take(x.speaker,120)}));
 return rows.map(x=>{const start=x.start??x.timestamp,end=x.end??(Number.isFinite(x.duration)?start+x.duration:start);if(!Number.isFinite(start)||!Number.isFinite(end)||end<start)return {...x,speaker:'Unknown',speakerStatus:'invalid_segment_time'};const labels=[...new Set(named.filter(y=>start>=y.start&&end<=y.end).map(y=>y.speaker))];const intersects=named.some(y=>y.speaker!==labels[0]&&y.start<end&&y.end>start);return {...x,speaker:labels.length===1&&!intersects?labels[0]:'Unknown',speakerStatus:labels.length===1&&!intersects?'aligned_supplied_track':'unknown_or_overlap'};});
}
function coverage(query,observations=[]){const map=new Map(observations.map(x=>[x.source,x]));return Object.keys(catalog).map(source=>({source,core:core.includes(source),outcome:map.get(source)?.outcome||'untested',at:map.get(source)?.at||null,detail:map.get(source)?.detail||null,...plan(source,query)}));}
module.exports={normalize,sample,audit,compare,summary,changes,overlap,rollChart,csv,read,atomic,coverage,hash,cleanUrl,speakers};
