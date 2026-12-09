'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { photoLeads } = require('../scripts/tiktok-photo-import');
const post = { id: '7771234567890123456', author: { uniqueId: 'creator_1' }, imagePost: { images: [{ imageURL: { urlList: ['https://example.test/private-signed-url'] } }] }, stats: { playCount: 1000000 } };

test('imports from the UGC Kit Photo page shape, deduplicating by precise ID without copying metadata', () => {
  const r = photoLeads([{ item_list: [post] }, { item_list: [{ ...post, author: { uniqueId: 'old_name' } }, { ...post, id: '7771234567890123457' }] }]);
  assert.deepEqual(r, { urls: ['https://www.tiktok.com/@creator_1/photo/7771234567890123456', 'https://www.tiktok.com/@creator_1/photo/7771234567890123457'], skipped: 0, duplicates: 1 });
});
test('skips private, unsafe, rounded and non-slideshow rows; rejects unrelated exports', () => {
  const rows = [null, { ...post, privateItem: true }, { ...post, author: { uniqueId: '../example?token=secret' } }, { ...post, id: Number(post.id) }, { ...post, imagePost: {} }];
  assert.deepEqual(photoLeads([{ item_list: rows }]), { urls: [], skipped: rows.length, duplicates: 0 });
  assert.throws(() => photoLeads([{ data: [{ aweme_info: post }] }]), /TikTok Photo search item_list/);
  assert.throws(() => photoLeads(Array.from({length:21}, () => ({item_list:[]}))), /1 to 20/);
});
test('CLI emits only canonical links, never using a network request or a provider key', t => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-import-test-'));
  t.after(() => fs.rmSync(scratch,{recursive:true,force:true}));
  const file=path.join(scratch,'photo.fixture.p0.json'), preload=path.join(scratch,'no-fetch.js');
  fs.writeFileSync(file,JSON.stringify({item_list:[post]}));
  fs.writeFileSync(preload,'globalThis.fetch=()=>{throw Error("unexpected network")};');
  const cli=path.join(__dirname,'../scripts/people-research.js');
  const r=spawnSync(process.execPath,['--require',preload,cli,'import-tiktok-photo','--photo-export',file],{encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.stdout,'https://www.tiktok.com/@creator_1/photo/7771234567890123456\n');
  assert.match(r.stderr,/1 unique TikTok slideshow leads/);
});
