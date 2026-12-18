// @maintained-by-ai 2026-12-11
// MA-1878: Demogorgon Gaze choose-one variant row — the unique contract
// locked HERE (gaze generics live in the other gaze lanes:
// frightening-gaze, chilling-gaze-immunity, ma1877-tentacle; the picker-
// seam twin legs live in SaveAttackAoeModal.save-variant-clock and
// .fey-melody-variant). The row (DC 23 Wisdom, range:"120 feet",
// variants[] trio beguiling→stunned / confusing→confusion te /
// hypnotic→charmed, rounds:2, dc_success:"none") rides the INLINE
// block-save seam: shapeless single-target sighted save (Bone Naga
// Serpentine Gaze canonical twin, §211) — the fake-60-ft-Line picker is
// killed by the MA-1878 LOS guard in breathAoeShape.
// The GM chooser's picked variant threads via
// buildAbilitySaveRollContext.saveVariant (pruned stamp — transport shape
// pinned in MonsterCardModal.save-variant-stamp.test.js) and the fail-face
// consumer grantSaveVariantClause registers the declared te (MA-1847/
// MA-0595 byte-shape) + arms ONE merged §80 clock (rounds:2 "until start
// of the demogorgon's next turn") covering the declared conditions AND the
// te removal. Canonical conditions ride the proven saveConditions lane
// (§159). Success face is fail-only (§511): zero grants, zero clock, zero
// damage (row authors no damage_dice — applySaveDamage never runs). Rows
// without the chooser stamp stay byte-inert (§384 pin). The Confusion 1d10
// behavior roll stays §410 GM-enforced for EB-NPC victims
// (TURN_START_HANDLERS guard).
// Lane-1 (no-fallbacks law): an armed variant with an absent/non-finite
// rounds byte is a producer bug — the dispatcher throws LOUD BEFORE any
// grant state lands (the retired `rounds ?? 10` lenient default is gone;
// every disk save-variant row stamps its own rounds — Demogorgon Gaze 2,
// Satyr Revelmaster Fey Melody 10, the latter anchored BY-name below).
// Q3 LADDER (AGENTS.md 'Duration policy', owner ruling 2026-11-29): the
// emitted marker is sweepClassForRounds(variant.rounds) — Demogorgon
// rounds:2 is SUB-MINUTE class 1 ⇒ NO marker; Satyr rounds:10 = 1 minute
// ⇒ until:'combat' (the truthy-marker branch leg below). The mock mirror
// keeps the dispatcher SEAM observable; the exhaustive ladder, sweep-drain
// and maturity proofs live in
// src/services/rules/effects/expirationQueue.test.js.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const runtimeStore = {};
const addEntryLogs = [];
const logEntryLogs = [];

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
    getAllStoreKeys: () => [...new Set(Object.keys(runtimeStore).map(k => k.split('.')[0]))],
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: { guid: () => 'id-' + Math.random().toString(36).slice(2) },
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: () => ({ total: 0, rolls: [], modifier: 0 }),
}));

// NPC inline lane never opens a save prompt — static module stub suffices.
vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: () => ({ promise: Promise.resolve({ success: true, roll: 20, total: 20, saveBonus: 0, rawRolls: [], mode: 'normal' }) }),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: (campaignName, entry) => { addEntryLogs.push(entry); return Promise.resolve(); },
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: async () => ({ creatures: [], activeCreatureName: 'Demogorgon 1' }),
    getCurrentCombatRound: () => 1,
    getCombatSummary: () => null,
}));

const applyDamageToTarget = vi.fn(async (_cs, _target, finalDamage) => ({ finalDamage, newHp: 999 - finalDamage }));
vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    normalizeSaveType: (t) => String(t || '').toUpperCase(),
    computeDamageAfterSave: (raw, success, dcSuccess) => (!success ? raw : dcSuccess === 'half' ? Math.floor(raw / 2) : dcSuccess === 'full' ? raw : 0),
    computeDamageAfterEvasion: (total, saveSuccess, dcSuccess, evasionActive) =>
        (evasionActive && dcSuccess === 'half') ? (saveSuccess ? 0 : Math.floor(total / 2))
            : (!saveSuccess ? total : dcSuccess === 'half' ? Math.floor(total / 2) : dcSuccess === 'full' ? total : 0),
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
// Mirror of the real universal-ladder classifier so the dispatcher SEAM is
// observable at the emission point; the exhaustive ladder proofs live in
// expirationQueue.test.js.
vi.mock('../../services/rules/effects/expirationQueue.js', () => ({
    addExpiration: (...args) => addExpiration(...args),
    sweepClassForRounds: (rounds) => {
        if (!Number.isFinite(rounds)) return undefined;
        if (rounds < 10) return undefined;
        if (rounds < 600) return 'combat';
        if (rounds < 14400) return 'rest';
        return 'longRest';
    },
    sweepClassEarlyEndCopy: (until) => {
        if (until === 'combat') return 'a new combat or a rest ends it earlier';
        if (until === 'rest') return 'a rest ends it earlier';
        if (until === 'longRest') return 'a long rest ends it earlier';
        return null;
    },
}));

// Transitive-import shield: frightfulPresenceService (imported by
// saveProcessing.js) registers an expiry-leg handler at module load; the
// mock keeps the real ~45-handler consumer graph out of this seam.
vi.mock('../../services/rules/effects/clearExpirationEffects.js', () => ({
    clearExpirationEffects: vi.fn(),
    registerExpiryLegHandler: vi.fn(),
}));

import { processSaveRoll } from './saveProcessing.js';
import { parseSaveVariantChooser } from '../../components/encounter/MonsterCardHelpers.js';
import monstersData from '../../../public/data/monsters.json';

const campaignName = 'test-campaign';
const DEMO = 'Demogorgon 1';

// Demogorgon Gaze (monsters.json demogorgon.actions[2], MA-1878 fix) —
// DC 23 Wisdom, single-target sighted save at 120 feet, choose-one variants.
const GAZE = monstersData.find(m => m.index === 'demogorgon').actions[2];
const byKey = Object.fromEntries(GAZE.variants.map(v => [v.key, v]));

// Satyr Revelmaster Fey Melody (monsters.json satyr-revelmaster) — the
// disk-anchored rounds:10 twin (owner-ruled KEEP data shape B7b: a finite
// 1-minute combat-scoped countdown, never sentinel-ized). Its row data lock
// + picker-seam twins live in MonsterCardHelpers.save-variant-chooser and
// SaveAttackAoeModal.fey-melody-variant; HERE only the inline-seam
// passthrough rides the real disk bytes.
const FEY = monstersData.find(m => m.index === 'satyr-revelmaster').actions.find(a => a.name === 'Fey Melody');
const feyByKey = Object.fromEntries(FEY.variants.map(v => [v.key, v]));
const SATYR = 'Satyr Revelmaster 1';

// MA-1878 pruned transport stamp EXACTLY as MonsterCardHelpers
// saveVariantTransportStamp emits it (rounds: variant.rounds ?? null — the
// lane-1 guard rejects null/non-finite bytes LOUD).
const stampVariant = (variant) => ({ key: variant.key, label: variant.label, te: variant.te ?? null, conditions: variant.conditions ?? [], rounds: variant.rounds ?? null });

// Context exactly as buildAbilitySaveRollContext emits it after the MA-1436
// chooser resolves via resolveSaveVariantSelection → executeBlockSaveRoll:
// variant owns saveConditions, damage_null formula (row authors none),
// dc_success, conditionDurationNote + the MA-1878 pruned saveVariant stamp.
function gazeContext(variant) {
    return {
        saveDc: GAZE.save_dc,
        saveType: GAZE.save_type,
        attackerName: DEMO,
        actionName: GAZE.name,
        dcSuccess: variant.dc_success,
        autoDamageFormula: variant.damage_dice ?? null,
        saveConditions: variant.conditions ?? [],
        conditionDurationNote: variant.duration_note,
        saveVariant: stampVariant(variant),
    };
}

// Same inline-save shape for the Fey Melody disk row (DC 14 Wisdom).
function feyContext(variant) {
    return {
        saveDc: FEY.save_dc,
        saveType: FEY.save_type,
        attackerName: SATYR,
        actionName: FEY.name,
        dcSuccess: variant.dc_success,
        autoDamageFormula: variant.damage_dice ?? null,
        saveConditions: variant.conditions ?? [],
        conditionDurationNote: variant.duration_note,
        saveVariant: stampVariant(variant),
    };
}

// EB-NPC inline lane (§211/§336): dice rolled upstream, pre-stamped on
// context.effectiveD20. DC 23 faces (§511 rig): fail = low roll + 0 bonus;
// success = nat 20 + 4 bonus ≥ 23. Returns the Promise so the loud-throw
// leg can assert the rejection.
async function resolveSave(target, context, success, roll) {
    const bonus = success ? 4 : 0;
    return processSaveRoll({
        rollType: 'save',
        target: { name: target, type: 'npc' },
        characterName: target,
        campaignName,
        context: { ...context, effectiveD20: success ? 20 : roll, effectiveBonus: bonus },
        bonus,
        r1: success ? 20 : roll,
        r2: success ? 20 : roll,
        logEntry: (e) => logEntryLogs.push(e),
        setPopupHtml: vi.fn(),
    });
}

let consoleSpy;
beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    addEntryLogs.length = 0;
    logEntryLogs.length = 0;
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
    consoleSpy.mockRestore();
});

describe('MA-1878 Demogorgon Gaze DATA lock', () => {
    it('row: DC 23 WIS, range "120 feet", no attack/damage, 3 chooser variants (beguiling=stunned, confusing=te confusion, hypnotic=charmed) — all rounds:2, dc_success none, no damage', () => {
        expect(GAZE.name).toBe('Gaze');
        expect(GAZE.save_dc).toBe(23);
        expect(GAZE.save_type).toBe('Wisdom');
        expect(GAZE.attack_bonus ?? null).toBeNull();
        expect(GAZE.damage_dice_primary ?? null).toBeNull();
        expect(GAZE.range).toBe('120 feet');
        expect(GAZE.description.startsWith('Wisdom Saving Throw: DC 23, one creature it can see within 120 ft.')).toBe(true);
        expect(GAZE.description.endsWith('No damage.')).toBe(true);
        expect(GAZE.variants).toHaveLength(3);

        expect(byKey.beguiling.conditions).toEqual(['stunned']);
        expect(byKey.beguiling.te ?? null).toBeNull();
        expect(byKey.confusing.te).toBe('confusion');
        expect(byKey.confusing.conditions ?? []).toEqual([]);
        expect(byKey.hypnotic.conditions).toEqual(['charmed']);
        for (const v of GAZE.variants) {
            expect(v.rounds).toBe(2);
            expect(v.dc_success).toBe('none');
            expect(v.damage_dice ?? null).toBeNull();
            expect(v.label).toMatch(/Gaze \(\d-\d\)/);
        }
        // chooser arms ONLY on the structured payload (MA-1436 parser, te-aware MA-1878 twin)
        expect(parseSaveVariantChooser(GAZE)?.variants.map(v => v.key)).toEqual(['beguiling', 'confusing', 'hypnotic']);
    });
});

describe('MA-1878 Demogorgon Gaze failed-save adjudication (GM chooser faces)', () => {
    // Canonical-condition legs share one lane (saveConditions §159) — the
    // beguiling leg proves the grant+clock contract; the hypnotic→charmed
    // mapping is pinned by the DATA lock above (same lane, different word).
    it('beguiling: Bandit 1 granted stunned + ONE rounds:2 condition clock + grant log, zero te, zero damage', async () => {
        await resolveSave('Bandit 1', gazeContext(byKey.beguiling), false, 10);

        expect(runtimeStore['Bandit 1.activeConditions']).toContain('stunned');
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration.mock.calls[0][0]).toEqual({
            attackerName: DEMO,
            targetName: 'Bandit 1',
            campaignName,
            rounds: 2,
            effects: [{ type: 'condition', condition: 'stunned' }],
        });
        // Q3 LADDER (AGENTS.md 'Duration policy', owner ruling 2026-11-29):
        // rounds:2 < 10 ⇒ sweepClassForRounds class 1 (SUB-MINUTE, plain
        // finite) ⇒ NO until key — the clock matures inside the round
        // cadence (drain/maturity proofs live in expirationQueue.test.js).
        expect(addExpiration.mock.calls[0][0]).not.toHaveProperty('until');
        const grant = addEntryLogs.find(e => e.type === 'condition' && e.action === 'applied');
        expect(grant).toBeTruthy();
        expect(grant.characterName).toBe('Bandit 1');
        expect(grant.sourceName).toBe(DEMO);
        expect(grant.condition).toBe('Stunned');
        expect((runtimeStore['campaign.targetEffects'] || []).length).toBe(0);
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(logEntryLogs.some(e => e.rollType === 'save-damage')).toBe(false);
    });

    it('confusing: confusion te registered on targetEffects fail-only + ONE rounds:2 merged te-removal clock + "Confused" grant log, zero canonical conditions', async () => {
        await resolveSave('Bandit 3', gazeContext(byKey.confusing), false, 7);

        const tes = runtimeStore['campaign.targetEffects'] || [];
        expect(tes).toHaveLength(1);
        expect(tes[0]).toMatchObject({
            target: 'Bandit 3',
            effect: 'confusion',
            source: DEMO,
            duration: 'until_start_of_next_turn',
        });
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration.mock.calls[0][0]).toMatchObject({
            attackerName: DEMO,
            targetName: 'Bandit 3',
            campaignName,
            rounds: 2,
            effects: [{ type: 'remove_target_effect', effectKey: 'confusion', source: DEMO, target: 'Bandit 3' }],
        });
        // Q3 LADDER class 1 (sub-minute): NO marker key is written — the
        // unmarked stamp survives every sweep seam by construction
        // (expirationQueue.test.js: unmarked entries survive untouched).
        expect(addExpiration.mock.calls[0][0]).not.toHaveProperty('until');
        const grant = addEntryLogs.find(e => e.type === 'condition' && e.action === 'applied');
        expect(grant).toBeTruthy();
        expect(grant.condition).toBe('Confused');
        expect(grant.characterName).toBe('Bandit 3');
        // §-class banned from the rendered grant note (#656 semantic-inverse
        // shape): the operational "GM-enforced on EB victims" clause stays
        // pinned (the §410 turn-start-guard marker is dropped from the copy;
        // the residual rationale stays dev-side per the #616 idiom).
        expect(grant.note).not.toContain('§');
        expect(grant.note).toContain('GM-enforced on EB victims');
        // zero canonical-condition spray (stunned/charmed stay ungranted)
        expect(runtimeStore['Bandit 3.activeConditions'] || []).toEqual([]);
        expect(applyDamageToTarget).not.toHaveBeenCalled();
    });
});

describe('MA-1878 success face + byte-inertia (§511 fail-only, §384 pin)', () => {
    // One leg suffices: the fail-only dispatcher gate is variant-agnostic
    // (grantSaveVariantClause never runs on success) — the te-bearing
    // confusing variant is the leak-riskiest face.
    it('confusing success face (nat 20 + 4 ≥ 23): zero condition, zero te, zero clock, zero grant log, zero damage', async () => {
        await resolveSave('Bandit 1', gazeContext(byKey.confusing), true, 20);

        expect(runtimeStore['Bandit 1.activeConditions'] || []).toEqual([]);
        expect((runtimeStore['campaign.targetEffects'] || []).length).toBe(0);
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntryLogs.some(e => e.type === 'condition' && e.action === 'applied')).toBe(false);
        expect(applyDamageToTarget).not.toHaveBeenCalled();
    });

    it('byte-inert control: chooserless row (no context.saveVariant) arms NO te, NO clock from this seam', async () => {
        const ctx = gazeContext(byKey.confusing);
        delete ctx.saveVariant;
        await resolveSave('Bandit 1', ctx, false, 10);

        expect((runtimeStore['campaign.targetEffects'] || []).length).toBe(0);
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntryLogs.some(e => e.type === 'condition' && e.action === 'applied')).toBe(false);
    });
});

// fix#23 lane (SaveAttackAoeModal.applySaveVariantClockGrant) idiom twin on
// the PC-prompt/inline face: grantSaveVariantClause validates the AUTHORED
// rounds byte BEFORE any state write (te registration + grant log + clock
// all sit behind it), so a refused variant leaves zero partial state.
describe('MA-1878 lane-1 finite-rounds guard + Q3-ladder marker passthrough', () => {
    it('confusing (te-bearing) variant with a null rounds byte (what the pruned transport emits for a rounds-less row): LOUD reject + ZERO state behind (no te, no clock, no grant log, no condition)', async () => {
        const ctx = gazeContext({ ...byKey.confusing, rounds: null });

        await expect(resolveSave('Bandit 4', ctx, false, 7)).rejects.toThrow(/finite rounds clock byte/);
        expect(consoleSpy).toHaveBeenCalledWith(
            expect.stringContaining('armed save variant without a finite authored rounds clock'),
            ctx.saveVariant,
        );
        expect(addExpiration).not.toHaveBeenCalled(); // never the retired ?? 10 fabrication
        expect((runtimeStore['campaign.targetEffects'] || []).length).toBe(0);
        expect(addEntryLogs.some(e => e.type === 'condition' && e.action === 'applied')).toBe(false);
        expect(runtimeStore['Bandit 4.activeConditions'] || []).toEqual([]);
    });

    it('failed save passes the AUTHORED Satyr rounds:10 through with the Q3-ladder until:\'combat\' marker: exact addExpiration bytes, never a fabricated default', async () => {
        await resolveSave('Bandit 5', feyContext(feyByKey.charming), false, 3);

        expect(addExpiration).toHaveBeenCalledTimes(1);
        // Q3 LADDER pin flip (owner ruling 2026-11-29, AGENTS.md 'Duration
        // policy'): rounds:10 = 1 minute at 1 round = 6 seconds ⇒ class
        // 'combat'. Finite count + marker, drained by maturity OR sweep,
        // whichever seam hits first (queue-side proofs: expirationQueue.test.js).
        expect(addExpiration.mock.calls[0][0]).toEqual({
            attackerName: SATYR,
            targetName: 'Bandit 5',
            campaignName,
            rounds: 10,
            until: 'combat',
            effects: [
                { type: 'condition', condition: 'charmed' },
                { type: 'condition', condition: 'incapacitated' },
            ],
        });
    });
});
