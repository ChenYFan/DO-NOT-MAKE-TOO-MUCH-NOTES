---
name: do-not-make-too-much-note
description: Use when the user asks to check, audit, or reduce excessive code comments in a repository.
---

# Do Not Make Too Much Notes

Run `dnmtmn <directory> --format ai` to inspect source comment density, comment language, and block length. If needed, install the CLI with `npm install -g do-not-make-too-much-notes`. Use `--format json` for structured output, `--all` to expand locations, and `--lang zh` for Chinese.

1. Read the failed rules and grouped file locations. `dnmtmn config <directory>` shows the effective thresholds.
2. Start with overlong blocks and high-density files. Remove comments that restate code; keep the reasoning, constraints, and required directives.
3. Run the audit again. The cache automatically rescans changed files; `--force` refreshes everything.

Exit codes: `0` pass, `1` rule failure, `2` invalid usage or incomplete scan.

# !ATTENTION!

This Skill is **not** intended to discourage the Agent from adding any comments at all. While there are multiple thresholds in place to cap the number of comments, the ultimate goal is for the AI ​​to autonomously discern which parts warrant annotation:

- √ Points repeatedly raised by the user that the Agent has failed to address.
- √ Notes provided by the user (ideally prefixed with `[User:]`; the Agent’s own comments do not require a prefix).
- √ Brief explanations of obscure or less commonly used techniques and methods.
- √ Concise summaries of features that have imprecise names or are overly lengthy.
- ❌ Including historical revision logs in comments (only the latest summary should be provided; historical changes belong in the commit history).
- ❌ Writing overly verbose comments for simple, self-explanatory functions (this indicates that the function’s name or parameters are poorly chosen, suggesting a need for refactoring or renaming)

This project focuses exclusively on code comments. We also anticipate that an AI agent could learn from this how to properly document commits, pull requests, or releases—encouraging concise, focused descriptions rather than lengthy, verbose accounts of trivial or inconsequential changes.