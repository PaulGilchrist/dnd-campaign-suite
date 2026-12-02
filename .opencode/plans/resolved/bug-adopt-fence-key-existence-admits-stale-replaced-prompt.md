# bug: adopt-fence validates key EXISTENCE only — a stale death-save payload slips through a same-key re-arm and answers a live prompt

## Summary

The 2026-12-01 adopt fence (`filterLiveAdoptedPrompts`, `3f7f581d0`) verifies that an armed `*Prompt-*` key found in a stale enter-seam snapshot **still exists** server-side, but never checks that the stored VALUE is the same prompt. When a `deathSavePrompt-*` key is wiped-and-re-armed (or naturally REPLACED — its key is target-wide, so a new arm overwrites the same key with a new `promptId`) while a tab is gate-parked, the fence passes on the live value while the overlay mounts the **stale snapshot's payload**. The player then answers a promptId the server no longer holds: the adjudication lands (claim table only blocks already-adjudicated pids), the target's death-save counter bucket is advanced by the stale roll, and the genuinely-armed new prompt stays pending against that now-polluted tally — and with natural `deathSavePrompt-<Target>` key naming, the stale answer's null-echo clear lane would also evict the live arm.

## Steps to reproduce

Live-proved 2026-12-01 (explore run O, HEAD `3f7f581d0`) in `test-campaign`:

1. With no tab mounted, arm the key `deathSavePrompt-QAFenceD` = `{"promptId":"qa-fence-d1","targetName":"QAProbe"}` via `POST /api/campaigns/test-campaign/deathSavePrompt-QAFenceD` (stands in for the natural target-wide `deathSavePrompt-<Target>` REPLACE-shape key).
2. In Playwright, fresh context at `http://localhost:5173`; register `page.route('**/api/campaigns/test-campaign/change-data', …)` whose first match does `route.fetch()` (captures the PRE-clear bytes containing the d1 key), waits ~1.6 s, then `route.fulfill({ response })`. (Same stale-bytes rig as the playbook §2 run-N recipe.)
3. Click the test-campaign button — the tab parks on `Loading campaign...` holding the stale snapshot.
4. During the stall: `POST /api/campaigns/test-campaign/admin/clear-change-data` → 200; then re-ARM the SAME key with `{"promptId":"qa-fence-d2","targetName":"QAProbe"}` → 200. Store now holds ONLY `deathSavePrompt-QAFenceD` with d2.
5. The gate releases with the stale bytes. The DSP modal's mount-time adopt finds `deathSavePrompt-QAFenceD` in the snapshot and the fence fires its scoped GET `GET /api/campaigns/test-campaign/deathSavePrompt-QAFenceD` (observed live in the request log) — the key EXISTS (holding d2), so the fence PASSES… and the overlay mounts the stale snapshot's **d1** payload.
6. Click `Roll Death Save` on the overlay (`.dsp-overlay`).

(For contrast, the sibling legs of the same ride behaved correctly: wiped-and-NOT-re-armed `concentrationPrompt-*`/`savePrompt-*` keys were fenced out — zero ghost overlays — and a fence scoped-GET 500 fail-closes honestly with `[changeDataSnapshot] adopt fence: … check refused (500) — skipping adoption`.)

## Expected behavior

The fence should adopt only when the stored value IS the prompt the snapshot claims — i.e. compare `body[key].promptId` against the snapshot payload's `promptId` (or adopt the LIVE value it just fetched). A stale tab must never be able to adjudicate a superseded promptId or advance the target's death-save counters from a replaced roll.

## Actual behavior

- Result POST (intercepted): `POST /api/campaigns/test-campaign/deathSaveResult-QAProbe` with body `{"value":{"promptId":"qa-fence-d1","roll":15,"success":true,"newSaves":[true,false,false],"newFailures":[...]}}` — accepted **200** (d1 was never adjudicated, so the claim table does not refuse it).
- Exactly ONE `death_save` row lands in the campaign log — for a promptId that exists nowhere server-side at answer time.
- A `QAProbe` char bucket is created/baked holding `deathSaves:[true,false,false]` from the stale roll (GET-verified after the ride).
- The live arm survives untouched: `GET /api/campaigns/test-campaign/deathSavePrompt-QAFenceD` still returns `{"promptId":"qa-fence-d2", …}` — the save the server actually wants is still pending, and will now be answered against a counter bucket the ghost twin already advanced.
- Natural key-shape amplifier: the DSP key is target-wide (playbook run-K REPLACE law; test-pinned `deathSavePrompt-${targetName}` in `DeathSavePromptModal.*.test.jsx`), so in real play (a) no admin clear is even required — any unanswered REPLACE across a seam stall hits the fence gap — and (b) the stale d1 answer's target-scoped clear/null-echo lane would DELETE the key currently holding the LIVE d2 arm, silently un-arming a real save.

Reachability note: the enter lane exists precisely because seam GETs stall in production (captive proxy / half-open keep-alive, `CAMPAIGN_ENTER_TIMEOUT_MS` docs); a REPLACE/re-arm landing inside that stall window is the same class the fence was shipped to stop (run N ghost), just one layer deeper.

## Likely location

Confident: `filterLiveAdoptedPrompts` in `src/services/campaign/changeDataSnapshot.js:172-195` — line 188 is `return !!body && hasOwnProperty(body, key) && body[key] != null;`, an existence-only test; the surviving events keep the STALE snapshot's `data`. Consumers mount the stale payload: `DeathSavePromptModal.jsx` adopt effect (`src/components/common/DeathSavePromptModal.jsx`, the `keyPrefix = 'deathSavePrompt-'` scan feeding `filterLiveAdoptedPrompts`). The cnp/generic families carry the promptId IN their key (`concentrationPrompt-<T>-<pid>`, `savePrompt-<T>-<pid>`), so a re-arm lands under a NEW key and the stale one verifies honestly ABSENT — they are structurally immune today; only the target-wide DSP key shape exposes the gap (but any future key-shape change to the cnp/generic lanes would reopen it too).

## Suggested fix

The fence already fetches the live value — use it. Change `filterLiveAdoptedPrompts` to return events whose `data` is REPLACED by the verified `body[key]` (minimal: drop events where `body[key].promptId !== event.data?.promptId`). Adopting the live value is strictly better than dropping: the stale tab then mounts the CURRENT arm (the pre-reload replay face keeps working byte-identically since for legit replays snapshot-value == stored-value). Add unit cases to `src/services/campaign/changeDataSnapshot.adopt-fence.test.js` and `DeathSavePromptModal.reload-replay.test.jsx`: stale snapshot holds d1-payload under key K, scoped GET returns d2 under K ⇒ mounted prompt carries promptId d2 (never d1), and the result POST for d1 is impossible from that tab.

## Severity

Data integrity risk. The window is narrow (seam stall × unanswered same-key replace), but when it hits it records a death-save adjudication for a prompt the server never armed at that moment, advances the target's death-save counter bucket from the superseded roll, and — under the natural target-wide key naming — evicts the live arm unanswered. This is exactly the ghost-class harm the `3f7f581d0` fence was shipped to prevent.

## Resolution

FIXED 2026-12-01 (fixer run, HEAD `ac7ce305d`). The diagnosis in "Likely location" was confirmed: `filterLiveAdoptedPrompts` verified key EXISTENCE only and handed the consumers the stale snapshot's `data`. Reproduced live first with the exact run-O rig (route-held seam GET + mid-stall clear + same-key d2 re-arm, all inside ONE `browser_run_code_unsafe` handler): the `.dsp-overlay` mounted and its Roll POSTed `{"value":{"promptId":"qa-fence-d1",…}}` to `deathSaveResult-QAProbe` (accepted 200, exactly one `death_save` row, `totalFailures:1` baked from the stale roll) while the scoped GET proved the server held `qa-fence-d2`.

**Fix (as suggested — adopt the LIVE value, not merely drop):** `src/services/campaign/changeDataSnapshot.js` — the fence now resolves each surviving event to the verified `body[key]` and returns `{ ...event, data: liveValue }`, so the overlay can only ever mount (and answer) the prompt the server actually holds. A mismatch (live `promptId` differs from the snapshot payload) is disclosed once via `console.warn` (`… was re-armed since the snapshot — adopting the live prompt (<pid>) instead of the stale <pid>`); gone-key and failed-check lanes are byte-unchanged (skip, `console.error`, fail-closed). One shared-lane fix covers all three families; the cnp/generic key shapes adopt byte-identical values so their face is unchanged. The three consumer modals needed NO change — they already thread every adopted event through `filterLiveAdoptedPrompts`. No dual-ruleset sibling exists for this lane (client transport/fence, ruleset-agnostic).

**Tests:**
- `src/services/campaign/changeDataSnapshot.adopt-fence.test.js` — 3 new cases: same-key re-arm swaps in the live value (kept event carries d2, serialized result never contains d1, one warn); legit byte-identical replay adopts unchanged with ZERO warns; promptId-less legacy shapes still adopt via value replacement (not an equality gate).
- NEW `src/components/common/DeathSavePromptModal.adopt-fence.test.jsx` (mirrors the existing `ConcentrationPromptModal.adopt-fence.test.jsx` real-fence pattern — the suggested `DeathSavePromptModal.reload-replay.test.jsx` mocks the fence to a pass-through, so the modal-seam value-swap cannot be pinned there; the existing reload-replay suite still passes untouched as the no-regression control): wiped key ⇒ no overlay/one GET/zero writes; same-key re-arm ⇒ overlay mounts carrying d2 and `sendDeathSaveResult` receives payload `promptId: qa-fence-d2` (d1 POST impossible from the tab); byte-identical replay mounts with no warning.
- Order run: new files 12/12 green → `src/services/campaign` 27 files/300 green → `src/components/common` 89 files/732 green → `npm run lint` zero warnings.

**Live re-verification (test-campaign, :5173):** re-ran the exact run-O rig post-fix — fence scoped GET fired, overlay mounted, Roll POST body `{"promptId":"qa-fence-d2",…}` (stale d1 NEVER appears), exactly ONE `death_save` row honest to the live arm ("… (rolled 17) (1 successes, 0 failures)"), one console.warn disclosing the swap, zero console errors. Adjacent sanity legs: (a) legit pre-reload replay (armed key, fresh nav, no stall) still mounts the `.dsp-overlay` with zero warnings; (b) wiped-and-NOT-re-armed key across a stall ⇒ fence GET answered absent, ZERO ghost overlays, gate unharmed. Cleanup: Admin-panel clears (both DeleteConfirmModals), browser closed, exit state disk-ABSENT, store `{}`, log `[]`.

**Pitfall noted:** Done's `clearDeathSavePrompt` is mirror-gated — a mid-stall `page.evaluate(fetch)` re-arm never lands in the client runtime mirror, so Done drains the overlay without a DELETE (pre-existing decoy-rig artifact, identical pre-fix; the exit admin clear sweeps the key).
