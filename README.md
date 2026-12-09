# 🔍 People Research

![Free](https://img.shields.io/badge/free-$0-brightgreen) ![No repo login](https://img.shields.io/badge/repo%20login-none-blue) ![No API keys](https://img.shields.io/badge/API%20keys-none-blue)

I kept hitting a paywall.

Every research tool I opened wanted a key, a login, or money at some point. So I built the version I wanted to use. This one is free, and it stays free.

<p align="center">
  <img src="intro.gif?v=3" width="900" alt="People Research intro: free, no login, no keys, comments, transcripts, videos, slides, versus Last 30 Days, Agent Reach, Sherlock, Maigret, and Social Analyzer">
</p>

## Start in one step

Paste this into an AI agent with browsing or terminal access. The agent does the setup and gives you a receipt.

```text
Set up People Research from https://github.com/muj3b/people-research now. Do the work in your own workspace, not in my account or by giving me commands to run. Read the repo’s SKILL.md. People Research’s default is deep English-language research across public social media and communities, unless I ask for something narrower. Find out what people actually say in posts, comments, videos, podcasts, and slides. Research stocks, ETFs, futures, options, FX, rates, spot crypto and perpetuals too when relevant. Keep quotes, settlement, prices/odds and public sentiment separate. Do not search Chinese-language platforms.

No login, saved cookies, API keys, paid tools, trials, or new accounts. If you can run commands, clone the repo or unpack a fresh main ZIP and run `sh scripts/setup.sh --whisper`; it checks for compatible tools that are already installed. Run `node scripts/people-research.js doctor --live`. Use your own signed-out browser for native pages. If you have a terminal but no browser tool, additionally try `sh scripts/setup.sh --browser` for the optional clean browser runner. If browsers are unavailable, keep the keyless terminal collectors and use public feeds, primary links, and media fallbacks. If you have only a browser or web tools, follow SKILL.md directly. If you have neither tools nor network, don't pretend you installed or verified anything.

Never stop just because your installed copy lacks a feature. Check the latest public GitHub main and SKILL.md; older clones can compare their SHA with `git ls-remote https://github.com/muj3b/people-research refs/heads/main`. Refresh a clean agent-owned checkout or use a separate current copy if editable files exist. Try a bounded public alternative and test one known example, even if you cannot update. Report the remaining gap, not fake success. Do not make arbitrary installs or change accounts/settings to repair a route.

On research jobs: build varied query batches, favor platform-native search/feeds and native captions, and keep track of each requested platform. On a miss, try the signed-out browser and the web index, verify original posts, then try the appropriate public feed, embed, mirror, local Whisper, or a free public-link transcription form if suitable. Use those forms only for verified public media and only if currently free without signup. Do not bypass restrictions, send private URLs outside the host, call descriptions transcripts, or report complete coverage when a source is gated. Read real comments and ordered slides where accessible. Cite permalink evidence and timestamps, include disagreements, and distinguish facts, firsthand experience, and prices. Never reduce the brief to whichever one platform is easiest.

Before saying ready, report the setup mode/location (or this chat only), a live result such as actual post text or timed speech, whether local Whisper and the browser are available, and any unsigned-access gaps. Then wait for my question.
```

Browser-only, terminal-only, and combined setups all have their own workflow. No repo account, social login, API key, or paid data service is required. Public availability varies by platform and network.

## How it works

You ask a question. Anything. A product, a trend, a topic you care about.

By default it researches people across English-language public socials, starting with the big platforms and extending to forums, communities, reviews, and creator media. It narrows when you ask it to. Stocks, ETFs, futures, options, FX, rates, spot crypto, and perpetuals have public read-only routes. [Research Desk](RESEARCH_DESK.md) explains freshness, fallbacks, evidence tools, and the offline tabs. [See platform routes and limits](COVERAGE.md).

You get a brief you can actually read. Evidence, with links, in plain language, including when sources disagree.

## What you get

- Batched discovery and transcript collection with per-item outcomes.
- Native captions first, with optional local Whisper or a public-URL transcription provider on eligible videos.
- Primary posts, comments, and ordered slides through the native platform when available.
- A cited brief that separates firsthand evidence, disagreement, and coverage gaps.

## What a result looks like

> **Should you buy the base iPhone 17 or the Pro?**
>
> Most people say buy the base. It finally has the same 120Hz screen as the Pro, and most owners say they are happy with it.
>
> The other side: the Pro is better if you need the better camera, battery, and cooling, and some owners say the aluminum Pro scratches more easily.
>
> Sources: a TikTok creator video, a YouTube review and its comments, LinkedIn posts, Hacker News threads, and Quora answers, all linked in the full brief.

## One honest note

No repo account or API key is required. Some sites limit anonymous search, comments, or media access. The agent uses its signed-out browser or a keyless fallback, then reports the gap if neither works. Nothing should submit private URLs or credentials to a third-party provider. No browser, terminal, or connector means a chat-only AI cannot run the workflow by itself.

## What's inside

- `SKILL.md`: the full skill your AI follows
- `scripts/setup.sh`: portable setup and doctor
- `scripts/people-research.js`: discovery, transcript and comment batches, slides, and market data
- `scripts/browser.js`: optional fresh-profile browser batches
- `COVERAGE.md`: exact platform scope, competitor references, and anonymous limits
- `SETUP_PROMPT.md`: the one prompt to copy
- `intro.gif`: the intro animation above

## Find this repo by searching

free people research, free social media research, social media comment research, video transcript research, TikTok comment research, YouTube transcript research, Reddit research, free AI research skill, AI agent research tool, people research skill, open source research agent, no API key research, no login research tool

License: MIT. See [LICENSE](LICENSE).

Paste the prompt above. Ask it something you actually care about.
