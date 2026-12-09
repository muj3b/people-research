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
Set up People Research from https://github.com/muj3b/people-research now, using your own workspace and tools. I want you to do the setup, not give me commands to run.

If you have a terminal, clone the repo (or download and extract the latest main ZIP) into your own workspace, read SKILL.md, then from the repo root run `sh scripts/setup.sh --whisper` and `node scripts/people-research.js doctor --live`. Keep the setup location for later tasks. Do not use sudo, global installs, paid services, API keys, or new accounts. If optional tools cannot install, keep what works. If you cannot run a terminal at all, read SKILL.md on GitHub and follow its browser/connector mode instead of pretending you installed it.

Exercise your available search/browser/connector routes too: check at least one real social post or video and say what you actually retrieved (e.g. post text or timed captions, not just a search snippet). For platforms you cannot test, say untested or blocked, not supported. Check if you can persist the workflow in your workspace; if not, say it is available in this chat only.

For future research, use the requested socials, search in batches, dedupe real URLs, and read the actual post, comments, transcript, or ordered slides. Start with native connectors/pages/captions. On a miss, try the documented fallbacks, including local Whisper on public media when permitted and available. For private or gated content, stop that route; use only existing user-authorized sessions if allowed. Never send private URLs to a provider. Disclose any platform gaps; don't silently swap sources or call metadata a transcript.

Finish with a short setup receipt: working mode and location (or chat-only), what you tested live, optional tools unavailable, and anything only I can authorize. Then wait for my first research question.
```

A browser-only agent can follow the workflow but cannot install Whisper. Results depend on the tools and account access your agent actually has.

## How it works

You ask a question. Anything. A product, a trend, a topic you care about.

It searches the requested sources: YouTube, TikTok, Reddit, X, Instagram, Facebook, Threads, LinkedIn, Bluesky, Hacker News, and forums. Some routes use your agent’s browser or existing connectors.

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

No repo account or API key is required. Some sites limit anonymous search, comments, or media access. The agent can use an existing, authorized browser session or report the gap. Nothing should submit private URLs or credentials to a third-party provider. No browser, terminal, or connector means a chat-only AI cannot run the workflow by itself.

## What's inside

- `SKILL.md`: the full skill your AI follows
- `scripts/setup.sh`: portable setup and doctor
- `scripts/people-research.js`: discovery, transcript batches, slides, and HN comments
- `SETUP_PROMPT.md`: the one prompt to copy
- `intro.gif`: the intro animation above

## Find this repo by searching

free people research, free social media research, social media comment research, video transcript research, TikTok comment research, YouTube transcript research, Reddit research, free AI research skill, AI agent research tool, people research skill, open source research agent, no API key research, no login research tool

License: MIT. See [LICENSE](LICENSE).

Paste the prompt above. Ask it something you actually care about.
