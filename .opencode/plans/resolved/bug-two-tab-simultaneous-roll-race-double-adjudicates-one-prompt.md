# Bug: True two-tab simultaneous Roll race double-adjudicates one prompt (two conflicting saves logged)

## Summary
When two mounted tabs click the Roll button on the SAME prompt head within the SSE-echo window (~3 ms apart vs the ~50–200 ms echo round trip), BOTH clients independently compute, commit, and log their own save for a single promptId. Each tab shows its OWN result face with a DIFFERENT die — the two seats visibly disagree — and the campaign log gets two contradictory adjudication rows for one damage event / one down-event save. The one-roll-per-prompt dedupe (`resolvedPromptIdsRef` + `rollingPromptIdsRef`) is entirely page-local, and the result POST lane has no first-write-wins (compare-and-set) gate server-side. Confirmed live on BOTH prompt families (concentration check + death save), 2/2 reproductions this run.

## Steps to reproduce
1. Dev pair on `:80`/`:5173` (inline lock `test-campaign,qa-arena,qa-starter`). Open `http://localhost:5173`, select **test-campaign**, go to **Initiative** (tab A). Open a second tab in the same browser context at the same URL, select **test-campaign**, go to **Initiative** (tab B). Both mount the 15-PC board.
2. Arm one concentration prompt via the wildcard lane:
   `POST /api/campaigns/test-campaign/concentrationPrompt-HexWarlock-qaJ-race1` body `{"value":{"promptId":"qaJ-race1","targetName":"HexWarlock","spellName":"Hex","dc":40}}`
3. Wait until BOTH tabs show the `.cnp-overlay` head (`Roll Con Save`).
4. Click Roll on both pages TRUE-simultaneously — from one Playwright driver call:
   `await Promise.all(pages.map(p => p.evaluate(() => document.querySelector('.cnp-overlay .cnp-roll-btn').click())))`
   (observed dispatch gap: 3 ms — well inside the echo window).
5. GET `/api/campaigns/test-campaign/log`.

## Expected behavior
Exactly one save is adjudicated per promptId (the invariant the sequential path already holds — when answers are ≥ a round trip apart, the loser tab retires its stale entry on the `concentrationResult-*`/`deathSaveResult-*` echo and rolls nothing). The second client’s roll must void or be refused, one log row lands, both seats converge on the same face.

## Actual behavior
Both tabs rolled and each displayed its own committed result for the SAME `promptId: qaJ-race1`:
- Tab A: `CONCENTRATION BROKEN — Total: 16 vs DC 40 — d20: 11 — d20 (11) + 5 (+5 aura from ElderPaladin)`
- Tab B: `CONCENTRATION BROKEN — Total: 8 vs DC 40 — d20: 3 — d20 (3) + 5 (+5 aura from ElderPaladin)`
Log delta after the race (2 rows for 1 prompt):
- `roll | concentration-save: HexWarlock rolls Constitution: 16 +5 (+5 aura from ElderPaladin)`
- `roll | concentration-save: HexWarlock rolls Constitution: 8 +5 (+5 aura from ElderPaladin)`

Same face on the death-save family with `POST deathSavePrompt-QAGhostJ4 {promptId:"qaJ-dsp-race"}` + the same Promise.all double-click on `.dsp-roll-btn`:
- Tab A: `DEATH SAVE FAILURE — Roll: 5 · Failures 1/3`; Tab B: `DEATH SAVE FAILURE — Roll: 8 · Failures 1/3`
- TWO `death_save` rows logged for the one prompt; the counter bucket took last-writer-wins (`deathFailures:[true,false,false]` — one slot consumed, so the LOG says two saves happened while the STATE says one).

At DC 40 both legs failed so the break outcome coincided; with an ambiguous DC the two seats would permanently display opposite outcomes (one MAINTAINED, one BROKEN) and the break-side effects (cs `concentration→null`, te sweep, `Concentration broken; …` row) would run per-client. The only console output was the browser's own network-404 lines for the loser tab's DELETE of already-evicted prompt/result keys (the confirmed-absence face fixed in `bug-cross-tab-evict-404-false-survives-console-error` — benign, not this bug).

## Likely location
Confident on the client lanes, guessing on the exact server seam:
- `src/components/common/ConcentrationPromptModal.jsx` `handleRoll` — guards are `resolvedPromptIdsRef`/`rollingPromptIdsRef`, both `useRef` sets local to each page; nothing consults the server before committing.
- `src/components/common/DeathSavePromptModal.jsx` `handleRoll` — same page-local `resolvedPromptIdsRef` shape (comments explicitly frame it as "a stale queue entry on a passive tab can never re-roll" — true only once the echo has landed).
- `src/services/combat/conditions/savePromptService.js` `sendConcentrationResult` / `sendDeathSaveResult` → wildcard result POST (`concentrationResult-<T>-<id>` / `deathSaveResult-<T>`) — plain last-writer-wins merge in `server/utils/changeData.js`; no compare-and-set on promptId-absence.

## Suggested fix
Make adjudication first-write-wins at the server: the result POST lane should atomically refuse a result for a prompt whose key has already been drained by a prior result (or write the result key with `onlyIfAbsent` semantics), returning a distinguishable status; the refusing client then drops its local prompt entry WITHOUT logging (the same silent-stale-drop the echo path already implements). Cheaper client-side hardening that shrinks but does not close the window: stamp `resolvedPromptIdsRef` synchronously when the result POST is ISSUED, not when echoed — but two racing tabs still both pass, so the server CAS is the real close. Investigation: read `savePromptService.js` result-send path + the server change-data POST handler to find where a per-key conditional write can live (the prompt-key DELETE and the result POST are currently two unguarded requests).

## Severity
Data integrity risk — the campaign log (the shared chronicle) records contradictory adjudications for a single game event, per-seat faces permanently diverge under an ambiguous DC, and effect-side lanes (concentration break) can run once per racing client.

## Resolution (FIXED 2026-12-01)

**What was actually wrong** — as diagnosed: the one-roll-per-prompt dedupe
(`resolvedPromptIdsRef` + a new `rollingPromptIdsRef` mirror) is page-local, and
the result-POST lane (`concentrationResult-<T>-<id>` / `deathSaveResult-<T>` on
the change-data wildcard) was plain last-write-wins. Reproduced live first:
`Promise.all(pages.evaluate(click))` at 2–3 ms gaps double-adjudicated BOTH
families — cnp pair logged Totals 13 and 23 for `qaK-race3` (2 rows, divergent
faces); DSP pair logged FAILURE(8) vs SUCCESS(19) for `qaK-dsp-race2` with the
counter bucket consuming only one slot. One nuance found during repro: a tab
that has never mounted a dice host (`useLoggedDiceRoll` — sheet/monster-modal)
has NO `concentration-result`/`death-save-result` page-singleton listener, so its
loser leg voids SILENTLY with zero log rows (race `qaK-race1` logged only the
winner's row) — the divergence was listener-install-dependent pre-fix, now not.

**Fix (server first-write-wins claim, as suggested):**
- `server/routes/campaigns-changedata.js` — new `adjudicatedSaveClaims`
  in-memory Set (FIFO-capped 200, `warnUnresolvedTeRow` precedent): the POST
  wildcard claims `campaign|key|promptId` synchronously BEFORE the debounced
  disk write (both racing POSTs hit the same process, handler is sync ⇒ atomic
  CAS). A second result POST for the same claim 409s
  `{ error, staleAdjudication: true }` — nothing stored, nothing published
  (combatSummary baseVersion / jsonEntityCrud conflict doctrine). Result POSTs
  WITHOUT a promptId (legacy/staged target-wide lane) stay ungated; re-ARMING
  the paired prompt key with the same promptId releases the tombstone so a
  replay/QA re-run stays answerable; the winner's hygiene DELETE deliberately
  does NOT release it (loser's late POST must still lose).
- `src/services/combat/conditions/savePromptService.js` —
  `sendConcentrationResult`/`sendDeathSaveResult` now return a
  `Promise<boolean>` receipt (false ONLY on the 409; 2xx/validator-4xx/transport
  failure resolve true keeping the pre-race local-adjudication behavior) and
  self-sweep the result key ONLY on an accepted write (the loser never sweeps
  the winner's broadcast).
- `ConcentrationPromptModal.jsx` / `DeathSavePromptModal.jsx` `handleRoll` —
  await the receipt BEFORE any local commit; on refusal drop the queue entry
  exactly like the stale-result-echo drop (silent, no re-POST, no prompt-key
  DELETE — the winner's clear retires the prompt everywhere via its null echo).
  Death-save handleRoll gained the cnp-pattern `rollingPromptIdsRef` in-flight
  guard (its local effects now trail an await, so a same-tick second click must
  stay inert). Accepted rolls commit the unchanged trio (event dispatch,
  merged batch, prompt clear) one round-trip later — no timers, everything
  event-driven.
- The generic `savePrompt-*`/`saveResult-*` family is NOT gated (different
  producer-chain architecture, no race confirmed there); its behavior is
  byte-unchanged.

**Verification:**
- New server test `campaigns-changedata.save-result-claim.test.js` (8): second
  result POST 409s with `staleAdjudication`, winner stored/published exactly
  once, promptId-less + non-result lanes pass through, re-arm releases,
  cross-campaign claims independent.
- New modal tests `ConcentrationPromptModal.cas-loss.test.jsx` /
  `DeathSavePromptModal.cas-loss.test.jsx` (6): refused receipt voids silently —
  no `concentration-result`/`death-save-result` dispatch (the logger lane), no
  ladder write, no finality row, no prompt DELETE, no result face; accepted
  receipts control-leg normal; same-tick double click spends one save.
- Service pin rows added in `savePromptService.test.js` (409 ⇒ resolves false +
  zero chained DELETE; 2xx ⇒ true + self-sweep); the never-throws sweep updated
  for the two receipt-returning senders.
- `npx vitest run src/components/common` 87 files/718 pass; initiative +
  hooks/combat + services/combat/conditions 420 files/3824 pass; full
  `npm run test:run` 37422/37423 green — the single red
  (`createUndeadHandler.confirm` stale `toBe(liveEffects)` identity pin vs the
  2026-12-01 write-seam normalization) is byte-identical to HEAD, unrelated.
- `npm run lint` zero warnings.
- LIVE re-verification on the restarted dev pair (new server code confirmed
  serving: `ps lstart` 17:05:28 post-edit; server log carries the named
  `Refused duplicate adjudication` lines): true two-tab races (2 ms dispatch
  gap) on BOTH families → exactly ONE log row each, winner shows the face, the
  loser tab retires SILENTLY (overlay gone, no face, no row, zero app
  console.errors — only the browser's own network line for the 409, the same
  by-design class as the previously accepted 404 lines); sequential controls
  (both families, single-tab roll + cross-tab echo retire + ladder continue)
  unchanged. Exit: closed-tab Admin clears (in-app DeleteConfirmModal) GET-
  verified change-data `{}` + log `[]`, store files disk-absent, `git status
  public/` 0 lines.

