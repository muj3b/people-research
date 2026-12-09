#!/usr/bin/env python3
"""Opt-in local ASR. Receives an already validated public video URL from the CLI."""
import argparse
import json
import os
import pathlib
import tempfile
from urllib.parse import urlsplit


def emit(status, **fields):
    print(json.dumps(dict(status=status, **fields)))


def allowed(url):
    u = urlsplit(url)
    hosts = ('youtube.com', 'youtu.be', 'tiktok.com', 'instagram.com', 'facebook.com', 'fb.watch',
             'vimeo.com', 'dailymotion.com', 'rumble.com',
             'twitch.tv', 'x.com', 'twitter.com', 'soundcloud.com')
    return (u.scheme == 'https' and not u.username and not u.password and u.port in (443, None)
            and any(u.hostname == h or u.hostname and u.hostname.endswith('.' + h) for h in hosts))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('url')
    p.add_argument('--model', choices=('tiny', 'base', 'small'), default='base')
    args = p.parse_args()
    if not allowed(args.url):
        return emit('rejected', error='supported_public_https_url_required')
    env_cache = pathlib.Path(__file__).resolve().parent.parent / '.people-research' / 'models'
    os.environ['HF_HOME'] = str(env_cache)
    os.environ['HF_HUB_CACHE'] = str(env_cache)
    os.environ['HF_HUB_DISABLE_IMPLICIT_TOKEN'] = '1'
    os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'
    try:
        from faster_whisper import WhisperModel
        from yt_dlp import YoutubeDL
    except ImportError:
        return emit('tool_unavailable', error='run sh scripts/setup.sh --whisper')
    limited = []

    def match_filter(info, *, incomplete=False):
        if info.get('is_live') or info.get('live_status') in ('is_live', 'is_upcoming'):
            limited.append('live_media_not_supported')
        duration = info.get('duration')
        if not incomplete and (not duration or duration > 1800):
            limited.append('missing_duration_or_over_30_minutes')
        if info.get('availability') in ('private', 'premium_only', 'subscriber_only', 'needs_auth'):
            limited.append('not_public')
        return limited[-1] if limited else None

    with tempfile.TemporaryDirectory(prefix='people-research-media-') as tmp:
        opts = {'quiet': True, 'noprogress': True, 'noplaylist': True, 'no_warnings': True,
                'format': 'bestaudio/best', 'outtmpl': os.path.join(tmp, 'audio.%(ext)s'),
                'socket_timeout': 12, 'retries': 0, 'fragment_retries': 0,
                'max_filesize': 100 * 1024 * 1024, 'match_filter': match_filter,
                'js_runtimes': {'node': {}}, 'allowed_extractors': ['default', '-generic'],
                'playlist_items': '1', 'cachedir': False}
        try:
            with YoutubeDL(opts) as ydl:
                info = ydl.extract_info(args.url, download=True)
            files = [f for f in pathlib.Path(tmp).glob('audio.*')
                     if f.is_file() and f.suffix not in ('.part', '.ytdl') and 0 < f.stat().st_size <= opts['max_filesize']]
            if not info or not files:
                return emit('unavailable', error=limited[-1] if limited else 'no_public_audio_within_limits')
            model = WhisperModel(args.model, device='cpu', compute_type='int8', download_root=str(env_cache))
            chunks, meta = model.transcribe(str(files[0]), beam_size=3, vad_filter=True)
            segments = [{'start': round(x.start, 2), 'end': round(x.end, 2), 'text': x.text.strip()}
                        for x in chunks if x.text.strip()]
            emit('ok' if segments else 'no_speech', segments=segments, language=meta.language,
                 text=' '.join(x['text'] for x in segments))
        except Exception as exc:
            message = str(exc).lower()
            blocked = any(x in message for x in ('sign in', 'private', 'captcha', '403', '429', 'login'))
            emit('blocked' if blocked else 'unavailable', error=type(exc).__name__)


if __name__ == '__main__':
    main()
