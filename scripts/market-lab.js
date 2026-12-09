'use strict';
const { request } = require('./extra-adapters');
const { trade } = require('./trading');
const { day, dateValue } = require('./trends');
const NYSE='https://www.nyse.com/markets/hours-calendars';
const CME='https://www.cmegroup.com/tools-information/holiday-calendar.html';
const FED='https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm';
const BEA='https://www.bea.gov/news/schedule';
const BLS='https://www.bls.gov/schedule/news_release/bls.ics';
const D=86400000;
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const txt=s=>String(s??'').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<sup\b[^>]*>[\s\S]*?<\/sup>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&#x27;|&#39;/g,"'").replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim();
const sourceUrl=s=>{try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port?u.href:null;}catch{return null;}};
const card=(tab,status,fields)=>({tab,status,evidenceKind:'market_data_not_sentiment',...fields});
const fixed=n=>Number(n.toPrecision(12));
const monthNames='January February March April May June July August September October November December'.split(' ');
function monthDate(y,m,d){const month=monthNames.findIndex(x=>x.toLowerCase().startsWith(String(m).toLowerCase()));if(month<0)return null;const s=`${y}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;return day(s)===null?null:s;}
function numeric(v, fallback, min, max){const n=v??fallback;if(!finite(n)||n<min||n>max)throw Error(`expected number between ${min} and ${max}`);return n;}
function quoteCheck(rows,{clock=Date.now(),maxAge=900,maxSkew=120,toleranceBps=25}={}){
 const kept=rows.map(r=>({symbol:r.symbol,exchange:r.exchange||null,currency:r.currency,basis:r.basis||null,value:r.value,asOf:r.asOf,provider:r.provider,source:sourceUrl(r.source),outcome:r.outcome||'observed'}));const pairs=[];
 for(let i=0;i<kept.length;i++)for(let j=i+1;j<kept.length;j++){
  const a=kept[i],b=kept[j];if(!a.provider||!b.provider||a.provider===b.provider)continue;
  const timeA=dateValue(a.asOf),timeB=dateValue(b.asOf);
  const why=!a.source||!b.source||!finite(a.value)||!finite(b.value)?'missing_quote':!a.symbol||a.symbol!==b.symbol||!a.currency||a.currency!==b.currency||(!a.exchange||!b.exchange||a.exchange!==b.exchange)&&a.basis!=='indicative_spot'?'instrument_currency_or_venue_mismatch':!a.basis||a.basis!==b.basis?'price_basis_mismatch':timeA===null||timeB===null?'missing_timestamp':(a.asOf.length===10||b.asOf.length===10)&&a.basis!=='official_close'?'timestamp_precision_mismatch':timeA>clock||timeB>clock?'future_timestamp':clock-Math.min(timeA,timeB)>maxAge*1000?'stale':Math.abs(timeA-timeB)>maxSkew*1000?'timestamp_skew':null;
  const label={left:a.provider,right:b.provider,symbol:a.symbol,currency:a.currency};
  if(why){pairs.push({...label,status:why});continue;}
  const denom=(Math.abs(a.value)+Math.abs(b.value))/2, delta=b.value-a.value, bps=denom?Math.abs(delta)/denom*10000:0;
  pairs.push({...label,status:bps>toleranceBps?'price_disagreement':'within_tolerance',delta:fixed(delta),differenceBps:fixed(bps),skewSeconds:Math.abs(timeA-timeB)/1000,crossVenue:a.exchange!==b.exchange});
 }
 const comparable=pairs.some(p=>['price_disagreement','within_tolerance'].includes(p.status));
 return card('Quote Checks',comparable?'compared':'no_comparable_pair',{symbol:kept[0]?.symbol,rows:kept,pairs,limits:{maxAgeSeconds:maxAge,maxSkewSeconds:maxSkew,toleranceBps},note:'Disagreement flags are not proof of an error. Indicative spot can differ across venues; closes, marks, and live trades are not interchangeable.'});
}
async function liveCheck(symbol,cfg){
 if(!/^CRYPTO:(BTC|ETH)$/i.test(symbol)) return card('Quote Checks','need_aligned_observations',{symbol,note:'Automatic independent comparison supports BTC/USD and ETH/USD. For other products provide two independently sourced observations of the same instrument, venue, currency and price basis.'});
 const base=symbol.split(':')[1].toUpperCase(), pair=base==='BTC'?'XBTUSD':'ETHUSD', key=base==='BTC'?'XXBTZUSD':'XETHZUSD';
 const url=`https://api.kraken.com/0/public/Ticker?pair=${pair}`;
 const [coin,k]=await Promise.all([trade(`CRYPTO:${base}`,cfg),request(url,cfg)]); const bid=Number(k.data?.result?.[key]?.b?.[0]),ask=Number(k.data?.result?.[key]?.a?.[0]);
 const ok=k.ok&&Array.isArray(k.data?.error)&&!k.data.error.length&&finite(bid)&&finite(ask)&&bid>0&&ask>=bid;
 return quoteCheck([{...coin,provider:'Coinbase',exchange:'Coinbase',symbol:`${base}/USD`,basis:'indicative_spot',outcome:coin.status},{provider:'Kraken',exchange:'Kraken',symbol:`${base}/USD`,currency:'USD',basis:'indicative_spot',value:ok?(bid+ask)/2:null,asOf:new Date().toISOString(),source:url,outcome:ok?'observed_midpoint':k.retrievalStatus||'unavailable'}],cfg);
}
function curve(rows,{clock=Date.now(),maxAge=900,maxSkew=120}={}){
 const clean=rows.map(r=>{const identifier=String(r.symbol||'').toUpperCase(); const m=identifier.match(/^([A-Z0-9]{1,6})[FGHJKMNQUVXZ]20\d\d$|^([A-Z0-9]{1,10})-\d{1,2}[A-Z]{3}\d\d$/);const time=r.asOf?.length===10?null:dateValue(r.asOf), expiry=dateValue(r.expiry);return {symbol:identifier,root:m?.[1]||m?.[2]||null,exchange:r.exchange||r.venue,currency:r.currency,expiry:r.expiry,asOf:r.asOf,value:r.value,source:sourceUrl(r.source),basis:r.basis||(r.timestampBasis==='venue_timestamp'?'venue_reported_last_at_snapshot':null),reason:!m||r.continuous?'exact_contract_required':expiry===null?'expiry_unverified':(r.expiry.length===10?expiry+D:expiry)<=clock?'expired_contract':!finite(r.value)||!sourceUrl(r.source)||!r.currency||!(r.exchange||r.venue)?'missing_quote_fields':time===null?'timestamp_unverified':time>clock||clock-time>maxAge*1000?'stale_or_future':null};});
 const valid=clean.filter(x=>!x.reason).sort((a,b)=>dateValue(a.expiry)-dateValue(b.expiry));
 const spreads=[];for(let i=0;i<valid.length;i++)for(let j=i+1;j<valid.length;j++){
  const a=valid[i],b=valid[j];if(a.root!==b.root||a.exchange!==b.exchange||a.currency!==b.currency||!a.basis||a.basis!==b.basis||dateValue(a.expiry)===dateValue(b.expiry)||Math.abs(dateValue(a.asOf)-dateValue(b.asOf))>maxSkew*1000)continue;
  spreads.push({near:a.symbol,far:b.symbol,nearExpiry:a.expiry,farExpiry:b.expiry,nearPrice:a.value,farPrice:b.value,farMinusNear:fixed(b.value-a.value),currency:a.currency,basis:a.basis,skewSeconds:Math.abs(dateValue(a.asOf)-dateValue(b.asOf))/1000});
 }
 return card('Futures Curve',spreads.length?'compared':'no_comparable_spread',{rows:clean,spreads,note:'Far minus near, same product, venue, currency, and price basis only. Public market snapshots are not executable spread quotes.'});
}
async function liveCurve(symbols,cfg){
 const rows=[];const end=Date.now()+(cfg.seconds||45)*1000;
 for(const raw of symbols){const sym=raw.toUpperCase().replace(/^FUTURES?:/,'');if(!/^(?:[A-Z0-9]{1,6}[FGHJKMNQUVXZ]20\d\d|[A-Z0-9]{1,10}-\d{1,2}[A-Z]{3}\d\d)$/.test(sym)){rows.push({symbol:sym});continue;}if(Date.now()>=end){rows.push({symbol:sym,outcome:'deferred'});continue;}const r=await trade('FUTURES:'+sym,{...cfg,timeoutMs:Math.max(1,Math.min(7500,end-Date.now()))});rows.push({...r,symbol:r.symbol||sym});if(r.status==='rate_limited')break;}
 return curve(rows,cfg);
}
function parseFed(html){const result=[];const years=[...String(html||'').matchAll(/(20\d\d) FOMC Meetings<\/a>/g)];for(let i=0;i<years.length;i++){
 const y=years[i][1], section=html.slice(years[i].index,years[i+1]?.index);
 for(const m of section.matchAll(/fomc-meeting__month[^>]*>[\s\S]*?<strong>(.*?)<\/strong>[\s\S]*?fomc-meeting__date[^>]*>([\s\S]*?)<\/div>/gi)){
  const months=txt(m[1]).split('/'), nums=txt(m[2]).match(/\d{1,2}/g)||[];if(nums.length!==2||months.length>2)continue;
  const start=monthDate(y,months[0].trim(),nums[0]),end=monthDate(y,months.at(-1).trim(),nums[1]);if(start&&end&&start<=end)result.push({kind:'economic',title:'FOMC scheduled meeting',date:start,endDate:end,timezone:'America/New_York',source:FED,provenance:'official_schedule'});
 }
 }return result;}
function parseBea(html,year,source=BEA){return [...String(html||'').matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].flatMap(m=>{
 const row=m[1], d=row.match(/class="release-date"[^>]*>([A-Za-z]+) (\d{1,2})<\/div>/), title=row.match(/<td\b[^>]*class="release-title[^>]*>([\s\S]*?)<\/td>/);const date=d?monthDate(year,d[1],d[2]):null;
 const time=txt(row.match(/<small[^>]*>([\s\S]*?)<\/small>/)?.[1]);return date&&title?[{kind:'economic',title:txt(title[1]),date,localTime:/^\d{1,2}:\d{2} [AP]M$/.test(time)?time:null,timezone:'America/New_York',source,provenance:'official_schedule'}]:[];
 });}
function calendarRows(inputs,official,{since,until}){
 const allowed=['economic','earnings','expiry','roll'], seen=new Set(), rows=[];let rejected=0;
 for(const r of [...official,...inputs]){const source=sourceUrl(r.source);if(!allowed.includes(r.kind)||day(r.date)===null||!source||typeof r.title!=='string'||!r.title.trim()||r.endDate&&(day(r.endDate)===null||r.endDate<r.date)){rejected++;continue;}
  if((r.endDate||r.date)<since||r.date>until)continue;const key=[r.kind,r.date,r.title.toLowerCase(),r.symbol||''].join('|');if(seen.has(key))continue;seen.add(key);
  rows.push({kind:r.kind,date:r.date,endDate:r.endDate||null,localTime:r.localTime||null,timezone:r.timezone||null,title:txt(r.title).slice(0,320),symbol:r.symbol||null,source,provenance:official.includes(r)?r.provenance:'supplied_source_not_refetched'});
 }return {rows:rows.sort((a,b)=>a.date.localeCompare(b.date)||a.title.localeCompare(b.title)),rejected};
}
async function calendar(inputs, symbols, {since,until,offline,...cfg}={}){
 const today=new Date().toISOString().slice(0,10);since??=today;until??=new Date((day(since)??0)+30*D).toISOString().slice(0,10);
 if(day(since)===null||day(until)===null||since>until||day(until)-day(since)>366*D)throw Error('provide a valid inclusive calendar window of at most 367 dates');
 const official=[],feeds=[];
 if(!offline){
  const y=Number(today.slice(0,4));const urls=[[FED,parseFed],...(since.slice(0,4)<=String(y)&&until.slice(0,4)>=String(y)?[[BEA+'/full',h=>parseBea(h,y,BEA+'/full')]]:[]),...(until.slice(0,4)>=String(y+1)?[[BEA+'/next-year',h=>parseBea(h,y+1,BEA+'/next-year')]]:[])];
  await Promise.all(urls.map(async ([source,parse])=>{const r=await request(source,cfg,'text'), rows=r.ok?parse(r.body):[];official.push(...rows);feeds.push({source,outcome:rows.length?'retrieved':r.retrievalStatus||'unavailable',count:rows.length});}));
  const deadline=Date.now()+(cfg.seconds||45)*1000;
  for(const symbol of symbols){if(Date.now()>=deadline){feeds.push({symbol,outcome:'deferred_time_budget'});continue;}const x=await trade('FUTURES:'+symbol.replace(/^FUTURES?:/i,''),{...cfg,timeoutMs:Math.max(1,Math.min(cfg.timeoutMs||7500,deadline-Date.now()))});const date=x.expiry?.slice(0,10), source=x.metadataSource||x.contractList;if(!x.continuous&&day(date)!==null&&source)official.push({kind:'expiry',date,title:`${x.symbol} expiry`,symbol:x.symbol,source,timezone:x.expiry.length>10?'UTC':null,localTime:x.expiry.length>10?x.expiry.slice(11,16):null,provenance:'published_exact_contract_metadata'});else feeds.push({source:source||x.officialSpecs||null,symbol,outcome:'expiry_unverified'});}
 }
 const result=calendarRows(inputs,official,{since,until});
 return card('Calendar',result.rows.length?'retrieved':'no_events_verified',{window:{since,until},...result,feeds,source:FED,otherSources:{laborReleases:BLS,earnings:'Issuer investor-relations calendars',rolls:'Exchange product calendar or an explicitly chosen roll rule'},note:'Earnings and rolls use your sourced input; an expiry is never silently called a roll. Official schedules can change.'});
}
function parseNyse(html){
 const s=String(html||'');const table=[...s.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)].map(m=>m[1]).find(x=>x.includes('Juneteenth')&&x.includes('Thanksgiving'));if(!table)return null;
 const trs=[...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(m=>[...m[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c=>txt(c[1])));
 const years=trs[0]?.slice(1);if(!years?.length||!years.every(y=>/^20\d\d$/.test(y)))return null;
 const holidays={},early={};for(const row of trs.slice(1))for(let i=0;i<years.length;i++){
  const date=row[i+1]?.match(/,\s+([A-Za-z]+) (\d{1,2})/);if(date){const val=monthDate(years[i],date[1],date[2]);if(val)holidays[val]=row[0];}
 }
 const text=txt(s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' '));
 for(const line of text.split(/Each market will close early at 1:00 p\.m\./i).slice(1)){
  const clause=line.split(/respectively\.|\d{4}\. |NYSE American/i)[0];
  // Include the first year even when the sentence ends with that single date.
  const fragment=clause===line?line.slice(0,275):clause+(line.slice(clause.length).match(/^\d{4}/)?.[0]||'');
  for(const stamp of fragment.matchAll(/([A-Za-z]+) (\d{1,2}), (20\d\d)/g)){const d=monthDate(stamp[3],stamp[1],stamp[2]);if(d)early[d]='13:00';}
 }
 return Object.keys(holidays).length>=8*years.length&&Object.keys(early).length?{years,holidays,early}:null;
}
function localClock(at,zone){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(at);const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return {date:`${p.year}-${p.month}-${p.day}`,time:`${p.hour}:${p.minute}`,weekday:p.weekday};}
async function session(venue,{at=new Date().toISOString(),asOf,scheduleRows=[],scheduleHtml,...cfg}={}){
 const moment=dateValue(at);if(moment===null||at.length===10)throw Error('use --at as an ISO timestamp with a timezone');
 const timestamp=dateValue(asOf), quoteAgeSeconds=timestamp===null||asOf.length===10?null:(moment-timestamp)/1000;
 const base={symbol:venue,at,quoteAsOf:asOf||null,quoteAgeSeconds,quoteAgeStatus:quoteAgeSeconds===null?'unknown':quoteAgeSeconds<0?'future_timestamp':quoteAgeSeconds>(cfg.maxAge??900)?'stale_by_age':'within_age_threshold'};
 if(venue==='CRYPTO')return card('Sessions','scheduled_open',{...base,note:'Spot crypto is normally 24/7. This does not check exchange outages, maintenance or data-feed freshness.'});
 if(venue==='CME'){
  const matching=scheduleRows.filter(r=>sourceUrl(r.source)&&dateValue(r.open)!==null&&dateValue(r.close)!==null&&r.open.length>10&&r.close.length>10&&dateValue(r.open)<dateValue(r.close));
  const hit=matching.find(r=>moment>=dateValue(r.open)&&moment<dateValue(r.close));
  return card('Sessions',hit?'inside_supplied_product_session':'schedule_unverified',{...base,source:hit?.source||CME,session:hit||null,note:'CME holiday and maintenance hours vary by product. No generic weekday-hours assumption; supply an exact open/close interval from the product schedule.'});
 }
 if(venue!=='NYSE')throw Error('use NYSE, CME, or CRYPTO');
 const local=localClock(moment,'America/New_York');const r=scheduleHtml?null:await request(NYSE,cfg,'text'), parsed=parseNyse(scheduleHtml||(r?.ok?r.body:''));
 if(!parsed?.years.includes(local.date.slice(0,4)))return card('Sessions','schedule_unverified',{...base,source:NYSE,local,note:'Official NYSE holiday calendar unavailable for this year; regular hours alone do not establish an open session.'});
 const holiday=parsed.holidays[local.date]||null, earlyClose=parsed.early[local.date]||null, weekend=['Sat','Sun'].includes(local.weekday), close=earlyClose||'16:00';
 const status=weekend||holiday?'scheduled_closed':local.time<'09:30'||local.time>=close?'outside_core_session':'scheduled_open';
 return card('Sessions',status,{...base,source:NYSE,local,holiday,earlyClose,provenance:scheduleHtml?'supplied_nyse_html_not_refetched':'official_nyse_page',coreOpen:'09:30',coreClose:close,note:'NYSE core equities session in Eastern time, not after-hours, market halts or quote-feed health. An old close is not a fresh quote.'});
}
function costs(r){
 const entry=numeric(r.entry,undefined,-1e9,1e9),exit=numeric(r.exit,entry,-1e9,1e9),quantity=numeric(r.quantity,1,Number.MIN_VALUE,1e9),multiplier=numeric(r.multiplier,1,Number.MIN_VALUE,1e7);
 const fee=numeric(r.feePerUnitPerSide,0,0,1e9),fixedFee=numeric(r.fixedPerSide,0,0,1e9),commissionBps=numeric(r.commissionBps,0,0,10000),slippageBps=numeric(r.slippageBps,0,0,10000),spread=numeric(r.spread,0,0,1e9),overnight=numeric(r.carryCost,0,0,1e12);
 const side=r.side||'long';if(!['long','short'].includes(side))throw Error('side must be long or short');
 const units=quantity*multiplier, notionals=units*(Math.abs(entry)+Math.abs(exit));
 const breakdown={commission:fixed(2*(fee*quantity+fixedFee)+notionals*commissionBps/10000),spread:fixed(units*spread),slippage:fixed(notionals*slippageBps/10000),carry:overnight};
 const value=fixed(Object.values(breakdown).reduce((a,b)=>a+b,0)), gross=fixed((exit-entry)*units*(side==='long'?1:-1));
 return card('Costs','estimate',{symbol:r.symbol||'Round trip',currency:r.currency||null,value,side,quantity,multiplier,gross,net:fixed(gross-value),breakdown,rows:Object.entries(breakdown).map(([component,cost])=>({component,cost})),note:'Hypothetical, same-currency midpoint inputs. Spread is the full quoted width, charged half per leg. Avoid double counting spread when using execution prices. Excludes taxes or fees not supplied.'});
}
module.exports={quoteCheck,liveCheck,curve,liveCurve,calendar,parseFed,parseBea,calendarRows,parseNyse,session,costs};
