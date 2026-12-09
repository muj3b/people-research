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
