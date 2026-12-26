// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10 — deterministic dispel contract (level<=6 cut, whole-store
// rewrite pins, null-safety); loadSpells is mocked so real spell data can drift freely.
// Seam: clockworkCavalcadeHandler.test.js mocks dispelSpellsOnTarget (delegation only);
// this file owns the implementation. writeTargetEffectsBucket runs unmocked — its
// drain-to-evict internals are owned by targetEffectsBucket.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { dispelSpellsOnTarget, resolveSpellLevel } from './clockworkCavalcadeDispel.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/dataLoader.js', () => ({
    loadSpells: vi.fn(),
}));

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import { loadSpells } from '../../../ui/dataLoader.js';

const CAMPAIGN = 'test-campaign';
const TARGET = 'Goblin';

const MOCK_SPELLS = [
    { name: 'Bane', level: 1 },
    { name: 'Bless', level: 1 },
    { name: 'Hold Person', level: 2 },
    { name: 'Fly', level: 3 },
    { name: 'Death Ward', level: 4 },
    { name: 'Mage Armor', level: 1 },
    { name: 'Invisibility', level: 2 },
    { name: 'Simulacrum', level: 7 },
    { name: 'Power Word Kill', level: 9 },
];

function baseRuntimeValues() {
    useRuntimeState.getRuntimeValue.mockImplementation((key, prop) => {
        if (key === 'campaign' && prop === 'targetEffects') {
            return [
                { target: TARGET, effect: 'charmed', spellName: 'Hold Person', condition: 'charmed' },
                { target: TARGET, effect: 'bless', spellName: 'Bless' },
                { target: TARGET, effect: 'frightened', spellName: 'Bane', condition: 'frightened' },
                { target: TARGET, effect: 'simulacrum', spellName: 'Simulacrum' },
                { target: 'Other', effect: 'shield', spellName: 'Shield' },
            ];
        }
        if (key === TARGET && prop === 'activeBuffs') {
            return [
                { name: 'Mage Armor' },
                { name: 'Death Ward' },
                { name: 'Invisibility' },
            ];
        }
        if (key === TARGET && prop === 'activeConditions') return ['charmed', 'frightened', 'poisoned'];
        if (key === TARGET && prop === 'activeConditionMeta') {
            return {
                charmed: { label: 'Charmed' },
                frightened: { label: 'Frightened' },
                poisoned: { label: 'Poisoned' },
            };
        }
        return null;
    });
}

describe('clockworkCavalcadeDispel', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        loadSpells.mockResolvedValue(MOCK_SPELLS);
        baseRuntimeValues();
    });

    it('resolveSpellLevel prefers an explicit spellLevel (including 0), else resolves via the spell-name fallback chain', async () => {
        expect(await resolveSpellLevel({ spellLevel: 0 })).toBe(0);
        expect(await resolveSpellLevel({ spellLevel: 4 })).toBe(4);
        expect(loadSpells).not.toHaveBeenCalled();

        expect(await resolveSpellLevel({ spellLevel: null, spellName: 'Fly' })).toBe(3);
        expect(await resolveSpellLevel({ label: 'Bane' })).toBe(1);
        expect(await resolveSpellLevel({ spellName: 'Not A Spell' })).toBeNull();
    });

    it('removes level-6-or-lower effects, buffs and their conditions on the target; keeps high-level, other-target and unresolvable rows', async () => {
        const result = await dispelSpellsOnTarget(TARGET, CAMPAIGN);

        expect(result.target).toBe(TARGET);
        expect(result.effects.map(te => te.spellName)).toEqual(['Hold Person', 'Bless', 'Bane']);
        expect(result.buffs.map(b => b.name)).toEqual(['Mage Armor', 'Death Ward', 'Invisibility']);
        expect(result.conditions).toEqual(['charmed', 'frightened']);

        // targetEffects: campaign-scoped rewrite keeping only the survivors
        const teWrite = useRuntimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'targetEffects');
        expect(teWrite[0]).toBe('campaign');
        expect(teWrite[3]).toBe(CAMPAIGN);
        expect(teWrite[2].filter(te => te.target === TARGET).map(te => te.spellName)).toEqual(['Simulacrum']);
        expect(teWrite[2]).toContainEqual(expect.objectContaining({ target: 'Other', spellName: 'Shield' }));

        // every buff was dispellable -> the target's activeBuffs is rewritten empty
        const buffWrite = useRuntimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'activeBuffs');
        expect(buffWrite[0]).toBe(TARGET);
        expect(buffWrite[2]).toEqual([]);

        // only the two dispelled condition keys leave the stores; poisoned survives
        const condWrite = useRuntimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'activeConditions');
        expect(condWrite[2]).toEqual(['poisoned']);
        const metaWrite = useRuntimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'activeConditionMeta');
        expect(metaWrite[2]).toEqual({ poisoned: { label: 'Poisoned' } });
    });

    it('writes nothing when no target effect or buff is dispellable', async () => {
        useRuntimeState.getRuntimeValue.mockImplementation((key, prop) => {
            if (key === 'campaign' && prop === 'targetEffects') {
                return [
                    { target: TARGET, effect: 'pwk', spellName: 'Power Word Kill' }, // level 9 — kept
                    { target: TARGET, effect: 'heroism', label: 'Heroism' },         // unresolvable — kept
                ];
            }
            if (key === TARGET && prop === 'activeBuffs') {
                return [
                    { name: 'Simulacrum' },         // level 7 — kept
                    { name: 'Bardic Inspiration' }, // not a spell — kept
                ];
            }
            return [];
        });

        const result = await dispelSpellsOnTarget(TARGET, CAMPAIGN);

        expect(result).toEqual({ target: TARGET, effects: [], buffs: [], conditions: [] });
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(useRuntimeState.deleteRuntimeKey).not.toHaveBeenCalled();
    });

    it('tolerates null runtime stores and evicts a fully drained targetEffects bucket', async () => {
        // every store null -> empty result, nothing written
        useRuntimeState.getRuntimeValue.mockReturnValue(null);
        let result = await dispelSpellsOnTarget(TARGET, CAMPAIGN);
        expect(result).toEqual({ target: TARGET, effects: [], buffs: [], conditions: [] });
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();

        // dispellable condition effect beside a null activeConditions store: the
        // effect is still reported removed, no condition store is written, and the
        // drained bucket is evicted via deleteRuntimeKey (never an [] POST)
        useRuntimeState.getRuntimeValue.mockImplementation((key, prop) => {
            if (key === 'campaign' && prop === 'targetEffects') {
                return [{ target: TARGET, effect: 'charmed', spellName: 'Hold Person', condition: 'charmed' }];
            }
            return null;
        });
        result = await dispelSpellsOnTarget(TARGET, CAMPAIGN);
        expect(result.effects.map(te => te.spellName)).toEqual(['Hold Person']);
        expect(result.conditions).toEqual([]);
        const conditionWrites = useRuntimeState.setRuntimeValue.mock.calls
            .filter(c => c[1] === 'activeConditions' || c[1] === 'activeConditionMeta');
        expect(conditionWrites).toEqual([]);
        expect(useRuntimeState.deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
    });
});