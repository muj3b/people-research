'use strict';
const {catalog, plan} = require('./sources');

// Paths are index constraints, never fabricated post IDs. Use broad queries as backup.
const paths = {
  youtube:['youtube.com/watch','youtube.com/shorts'], tiktok:['tiktok.com inurl:video','tiktok.com inurl:photo'],
  instagram:['instagram.com/p','instagram.com/reel'], facebook:['facebook.com inurl:posts','facebook.com/reel'],
  x:['x.com inurl:status'], threads:['threads.com inurl:post'],
  linkedin:['linkedin.com/posts','linkedin.com/pulse'], bluesky:['bsky.app/profile inurl:post'],
  pinterest:['pinterest.com/pin'], snapchat:['snapchat.com/spotlight'], hackernews:['news.ycombinator.com/item'],
  github:['github.com inurl:issues','github.com inurl:discussions'], stackexchange:['stackoverflow.com/questions'],
  lemmy:['lemmy.world/post'], discourse:['meta.discourse.org/t'], telegram:['t.me/s'],
  twitch:['twitch.tv/videos','clips.twitch.tv'], dailymotion:['dailymotion.com/video'], truthsocial:['truthsocial.com inurl:posts'],
  stocktwits:['stocktwits.com inurl:message'], trustpilot:['trustpilot.com/review'], amazon:['amazon.com inurl:customer-reviews']
};
const check = {
  youtube:'Expand description > Show transcript; check timestamps. Scroll to comments separately.',
  tiktok:'Open the video or photo permalink. Check speech captions or advance through the numbered slides; check replies separately.',
  instagram:'Read the expanded post. For a carousel use Next and verify last position. Reel description is not speech.',
  facebook:'Expand See more on the public post. Verify captions and comment bodies independently.',

  x:'Match status ID and author. A quoted post is distinct from the parent; verify replies separately.',
  telegram:'Use only a verified public channel preview /s/ and link to the specific published message.',
  discourse:'Use the topic on the relevant instance, not just the Discourse project forum.',
  soundcloud:'Check actual audio or transcript, not track notes; distinguish timed comments.'
};
function duetQueue(query, sources, days, since, until) {
  const clock = until ? new Date(until+'T00:00:00Z') : new Date();
  const rows = sources.map(source=>{
    const p = plan(source, query, days, clock);
    if(source==='reddit')return {source,status:'approval_required',open:null,openKind:'blocked',webSearch:null,operatorFallback:[],verify:p.next[0],limit:p.limit};
    const searches = (paths[source] || []).map(scope=>`site:${scope} ${query}`);
    const openKind = !p.nativeUrl ? 'no_native_search' :
      p.nativeUrl === catalog[source].native(query+' test') ? 'browse_only' : 'query';
    const domains = [...catalog[source].domains];
    return {source, status:'untested', open:p.nativeUrl, openKind,
      webSearch:{query, domains}, operatorFallback:[...new Set([...searches,...p.indexQueries])],
      verify:check[source] || p.evidence, limit:catalog[source].limit};
  });
  return {query, since:since || plan(sources[0],query,days,clock).after, until:until || null,
    mode:'signed_out_cloud_browser', instructions:'Skip approval_required rows. Execute untested rows in the host browser. No network calls made yet. Use webSearch.query with the host domain filter when available. Browse-only URLs are not searches. Open originals. Separate discovery, text, replies, timed speech and complete slides. Stop at gates or throttling. See DUET.md.', rows};
}
module.exports = {duetQueue};
