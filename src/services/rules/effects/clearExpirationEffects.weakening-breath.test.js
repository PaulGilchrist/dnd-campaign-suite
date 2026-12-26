// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
/**
 * MA-0102 lane: weakening_breath_auto_success expiration type ONLY — the
 * Weakening Breath auto-success leg (RAW "After 1 minute, it succeeds
 * automatically" — owner duration law, AGENTS.md restated 2026-11-29: 1
 * round = 6 seconds ⇒ the producer arms a FINITE 10-round count carrying the
 * until:'combat' sweep marker; this leg fires when that count matures at a
 * round seam OR earlier when sweepCombatScopedExpirations drains the marked
 * entry at a combat boundary — never on a wall clock). Reached through the PUBLIC clearExpirationEffects
 * wrapper with a single-type list; multi-type dispatch is owned by
 * clearExpirationEffects.test.js.
 *
 * Handler under test: the 'weakening_breath_auto_success' leg in
 * clearExpirationEffects.js. Pins:
 *   - write budget (#1292): the campaign.targetEffects rewrite is GATED on
 *     something actually being removed; the auto-success log is UNCONDITIONAL
 *   - filter scoping (#1295-fix): AND-triple effectKey + target + source
 *     (the expiry payload carries source — weakeningBreathService.js arms it
 *     on every grant; fix#44 house shape). A second dragon's weakening_breath
 *     te on the SAME target SURVIVES its sibling's clock — pre-fix the
 *     source-blind filter collateral-stripped it; the survivor assertion in
 *     the two-dragon test below is the deliberately flipped #1295 pin.
 *   - canonical writer: a drained-last-row filter EVICTS the bucket key
 *     (writeTargetEffectsBucket drain-to-evict producer law, owner ruling
 *     2026-12-01 — the bucket law itself is owned by
 *     combat/conditions/targetEffectsBucket.test.js; this file pins only that
 *     this handler routes through it, never a bare `[]` POST).
 *
 * Null/legacy shapes (source-less clocks, source-less te rows) are NOT pinned:
 * the producer guards attackerName and stamps source on every grant, and the
 * disk census shows zero weakening_breath rows in public/campaigns — the
 * no-legacy policy bars legacy-shape fixtures as regression protectors.
 *
 * Owned elsewhere — do not duplicate here:
 *   - clock/expiration registration payload (type, effectKey, rounds:
 *     10 finite + until:'combat' marker):
 *     services/rules/features/weakeningBreathService.test.js
 *   - roll-time strCheckDisadvantage consumers:
 *     hooks/combat/d20RollComputation.weakening-breath.test.js,
 *     components/encounter/MonsterCardHelpers.weakening-breath.test.js,
 *     components/char-sheet/modals/shared/SaveAttackAoeModal.weakening-breath.test.jsx,
 *     hooks/combat/handlers/handlePlainDamage.weakening-breath.test.js
 *   - te registry definition: targetEffectDefinitions.test.js
 *
 * Cited by: clearExpirationEffects.test.js:35-36 and
 * clearExpirationEffects_additional_types.test.js:18-19 (both disclaim this
 * type to this file).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const runtimeStore = {};
const logs = [];
// Every runtime write made during a fire, as `${name}.${key}` — the
// write-count budget that makes gated-vs-unconditional explicit (#1292).
const writes = [];

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: (name, key, value) => { writes.push(`${name}.${key}`); runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
    deleteRuntimeKey: (name, key) => { writes.push(`${name}.${key}`); delete runtimeStore[`${name}.${key}`]; return Promise.resolve(); },
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: (campaign, entry) => { logs.push({ campaign, entry }); return Promise.resolve(); },
}));

import { clearExpirationEffects } from './clearExpirationEffects.js';

const CAMPAIGN = 'test-campaign';
const GOLD = 'Adult Gold Dragon 1';
const BLUE = 'Adult Blue Dragon 1';
const TARGET = 'EvasiveFighter';
const FOREIGN_TARGET = 'SomeoneElse';

// Production-shaped expiration entry — weakeningBreathService arms exactly
// this { type, effectKey, source, target } payload on every failed save.
const EXPIRATION = [{ type: 'weakening_breath_auto_success', effectKey: 'weakening_breath', source: GOLD, target: TARGET }];

// Exact log payload pinned byte-for-byte against the handler's addEntry call.
const AUTO_SUCCESS_LOG = {
    campaign: CAMPAIGN,
    entry: {
        type: 'automation',
        automationType: 'weakening_breath_auto_success',
        characterName: TARGET,
        sourceName: GOLD,
        abilityName: 'Weakening Breath',
        description: "EvasiveFighter has suffered Adult Gold Dragon 1's Weakening Breath past its authored 1 minute (10 rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier) — the repeat save succeeds automatically; the effect ends.",
        timestamp: expect.any(Number),
    },
};

beforeEach(() => {
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    logs.length = 0;
    writes.length = 0;
});

describe('MA-0102 weakening_breath_auto_success expiration type', () => {
    it('strips only THIS clock\'s weakening_breath te in exactly one gated write; foreign targets, other effects, and a SECOND DRAGON\'s te on the same target survive (#1295-fix flipped pin); logs the auto-success verbatim', () => {
        const ownTe = { target: TARGET, effect: 'weakening_breath', source: GOLD, dc: 21, damageSubtractDie: '1d6' };
        const secondDragonTe = { target: TARGET, effect: 'weakening_breath', source: BLUE, dc: 19 };
        const foreignTe = { target: FOREIGN_TARGET, effect: 'weakening_breath', source: GOLD };
        const unrelatedTe = { target: TARGET, effect: 'bless', source: 'Cleric 1' };
        runtimeStore['campaign.targetEffects'] = [ownTe, secondDragonTe, foreignTe, unrelatedTe];

        clearExpirationEffects(EXPIRATION, TARGET, GOLD, CAMPAIGN);

        // Filter is the AND-triple effectKey + target + source (#1295-fix) —
        // the payload's source (GOLD) is consulted, so BLUE's te on TARGET
        // survives GOLD's clock. Pre-fix this asserted [foreignTe, unrelatedTe]
        // (BLUE collateral-stripped) — flipped here.
        expect(runtimeStore['campaign.targetEffects']).toEqual([secondDragonTe, foreignTe, unrelatedTe]);
        expect(writes).toEqual(['campaign.targetEffects']);
        expect(logs).toEqual([AUTO_SUCCESS_LOG]);
    });

    it('single-source self-expiry: the only weakening_breath te on the target belongs to the clock\'s source — stripped through the canonical bucket writer, key evicted (never an [] ghost)', () => {
        const ownTe = { target: TARGET, effect: 'weakening_breath', source: GOLD, dc: 21 };
        runtimeStore['campaign.targetEffects'] = [ownTe];

        clearExpirationEffects(EXPIRATION, TARGET, GOLD, CAMPAIGN);

        // Drain-to-evict: the emptied bucket DELETEs the key outright
        // (writeTargetEffectsBucket producer law) — an empty-array POST would
        // leave an `[]` ghost in change-data.
        expect(runtimeStore['campaign.targetEffects']).toBeUndefined();
        expect(writes).toEqual(['campaign.targetEffects']);
        expect(logs).toEqual([AUTO_SUCCESS_LOG]);
    });

    it('no weakening_breath te present → zero targetEffects writes (gated), but the auto-success log still fires once', () => {
        runtimeStore['campaign.targetEffects'] = [];

        clearExpirationEffects(EXPIRATION, TARGET, GOLD, CAMPAIGN);

        expect(writes).toEqual([]);
        expect(logs).toEqual([AUTO_SUCCESS_LOG]);
    });
});
