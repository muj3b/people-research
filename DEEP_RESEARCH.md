# Deep research without counting link dumps

For a substantive open-ended question, People Research aims to **review 50+ distinct, relevant original posts** across the appropriate public socials and communities, then answers in the user's requested format. 50 is a depth target, not permission to pad with irrelevant posts, comments, reposts, snippets, or fabricated results.

```sh
node scripts/people-research.js deep-plan --query 'What do people regret about this product?' --sources all
node scripts/people-research.js deep-sample --file observations.jsonl --targetPosts 50
node scripts/people-research.js deep-sample --file observations.jsonl --sources x,instagram --entity 'exact brand'
```

The planner emits native and index routes plus opposing and comparison queries. Use them with discovery, transcript, slide, comment and browser routes. `deep-sample` audits the supplied observations after collection. It is not an autonomous scraper or an independent verifier of analyst notes. Append to the same local JSONL across batches for an inspectable count. For a narrow request use the requested sources and depth, not a blanket sweep.

Each line can carry `url`, `status` (`candidate`, `reviewed`, `blocked`, `unavailable`, `out_of_scope`), `type` (`post`, `transcript`, `carousel`, `audio`, `visual`, or `comment`), `observedAt` (full ISO timestamp), a short `text` excerpt or observation from the actual item, and `route`. `original_page`, `original_browser`, `original_connector`, and `native_feed` are for actual original content, never index snippets. Use `verified_transcript`, `verified_slides`, or `verified_original_media` only after matching the media to the actual item and checking the requested content. For an ambiguous named subject, set `entityMatch` to `confirmed`, `ambiguous`, or `mismatch` and include a concise `identityBasis` for confirmations, such as a verified handle or a link to the brand's own domain. Search relevance alone is not identity evidence. Don't save private material, cookies, access tokens, or full media dumps.

The ledger counts one original post even if it has many slides, transcript segments or copies. Comments, discovery-only hits, blocking, and missing content are reported separately. Keep the 50+ goal in proportion: show the actual count and route gaps instead of inventing coverage. If you use a third-party transcript route on a public video, record the provider in your evidence notes; it isn't the same as publisher-supplied captions.

## What X feedback changed

- [Wrong-brand matches](https://x.com/justabdulraouf/status/2130032285462499811): this tester reported that only four of the first twenty X results matched their brand. The fix is an entity-verification step and a separate unresolved queue, not a promise that search results start clean. The post does not establish which paid or free endpoints were used for those results.
- [Creator history and comments](https://x.com/JohnArtunkal/status/2130464495860645955): this was a feature question, not proof of an outage. Follow the creator’s real public feed and record the actual date range and comments read. A gated or capped tail is not a complete archive.
- [Setup disclosure](https://x.com/Buggsbaniya/status/2130254073815592966) and [data origin](https://x.com/xeduardmur/status/2130389701722788172): show the route used and whether the original was read. This repo doesn't require email, signup, or API keys. The default path does not send URLs to a transcription provider; any such fallback is explicit, optional, and limited to verified public links.
- [Old TikToks ranking as trends](https://x.com/rahul_singh07/status/2130370057268244920): see the date-verified [trend workflow](TRENDS.md). User reports are evidence of the reported experience, not universal benchmarks.

An explicitly requested [personalized feed](PERSONALIZED_FEEDS.md) is a separate sample. Keep its observations out of the public ledger. `native_feed` in the public ledger describes a public feed, not signed-in recommendations.
