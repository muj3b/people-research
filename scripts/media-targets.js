'use strict';
const remote = require('./transcript-batch');
// These extra platforms can try exposed yt-dlp captions and local ASR, but never go to the four-platform provider.
const media = [
  ['vimeo',['vimeo.com','www.vimeo.com'],/^\/(\d{5,20})\/?$/],
  ['dailymotion',['www.dailymotion.com','dailymotion.com'],/^\/video\/([A-Za-z0-9]+)\/?$/],
  ['rumble',['rumble.com','www.rumble.com'],/^\/(v[A-Za-z0-9-]+)\.html$/],
  ['twitch',['www.twitch.tv','twitch.tv'],/^\/videos\/(\d+)\/?$/],
  ['twitch',['clips.twitch.tv'],/^\/([A-Za-z0-9_-]+)\/?$/],
  ['x',['x.com','www.x.com','twitter.com','www.twitter.com'],/^\/\w{1,25}\/status\/(\d{1,25})\/?$/],
  ['soundcloud',['soundcloud.com','www.soundcloud.com'],/^\/([a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+)\/?$/],
];
function mediaTarget(raw,videoValidated=false) {
  const first=remote.validate(raw,null,{videoValidated});
  if(first.ok||first.error!=='unsupported_host') return first;
  try {
    const u=new URL(raw);
    if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash)return {ok:false,error:'clean_public_media_permalink_required'};
    for(const [platform,hosts,pattern] of media) {
      const m=hosts.includes(u.hostname)&&u.pathname.match(pattern);
      if(!m)continue;
      if(platform==='x'&&!videoValidated)return {ok:false,error:'x_post_requires_video_validation'};
      return {ok:true,url:u.toString(),platform,key:platform+':'+m[1],remoteSupported:false};
    }
  } catch {}
  return first;
}
module.exports={mediaTarget};
