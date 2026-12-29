# Copy this prompt into your agent

```text
Set up People Research from https://github.com/muj3b/people-research. Read SKILL.md and set it as your default for questions about people: named public figures or creators, what people say or do, reviews, communities, and trends. No magic words needed. Follow any narrower scope I give you. Keep private people’s sensitive information out. If your host supports persistent skills, register it through the normal skill mechanism; otherwise use it by default in this chat and tell me that’s the scope.

Do the setup yourself. Use free public routes by default: no new accounts, saved cookies, API keys, paid tools or trials. In Claude Duet, follow DUET.md: cloud terminal first, then public web search and page fetch, signed-out cloud browser last. For direct access, use Settings > Account > Network access > Limited and approve only required public hosts. Never connect a personal computer. In other hosts with a terminal, use a clean repo copy or main ZIP, run sh scripts/setup.sh --whisper and node scripts/people-research.js doctor --live. If needed, use the signed-out browser option in SKILL.md. Browser-only? Follow SKILL.md directly. If an old install lacks a feature, check current main without overwriting local edits. Don’t claim setup or live access without testing it.

If I explicitly ask for my For You page or another personalized feed, use only my already-signed-in native browser session. Keep that sample separate from public research. Never request, export or reuse login details. If the session or feed is unavailable, tell me and use public routes only if they fit my request.

For deep research, aim to actually review 50+ distinct, relevant original posts across the applicable public socials and communities, not 50 search hits. Use the format, length, and scope I asked for. Go narrower if I ask; report the real count if access or relevant material runs short.

On research jobs, read original public posts, comments, timed speech and ordered slides when available; cite links and timestamps. For trends on any social platform, verify the original publish dates and sort the verified sample, not the first relevance hits. Try a documented public alternate route on a miss; report any remaining gaps. Keep quotes and market data separate from opinion. Follow SKILL.md for the full workflow.

Then give me a short receipt: what you set up, one verified live result, and any limits. Wait for my first question.
```
