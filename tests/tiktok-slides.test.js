'use strict';
const { test }=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const { execFileSync }=require('node:child_process');
const root=path.join(__dirname,'..');
const post='https://www.tiktok.com/@example/photo/1234';
const img=(i)=>`https://p16.tiktokcdn-us.com/test-${i}.webp`;
function cli(t, images, id='1234') {
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'pr-slides-test-'));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const inject=path.join(tmp,'mock.cjs');
 const json=JSON.stringify({__DEFAULT_SCOPE__:{'webapp.photo-detail':{itemInfo:{itemStruct:{id,imagePost:{images}}}}}});
 const html=`<script type="application/json" id="__UNIVERSAL_DATA_FOR_REHYDRATION__">${json}</script>`;
 fs.writeFileSync(inject,`globalThis.fetch=async url=>{if(url!==${JSON.stringify(post)})throw Error('unexpected URL');return new Response(${JSON.stringify(html)},{headers:{'content-type':'text/html'}})};`);
 return JSON.parse(execFileSync(process.execPath,['--require',inject,path.join(root,'scripts/people-research.js'),'slides','--url',post],{encoding:'utf8'}));
}
test('TikTok CLI reads all native camelCase and snake_case slides in order, preferring display media',t=>{
 const r=cli(t,[{imageURL:{urlList:[img(1),img(999)]},thumbnail:{url_list:[img(998)]}},{display:{url_list:[img(2)]}},{imageUrl:{urlList:[img(3)]}}]);
 assert.equal(r.status,'ordered_image_links');
 assert.deepEqual(r.slides,[1,2,3].map((i,index)=>({index,url:img(i)})));
});
test('TikTok CLI never reports complete slides when a trailing slide is missing',t=>{
 assert.equal(cli(t,[{display:{url_list:[img(1)]}},{}]).status,'browser_required');
});
test('TikTok CLI fails closed for a different post or an untrusted slide source',t=>{
 assert.equal(cli(t,[{imageURL:{urlList:[img(1)]}}],'1235').status,'browser_required');
 assert.equal(cli(t,[{display:{url_list:[img(1)]}},{imageURL:{urlList:['https://other.example/i']}}]).status,'browser_required');
});
