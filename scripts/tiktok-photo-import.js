'use strict';
const fs = require('node:fs/promises');

function photoLeads(pages) {
  if (!Array.isArray(pages) || pages.length < 1 || pages.length > 20) throw Error('supply 1 to 20 TikTok Photo export pages');
  const urls = new Map();
  let skipped = 0, duplicates = 0;
  for (const [index, page] of pages.entries()) {
    if (!Array.isArray(page?.item_list) || page.item_list.length > 1000) throw Error(`page ${index + 1}: expected a TikTok Photo search item_list of at most 1,000 items`);
    for (const item of page.item_list) {
      const handle = item?.author?.uniqueId;
      const rawId = item?.id;
      const id = typeof rawId === 'string' || Number.isSafeInteger(rawId) ? String(rawId) : '';
      if (!Array.isArray(item?.imagePost?.images) || !item.imagePost.images.length || item.privateItem === true ||
        typeof handle !== 'string' || !/^[A-Za-z0-9_.]{1,64}$/.test(handle) || !/^\d{1,25}$/.test(id)) {
        skipped++;
        continue;
      }
      if (urls.has(id)) { duplicates++; continue; }
      urls.set(id, `https://www.tiktok.com/@${handle}/photo/${id}`);
    }
  }
  return { urls: [...urls.values()], skipped, duplicates };
}
async function readPages(files) {
  if (!Array.isArray(files) || files.length < 1 || files.length > 20) throw Error('use 1 to 20 --photo-export arguments');
  const pages = [];
  for (const [index, file] of files.entries()) {
    try {
      const stat = await fs.stat(file);
      if (!stat.isFile() || stat.size > 4_000_000) throw Error();
      pages.push(JSON.parse(await fs.readFile(file, 'utf8')));
    } catch { throw Error(`page ${index + 1}: expected a readable, regular JSON file of at most 4 MB`); }
  }
  return pages;
}
module.exports = { photoLeads, readPages };
