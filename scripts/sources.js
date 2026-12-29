'use strict';
// The catalog is a routing contract, not a claim of identical platform access.
const q = s => encodeURIComponent(s);
const S = (tier, domains, native, evidence, limit) => ({ tier, domains: domains.split(' '), native, evidence, limit });
const catalog = {
  youtube:S('core','youtube.com youtu.be',s=>`https://www.youtube.com/results?search_query=${q(s)}`,'videos, transcripts, comments','some captions/media gated'),
  tiktok:S('core','tiktok.com',s=>`https://www.tiktok.com/search?q=${q(s)}`,'video captions/audio, comments, photo carousels','anonymous search and replies vary'),
  instagram:S('core','instagram.com',()=> 'https://www.instagram.com/explore/','public Reels, captions, comments, ordered carousels','anonymous search/comments may require login'),
  facebook:S('core','facebook.com fb.watch',s=>`https://www.facebook.com/search/top/?q=${q(s)}`,'public pages, posts, Reels, album order, comments','anonymous availability varies; no private groups'),
  reddit:S('core','reddit.com',null,'approval required','RSS retired; no anonymous Reddit collector'),
  x:S('core','x.com twitter.com',s=>`https://x.com/search?q=${q(s)}&f=live`,'public posts, threads and replies','native search may require login; known-post mirror is not reply coverage'),
  threads:S('core','threads.com threads.net',s=>`https://www.threads.com/search?q=${q(s)}`,'public posts and visible replies','index and native public pages when accessible'),
  linkedin:S('core','linkedin.com',s=>`https://www.linkedin.com/search/results/content/?keywords=${q(s)}`,'public posts, articles, jobs and visible comments','native search may be gated; public post embed excerpt only'),
  bluesky:S('core','bsky.app',s=>`https://bsky.app/search?q=${q(s)}`,'posts and replies','public API can be blocked on some networks'),
  pinterest:S('core','pinterest.com',s=>`https://www.pinterest.com/search/pins/?q=${q(s)}`,'public pins, visual references, visible comments','do not infer pin discussion from images'),
  mastodon:S('core','mastodon.social',null,'public hashtag timeline or known posts','one named instance at a time; no global anonymous search'),
  lemmy:S('core','lemmy.world',s=>`https://lemmy.world/search?q=${q(s)}`,'public communities and comments','instance-specific results, not global'),
  hackernews:S('core','news.ycombinator.com',s=>`https://hn.algolia.com/?q=${q(s)}`,'story text and nested comments','public API, bounded pages and tree'),
  github:S('core','github.com',s=>`https://github.com/search?q=${q(s)}&type=issues`,'issues, PRs, discussions, releases and comments','anonymous REST shared limits; discussions browser/index'),
  devto:S('core','dev.to',s=>`https://dev.to/search?q=${q(s)}`,'developer posts, public tag feeds and comments','tag feed is not full keyword search'),
  stackexchange:S('core','stackoverflow.com stackexchange.com',s=>`https://stackoverflow.com/search?q=${q(s)}`,'questions and answers','public API quota'),
  discourse:S('adjacent','discourse.org',null,'posts on relevant public Discourse instances','require verified public forum URL; discourse.org is not a global index'),
  tumblr:S('core','tumblr.com',s=>`https://www.tumblr.com/search/${q(s)}`,'public posts, reblogs and tags','browser/index only'),
  snapchat:S('core','snapchat.com',()=> 'https://www.snapchat.com/spotlight','public Spotlight and profiles','no private snaps or DMs'),
  twitch:S('core','twitch.tv',s=>`https://www.twitch.tv/search?term=${q(s)}`,'public clips and available VODs','no private or subscriber-only videos/chat'),
  rumble:S('core','rumble.com',s=>`https://rumble.com/search/video?q=${q(s)}`,'public video and visible comments','caption/audio access varies'),
  vimeo:S('core','vimeo.com',s=>`https://vimeo.com/search?q=${q(s)}`,'public videos and captions','private and embed-restricted videos excluded'),
  dailymotion:S('core','dailymotion.com',s=>`https://www.dailymotion.com/search/${q(s)}/videos`,'public video and captions','region restrictions respected'),
  telegram:S('core','t.me',null,'named public channel previews and published posts','/s/ channel previews only; no invites, DMs or global channel-search API'),
  truthsocial:S('core','truthsocial.com',null,'public posts and visible replies','anonymous availability varies'),
  digg:S('core','digg.com',()=> 'https://digg.com/','public community submissions and discussions','no old scoring route assumptions'),
  stocktwits:S('context','stocktwits.com',null,'public symbol discussions','use relevant ticker page; no anonymous full-text guarantee'),
  polymarket:S('context','polymarket.com',s=>`https://polymarket.com/search?q=${q(s)}`,'market odds and public discussion','odds are context, not testimony'),
  trustpilot:S('context','trustpilot.com',s=>`https://www.trustpilot.com/search?query=${q(s)}`,'visible customer reviews','read review text not score alone'),
  amazon:S('context','amazon.com',s=>`https://www.amazon.com/s?k=${q(s)}`,'visible product reviews','verify product and variant; no paid proxy'),
  soundcloud:S('context','soundcloud.com',s=>`https://soundcloud.com/search?q=${q(s)}`,'public audio, episode notes and comments','track must be publicly playable'),
  medium:S('context','medium.com',s=>`https://medium.com/search?q=${q(s)}`,'public essays and responses','paywalled article text excluded'),
  substack:S('context','substack.com',null,'public newsletters and Notes','no private posts/comments'),
  dripstack:S('context','dripstack.com',()=> 'https://dripstack.com/','public newsletter leads','verify original issuer and article'),
  metaads:S('context','facebook.com',s=>`https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ALL&q=${q(s)}&search_type=keyword_unordered`,'public ad creative shown by the library','brand evidence, not organic sentiment'),
  yahoo:S('context','finance.yahoo.com',null,'company/market context','market movements are not opinions'),
  patents:S('context','patents.google.com',s=>`https://patents.google.com/?q=${q(s)}`,'public patent context','not social testimony'),
  jobs:S('context','',null,'company-owned public job listings','discover official careers page; do not collect applicant data'),
  arxiv:S('context','arxiv.org',s=>`https://arxiv.org/search/?query=${q(s)}&searchtype=all`,'research corroboration','papers never replace social answers'),
  techmeme:S('context','techmeme.com',()=> 'https://www.techmeme.com/','editorial context','not a first-hand social source'),
  web:S('adjacent','',null,'public blogs, forums and additional socials','use host web search and inspect primary pages'),
};
for(const item of Object.values(catalog)) item.domains = item.domains.filter(Boolean);
const core = Object.keys(catalog).filter(s => catalog[s].tier === 'core');
function plan(source, query, days=30, clock=new Date()) {
  const row = catalog[source];
  if (!row || !Object.hasOwn(catalog,source)) throw Error('unknown_source');
  const after = new Date(clock.getTime() - days * 86400000).toISOString().slice(0,10);
  if(source==='reddit')return {source,tier:row.tier,nativeUrl:null,indexQueries:[],after,evidence:row.evidence,limit:row.limit,next:['Stop: Reddit approval required. Do not use feeds, archives or mirrors.']};
  return { source, tier:row.tier, nativeUrl:row.native?.(query)||null, indexQueries:row.domains.length ? row.domains.map(d=>`site:${d} ${query}`) : [query], after,
    evidence:row.evidence, limit:row.limit, next:['host native connector if already available without login','signed-out native browser','host web index discovery; open and verify the originating page','source-specific public embed/feed/mirror; disclose provenance','record unavailable rather than create accounts or bypass gates'] };
}
module.exports = { catalog, core, plan };
