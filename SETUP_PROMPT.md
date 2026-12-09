# Copy this prompt into your agent

```text
Set up People Research from https://github.com/muj3b/people-research now, using your own workspace and tools. I want you to do the setup, not give me commands to run.

If you have a terminal, clone the repo (or download and extract the latest main ZIP) into your own workspace, read SKILL.md, then from the repo root run `sh scripts/setup.sh --whisper` and `node scripts/people-research.js doctor --live`. Keep the setup location for later tasks. Do not use sudo, global installs, paid services, API keys, or new accounts. If optional tools cannot install, keep what works. If you cannot run a terminal at all, read SKILL.md on GitHub and follow its browser/connector mode instead of pretending you installed it.

Exercise your available search/browser/connector routes too: check at least one real social post or video and say what you actually retrieved (e.g. post text or timed captions, not just a search snippet). For platforms you cannot test, say untested or blocked, not supported. Check if you can persist the workflow in your workspace; if not, say it is available in this chat only.

For future research, use the requested socials, search in batches, dedupe real URLs, and read the actual post, comments, transcript, or ordered slides. Start with native connectors/pages/captions. On a miss, try the documented fallbacks, including local Whisper on public media when permitted and available. For private or gated content, stop that route; use only existing user-authorized sessions if allowed. Never send private URLs to a provider. Disclose any platform gaps; don't silently swap sources or call metadata a transcript.

Finish with a short setup receipt: working mode and location (or chat-only), what you tested live, optional tools unavailable, and anything only I can authorize. Then wait for my first research question.
```
