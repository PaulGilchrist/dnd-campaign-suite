// @maintained-by-ai 2026-10-15: 2026-10-14
// MA-1878: Demogorgon Gaze choose-or-roll-d6 variant row — the unique
// contract locked HERE (gaze generics live in the other gaze lanes:
// frightening-gaze, chilling-gaze-immunity, ma1877-tentacle).
// The row (DC 23 Wisdom, range:"120 feet", variants[] trio
// beguiling→stunned / confusing→confusion te / hypnotic→charmed, rounds:2,
// dc_success:"none") rides the INLINE block-save seam: shapeless single-
// target sighted save (Bone Naga Serpentine Gaze canonical twin, §211) —
// the fake-60-ft-Line picker is killed by the MA-1878 LOS guard in
// breathAoeShape. Post-fix the GM chooser's picked variant threads via
// buildAbilitySaveRollContext.saveVariant (pruned stamp) and the fail-face
// consumer grantSaveVariantClause registers the declared te (MA-1847/MA-0595
// byte-shape) + arms ONE merged §80 clock (rounds:2 "until start of the
// demogorgon's next turn") covering the declared conditions AND the te
// removal. Canonical conditions ride the proven saveConditions lane (§159).
// Success face is fail-only (§511): zero grants, zero clock, zero damage
// (row authors no damage_dice — applySaveDamage never runs). Rows without
// the chooser stamp stay byte-inert (§384 pin). The Confusion 1d10 behavior
// roll stays §410 GM-enforced for EB-NPC victims (TURN_START_HANDLERS
// guard).
// Lane-1 (2026-11-29, no-fallbacks law): the dispatcher's `variant.rounds ??
// 10` lenient default is DELETED (fix#23 SaveAttackAoeModal
// .applySaveVariantClockGrant idiom twin) — it was unreachable because every
// disk save-variant row stamps rounds (monsters.json Demogorgon Gaze 2,
// Satyr Revelmaster Fey Melody 10 — both anchored BY-name below). A
// genuinely-finite clock passes through UNCHANGED; an armed variant with an
// absent/non-finite rounds byte is a producer bug and throws LOUD BEFORE any
// grant state lands — the loud-throw legs below audit zero state behind.
// Q3 LADDER (2026-11-29, owner ruling — AGENTS.md 'Duration policy', the
// UNIVERSAL ELAPSED-TIME LADDER now covers save-variant clocks): the emitted
// marker is sweepClassForRounds(variant.rounds). The pre-ladder 'no until
// marker' pins FLIP: Demogorgon rounds:2 is SUB-MINUTE class 1 (1 round = 6
// seconds ⇒ < 1 minute) — still NO marker, but the law basis is the ladder,
// not the retired B7b no-marker pin; Satyr rounds:10 = 1 minute ⇒
// until:'combat' (drains at a new initiative roll OR any rest — maturity OR
// sweep, whichever seam hits first; the whichever-first legs below ride the
// REAL expirationQueue seam table).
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
vi.mock('../../services/rules/effects/expirationQueue.js', () => ({
    addExpiration: (...args) => addExpiration(...args),
    // Mirror of the real universal-ladder classifier + copy (lane C); the
    // exhaustive ladder proofs live in expirationQueue.test.js, and the
    // whichever-first drain legs below ride the REAL importActual table.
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

// The Q3 whichever-first legs below feed the PRODUCED stamp through the REAL
// expirationQueue (vi.importActual); its clearExpirationEffects import goes
// through this spy so each drain seam's clear leg is observable without
// loading the full ~45-handler consumer (euphoria-breath pattern).
const clearExpirationEffects = vi.fn();
vi.mock('../../services/rules/effects/clearExpirationEffects.js', () => ({
    clearExpirationEffects: (...args) => clearExpirationEffects(...args),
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
// 1-minute combat-scoped countdown, never sentinel-ized).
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
// legs can assert the rejection.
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
    // Canonical-condition legs share one lane (saveConditions §159) — one
    // test loops both d6 condition ranges; the te leg is its own contract.
    it.each([
        ['beguiling', 'Bandit 1', 'stunned', 'Stunned', 10],
        ['hypnotic', 'Bandit 2', 'charmed', 'Charmed', 5],
    ])('%s: %s granted + ONE rounds:2 condition clock + grant log, zero te, zero damage', async (_key, target, condition, label, roll) => {
        await resolveSave(target, gazeContext(byKey[_key]), false, roll);

        expect(runtimeStore[`${target}.activeConditions`]).toContain(condition);
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration.mock.calls[0][0]).toEqual({
            attackerName: DEMO,
            targetName: target,
            campaignName,
            rounds: 2,
            effects: [{ type: 'condition', condition }],
        });
        // Q3 LADDER (AGENTS.md 'Duration policy', owner ruling 2026-11-29):
        // rounds:2 < 10 ⇒ sweepClassForRounds class 1 (SUB-MINUTE, plain
        // finite) ⇒ NO until key — the byte-parity assertion's TEXT survives
        // from the pre-ladder era, its LAW BASIS is now the sub-minute class
        // (not the retired B7b no-marker pin). They mature inside the round
        // cadence; the real-table no-drain proof rides entryDrainsAtSweepSeam
        // in the confusing-leg lane below.
        expect(addExpiration.mock.calls[0][0]).not.toHaveProperty('until');
        const grant = addEntryLogs.find(e => e.type === 'condition' && e.action === 'applied');
        expect(grant).toBeTruthy();
        expect(grant.characterName).toBe(target);
        expect(grant.sourceName).toBe(DEMO);
        expect(grant.condition).toBe(label);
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
        // Q3 LADDER class 1 (sub-minute): NO marker key is written AND the
        // stamp drains at NO sweep seam on the REAL SWEEP_CLASS_SEAMS table.
        expect(addExpiration.mock.calls[0][0]).not.toHaveProperty('until');
        const queue = await vi.importActual('../../services/rules/effects/expirationQueue.js');
        for (const seam of ['newCombat', 'shortRest', 'longRest']) {
            expect(queue.entryDrainsAtSweepSeam(addExpiration.mock.calls[0][0], seam)).toBe(false);
        }
        const grant = addEntryLogs.find(e => e.type === 'condition' && e.action === 'applied');
        expect(grant).toBeTruthy();
        expect(grant.condition).toBe('Confused');
        expect(grant.characterName).toBe('Bandit 3');
        // zero canonical-condition spray (stunned/charmed stay ungranted)
        expect(runtimeStore['Bandit 3.activeConditions'] || []).toEqual([]);
        expect(applyDamageToTarget).not.toHaveBeenCalled();
    });
});

describe('MA-1878 success face + byte-inertia (§511 fail-only, §384 pin)', () => {
    it.each([
        ['confusing', 'Bandit 1'],
        ['beguiling', 'Bandit 2'],
    ])('%s success face (nat 20 + 4 ≥ 23): zero condition, zero te, zero clock, zero grant log, zero damage', async (key, target) => {
        await resolveSave(target, gazeContext(byKey[key]), true, 20);

        expect(runtimeStore[`${target}.activeConditions`] || []).toEqual([]);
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
describe('MA-1878 lane-1 finite-rounds guard (rounds ?? 10 deleted)', () => {
    it.each([
        ['absent rounds byte', (v) => Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'rounds'))],
        ['null rounds byte', (v) => ({ ...v, rounds: null })],
        ['non-numeric rounds byte', (v) => ({ ...v, rounds: '2' })],
    ])('confusing (te-bearing) variant with %s: LOUD reject + ZERO state behind (no te, no clock, no grant log, no condition)', async (_label, breakRounds) => {
        const broken = breakRounds(byKey.confusing);
        const ctx = gazeContext(broken);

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

    it('Satyr Revelmaster Fey Melody disk canary: both variants author a GENUINELY FINITE rounds:10 clock (KEEP data shape B7b, never sentinel-ized)', () => {
        expect(FEY.name).toBe('Fey Melody');
        expect(FEY.save_type).toBe('Wisdom');
        expect(FEY.save_dc).toBe(14);
        expect(Object.keys(feyByKey)).toEqual(['charming', 'frightening']);
        for (const v of FEY.variants) expect(v.rounds).toBe(10);
        expect(feyByKey.charming.conditions).toEqual(['charmed', 'incapacitated']);
    });

    it('failed save passes the AUTHORED Satyr rounds:10 through with the Q3-ladder until:\'combat\' marker: exact addExpiration bytes, never a fabricated default', async () => {
        await resolveSave('Bandit 5', feyContext(feyByKey.charming), false, 3);

        expect(addExpiration).toHaveBeenCalledTimes(1);
        // Q3 LADDER pin flip (owner ruling 2026-11-29, AGENTS.md 'Duration
        // policy'): rounds:10 = 1 minute at 1 round = 6 seconds ⇒ class
        // 'combat'. The pre-ladder 'no until marker' pin is RETIRED — the
        // clock is finite-count + marker, drained by maturity OR sweep,
        // whichever seam hits first (real-table legs below).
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
        expect(consoleSpy).not.toHaveBeenCalledWith(expect.stringContaining('armed save variant without a finite'), expect.anything());
    });

    // Q3 whichever-first legs (euphoria-breath pattern): route the PRODUCED
    // stamp through the REAL expirationQueue consumer. The marker drains at
    // ALL THREE seams (SWEEP_CLASS_SEAMS.combat = newCombat/shortRest/
    // longRest); the finite count matures at EXACTLY appliedRound+10
    // (getCurrentCombatRound() === 1) — the earlier seam wins.
    it('Q3 real-table drain leg: the emitted rounds:10+until:combat stamp drains at newCombat, shortRest AND longRest seams', async () => {
        const queue = await vi.importActual('../../services/rules/effects/expirationQueue.js');
        await resolveSave('Bandit 7', feyContext(feyByKey.charming), false, 3);

        const args = addExpiration.mock.calls[0][0];
        expect(args).toMatchObject({ rounds: 10, until: 'combat' });
        expect(queue.entryDrainsAtSweepSeam(args, 'newCombat')).toBe(true);
        expect(queue.entryDrainsAtSweepSeam(args, 'shortRest')).toBe(true);
        expect(queue.entryDrainsAtSweepSeam(args, 'longRest')).toBe(true);
    });

    it('Q3 whichever-first maturity leg: the real queue holds the finite+marker stamp one round below its count and clears at appliedRound+10 when no seam hits first — silent, exactly-once', async () => {
        const queue = await vi.importActual('../../services/rules/effects/expirationQueue.js');
        await resolveSave('Bandit 8', feyContext(feyByKey.charming), false, 3);

        const args = addExpiration.mock.calls[0][0];
        queue.addExpiration(args);
        const armed = runtimeStore[`${SATYR}.pendingExpirations`];
        expect(armed).toHaveLength(1);
        expect(armed[0]).toMatchObject({ target: 'Bandit 8', appliedRound: 1, expiryRounds: 10, until: 'combat', expireOnCreatureName: null });

        expect(queue.processExpirationList(armed, 10, SATYR, campaignName, 'Bandit 8'))
            .toEqual({ processed: armed, expiredCount: 0, changed: false });
        expect(clearExpirationEffects).not.toHaveBeenCalled();

        const result = queue.processExpirationList(armed, 11, SATYR, campaignName, 'Bandit 8');
        expect(result).toMatchObject({ expiredCount: 1, changed: true });
        expect(result.processed).toEqual([]);
        expect(clearExpirationEffects).toHaveBeenCalledTimes(1);
        expect(clearExpirationEffects).toHaveBeenCalledWith(args.effects, 'Bandit 8', SATYR, campaignName, armed[0]);
    });

    it('Q3 whichever-first sweep-early leg: a new initiative roll drains the same stamp BEFORE its 10-round count matures, rest seams included', async () => {
        const queue = await vi.importActual('../../services/rules/effects/expirationQueue.js');
        await resolveSave('Bandit 9', feyContext(feyByKey.frightening), false, 4);

        const args = addExpiration.mock.calls[0][0];
        queue.addExpiration(args);
        expect(queue.sweepCombatScopedExpirations({ campaignName, ownerName: SATYR, seam: 'newCombat' })).toBe(1);
        expect(runtimeStore[`${SATYR}.pendingExpirations`]).toEqual([]);
        expect(clearExpirationEffects).toHaveBeenCalledTimes(1);
        expect(clearExpirationEffects).toHaveBeenCalledWith(args.effects, 'Bandit 9', SATYR, campaignName, expect.objectContaining({ expiryRounds: 10, until: 'combat' }));
    });

    it('Satyr charming variant with the rounds byte stripped rejects LOUD — 10 is proven PASSTHROUGH, not the retired ?? 10 coincidence', async () => {
        const broken = Object.fromEntries(Object.entries(feyByKey.charming).filter(([k]) => k !== 'rounds'));
        const ctx = feyContext(broken);

        await expect(resolveSave('Bandit 6', ctx, false, 3)).rejects.toThrow(/finite rounds clock byte/);
        expect(addExpiration).not.toHaveBeenCalled();
        expect((runtimeStore['campaign.targetEffects'] || []).length).toBe(0);
        expect(runtimeStore['Bandit 6.activeConditions'] || []).toEqual([]);
    });
});
