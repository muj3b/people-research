#!/usr/bin/env python3
"""Supplemental YouTube caption API only; never downloads media."""
import json
import re
import sys


def main(video_id, languages):
    if not re.fullmatch(r'[\w-]{11}', video_id, flags=re.ASCII):
        return {'status': 'rejected', 'error': 'invalid_youtube_id'}
    try:
        from youtube_transcript_api import YouTubeTranscriptApi
        transcript = YouTubeTranscriptApi().fetch(video_id, languages=languages)
        segments = [{'text': s.text.strip(), 'start': s.start, 'end': s.start + s.duration}
                    for s in transcript if s.text.strip()]
        return {'status': 'ok' if segments else 'no_captions', 'segments': segments,
                'text': ' '.join(s['text'] for s in segments), 'language': transcript.language_code}
    except Exception as exc:
        name = type(exc).__name__
        blocked = name in {'RequestBlocked', 'IpBlocked', 'AgeRestricted', 'VideoUnavailable'}
        return {'status': 'blocked' if blocked else 'unavailable', 'error': name}


if __name__ == '__main__':
    print(json.dumps(main(sys.argv[1], sys.argv[2:] or ['en'])))
