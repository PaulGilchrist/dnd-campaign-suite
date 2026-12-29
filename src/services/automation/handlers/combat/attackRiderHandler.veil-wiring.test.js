// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:06:32
// attackRiderHandler.veil-wiring.test.js — S316/S317 Psychic Veil FORCED-SAVE
// ender wiring at attackRiderHandler's two live endPsychicVeil call sites:
// handleRiderSave (:911 — every saveType-bearing rider option) and the
// mass_fear delegation (:1007 — Mass Fear's WIS saves resolve inside
// massFearHandler, so the ender fires HERE, ahead of the delegation).
// Book authority: 2024 PHB Soulknife 13 — "This invisibility ends early
// immediately after you deal damage to a creature or you force a creature to
// make a saving throw." The ACT ends it; the save outcome is irrelevant
// (pinned on both legs below), and the trigger is the FORCED SAVE alone —
// pinned negatively too: Stalker's Flurry's saveless Sudden Strike face must
// leave the veil standing. This is the lane the psychicVeilService.test.js
// header's "pinned in their own lanes" claim points at for these two seams.
// MODEL SHAPE: savePath.psychic-veil.test.js (S317) — psychicVeilService is
// deliberately NOT mocked: the REAL ender runs against the store stub, so each
// test proves the FULL end — exact buff-strip + condition-strip call census
// (exact-args toEqual, never a vacuous count) + the honest end row carrying
// THIS lane's forced-save reason (the wiring-specific claim pinning the
// ender's third argument). The ender's own contract is pinned in
// psychicVeilService.test.js; the applyDamage damage-dealt seam in
// applyDamage.attackerConditions.test.js; the rest-end seam in
// restRules-shortRest.test.js. Deterministic, no RNG.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './attackRiderHandler.js';

// ── Mocks ──────────────────────────────────────────────────────

const CAMPAIGN = 'test-campaign';
const SAVE_DC = 15; // stands in for the live-resolved rider save DC

const store = {};
const pcQueue = [];

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((owner, key) => {
        const k = `${owner}.${key}`;
        if (k in store) return store[k];
        if (key === 'targetEffects') return [];
        if (key === 'activeConditions') return [];
        return null;
    }),
    deleteRuntimeKey: vi.fn((owner, key) => {
        if (owner === 'campaign' && key === 'targetEffects') delete store[`${owner}.${key}`];
    }),
    setRuntimeValue: vi.fn(async (owner, key, value) => {
        store[`${owner}.${key}`] = value;
    }),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

// buildSaveDc's real math is owned by savePrompt tests; here it stands in for
// the live-resolved DC the rider save leg rolls against.
vi.mock('../../../automation/common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => SAVE_DC),
    createSaveListener: vi.fn(() => {
        const next = pcQueue.shift();
        if (!next) throw new Error('veil-wiring test: unstubbed save prompt resolution');
        return { promise: Promise.resolve(next) };
    }),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => ({
        creatures: [{ name: 'Goblin', size: 'Medium', position: { x: 1, y: 1 } }],
        round: 1,
        activeCreatureName: 'TestHero',
    })),
    getTargetFromAttacker: vi.fn(() => ({ name: 'Goblin' })),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(async () => {}),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../common/oncePerTurn.js', () => ({
    checkOncePerTurn: vi.fn().mockResolvedValue(null),
    checkOncePerTurnWithSkip: vi.fn().mockResolvedValue(null),
    markOncePerTurn: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

// massFearHandler's internals are owned by massFearHandler.saveResults.test.js;
// the delegation stub keeps this lane focused on the veil wiring AHEAD of it.
vi.mock('./massFearHandler.js', () => ({
    resolveMassFear: vi.fn(async () => ({ type: 'popup', payload: {} })),
}));

// ── Re-import after mocking ────────────────────────────────────

import { setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { createSaveListener } from '../../../automation/common/savePrompt.js';
import { resolveMassFear } from './massFearHandler.js';

// ── Fixtures (exact canonical 2024 Devious Strikes option bytes,
//    public/data/2024/classes.json — Trip is the saveType-bearing face,
//    Mass Fear the delegated face) ─────────────────────────────

const TRIP_OPTION = {
    name: 'Trip',
    cost: '1d6',
    effect: 'prone',
    saveType: 'DEX',
    saveDc: 'ability',
    saveAbility: 'DEX',
    condition: 'prone',
    sizeLimit: 'large_or_smaller',
};

const MASS_FEAR_OPTION = {
    name: 'Mass Fear',
    effect: 'mass_fear',
    saveType: 'WIS',
    saveDc: 'spell_save_dc',
    condition: 'frightened',
    duration: 'until_start_of_next_turn',
    range: '10_ft',
};

// Stalker's Flurry's SAVELESS face — the same level-11 feature (2024
// classes.json) that grants Mass Fear, with NO saveType: the book's
// forced-save trigger never fires on it, so the veil must survive.
const SUDDEN_STRIKE_OPTION = {
    name: 'Sudden Strike',
    effect: 'sudden_strike',
    range: '5_ft',
};

function makeAction(option) {
    return {
        name: 'Devious Strikes',
        description: 'Apply a rider effect on a hit.',
        automation: { type: 'attack_rider', options: [option] },
    };
}

function makePlayerStats() {
    return {
        name: 'TestHero',
        proficiency: 3,
        abilities: [{ name: 'Dexterity', bonus: 2 }],
        automation: { passives: [] },
    };
}

// Production SavePromptModal result shape: saveBonus + total, never bare bonus.
const SAVE_FAIL = { success: false, roll: 5, total: 7, saveBonus: 2 };
const SAVE_SUCCESS = { success: true, roll: 18, total: 21, saveBonus: 3 };

const VEIL = { name: 'Psychic Veil', effect: 'invisible' };
const OTHER_BUFF = { name: 'Shield' };

// The veil-bearing VEIL HOLDER is the rider USER (TestHero) — the book ends
// the HOLDER's veil when the holder forces the save.
function stubVeiledHolder() {
    store['TestHero.activeBuffs'] = [VEIL, OTHER_BUFF];
    store['TestHero.activeConditions'] = ['invisible', 'poisoned'];
}

// Exact-args strip census: the full setRuntimeValue call list for the veil's
// strip keys on the holder — exact bytes, exact order, exactly once (the
// strongest form; a wrong holder/campaign/reason miswire fails here).
function callsFor(key) {
    return setRuntimeValue.mock.calls.filter(c => c[0] === 'TestHero' && c[1] === key);
}

function expectVeilEnded() {
    // Buff strip: the veil row is gone, the unrelated buff survives.
    expect(callsFor('activeBuffs')).toEqual([['TestHero', 'activeBuffs', [OTHER_BUFF], CAMPAIGN]]);
    // Condition strip: invisible removed, the unrelated condition survives.
    expect(callsFor('activeConditions')).toEqual([['TestHero', 'activeConditions', ['poisoned'], CAMPAIGN]]);
    // The honest end row carries THIS lane's forced-save reason — the
    // wiring-specific claim pinning the ender's third argument (the holder
    // name rides characterName, the campaign the addEntry first arg).
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
        type: 'ability_use',
        characterName: 'TestHero',
        abilityName: 'Psychic Veil',
        description: 'Psychic Veil ends for TestHero: target forced a creature to make a saving throw.',
    }));
    // End-to-end: the strips LANDED in the store (the real ender's writes).
    expect(store['TestHero.activeBuffs']).toEqual([OTHER_BUFF]);
    expect(store['TestHero.activeConditions']).toEqual(['poisoned']);
}

// ── Tests ──────────────────────────────────────────────────────

beforeEach(() => {
    for (const k of Object.keys(store)) delete store[k];
    pcQueue.length = 0;
    store['campaign.targetEffects'] = [];
    store['Goblin.activeConditions'] = [];
});

describe('attackRiderHandler — S316 Psychic Veil forced-save ender wiring (the two live endPsychicVeil call sites)', () => {
    it('handleRiderSave face, FAILED save: forcing the rider save ENDS the veil — exact strips + honest end row, on the condition-stands leg', async () => {
        stubVeiledHolder();
        pcQueue.push(SAVE_FAIL);

        await handle(makeAction(TRIP_OPTION), makePlayerStats(), CAMPAIGN, 'map');

        expectVeilEnded();
        // The granted condition still stands (fail leg) — the veil end is
        // outcome-independent, not a side effect of the grant.
        expect(store['Goblin.activeConditions']).toEqual(['prone']);
    });

    it('handleRiderSave face, SUCCESSFUL save: the veil STILL ends — the book ends it on the ACT of forcing the throw, outcome irrelevant', async () => {
        stubVeiledHolder();
        pcQueue.push(SAVE_SUCCESS);

        await handle(makeAction(TRIP_OPTION), makePlayerStats(), CAMPAIGN, 'map');

        expectVeilEnded();
        // Success leg: no condition granted; the descriptor row was evicted
        // (drain-to-evict) — the veil end rides the same outcome-agnostic seam.
        expect(store['Goblin.activeConditions']).toEqual([]);
        expect(store['campaign.targetEffects']).toBeUndefined();
    });

    it('mass_fear delegation face: the ender fires AHEAD of resolveMassFear — exact strips + end row, delegation intact, exactly once', async () => {
        stubVeiledHolder();

        await handle(makeAction(MASS_FEAR_OPTION), makePlayerStats(), CAMPAIGN, 'map');

        expectVeilEnded();
        // The delegation still happens with the caster/target thread — the
        // wiring did not short-circuit it (massFearHandler internals are its
        // own lane's). Exactly-once is pinned HERE, not by the strip census:
        // the ender is latch-gated (a second call after the buff row is gone
        // is a silent no-op — psychicVeilService.js), so a double fire would
        // leave an identical census. The real guards: this face must NOT also
        // drive handleRiderSave's save (no second prompt), and the delegation
        // runs exactly once.
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(resolveMassFear).toHaveBeenCalledTimes(1);
        expect(resolveMassFear).toHaveBeenCalledWith(expect.objectContaining({
            campaignName: CAMPAIGN,
            casterName: 'TestHero',
            primaryTargetName: 'Goblin',
        }));
    });

    it("saveless face (Sudden Strike — Stalker's Flurry's no-saveType option): the veil SURVIVES — the book trigger is forcing a saving throw, not any rider use", async () => {
        stubVeiledHolder();

        await handle({
            name: "Stalker's Flurry",
            description: 'Sudden Strike or Mass Fear rider on a hit.',
            automation: { type: 'attack_rider', options: [SUDDEN_STRIKE_OPTION] },
        }, makePlayerStats(), CAMPAIGN, 'map');

        // The face DISPATCHED (the rider ran) — the survival claims below are
        // not a vacuous early bail.
        expect(store['TestHero.pendingSuddenStrike']).toBe(true);
        // Zero strip writes on the holder, veil + conditions untouched in the
        // store, no veil end row, no save prompt — the ender stays gated to
        // the two save-forcing call sites.
        expect(callsFor('activeBuffs')).toEqual([]);
        expect(callsFor('activeConditions')).toEqual([]);
        expect(store['TestHero.activeBuffs']).toEqual([VEIL, OTHER_BUFF]);
        expect(store['TestHero.activeConditions']).toEqual(['invisible', 'poisoned']);
        expect(addEntry.mock.calls.filter(c => c[1].abilityName === 'Psychic Veil')).toEqual([]);
        expect(createSaveListener).not.toHaveBeenCalled();
    });
});