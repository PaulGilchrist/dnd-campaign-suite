// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 08:21:39
// SP-008 family (#1196/S177 — Class C family extension of the
// clearExpirationEffects.aura-of-life.test.js (#1289) +
// clearExpirationEffects.aura-of-purity.test.js (#1189/S170) siblings): Holy
// Aura expiry cleanup leg — when the remove_active_buff expiration for
// 'Holy Aura' fires (the rounds:10 'combat'-backstop clock maturity OR a
// sweep seam both flush the production leg through clearPendingExpirations),
// the buff AND the holy_aura te badge must be purged together, and this
// target must drop from the caster's holyAuraTargets roster — previously the
// te persisted after the buff purge ("badge lies"; #1191 follow-on 2). The
// roster is the lane's namesake enforcement key (the handler's own
// HOLY_AURA_TARGETS_KEY — isHolyAuraActive / the fiend-undead blind lane
// chain it); the per-cast save-DC key is deliberately NOT cleared at this
// per-target seam (a surviving target's blind lane still reads it, and it
// goes inert once this target's te dies — the blind lane is te-gated first).
//
// Aura-family lane map: the sibling SP-008 leg lives in
// clearExpirationEffects.aura-of-life.test.js (#1289), the purity twin in
// clearExpirationEffects.aura-of-purity.test.js (#1189/S170) — this file owns
// the HOLY AURA EXPIRATION CLEAR only. The handler is called DIRECTLY so
// unconditional wrapper writes cannot mask broken dispatch. logService is
// mocked inert: the expiry handlers emit no addEntry (the apply-side logs
// live in holyAuraHandler) — the mock isolates the import graph only.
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
        { name: 'Holy Aura', effect: 'holy_aura', duration: 'Concentration, up to 1 minute', sourceCharacter: CLERIC, auraRange: 30 },
        { name: 'Bless', effect: 'bless', sourceCharacter: CLERIC },
    ];
    // The caster-side lane keys written by holyAuraHandler (holyAuraSaveDc /
    // holyAuraTargets): the per-cast save DC + the target roster.
    runtimeStore[`${CLERIC}.holyAuraSaveDc`] = 16;
    runtimeStore[`${CLERIC}.holyAuraTargets`] = [target, 'OtherAlly'];
}

// Exact production payload registered by holyAuraHandler's addExpiration call
// (the rounds:10 'combat'-backstop clock maturity and the sweep seams both
// flush this leg through clearPendingExpirations).
const AURA_EXPIRATION_EFFECTS = [
    { type: 'remove_active_buff', buffName: 'Holy Aura' },
];

beforeEach(() => {
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
});

describe('SP-008 family Holy Aura expiry cleanup leg (#1196/S177)', () => {
    it('production leg purges buff, te badge and the roster membership together — another target\'s and another caster\'s badges survive; the per-cast DC key survives', () => {
        seedAura(TARGET);
        runtimeStore['campaign.targetEffects'] = [
            { target: TARGET, effect: 'holy_aura', source: CLERIC, duration: 'concentration' },
            { target: 'OtherAlly', effect: 'holy_aura', source: CLERIC, duration: 'concentration' },
            { target: TARGET, effect: 'holy_aura', source: 'OtherCaster', duration: 'concentration' },
        ];

        clearExpirationEffects(AURA_EXPIRATION_EFFECTS, TARGET, CLERIC, CAMPAIGN);

        // Only the expired aura is purged: the te filter is triple-scoped
        // (effect+target+source — the SP-008 entry shape), so OtherAlly's
        // badge (different target) and OtherCaster's badge (different source,
        // same target) stand; the co-existing Bless buff survives intact; the
        // roster drops THIS target only (OtherAlly's membership stands — its
        // aura is still live); the per-cast save-DC key survives (a surviving
        // target's blind lane still reads it).
        expect(runtimeStore[`${TARGET}.activeBuffs`]).toEqual([
            { name: 'Bless', effect: 'bless', sourceCharacter: CLERIC },
        ]);
        expect(runtimeStore[`${CLERIC}.holyAuraTargets`]).toEqual(['OtherAlly']);
        expect(runtimeStore[`${CLERIC}.holyAuraSaveDc`]).toBe(16);
        expect(runtimeStore['campaign.targetEffects']).toEqual([
            { target: 'OtherAlly', effect: 'holy_aura', source: CLERIC, duration: 'concentration' },
            { target: TARGET, effect: 'holy_aura', source: 'OtherCaster', duration: 'concentration' },
        ]);
    });

    it('remove_active_buff leg ALONE — the cleanup itself drains the emptied te bucket to eviction and drops the roster membership', () => {
        seedAura(TARGET);
        runtimeStore['campaign.targetEffects'] = [
            { target: TARGET, effect: 'holy_aura', source: CLERIC, duration: 'concentration' },
        ];

        clearExpirationEffects([{ type: 'remove_active_buff', buffName: 'Holy Aura' }], TARGET, CLERIC, CAMPAIGN);

        expect(runtimeStore[`${TARGET}.activeBuffs`]).toEqual([
            { name: 'Bless', effect: 'bless', sourceCharacter: CLERIC },
        ]);
        expect(runtimeStore[`${CLERIC}.holyAuraTargets`]).toEqual(['OtherAlly']);
        expect(runtimeStore['campaign.targetEffects']).toBeUndefined(); // drain-to-evict: the emptied key is deleted, never persisted as an [] ghost
    });

    it('empty runtime baseline → clean no-op: never throws, no spurious campaign write, no roster write', () => {
        expect(() => clearExpirationEffects(AURA_EXPIRATION_EFFECTS, TARGET, CLERIC, CAMPAIGN)).not.toThrow();
        // removeTargetEffectsIfChanged write-gate: unchanged length means
        // the campaign store is never overwritten (no needless SSE broadcast).
        expect(runtimeStore['campaign.targetEffects']).toBeUndefined();
        // Per-target reads resolve to clean empty arrays downstream — a
        // re-fire against a target without the aura leaves the clean baseline.
        expect(runtimeStore[`${TARGET}.activeBuffs`]).toEqual([]);
        // The roster leg is dirty-guarded: with no roster in the store the
        // key never materializes — ZERO caster-side writes.
        expect(runtimeStore[`${CLERIC}.holyAuraTargets`]).toBeUndefined();
    });
});
