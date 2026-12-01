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
