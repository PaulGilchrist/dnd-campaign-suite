// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Lane: handlePlainDamage — popup PAYLOAD BYTES owner for the primary census + the
// twin/multi secondary namespace. Module under test: src/hooks/combat/handlers/
// handlePlainDamage.js (reached via createLogDamageAndShow, src/hooks/combat/
// useLoggedDiceRollDamage.js).
// Owned here: the byte-exact PRIMARY plain-popup census (exact key set — pins the
// authored-default bytes AND the absence of dead payload keys); the BI offense-gate
// ARG-SHAPE pin for the DAMAGE-lane call site (handlePlainDamage resolveBardicInspirationFlags);
// the primary-payload intercept row (finalDamage overwrite + hp bytes); the twin/multi
// SECONDARY popup bytes — .multiTarget.test.js's header defers payload bytes here (its
// fan-out census pins order/apply/log/write-count only), and each secondary row kills a
// distinct mutant: npc maxHp from the roster, player maxHp from runtime hitPoints, the
// ??-0 collapse, and multi-alone publishing nothing.
// Owned elsewhere (not re-driven): core popup field defaults, context passthrough (dc/tavern/
// spellName/bardic/empowered pairs), isCrit, piercer/savage/weaponType truth tables,
// holyAuraSaveResult, BI/empowered service derivation, routing — all in the sibling
// useLoggedDiceRollDamage.popup-data.test.js ("authoritative popup-data lane"); fan-out
// order, per-target apply payloads, write counts and log notes (.multiTarget); base hp/
// lastAttack resolution + apply args (.test.js:154); min-damage/zero-damage seams
// (.ma1400/.ma1402); secondary-damage feature bytes (.secondaryDamage — its :383 pins the
// intercept shape via the SECONDARY context); weakening/ray/seeding te bytes (.weakening-breath et al).
// 2026-12-13 pass (18 -> 7 runs): cut the passthrough table (5 rows), the feat-gate table
// (5 rows) and the holyAura applyResult row — each fully covered by the sibling popup-data
// lane's STRONGER tables (16 piercer/savage/weaponType cases; one all-flags passthrough run;
// the exact holyAura pin — verified passing, so no coverage was lost, only de-duplicated).
// The diceRoller crit-format sim is cut with them (no remaining run crits; identity suffices).
// The BI arg-shape pin stays despite the identical pin in useLoggedDiceRollAttack.misc-effects
// .test.js:482 — that one guards the ATTACK-lane caller (useLoggedDiceRollAttack.js), this one
// the DAMAGE-lane caller; a string-arg regression at either call site must fail its own pin.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionDoubled: vi.fn(),
    formatDamageFormula: vi.fn((formula) => formula),
}));

vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        getName: vi.fn((n) => n || 'Unknown'),
        guid: vi.fn(() => 'test-guid-1234'),
    },
}));

vi.mock('../../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
    getCombatSummary: vi.fn(),
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(() => false),
    playerIsImmuneToCondition: vi.fn(() => false),
    hasGreatWeaponFighting: vi.fn(() => false),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
}));

vi.mock('../../../services/rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../loggedDiceRollUtils.js', () => ({
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    readAoeContext: vi.fn(() => null),
    hasPotentCantrip: vi.fn(),
    isMagicMissileImmune: vi.fn(() => false),
    hasSoulstitchProtection: vi.fn(() => false),
    applyMinDamageAdjustment: vi.fn((d) => d),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    computeDamageAfterSave: vi.fn((total, success, _dcSuccess) => success ? Math.floor(total / 2) : total),
    rollSaveForCreature: vi.fn(),
    applyDamageToTarget: vi.fn(),
    clearReTriggeredSequence: vi.fn(),
}));

// Path corrected (the old '../../combat/auras/…' shape resolved nowhere, so the
// mock was DORMANT and the lane ran the real gate over the mocked store).
vi.mock('../../../services/combat/auras/bardicInspirationState.js', () => ({
    hasBardicInspirationOffense: vi.fn(() => false),
    getBardicInspirationDieSize: vi.fn(() => 0),
    getBardicInspirationDieSizeFromClass: vi.fn(() => 0),
}));

vi.mock('../../rules/spells/empoweredSpellService.js', () => ({
    hasEmpoweredSpell: vi.fn(() => false),
}));

vi.mock('../../rules/spells/metamagicRules.js', () => ({
    getChaModifier: vi.fn(() => 0),
}));

import { getRuntimeValue } from '../../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../../services/encounters/combatData.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { hasBardicInspirationOffense } from '../../../services/combat/auras/bardicInspirationState.js';
import { createLogDamageAndShow } from '../useLoggedDiceRollDamage.js';

describe('handlePlainDamage — popup payload bytes', () => {
    const roster = {
        creatures: [
            { name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 },
            { name: 'Orc', type: 'npc', ac: 14, currentHp: 15, maxHp: 15 },
            { name: 'Alistair', type: 'player', ac: 17, currentHp: 27, maxHp: 30 },
        ],
    };
    const deps = {
        characterName: 'TestFighter',
        campaignName: 'test-campaign',
        characters: [
            {
                name: 'TestFighter',
                computedStats: {
                    armorClass: 16,
                    characterAdvancement: [{ name: 'Sentinel' }],
                },
            },
            { name: 'Goblin', computedStats: { armorClass: 12 } },
        ],
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
        pendingSaves: {},
    };

    beforeEach(() => {
        // Campaign-scoped reads answer empty; creature-scoped runtime values default null
        // (explicit consumer-exact defaults): no te reductions, feats unused, lastAttack absent.
        getRuntimeValue.mockReset().mockImplementation((key) => (key === 'campaign' ? [] : null));
        applyDamageToTarget.mockReset().mockReturnValue({ finalDamage: 8, newHp: 5, damageReduced: false });
        loadCombatSummary.mockReset().mockResolvedValue(roster);
        deps.logEntry.mockClear();
        deps.setPopupHtml.mockClear();
    });

    const longsword = (context = {}) => ({
        name: 'Longsword', formula: '1d8+3', total: 8, rolls: [5, 3], modifier: 3,
        context: { targetName: 'Goblin', damageType: 'slashing', ...context },
    });

    // Fold updater-style writes onto the primary popup (the twin handler writes via an
    // updater — no index digging).
    const finalPopup = () => deps.setPopupHtml.mock.calls.reduce((acc, [arg]) => (typeof arg === 'function' ? arg(acc) : arg), {});
    const run = async (roll) => {
        await createLogDamageAndShow(deps)(roll);
        return finalPopup();
    };

    // Census of every byte buildPlainPopupData + attachPopupHpFallbacks +
    // applyPopupApplyResult + attachPopupFeatureFlags leave on a plain hit, written once.
    // Unique against the sibling lane's field-by-field defaults test: the exact key set
    // pins the authored-default bytes the sibling never asserts (bonus 0, ray/weakening/
    // resistance 0/null, empoweredSpellChaMod 0, dieSize null) AND the absence of dead
    // payload keys. applyMinDamageAdjustment is the identity seam owned by .ma1400/.ma1402,
    // so adjustedTotal stays == total and elementalAdeptBonus is 0 as-authored.
    it('writes the FULL plain popup byte-exactly, once', async () => {
        await run(longsword());

        expect(deps.setPopupHtml).toHaveBeenCalledTimes(1);
        expect(deps.setPopupHtml.mock.calls[0][0]).toEqual({
            type: 'damage',
            name: 'Longsword',
            formula: '1d8+3',
            rolls: [5, 3],
            bonus: 0,
            modifier: 3,
            damageType: 'slashing',
            targetName: 'Goblin',
            total: 8,
            adjustedTotal: 8,
            elementalAdeptBonus: 0,
            isCrit: false,
            gwfApplied: false,
            gwfOriginalRolls: null,
            gwfDisplayRolls: [5, 3],
            tavernBrawlerRerolls: null,
            rayOfEnfeebleReduction: 0,
            rayOfEnfeebleRoll: null,
            weakeningBreathReduction: 0,
            weakeningBreathRoll: null,
            resistanceReduction: 0,
            resistanceRoll: null,
            targetCurrentHp: 5,
            targetMaxHp: 13,
            damageApplied: true,
            finalDamage: 8,
            damageReduced: false,
            bardicInspirationOffense: false,
            bardicInspirationOffenseDieSize: null,
            empoweredSpell: false,
            empoweredSpellChaMod: 0,
            spellName: '',
            piercerPuncture: false,
            weaponType: 'melee',
            savageAttacker: false,
        });
    });

    // ARG-SHAPE caller pin (bug-bi-offense-modal-rider-gate-arg-shape), DAMAGE-lane call
    // site: with no pre-baked offense byte, resolveBardicInspirationFlags must consult the
    // offense gate with the FULL playerStats object. The deleted modal rider passed the
    // name STRING instead — the gate read .name off it, every runtime lookup missed, and
    // the whole offer lane died silently while its own mocked-gate tests stayed green.
    // The identical pin for the ATTACK-lane caller lives in
    // useLoggedDiceRollAttack.misc-effects.test.js; a string-arg regression at either
    // call site must fail its own pin, so this one stays.
    it('consults the BI offense gate with the full playerStats object, never the name string', async () => {
        const playerStats = { name: 'TestFighter', class: { name: 'Fighter' } };
        await run(longsword({ playerStats }));
        expect(hasBardicInspirationOffense).toHaveBeenCalledWith(playerStats, 'test-campaign');
    });

    // PRIMARY-payload intercept row (the old applyResult table's keep). applyPopupApplyResult
    // overwrites finalDamage with damageDealt on intercept but keeps applyResult's hp bytes —
    // .secondaryDamage :383 pins the intercept shape via the SECONDARY context and the sibling
    // popup-data lane pins interceptedFeature+finalDamage only; the targetCurrentHp/hp bytes
    // are asserted nowhere else, so this row is the superset.
    it('intercepted hit rewrites FINAL damage to damageDealt and keeps the applyResult hp bytes', async () => {
        applyDamageToTarget.mockReturnValue({ finalDamage: 5, newHp: 8, damageReduced: false, intercepted: true, interceptedFeature: 'Shield Boy', damageDealt: 3, oldHp: 11 });

        expect(await run(longsword())).toMatchObject({
            interceptedFeature: 'Shield Boy',
            finalDamage: 3,
            targetCurrentHp: 8,
            damageApplied: true,
        });
    });

    // FIXED (#941): the two secondary handlers no longer SHARE the twinTarget* namespace. The
    // twin handler's popup write owns twinTarget* bytes; the multi handler publishes NOTHING
    // into popup (renderer Venn: no consumer honors any multi-target second-target key, so it
    // stops clobbering twin bytes and invents no keys). .multiTarget #941 owns the fan-out
    // ORDER and the characters-threading arms and defers these payload bytes here; each row
    // kills a distinct mutant (npc maxHp from the roster / player maxHp from runtime hitPoints
    // / the ??-0 collapse / multi-alone zero bytes).
    const secondaryPopupBytes = [
        {
            label: 'twin npc copies secondary apply bytes with maxHp from the roster',
            rosterCreature: { name: 'Orc', type: 'npc', ac: 14, currentHp: 15, maxHp: 15 },
            context: { metamagicTwinTarget: 'Orc' },
            secondary: { finalDamage: 5, newHp: 10, damageReduced: false },
            runtime: {},
            bytes: { twinTargetName: 'Orc', twinFinalDamage: 5, twinTargetCurrentHp: 10, twinTargetMaxHp: 15 },
        },
        {
            label: 'twin player maxHp byte comes from runtime hitPoints, not the roster',
            rosterCreature: { name: 'Alistair', type: 'player', ac: 17, currentHp: 27, maxHp: 30 },
            context: { metamagicTwinTarget: 'Alistair' },
            secondary: { finalDamage: 4, newHp: 26, damageReduced: false },
            runtime: { hitPoints: 22 },
            bytes: { twinTargetName: 'Alistair', twinFinalDamage: 4, twinTargetCurrentHp: 26, twinTargetMaxHp: 22 },
        },
        {
            label: 'twin player with no runtime hitPoints collapses maxHp byte to 0 (?? 0)',
            rosterCreature: { name: 'Alistair', type: 'player', ac: 17, currentHp: 27, maxHp: 30 },
            context: { metamagicTwinTarget: 'Alistair' },
            secondary: { finalDamage: 4, newHp: 26, damageReduced: false },
            runtime: { hitPoints: null },
            bytes: { twinTargetName: 'Alistair', twinTargetMaxHp: 0 },
        },
        {
            label: 'multi publishes NO popup bytes — twinTarget* stay absent, no keys invented (#941 flip of the as-authored clobber pin)',
            rosterCreature: { name: 'Orc', type: 'npc', ac: 14, currentHp: 15, maxHp: 15 },
            context: { multiTarget: 'Orc' },
            secondary: { finalDamage: 6, newHp: 8, damageReduced: false },
            runtime: {},
            bytes: {},
            absent: ['twinTargetName', 'twinFinalDamage', 'twinTargetCurrentHp', 'twinTargetMaxHp'],
        },
    ];

    it.each(secondaryPopupBytes)('secondary (twin/multi) popup bytes — $label', async ({ rosterCreature, context, secondary, runtime, bytes, absent }) => {
        loadCombatSummary.mockResolvedValue({
            creatures: [roster.creatures[0], rosterCreature],
        });
        applyDamageToTarget.mockImplementation((_summary, targetName) =>
            targetName === 'Goblin'
                ? { finalDamage: 8, newHp: 5, damageReduced: false }
                : secondary);
        getRuntimeValue.mockImplementation((key, prop) => {
            if (key === 'campaign') return [];
            return prop in runtime ? runtime[prop] : null;
        });

        const popup = await run(longsword(context));
        expect(popup).toMatchObject(bytes);
        for (const key of absent || []) {
            expect(popup).not.toHaveProperty(key);
        }
        expect(popup.targetName).toBe('Goblin');
        expect(popup.finalDamage).toBe(8);
    });
});
