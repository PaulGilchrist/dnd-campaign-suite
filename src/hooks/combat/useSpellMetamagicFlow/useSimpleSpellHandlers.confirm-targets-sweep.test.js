// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// SP-127 SWEEP (bug-simple-spell-specs-missing-confirm-targets-cast-log-misstamp):
// every picker-gated SIMPLE_SPELL_SPECS entry must carry a confirmTargets clause,
// or createConfirmHandler's allTargets default stamps targets = pending.creatureTargets
// (ALL picker candidates) with targetName = candidates[0] into the generic type:'spell'
// cast row instead of the chosen creature — the auraOfVitality 8d1c18a30 twin,
// live-reproduced for Longstrider (array transport) and Heal (object transport):
// picker chose the LAST candidate, the cast row stamped 'AasimarTest' + all 15.
// Table-driven pins over the factory-captured getTargets selectors (the
// useSimpleSpellHandlers.auraOfVitality-cast-log.test.js seam — the confirm-payloads
// suite structurally cannot catch cast-row mis-stamps). Bucket = the selector's
// transport contract:
// - 'array': toArray(sel) — CreatureSelectionModal multi-select arrays,
//   SecondaryTargetModal [targetName] wrappers, and the raw-string sanctuary/hex
//   pickers must ALL report exactly toArray(sel) (single, multi, bare-string).
// - 'object': [sel.targetName] — the heal family's {targetName} payloads and the
//   two-stage restorations' {targetName, condition|selections} payloads; the loop
//   feeds a SUPERSET payload so extra keys must not leak into the report.
// - 'custom': self-target clause (protectionFromEvilAndGood SP-093 shape).
// - 'execution': castLogOwnedByExecution lanes stamp NO seam row at all.
import { describe, it, expect, vi } from 'vitest';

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

// Factory seam: capture the getTargets selector AND options each spec registers
// with createConfirmHandler. The alias keeps rules-of-hooks lint quiet — the
// factory registers plain closures, no React runtime is involved (AoV twin).
function setup() {
    const confirmTargets = {};
    const confirmOptions = {};
    const buildHandlers = useSimpleSpellHandlers;
    buildHandlers({
        createConfirmHandler: (name, _applyFn, getTargets, options) => {
            confirmTargets[name] = getTargets;
            confirmOptions[name] = options || {};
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
    return { confirmTargets, confirmOptions };
}

// Fixture candidate list: first candidate is the mis-stamp witness — a broken
// spec always reports it as targetName (createConfirmHandler stamps targets[0]).
const CREATURE_TARGETS = ['AasimarTest', 'AberrantSorcerer', 'ElderPaladin', 'HexWarlock', 'Wild_Sage_Druid'];
const CHOSEN = 'HexWarlock';

function makePending() {
    return {
        spellName: 'Sweep Probe',
        spell: { name: 'Sweep Probe', level: 1, casting_time: '1 Action' },
        spellLevel: 1,
        castingTime: '1 Action',
        range: 'Touch',
        creatureTargets: [...CREATURE_TARGETS],
        metaCtx: {},
    };
}

const ARRAY_TRANSPORT = [
    'aid', 'bane', 'bless', 'faerieFire', 'holyAura', 'slow', 'haste', 'invisibility',
    'greaterInvisibility', 'feignDeath', 'longstrider', 'trueSeeing', 'windWalk',
    'beaconOfHope', 'heroesFeast', 'auraOfLife', 'auraOfPurity', 'circleOfPower',
    'compulsion', 'auraOfVitality', 'deathWard', 'heroism', 'mageArmor', 'foresight',
    'sanctuary', 'sleetStorm', 'holdMonster', 'holdPerson', 'polymorph', 'charmPerson',
    'charmMonster', 'banishment', 'hex', 'stinkingCloud', 'confusion', 'web', 'grease',
];
const OBJECT_TRANSPORT = [
    'heal', 'spareTheDying', 'greaterRestoration', 'lesserRestoration', 'removeCurse',
    'regenerate', 'healingWord', 'revivify',
];
const CUSTOM = ['protectionFromEvilAndGood'];
const EXECUTION_OWNED = ['cureWounds', 'animalFriendship', 'prismatic_spray'];

describe('SP-127 sweep — every picker-gated SIMPLE_SPELL_SPEC stamps the selection', () => {
    it('registry census: every spec is classified (a new spec must pick a bucket here)', () => {
        const { confirmTargets } = setup();
        const known = new Set([...ARRAY_TRANSPORT, ...OBJECT_TRANSPORT, ...CUSTOM, ...EXECUTION_OWNED]);
        expect(Object.keys(confirmTargets).sort()).toEqual([...known].sort());
    });

    for (const name of ARRAY_TRANSPORT) {
        it(`${name}: single, multi, and raw-string picks report ONLY the selection`, () => {
            const { confirmTargets } = setup();
            const pending = makePending();
            // Single-pick lanes wrap [targetName]; multi-select lanes hand the
            // selected array through unchanged; the sanctuary/hex pickers hand a
            // bare string. All must report exactly toArray(sel) — the allTargets
            // default would return the WHOLE candidate list.
            expect(confirmTargets[name](pending, [CHOSEN])).toEqual([CHOSEN]);
            const multi = [CHOSEN, 'Wild_Sage_Druid'];
            expect(confirmTargets[name](pending, multi)).toEqual(multi);
            expect(confirmTargets[name](pending, CHOSEN)).toEqual([CHOSEN]);
        });
    }

    for (const name of OBJECT_TRANSPORT) {
        it(`${name}: { targetName } payload (plus two-stage extras) reports ONLY the selection`, () => {
            const { confirmTargets } = setup();
            const pending = makePending();
            // Superset of BOTH production payloads: the heal family's
            // { targetName } and the two-stage restorations' { targetName,
            // condition|selections } — extra keys must not leak into the report.
            const sel = { targetName: CHOSEN, condition: 'poisoned', selections: [{ type: 'condition', condition: 'charmed' }] };
            expect(confirmTargets[name](pending, sel)).toEqual([CHOSEN]);
        });
    }

    it('protectionFromEvilAndGood reports the caster, not the picker selection (SP-093 self-target clause)', () => {
        const { confirmTargets } = setup();
        expect(confirmTargets.protectionFromEvilAndGood(makePending(), [CHOSEN])).toEqual(['ElderPaladin']);
    });

    it('castLogOwnedByExecution is set ONLY on the execution-owned lanes', () => {
        const { confirmOptions } = setup();
        for (const name of EXECUTION_OWNED) {
            expect(confirmOptions[name].castLogOwnedByExecution, `${name} must suppress the seam row`).toBe(true);
        }
        for (const [name, options] of Object.entries(confirmOptions)) {
            if (EXECUTION_OWNED.includes(name)) continue;
            expect(options.castLogOwnedByExecution, `${name} must not silently lose its seam row`).toBe(false);
        }
    });
});
