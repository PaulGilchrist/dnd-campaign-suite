# Bug: On a freshly-entered board, committing 0 into a PC card's HP input is a silent dead no-op (nothing arms) until the character's runtime bucket happens to carry `currentHitPoints`

## Summary

Right after campaign entry (sheet never opened for that character), the Initiative card renders the character's REAL HP (e.g. `143/143`) but the commit handler's old-value read is `getRuntimeValue(name,'currentHitPoints') ?? 0` — and the seeded bucket carries only `{hitPoints:143}` (max), no `currentHitPoints`. Committing `0` therefore computes `delta = 0 - 0 = 0` and returns at the top of `handleCreatureHpChange` BEFORE any write, log row, or death-save arm. The card echoes 0, zero requests fire, no `.dsp-overlay` arms anywhere, zero console output — the GM-adjudication lane (drop a PC to 0 → death saving throw) simply doesn't exist on a fresh board. Committing a LIVING value first (e.g. 100) stamps `currentHitPoints` into the bucket, and a subsequent 0-commit then arms honestly — proving the gate, not the harness.

## Steps to reproduce

1. `CAMPAIGN_LOCK='test-campaign,qa-arena,qa-starter' npm run dev`, open http://localhost:5173 (GM), select `test-campaign`. Do NOT open any character sheet if the app lands on Initiative; if it lands on a sheet, note which character is the one you will probe and that its bucket was just mount-seeded — the clean face is a character whose sheet was never mounted this session (verified here with `AasimarTest` after a fresh boot whose enter-seam bucket POST carried only `{"hitPoints":143}`).
2. Go to **Initiative**. The card shows HP `143/143` in `input[aria-label="AasimarTest current HP"]`.
3. Click the input, select-all, type `0`, press Enter (trusted keystrokes).
4. Observe: input shows `0`, but GET `/api/campaigns/test-campaign/deathSavePrompt-AasimarTest` answers `{"value":null}`, GET `/change-data` shows the bucket still `{hitPoints:143}` (no `currentHitPoints`, no counters), the campaign log has ZERO `hp_change` rows, no `.dsp-overlay` mounts on any tab, and the console shows nothing. (Reproduced 4/4 across synthetic setter+blur, setter+focusout, and two trusted type+Enter attempts.)
5. Control (same session, same card): commit `100` → bucket flips to include `currentHitPoints:100` + reset counters + an `hp_change` row; THEN commit `0` → `deathSavePrompt-AasimarTest` arms and `.dsp-overlay` mounts with `[Roll Death Save, Cancel]`. The lane works exactly once the bucket has a `currentHitPoints` key.

## Expected behavior

The card displays 143; committing 0 is a >0→0 crossing against the DISPLAYED truth and must arm the death-save lane (write `currentHitPoints:0`, reset counters, `POST deathSavePrompt-<Name>`, `hp_change` audit row) — or at minimum the commit must be refused with visible feedback. Displaying 143 while the commit compares against an invisible `?? 0` floor, silently dropping the GM's adjudication input, is the bug.

## Actual behavior

`delta === 0 && !isMaxEdit → return` fires before every write: zero requests, zero rows, no prompt, input left showing an impossible 0 against a bucket that has no HP key at all. Silent-fail, no console line.

## Likely location

Confident on the mechanism: `src/components/initiative/createCreatureHandlers.js` — `handleCreatureHpChange`: `const oldHp = isPlayer ? (getRuntimeValue(creature.name, 'currentHitPoints') ?? 0) : creature.currentHp` followed by `if (delta === 0 && !isMaxEdit) return`. The player branch ignores the row's displayed/computed HP entirely and trusts a bucket key that the enter-seam seed (`App.jsx` `seedCharacterRuntimeData` / `seedTrackedResources`) does not always include. Related open question for the fixer: on this boot the select-baked `combatSummary` rows carried `currentHp:1` skeletons while the CARD displayed 143 — the ZY-era "mount-merge boards seed REAL char HP" law did not reproduce on the change-data row census (display derives from char data, not from the row), so the two candidate sources of "old HP truth" disagree at this seam.

## Suggested fix

First choice: make the player branch fall back through the same ladder the DISPLAY uses — `getRuntimeValue(name,'currentHitPoints') ?? <character-data currentHp>` (or adopt-and-stamp the bucket on the enter seam so the key always exists — which also intersects `bug-reload-sheet-mount-seed-wipes-auto-mounted-chars-runtime-bucket.md`: both are the bucket's `currentHitPoints` key being absent/murdered while the UI shows real HP). Second belt: when a commit produces `delta === 0` yet the input's rendered value differs from what was committed, re-sync the input to the stored truth (the uncontrolled `defaultValue` currently lingers on the typed 0). Add a regression test: fresh store with only `{hitPoints:max}` seeded → commit 0 → expect `currentHitPoints:0` + prompt POST + reset counters.

## Severity

**Broken feature (GM adjudication silently absent) / data-integrity adjacent.** The death-save arm on a drop-to-0 is the core zero-HP adjudication lane; on a freshly-loaded table (a very common state — session start, after every reload) a GM typing 0 gets NO prompt, NO audit row, and NO feedback, so the KO is simply never adjudicated.

## Resolution

**FIXED 2026-12-01 (fixer run).** Live-reproduced on the current snapshot first (post-`8b2fbf499`), so the enter-seam bucket-adopt law did NOT cure this one: after Admin Clear + fresh enter the SERVER holds no bucket to adopt — the auto-mounted sheet's mount seed bakes `{hitPoints:143}` and the `currentHitPoints` mirror legitimately stays absent (= AT MAX) until the first HP event.

### What was actually wrong

The filed diagnosis confirmed exactly. `createCreatureHandlers.js` `handleCreatureHpChange` read the player old-HP as `getRuntimeValue(name, 'currentHitPoints') ?? 0`, while the card DISPLAY derives HP through a totally different ladder in `displayCreatureUtils.js` `buildPlayerDisplayFields`: `currentHitPoints ?? (runtime hitPoints ?? roster computedStats.hitPoints ?? 0)`. A fresh bucket (or NO bucket) with hydrated roster stats shows 143, but the commit compared against the invisible `?? 0` floor: committing 0 → `delta = 0 - 0 = 0` → early return before any write/log/death-save arm. The bug file's open question is also answered: the display NEVER reads the combatSummary row's `currentHp` for players (the `currentHp:1` skeleton row is irrelevant) — the ladder above is the display truth, which is why adopting it at the commit seam resolves the display-vs-commit split.

### The fix (first-choice ladder from the bug file, shared-ladder form)

- `src/components/initiative/displayCreatureUtils.js` — extracted the HP portion of `buildPlayerDisplayFields` into exported `resolvePlayerHpTruth(lookupName, characters)` → `{ maxHp, currentHp, hpPending }` (byte-identical logic, XB settle-flag comment moved with it); `buildPlayerDisplayFields` now consumes it. ONE canonical HP-truth ladder.
- `src/components/initiative/createCreatureHandlers.js` — the player `oldHp` read is now `resolvePlayerHpTruth(creature.name, characters).currentHp` (same bucket keys the commit lane always used, just with the display's fallbacks). When `currentHitPoints` is present behavior is byte-unchanged (the mirror is still the first rung and is never nullish-fallbacked); the change only replaces the fabricated-0 floor with AT-MAX semantics on a fresh/absent bucket, so a 0-commit against a displayed 143 is an honest −143 crossing: `currentHitPoints:0` write + counter resets + `sendDeathSavePrompt` + `hp_change` audit row with `threshold:'dead'`.
- No backward-compat branch, no data-shape change (no campaign JSON migration), no timer, ruleset-agnostic lane (no 5e/2024 twin — the ladder file is shared). The bug file's "second belt" (input re-sync on delta-0) was NOT needed: with the shared ladder, any value differing from what the card shows can no longer produce delta 0.

### Files changed

- `src/components/initiative/displayCreatureUtils.js` — `resolvePlayerHpTruth` extraction.
- `src/components/initiative/createCreatureHandlers.js` — import + shared-ladder `oldHp` read with the bug note.
- `src/components/initiative/createCreatureHandlers.hp-zero-fresh-bucket.test.js` — NEW regression suite (mock set mirrors `createCreatureHandlers.gm-hp-death-floor.test.js`; `displayCreatureUtils` rides the `useRuntimeState` mock, unmocked).

### Verification

**Live (test-campaign, dev pair on the CAMPAIGN_LOCKed lane):**
1. Pre-fix repro re-confirmed on the CURRENT snapshot: Admin clears → fresh enter (auto-mounted sheet, bucket `{hitPoints:143}`, cs rows `currentHp:1` skeletons, card shows 143) → trusted triple-click + type `0` + Enter on `input[aria-label="AasimarTest current HP"]` → input echoes 0, bucket unchanged, `deathSavePrompt-AasimarTest` ABSENT, log 0 rows, `.dsp-overlay` count 0, console silent. (Note: FIRST attempt's Control+a failed to select in the number input and committed 143, which itself hydrated the mirror and arms honestly — matching the bug file's control; re-cleared and reproved cleanly with triple-click select.)
2. Post-fix (HMR, reload + re-select onto a fresh board, same bucket shape): 0-commit → `.dsp-overlay` MOUNTS with `[Roll Death Save, Cancel]`; bucket gains `currentHitPoints:0` + `deathSaves/deathFailures` resets; `deathSavePrompt-AasimarTest` GET-armed; exactly one `hp_change` row `delta:-143, currentHp:0, maxHp:143, threshold:'dead', isUnconscious:true, isPlayer:true`. Expected satisfied exactly.
3. Adjacent sanity: GM `Cancel` retires honestly (prompt key gone, zero extra rows); revive 0→50 lands `delta:+50, isHealing:true` + `currentHitPoints:50`; then 50→0 on the HYDRATED bucket arms again with `delta:-50` (mirror-first rung unchanged); console clean (0 errors/0 warnings) throughout.
4. Cleanup: tab closed, Admin clear-change-data + clear-log via API → `{}` / `[]`; `git status --porcelain public/` EMPTY.

**Automated:**
- `npx vitest run src/components/initiative/createCreatureHandlers.hp-zero-fresh-bucket.test.js` → 8/8 green. Negative control (old `?? 0` line restored) → exactly 4 reds on the pinned behaviors.
- Touched-area run: `npx vitest run src/components/initiative/` → 140 files, 986 tests, ALL green (includes `displayCreatureUtils.test.js`, `CreatureHp.test.jsx`, `Initiative.*` container lanes, all sibling `createCreatureHandlers.*` suites).
- `npm run lint` → clean (zero warnings, exit 0). `node .opencode/plans/no-timers-guard.mjs` → OK.
