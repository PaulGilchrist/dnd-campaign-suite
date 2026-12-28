// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 01:22:14
// Gated charm runner transport (fixpass#1268, Class E dead-read deletion — falsifier):
// the runner closure handed to createConfirmHandler must call the charm service with
// EXACTLY (spell, { <targetsKey>: picker-selection, characters: pending roster },
// playerStats, campaignName, null) — the selection + the roster, NOTHING else. The
// retired `...(p._metaCtx || {})` spread (CLA-219, dead from birth: the charm gate
// arms NO metaCtx carrier under any key) is re-add-falsified here — the fixture
// pending carries BOTH carrier keys with distinguishable values (a production-
// impossible shape), and the EXACT call pin reddens on a spread of either key. The
// rich pending shape (spellLevel/castingTime/range/candidate list) additionally pins
// that no other pending field leaks into the transport. The service→action rebuild is
// pinned by the service tests (charmPersonService.test.js / charmMonsterService.test.js)
// — this file owns the runner→service transport only (confirmTargets cast-log face:
// confirm-targets-sweep). Seam: confirm-targets-sweep factory-alias template (no
// React runtime; the runner closure is createConfirmHandler's 2nd arg).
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

import { useSimpleSpellHandlers } from './useSimpleSpellHandlers.js';
import { triggerCharmPerson } from '../../../services/rules/features/charmPersonService.js';
import { triggerCharmMonster } from '../../../services/rules/features/charmMonsterService.js';

const CAMPAIGN = 'test-campaign';
const playerStats = { name: 'FixtureCaster' };

// Factory seam: capture the runner closure createConfirmHandler receives —
// `(pending, result) => spec.run(deps, pending, result)`. Pure factory, no React
// runtime (the alias keeps rules-of-hooks lint quiet).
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

// Both charm runners share ONE transport contract, each pinning its own service
// call EXACT. The selections differ from the creatureTargets candidate list so a
// wrong-list transport (the allTargets default) reddens too.
const CHARM_TRANSPORTS = [
    { runner: 'charmPerson', service: triggerCharmPerson, spellName: 'Charm Person', targetsKey: 'charmPersonTargets', selection: ['Goblin'] },
    { runner: 'charmMonster', service: triggerCharmMonster, spellName: 'Charm Monster', targetsKey: 'charmMonsterTargets', selection: ['Orc'] },
];

describe('gated charm runner transport — selection + roster ONLY (fixpass#1268 falsifier)', () => {
    beforeEach(() => vi.clearAllMocks());

    it('each charm runner calls its service EXACTLY once with { targets, characters } — no pending carrier or extra field passes through', async () => {
        const runners = captureRunners();

        for (const { runner, service, spellName, targetsKey, selection } of CHARM_TRANSPORTS) {
            const pending = makeCharmPending(spellName);

            await runners[runner](pending, selection);

            expect(service, `${runner}: service must be called exactly once`).toHaveBeenCalledTimes(1);
            expect(service, `${runner}: transport must be EXACTLY { ${targetsKey}, characters } — no carrier or extra pending field`).toHaveBeenCalledWith(
                pending.spell,
                { [targetsKey]: selection, characters: ['RosterHero'] },
                playerStats,
                CAMPAIGN,
                null,
            );
        }
    });
});
