// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
// SP-008 family (#1189/S170 — Class C family extension of SP-008's
// clearExpirationEffects.aura-of-life.test.js, commit 87a0f78b8): Aura of
// Purity expiry cleanup leg — when the remove_active_buff expiration for
// 'Aura of Purity' fires (the rounds:100 'combat'-backstop clock maturity OR
// the concentration-break seam both flush the production leg through
// clearPendingExpirations), the buff, the aura_of_purity te badge AND the
// auraOfPuritySaveAdvantageConditions key must ALL be purged together —
// previously the te (+ the key) persisted after the buff purge ("badge lies";
// the key is the cast lane's second enforcement face).
//
// TWO removal paths, one shape: the CONCENTRATION seam is the first
// (clearAuraOfPurityBuffs opens with removeTargetEffectsByEffect — #1180);
// this clock-driven expiry seam is the SECOND.
//
// Aura-family lane map: the sibling SP-008 leg lives in
// clearExpirationEffects.aura-of-life.test.js (#1289); damage/service
// internals in auraDamageService.test.js (#1284) and applyAuraDamage
// consumer shapes in applyAuraDamage.test.js (#1282) — this file owns the
// PURITY EXPIRATION CLEAR only. The handler is called DIRECTLY so
// unconditional wrapper writes cannot mask broken dispatch. logService is
// mocked inert: the expiry handlers emit no addEntry (the apply-side logs
// live in auraOfPurityHandler) — the mock isolates the import graph only.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const runtimeStore = {};

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`] ?? null,
    setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
    setRuntimeObject: (name, obj) => { for (const [k, v] of Object.entries(obj)) runtimeStore[`${name}.${k}`] = v; return Promise.resolve(); },
    deleteRuntimeKey: vi.fn((name, key) => { delete runtimeStore[`${name}.${key}`]; }),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: () => Promise.resolve(),
}));

import { clearExpirationEffects } from './clearExpirationEffects.js';

const CAMPAIGN = 'test-campaign';
const CLERIC = 'Divine_Cleric';
const TARGET = 'ElderPaladin';

function seedAura(target) {
    runtimeStore[`${target}.activeBuffs`] = [
        { name: 'Aura of Purity', effect: 'aura_of_purity', duration: 'Concentration, up to 10 minutes', sourceCharacter: CLERIC, resistanceTypes: ['poison'] },
        { name: 'Bless', effect: 'bless', sourceCharacter: CLERIC },
    ];
    runtimeStore[`${target}.auraOfPuritySaveAdvantageConditions`] = ['blinded', 'charmed', 'deafened', 'frightened', 'paralyzed', 'poisoned', 'stunned'];
}

// Exact production payload registered by auraOfPurityHandler (the
// rounds:100 'combat'-backstop clock maturity and the concentration-break
// seam both flush this leg through clearPendingExpirations).
const AURA_EXPIRATION_EFFECTS = [
    { type: 'remove_active_buff', buffName: 'Aura of Purity' },
];

beforeEach(() => {
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
});

describe('SP-008 family Aura of Purity expiry cleanup leg (#1189/S170)', () => {
    it('production leg purges buff, te badge and conditions key together — another target\'s and another caster\'s badges survive', () => {
        seedAura(TARGET);
        runtimeStore['campaign.targetEffects'] = [
            { target: TARGET, effect: 'aura_of_purity', source: CLERIC, duration: 'concentration' },
            { target: 'OtherAlly', effect: 'aura_of_purity', source: CLERIC, duration: 'concentration' },
            { target: TARGET, effect: 'aura_of_purity', source: 'OtherCaster', duration: 'concentration' },
        ];

        clearExpirationEffects(AURA_EXPIRATION_EFFECTS, TARGET, CLERIC, CAMPAIGN);

        // Only the expired aura is purged: the te filter is triple-scoped
        // (effect+target+source — the SP-008 entry shape), so OtherAlly's
        // badge (different target) and OtherCaster's badge (different source,
        // same target) stand; the co-existing Bless buff survives intact.
        expect(runtimeStore[`${TARGET}.activeBuffs`]).toEqual([
            { name: 'Bless', effect: 'bless', sourceCharacter: CLERIC },
        ]);
        expect(runtimeStore[`${TARGET}.auraOfPuritySaveAdvantageConditions`]).toEqual([]);
        expect(runtimeStore['campaign.targetEffects']).toEqual([
            { target: 'OtherAlly', effect: 'aura_of_purity', source: CLERIC, duration: 'concentration' },
            { target: TARGET, effect: 'aura_of_purity', source: 'OtherCaster', duration: 'concentration' },
        ]);
    });

    it('remove_active_buff leg ALONE — the cleanup itself drains the emptied te bucket to eviction and clears the conditions key', () => {
        seedAura(TARGET);
        runtimeStore['campaign.targetEffects'] = [
            { target: TARGET, effect: 'aura_of_purity', source: CLERIC, duration: 'concentration' },
        ];

        clearExpirationEffects([{ type: 'remove_active_buff', buffName: 'Aura of Purity' }], TARGET, CLERIC, CAMPAIGN);

        expect(runtimeStore[`${TARGET}.activeBuffs`]).toEqual([
            { name: 'Bless', effect: 'bless', sourceCharacter: CLERIC },
        ]);
        expect(runtimeStore[`${TARGET}.auraOfPuritySaveAdvantageConditions`]).toEqual([]);
        expect(runtimeStore['campaign.targetEffects']).toBeUndefined(); // drain-to-evict: the emptied key is deleted, never persisted as an [] ghost
    });

    it('empty runtime baseline → clean no-op: never throws, no spurious campaign write', () => {
        expect(() => clearExpirationEffects(AURA_EXPIRATION_EFFECTS, TARGET, CLERIC, CAMPAIGN)).not.toThrow();
        // removeTargetEffectsIfChanged write-gate: unchanged length means
        // the campaign store is never overwritten (no needless SSE broadcast).
        expect(runtimeStore['campaign.targetEffects']).toBeUndefined();
        // Per-target reads resolve to clean empty arrays downstream — a
        // re-fire against a target without the aura leaves the clean baseline.
        expect(runtimeStore[`${TARGET}.activeBuffs`]).toEqual([]);
        expect(runtimeStore[`${TARGET}.auraOfPuritySaveAdvantageConditions`]).toEqual([]);
    });
});
