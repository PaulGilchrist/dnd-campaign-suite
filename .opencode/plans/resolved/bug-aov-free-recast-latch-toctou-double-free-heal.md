# Aura of Vitality once-per-turn latch is TOCTOU-raceable: two tabs land TWO free recasts in the same round for zero slots

## Summary

The `55dab5040` fix added the round-scoped `_auraOfVitalityFree_usedRound` latch so the picker's "free cast once per turn" promise can only be spent once per round (same-round recasts fall to the paid lane). The latch is a pure client-side check-then-act: each tab reads its own mirror of the caster bucket at commit time and stamps only after its heal commits. Two clients committing in the same window BOTH see "no latch stamped yet" and BOTH take the FREE lane — double free heals, zero slots spent, one surviving latch stamp.

## Steps to reproduce

Starting state: test-campaign, Initiative board mounted (Goblin 1 dead + others fine), ElderPaladin concentrating on Aura of Vitality (aura te rows live on caster + an aura member), `spell_slots_level_3 = 0`, and the latch already stamped for the current setup so both tabs must be in the SAME round with the free lane armed (round-wrapped once after the paid activation).

1. GM tab (localhost:5173): pay-activate Aura of Vitality (slot 1→0), let the round wrap to 2 (scoped PATCH `combatSummary.round` 1→2 + turn-walk settle). Verify the sheet popup reads `Slots Remaining: 0` + `Free Cast — no spell slot consumed`.
2. Open TWO additional tabs as network-origin clients (same isolated browser context, `http://<en0-ip>:5173`), select test-campaign in each, navigate both to the ElderPaladin character sheet.
3. In BOTH tabs: click the Aura of Vitality row → popup shows the Free Cast banner → `Cast Spell` → picker → select the ElderPaladin row (`Select ElderPaladin, N of 224 HP`) → stop with the picker open in both.
4. Commit both pickers simultaneously — e.g. from one of the LAN tabs via `page.context().pages()` and `Promise.all(pages.map(p => p.evaluate(() => [...document.querySelectorAll('.sp-modal button')].find(b => /Cast Aura of Vitality/.test(b.textContent)).click())))`.
5. `GET /api/campaigns/test-campaign/log` and `GET /api/campaigns/test-campaign/ElderPaladin`.

## Expected behavior

The once-per-round latch is honored across clients: exactly ONE free heal commits; the loser's commit either falls to the paid lane (and, with 0 slots, refuses honestly) or re-anchors and shows the refusal. Never two free heals in one round.

## Actual behavior

Both commits land on the FREE lane. Live witness (round 2, `spell_slots_level_3 = 0` before the race — the paid lane could not have healed, so both heals are unambiguously free):

- log delta: 2× `spell | ElderPaladin — Spell: Aura of Vitality`, 2× `hp_change | ElderPaladin heals 3 HP (201/224 HP)` and `heals 6 HP (204/224 HP)`, 2× `ability_use` cast rows.
- bucket: `spell_slots_level_3` stays 0 (no payment), `_auraOfVitalityFree_usedRound` = single stamp `{round:2, activeCreature:'ElderPaladin'}`.

Zero console errors in any tab. Single-tab law is correct (same-round second cast falls to the paid lane — re-verified this run), and the round-wrap re-arm works; the defect is exclusively the cross-client check-then-act window between reading the latch and stamping it.

## Likely location

Confident: `src/services/rules/spells/spellPreparationService.js` — `auraOfVitalityFreeCast` → `auraOfVitalityFreeRecastLatchBlocks` reads `getRuntimeValue(playerName, '_auraOfVitalityFree_usedRound')` at commit time, and the stamp (`markOncePerTurn` idiom, `fortified_health`/`_fortifiedHealth_usedRound` precedent) is written later by the heal commit as an independent scoped PATCH slice lane (`2bdd32eab`). The field-merge PATCH protects DIFFERENT fields from clobbering; it does nothing for same-field check-then-act: both writers see the pre-stamp value and both PATCH their heal + stamp.

## Suggested fix

Move the latch decision server-side or make it CAS-guarded. Options:

1. Server lane: stamp the latch as part of the heal's write batch with a conditional — e.g. reject (`409`/named refusal echo) a second same-round `_auraOfVitalityFree_usedRound` write when the stored round already equals the current round (mirror the adjudication-claim lane's server-side first-write-wins precedent).
2. Client belt: re-verify the latch AFTER the stamp echo settles and refund/convert the loser — strictly worse (the heal row already landed).
3. Cheapest honest variant: route the free-heal commit so the latch stamp and the heal ride ONE guarded write (the guarded combatSummary lane's `baseVersion` 409 re-apply is the existing in-repo precedent for exactly this pattern).

Investigation needed: where `markOncePerTurn` writes `_auraOfVitalityFree_usedRound` relative to the heal POST in the AoV picker commit path (`useSimpleSpellHandlers.js` / `auraOfVitalityHandler.js`).

## Severity

Data integrity risk (minor blast radius): the just-shipped latch promise is silently defeated on the supported player↔player own-character lane — two same-round free 2d6 heals for one activation. No crash, no console noise, the ledger honestly shows both heals, so nothing tells the table the once-per-turn law was violated.

## Resolution

FIXED 2026-12-07. The diagnosis was correct: `consumeFreeCast` stamped `_auraOfVitalityFree_usedRound` fire-and-forget via `setRuntimeValue` AFTER the client-mirror gate read — a pure per-client check-then-act that the `2bdd32eab` field-merge (different-fields protection) cannot arbitrate.

**What changed (option 3 from the suggestion, the guarded single-claim variant, mirrored on the adjudication-claim / combatSummary `baseVersion` first-write-wins precedent):**

- `server/routes/campaigns-changedata.js` — the scoped char-bucket PATCH lane gains `staleRoundLatchStamp`: a record-shaped (`{round, activeCreature}`) `<name>_usedRound` stamp whose round does NOT exceed the stored one 409s with `{staleLatch, field, heldRound}` BEFORE anything is stored or published. Eviction writes (null) and the MA-0013 SCALAR numeric latch shape (monster-reaction lanes, whose client gates compare equality, not `>`) pass untouched; the guard fires only on the record shape `markOncePerTurn`-style claim writers produce — which also puts the sibling `_fortifiedHealth_usedRound` under the same protection.
- `src/hooks/runtime/useRuntimeState.js` — new `claimOncePerRoundLatch()` export: an AWAITED single-field PATCH whose local mirror is written only after an ack; 409 / unconfirmed write resolves `false` (fail toward PAID, never toward free); bucket-absent 404 rides the whole-mirror creation POST exactly like `patchCharacterBucket`'s fallback.
- `src/services/rules/spells/spellPreparationService.js` — `prepareSpellCast` now AWITS the latch claim (`claimFreeCastLatchIfNeeded`) BEFORE the heal can commit: an AoV-channel free cast must WIN the server-side stamp; a lost claim demotes the cast to the PAID lane (with 0 slots the confirm seam's SP-005 unpaid gate refuses honestly, logging `aura_of_vitality_refused`). The old stamp branch in `consumeFreeCast` is deleted (no dual-writer). AoV is 2024-only disk-side (`public/data/2024/spells.json`; 5e census zero) — no dual-ruleset twin needed.

**Verification:**

- Live repro (pre-fix): GM tab paid-activated AoV (slot 1→0), two LAN-context tabs dwelled pickers `Promise.all`'d on the CTA at round 1 → TWO free heals logged (`heals 2 HP`, `heals 7 HP`), `spell_slots_level_3: 0`, single latch stamp, zero console — bug confirmed byte-for-byte as filed.
- Live re-verify (post-fix, on the playbook throwaway-server lane `:8123` serving fresh dist + new route code — the running :80 API has no watcher; dev pair untouched): round wrapped to 2 (latch held round 1), same two-tab dwelled-picker simultaneous commit → EXACTLY ONE free heal landed (`heals 3 HP (210/224)` trio + latch `{round:2}` + slot 0), the loser fell to the paid lane and refused honestly — ONE `aura_of_vitality_refused` row `No spell slot available at level 3 — Aura of Vitality refused.`, zero writes, picker stays open (SP-005 doctrine), its only console line the honest 409 resource log. Server log carries the named guard refusal. Adjacent sanity: same-tab same-round recast shows the PAID face (`Slots Remaining: 0`, no banner) and the popup-level honest gate (`spell-detail-no-slots` + disabled Cast Spell, zero writes); round-wrap re-arm + free commit proven by the race winner itself.
- Tests: new `server/routes/campaigns-changedata.roundlatch-guard.test.js` (8 legs: 409 same-round, accepted first stamp / higher-round re-arm, refused stale-low round, null eviction passes, scalar shape untouched, `_fortifiedHealth_usedRound` guarded identically, non-latch fields merge); `spellPreparationService.auraOfVitalityFreeRecastLatch.test.js` re-pinned to the claim seam (13 legs incl. lost-claim→paid and lost-claim-at-0-slots→slotConsumed:false). Touched folders green: rules/spells + hooks/runtime (1162), hooks/combat (2000), char-sheet/automation/combat/initiative (17194), server/routes (2241). FULL suite green: 4458 files / 48236 tests. `npm run lint` zero warnings; `no-timers-guard` OK (round numbers only, never a clock).
- Hygiene: ElderPaladin `Aura of Vitality` cold-grant restored byte-exact (`6e4341e4…`, 15-char aggregate `1cfe02e9…` start==exit); throwaway :8123 killed by PID; change-data `{}` + log `[]` + store files ABSENT via Admin clears on both disk-sharing processes; dev pair (:80 + :5173) left running as provided.
