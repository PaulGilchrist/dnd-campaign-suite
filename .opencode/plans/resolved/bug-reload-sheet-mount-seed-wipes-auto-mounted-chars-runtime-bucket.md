# Bug: Reload + re-select wipes the auto-mounted sheet's character runtime bucket (current HP, gold, death-save counters silently destroyed)

## Summary

When a tab reloads and re-enters the campaign, the character whose sheet auto-mounts (the last-viewed character) has its ENTIRE runtime change-data bucket replaced by the seed shape `{hitPoints: <char max>}`. Every other runtime key the server held — `currentHitPoints`, `gold`, `deathSaves`, `deathFailures`, `isDead`, buffs, latches — is silently evicted server-side. The culprit is a character-bucket `POST /api/campaigns/<c>/<Char>` fired from the sheet-mount seed lane during the window where the client store is freshly-evicted and holds only the just-seeded `hitPoints`: `setRuntimeValue` serializes `Object.fromEntries(store)` as a whole-bucket replace, so a partially-hydrated store replaces the whole server bucket. The server-side bucket eviction is 100% consistent (3/3 reproduces, both via real card-HP arming and via direct API bucket seeds); whether it races the enter-seam snapshot adoption is timing-dependent, but the wipe won every attempt.

The combat-critical instance: a parked `deathSavePrompt-<Name>` survives the reload (the c4c281768 mount-adopt replays it correctly) but its counter truth is gone — the character’s 2 parked failures + 1 success re-appear as nothing, and the next Roll Death Save logs `totalFailures:1` and rewrites the tracks from scratch. A creature that should have died on its 3rd failure silently gets a free retry.

## Steps to reproduce

(Run `CAMPAIGN_LOCK='test-campaign,qa-arena,qa-starter' npm run dev`, open http://localhost:5173 — GM/localhost.)

1. Select `test-campaign`. Open the **AasimarTest** sheet (so it is the last-viewed character), then go to **Initiative**.
2. On AasimarTest’s card, set `input[aria-label="AasimarTest current HP"]` from 143 → 100 (commit via Enter), then 100 → 0. The `.dsp-overlay` death-save prompt arms live on every tab.
3. Reload the tab (navigate to `http://localhost:5173/`), re-select `test-campaign`. The `.dsp-overlay` correctly RE-mounts (the reload-replay fix works — this part PASSES).
4. GET `http://localhost/api/campaigns/test-campaign/change-data`.
   - **Expected:** `AasimarTest` bucket still carries `currentHitPoints:0`, `deathSaves:[false,false,false]`, `deathFailures:[false,false,false]`, `isDead:0`, `hitPoints:143`.
   - **Actual:** bucket collapsed to `{ "hitPoints": 143 }` — every other key gone.
5. Richer variant (proves counter destruction): with the dev server up, POST the bucket directly:
   `POST /api/campaigns/test-campaign/AasimarTest` body `{"value":{"hitPoints":143,"currentHitPoints":0,"deathSaves":[false,true,false],"deathFailures":[true,true,false],"isDead":0}}` then arm `POST /api/campaigns/test-campaign/deathSavePrompt-AasimarTest` body `{"value":{"promptId":"qa-dsp-1","targetName":"AasimarTest"}}`. Reload, re-select, watch the overlay remount, then press **Roll Death Save**.
   - **Expected:** the roll appends to the matured track; a failure lands as failure #3 ⇒ DEAD finality.
   - **Actual:** the roll logs a fresh `death_save` row with `totalFailures:1` and rewrites the bucket tracks to `deathFailures:[true,false,false]`, `deathSaves:[false,false,false]` — the parked 2 failures + 1 success are gone, the character stays alive at 1 failure. Console shows ZERO errors/warnings through the whole sequence.
6. Blast-radius control: seed `POST /api/campaigns/test-campaign/FeyRanger` `{"value":{"probeKey":"survivor","currentHitPoints":40}}` before the reload. After reload+re-select, the FeyRanger bucket survives byte-intact — the wipe hits ONLY the character whose sheet auto-mounts (the last-viewed one). Living-HP control too: seed `{hitPoints:143, currentHitPoints:97, gold:10}` on AasimarTest, reload → bucket is `{hitPoints:143}` (HP 97 and gold gone; the sheet/board re-derive full HP from the character JSON).

## Expected behavior

A reload must never mutate (let alone replace) server-side runtime state. The sheet-mount tracked-resource seed must either run strictly AFTER the character bucket hydrates from the enter-seam change-data snapshot and skip keys already present, or write merge-scoped (`PATCH`) — never flush a whole-bucket `POST` built from a partially-hydrated store. A parked death-save event’s counters must survive a reload exactly like the parked prompt key does.

## Actual behavior

The enter seam issues `GET /change-data` (with the full bucket) and then the sheet-mount seed lane calls `setRuntimeValue(AasimarTest, 'hitPoints', 143)` while the freshly-evicted client store holds nothing else — `useRuntimeState.js` POSTs `{value: Object.fromEntries(store)}` = `{value:{hitPoints:143}}` to `/api/campaigns/test-campaign/AasimarTest`, which the server treats as a whole-bucket REPLACE. Witnessed live: request #3379 `[POST] /api/campaigns/test-campaign/AasimarTest` with body `{"value":{"hitPoints":143}}` ~1s after the enter-seam GET, zero console noise, bucket confirmed collapsed on three independent reload cycles.

## Likely location

- `src/hooks/runtime/useRuntimeState.js` — `setRuntimeValue` character-key branch (line ~125): `bodyValue = { value: Object.fromEntries(store) }` whole-bucket replace; any flush during the pre-hydration window wipes siblings. (Confident — wire body matches this serializer exactly.)
- The sheet-mount seed flush producer: candidates are `seedTrackedResources`/`seedCharacterRuntimeData` in `src/App.jsx` (lines ~456-462) waking a `useSyncedState`/`useTrackedResource` consumer for `hitPoints`, or a `useSyncedState(charKey, 'hitPoints', …)` default-write in `src/components/char-sheet/char-summary/CharHitPoints.jsx`, racing `readCampaignChangeData` adoption (investigate which call site owns POST #3379 by stack-capturing a `window.fetch` wrapper across the enter seam).
- The death-save answer lane reads the damage honestly from the wiped bucket: `DeathSavePromptModal.handleRoll` → `readDeathSaveState` (client mirror) + `setRuntimeBatch` merged write-back, which then PERSISTS the regressed counters.

## Suggested fix

First, stack-capture the POST at the enter seam to pin the exact writer. The structural fix: never POST a bucket built from an un-adopted store — gate the tracked-resource seed on the character-bucket snapshot having been adopted into the store (same enter-seam `readCampaignChangeData` promise), and/or make the seed set-only-if-absent + merge-PATCH instead of whole-bucket POST. A cheap belt: in `useCampaignScopeRescope`/character hydrate, adopt the snapshot bucket INTO the store before any sheet-mount seed can flush (ordering law), mirroring the campaign-store adopt that already prevents the ghost-key class. Add a regression test: seed bucket → reload → re-select → GET bucket byte-equal, with a parked `deathSavePrompt` + matured `deathFailures` as the combat-critical fixture.

## Severity

**Data integrity risk.** Every mid-session reload silently resets the last-viewed character to full HP/max resources and strands any parked adjudication (death saves, concentration checks) against amnesiac counters — combat outcomes (deaths, stabilization ladders) measurably change across a refresh, with zero console or UI feedback.

## Resolution

**FIXED 2026-12-01 (fixer run).**

### What was actually wrong

The black-box diagnosis was confirmed exactly. The enter-seam wipe is an ORDERING defect, not a value defect:

- `useRuntimeState.js` `setRuntimeValue` character branch serializes `Object.fromEntries(store)` — a WHOLE-BUCKET REPLACE POST (the server wildcard route stores every write as a full bucket replace).
- The auto-mounted sheet's mount seed (`CharSheet.jsx` ~:366: `setRuntimeValue(name, 'hitPoints', playerStats.hitPoints, campaignName)`) fires as soon as THAT character's stats compute — while the freshly-evicted client store for the character held nothing but the just-set key. Witnessed live again at fix time: `POST /api/campaigns/test-campaign/AasimarTest {"value":{"hitPoints":143}}` ~1.7 s after the enter GET, bucket confirmed collapsed (1/1 repro).
- The three hydration lanes that COULD have hydrated the bucket first all lose the race by construction: the SSE-connect replay (`Subscriber`) mounts in the same gated commit as the sheet; App's character seed effect waits on `computedCharacters` (the whole roster's async rules-engine pass — slower than one sheet's compute); and `hydrateCampaignRuntimeData` adopts only the `'campaign'` store, never character buckets.

### The fix (ordering law, mirroring the existing campaign-store adopt lane)

`src/App.jsx`: new module-scope `adoptCharBucketsFromEntry(campaignName, loaded)` — called in `runEnter` AFTER the enter GET settles and BEFORE `setCombatSummaryLoaded(true)` (the render gate). It joins the settled entry snapshot via the App-local `fetchCampaignChangeData` (zero extra GETs — single-GET law intact; null snapshot = unknown, seeds nothing) and adopts every roster character's server bucket into its runtime store through the EXISTING `seedCharServerKeys` set-if-absent lane (memory-only, skipSync law — never re-POSTed). A stale attempt is fenced by the existing attempt-token check.

Because adoption completes strictly before the gate opens, no sheet-mount seed can ever flush a partially-hydrated store: the hitPoints seed becomes a `valuesEqual` NO-OP (zero wire) when the server value matches, or a full-bucket POST carrying every parked key when it legitimately differs (level-up). The combat-critical instance is repaired transitively: the replayed `DeathSavePromptModal.handleRoll` reads `readDeathSaveState` off the client mirror, which now holds the matured parked track. No serializer/transport change (whole-bucket POST stays the one canonical character write shape), no backward-compat branch, no timer, ruleset-agnostic lane (no 5e/2024 twin).

### Files changed

- `src/App.jsx` — `adoptCharBucketsFromEntry` helper + its call in `runEnter` (before the gate opens) with the attempt re-check.
- `src/App.enter-seam-bucket-adopt.test.jsx` — NEW regression suite (harness mirrors `App.campaign-store-rescope.test.jsx`, real `useRuntimeState` via importActual).

### Verification

**Live (test-campaign, dev pair on the CAMPAIGN_LOCKed lane):**
1. Pre-fix repro re-confirmed first: real card arm (HP 143→100→0, trusted type+Enter) armed `.dsp-overlay`; reload + re-select re-mounted it but the bucket collapsed to `{"hitPoints":143}` — and the exact wiping wire `POST /AasimarTest {"value":{"hitPoints":143}}` was captured at 1.72 s after the enter GET.
2. Post-fix, richer variant (bug step 5): API-seeded `deathSaves:[false,true,false]` + `deathFailures:[true,true,false]` + armed `deathSavePrompt-AasimarTest` → reload + re-select TWICE: bucket byte-intact both times (steps 4 Expected satisfied), `.dsp-overlay` replay-mounted.
3. Pressed **Roll Death Save** with `Math.random` pinned to 0 → NATURAL 1 double failure rolled onto the PARKED ladder: `death_save` rows `totalSuccesses:1, totalFailures:3` + finality row "AasimarTest Has Perished — three death save failures (1 successes, 3 failures)", `isDead:1`, prompt DELETEd. Pre-fix this same leg logged `totalFailures:1` and left the creature alive.
4. Original steps 1–4 post-fix with a REAL card arm: reload + re-select → bucket kept `hitPoints:143, currentHitPoints:0, deathSaves:[false,false,false], deathFailures:[false,false,false], isDead:0` — exactly the bug file's Expected.
5. Adjacent sanity: GM `Cancel` on the replayed prompt = honest zero-write (only `DELETE deathSavePrompt-AasimarTest`); card revive 0→20 reset counters correctly; the character-bucket POST that DOES happen (roll answer) carries the full hydrated bucket (spell slots etc. ride along). Console clean (0 errors/0 warnings) through every cycle. Enter seam now POSTs only the campaign-key `__campaign__` stamp — zero character-bucket writes.
6. Cleanup: closed tab, Admin Clear Change Data + Clear Campaign Log → API verifies `{}` / `[]`, disk store absent, `git status --porcelain public/` empty.

**Automated:**
- `npx vitest run src/App.enter-seam-bucket-adopt.test.jsx` → 5/5 green. Negative control (fix temporarily disabled) → exactly 3 reds on the pinned behaviors, proving the suite guards the fix.
- Touched-area run: `src/App.*` (all 26 root files) + `src/hooks/runtime/` + `src/services/campaign/` → 58 files, 588 tests, all green.
- `npm run lint` → clean (zero warnings, exit 0). `node .opencode/plans/no-timers-guard.mjs` → OK (no timer changes).

### Playbook delta for the orchestrator to fold

`docs/test-setup-playbook.md` §109 (enter-seam mount-seed BUCKET-WIPE hazard) and the §"fresh-enter oldHp" workaround notes are DEAD post-fix: parked runtime buckets (counter ladders, gold, currentHitPoints) now SURVIVE reload+re-select byte-exact; rigs no longer need to keep the probe character off the auto-mount seat.
