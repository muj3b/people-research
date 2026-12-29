# Coverage without an account

People Research is a public social-research workflow, not a private firehose. No social login, API key, trial, or paid search service is part of setup. Native endpoints, signed-out browser views, and local inference have different coverage. A provider can independently gate a feature by location, network, item, or quota. Name the feature and route you verified, not merely the platform. The host AI may have its own usage costs.

| Group | Sources | Free routes and limits |
|---|---|---|
| Major socials | YouTube, TikTok, Instagram, Facebook, Reddit, X, Threads, LinkedIn, Bluesky, Pinterest, Snapchat | Native public browser or connector first. Use `discover` where wired and `browser-plan` for exact URLs and site queries. Search/index hits are candidates until opened. The main speech batch supports YouTube, TikTok, Instagram and Facebook; Instagram/Facebook comments are not guaranteed anonymously. No DMs or private groups. |
| Communities and dev | Hacker News, GitHub, DEV Community, Stack Exchange, Lemmy, Mastodon, Discourse, Digg, Tumblr, Truth Social | Keyless HN, GitHub issues/PRs, Stack Exchange, Lemmy, optional DEV tags and Mastodon hashtag routes. Use public thread or forum RSS/JSON, signed-out browser, or index for the rest. GitHub discussions use public pages; no private repos. |
| Public media and messages | Vimeo, Dailymotion, Twitch, Rumble, SoundCloud, Telegram | Public pages and exposed media only. Caption/local ASR routes where the extractor can actually read audio. Telegram uses public named-channel `/s/` previews and no bot token; no private chats. |
| Finance, reviews and contextual evidence | Stocks, ETFs, crypto, StockTwits, Yahoo Finance, Polymarket, Trustpilot, Amazon reviews, Substack, Medium, DripStack, Meta Ads, Techmeme, arXiv, patents and public careers pages | `markets` reads anonymous Yahoo Finance, Stooq fallback or Coinbase spot. Use public discussion pages/index for commentary, not market prices as sentiment. Reviews/ads and contextual sources supplement socials; read only public evidence, not logged-in or paid-only views. |
| Other English-language platforms | Relevant public publications, forums and communities not named above | Use native search/feed or signed-out pages; discover primary links through the host index. `browser.js` intentionally restricts automated navigation to the named catalog, while a host browser can inspect other relevant public sites. |

## Runtime differences

- **Claude Duet:** [Cloud terminal first, browser last](DUET.md). Terminal-only checks do not measure cloud browser access. YouTube CLI discovery can also read initial public search results without yt-dlp; this does not install caption or media support.

- **Browser and terminal:** Use the strongest available public route for each feature. `setup.sh --whisper --browser` can prepare local inference and a fresh-profile browser if the host allows both. The browser runner doesn't use saved sessions. It returns candidate text/links, not complete posts or captions by assumption.
- **Terminal, no browser:** Native discovery/feeds, verified-link transcript batches, local ASR, market data, and the wired comment/slide collectors can still work. Native UI-only search, gated replies, or visual slide inspection remain unavailable without some other suitable host tool. Don't imply a JSON plan has already been executed.
- **Browser, no terminal:** Browse native pages, read captions and public visible text or use a currently free paste-link transcript form for eligible public videos. No local Whisper unless a separate host tool provides it.
- **Neither browser, terminal, nor usable network connector:** The agent can explain the workflow, but cannot set it up or do independent source research.

## Claude Duet cloud sample (December 2026)

With Limited mode and exact hosts approved, cloud-terminal YouTube search returned leads; automated traffic checks prevented the sampled video reads. Public TikTok links yielded two complete English transcripts (19 and 13 segments) via the bulk CLI. TikTok keyword search was empty. Dailymotion search returned leads, but no caption tracks were found in the sample. A known Bluesky account feed returned posts where general search failed. GitHub may use host-managed access; do not claim a fully anonymous transport based on a public result.

Terminal retest, December 29: Telegram's named public preview returned the newest five posts and five in-window matches for “update.” The YouTube channel RSS endpoint returned HTTP 503, distinct from working keyword discovery. The official Dailymotion subtitle list returned zero tracks on both videos in a direct CLI check; timed parsing is fixture-tested only. The Vimeo player refused the cloud request. The TikTok creator command returned 429 and remains unverified. Threads and Pinterest search were excluded from terminal crawling by site rules.

Public-link reads: one full body each from DEV, Bluesky, Mastodon and Lemmy matched the corresponding API responses. A direct GitHub issue lookup was denied by the session's repository policy even though search had worked. Public replies were available on all four tested community services; the CLI filters signed-out opt-outs and reports skipped items. These are sample results, not promises about every post.

In separate signed-out cloud browser tests, Instagram showed a caption, 11 comments and all four slides of one post; Facebook showed a post and four of six comments. Those are not terminal results. Duet refused the Reddit hostname. An archive, indexed link or browser success elsewhere does not prove direct Reddit access here. Do not bypass host refusals, sign-in requirements, throttling or challenges.

## Competitor scope checked

- [Last 30 Days, inspected `7b4eb89`](https://github.com/mvanhorn/last30days-skill/blob/7b4eb89/README.md): some routes are keyless; some depend on optional API keys, authentication or third-party tools. People Research covers the English-language source categories through the appropriate public routes, but does not call paid synthesis, offer paid proxy access, or claim parity inside account gates.
- [Agent Reach, inspected `8d9ecc1`](https://github.com/Panniantong/Agent-Reach/blob/8d9ecc1/README.md): compares on public social, GitHub, YouTube and web routes. Chinese-language platforms are intentionally excluded. Username hunting and account profiling tools are not the same use case.

## Signed-out smoke test (Dec 8, 2026)

The terminal ran with an empty HOME and no credentials in its environment; browser automation made fresh anonymous contexts. On that network:

- Terminal: retrieved YouTube discovery, timed captions and comments; Hacker News stories/comments; GitHub issues/PRs; DEV tag, Lemmy and Stack Exchange candidates; and X text via the public mirror. The inspected Reddit RSS route returned HTTP 404 and the Bluesky public endpoint returned HTTP 403, so both need alternate discovery there.
- Browser: public visible text on the tested GitHub, Hacker News, TikTok, and YouTube pages. The tested Instagram Reel exposed links but not useful text in that runner. The tested Facebook page showed a potential login gate. The tested Reddit/X browser routes did not yield verified content.
- Speech fallback: the public-URL provider returned timed segments on the checked TikTok, Instagram, and Facebook videos without sign-in. It is optional and quota-limited, not an availability promise. Source text and provider provenance are distinct.
- Markets: retrieved AAPL stock, SPY ETF, and BTC spot without API keys.

This is a sampled route test, not a statement that all available posts, search filters, comments, captions, or slides work anonymously. Other catalog entries are workflows with fallback routes, not verified platform-wide results.

## Trading and Research Desk

See [Research Desk](RESEARCH_DESK.md) for exact futures, continuous series, options, FX, rates, crypto derivatives, ETFs, and source-date controls. A no-key public futures page can return an expired snapshot; it is not a live exchange tick. Exact-contract availability, options chains, issuer docs, and holdings still depend on the originating host. Unsupported requests route to the original venue/issuer or another verified public source rather than a different product.

## TikTok trends and the Monid comparison

[Monid's Free Social API](https://freeapi.so/) lists a required free key, 50 calls/hour and 200/day across Reddit, TikTok and YouTube, and a 300/day total across all free tools. Its free endpoints include search, comments and available transcripts. [Rahul Singh's test of free TikTok search](https://x.com/rahul_singh07/status/2130370062418903186) reported relevance ordering and no date/sort parameters. Monid separately documents a [paid endpoint with date and sort options](https://monid.ai/blog/guides/tiktok-data-behind-an-ai-video-ad). This comparison applies to its Free Social API, not Monid's full catalog; we didn't create a Monid account or independently call that endpoint.

People Research's [trend workflow](TRENDS.md) ranks a verified public sample, not all of TikTok. Original links, date window, observation time, source route, and missing-result counts make a result inspectable even when only part of the sample is accessible.

The trend pipeline now applies across social sources, not just TikTok. A signed-out direct-page sample returned matching publish dates on YouTube, TikTok and X. The tested Instagram and Facebook permalinks did not expose matching dates to the terminal parser; use only a visible original-page date in the browser or an authorized connector, and otherwise report the gap. Coverage here is about the sampled items, not the whole platform.
