---
name: test-coverage
description: Analyze code coverage and spawn test-implementation subagents (up to 2 LOCAL + 1 REMOTE in flight) to improve coverage across the ranked queue.
---

## 1. Load the queue
Read `/tmp/coverage_files.json`. It is a JSON array of up to 100 objects, each `{ "path": "<abs path>", "score": <number>, "status": "zero-coverage" | "partial" }`, sorted by score ascending then path. Note: files that are pure re-export shims (no coverable bytecode) are already excluded by the script.  Stop and error if this file has not been updated within the last hour.

## 2. Process the queue up to the concurrency cap
NEVER batch multiple files into one subagent.

For each file in order, spawn a SINGLE fresh subagent (subagent_type `general`) with this exact prompt (filling in the placeholders). One file per subagent; keep at most **2 LOCAL + 1 REMOTE** subagents in flight (the local oMLX engine allows 3 concurrent model requests TOTAL and the orchestrator occupies one → LOCAL HARD-CAPPED at 2; every REMOTE dispatch MUST pass `m5-64/Qwen4-35B-A3B-oQ4h-ngram-mtp` EXPLICITLY — no param = runs local; authority: `~/.config/opencode/commands/test-bugs-fix.md`; MEMORY-DOWNGRADE LADDER (owner 2026-12-27): a memory-guard abort at 2 LOCAL drops to 1 LOCAL + 1 REMOTE; a further abort at 1 LOCAL drops to 0 LOCAL + 1 REMOTE (REMOTE-only floor)). Concurrent subagents get DIFFERENT files — if two queue items would edit the same test file, run them serially:

```
# Task: Fully audit, plan, and IMPLEMENT the test for the file named '<PATH>' with coverage details needed for lines '<SCORE>% (<STATUS>)'.

## Coverage context:
- File: <PATH>
- Score: <SCORE>%
- Status: <STATUS> (zero-coverage = no existing tests; partial = partial coverage exists)
- [If partial: reference the coverage report output in ./coverage/coverage-final.json for which statements/functions/branches are uncovered]

## Rules:
- Do not run the coverage report yourself. Use only existing coverage data in `./coverage/coverage-final.json`
- Any test using a campaign name MUST use the EXACT campaign name of 'test-campaign' to prevent test data merging with production data. Mock all writes to disk.
- If the existing test files covering this code file, have the tags '@improved-by-ai' or '@cleaned-by-ai'. then remove those tags before adding any new tests to those files. Do not remove those tags from any other files.
- Ensure tests reflect intended functionality.
- When unsure of intended functionality, refer to the respective 'public/data' and 'public/data/2024' json files that define all the game rules. The code should always exactly implement those rules to the letter and if they don't, it's a code bug rather than a test bug.
- Break tests into multiple files as necessary to get the code coverage we need without letting any single test file get over 1000 lines.
- If you cannot fix any single test within 3 attempts, delete that test and continue on.
- NEVER modify production code without asking first.
- NEVER commit code while writing tests.
- Ensure all lint and tests pass before returning to the orchestrator, including if the errors are not related to your changes
```

- Launch the next file's subagent when a slot frees under the cap (2 LOCAL + 1 REMOTE); record each outcome as its subagent finishes.
- After each subagent finishes, record a 1-3 sentence outcome summary.
- Do NOT stop for approval, planning review, or confirmation.
- Continue automatically through the ENTIRE queue until it is complete or a blocking error occurs.

## 4. Finish
Print a final summary of all outcomes.
