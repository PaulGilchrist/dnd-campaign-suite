// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// MA-1351: Pseudodragon Sting fail-margin bands on the DAMAGE-BEARING save
// leg — unlike the MA-0639/MA-1000 rider-only composites (save chip pays no
// damage), Sting's save adjudicates its own 2d4 Poison pool, so the DC chip
// routes applySaveOutcome → applySaveDamage (saveProcessing.js:1887 call
// site) and the structured context.saveMargin rider must fire there too,
// gated on the base condition actually landing ("unconscious WHILE
// poisoned"). Context is derived through the SAME live transport the modal
// arms (parseSaveMarginClause + extractConditionsFromSaveEffect over the
// monsters.json Sting row).
// This file owns ONLY the live-row band adjudication for the damage-bearing
// fork, as ONE parameterized band matrix:
// - shallow fail → POISONED only + FULL pool, no clock (no ungated
//   unconscious over-grant);
// - deep fail at the boundary → both conditions on ONE merged finite+marker
//   clock (authored "1 hour" ⇒ rounds 600 + until:'rest', 2026-11-29 owner
//   duration law) AND the full 2d4 still pays — the inert-rider fingerprint:
//   the deep band is lost when the :1887 wiring regresses to the rider-only
//   fork, and the grant contract (meta, sourceAbility, margin prose) is
//   pinned on that row;
// - success → dc_success "none" (fix#172 family, Failure:-only prose) pays
//   ZERO, not half.
// Delegated elsewhere, not re-anchored here (cite-skips):
// - disk-row bytes save_effect / save_margin / dc_success value + Sting
//   sibling lock: MonsterCardModal.ma1584-thri-kreen-bite-margin.test.jsx;
// - parseSaveMarginClause / extractConditionsFromSaveEffect unit contract:
//   MonsterCardHelpers.save-margin.test.js (the matrix totals + deep-row
//   clock anchor the parse OUTPUT on this row);
// - generic rider mechanics (≥-gate, beyond-band prose, merged clock,
//   BYTE-INERT clauseless rows, immunity, no-double-grant, duration→rounds
//   encoding, grant-log template byte-locks):
//   saveProcessing.save-margin-rider.test.js;
// - rider-only twin: saveProcessing.ma1000-homunculus-margin-band.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const runtimeStore = {};
const conditionLogs = [];

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: { guid: () => 'id-' + Math.random().toString(36).slice(2) },
}));

// 2d4 face pinned to the row's average ("5 (2d4)"): a fail pays 5; success
// pays ZERO via the mocked dc_success:"none" branch below.
const rollExpression = vi.fn(() => ({ total: 5, rolls: [2, 3], modifier: 0 }));
vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: (...args) => rollExpression(...args),
}));

vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: () => ({ promise: new Promise(() => {}) }),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: (campaignName, entry) => { conditionLogs.push(entry); return Promise.resolve(); },
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: async () => ({ creatures: [], activeCreatureName: 'Pseudodragon 1' }),
    getCurrentCombatRound: () => 1,
    getCombatSummary: () => null,
}));

const applyDamageToTarget = vi.fn(async (_cs, _target, finalDamage) => ({ finalDamage, newHp: 999 - finalDamage }));
vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    normalizeSaveType: (t) => String(t || '').toLowerCase(),
    computeDamageAfterEvasion: (total, saveSuccess, dcSuccess) => (saveSuccess ? (dcSuccess === 'none' ? 0 : Math.floor(total / 2)) : total),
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
import { parseSaveMarginClause, extractConditionsFromSaveEffect } from '../../components/encounter/MonsterCardHelpers.js';

const campaignName = 'test-campaign';
const ATTACKER = 'Pseudodragon 1';
const TARGET = 'Bandit 1';

// Live monsters.json row — the disk row the modal's save-chip transport arms
// into the damage-bearing context (autoDamageFormula '2d4' rides
// applySaveOutcome → applySaveDamage). Margin and conditions come through the
// REAL parsers (live-lane parity), not hand-built constants: the matrix
// totals and clock legs DERIVE from the live parse, so row drift fails here.
const stingRow = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'))
    .find(m => m.name === 'Pseudodragon').actions.find(a => a.name === 'Sting');
const SAVE_DC = stingRow.save_dc;
const SAVE_TYPE = stingRow.save_type.slice(0, 3).toUpperCase();
const MARGIN = parseSaveMarginClause(stingRow) ?? {};
const SAVE_CONDITIONS = extractConditionsFromSaveEffect(stingRow.save_effect);

const stingContext = (total) => ({
    saveDc: SAVE_DC,
    saveType: SAVE_TYPE,
    attackerName: ATTACKER,
    actionName: stingRow.name,
    dcSuccess: stingRow.dc_success,
    autoDamageFormula: stingRow.damage_dice_primary,
    autoDamageDamageType: stingRow.damage_type_primary,
    saveConditions: SAVE_CONDITIONS,
    saveMargin: MARGIN,
    effectiveD20: total,
    effectiveBonus: 0,
});

async function resolveNpcSave(total) {
    await processSaveRoll({
        rollType: 'save',
        target: { name: TARGET, type: 'npc' },
        characterName: TARGET,
        campaignName,
        context: stingContext(total),
        bonus: 0,
        r1: total,
        r2: null,
        logEntry: vi.fn(),
        setPopupHtml: vi.fn(),
    });
}

const appliedLogs = () => conditionLogs.filter(e => e.type === 'condition' && e.action === 'applied');

beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    conditionLogs.length = 0;
});

describe('MA-1351 Pseudodragon Sting margin bands (damage-bearing save leg)', () => {
    // Uniquely-owned disk bytes only (cite-skips in the header): the damage
    // pool the save leg adjudicates + the fix#172 dc_success fingerprint with
    // its MA-0030 placement (the ma1584 sibling lock owns the save_effect /
    // save_margin bytes; the family census cite-skips this row).
    it('monsters.json data lock: damage-bearing pool + dc_success "none" after save_type', () => {
        expect(SAVE_DC).toBe(12);
        expect(SAVE_TYPE).toBe('CON');
        expect(stingRow.damage_dice_primary).toBe('2d4');
        expect(stingRow.damage_type_primary).toBe('Poison');
        // fix#172 family: Failure:-only save damage ("Failure: 5 (2d4) Poison
        // damage") — RAW success pays NOTHING; dc_success:"none" authored
        // immediately after save_type (MA-0030 placement).
        expect(stingRow.dc_success).toBe('none');
        expect(Object.keys(stingRow).indexOf('dc_success')).toBe(Object.keys(stingRow).indexOf('save_type') + 1);
    });

    it.each([
        {
            label: `shallow fail by 4 (total ${SAVE_DC - 4}): POISONED only + FULL pool — no Unconscious over-grant, no clock`,
            total: SAVE_DC - 4,
            conditions: ['poisoned'],
            logs: ['Poisoned'],
            damage: 5,
            clock: null,
            grant: null,
        },
        {
            label: `deep fail at the boundary, margin exactly ${MARGIN.failsBy} (total ${SAVE_DC - MARGIN.failsBy}): both legs grant AND the full pool still pays, ONE merged owner-law clock`,
            total: SAVE_DC - MARGIN.failsBy,
            conditions: ['poisoned', 'unconscious'],
            logs: ['Poisoned', 'Unconscious'],
            damage: 5,
            // Rider fires THROUGH the damage leg: a single merged clock
            // carries both condition legs; the authored "1 hour" arms the
            // FINITE count at 1 round = 6 seconds (600 rounds) + the ladder
            // class until:'rest' (lane C; 2026-11-29 owner-law reversion;
            // `rounds: Infinity` retired).
            clock: { rounds: 600, until: 'rest' },
            // Grant contract on the damage-bearing fork: the rider's grant is
            // attributed to Sting, and the deep fail never forfeits the
            // save-leg 2d4 pool (the `damage: 5` arm above).
            grant: { sourceAbility: stingRow.name, failsBy: MARGIN.failsBy },
        },
        {
            label: `success (total ${SAVE_DC}): ZERO damage (authored dc_success none, fix#172 family), zero conditions, zero clock`,
            total: SAVE_DC,
            conditions: undefined,
            logs: [],
            // RAW success: nothing — the pre-fix half-default paid 2 (floor
            // of the rolled pool); dc_success:"none" collapses the zero leg.
            damage: 0,
            clock: null,
            grant: null,
        },
    ])('$label', async ({ total, conditions, logs, damage, clock, grant }) => {
        await resolveNpcSave(total);

        expect(runtimeStore[`${TARGET}.activeConditions`]).toEqual(conditions);
        expect(appliedLogs().map(e => e.condition)).toEqual(logs);
        expect(addExpiration).toHaveBeenCalledTimes(clock ? 1 : 0);
        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        expect(applyDamageToTarget.mock.calls[0][2]).toBe(damage);
        if (clock) {
            expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
                attackerName: ATTACKER,
                targetName: TARGET,
                campaignName,
                ...clock,
                effects: [
                    { type: 'condition', condition: 'poisoned' },
                    { type: 'condition', condition: MARGIN.also },
                ],
            }));
        }
        if (grant) {
            expect(runtimeStore[`${TARGET}.activeConditionMeta`].poisoned).toMatchObject({ source: ATTACKER });
            expect(runtimeStore[`${TARGET}.activeConditionMeta`].unconscious).toMatchObject({ source: ATTACKER });
            const uncons = appliedLogs().find(e => e.condition === 'Unconscious');
            expect(uncons.sourceName).toBe(ATTACKER);
            expect(uncons.sourceAbility).toBe(grant.sourceAbility);
            expect(uncons.description).toMatch(new RegExp(`failed the save by ${grant.failsBy}`));
        }
    });
});