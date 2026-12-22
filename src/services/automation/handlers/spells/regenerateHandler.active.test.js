// @maintained-by-ai 2026-11-27
// ── regenerate QUARTET seam map (shared subject: regenerateHandler.js) ──────────
//   #1946 .active   (this) — audit + load-guard lane: dead-export census and
//                     duration-policy verification for the ACTIVE-regen flag. No
//                     behavioral pins: every active-flag READ seam is owned and
//                     pinned STRONGER in its home file (table below).
//   #1947 .apply    — applyRegenerateEffect healing application (expression
//                     resolution, max-HP clamp, applyHealingToTarget, logs, badge,
//                     and the subject's ONLY regenerateActive write pin, L207-211
//                     exact-array census: [['Goblin','regenerateActive',true,c]]).
//   #1948 .sp096    — FIX-SPECIFIC lock lane: SP-096 PC maxHp from runtime
//                     hitPoints vs combatSummary 1/1 placeholder, honest zero-heal
//                     message, monster-lane byte-identical. Lock-only; badge
//                     stamp pins shed to #1947 (#1948's L11/L164 shed notes).
//   #1949 .test     — RETIRED 2026-12-22 (S45 dead-registry-arm removal,
//                     fixpass#1130, Class E): the handle() orchestration pins,
//                     the HANDLER_MAP registration-wiring pin, and the
//                     dormant-lane data pin died WITH the deleted faces
//                     (registry arm 'regenerate' + handle()). The file was
//                     deleted — evidence: the export census below, the
//                     deletion comment in regenerateHandler.js, and the
//                     fixpass#1130 report. The disk-row shape fact stays
//                     pinned end-to-end by spellCastService.heal.test.js
//                     (REAL disk rows → SERVICE_HANDLED shield → chain arm;
//                     executeHandler asserted NOT called).
//
// Export liveness (repo-wide grep incl. string dispatch, RE-VERIFIED 2026-11-27;
// handle leg RE-VERIFIED + UPDATED 2026-12-22 by fixpass#1130 S45):
//   · handle                — DELETED 2026-12-22 (S45 dead-registry-arm
//                         removal, fixpass#1130, Class E — 100%-sure bar):
//                         the registry arm `regenerate: handleRegenerate`
//                         (automation/index.js HANDLER_MAP) + the handle()
//                         face + isRegenerateSpell + REGEN_NAME + the
//                         getCombatContext import all deleted together. Trace:
//                         handle was reachable ONLY via executeHandler →
//                         resolveHandler → HANDLER_MAP['regenerate'], and NO
//                         production producer ever fed automation.type
//                         'regenerate' — both ruleset Regenerate rows carry
//                         'healing_start_of_turn' (spells.json / 2024/
//                         spells.json), the SERVICE_HANDLED_SPELLS shield
//                         (triggerSpells.js, gate :509) routes disk casts to
//                         the handleRegenerate chain arm →
//                         helpers.applyRegenerateSpell, the modal lane enters
//                         via confirmRegenerate → applyRegenerateEffect
//                         DIRECTLY, the only hand-built type-'regenerate'
//                         producer (useSimpleSpellHandlers runRegenerate) feeds
//                         confirmRegenerate, and the former dispatch edge
//                         (regenerateService.triggerRegenerate) was excised by
//                         the #1398 census. The 'regenerate_target_selection'
//                         popup handle composed has ZERO component consumers.
//                         Its pin lane (#1949 regenerateHandler.test.js) was
//                         deleted WITH the faces — see the #1949 lane note
//                         above (never delete-to-pass: baseline was GREEN;
//                         the deletion IS the fix).
//   · applyRegenerateEffect — LIVE: index.js re-export; consumed by the modal
//                         lane's target-selection confirm via
//                         regenerateService.confirmRegenerate (runRegenerate).
//                         Owned by #1947 (+ #1948 fix locks).
//   · isRegenerateActive — DELETED 2026-12-14 (dead-export deletion tier,
//                         owner-approved blanket; backlog "Proceed per recorded
//                         rulings"). Was a DEAD EXPORT: zero production callers
//                         (grep re-verified at deletion: only the source
//                         definition + sibling-header prose). Every live reader
//                         of the 'regenerateActive' runtime key reads it
//                         directly (truthy, NOT via the old strict-===
//                         predicate): turnStartEffects.js (fallback tick gate +
//                         typed-row gate), restRules-shortRest.js,
//                         restRules-longRest.js, useInitiativeEffects.js,
//                         clearExpirationEffects.js ('remove_regenerate_buff' →
//                         clearFlagKeys(['regenerateActive','regenerateSource'])).
//                         Per tally precedent #1916 the predicate describe stayed
//                         REMOVED; the deletion also retires the divergent second
//                         definition of "active" (strict === true vs the truthy
//                         reads live consumers use) and orphaned nothing (import
//                         at source L1 shared with the live stamp path — still
//                         live). Readers cited by NAME per run2 line-drift note.
//
// Duration/timers policy audit (RE-VERIFIED against current bytes 2026-11-27):
// regenerateHandler.js stores NO duration — no addExpiration, no round
// countdown, no setTimeout/setInterval; Date.now() appears only as log-row
// timestamps (benign allowlist category). The ≥1-hour spell duration is
// combat-scoped per owner canon: cleared at a new-initiative seam
// (useInitiativeEffects.js L274-275, full-HP restore + flag clear), short/long
// rest (restRules L409-411 / L359-361), and the
// spellCastService/execution/helpers.js L541-545 'remove_regenerate_buff'
// expiration — whose comment explicitly disavows a fabricated hour→round
// countdown (fix#336S/#1483). The stale "retired 600-rounds recipe" flag this
// header carried is RESOLVED — nothing to hand to the expiration-lane owner.
// Turn-based ✓.
//
// Active-flag READ-seam coverage map (why this lane adds zero behavioral tests):
//   • turn seam, typed disk-expression row: expirations_additional.test.js
//     L247-265 (fix#356(a) one-authoritative-writer exact-HP arithmetic,
//     stateful store, hpWrites toEqual [13]) + L284+ (flag-false zero-write leg).
//   • turn seam, flat-1 fallback tick (cast lanes stamp the flag without a
//     typed row — helpers.js:538, regenerateHandler.js applyRegenerateEffect's
//     regenerateActive stamp):
//     expirations_additional.test.js L262-267 (exactly one +1 census).
//   • initiative seam: useInitiativeEffects.invisibilityRegen.test.js L140+
//     (per-creature restore, other creatures' regen survives — owner ruling
//     2026-11-10).
//   • rest seams: restRules-shortRest.test.js L435+ / restRules-longRest.test.js
//     L732+ (per-creature clear censuses).
//   • expiration seam: clearExpirationEffects.test.js L396 (typed
//     remove_regenerate_buff row → clearFlagKeys).
// All five pins are stronger than anything restatable here (stateful stores,
// exact ordered write arrays, zero-spend censuses) — per no-duplication scout
// law, this lane does not mirror them.
//
// Monster-variant note (owner brief "fire/cold-paused RAW"): the pause-on-damage
// clause exists ONLY in bestiary trait prose (e.g. monsters.json revenant
// L55751 "Fire or Radiant damage ... doesn't function at the start of its next
// turn"); the cleric spell Regenerate in spells.json has no such clause and
// this handler implements none. Nothing to pin; any future monster-trait regen
// lane belongs to the trait subsystem, not this subject.
// ──────────────────────────────────────────────────────────────────────────────
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

import { applyRegenerateEffect } from './regenerateHandler.js';

describe('regenerateHandler active-predicate lane', () => {
    // isRegenerateActive describe REMOVED — dead export, see header census.
    // Load guard only: pins the module still resolves under the mocked runtime
    // seam and the export index.js consumes (the applyRegenerateEffect
    // re-export — the S45 pass retired the handle() face + its registry arm,
    // see header census) remains callable surface — fails loudly if the import
    // at index.js orphans or the module grows a load-time dependency on the
    // runtime store.
    it('module loads with mocked runtime seams and exposes its live export surface', () => {
        expect(typeof applyRegenerateEffect).toBe('function');
    });
});
