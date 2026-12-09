# Find what's new on TikTok

A relevant post isn't necessarily a recent post. To find new hooks, creator posts, or slideshow formats, define a date window, collect leads from different routes, then verify the original posts before ranking them.

```sh
node scripts/people-research.js trends \
  --query 'portable blender' --query '#portableblender' \
  --days 7 --sort views --limit 12

node scripts/people-research.js trends --file tiktok-posts.jsonl \
  --since 2026-12-01 --until 2026-12-08 --sort likes
```

- **Discover:** On TikTok, use date or sort controls if visible and note what was applied. Try different topic/hashtag queries, relevant public creator feeds, date-bounded web search, and TikTok's [Creative Center](https://ads.tiktok.com/creative/creativeCenter/trends) for regional signals. Search snippet dates are leads, not publish dates. The CLI's native search is discovery only, not a server-side date filter or a keyword firehose. Use `--url` or `--file` to bring in original links discovered elsewhere; omit `--query` to avoid starting with native search.
- **Verify:** The CLI checks original TikTok post metadata when it can, including for `/photo/` links. It deduplicates by TikTok post ID, rotates through query batches, stops a native route on an explicit block or rate limit, and reports deferred, unknown-date, and out-of-window counts. `--days 7` includes today and the previous six UTC dates; explicit endpoints are inclusive UTC dates.
- **Rank:** `newest`, `likes`, or `views` apply only to matched, dated posts in your sample, with missing metrics last. Include the size of the sample and when metrics were observed. Lifetime views on a recent post are not views gained this week. Don't call the sample a platform-wide ranking. Re-check topic relevance before drawing conclusions.
- **Read the hook:** Once you've shortlisted posts, use actual timed speech for spoken hooks, opening frames for visual hooks, and ordered slides for carousels. Don't substitute the post description for any of those. Include original links and explain which platform route you used.

If the CLI route is unavailable, open the same original public post through a signed-out browser or an authorized public connector. You can do the whole workflow in the browser, or record what you actually observed for local ranking. `--file` accepts one URL or JSON object per line. Optional browser observation example (illustrative fields, not live evidence):

```json
{"url":"https://www.tiktok.com/@creator/video/1234567890123456789","route":"tiktok_post_browser","date":"2026-12-07","observedAt":"2026-12-08T21:30:00Z","likes":80,"views":2000}
```

The CLI identifies these as **supplied browser observations**, not independent revalidation. Only use that route label for data read on the matching original page. Use `null` for unknown counts/dates; don't guess to make a ranking. Use the same route and region across samples when comparing them.

## Optional TikTok slideshow discovery fallback

For slideshow-only discovery, first try public topic or hashtag search and the native Photos filter if it is visible. Only promote matching public TikTok `/photo/` posts as leads; if Photos is unavailable, filter original links found by other public routes.

If you already have TikTok Photo search pages from [Rahul Singh’s UGC Kit](https://github.com/suparahul/ugckit) (`searches/photo.<keyword>.p<N>.json`, with an `item_list`), you can import them locally instead of starting discovery over:

```sh
node scripts/people-research.js import-tiktok-photo \
  --photo-export ./searches/photo.my-topic.p0.json \
  --photo-export ./searches/photo.my-topic.p1.json > slideshow-leads.txt
node scripts/people-research.js trends --sources tiktok --file slideshow-leads.txt --days 30 --sort views
```

The importer reads up to 20 pages per run and emits only deduplicated public-post **candidate permalinks**, not signed image URLs, captions, export dates, or metrics. If you have over 100 unique links, split the output into batches of at most 100 for `trends`. Verify availability, subject, original publish date and metrics there; use the native carousel or `slides --url` to inspect ordered slides. Imported results don't count as reviewed evidence by themselves, and relevance ordering is not recency. No export handy? Keep using the public routes above. The upstream export workflow can cost money; this skill does not call Monid or TikHub, need a key, or buy anything.

## Same date window across social platforms

```sh
node scripts/people-research.js trends --query 'Spotify Wrapped' --days 7 \
  --sources youtube,tiktok,instagram,facebook,reddit,x,threads,bluesky,linkedin --sort newest
node scripts/people-research.js trends --query 'indie game launch' --sources all --sort views --days 14
node scripts/people-research.js trends --file verified-posts.jsonl --since 2026-12-01 --until 2026-12-08
```

Query mode defaults to the nine major socials above; `--sources all` also routes through supported public communities and smaller platforms. Link-only mode infers platforms from supported permalinks. The older explicit `--sources tiktok` mode remains compatible with the TikTok-specific output above. Other platforms and custom forums can follow the same host browser workflow even when the CLI has no native adapter.

A feed, search result, or snippet supplies **leads**, not proof of publication date. The CLI looks for metadata tied to the exact original item. For a login wall, repost, redirect, or ambiguous date, it records the gap. Use the emitted native and date-bounded index hints, then read the original if available. A browser or an already authorized connector can record real observations with `route: "original_browser"` or `"original_connector"`, an exact `url`, date, ISO `observedAt` and any displayed `likes`/`views`; these are labeled supplied observations rather than independently rechecked. Don’t count private or restricted results as public mode coverage.

`newest` can compare timestamps across platforms. `likes` and `views` rank **within each platform**, place missing engagement last and never substitute reactions/comments for likes or compare lifetime counts to recent growth. Cite a relevant sample, not every public post. Use timed speech or ordered slides separately for hook analysis.
