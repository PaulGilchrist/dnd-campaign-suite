// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// attackRiderHandler.buildRiderEffect REPEAT-SAVE DESCRIPTOR lane
// (bug-devious-strikes-poison-repeat-save-never-fires): options authored
// `repeatingSave: true` (Devious Strikes Poison/Knock Out, Cunning Strike
// Poison, Soulknife Rend Mind) advertise "repeats save at end of each turn"
// but previously stamped only the BOOLEAN — the generic turn-END roller
// (repeatSaveService.applyRepeatSaveTurnEnd) filters `te.repeatSave` OBJECTS,
// so the advertised repeat save never fired and the condition never ended on
// a success. This file pins the writer→consumer contract: (1) a failed save
// on a repeatingSave option stamps the exact consumer descriptor beside the
// authored boolean, and (2) that handler-produced te, walked through the REAL
// applyRepeatSaveTurnEnd, fires the repeat save at the holder's turn end and
// strips te + condition on success. Owned elsewhere: the non-repeating
// negative face and the primary-save SUCCESS eviction by
// attackRiderHandler.save-success-eviction.test.js (its full-shape toEqual
// pins `repeatingSave: false` with the repeatSave key absent, and eviction is
// content-agnostic); the repeat-save FAIL leg and exact log-envelope bytes by
// repeatSaveService.test.js. Deterministic, no RNG.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { applyRiderOption } from './attackRiderHandler.js';

// ── Mocks ──────────────────────────────────────────────────────

const CAMPAIGN = 'campaign';
const SAVE_DC = 15; // canonical live Devious Strikes DC (8 + DEX mod + PB)

const store = {};
const logs = [];
const pcQueue = [];
const diceQueue = [];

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
    addEntry: vi.fn((campaignName, entry) => {
        logs.push(entry);
        return Promise.resolve();
    }),
}));

// buildSaveDc's real math is owned by savePrompt tests; here it stands in for
// the live-resolved ability DC the primary save already used.
vi.mock('../../../automation/common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => SAVE_DC),
    createSaveListener: vi.fn(() => {
        const next = pcQueue.shift();
        if (!next) throw new Error('repeat-save descriptor test: unstubbed save prompt resolution');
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

// repeatSaveService's cs read (integration leg only).
vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => store.__cs__),
}));

vi.mock('./massFearHandler.js', () => ({
    resolveMassFear: vi.fn(async () => ({ type: 'popup', payload: {} })),
}));

// ── Re-import after mocking ────────────────────────────────────

import { applyRepeatSaveTurnEnd } from '../../../rules/features/repeatSaveService.js';

// ── Fixtures (exact canonical 2024 Devious Strikes options) ────

const POISON_OPTION = {
    name: 'Poison',
    cost: '1d6',
    effect: 'poisoned',
    saveType: 'CON',
    saveDc: 'ability',
    saveAbility: 'DEX',
    condition: 'poisoned',
    duration: '1_minute',
    repeatingSave: true,
    requires: "Poisoner's Kit",
};

const KNOCK_OUT_OPTION = {
    name: 'Knock Out',
    cost: '6d6',
    effect: 'unconscious',
    saveType: 'CON',
    saveDc: 'ability',
    saveAbility: 'DEX',
    condition: 'unconscious',
    duration: '1_minute',
    repeatingSave: true,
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
        abilities: [
            { name: 'Dexterity', bonus: 2 },
            { name: 'Constitution', bonus: 2 },
        ],
        toolProficiencies: [],
        inventory: { backpack: ["Poisoner's Kit"], equipped: [] },
        automation: { passives: [] },
    };
}

const FAILED = { success: false, roll: 5, total: 7, saveBonus: 2 };

function poisonTe() {
    return store['campaign.targetEffects'].find(te => te.option === 'Poison');
}

let dice;
let consoleSpy;

beforeEach(() => {
    for (const k of Object.keys(store)) delete store[k];
    logs.length = 0;
    pcQueue.length = 0;
    diceQueue.length = 0;
    store['campaign.targetEffects'] = [];
    store['Goblin.activeConditions'] = [];
    dice = vi.spyOn(Math, 'random').mockImplementation(() => {
        const n = diceQueue.shift();
        if (n == null) throw new Error('repeat-save descriptor test: unstubbed d20 roll');
        return (n - 1) / 20;
    });
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    dice.mockRestore();
    consoleSpy.mockRestore();
});

describe('attackRiderHandler — repeatingSave options stamp the turn-END consumer descriptor', () => {
    beforeEach(() => {
        pcQueue.push(FAILED); // rider's primary save FAILS (canonical -19 dial face) → grant stands
    });

    it.each([
        { label: 'Poison', option: POISON_OPTION, condition: 'poisoned' },
        { label: 'Knock Out', option: KNOCK_OUT_OPTION, condition: 'unconscious' },
    ])('$label failed save stamps the repeatSave OBJECT (saveType CON, resolved DC, lowercase condition) beside the authored boolean', async ({ option, condition }) => {
        await applyRiderOption(makeAction(option), makePlayerStats(), CAMPAIGN, 'Goblin', [option.name]);

        expect(store['Goblin.activeConditions']).toEqual([condition]);
        const te = store['campaign.targetEffects'].find(t => t.option === option.name);
        expect(te.repeatingSave).toBe(true); // authored boolean kept
        expect(te.repeatSave).toEqual({ saveType: 'CON', dc: SAVE_DC, condition });
    });

    it('the handler-stamped te, consumed by the REAL applyRepeatSaveTurnEnd at the holder turn-END, rolls the repeat CON save and strips te + poisoned on success', async () => {
        await applyRiderOption(makeAction(POISON_OPTION), makePlayerStats(), CAMPAIGN, 'Goblin', ['Poison']);
        expect(poisonTe().repeatSave).toBeTruthy(); // precondition: descriptor armed

        // Holder repeats the save on its own turn-END (NPC inline lane).
        store.__cs__ = { creatures: [{ name: 'Goblin', type: 'npc', saveBonuses: { con: 3 } }] };
        diceQueue.push(14); // 14 + 3 = 17 ≥ DC 15 → success

        const out = await applyRepeatSaveTurnEnd(CAMPAIGN, 'Goblin');

        expect(out).toEqual({ handled: true, results: [{ effect: 'poisoned', success: true, roll: 14, total: 17 }] });
        expect(store['campaign.targetEffects']).toBeUndefined(); // drain-to-evict — no residue to re-roll
        expect(store['Goblin.activeConditions']).toEqual([]); // condition ended on success — the bug's symptom
        // Exact log-envelope bytes are owned by repeatSaveService.test.js; here
        // only the descriptor-derived fields prove the handler's te fed the seam.
        const saveRow = logs.find(l => l.rollType === 'save-repeat');
        expect(saveRow).toMatchObject({ targetName: 'Goblin', saveDc: SAVE_DC, saveType: 'CON', success: true });
    });
});
