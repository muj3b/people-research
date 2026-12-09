---
name: people-research
description: Research what people actually say on social platforms using primary posts, comments, transcripts and ordered slides. Use bounded batches and cite direct evidence.
---

# People Research

**Default mission: deep research on what people actually say across English-language public social media and communities.** Unless the user narrows the scope, make a broad pass over the core platforms in [COVERAGE.md](COVERAGE.md), select the most relevant sources for deep reading, and disclose any routes that were gated, out of scope, or produced no useful evidence. If the user names a platform or evidence type, prioritize it instead of silently substituting an easier source. Exclude Chinese-language platforms. For market topics, add relevant stock, ETF or crypto data without conflating price activity or odds with what people said. Ask before replacing social evidence with unrelated sources.

## Start here

- **Terminal mode:** In a writable checkout, run `sh scripts/setup.sh --whisper`. Node 22+ is required for the CLI, and Python 3.10+ with `venv` is required for optional media tools. Use an agent-provided runtime if available. For Windows, use WSL or browser/connector mode. Setup installs nothing globally. A local Whisper model is downloaded only on first use; that needs disk, compute and model-host access. `sh scripts/setup.sh` installs captions/media dependencies without Whisper; `sh scripts/setup.sh --check` checks without installing. `node scripts/people-research.js doctor --live` runs bounded search probes. `ffmpeg` is optional for separate frame analysis; Whisper uses PyAV to decode audio.
- **Browser/connector mode:** Read this file from GitHub; no terminal required. Use the host’s signed-out browser, ordinary web search, and already available anonymous platform connectors for actual post text, comments, captions, slides or media understanding. Work in small batches. No compatible runtime/connector means that route is unavailable, not installed. If a tool has a public-URL transcript capability, confirm its privacy and cost before use. Otherwise try the native caption UI or disclose the gap. Don't substitute descriptions for speech or screenshot thumbnails for slides.
- **Optional clean browser:** Run `sh scripts/setup.sh --browser` if the host cannot browse or cannot provide a signed-out context. Run `node scripts/browser.js --file public-urls.txt`. It opens a fresh anonymous context per page and returns bounded visible-text candidates and links; inspect the actual content before citing. It never imports a signed-in profile. If install/browser execution fails, terminal collection still works.
- **Both modes:** Report which routes were exercised successfully, which are untested, and what requires the user. Never ask for credentials or use saved cookies, paid keys or trials. Report account gates, do not open new accounts, solve challenges to bypass gates, impersonate a browser to evade a block, use private content or invent endpoints. A `429` or CAPTCHA is a stop for that route; respect provider limits and `Retry-After`.

## Collect in batches

1. Pick the date window, English evidence types and a useful mix of queries (questions, objections, alternatives, named sources where relevant). For a deep job start with 6–12 short query variants and batch broadly. Expand only shortlisted items; aim for independent sources and contrasting opinions, not a fixed quota. Default to ~30 days for current trends, not historical research. Keep unknown dates separate from verified recent items.
2. Discover in small batches across the requested platforms. Use native search/connectors where available. When those miss, search the web index by platform and topic, then open the primary result. Independently paginate only with a real cursor/page. Don't invent IDs or treat unindexed content as absent.
3. Deduplicate by real platform identity without collapsing unrelated posts with similar titles. Save a checkpoint of inspected URLs/results for longer jobs. For each promising result, verify the primary URL, creator, date if visible, and kind of evidence. Collect comments when requested or directly relevant; count read comments separately from displayed totals. Avoid repetitive browsing of the same threads.
4. Expand only the most useful items. Read transcripts before video frames. If visuals matter, inspect ordered native carousel children or advance slide by slide; a thumbnail or description is not visual evidence. For video, use actual native visuals or permitted local media tools if the question requires it. Label frame sampling as partial. Record quotes with URLs and actual timestamps when available.
5. Synthesize concrete findings, caveats, dissent, and sample size. Provide links for claims. State which sources, time windows and media types were tested, covered, partial, blocked or unavailable. No universal live coverage or unlimited quotas.

## Running the CLI

```sh
node scripts/people-research.js discover --query 'base iPhone vs Pro' --query 'iPhone Pro regrets' --pages 2 --limit 10
node scripts/people-research.js browser-plan --query 'base iPhone vs Pro' --sources all
node scripts/people-research.js markets --symbol STOCK:AAPL --symbol ETF:SPY --symbol CRYPTO:BTC
node scripts/people-research.js transcripts --file videos.jsonl --language en
node scripts/people-research.js posts --file post-urls.txt
node scripts/people-research.js slides --url 'TIKTOK_PHOTO_URL'
node scripts/people-research.js comments --file post-urls.txt --limit 20
```

Use `--language en` (or another supported language tag) for the transcript batch. Use `--url` more than once, or put one URL or JSON object per line in a file. An object such as `{"url":"PUBLIC_VIDEO_URL","publicValidated":true}` tells the CLI the agent actually opened the item and verified it is publicly viewable without an account. For Instagram `/p/`, also set `"videoValidated":true` only after confirming it's a video (not a photo/mixed carousel). Resolve short/share links through the platform and verify the destination first. Never mark a list public wholesale just because the domains are public. Store the JSON output alongside the research notes for checkpointing, retrying only unresolved items when appropriate.

**Comment batches:** The CLI can read bounded YouTube and Hacker News comments (up to ten threads per run, fifty comments per thread). If a platform returns `browser_required` or the CLI misses, open that same post and use native UI or authorized connectors. Use `scripts/reddit-arctic.py` for scoped archive discovery only; verify current public posts/comments before quoting. For LinkedIn, `scripts/linkedin-hydrate-batch.js` can surface public embed metadata, not full posts or comments.

**Coverage and browser handoffs:** `discover` queries wired public endpoints and returns a native/browser/index plan for each source, even on a miss. Use `--sources` to narrow or `--sources all` to include contextual sources. `browser-plan` generates those routes without network calls. Repeat `--query` up to eight times per invocation; batches report new unique candidates and defer rate-limited sources. If the browser is unavailable, stay with the working terminal paths; do not call a plan completed research. For unlisted English-language platforms, use native public pages, RSS/Atom or the host’s ordinary web index if available.

**Market data:** `markets` batches up to ten typed symbols. Quotes are market context with source and timestamp, not advice or sentiment. Use public StockTwits symbol discussions, relevant Reddit/creator/crypto communities, and primary filings/fund documents where relevant; use public index search and read the actual posts and official docs. Label delayed or unavailable quotes.

**Speech ladder:** native connector or caption UI first, then the batch CLI. It tries TikTok's native VTT, exposed captions via yt-dlp, and the YouTube transcript adapter where applicable. Use `--whisper` for a local audio/Whisper fallback on verified public links; it never uploads audio to a transcription provider. If suitable and authorized, `--remote` allows a fallback sending *only the verified public URL* to `fbtotranscript.com` after caption attempts. If both flags are used, remote runs before local to save compute; omit `--remote` to keep ASR local. No remote calls by default. In browser-only mode, after native caption and media tools miss, use a reputable form such as FBToTranscript or a currently free SaveTo form if it accepts that platform and public URL without signup. Inspect its visible conditions first, stop at quota/payment/login, and credit its output as third-party ASR. Do not send private URLs or rotate accounts. Review the provider's current terms and caps; it may be down, quota-limited, asynchronous, or inaccurate. Don't use it to bypass platform access controls. Caption misses aren't proof of silence. Label native, third-party and local ASR separately.

CLI transcript batches accept up to 100 input lines and handle default 10/maximum 25 unique items per run; remote handles up to 10 and local Whisper up to 5 per run. Local audio is temporary; maximum planned duration is 30 minutes, size cap 100 MiB per file. Captions/local media also accept eligible public Vimeo, Dailymotion, Rumble, Twitch, SoundCloud and verified X video permalinks; the external provider is restricted to its original four platforms. First use downloads the configured `tiny`, `base` (default) or `small` model. Increase total coverage with several relevant batches, not by bypassing quotas. Don't promise every URL supports captions, downloads or transcription.

## Platform routes and fallbacks

| Platform | Discovery and posts | Comments, speech, slides |
|---|---|---|
| YouTube / Shorts | Native connector/search, terminal `discover`, then web index | Native captions, batch transcript ladder; native comments and continuation if available. Frame/vision inspection only if useful. |
| TikTok | Search connector/site or CLI public search; if empty use web index and real creator links | Public video VTT where exposed, then batch ladder. Comments through native UI; for photos use CLI ordered links or step through real slides. |
| Instagram | Native profile, posts/Reels search, then indexed `/p/` or `/reel/` links | Inspect public post caption and visible comments. Native timed text when available, then verified-video batch ladder. Carousels: verified ordered children or native Next/Previous. |
| Facebook | Native public pages/search, then web index; resolve Reel/share links on their domain | Native visible captions/comments and carousel/album controls, then batch ladder for public video. A thumbnail list is not an album. Never use private groups as public. |
| X | Native connector and search; web index; known-post FxTwitter mirror for text, verified against primary post when available | Native replies/thread, caption tracks or video analysis if exposed. A mirror isn't full reply coverage. |
| Reddit | Native browser/search and CLI RSS; scoped Arctic Shift if appropriate | Open primary threads, distinguish visible comments from indexed/archived snippets, no deleted/private material. |
| Threads | Native search/profile, then web index (`threads.com` and `threads.net`) | Visible replies and captions only unless another public media route is verified. |
| LinkedIn | Native post search or authorized author connector; then indexed post/article links | Open primary post/embed and actual comments. Comment counts aren't comments. Caption/video routes only where visible and authorized. |
| Bluesky | CLI search, then native browser/search or author feed | Native getPostThread or visible replies; video captions only if exposed. |
| Hacker News / forums | CLI HN search, native threads; `extra-adapters.js` has Discourse, Lemmy, Mastodon and Stack Exchange helpers; web index when needed | Verify direct thread/comment permalinks and bounded pagination. |

The CLI's `browser_or_connector_required` is a handoff to the agent's browser, not an end state. Try the applicable next route, unless access is blocked or the available tool cannot use it. If primary content is gated, say so and cite accessible evidence separately. The project does not grant network, browser or site permissions that the host agent lacks.
