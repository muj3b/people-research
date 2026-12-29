# 🔍 People Research

![Free](https://img.shields.io/badge/free-$0-brightgreen) ![No repo login](https://img.shields.io/badge/repo%20login-none-blue) ![No API keys](https://img.shields.io/badge/API%20keys-none-blue)

I kept hitting a paywall.

Every research tool I opened wanted a key, a login, or money at some point. So I built the version I wanted to use. This one is free, and it stays free.

<p align="center">
  <img src="intro.gif?v=3" width="900" alt="People Research intro: free, no login, no keys, comments, transcripts, videos, slides, versus Last 30 Days, Agent Reach, Sherlock, Maigret, and Social Analyzer">
</p>

## 🚨 Send this prompt to your bot agent

```text
Set up People Research from https://github.com/muj3b/people-research. Read SKILL.md and set it as your default for questions about people: named public figures or creators, what people say or do, reviews, communities, and trends. No magic words needed. Follow any narrower scope I give you. Keep private people’s sensitive information out. If your host supports persistent skills, register it through the normal skill mechanism; otherwise use it by default in this chat and tell me that’s the scope.

Do the setup yourself. Use free public routes by default: no new accounts, saved cookies, API keys, paid tools or trials. In Claude Duet, follow DUET.md: cloud terminal first, then public web search and page fetch, signed-out cloud browser last. For direct access, use Settings > Account > Network access > Limited and approve only required public hosts. Never connect a personal computer. In other hosts with a terminal, use a clean repo copy or main ZIP, run sh scripts/setup.sh --whisper and node scripts/people-research.js doctor --live. If needed, use the signed-out browser option in SKILL.md. Browser-only? Follow SKILL.md directly. If an old install lacks a feature, check current main without overwriting local edits. Don’t claim setup or live access without testing it.

If I explicitly ask for my For You page or another personalized feed, use only my already-signed-in native browser session. Keep that sample separate from public research. Never request, export or reuse login details. If the session or feed is unavailable, tell me and use public routes only if they fit my request.

For deep research, aim to actually review 50+ distinct, relevant original posts across the applicable public socials and communities, not 50 search hits. Use the format, length, and scope I asked for. Go narrower if I ask; report the real count if access or relevant material runs short.

On research jobs, read original public posts, comments, timed speech and ordered slides when available; cite links and timestamps. For trends on any social platform, verify the original publish dates and sort the verified sample, not the first relevance hits. Try a documented public alternate route on a miss; report any remaining gaps. Keep quotes and market data separate from opinion. Follow SKILL.md for the full workflow.

Then give me a short receipt: what you set up, one verified live result, and any limits. Wait for my first question.
```

## How it stacks up

| Tool | Free setup | Best at | Where People Research is different |
| :--- | :--- | :--- | :--- |
| **People Research** | **$0 · no account, key, or repo usage quota** | Cited research from posts, comments, transcripts, and slides | Date-checked social samples, multiple public routes, and read-only market data alongside what people actually said |
| [Monid Free Social API](https://freeapi.so/) | $0 with a key; 50 calls/hour, 200/day for its social tier | One structured API for Reddit, TikTok, and YouTube | No Monid account or quota here. Compare dated TikTok posts by newest, likes, or views without buying a filter. |
| [Last 30 Days](https://github.com/mvanhorn/last30days-skill) | Free core; some routes need optional keys or sign-in | Cross-source briefs on what’s happening now | Choose your own date window and inspect actual speech, slide order, or market context for the same question. |
| [Agent Reach](https://github.com/Panniantong/Agent-Reach) | Free tooling; some connectors need credentials or extra setup | Giving agents tools to reach many platforms | A research workflow on top of discovery: sources, timelines, disagreements, and a cited brief. |
| [Sherlock](https://github.com/sherlock-project/sherlock) · [Maigret](https://github.com/soxoj/maigret) · [Social Analyzer](https://github.com/qeeqbox/social-analyzer) | Free open-source tools | Finding or analyzing profiles | Different job: research what people said, not which sites a username appears on. |

This compares workflows, not speed or completeness. No People Research meter, credits, or daily call allowance. Your agent and the source sites can still have limits. [See supported routes and tested gaps.](COVERAGE.md)

You can also ask it to read **your** For You feed (or a similar home feed) if you’re already signed in and your agent can use that browser. It’s opt-in, and it won’t pass off your recommendations as what everyone is seeing. [How feed sampling works.](PERSONALIZED_FEEDS.md)

## Aside Browser

Keep your existing Aside integrations and host-specific skill instructions. Use the platform readers available in Aside first. If your setup has a separate host wrapper, update the upstream bundle without replacing that wrapper. Duet’s network settings and terminal commands are not required for Aside.

## Claude Duet: cloud only

Use [the terminal setup](DUET.md) before trying the browser. Under **Settings > Account > Network access**, keep **Limited** and approve only the exact hosts you need. No personal computer or social account is needed for public routes. In the cloud checkout, put public video links in `videos.txt`, one per line, then run:

```sh
NODE_USE_ENV_PROXY=1 node scripts/people-research.js bulk --file videos.txt --query 'public libraries' --sources youtube,tiktok,dailymotion --pages 1 --limit 5 --maxItems 10
```

For direct post text or replies, pass a file of public permalinks to `posts --file post-urls.txt` or `comments --file post-urls.txt --limit 5`. For public Telegram previews use `discover --sources telegram --channel telegram --query update --days 365`. See [the Duet guide](DUET.md) for supported hosts and scope.

This returns separate search leads, timed transcripts where available, duplicates, missing readers and remaining URLs. In our Duet test two known TikTok videos returned full speech tracks; YouTube search returned leads but the sampled video pages hit a check. Duet refused the Reddit host. [See live coverage and limits](COVERAGE.md). A successful unit test isn't proof a site is available.

**What a result means:** YouTube discovery is not a transcript. For supported MIT OCW lectures, use [publisher captions](DUET.md#timed-captions-directly-from-a-publisher). For historical text, use the licensed YouTube archive. Optional web-index results are links only. Anonymous Reddit collection is disabled: RSS was retired and automated access needs approval. None of these commands requires signing in.

## Try it on something real

- **“Find the best TikTok hooks about my niche from the last seven days.”** Get a dated sample sorted by views, with the opening lines or slides linked to the original posts. Old and undated hits don’t sneak into the rankings.
- **“What do owners regret about buying this?”** Start with public discussion threads, TikTok clips, and YouTube reviews. Read the actual comments and transcripts, link the receipts, and show where owners disagree.
- **“What are people saying about NVDA before earnings?”** Pull the public discussion and the market snapshot. Keep claims, sentiment, and prices separate.

Give your agent a link or a question. For deep research it aims to read **50+ relevant original posts**, not just gather 50 links, and gives you the brief, table, or answer you asked for. It tells you the actual count if it comes up short. [How the count works.](DEEP_RESEARCH.md)

**Built for the “mostly older posts” problem.** [Rahul’s Monid thread](https://x.com/rahul_singh07/status/2130370057268244920) spells it out: relevance isn’t recency. People Research checks original post dates, keeps undated hits aside, and ranks only the sample it could verify. [See the cross-platform trend workflow and CLI.](TRENDS.md)

[Full skill](SKILL.md) · [Research Desk and markets](RESEARCH_DESK.md) · [Setup prompt](SETUP_PROMPT.md)

**Already have slideshow search results?** [Import existing UGC Kit Photo exports](TRENDS.md#optional-tiktok-slideshow-discovery-fallback) as TikTok leads. People Research won’t call the paid provider or ask for a key.

## Find this repo by searching

free people research, free social media research, social media comment research, video transcript research, TikTok comment research, YouTube transcript research, Reddit research, free AI research skill, AI agent research tool, people research skill, open source research agent, no API key research, no login research tool

License: MIT. See [LICENSE](LICENSE).

Paste the prompt above. Ask it something you actually care about.
