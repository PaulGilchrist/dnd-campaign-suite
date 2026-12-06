# Bug: Two-tab same-character own-key writes — whole-bucket POST last-writer-wins silently reverts the other tab’s ACKED edit and leaves a ghost ledger row

## Summary

Character-bucket runtime writes (`setRuntimeValue`/`setRuntimeBatch` on `POST /api/campaigns/<c>/<Name>`) ship the WRITING TAB’S ENTIRE LOCAL MIRROR as a whole-bucket replace. When two tabs playing the SAME character commit different fields within the SSE echo window (~sub-second), the later-arriving POST carries the other field’s STALE value and stomps the earlier, already-ACKed write. Both writes return 200, both tabs converge on the winner’s bytes with zero error/warning/feedback, and for HP edits the `hp_change` ledger row for the lost transition remains permanently — the chronicle/log then claims a state change that the store never held.

This is the supported multi-writer class (player↔player / player↔GM own-character keys on the shared runtime store, per the Single-GM-Machine ruling `01b365af5`: “the only supported multi-writer scenarios are player↔player and player↔GM … own-character keys in the shared runtime store. Concurrency/merge protection work belongs on those only”). The two precedent races in this family on the map lanes (indoor `players[]` `bdbdb850d`, hex `marchingOrder` `09c806b5e`) were fixed with merge-on-adoption; the character-bucket lane has no equivalent protection.

## Steps to reproduce

Rig (two same-character clients; two LAN tabs in ONE isolated context behave identically to two machines for store laws):

1. In `test-campaign`, open two LAN-origin tabs (`http://<en0-ip>:5173`, same isolated context so one Playwright driver can reach both via `page.context().pages()`); select `test-campaign` in both. Both auto-mount the `AasimarTest` sheet.
2. Settle both sheets (~2 s). Baseline bucket: `currentHitPoints 61`, `gold 9999` (from prior edits; any two distinct values work).
3. Simultaneously (via `Promise.all` in one driver call, ~0–1 ms apart): tab A opens the sheet HP `HiddenInput`, types a new value (e.g. `58`), presses Enter; tab B opens the Gold input, types a new value (e.g. `8888`), presses Enter. (Pre-focus/pre-type both inputs, fire only the two Enter presses concurrently — the POST body is composed at dispatch.)
4. Wait ~2.5 s. `GET /api/campaigns/test-campaign/change-data` → `AasimarTest`.
5. Observe: exactly ONE of the two committed fields holds its new value; the other reverted to its pre-race value. Both tabs’ UI shows the reverted value (honest adoption of the winner echo) but NEITHER tab showed any error/toast — the losing tab’s user watched their own accepted edit vanish silently. The `POST /<Name>` for BOTH tabs answered 200 (no 4xx/409, no `conflict` flag).
6. `GET /api/campaigns/test-campaign/log` → the `hp_change` row for the LOST HP write is present (`delta -3, currentHp 58`) even though the bucket never held 58 after the race.
7. Re-run inverts the victim depending on arrival order (round 2: HP lost, gold won). 2/2 races stomped one ACKED field write.

## Expected behavior

On a lane the owner ruling names as multi-writer-supported with merge protection in scope, a committed-and-ACKed scalar field write from one client must not be silently reverted by another client’s write of a DIFFERENT field on the same bucket. Options in the existing architecture:
- route single-field char-bucket writes through the scoped PATCH lane (already field-merges: 200 body carries `appliedFields`), or
- server-side field-level merge for char-bucket POSTs (same three-way shape as `mergeUnflushedPlayers`/`mergeUnflushedMarchingOrder` on the map lanes), or at minimum
- stamp the bucket with a version and 409 a stale-base whole-bucket POST so the loser re-reads and re-applies (the `boardVersion`/`staleCombatSummaryBase` precedent on combatSummary).

## Actual behavior

- Whole-bucket replace POSTs from both tabs; the later arrival wins ALL fields, reverting the earlier ACKED edit to the winner’s stale mirror value.
- Zero visible feedback in the losing tab (no strip, no toast, no console line — verified both tabs clean).
- Ghost audit: `hp_change currentHp 58` (delta -3) row permanently logged for a value the store never held post-race; Chronicle composes HP transitions from these rows.

## Likely location

Confident (observed wire shape): `src/hooks/runtime/useRuntimeState.js` — `setRuntimeValue`/`setRuntimeBatch` for character buckets “POST the writing tab’s WHOLE local mirror” (documented in the playbook; captured request bodies confirmed: `{"value":{"hitPoints":143,"currentHitPoints":47,"gold":8888,…18 keys…}}`). Server side: `server/routes/campaigns-changedata.js` char-bucket POST handler (whole replace; no base-version guard — `staleCombatSummaryBase` covers only `combatSummary`). The HP ledger producer is `src/components/char-sheet/char-summary/CharHitPoints.jsx` (`addEntry` fires unconditionally on any nonzero delta, client-side, independent of what the bucket ends up storing).

## Suggested fix

Start with `useRuntimeState.js`’s char-bucket write path: scalar-key commits (`currentHitPoints`, `gold`, spell slots…) could ride the existing scoped PATCH lane (`{value:{<key>:…}}` field-merges server-side and SSE-echoes the FULL merged bucket, so adopters stay byte-true); array fields (`deathSaves`, `activeBuffs`) don’t merge under PATCH today — either keep whole-bucket POST for array-carrying batches (rarity tradeoff) or extend the PATCH handler with a documented replace-for-arrays rule. Alternative if whole-bucket POST must stay: add a char-bucket `bucketVersion` + stale-base 409 → client re-reads and re-applies the single field once (the guarded-join pattern). Whatever shape is chosen, re-verify with the two-tab Enter race above.

## Severity

**Data integrity risk.** A player’s committed, server-ACKed edit to their own character silently reverts on a supported multi-writer lane, and the HP ledger + Chronicle permanently record a transition that never persisted. The owner ruling explicitly places merge-protection responsibility on exactly this lane.
