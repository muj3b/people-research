# Optional personalized feeds

Public research is the default, even if the browser happens to be signed in. Use a personalized feed only when the user requests their feed or explicitly agrees to include it for this task. A request like “what's trending on TikTok?” does not opt in; “what's showing up on my TikTok For You page?” does. Use only the requested platform and account. One job's opt-in does not carry over.

1. Use the host's native browser, under its platform and account permissions. Prefer the user-designated tab if explicitly supplied; otherwise use a task tab in the authorized profile. Confirm from visible UI that the account is already signed in and the intended feed is active before reading posts. Don't infer either from the URL or from a tab label alone. If the user signs in on their own, use the session only after they authorize the feed. Never ask for a login to run public research, log in for the user, change accounts, import profiles, inspect cookies, tokens, headers, storage or network traffic, or bypass a gate. No paid service is needed.
2. Use TikTok **For You**, X **For you** (not Following), or the main recommendation surfaces on Instagram and YouTube Home. Use other platforms' native feed UI only when requested and the host can confirm the corresponding signed-in recommendation surface; the CLI audit currently supports the four named routes. Don't substitute search, Explore, Following, Subscriptions, a signed-out view or another person's feed. If the right session or surface isn't available, mark it unavailable. Continue with public routes only if those are in scope; a feed-only request must not return public results as if they came from the feed.
3. Read a consecutive window in the feed's displayed order, normally the first 30 visible cards or until ten minutes, whichever comes first. Set a smaller limit for a quick look; for a broader request, the audit allows up to 100 cards in that window. Count visible cards in the window, including skipped off-topic items, ads or duplicates, but do not record private, promoted or irrelevant material as evidence. Record each retained public item's position and UTC observation time. Open the original public permalink and actually inspect the relevant content (text, speech or slides); a thumbnail, headline-only candidate or preview is a lead, not reviewed evidence. If public visibility cannot be verified, don't cite or export it. Stay read-only: no likes, follows, messages, publishing, setting changes, deliberate feed training or bulk background collection. Ordinary viewing may still affect recommendations or watch history. Stop at a login prompt, challenge, rate limit, end of feed, user stop or the agreed budget. Never send feed contents or signed-in state to a third-party extractor.
4. Report which surface was used, when, how many cards were seen, how many distinct public posts were actually reviewed, and why sampling stopped. A post's position is not its publish date: verify dates on the originals for any recency claim. Keep personalized findings separate from public search results; if the same post is cited twice, count it once in any combined total. Do not count feed posts toward public-search depth. This is a session-specific sample, not a ranking of what the platform or the public thinks.

## Optional offline receipt

Browser-only hosts can follow the same steps without the CLI. The CLI only provides a handoff and audits supplied observations; it doesn't open any browser, verify account state or collect data itself.

```sh
node scripts/people-research.js feed-plan --personalized --sources tiktok
node scripts/people-research.js feed-sample --personalized --sources tiktok --file feed.jsonl
```

Use the same `--limit` with both commands if customizing the default. Save only minimal public evidence, in task-local scratch. Copy clean canonical permalinks, without share/tracking parameters (keep `v` for YouTube watch URLs). Do not save session data, account identity, raw page snapshots, private links, DMs, watch history or full media. Example JSONL, using synthetic post IDs and times:

```jsonl
{"session":"confirmed","surface":"For You","startedAt":"2026-01-01T12:00:00Z","endedAt":"2026-01-01T12:04:00Z","stopReason":"budget","cardsSeen":6}
{"position":3,"url":"https://www.tiktok.com/@example/video/1234567890123456789","type":"transcript","observedAt":"2026-01-01T12:02:00Z","status":"reviewed","public":true,"note":"The speaker compares costs after three months of use."}
```

If no session is usable, record only a header with `session: "unavailable"`, `cardsSeen: 0`, no `surface`, the UTC timestamps, and a reason such as `no_session`, `browser_unavailable`, `wrong_surface` or `login_required`. Use `challenge`, `rate_limited` or `user_stopped` where applicable. The receipt omits note text and deduplicates reviewed post IDs; remove scratch when the job ends unless the user requests a public ledger.
