'use strict';
const {request}=require('./extra-adapters');
const {quote}=require('./markets');
const TV='https://www.tradingview.com/symbols/';
const DER='https://www.deribit.com/api/v2/public/';
const enc=encodeURIComponent;
const row=(tab,status,fields={})=>({tab,status,evidenceKind:'market_data_not_sentiment',...fields});
const unavailable=(tab,r,extra={})=>row(tab,r?.status===429?'rate_limited':'unavailable',{error:r?.error||'verified_data_not_returned',...extra});
const iso=n=>Number.isFinite(n)&&Math.abs(n)<8.64e15?new Date(n).toISOString():null;
const num=x=>typeof x==='number'?Number.isFinite(x)?x:null:typeof x==='string'&&x.trim()&&Number.isFinite(Number(x))?Number(x):null;
const ROOTS={
 ES:['CME_MINI','equities/sp/e-mini-sandp500',.25,50], MES:['CME_MINI','equities/sp/micro-e-mini-sandp-500',.25,5], NQ:['CME_MINI','equities/nasdaq/e-mini-nasdaq-100',.25,20], MNQ:['CME_MINI','equities/nasdaq/micro-e-mini-nasdaq-100',.25,2],
 CL:['NYMEX','energy/crude-oil/light-sweet-crude',.01,1000], GC:['COMEX','metals/precious/gold',.1,100], SI:['COMEX','metals/precious/silver',.005,5000], NG:['NYMEX','energy/natural-gas/natural-gas',.001,10000], ZN:['CBOT','interest-rates/us-treasury/10-year-us-treasury-note'], ZC:['CBOT','agriculture/grains/corn'], ZW:['CBOT','agriculture/grains/wheat'], ZS:['CBOT','agriculture/oilseeds/soybean'], '6E':['CME','fx/g10/euro-fx'], BTC:['CME','cryptocurrencies/bitcoin/bitcoin'], YM:['CBOT_MINI','equities/dow-jones/e-mini-dow']
};
const MONTHS='FGHJKMNQUVXZ';
function futuresId(raw){
 const s=String(raw??'').toUpperCase().replace(/^\//,'');
 if(/^ES=F$|^NQ=F$|^CL=F$|^GC=F$/.test(s))return futuresId(s.slice(0,-2)+'1!');
 const exact=s.match(/^([A-Z0-9]{1,6})([FGHJKMNQUVXZ])(20\d\d)$/), cont=s.match(/^([A-Z0-9]{1,6})([12])!$/);
 const root=exact?.[1]||cont?.[1]||(Object.hasOwn(ROOTS,s)?s:null);
 if(!root||!Object.hasOwn(ROOTS,root))return null;
 return {root,symbol:exact||cont?s:root+'1!',continuous:!exact,month:exact?MONTHS.indexOf(exact[2])+1:null,year:exact?Number(exact[3]):null};
}
function futuresSource(p){const [exchange,slug,tick,contractMultiplier]=ROOTS[p.root];return {venue:exchange,url:TV+exchange+'-'+p.symbol+'/',list:TV+exchange+'-'+p.root+'1!/contracts/',official:`https://www.cmegroup.com/markets/${slug}.contractSpecs.html`,tick,contractMultiplier};}
function ldObjects(html){return [...String(html||'').matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].flatMap(m=>{try{const j=JSON.parse(m[1]);return Array.isArray(j)?j:[j];}catch{return [];}});}
function tvListing(html,symbol,venue){
 const key=`"fullname":"${venue}:${symbol}"`;
 const candidates=[...String(html||'').matchAll(/\{[^{}]{0,1200}"fullname"\s*:\s*"[A-Z0-9_]+:[A-Z0-9!]+"[^{}]{0,1400}\}/g)];
 for(const m of candidates){if(!m[0].includes(key))continue;try{const x=JSON.parse(m[0]);if(x.short_name!==symbol)continue;const e=x.expiration;return {symbol,exchange:x.exchange_for_display||venue,expiry:/^\d{8}$/.test(e||'')?e.replace(/(\d{4})(\d{2})(\d{2})/,'$1-$2-$3'):null,description:x.contract_description||null};}catch{}}
 return null;
}
function tvPrice(html, symbol, clock=Date.now()){
 const items=ldObjects(html);const dataset=items.find(x=>x['@type']==='Dataset'&&x.name?.split(' ')[0]===symbol);
 const product=items.find(x=>x['@type']==='FinancialProduct' && x.tickerSymbol===symbol) || (dataset?items.find(x=>x['@type']==='FinancialProduct'):null);
 if(!product||!dataset && product.tickerSymbol!==symbol)return null;
 const p=num(product.offers?.price);if(p===null||!product.offers?.priceCurrency)return null;
 const validUntil=product.offers?.priceValidUntil||null, parsed=Date.parse(validUntil||'');
 return {value:p,currency:product.offers.priceCurrency,asOf:null,validUntil,timestampBasis:'provider_offer_validity_not_trade_time',freshness:Number.isFinite(parsed)&&parsed<clock?'expired_snapshot':'not_verified',note:'Public page snapshot. The provider did not supply a last-trade timestamp here; do not treat as a live quote.'};
}
async function future(raw,cfg={}){
 if(/^[A-Z0-9]+-\d{1,2}[A-Z]{3}\d{2}$/i.test(raw||'')) return derivatives(raw,'Futures',cfg);
 const p=futuresId(raw);if(!p)return row('Futures','needs_resolution',{error:'Use ES1!, ESH2027, or a listed crypto future such as BTC-25DEC26.',recovery:'Resolve the exact contract through the originating exchange and confirm month/year before quoting.'});
 const s=futuresSource(p);
 const quoteUrl=p.continuous?s.url:s.list.replace(/contracts\/$/,'')+'?contract='+enc(p.symbol);
 const [page,list]=await Promise.all([request(quoteUrl,cfg,'text'),p.continuous?Promise.resolve(null):request(s.list,cfg,'text')]);
 const listing=tvListing(list?.body,p.symbol,s.venue)||tvListing(page.body,p.symbol,s.venue);
 const price=tvPrice(page.body,p.symbol);
 return row('Futures',price&&price.freshness!=='expired_snapshot'?'retrieved':price?'stale_snapshot':listing?'contract_verified_quote_unavailable':page.status===429?'rate_limited':'unavailable',{
  ...p,exchange:listing?.exchange||s.venue,expiry:listing?.expiry||null,source:quoteUrl,contractList:s.list,officialSpecs:s.official,...price, providerAccess:page.retrievalStatus||null,
  contractKind:p.continuous?'continuous_not_tradeable':'specific_expiry',rollMethod:p.continuous?'provider continuous series; adjustment/roll schedule not verified':null,
  ...(s.tick?{referenceTickSize:s.tick,referenceMultiplier:s.contractMultiplier,referenceTickValue:s.tick*s.contractMultiplier}:{}),
  note:price?.note||'No verified price in public response. Use public exchange delayed quotes/settlements with timestamp or report unavailable. Never substitute a continuous price or ETF for this contract.',
  marginStatus:'Verify the exchange and broker margin schedules; posted margin can change and is not inferred.'});
}
async function derivatives(raw,tab,cfg){
 const symbol=String(raw).toUpperCase();if(!/^[A-Z0-9]+-(PERPETUAL|\d{1,2}[A-Z]{3}\d{2})$/.test(symbol))return row(tab,'rejected',{error:'listed_derivative_symbol_required'});
 const url=DER+'ticker?instrument_name='+enc(symbol), instrument=DER+'get_instrument?instrument_name='+enc(symbol);
 const [r,m]=await Promise.all([request(url,cfg),request(instrument,cfg)]); const x=r.data?.result, rawMeta=m.data?.result, meta=rawMeta?.instrument_name===symbol?rawMeta:null;
 if(!r.ok||x?.instrument_name!==symbol||num(x.last_price)===null||!iso(x.timestamp))return unavailable(tab,r,{symbol,source:url,fallback:instrument});
 return row(tab,'retrieved',{symbol,venue:'Deribit',value:x.last_price,asOf:iso(x.timestamp),timestampBasis:'venue_timestamp',expiry:meta?.settlement_period==='perpetual'?null:iso(meta?.expiration_timestamp),bid:x.best_bid_price,ask:x.best_ask_price,mark:x.mark_price,index:x.index_price,openInterest:x.open_interest,volume24h:x.stats?.volume,funding8h:x.funding_8h,currentFunding:x.current_funding,currency:meta?.quote_currency||null,settlementCurrency:meta?.settlement_currency||null,tickSize:meta?.tick_size,contractSize:meta?.contract_size,source:url,metadataSource:instrument,note:'Venue-specific derivative; funding fields and open-interest units follow the venue. Not spot or an executable quote.'});
}
async function options(raw,cfg){
 const symbol=String(raw).toUpperCase(), limit=cfg.limit||15;
 if(['BTC','ETH'].includes(symbol)){
  const summaries=DER+'get_book_summary_by_currency?currency='+symbol+'&kind=option', instruments=DER+'get_instruments?currency='+symbol+'&kind=option&expired=false';
  const [r,i]=await Promise.all([request(summaries,cfg),request(instruments,cfg)]);
  if(!Array.isArray(r.data?.result)||!Array.isArray(i.data?.result))return unavailable('Options',r,{symbol,source:summaries,fallback:instruments});
  const byId=new Map(i.data.result.map(x=>[x.instrument_name,x]));
  const rows=r.data.result.flatMap(x=>{const m=byId.get(x.instrument_name);return m?[{symbol:x.instrument_name,expiry:iso(m.expiration_timestamp),strike:m.strike,side:m.option_type,bid:x.bid_price,ask:x.ask_price,last:x.last,volume:x.volume,openInterest:x.open_interest,observedAt:iso(x.creation_timestamp),quoteCurrency:m.quote_currency}]:[];}).filter(x=>!cfg.expiry||x.expiry?.startsWith(cfg.expiry)).sort((a,b)=>a.expiry.localeCompare(b.expiry)||b.openInterest-a.openInterest);
  return row('Options',rows.length?'retrieved':'no_results',{symbol,venue:'Deribit',source:summaries,metadataSource:instruments,total:rows.length,rows:rows.slice(0,limit),note:'Venue snapshot, not executable. Quote currency is per instrument.'});
 }
 if(!/^[A-Z][A-Z0-9.-]{0,10}$/.test(symbol)) return row('Options','rejected');
 const date=cfg.expiry?Date.parse(cfg.expiry):null, url='https://query1.finance.yahoo.com/v7/finance/options/'+enc(symbol)+(date?'?date='+Math.floor(date/1000):'');
 const r=await request(url,cfg), x=r.data?.optionChain?.result?.[0], chain=x?.options?.[0];
 if(x?.underlyingSymbol!==symbol||!chain)return unavailable('Options',r,{symbol,source:url,fallback:'https://www.cboe.com/delayed_quotes/'+symbol.toLowerCase()+'/quote_table',note:'Public options chain is unavailable from this route. Read an authorized public delayed quote table; do not invent bid/ask or open interest.'});
 const rows=[...(chain.calls||[]).map(x=>({...x,side:'call'})),...(chain.puts||[]).map(x=>({...x,side:'put'}))].slice(0,limit).map(x=>({symbol:x.contractSymbol,side:x.side,strike:x.strike,bid:x.bid,ask:x.ask,last:x.lastPrice,lastTradeAt:iso(x.lastTradeDate*1000),expiry:iso(x.expiration*1000),volume:x.volume,openInterest:x.openInterest}));
 return row('Options',rows.length?'retrieved':'no_results',{symbol,source:url,rows,note:'Last trade time is not necessarily bid/ask observation time. Delayed data.'});
}
async function history(raw,cfg){
 const p=futuresId(raw); if(p?.symbol.endsWith('2!'))return row('History','unavailable',{symbol:p.symbol,source:futuresSource(p).url,note:'The front-month series is not the second continuous series.'});const symbol=p?.continuous?p.root+'=F':String(raw).toUpperCase();
 if(p&&!p.continuous)return row('History','unavailable',{symbol:p.symbol,source:futuresSource(p).url, note:'Exact-contract history cannot be replaced by a rolling series; supply timestamped contract data.'});
 if(!/^[A-Z0-9^.-]{1,12}(?:=F)?$/.test(symbol))return row('History','rejected');
 const url='https://query1.finance.yahoo.com/v8/finance/chart/'+enc(symbol)+'?interval=1d&range=3mo';
 const r=await request(url,cfg), x=r.data?.chart?.result?.[0], y=x?.indicators?.quote?.[0];
 if(x?.meta?.symbol!==symbol||!Array.isArray(x.timestamp)||!Array.isArray(y?.close))return unavailable('History',r,{symbol,source:url,fallback:p?futuresSource(p).url:'https://finance.yahoo.com/quote/'+enc(symbol)+'/history',note:'Public chart data unavailable. Do not fabricate or backfill it with a different product.'});
 return row('History','retrieved',{symbol,source:url,seriesKind:p?'provider_rolled_not_tradeable':'daily_price_bars',rollMethod:p?'unknown; never assume back-adjusted or infer roll dates from gaps':null,rows:x.timestamp.map((t,i)=>({asOf:iso(t*1000),close:y.close[i],volume:y.volume?.[i]})).filter(x=>Number.isFinite(x.close))});
}
async function forex(raw,cfg){
 const m=String(raw).toUpperCase().match(/^([A-Z]{3})[/-]([A-Z]{3})$/);if(!m||m[1]===m[2])return row('FX','rejected',{error:'use EUR/USD'});
 const url=`https://api.frankfurter.dev/v1/latest?base=${m[1]}&symbols=${m[2]}`,r=await request(url,cfg), value=r.data?.rates?.[m[2]];
 return r.data?.base===m[1]&&num(value)!==null?row('FX','retrieved',{symbol:m[1]+'/'+m[2],value,currency:m[2],asOf:r.data.date,source:url,note:'Daily reference rate, not an executable FX quote.'}):unavailable('FX',r,{source:url});
}
async function rates(raw,cfg){
 const symbol=String(raw).toUpperCase(); if(!['DGS2','DGS10','DGS30','FEDFUNDS','SOFR','T10YIE'].includes(symbol))return row('Rates','rejected',{error:'supported FRED series: DGS2, DGS10, DGS30, FEDFUNDS, SOFR, T10YIE'});
 const url='https://fred.stlouisfed.org/graph/fredgraph.csv?id='+symbol,r=await request(url,cfg,'text');
 const lines=r.body?.trim().split(/\r?\n/)||[], x=lines.slice(1).reverse().map(s=>s.split(',')).find(x=>/^\d{4}-\d\d-\d\d$/.test(x[0])&&num(x[1])!==null);
 return r.ok&&x&&lines[0]?.split(',')[1]===symbol?row('Rates','retrieved',{symbol,value:num(x[1]),unit:'percent',asOf:x[0],source:url,note:'Reference rate or yield, not a bond price.'}):unavailable('Rates',r,{symbol,source:url});
}
const ISSUERS={SPY:['https://www.ssga.com/us/en/intermediary/etfs/state-street-spdr-sp-500-etf-trust-spy',.0945],IVV:['https://www.ishares.com/us/products/239726/ishares-core-s-p-500-etf',.03],VOO:['https://investor.vanguard.com/investment-products/etfs/profile/voo',.03],QQQ:['https://www.invesco.com/qqq-etf/en/home.html']};
function csvLine(line){return [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(m=>(m[1]??m[2]).replace(/""/g,'"'));}
function holdingsCsv(text,limit=15){
 const lines=String(text||'').replace(/^\uFEFF/,'').split(/\r?\n/);const i=lines.findIndex(s=>/^﻿?"?Ticker"?,"?Name"?,/.test(s));if(i<0)return null;
 const head=csvLine(lines[i]), t=head.indexOf('Ticker'), n=head.indexOf('Name'), w=head.findIndex(x=>/^Market Weight$|^Weight/.test(x));if(w<0)return null;
 return {asOf:csvLine(lines.find(x=>/^"?Fund Holdings as of"?,/i.test(x))||'')[1]||null,rows:lines.slice(i+1).map(csvLine).filter(x=>x[t]&&x[n]&&num(x[w])!==null).slice(0,limit).map(x=>({ticker:x[t],name:x[n],weightPct:num(x[w])}))};
}
async function holdings(raw,cfg){const s=String(raw).toUpperCase(), x=Object.hasOwn(ISSUERS,s)?ISSUERS[s]:null;if(!x)return row('ETF Holdings','needs_resolution',{symbol:s,note:'Locate the issuer’s holdings CSV and expense ratio; never infer holdings from fund name.'});
 if(s==='IVV'){
  const source=x[0]+'/latest-holdings.csv', r=await request(source,cfg,'text'), y=holdingsCsv(r.body,cfg.limit);
  if(y?.rows.length)return row('ETF Holdings','retrieved',{symbol:s,issuer:x[0],source,referenceExpensePct:x[1],...y,note:'Issuer holdings snapshot. Verify fee against current prospectus.'});
 }
 return row('ETF Holdings','issuer_route',{symbol:s,source:x[0],...(s==='SPY'?{fallback:'https://www.ssga.com/library-content/products/fund-data/etfs/us/holdings-daily-us-en-spy.xlsx'}:{}),referenceExpensePct:x[1],note:'Use issuer disclosure and current prospectus. No verified machine-readable holdings returned.'});
}
async function filings(raw,cfg){
 const s=String(raw).toUpperCase();if(!/^([A-Z][A-Z.]{0,7}|\d{1,10})$/.test(s))return row('Filings','rejected');
 const map={AAPL:'320193',MSFT:'789019',NVDA:'1045810',TSLA:'1318605',AMZN:'1018724',GOOGL:'1652044',SPY:'884394'};
 const cik=/^\d+$/.test(s)?s:map[s];const browse='https://www.sec.gov/edgar/search/#/q='+enc(s);
 if(!cik)return row('Filings','needs_resolution',{symbol:s,source:browse,note:'Resolve and verify the company’s CIK in EDGAR. Use issuer investor-relations pages for earnings calls.'});
 const url='https://data.sec.gov/submissions/CIK'+cik.padStart(10,'0')+'.json',r=await request(url,cfg), x=r.data?.filings?.recent;
 if(String(r.data?.cik).replace(/^0+/,'')!==String(cik).replace(/^0+/,'')||!Array.isArray(x?.form))return unavailable('Filings',r,{symbol:s,source:url,fallback:browse,note:'Browse EDGAR and issuer investor relations for public filings and earnings transcripts.'});
 const rows=x.form.flatMap((form,i)=>{const accession=x.accessionNumber[i],doc=x.primaryDocument[i];return /^10-[KQ]$|^8-K$|^20-F$/.test(form)&&/^\d{10}-\d\d-\d{6}$/.test(accession)&&/^[A-Za-z0-9._-]+$/.test(doc)?[{form,date:x.filingDate[i],url:`https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replace(/-/g,'')}/${doc}`}]:[];}).slice(0,cfg.limit||15);
 return row('Filings',rows.length?'retrieved':'no_results',{symbol:s,source:url,rows});
}
const TABS=['Overview','Stocks','Indexes','ETFs','Futures','History','Options','Crypto','Perpetuals','FX','Rates','ETF Holdings','Filings','Quote Checks','Futures Curve','Calendar','Sessions','Costs','Evidence','Coverage'];
async function trade(input,cfg={}){
 const [type,...rest]=String(input).split(':');const value=rest.join(':').toUpperCase();
 if(!value||value.length>35)return row('Overview','rejected',{error:'typed_symbol_required'});
 switch(type.toUpperCase()){
  case 'FUTURE':case 'FUTURES':return future(value,cfg);
  case 'HISTORY':return history(value,cfg);
  case 'OPTIONS':case 'OPTION':return options(value,cfg);
  case 'PERP':return derivatives(value.includes('-')?value:value+'-PERPETUAL','Perpetuals',cfg);
  case 'FX':case 'FOREX':return forex(value,cfg);
  case 'RATE':case 'RATES':return rates(value,cfg);
  case 'HOLDINGS':return holdings(value,cfg);
  case 'FILING':case 'FILINGS':return filings(value,cfg);
  case 'INDEX':return {...await quote('STOCK:'+value,cfg),tab:'Indexes',instrumentLabel:'index_reference; not a listed share'};
  case 'STOCK':case 'ETF':case 'CRYPTO':return {...await quote(type+':'+value,cfg),tab:{STOCK:'Stocks',ETF:'ETFs',CRYPTO:'Crypto'}[type.toUpperCase()]};
  default:return row('Overview','needs_resolution',{input,error:'unsupported_asset_type',recovery:'Identify the instrument and exchange, then read an official exchange, issuer, or public reference source. Report symbol, currency, timestamp and delays, or identify the missing field.'});
 }
}
module.exports={trade,TABS,futuresId,tvListing,tvPrice,ldObjects,holdingsCsv,csvLine};
