'use strict';
const path=require('node:path');
const os=require('node:os');
const fs=require('node:fs/promises');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {hash,atomic}=require('./research-kit');
const exec=promisify(execFile), ROOT=path.resolve(__dirname,'..');
const canonical='https://github.com/muj3b/people-research.git';
async function pinnedRevision(root=ROOT){
 try{
  const pin=path.join(root,'UPSTREAM_COMMIT'), st=await fs.lstat(pin);
  if(!st.isFile()||st.size>128)return null;
  const value=(await fs.readFile(pin,'utf8')).trim();
  return /^[0-9a-f]{40}$/.test(value)?value:null;
 }catch{return null;}
}
async function revision(root=ROOT){
 const pinned=await pinnedRevision(root);if(pinned)return pinned;
 try{
  await fs.lstat(path.join(root,'.git'));
  const result=(await exec('git',['-C',root,'rev-parse','HEAD'],{timeout:4000})).stdout.trim();
  return /^[0-9a-f]{40}$/.test(result)?result:null;
 }catch{return null;}
}
async function update(apply=false){
 const git=async (...args)=>(await exec('git',['-C',ROOT,...args],{timeout:20000,env:{...process.env,GIT_TERMINAL_PROMPT:'0'}})).stdout.trim();
 const next=['Use the latest public main ZIP in a separate workspace if none is writable.','Run sh scripts/setup.sh --check; install only missing optional tools.','Try a public native browser, indexed primary link, original issuer/exchange, or another verified keyless provider.','Run one representative sample and keep an access/attempt log. Never retry a gate or fabricate results.'];
 const currentPin=await pinnedRevision();
 const checkLatest=async ()=>(await git('ls-remote',canonical,'refs/heads/main')).split(/\s/)[0];
 if(currentPin){
  try{
   const latest=await checkLatest();
   if(/^[0-9a-f]{40}$/.test(latest)){
    const status=currentPin===latest?'current':apply?'manual_update_only':'update_available';
    return {status,current:currentPin,latest,installation:'pinned_bundle',next:['Update this bundle through the host installation workflow; do not overwrite its custom skill instructions.',...next]};
   }
  }catch{}
  return {status:'update_unavailable',current:currentPin,installation:'pinned_bundle',next};
 }
 try{
  await fs.lstat(path.join(ROOT,'.git'));
  const remote=await git('remote','get-url','origin');
  const current=await git('rev-parse','HEAD'), selected=await git('branch','--show-current');
  if(!['https://github.com/muj3b/people-research','https://github.com/muj3b/people-research.git'].includes(remote))return {status:'manual_update_only',current,next};
  const latest=await checkLatest();
  if(!/^[0-9a-f]{40}$/.test(latest))return {status:'update_unavailable',current,next};
  if(current===latest)return {status:'current',current,next};
  if(!apply)return {status:'update_available',current,latest,next};
  if(selected!=='main'||await git('status','--porcelain'))return {status:'kept_local_changes',current,latest,next};
  await git('fetch','--no-tags',canonical,'refs/heads/main');
  const fetched=await git('rev-parse','FETCH_HEAD');
  if(fetched!==latest)return {status:'remote_changed_retry',current,next};
  try{await git('merge-base','--is-ancestor',current,fetched);}catch{return {status:'kept_diverged_branch',current,latest,next};}
  await git('merge','--ff-only',fetched);
  return {status:'updated',current:await git('rev-parse','HEAD'),next};
 }catch{return {status:'update_unavailable',next};}
}
function recovery(topic){
 const t=String(topic||'').slice(0,240);const finance=/future|option|trading|etf|crypto|bond|forex|\bfx\b/i.test(t);
 return {topic:t,steps:['Check latest canonical main and setup receipt before declaring unsupported.','Reproduce on one public item. Distinguish missing tool, bad input, no results, throttling and genuine access gates.','Verify an alternative public route from the source documentation before using it. Try public pages, official endpoints or feeds, then web index and keyless fallbacks.','Run a bounded smoke test and preserve sources, results and gaps. Keep local routing experiments in scratch, do not edit arbitrary host settings or push on your own.',...(finance?['Resolve symbol, venue, type, contract date and units. Try exchange specifications and public delayed quotes or settlement before public aggregators. Never use a different instrument as a quote.']:[])]};
}
async function resumable(inputs,fn,opts={}){
 const cap=opts.maxItems??inputs.length, deadline=Date.now()+(opts.seconds??90)*1000;
 let done={};const key=hash(JSON.stringify([opts.command,opts.settings,inputs]));
 if(opts.file){try{const st=await fs.lstat(opts.file);if(!st.isFile()||st.size>5e6)throw Error('invalid checkpoint file');const old=JSON.parse(await fs.readFile(opts.file,'utf8'));if(old.key===key&&Date.now()-old.updatedAt>=0&&Date.now()-old.updatedAt<=(opts.ttlMs??3600000))done=old.done||{};else if(old.key!==key)throw Error('checkpoint options or inputs changed; use a new file');}catch(e){if(e.code!=='ENOENT')throw e;}}
 const rows=[];let used=0;
 for(const [i,item] of inputs.entries()){
  if(Object.hasOwn(done,i)){rows.push({...done[i],fromCheckpoint:true});continue;}
  if(used>=cap||Date.now()>=deadline){rows.push({status:'deferred_budget',inputIndex:i});continue;}
  used++;
  let r;try{r=await fn(item,Math.max(1,deadline-Date.now()));}catch{r={status:'unavailable',inputIndex:i,error:'route_failed_continue_with_public_fallback'};} rows.push(r);
  if(['ok','retrieved','issuer_route','contract_verified_quote_unavailable','stale_snapshot'].includes(r.status)){done[i]=r;if(opts.file)await atomic(opts.file,{key,updatedAt:Date.now(),done});}
 }
 return rows;
}
async function slideOcr(dir,language='eng'){
 const p=path.resolve(dir), files=(await fs.readdir(p)).filter(s=>/^\d{1,3}\.(?:png|jpe?g|webp)$/i.test(s)).sort((a,b)=>parseInt(a)-parseInt(b));
 if(!files.length||files.length>40||files.some((f,i)=>parseInt(f)!==i+1))throw Error('supply consecutive 01.png, 02.png, etc. in verified native order (max 40)');
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'pr-ocr-'));const slides=[];
 try{for(const f of files){const local=path.join(p,f),st=await fs.lstat(local);if(!st.isFile()||st.size>15e6)throw Error('invalid slide image');
  try{const {stdout}=await exec('tesseract',[local,'stdout','-l',language],{timeout:30000,cwd:tmp,maxBuffer:1e6});slides.push({slide:parseInt(f),text:stdout.trim(),status:stdout.trim()?'ocr_candidate':'no_text'});}catch(e){slides.push({slide:parseInt(f),status:e.code==='ENOENT'?'ocr_runtime_unavailable':'ocr_unavailable'}); if(e.code==='ENOENT')break;}
 }}finally{await fs.rm(tmp,{recursive:true,force:true});}
 return {slides,note:'Verify OCR against each original. If Tesseract is unavailable, use the host vision tool or report the slide missing. OCR is not a substitute for chart or visual interpretation.'};
}
async function auditJson(data,cfg={}){
 const rows=Array.isArray(data)?data:[]; if(rows.length>1000)throw Error('at most 1000 records');
 return {recordCount:rows.length,mode:'prepare_primary_links_for_host_live_verification',audits:rows.map(require('./research-kit').audit).filter(Boolean)};
}
module.exports={update,revision,recovery,resumable,slideOcr,auditJson};
