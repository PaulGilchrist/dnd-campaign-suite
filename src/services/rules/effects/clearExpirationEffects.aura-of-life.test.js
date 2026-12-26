// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// SP-008: Aura of Life expiry cleanup leg — when the remove_active_buff
// expiration for 'Aura of Life' fires (the rounds:100 clock expiry OR the
// concentration-break seam both flush the production pair through
// clearPendingExpirations), the buff, the aura_of_life te badge, the
// auraOfLifeHpMaxProtected flag and the turn-start heal entry must ALL be
// purged together — previously the te badge persisted after the buff purge
// ("badge lies").
//
// Aura-family lane map: damage/service internals live in
// auraDamageService.test.js (#1284) and applyAuraDamage consumer shapes in
// applyAuraDamage.test.js (#1282) — this file owns EXPIRATION CLEAR only;
// the sibling clearExpirationEffects.test.js and
// clearExpirationEffects_additional_types.test.js delegate these types here.
// The handler is called DIRECTLY so unconditional wrapper writes cannot mask
// broken dispatch. logService is mocked inert: the expiry handlers emit no
// addEntry (the apply-side logs live in auraOfLifeHandler) — the mock
// isolates the import graph only.
// The retired remove_aura_of_life_buff type (no live producer) is NOT pinned;
// cleanup self-sufficiency is proven through the live remove_active_buff leg
// firing WITHOUT the pair's flag leg instead.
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
        { name: 'Aura of Life', effect: 'aura_of_life', duration: 'Concentration, up to 10 minutes', sourceCharacter: CLERIC, resistanceTypes: ['Necrotic'] },
        { name: 'Bless', effect: 'bless', sourceCharacter: CLERIC },
    ];
    runtimeStore[`${target}.auraOfLifeHpMaxProtected`] = true;
    runtimeStore[`${target}.turnStartEffects`] = [
        { type: 'aura_of_life_turn_start_heal', name: 'Aura of Life' },
        { type: 'heroism_temp_hp', name: 'Heroism' },
    ];
}

// Exact production payload registered by auraOfLifeHandler:109-112 (the
// rounds clock and the concentration-break seam both flush this pair through
// clearPendingExpirations).
const AURA_EXPIRATION_EFFECTS = [
    { type: 'remove_active_buff', buffName: 'Aura of Life' },
    { type: 'aura_of_life_hp_protection_end' },
];

beforeEach(() => {
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
});

describe('SP-008 Aura of Life expiry cleanup leg', () => {
    it('canonical pair purges buff, te badge, HP-max flag and turn-start heal together — another target\'s and another caster\'s badges survive', () => {
        seedAura(TARGET);
        runtimeStore['campaign.targetEffects'] = [
            { target: TARGET, effect: 'aura_of_life', source: CLERIC, duration: 'concentration' },
            { target: 'OtherAlly', effect: 'aura_of_life', source: CLERIC, duration: 'concentration' },
            { target: TARGET, effect: 'aura_of_life', source: 'OtherCaster', duration: 'concentration' },
        ];

        clearExpirationEffects(AURA_EXPIRATION_EFFECTS, TARGET, CLERIC, CAMPAIGN);

        // Only the expired aura is purged: the te filter is triple-scoped
        // (effect+target+source), so OtherAlly's badge (different target) and
        // OtherCaster's badge (different source, same target) stand; the
        // co-existing Bless buff and Heroism turn-start entry survive intact.
        expect(runtimeStore[`${TARGET}.activeBuffs`]).toEqual([
            { name: 'Bless', effect: 'bless', sourceCharacter: CLERIC },
        ]);
        expect(runtimeStore[`${TARGET}.auraOfLifeHpMaxProtected`]).toBe(false);
        expect(runtimeStore['campaign.targetEffects']).toEqual([
            { target: 'OtherAlly', effect: 'aura_of_life', source: CLERIC, duration: 'concentration' },
            { target: TARGET, effect: 'aura_of_life', source: 'OtherCaster', duration: 'concentration' },
        ]);
        expect(runtimeStore[`${TARGET}.turnStartEffects`]).toEqual([
            { type: 'heroism_temp_hp', name: 'Heroism' },
        ]);
    });

    it('remove_active_buff leg ALONE — the cleanup itself (not the pair\'s flag leg) drops the HP-max flag and drains the emptied te bucket to eviction', () => {
        seedAura(TARGET);
        runtimeStore['campaign.targetEffects'] = [
            { target: TARGET, effect: 'aura_of_life', source: CLERIC, duration: 'concentration' },
        ];

        // No aura_of_life_hp_protection_end leg here: this is the ONLY pin
        // that the ACTIVE_BUFF_NAME_CLEANUP itself drops the HP-max
        // protection flag (the pair's flag leg is redundant insurance), and
        // the only drain-to-evict pin for this lane.
        clearExpirationEffects([{ type: 'remove_active_buff', buffName: 'Aura of Life' }], TARGET, CLERIC, CAMPAIGN);

        expect(runtimeStore[`${TARGET}.activeBuffs`]).toEqual([
            { name: 'Bless', effect: 'bless', sourceCharacter: CLERIC },
        ]);
        expect(runtimeStore[`${TARGET}.auraOfLifeHpMaxProtected`]).toBe(false);
        expect(runtimeStore['campaign.targetEffects']).toBeUndefined(); // drain-to-evict: the emptied key is deleted, never persisted as an [] ghost
        expect(runtimeStore[`${TARGET}.turnStartEffects`]).toEqual([
            { type: 'heroism_temp_hp', name: 'Heroism' },
        ]);
    });

    it('empty runtime baseline → clean no-op: never throws, no spurious campaign write', () => {
        expect(() => clearExpirationEffects(AURA_EXPIRATION_EFFECTS, TARGET, CLERIC, CAMPAIGN)).not.toThrow();
        // removeTargetEffectsIfChanged write-gate: unchanged length means
        // the campaign store is never overwritten (no needless SSE broadcast).
        expect(runtimeStore['campaign.targetEffects']).toBeUndefined();
        // Per-target reads resolve to clean empty arrays downstream — a
        // re-fire against a target without the aura leaves the clean baseline.
        expect(runtimeStore[`${TARGET}.activeBuffs`]).toEqual([]);
        expect(runtimeStore[`${TARGET}.turnStartEffects`]).toEqual([]);
        expect(runtimeStore[`${TARGET}.auraOfLifeHpMaxProtected`]).toBe(false);
    });
});
