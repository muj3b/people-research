'use strict';
const {request} = require('./extra-adapters');

// Only read primary search results, never scripts as code or sidebar suggestions.
async function youtubePublic(query, cfg = {}) {
  const r = await request('https://www.youtube.com/results?search_query=' + encodeURIComponent(query), cfg, 'text');
  if (!r.ok) return r;
  const raw = r.body.match(/(?:var\s+ytInitialData|window\["ytInitialData"\])\s*=\s*(\{[\s\S]*?\});\s*<\/script>/)?.[1];
  let sections;
  try { sections = JSON.parse(raw).contents.twoColumnSearchResultsRenderer.primaryContents.sectionListRenderer.contents; } catch {}
  if (!Array.isArray(sections)) return {status:r.status, error:'youtube_search_shape_unavailable', candidates:[]};
  const seen = new Set(), candidates = [];
  for (const section of sections) {
    const items = section?.itemSectionRenderer?.contents;
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      const v = item?.videoRenderer, id = v?.videoId;
      if (typeof id !== 'string' || !/^[\w-]{11}$/.test(id) || seen.has(id)) continue;
      const title = v.title?.simpleText || (Array.isArray(v.title?.runs) && v.title.runs.map(x=>x?.text).join(''));
      if (typeof title !== 'string' || !title.trim()) continue;
      seen.add(id);
      candidates.push({source:'youtube', id, url:'https://www.youtube.com/watch?v='+id, title, date:null, mediaKind:'video', provenance:'public_search_page'});
      if (candidates.length >= (cfg.limit || 10)) break;
    }
    if (candidates.length >= (cfg.limit || 10)) break;
  }
  return {status:r.status, candidates, partial:true, note:'First-page video leads only. Verify dates, speech and comments separately.'};
}
module.exports = {youtubePublic};
