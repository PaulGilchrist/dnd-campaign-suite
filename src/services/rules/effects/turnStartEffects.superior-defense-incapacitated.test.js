// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-22
// SD lane (fixpass#1134): the TURN-START incapacitated face of Superior
// Defense (2024 Warrior lv18). 2024 classes.json row, verbatim: "At start of
// your turn, expend 3 Focus Points for Resistance to all damage except Force
// for 1 minute or until Incapacitated." The Incapacitated clause wires at the
// turn-start condition-watch seam (endSuperiorDefenseIfIncapacitated,
// turnStartEffects.js — Wrath of the Sea CLA-393 / Cloak of Shadows /
// Draconic Flight CLA-096 / Starry Form SF2 / Elemental Attunement EA fu5
// precedent family):
//   1. incapacitated holder → the named buff stripped (foreign + near-miss
//      buffs survive byte-identical) + one exact end log — then idempotent
//      silence on the next turn start (the buff IS the active surface: no
//      flag, no dependent keys, NO clock — superiorDefenseHandler arms no
//      expiration, so no queue write is ever fabricated and the
//      Incapacitated condition itself is never touched).
//   2. zero writes / zero logs when the holder is not incapacitated, and
//      when the buff is not active (real-shaped buff/queue bait survives).
// Lane borders: activation (focus spend + buff write) is owned by the
// superiorDefenseHandler tests; the initiative-roll wipe (new combat) by
// useInitiativeEffects.buffClearing tests; the long-rest self-buff clear by
// the clearAllExpirationEffects lanes; the row's endsOnCondition face stays
// display-only metadata (#1128 governing ruling — watcher-only, NO data edits).
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock surface = the direct imports of turnStartEffects.js EXCEPT one that
// runs for real: guardianOfFaithHandler (inert — characters=[] yields no
// holders; EA fu5 template). The watcher under test touches no other
// collaborator; every other collaborator is inert.
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../automation/handlers/buffs/tempHpService.js', () => ({
  setTempHp: vi.fn(),
}));

vi.mock('../../combat/automation/automationExpressions.js', () => ({
  evaluateAutoExpression: vi.fn(() => 1),
}));

vi.mock('../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../automation/handlers/spells/confusionTurnStartHandler.js', () => ({
  handleConfusionTurnStart: vi.fn(),
}));

vi.mock('./auraDamageService.js', () => ({
  applyAuraDamage: vi.fn(async () => {}),
  applyHolyNimbusDamage: vi.fn(async () => {}),
}));

vi.mock('./toppleCleanup.js', () => ({
  cleanUpToppleConditions: vi.fn(),
}));

vi.mock('../../encounters/monsterLegendaryUses.js', () => ({
  regainLegendaryUses: vi.fn(async () => {}),
}));

vi.mock('../../encounters/monsterRecharge.js', () => ({
  rollMonsterRecharges: vi.fn(async () => {}),
}));

vi.mock('../../rules/features/infernalWoundService.js', () => ({
  applyInfernalWoundBleedTurnStart: vi.fn(async () => {}),
}));

vi.mock('../features/constrictGrappleService.js', () => ({
  applyConstrictGrappleTurnStart: vi.fn(async () => {}),
}));

vi.mock('../features/whirlwindService.js', () => ({
  applyWhirlwindTurnStart: vi.fn(async () => {}),
}));

vi.mock('../../ui/utils.js', () => ({
  default: { getName: (val) => String(val) },
}));

vi.mock('../../ui/storage.js', () => ({
  default: { set: vi.fn(() => Promise.resolve()) },
}));

import { applyTurnStartEffects } from './turnStartEffects.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

const campaignName = 'test-campaign';
const holder = 'WarriorMonk';

// The handler's activation shape (superiorDefenseHandler.test.js
// ACTIVATED_BUFF — name + effect 'damage_resistance' + the 12-type list).
const SD_BUFF = {
    name: 'Superior Defense',
    effect: 'damage_resistance',
    duration: '1_minute',
    resistanceTypes: [
        'acid', 'bludgeoning', 'cold', 'fire', 'lightning',
        'piercing', 'poison', 'slashing', 'thunder',
        'necrotic', 'psychic', 'radiant',
    ],
};
// Bait: the effect 'damage_resistance' is SHARED (Protection from Energy
// stamps the same effect — the NAME-keyed gate's reason to exist), and the
// 'Superior Defense Enhanced' near-miss name must survive (exact-name law).
const PROTECTION_BUFF = { name: 'Protection from Energy', effect: 'damage_resistance', resistanceTypes: ['cold'] };
const NEAR_MISS_BUFF = { name: 'Superior Defense Enhanced', effect: 'unrelated_effect' };

// Queue bait: an EA-shaped clock (the family's only clock shape). The SD lane
// arms NO clock, so ANY queue entry is foreign to this watcher — it must
// survive byte-identical with zero writes (no fabricated cancel leg).
const foreignClock = {
    target: holder,
    effects: [
        { type: 'clear_runtime_value', creatureName: holder, key: 'elementalAttunementActive' },
    ],
    appliedRound: 1,
    expiryRounds: 100,
    expireOnCreatureName: null,
    until: 'combat',
};

// Stateful store (#1307 recipe): writes land where the next run reads, so the
// exact-write budget and the recurrence row are honest.
function stubStore({ conditions = [], buffs = [], queue = null } = {}) {
    const store = { activeConditions: conditions, activeBuffs: buffs, queue };
    getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'targetEffects') return store.targetEffects ?? [];
        if (prop === 'pendingExpirations') return name === holder ? store.queue : null;
        return store[prop] ?? null;
    });
    setRuntimeValue.mockImplementation((name, prop, value) => {
        if (prop === 'pendingExpirations') store.queue = value;
        else store[prop] = value;
        return Promise.resolve();
    });
    deleteRuntimeKey.mockImplementation(() => Promise.resolve());
    return store;
}

describe('SD endSuperiorDefenseIfIncapacitated turn-start lane', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // vitest-4 re-seed: the log promise the source .catch()es must survive clears.
        addEntry.mockImplementation(() => Promise.resolve());
    });

    it('ends Superior Defense at turn start: buff stripped (foreign + near-miss survive byte-identical), exact end log, queue + condition untouched', async () => {
        const store = stubStore({
            // Capitalised condition pins the guard's case-normalising read.
            conditions: ['Incapacitated'],
            buffs: [SD_BUFF, PROTECTION_BUFF, NEAR_MISS_BUFF],
            queue: [foreignClock],
        });

        await applyTurnStartEffects(holder, { turnStartEffects: [] }, campaignName, []);

        // Exact write budget: ONE write — the buff lane. No flag (none exists
        // in this lane), no dependent keys, no queue write (the lane arms no
        // clock), no condition write (the watcher ends the resistance, not the
        // condition), no focus refund (the book authors none).
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith(holder, 'activeBuffs', [PROTECTION_BUFF, NEAR_MISS_BUFF], campaignName);
        expect(store.activeBuffs).toEqual([PROTECTION_BUFF, NEAR_MISS_BUFF]);
        expect(store.activeBuffs[0]).toBe(PROTECTION_BUFF); // byte-identical survivor
        expect(store.activeBuffs[1]).toBe(NEAR_MISS_BUFF);
        expect(store.queue).toEqual([foreignClock]);
        expect(store.queue[0]).toBe(foreignClock); // byte-identical survivor
        expect(store.activeConditions).toEqual(['Incapacitated']); // condition untouched

        // Exact log bytes of the Incapacitated end text.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: holder,
            abilityName: 'Superior Defense',
            description: `${holder}'s Superior Defense ended early due to the Incapacitated condition.`,
        });

        // Recurrence row: buff already stripped — next turn start is fully
        // silent (the buff IS the active surface; no flag to re-gate on).
        setRuntimeValue.mockClear();
        addEntry.mockClear();
        await applyTurnStartEffects(holder, { turnStartEffects: [] }, campaignName, []);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it.each([
        {
            // Buff active (real-shaped bait) — only the condition is missing:
            // pins the condition guard's early return.
            label: 'holder is not incapacitated',
            conditions: ['Poisoned'],
            buffs: [SD_BUFF],
            queue: [foreignClock],
        },
        {
            // Incapacitated, but the buff is NOT active: pins the buff guard's
            // early return. The lane has no inactive-flag surface — the buff
            // IS the active surface — so the bait is real-shaped: a
            // same-effect Protection buff + a queue entry must survive.
            label: 'Superior Defense not active (incapacitated holder, real-shaped bait)',
            conditions: ['Incapacitated'],
            buffs: [PROTECTION_BUFF],
            queue: [foreignClock],
        },
    ])('leaves Superior Defense standing — $label (zero writes, zero logs)', async ({ conditions, buffs, queue }) => {
        const store = stubStore({ conditions, buffs, queue });

        await applyTurnStartEffects(holder, { turnStartEffects: [] }, campaignName, []);

        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(store.activeBuffs).toEqual(buffs);
    });

    it('writes only the buff strip when the buff is the sole surface (no blind queue/condition/focus writes)', async () => {
        const store = stubStore({
            conditions: ['incapacitated'],
            buffs: [SD_BUFF],
            queue: [],
        });

        await applyTurnStartEffects(holder, { turnStartEffects: [] }, campaignName, []);

        // Exactly ONE write — the strip to []; the empty queue is never
        // written, the condition array is never rewritten, focus is never
        // refunded.
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith(holder, 'activeBuffs', [], campaignName);
        expect(setRuntimeValue).not.toHaveBeenCalledWith(holder, 'pendingExpirations', expect.anything(), campaignName);
        expect(store.activeConditions).toEqual(['incapacitated']);
        expect(addEntry).toHaveBeenCalledTimes(1);
    });

    it('tolerates a corrupt (null) clock queue: Superior Defense still ends, no fabricated queue write', async () => {
        const store = stubStore({
            conditions: ['incapacitated'],
            buffs: [SD_BUFF],
            queue: null,
        });

        await applyTurnStartEffects(holder, { turnStartEffects: [] }, campaignName, []);

        // The lane arms no clock — the watcher never reads the queue, so a
        // null queue cannot skip the end: still exactly ONE write.
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith(holder, 'activeBuffs', [], campaignName);
        expect(setRuntimeValue).not.toHaveBeenCalledWith(holder, 'pendingExpirations', expect.anything(), campaignName);
        expect(store.activeBuffs).toEqual([]);
        expect(addEntry).toHaveBeenCalledTimes(1);
    });
});