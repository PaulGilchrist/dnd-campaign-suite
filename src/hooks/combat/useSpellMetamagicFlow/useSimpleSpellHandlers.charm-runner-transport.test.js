// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23: fixpass#1268 (S230 — the charm `_metaCtx`
// wrong-key read classification, Class E dead-read deletion).
// The gated charm runner's metaOf transports EXACTLY the picker selection + the
// roster. The dead `...(p._metaCtx || {})` spread (CLA-219 a9f464b2c — dead from
// birth: the gate never armed a carrier under ANY key) is deleted; these pins
// falsify ANY re-add: the fixture pending carries BOTH carrier keys (`_metaCtx`
// + `metaCtx`) with distinguishable values — a shape that never occurs in
// production — and the service call is pinned EXACT, so a spread of either key
// (wrong-key or "corrected") reddens. The services rebuild action.metaCtx from
// NAMED fields only (charmPersonService :108-114/:139-143, charmMonsterService
// :51-55/:81-83) — a carrier could never reach the handler anyway.
// Mock template: confirm-targets-sweep (the factory-alias seam — no React
// runtime; the runner closure is createConfirmHandler's 2nd arg).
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
import { triggerCharmPerson } from '../../../services/rules/features/charmPersonService.js';
import { triggerCharmMonster } from '../../../services/rules/features/charmMonsterService.js';

const CAMPAIGN = 'test-campaign';
const playerStats = { name: 'FixtureCaster' };

// Factory seam (confirm-targets-sweep template): capture the runner closure
// createConfirmHandler receives — `(pending, result) => spec.run(deps, pending,
// result)`. Pure factory, no React runtime (the alias keeps rules-of-hooks lint
// quiet).
function captureRunners() {
    const runners = {};
    const buildHandlers = useSimpleSpellHandlers;
    buildHandlers({
        createConfirmHandler: (name, runFn) => {
            runners[name] = runFn;
            return vi.fn();
        },
        createSkipHandler: () => vi.fn(),
        playerStats,
        campaignName: CAMPAIGN,
        setPopupHtml: vi.fn(),
        getPending: () => null,
        cfClearPending: vi.fn(),
        onExecute: vi.fn(),
        characters: [],
    });
    return runners;
}

// The gate's pending shape (makePending, spellGateHelpers.js:100-122 + the
// gateCharmPerson/gateCharmMonster extras, spellGates.js:292-297/:309-314)
// PLUS hostile carriers under BOTH keys — the carrier shape never occurs in
// production (the gate arms none); the pins exist to falsify a re-added spread.
function makeCharmPending(name) {
    return {
        spell: { name, level: 1 },
        spellName: name,
        spellLevel: 1,
        castingTime: '1 action',
        range: 'Touch',
        creatureTargets: ['Goblin', 'Orc'],
        maxTargets: 1,
        characters: ['RosterHero'],
        _metaCtx: { slotLevel: 9, metamagicHeighten: true },
        metaCtx: { spellSaveDc: 15 },
    };
}

describe('gated charm runner transport — selection + roster ONLY (fixpass#1268, Class E dead-read deletion)', () => {
    beforeEach(() => vi.clearAllMocks());

    it('charmPerson: the service receives EXACTLY { charmPersonTargets, characters } — no pending metaCtx carrier passes through', async () => {
        const runners = captureRunners();
        const pending = makeCharmPending('Charm Person');

        await runners.charmPerson(pending, ['Goblin']);

        expect(triggerCharmPerson).toHaveBeenCalledTimes(1);
        expect(triggerCharmPerson).toHaveBeenCalledWith(
            pending.spell,
            { charmPersonTargets: ['Goblin'], characters: ['RosterHero'] },
            playerStats,
            CAMPAIGN,
            null,
        );
    });

    it('charmMonster: same transport contract — EXACTLY { charmMonsterTargets, characters }', async () => {
        const runners = captureRunners();
        const pending = makeCharmPending('Charm Monster');

        await runners.charmMonster(pending, ['Orc']);

        expect(triggerCharmMonster).toHaveBeenCalledTimes(1);
        expect(triggerCharmMonster).toHaveBeenCalledWith(
            pending.spell,
            { charmMonsterTargets: ['Orc'], characters: ['RosterHero'] },
            playerStats,
            CAMPAIGN,
            null,
        );
    });
});
