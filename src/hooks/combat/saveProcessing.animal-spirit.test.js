// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// MA-0275 Animal Lord "Animal Spirit" variant trio (monsters.json row: DC 20
// Dex, 4d10+6 Radiant half-on-success, "Failure or Success: one of the
// following"). The GM-chosen variant rides the save context and lands on
// EITHER outcome — the save gates only the damage. Fortify (Forager): THP on
// the LORD via tempHpService replace-if-larger, amount threaded as
// animalSpiritFortifyHp (parser-validated variant.tempHp — the row authors
// "gains 20 Temporary Hit Points"; #1195 guards the parser face, #1197 this
// consumer face). Marked as Prey (Hunter): te on the LORD with vexTarget +
// rounds:2 clock. Pesky Swarm (Sage): te on the target + rounds:2 clock.
// Variantless rows are byte-inert; an UNKNOWN variant face refuses loudly
// (console-only, zero writes — saveProcessing.js:1417, folded into the
// inertness test's second leg). Consumer folds:
// conditionEffects.animal-spirit.test.js; row parsing:
// MonsterCardHelpers.animal-spirit.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const runtimeStore = {};
const addEntryLogs = [];

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: { guid: () => 'id-' + Math.random().toString(36).slice(2) },
}));

const rollExpression = vi.fn(() => ({ total: 30, rolls: [5, 5, 5, 5, 4, 6], modifier: 0 }));
vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: (...args) => rollExpression(...args),
}));

let pendingSaveResolve = null;
vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: () => {
        const promise = new Promise((resolve) => { pendingSaveResolve = resolve; });
        return { promise };
    },
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: (campaignName, entry) => { addEntryLogs.push(entry); return Promise.resolve(); },
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: async () => ({ creatures: [], activeCreatureName: 'Animal Lord 1' }),
    getCurrentCombatRound: () => 1,
    getCombatSummary: () => null,
}));

const applyDamageToTarget = vi.fn(async (_cs, _target, finalDamage) => ({ finalDamage, newHp: 224 - finalDamage }));
vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    normalizeSaveType: (t) => String(t || '').toUpperCase(),
    computeDamageAfterEvasion: (total, saveSuccess, dcSuccess, evasionActive) =>
        (evasionActive && dcSuccess === 'half') ? (saveSuccess ? 0 : Math.floor(total / 2))
            : (!saveSuccess ? total : dcSuccess === 'half' ? Math.floor(total / 2) : 0),
    applyDamageToTarget: (...args) => applyDamageToTarget(...args),
}));

vi.mock('../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: () => false,
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: () => false,
    playerIsImmuneToCondition: () => false,
}));

const addExpiration = vi.fn();
vi.mock('../../services/rules/effects/expirationQueue.js', () => ({
    addExpiration: (...args) => addExpiration(...args),
}));

import { processSaveRoll } from './saveProcessing.js';
import monstersData from '../../../public/data/monsters.json';

const campaignName = 'test-campaign';
const LORD = 'Animal Lord 1';
const TARGET = 'ElderPaladin';

const SPIRIT_ROW = monstersData.find(m => m.name === 'Animal Lord').actions.find(a => a.name === 'Animal Spirit');

const spiritContext = {
    saveDc: SPIRIT_ROW.save_dc,
    saveType: SPIRIT_ROW.save_type,
    attackerName: LORD,
    actionName: 'Animal Spirit',
    dcSuccess: 'half',
    autoDamageFormula: '4d10+6',
    autoDamageDamageType: 'Radiant',
    saveConditions: [],
    // #1197 (S179): the disk-true shape — the chooser threads the
    // parser-validated Fortify amount alongside the variant key
    // (MonsterCardModal.jsx:647 `animalSpiritFortifyHp: variant?.tempHp ??
    // null`). Inert on the non-fortify pins — the fortify branch is
    // unreachable without animalSpiritVariant 'fortify'.
    animalSpiritFortifyHp: 20,
};

async function resolveSave(context, success, roll) {
    const promise = processSaveRoll({
        rollType: 'save',
        target: { name: TARGET, type: 'player' },
        characterName: TARGET,
        campaignName,
        context,
        logEntry: vi.fn(),
        setPopupHtml: vi.fn(),
    });
    pendingSaveResolve({ success, roll, total: roll, saveBonus: 0, rawRolls: [], mode: 'normal' });
    await promise;
}

function resetState() {
    vi.clearAllMocks();
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    addEntryLogs.length = 0;
}

beforeEach(resetState);

describe('MA-0275 Animal Spirit variant grants (either-outcome, save gates damage only)', () => {
    it('fortify (Forager): 20 THP on the LORD replace-if-larger with grant log on BOTH outcomes', async () => {
        // Failed save: full damage + THP lands.
        await resolveSave({ ...spiritContext, animalSpiritVariant: 'fortify' }, false, 8);
        expect(applyDamageToTarget.mock.calls[0][2]).toBe(30);
        expect(runtimeStore[`${LORD}.tempHp`]).toBe(20);
        // #7 family conversion (owner ruling 2026-12-20 W-LOGFAMILY): the Fortify
        // THP grant rides the dedicated temp_hp row class — canonical stamps.
        const failGrant = addEntryLogs.find(e => e.type === 'temp_hp');
        expect(failGrant).toBeTruthy();
        expect(failGrant).toMatchObject({ type: 'temp_hp', targetName: LORD, amount: 20 });
        expect(failGrant.description).toMatch(/failed/i);
        expect(failGrant.description).toMatch(/gains 20 Temporary Hit Points/i);

        // Successful save: half damage, clause still lands (Failure or Success).
        resetState();
        runtimeStore[`${LORD}.tempHp`] = 10; // smaller standing pool is replaced (replace-if-larger up)
        await resolveSave({ ...spiritContext, animalSpiritVariant: 'fortify' }, true, 24);
        expect(applyDamageToTarget.mock.calls[0][2]).toBe(15);
        expect(runtimeStore[`${LORD}.tempHp`]).toBe(20);
        expect(addEntryLogs.some(e => e.type === 'temp_hp' && /succeeded/i.test(e.description))).toBe(true);
    });

    // #1197 (S179 — Class C family-extension of #1195's parser-leg guard):
    // the consumer's retired `|| 20` tail laundered a corrupt/missing
    // animalSpiritFortifyHp into a fabricated 20 THP grant. Post-#1195 the
    // chooser ALWAYS threads a validated finite non-zero variant.tempHp, so
    // the guard fires only on corrupt faces from other paths. One face per
    // distinct guard leg: undefined → NaN (!isFinite leg), null →
    // Number(null) === 0 (zero leg; 'abc'/0 are branch-identical to these),
    // Infinity → the !isFinite leg a bare Number.isNaN check would launder.
    // Refusal = loud console.error + ZERO grant writes — and the refusal is
    // grant-scoped: the save's own damage still lands. Mutant: restore
    // `|| 20` → every corrupt face launders a fabricated 20 → reddens.
    it.each([
        ['undefined (field omitted — the pre-#1197 laundering face)', undefined],
        ['null (Number(null) === 0 — the zero leg)', null],
        ['Infinity (the !isFinite leg — isNan would launder it)', Infinity],
    ])('corrupt animalSpiritFortifyHp (%s) → the fortify grant refuses (zero writes) + loud console.error', async (_label, corruptHp) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await resolveSave({ ...spiritContext, animalSpiritVariant: 'fortify', animalSpiritFortifyHp: corruptHp }, false, 8);
            // Zero grant writes: no THP stamped, no temp_hp row.
            expect(runtimeStore[`${LORD}.tempHp`]).toBeUndefined();
            expect(addEntryLogs.some(e => e.type === 'temp_hp')).toBe(false);
            // Grant-scoped refusal: the save itself still lands full damage.
            expect(applyDamageToTarget.mock.calls[0][2]).toBe(30);
            // Loud refusal: exactly one console.error carrying the corrupt face.
            expect(errSpy).toHaveBeenCalledTimes(1);
            expect(errSpy).toHaveBeenCalledWith(
                '[saveProcessing:animal-spirit-fortify-corrupt] Refusing MA-0275 Fortify THP grant — animalSpiritFortifyHp is not a finite non-zero number (never fabricate): zero writes (no setTempHp, no temp_hp row; console-only per refusalLog.js:7-8). Got:',
                corruptHp,
            );
        } finally {
            errSpy.mockRestore();
        }
    });

    it('marked_as_prey (Hunter): te on the LORD with vexTarget, until_start_of_attacker_next_turn + rounds:2 clock + grant log', async () => {
        await resolveSave({ ...spiritContext, animalSpiritVariant: 'marked_as_prey' }, false, 8);

        const tes = runtimeStore['campaign.targetEffects'] || [];
        expect(tes).toHaveLength(1);
        expect(tes[0]).toMatchObject({
            target: LORD,
            effect: 'marked_as_prey',
            source: LORD,
            duration: 'until_start_of_attacker_next_turn',
            vexTarget: TARGET,
        });

        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration.mock.calls[0][0]).toMatchObject({
            attackerName: LORD,
            targetName: LORD,
            campaignName,
            rounds: 2,
            effects: [{ type: 'remove_target_effect', effectKey: 'marked_as_prey', source: LORD, target: LORD }],
        });

        const grant = addEntryLogs.find(e => e.automationType === 'marked_as_prey_granted');
        expect(grant).toBeTruthy();
        expect(grant.description).toMatch(/Advantage on attack rolls against ElderPaladin/i);
    });

    it('pesky_swarm (Sage): te on the TARGET, until_end_of_next_turn + rounds:2 clock + grant log (either-outcome)', async () => {
        await resolveSave({ ...spiritContext, animalSpiritVariant: 'pesky_swarm' }, true, 24);

        const tes = runtimeStore['campaign.targetEffects'] || [];
        expect(tes).toHaveLength(1);
        expect(tes[0]).toMatchObject({
            target: TARGET,
            effect: 'pesky_swarm',
            source: LORD,
            duration: 'until_end_of_next_turn',
        });

        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration.mock.calls[0][0]).toMatchObject({
            attackerName: LORD,
            targetName: TARGET,
            rounds: 2,
            effects: [{ type: 'remove_target_effect', effectKey: 'pesky_swarm', source: LORD, target: TARGET }],
        });

        const grant = addEntryLogs.find(e => e.automationType === 'pesky_swarm_granted');
        expect(grant).toBeTruthy();
        expect(grant.description).toMatch(/Disadvantage on attack rolls and ability checks until the end of/i);
    });

    it('no variant armed (declined) OR unknown variant face: byte-inert — zero variant state, no variant logs', async () => {
        await resolveSave({ ...spiritContext }, false, 8);

        expect((runtimeStore['campaign.targetEffects'] || []).length).toBe(0);
        expect(runtimeStore[`${LORD}.tempHp`]).toBeUndefined();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntryLogs.some(e => /fortify_granted|marked_as_prey_granted|pesky_swarm_granted/.test(e.automationType || ''))).toBe(false);

        // Unknown-variant leg (saveProcessing.js:1417): an unrecognized variant
        // string refuses silently-loud — console.error only, never a fabricated
        // grant (B5-13 no-fallback face; the parser only emits the three keys,
        // so this guards corrupt/foreign context paths).
        resetState();
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await resolveSave({ ...spiritContext, animalSpiritVariant: 'bogus_form' }, false, 8);
            expect((runtimeStore['campaign.targetEffects'] || []).length).toBe(0);
            expect(runtimeStore[`${LORD}.tempHp`]).toBeUndefined();
            expect(addExpiration).not.toHaveBeenCalled();
            expect(addEntryLogs.some(e => /fortify_granted|marked_as_prey_granted|pesky_swarm_granted/.test(e.automationType || ''))).toBe(false);
            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('unknown animalSpiritVariant: bogus_form'));
        } finally {
            errSpy.mockRestore();
        }
    });
});
