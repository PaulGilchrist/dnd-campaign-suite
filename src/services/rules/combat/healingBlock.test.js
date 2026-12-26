// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-0016 heal-block owner lane: healingBlock.js gate truth table + the REAL
// refusal shapes of both consumer helpers (applyHealingToTarget +
// applyHealingDirectly — the only place these run the un-mocked gate).
// Keyed `${name}.${key}` store stubs (#1057/#1186); guard-falsifier
// discipline (#1187): every miss passes before the guard fires.
// Ownership map — do NOT duplicate here:
// - Unblocked heals + delta>0 infernal-wound wiring → applyHealing.test.js (#1210)
// - applyHealingDirectly unblocked arithmetic → healingRoll.test.js (gate mocked there)
// - Dead-target gate (seamHealRefused's second leg + blockedHealResult monster branch)
//   → applyHealing.dead.test.js
// - Registry golden census (no_healing label/group bytes) → targetEffectDefinitions.test.js (#820)
// - Granted no_healing te shape (producer lane) + the Aberrant Spirit (Slaad) Claw
//   data row → handlePlainDamage.hitClause.test.js ("no_healing heal-block consumer")
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { TARGET_EFFECT_DEFINITIONS } from '../../combat/conditions/targetEffectDefinitions.js';
import { getHealingBlockEffect, isHealingBlocked } from './healingBlock.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { applyHealingToTarget } from './applyHealing.js';
import { applyHealingDirectly } from '../../automation/common/healingRoll.js';

const CAMPAIGN = 'test-campaign';
const TARGET = 'AasimarTest';
const OTHER = 'FeyRanger';
const SOURCE = 'Aberrant Spirit (Slaad) 1';
// Production te shape as the hit-clause lane grants it (handlePlainDamage.hitClause.test.js
// "no_healing heal-block consumer" pins that the granted shape is the shape the gate reads).
const HEAL_BLOCK_TE = { target: TARGET, effect: 'no_healing', source: SOURCE, duration: 'until_start_of_next_turn' };

let store;

beforeEach(() => {
    vi.clearAllMocks();
    store = {};
    getRuntimeValue.mockImplementation((key, prop) => store[`${key}.${prop}`] ?? null);
});

describe('MA-0016 healingBlock gate', () => {
    it('refuses >0 heals for the named target with one refusal log; every miss passes silently', () => {
        // Falsifier arms first (all null, zero logs, zero writes):
        expect(getHealingBlockEffect(TARGET, CAMPAIGN)).toBeNull(); // no te at all
        store['campaign.targetEffects'] = 'not-an-array';
        expect(getHealingBlockEffect(TARGET, CAMPAIGN)).toBeNull(); // non-array store guard
        store['campaign.targetEffects'] = [{ ...HEAL_BLOCK_TE, target: OTHER }];
        expect(isHealingBlocked(TARGET, CAMPAIGN, 9)).toBeNull(); // te names another target
        store['campaign.targetEffects'] = [{ ...HEAL_BLOCK_TE, effect: 'poisoned' }];
        expect(isHealingBlocked(TARGET, CAMPAIGN, 9)).toBeNull(); // same target, different effect never blocks
        store['campaign.targetEffects'] = [HEAL_BLOCK_TE];
        expect(isHealingBlocked(TARGET, CAMPAIGN, 0)).toBeNull(); // zero heal never spams refusal
        expect(isHealingBlocked(TARGET, CAMPAIGN, -3)).toBeNull(); // negative never refuses
        expect(addEntry).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();

        // Guard fires: te names the target, amount > 0 → refusal returned + logged once, no writes.
        expect(getHealingBlockEffect(TARGET, CAMPAIGN)).toMatchObject({ effect: 'no_healing', source: SOURCE });
        expect(getHealingBlockEffect(OTHER, CAMPAIGN)).toBeNull(); // keyed lookup: other target untouched
        expect(isHealingBlocked(TARGET, CAMPAIGN, 9)).toMatchObject({ effect: 'no_healing' });
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'automation',
            automationType: 'healing_blocked',
            characterName: TARGET,
            abilityName: 'no_healing',
            description: expect.stringMatching(/can't regain Hit Points.*9 healing refused.*Aberrant Spirit \(Slaad\)/),
        }));
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });
});

describe('MA-0016 registry contract', () => {
    it('Defensive labels stay alphabetically sorted — the suite\'s only registry-order guard (EffectAdder renders groups in registry order)', () => {
        const labels = TARGET_EFFECT_DEFINITIONS.filter(d => d.group === 'Defensive').map(d => d.label);
        expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b)));
    });
});

describe('MA-0016 consumers refuse at the heal choke point', () => {
    beforeEach(() => {
        store['campaign.targetEffects'] = [HEAL_BLOCK_TE];
        store[`${TARGET}.currentHitPoints`] = 100; // player-HP truth lives in the store, not the cs row
    });

    it.each([
        [
            'applyHealingToTarget (board choke: player row — oldHp reads the runtime store)',
            () => applyHealingToTarget({ creatures: [{ name: TARGET, type: 'player', maxHp: 143 }] }, TARGET, 20, CAMPAIGN),
            { actualHeal: 0, oldHp: 100, newHp: 100, maxHp: 143 },
        ],
        [
            'applyHealingDirectly (bucket choke: Second Wind / hit dice — newHp stays the stored currentHp)',
            () => applyHealingDirectly({ name: TARGET, hitPoints: 143 }, TARGET, 15, CAMPAIGN),
            { maxHp: 143, newHp: 100, actualHeal: 0 },
        ],
    ])('%s refuses a blocked heal: golden zero shape, no HP write, one refusal log', (_label, invoke, expected) => {
        expect(invoke()).toEqual(expected);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            automationType: 'healing_blocked',
            characterName: TARGET,
        }));
    });
});
