'use strict';
const { request } = require('./extra-adapters');
const show = (status,extra={}) => ({status,evidenceKind:'market_data_not_sentiment',...extra});
async function quote(raw, cfg={}) {
  const m=String(raw).toUpperCase().match(/^(STOCK|ETF|CRYPTO):([A-Z0-9^][A-Z0-9.^-]{0,11})$/);
  if(!m)return show('rejected',{error:'use STOCK:AAPL, ETF:SPY, or CRYPTO:BTC'});
  const [,type,symbol]=m;
  if(type==='CRYPTO') {
    if(!/^[A-Z0-9]{2,10}$/.test(symbol))return show('rejected',{error:'invalid_crypto_symbol'});
    const url=`https://api.coinbase.com/v2/prices/${symbol}-USD/spot`, r=await request(url,cfg);
    const value=Number(r.data?.data?.amount);
    return r.ok && Number.isFinite(value) && value>0 && r.data?.data?.base===symbol ? show('retrieved',{type,symbol,value,currency:'USD',source:url,asOf:new Date().toISOString(),timestampBasis:'observed_at',note:'Coinbase spot estimate; not an executable quote.'}) : show(r.retrievalStatus||'unavailable',{type,symbol,source:url,error:r.error||'invalid_quote',fallback:`https://www.coingecko.com/en/search?query=${symbol}`});
  }
  const code=encodeURIComponent(symbol);
  const url=`https://query1.finance.yahoo.com/v8/finance/chart/${code}?interval=1d&range=5d`, r=await request(url,cfg);
  const meta=r.data?.chart?.result?.[0]?.meta;
  if(r.ok&&meta?.symbol?.toUpperCase()===symbol&&Number.isFinite(meta.regularMarketPrice))return show('retrieved',{type,symbol,value:meta.regularMarketPrice,currency:meta.currency,source:url,asOf:meta.regularMarketTime?new Date(meta.regularMarketTime*1000).toISOString():null,timestampBasis:'exchange_reported',note:'Last reported regular-market price; may be delayed.'});
  if(!/^[A-Z]{1,6}$/.test(symbol)||r.status===429)return show(r.retrievalStatus||'unavailable',{type,symbol,error:r.error||'invalid_quote',fallback:`https://finance.yahoo.com/quote/${code}/`});
  const fallback=`https://stooq.com/q/l/?s=${symbol.toLowerCase()}.us&f=sd2t2ohlcv&h&e=csv`, st=await request(fallback,cfg,'text');
  const lines=st.body?.trim().split(/\r?\n/)||[], header=lines[0]?.split(',')||[], fields=lines[1]?.split(',')||[];
  const close=Number(fields[header.indexOf('Close')]), date=fields[header.indexOf('Date')];
  return st.ok&&fields[0]?.toUpperCase()===symbol+'.US'&&Number.isFinite(close)&&close>0&&/^\d{4}-\d\d-\d\d$/.test(date||'') ? show('retrieved',{type,symbol,value:close,currency:'USD',source:fallback,asOf:date,timestampBasis:'provider_close_date',note:'Stooq US close; not a live quote.'}) : show(st.retrievalStatus||'unavailable',{type,symbol,error:st.error||'invalid_quote',fallback:`https://finance.yahoo.com/quote/${code}/`});
}
module.exports={quote};
