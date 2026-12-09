#!/usr/bin/env node
'use strict';
const fs = require('node:fs/promises');
const { existsSync } = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { catalog } = require('./sources');
const root=path.resolve(__dirname,'../.people-research');
function publicInput(raw) {
  try {
    const u=new URL(raw);
    if(u.protocol!=='https:'||u.port||u.username||u.password||[...u.searchParams.keys()].some(k=>/token|secret|password|signature|^sig$|session|auth|api.?key/i.test(k)))return null;
    const host=u.hostname.toLowerCase();
    const rows=Object.entries(catalog).filter(([,s])=>s.domains.some(d=>host===d||host.endsWith('.'+d))).sort((a,b)=>Math.max(...b[1].domains.map(d=>d.length))-Math.max(...a[1].domains.map(d=>d.length)));
    const source=rows[0]?.[0];
    if(!source||source==='telegram'&&!/^\/s\/[A-Za-z0-9_]+(?:\/\d+)?\/?$/.test(u.pathname))return null;
    if(/\/(login|signin|sign-in|signup|accounts\/login|checkpoint|challenge|oauth|private)(\/|$)/i.test(u.pathname))return null;
    u.hash='';return {source,url:u.href};
  } catch { return null; }
}
const selectors={ reddit:'shreddit-post, [data-testid="post-container"]', x:'article [data-testid="tweetText"]', instagram:'article', facebook:'[role="article"]', linkedin:'article, .feed-shared-update-v2__description', threads:'article, [role="article"]', telegram:'.tgme_widget_message_text', github:'.markdown-body', hackernews:'.fatitem, .comment-tree', youtube:'#description-inline-expander', tiktok:'[data-e2e="browse-video-desc"], [data-e2e="video-desc"]', bluesky:'[data-testid="postText"]', pinterest:'[data-test-id="pin-title"]' };
function browserBinary() {
  return [process.env.PEOPLE_RESEARCH_BROWSER, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser',process.env.PROGRAMFILES&&path.join(process.env.PROGRAMFILES,'Google','Chrome','Application','chrome.exe')].find(f=>f&&existsSync(f));
}
async function inspectRows(urls) {
  process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(root,'browsers');
  const { chromium }=require(path.join(root,'browser/node_modules/playwright-core'));
  const executablePath=browserBinary();
  const browser=await chromium.launch({ ...(executablePath?{executablePath}:{}), headless:true, timeout:20000 });
  const limited=new Set(), rows=[];
  try {
    for(const raw of urls) {
      const item=publicInput(raw);
      if(!item){ rows.push({status:'rejected',note:'Use a clean, public catalog URL. Use your host browser for public sites outside the catalog.'});continue; }
      if(limited.has(item.source)){ rows.push({...item,status:'deferred'});continue; }
      // New ephemeral cookie jar for each URL. No sign-in, storage state or user profile.
      const ctx=await browser.newContext({ locale:'en-US',serviceWorkers:'block',acceptDownloads:false });
      try {
        const page=await ctx.newPage();
        await page.route('**/*', route=>{
          const req=route.request(), u=new URL(req.url());
          if(u.protocol!=='https:'||u.port||u.username||u.password||!u.hostname.includes('.')||/^(?:\d+\.){3}\d+$|\.(?:local|localhost|internal|test)$/i.test(u.hostname)||['media','font'].includes(req.resourceType()))return route.abort();
          if(req.isNavigationRequest()&&req.frame()===page.mainFrame()&&!publicInput(req.url()))return route.abort();
          return route.continue();
        });
        const resp=await page.goto(item.url,{waitUntil:'domcontentloaded',timeout:16000});
        const http=resp?.status();
        if(http===429)limited.add(item.source);
        if(http>=400){rows.push({...item,http,status:http===429?'rate_limited':[401,403].includes(http)?'blocked':'unavailable'});continue;}
        const sel=selectors[item.source]||'article';
        if (selectors[item.source]) await page.locator(sel).first().waitFor({state:'visible',timeout:2500}).catch(()=>{});
        const current=publicInput(page.url());
        if(!current||current.source!==item.source){rows.push({...item,status:'redirect_unverified',http});continue;}
        const data=await page.evaluate(({sel})=>{
          const visible=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility==='visible';
          const text=e=>(e?.innerText||'').trim();
          const blocks=[...document.querySelectorAll(sel)].filter(visible).map(text).filter(x=>x.length>=3);
          const header=text(document.querySelector('h1'));
          const gateText=document.title+' '+text(document.body).slice(0,1000);
          const challenge=/verify (?:that )?you are human|verify you(?:'re| are) not a robot|access denied|checking your browser|captcha challenge|security verification/i.test(gateText);
          const links=[...document.querySelectorAll('main a[href],[role="main"] a[href],article a[href]')].filter(visible).slice(0,100).map(a=>({url:a.href,label:text(a).slice(0,180)})).filter(a=>a.label);
          return { title:document.title.slice(0,250), heading:header.slice(0,250), blocks:[...new Set(blocks)].slice(0,6).map(x=>x.slice(0,2500)),links,challenge,visibleLogin:/log\s*in|sign\s*in|sign\s*up/i.test(gateText) };
        },{sel});
        const links = [...new Map(data.links.map(l=>[l.url,l])).values()].filter(l=>publicInput(l.url)?.source===item.source).slice(0,20);
        if(data.challenge)limited.add(item.source);
        const status=data.challenge?'blocked':data.blocks.length?'visible_text_candidates':links.length?'links_only':data.visibleLogin?'possible_login_gate':'no_verifiable_content';
        rows.push({...item,finalUrl:current.url,http,status,title:data.title,heading:data.heading, ...(data.challenge?{}:{texts:data.blocks,links}),note:'Inspect each originating post and match identity before citing. Visible UI text is not a video transcript or proof of complete comments.'});
      } catch { rows.push({...item,status:'navigation_unavailable',note:'Try a verified primary link through the host browser or index; do not bypass gates.'}); }
      finally { await ctx.close(); }
    }
  } finally { await browser.close(); }
  return rows;
}
async function main() {
  const {values}=parseArgs({options:{url:{type:'string',multiple:true},file:{type:'string'}}});
  const urls=[...(values.url||[])];
  if(values.file){const st=await fs.stat(values.file);if(!st.isFile()||st.size>40000)throw Error('plain URL file up to 40 KB required');urls.push(...(await fs.readFile(values.file,'utf8')).split(/\r?\n/).map(l=>l.trim()).filter(Boolean));}
  if(!urls.length||urls.length>12) throw Error('provide one to twelve URLs with --url or --file');
  console.log(JSON.stringify(await inspectRows([...new Set(urls)]),null,2));
}
module.exports={publicInput,browserBinary};
if(require.main===module)main().catch(e=>{console.error(e.code==='MODULE_NOT_FOUND'?'Optional browser runner not installed; run sh scripts/setup.sh --browser or use host browser.':e.message);process.exitCode=1;});
