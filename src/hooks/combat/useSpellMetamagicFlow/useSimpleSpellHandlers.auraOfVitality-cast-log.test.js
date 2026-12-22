// @maintained-by-ai 2026-12-06: 2026-12-06
// bug-aura-of-vitality-cast-log-stamps-first-board-creature: the Aura of
// Vitality healing-picker selection must be the ONLY cast-log target. The
// allTargets default stamped targetName = creatureTargets[0] ("Ogre") plus the
// full candidate list in the type:'spell' row while the hp_change row healed
// the picked player — the SP-127/SP-052 family law (aid/trueSeeing/windWalk/
// foresight confirmTargets precedent, see foresight-sp052 suite for the
// breadth twin). This suite pins both seams of the auraOfVitality spec: the
// confirmTargets selector and the runner's threading of the picker result.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../services/automation/index.js');
vi.mock('../../../services/rules/features/faerieFireService.js');
vi.mock('../../../services/rules/features/healService.js');
vi.mock('../../../services/rules/features/foresightService.js');
vi.mock('../../../services/rules/features/holdMonsterService.js');
vi.mock('../../../services/rules/features/charmPersonService.js');
vi.mock('../../../services/rules/features/charmMonsterService.js');
vi.mock('../../../services/rules/features/banishmentService.js');
vi.mock('../../../services/rules/features/revivifyService.js');
vi.mock('../../../services/rules/features/healingWordService.js');
vi.mock('../../../services/automation/handlers/spells/polymorphService.js');
vi.mock('../../../services/rules/features/greaterRestorationService.js');
vi.mock('../../../services/rules/features/removeCurseService.js');
vi.mock('../../../services/rules/features/regenerateService.js');
vi.mock('../../../services/rules/spells/materialComponents.js');
vi.mock('../../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));
vi.mock('../../useConfirmableFlow.js', () => ({ rollbackSpellSlot: vi.fn() }));
vi.mock('../../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));
vi.mock('../../../services/rules/spells/spellPreparationService.js', () => ({
    prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: {} })),
    isFreeCastAuthorized: vi.fn(() => false),
    isWizardRitualAdeptSpell: vi.fn(() => false),
}));

import { useSimpleSpellHandlers } from './useSimpleSpellHandlers.js';
import { applyAuraOfVitalityEffect } from '../../../services/automation/index.js';

// Factory seam: capture the applyFn/getTargets each spec registers with
// createConfirmHandler (useSimpleSpellHandlers.js SIMPLE_SPELL_SPECS). The
// alias keeps the rules-of-hooks lint quiet — the factory registers plain
// closures, no React runtime is involved (foresight-sp052 precedent).
function setup() {
    const applies = {};
    const confirmTargets = {};
    const buildHandlers = useSimpleSpellHandlers;
    buildHandlers({
        createConfirmHandler: (name, applyFn, getTargets) => {
            applies[name] = applyFn;
            confirmTargets[name] = getTargets;
            return vi.fn();
        },
        createSkipHandler: () => vi.fn(),
        playerStats: { name: 'ElderPaladin' },
        campaignName: 'test-campaign',
        setPopupHtml: vi.fn(),
        getPending: () => null,
        cfClearPending: vi.fn(),
        onExecute: vi.fn(),
    });
    return { run: applies.auraOfVitality, getTargets: confirmTargets.auraOfVitality };
}

// Fixture mirrors 2024/spells.json Aura of Vitality (lv3, Self, concentration)
// — INCLUDING the disk automation block (type/healExpression/range). Class A
// #1110 fixture migration: the spec's `|| { type: 'aura_of_vitality' }` synth
// tail is DELETED (bare disk forward — the row is the sole author), so the
// fixture carries the disk shape it claims to mirror.
// First candidate is the Ogre — the filed bug stamped it as the cast target
// while the picker healed FixtureFighter5e.
function makePending(overrides = {}) {
    return {
        spellName: 'Aura of Vitality',
        spell: {
            name: 'Aura of Vitality',
            level: 3,
            casting_time: '1 Action',
            range: 'Self',
            automation: { type: 'aura_of_vitality', healExpression: '2d6', range: '30-foot emanation' },
        },
        spellLevel: 3,
        castingTime: '1 Action',
        range: 'Self',
        creatureTargets: ['Ogre', 'AasimarTest', 'FixtureFighter5e', 'ElderPaladin'],
        metaCtx: {},
        ...overrides,
    };
}

describe('Aura of Vitality confirm lane — picker selection is the cast-log target', () => {
    beforeEach(() => vi.clearAllMocks());

    // Disjoint selections: neither is creatureTargets[0], so the allTargets
    // default mis-stamp fails the pin.
    for (const selection of [['FixtureFighter5e'], ['AasimarTest']]) {
        it(`confirmTargets reports only ${selection[0]} and the runner threads the selection`, async () => {
            const { run, getTargets } = setup();
            const pending = makePending();

            // createConfirmHandler seam calls getTargets(pending, selection)
            expect(getTargets(pending, selection)).toEqual(selection);

            await run(pending, selection);

            expect(applyAuraOfVitalityEffect).toHaveBeenCalledTimes(1);
            const [spellData, stats, campaignName, , result] = applyAuraOfVitalityEffect.mock.calls[0];
            // Class A #1110: bare DISK automation forward — the spec's
            // `|| { type: 'aura_of_vitality' }` tail is DELETED (the row is the
            // sole author; the handler's #1077 guards refuse a corrupt row loud).
            expect(spellData).toEqual({ name: 'Aura of Vitality', spell: pending.spell, automation: pending.spell.automation, spellSlotLevel: 3 });
            expect(stats.name).toBe('ElderPaladin');
            expect(campaignName).toBe('test-campaign');
            expect(result).toEqual(selection);
        });
    }

    it('spec no longer falls back to the allTargets default (selector is not allTargets)', () => {
        const { getTargets } = setup();
        const pending = makePending();

        // The default would return the WHOLE candidate list; the clause must
        // return only the selection instead.
        expect(getTargets(pending, ['FixtureFighter5e'])).not.toEqual(pending.creatureTargets);
    });
});
