# Research Desk

Free, read-only public market and social research. No orders, finance logins, API keys, subscriptions, or claims of trade-ready market data. A host AI can use these commands or follow the same verified primary-source workflow from its browser if it cannot run commands.

## Market tools

```sh
node scripts/people-research.js trading \
  --symbol FUTURES:ESH2027 --symbol FUTURES:ES1! --symbol FUTURES:BTC-25DEC26 \
  --symbol STOCK:AAPL --symbol ETF:SPY --symbol OPTIONS:BTC --symbol OPTIONS:SPY \
  --symbol CRYPTO:BTC --symbol PERP:BTC --symbol FX:USD/EUR --symbol RATES:DGS10 \
  --symbol HOLDINGS:IVV --symbol FILINGS:AAPL --symbol HISTORY:ES1! --seconds 90
```

- **Futures:** Ask for a full contract code plus year, such as `ESH2027`. Root aliases are explicitly continuous references; `ES1!` isn't tradeable. The public futures listing route checks symbol and expiry. TradingView snapshots without a verified last-trade time do not claim one; stale offers are flagged. Look up tick/multiplier in linked exchange specs and current margin with the exchange and broker. Listed Deribit dated contracts expose venue timestamps and instrument metadata when available.
- **History:** Public available daily chart series or `roll-chart --file selected-contract-bars.jsonl`. For the latter supply `{ "date":"2026-12-08", "contract":"ESZ2026", "close":7000 }` for the actual selected contract each day. Roll gaps are shown and not normalized into returns. A provider's continuous history is not exact-contract history or assumed back-adjusted.
- **Options:** `OPTIONS:BTC` or `OPTIONS:ETH` uses public Deribit data. `OPTIONS:SPY` tries public equity-option data and hands off to a public delayed quote table if gated. `--expiry YYYY-MM-DD` filters an expiration. Last trade times are not bid/ask times. Report stale/limited routes rather than approximating an options board.
- **Crypto, FX, rates:** Spot quotes, derivative funding/open interest, daily currency references, and public FRED Treasury and policy series are separate. Rates aren't bond prices; for an individual bond use its exact CUSIP/ISIN and a verified FINRA or issuer source, with date and units. Do not imply coverage of broker inventory or all exchanges.
- **Holdings/filings:** `HOLDINGS:IVV` uses the issuer CSV when accepted; other supported issuers link to public disclosures. `overlap --before fund-a.jsonl --file fund-b.jsonl` computes lower-bound weight overlap from supplied, matched ticker data. `FILINGS:AAPL` also takes a verified CIK. Use EDGAR or issuer IR for actual 10-K/10-Q/8-K text and public earnings-call recordings/transcripts. Do not report gated filings or earnings speech as downloaded. Fees in the tool are reference values; confirm current prospectus.
- Unsupported symbols return a resolution path. For other asset classes, confirm exchange or issuer, report contract date/identifier and quote freshness, and cite original documentation. A stale or gated price is an explicit result, not permission to present a live proxy.

Save the JSON output from `trading` as `markets.json` if desired. For a dashboard, write `{ "title":"My research", "market":[...], "evidence":[...], "coverage":[...], "rolls":[...] }` as `desk.json`; each property except the title uses command results or supplied verified records. Run `node scripts/people-research.js dashboard --file desk.json > desk.html` and open the generated file. The desk is offline with keyboard-accessible tabs and no trading actions. Options and holdings rows can be inspected in their tabs; history charts plot available close series and break at supplied rolls.

## Evidence and operations

| Command | What it does |
|---|---|
| `research --file evidence.jsonl` | Report by platform, claim and stance; add `--format csv` for CSV. The JSON output keeps permalinks, timestamps, slide order, source provenance, speaker labels, and actual comment sampling counts when supplied. It flags identical normalized excerpts across sites and suggests counter-searches when a supported claim lacks dissent. |
| `audit --file evidence.jsonl` | Create direct audit links, including timestamp jumps on YouTube. Opens are performed by your agent or by clicking the link. Local quote matches are not live revalidation. |
| `compare-transcripts --file transcripts.jsonl` | Compare the first two aligned `{text}` records; flag substantial wording disagreement. Compare both to audio before quoting. |
| `speakers --file segments.jsonl --before speaker-track.jsonl` | Align timed `[start,end]` segments to supplied or host-verified speaker intervals. It does not perform automatic diarization and never guesses overlapping speaker names. |
| `slide-ocr --dir ordered-images` | Run existing Tesseract on `01.png`, `02.png`, etc. Use native slide order and inspect actual images; if Tesseract is missing use host vision. |
| `changes --before last-run.jsonl --file this-run.jsonl` | Diff stable record IDs; missing from a new sample does not mean deleted. |
| `coverage --live --sources youtube,tiktok,reddit` | Probe keyless discovery and log signed-out browser observations from a JSONL `--file`. Untested routes stay untested. |
| `update` / `update --apply` | Check main or fast-forward an unmodified canonical `main`; preserve user changes and diverged branches. For reproducibility pin an explicit verified commit. |
| `recover --query 'Mar 2027 crude futures'` | Check the installed revision and return a bounded next-route plan. The agent still verifies the official source and actually runs the plan. |

Evidence JSONL example:

```json
{"id":"stable-item-1","url":"https://www.youtube.com/watch?v=jNQXAC9IVRw","platform":"youtube","type":"transcript","text":"All right, so here we are, in front of the elephants","quote":"in front of the elephants","timestamp":1.2,"stance":"neutral","evidenceType":"firsthand","provenance":"platform captions"}
```

Analyst labels are not an automated truth detector. Categorize firsthand experience, expertise, sponsorship, reposts and speculation while keeping the original provenance. Use `commentSample: {"read":8,"sort":"Top","reportedTotal":50}` on comment records if positively observed. Use `--checkpoint scratch.json --maxItems 4 --seconds 90` for bounded market lookups, discovery query groups, or native/local transcript batches. A deadline caps launching new items; a current ASR operation may finish afterward. Scratch caches contain selected public results, expire by default, and must use identical inputs/options. `transcripts --localOnly --whisper` disables the external transcript provider and uses local ASR after keyless platform captions. Native search still uses public networking; local-only isn't offline mode.
