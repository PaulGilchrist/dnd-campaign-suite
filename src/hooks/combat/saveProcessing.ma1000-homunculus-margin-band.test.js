// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// MA-1000: Homunculus Bite fail-margin bands — the rider-only composite save
// chip (MA-0560 fork, MA-1000 guard fix) rides applyDamagelessSaveConditions
// with saveConditions ['poisoned'] (shallow-band-only save_effect, MA-0639
// twin layout) + structured context.saveMargin {failsBy:5, also:'unconscious'}
// derived LIVE from the monsters.json Homunculus row through the real
// processSaveRoll seam; the merged clock's duration ('1 minute') is harvested
// by parseSaveMarginClause from the row DESCRIPTION — the fallback lane the
// parser unit test owns. This file owns ONLY the live-row band adjudication
// (per the cite-skip in MonsterCardModal.ma1000-homunculus-bite-save-rider),
// as ONE parameterized band matrix:
// - shallow fail → POISONED only (the §214 no-over-grant holds end-to-end);
// - deep fail at the boundary → Poisoned + Unconscious on ONE merged clock at
//   the AUTHORED duration ("1 minute" ⇒ the FINITE 10-round owner-law count
//   at 1 round = 6 seconds + the until:combat sweep marker — 2026-11-29
//   duration-law reversion of the retired ×10 laundering AND of the 2026-10
//   Infinity sentinel);
// - every band: zero save-leg damage (§410: autoDamageFormula null);
// - success → zero grants, zero clock.
// 2026-12-13 trim: the three former per-band tests collapsed into this
// matrix; the dropped assertions are byte-locked in sibling files, not
// weakened — disk row + parsed margin (modal test), grant-log prose/meta +
// generic band/rider mechanics + the '1 minute'⇒10/combat encoding on
// Thri-Kreen (save-margin-rider), parser contract (MonsterCardHelpers).
// Delegated elsewhere, not re-anchored here:
// - disk-row byte lock + save transport (DC/CON/save_margin/saveConditions):
//   MonsterCardModal.ma1000-homunculus-bite-save-rider.test.js
// - parseSaveMarginClause unit contract (incl. the description-duration
//   fallback this row exercises): MonsterCardHelpers.save-margin.test.js
// - generic rider mechanics (boundary ≥ gate, merged-clock prose, clauseless
//   byte-inert, immunity, no-double-grant):
//   saveProcessing.save-margin-rider.test.js
// - damage-bearing save leg contrast:
//   saveProcessing.ma1351-pseudodragon-sting-margin.test.js
import { describe, it, expect, vi, beforeEach } from 'vitest';

const runtimeStore = {};

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: { guid: () => 'id-' + Math.random().toString(36).slice(2) },
}));

const rollExpression = vi.fn(() => ({ total: 5, rolls: [5], modifier: 0 }));
vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: (...args) => rollExpression(...args),
}));

vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: () => ({ promise: new Promise(() => {}) }),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: () => Promise.resolve(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: async () => ({ creatures: [], activeCreatureName: 'Homunculus 1' }),
    getCurrentCombatRound: () => 1,
    getCombatSummary: () => null,
}));

const applyDamageToTarget = vi.fn(async (_cs, _target, finalDamage) => ({ finalDamage, newHp: 999 - finalDamage }));
vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    normalizeSaveType: (t) => String(t || '').toLowerCase(),
    computeDamageAfterEvasion: (total, saveSuccess) => (saveSuccess ? Math.floor(total / 2) : total),
    applyDamageToTarget: (...args) => applyDamageToTarget(...args),
}));

vi.mock('../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: () => false,
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(() => false),
    playerIsImmuneToCondition: vi.fn(() => false),
}));

const addExpiration = vi.fn();
vi.mock('../../services/rules/effects/expirationQueue.js', () => ({
    // Lane C (2026-11-29): mirrors of the real pure ladder exports
    // (expirationQueue.js re-exports ./durationLadder.js) — this suite owns
    // the addExpiration bytes; the exhaustive ladder proof lives in
    // expirationQueue.test.js.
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
    addExpiration: (...args) => addExpiration(...args),
}));

import { readFileSync } from 'node:fs';
import { processSaveRoll } from './saveProcessing.js';
import { parseSaveMarginClause } from '../../components/encounter/MonsterCardHelpers.js';

const campaignName = 'test-campaign';
const ATTACKER = 'Homunculus 1';
const TARGET = 'Bandit 1';

// Live monsters.json row — the disk row buildAbilitySaveRollContext arms into
// the rider-only save-chip context (autoDamageFormula null: rider-only fork).
// Byte-lock of this row lives in the modal test; here it is the integration
// subject — the band matrix below derives its totals and clock legs from the
// LIVE parse, so row drift fails here too.
const biteRow = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'))
    .find(m => m.name === 'Homunculus').actions.find(a => a.name === 'Bite');
const SAVE_DC = biteRow.save_dc;
const SAVE_TYPE = biteRow.save_type.slice(0, 3).toUpperCase();
// Real parser (live-lane parity): { failsBy, also, duration }.
const MARGIN = parseSaveMarginClause(biteRow) ?? {};

const biteContext = (total) => ({
    saveDc: SAVE_DC,
    saveType: SAVE_TYPE,
    attackerName: ATTACKER,
    actionName: biteRow.name,
    dcSuccess: null,
    autoDamageFormula: null,
    saveConditions: ['poisoned'],
    saveMargin: MARGIN.failsBy ? MARGIN : null,
    effectiveD20: total,
    effectiveBonus: 0,
});

async function resolveNpcSave(total) {
    await processSaveRoll({
        rollType: 'save',
        target: { name: TARGET, type: 'npc' },
        characterName: TARGET,
        campaignName,
        context: biteContext(total),
        bonus: 0,
        r1: total,
        r2: null,
        logEntry: vi.fn(),
        setPopupHtml: vi.fn(),
    });
}

beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
});

describe('MA-1000 Homunculus Bite margin bands (live row through the real save seam)', () => {
    it.each([
        {
            label: 'shallow fail by 3: POISONED only — no Unconscious over-grant (§214), no clock',
            total: SAVE_DC - 3,
            conditions: ['poisoned'],
            clocks: 0,
            expiry: null,
        },
        {
            label: `deep fail at the boundary, margin exactly ${MARGIN.failsBy}: Poisoned + Unconscious, ONE merged owner-law clock`,
            total: SAVE_DC - MARGIN.failsBy,
            conditions: ['poisoned', 'unconscious'],
            clocks: 1,
            // Owner duration law (AGENTS.md restated 2026-11-29): the authored
            // "1 minute" ⇒ FINITE 10 rounds (minutes × 10 at 1 round = 6
            // seconds) + the until:'combat' sweep marker — never Infinity,
            // never a laundered constant.
            expiry: { rounds: 10, until: 'combat' },
        },
        {
            label: 'success: zero grants, zero clock',
            total: SAVE_DC,
            conditions: undefined,
            clocks: 0,
            expiry: null,
        },
    ])('$label — and NO save-leg damage (§410)', async ({ total, conditions, clocks, expiry }) => {
        await resolveNpcSave(total);

        expect(runtimeStore[`${TARGET}.activeConditions`]).toEqual(conditions);
        expect(addExpiration).toHaveBeenCalledTimes(clocks);
        // §410: the rider-only save chip pays NO damage on every band.
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        if (expiry) {
            expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
                attackerName: ATTACKER,
                targetName: TARGET,
                campaignName,
                ...expiry,
                effects: [
                    { type: 'condition', condition: 'poisoned' },
                    { type: 'condition', condition: MARGIN.also },
                ],
            }));
        }
    });
});