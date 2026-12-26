// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Wrapper-lane lastAttack seam for createLogDamageAndShow — only the stamping
// paths not owned elsewhere. Plain-damage store/merge and the skip guards
// (rolls/damageType absent) are authority in handlers/handlePlainDamage.test.js
// (same wrapper entry point); sanctuary prompt mechanics live in
// useLoggedDiceRollDamage.sanctuary.test.js; the shield-immunity popup
// contract lives in useLoggedDiceRollDamage.shield-immunity.test.js.
// Kept here: the auto-miss stamp AND its 'auto-miss-damage' log row
// (handleAutoMiss, untested elsewhere), early-return paths that must NOT
// stamp (sanctuary block, magic missile immunity), and stamping when the
// target is absent from the combat summary.
// fixpass#1114 (S9 F1): the handleAutoMiss potent-cantrip BOOK EDITION gate
// legs are pinned here too (the handler-seam pins for the gate — see the
// S9 F1 describe at the bottom of this file).
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../services/encounters/combatData.js';
import { isMagicMissileImmune, hasPotentCantrip } from './loggedDiceRollUtils.js';
import { applyDamageToTarget } from '../../services/rules/combat/applyDamage.js';
import { createLogDamageAndShow } from './useLoggedDiceRollDamage.js';

// Minimal mocks — only what the main function and its direct handler chain need.
vi.mock('../../services/rules/features/viciousMockeryService.js', () => ({
    triggerViciousMockeryForGeneric: vi.fn(() => Promise.resolve()),
}));
vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
    deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(),
    hasGreatWeaponFighting: vi.fn(() => false),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
}));

vi.mock('../../services/rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('./loggedDiceRollUtils.js', () => ({
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    getParryAcBonus: vi.fn(() => 0),
    isMagicMissileImmune: vi.fn(),
    hasPotentCantrip: vi.fn(() => false),
    hasSoulstitchProtection: vi.fn(() => false),
    applyMinDamageAdjustment: vi.fn((d) => d),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

// All other dependencies are mocked with no-op functions so imports resolve.
vi.mock('../../services/dice/diceRoller.js', () => ({
    formatDamageFormula: vi.fn((f) => f),
    // fixpass#1114 (S9 F1): the handleAutoMiss potent leg rolls the formula
    // (handlePotentCantripHalfDamage) — the 2024-arm pin needs it.
    rollExpression: vi.fn(() => ({ total: 10, rolls: [5, 5], modifier: 0 })),
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: { getName: vi.fn((n) => n || 'Unknown'), guid: vi.fn(() => 'test-guid') },
}));

vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../services/rules/combat/aoeService.js', () => ({
    getAffectedCreatures: vi.fn(),
    processAoeNpcs: vi.fn(),
    sendAoePlayerSaves: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/combat/auras/coronaAuraUtils.js', () => ({
    getCoronaSaveDisadvantage: vi.fn(() => ({ disadvantage: false })),
}));

vi.mock('../../services/combat/auras/elderChampionAuraUtils.js', () => ({
    getElderChampionSaveDisadvantage: vi.fn(() => Promise.resolve({ disadvantage: false })),
}));

vi.mock('../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: vi.fn(),
}));

vi.mock('../../services/combat/auras/bardicInspirationState.js', () => ({
    hasBardicInspirationOffense: vi.fn(),
    getBardicInspirationDieSize: vi.fn(),
    getBardicInspirationDieSizeFromClass: vi.fn(),
}));

vi.mock('../../services/rules/spells/empoweredSpellService.js', () => ({
    hasEmpoweredSpell: vi.fn(),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
    getChaModifier: vi.fn(),
}));

vi.mock('../../services/automation/handlers/buffs/holyAuraHandler.js', () => ({
    getHolyAuraTargets: vi.fn(() => []),
}));

vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(() => ({
        restoreBalance: false,
        autoRerollForSaves: false,
        autoRerollBonus: null,
        autoRerollCondition: null,
        saveAdvantageCount: 0,
        saveAdvantageAbilities: [],
    })),
}));

vi.mock('../../services/combat/auras/pendingSaveRegistry.js', () => ({
    registerPendingSavePrompt: vi.fn(),
}));

vi.mock('../../hooks/useAllySelection.js', () => ({
    getAllyList: vi.fn(),
}));

vi.mock('./handlers/handleOverchannelSelfDamage.js', () => ({
    handleOverchannelSelfDamage: vi.fn(),
}));

describe('useLoggedDiceRollDamage — lastAttack persistence (wrapper lane)', () => {
    const deps = {
        characterName: 'TestFighter',
        campaignName: 'test-campaign',
        characters: [{ name: 'Goblin', computedStats: { armorClass: 12 } }],
        charactersRef: { current: [] },
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
        pendingSaves: {},
    };

    const FROZEN_NOW = 1731600000000;

    const fireBolt = (context) => ({
        name: 'Fire Bolt', formula: '1d10', total: 5, rolls: [5], modifier: 0, context,
    });
    const lastAttackWrites = () =>
        setRuntimeValue.mock.calls.filter((call) => call[0] === 'campaign' && call[1] === 'lastAttack');

    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);

        // Plain-damage defaults; individual tests opt into their seam.
        getRuntimeValue.mockImplementation(() => null);
        isMagicMissileImmune.mockReturnValue(false);
        applyDamageToTarget.mockReturnValue({ finalDamage: 8, newHp: 5, damageReduced: false });
        loadCombatSummary.mockResolvedValue({
            creatures: [{ name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 }],
        });
    });

    // -----------------------------------------------------------------------
    // handleAutoMiss stamps lastAttack so counterspell/riposte lanes can
    // see the miss — the only coverage of that stamp anywhere.
    // -----------------------------------------------------------------------
    it('auto-miss stamps lastAttack with the full production auto-miss shape', async () => {
        await createLogDamageAndShow(deps)(fireBolt({
            attackerName: 'TestFighter',
            targetName: 'Goblin',
            damageType: 'fire',
            isAutoMiss: true,
        }));

        // Full-shape census of the stamped record (toEqual ignores the
        // undefined rangeReason passthrough), frozen timestamp.
        expect(lastAttackWrites()).toEqual([
            ['campaign', 'lastAttack', {
                attackerName: 'TestFighter',
                targetName: 'Goblin',
                rollType: 'auto-miss',
                damageFormula: '1d10',
                damageName: 'Fire Bolt',
                damageType: 'fire',
                rawDamage: 0,
                primaryDamage: 0,
                primaryDamageType: 'fire',
                actualDamage: 0,
                damageApplied: false,
                statusEffects: null,
                affectedTargets: ['Goblin'],
                timestamp: FROZEN_NOW,
            }, 'test-campaign'],
        ]);
        // The miss is logged against the right target — the only coverage of
        // the 'auto-miss-damage' roll row anywhere.
        expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({
            rollType: 'auto-miss-damage',
            name: 'Fire Bolt',
            targetName: 'Goblin',
            damageType: 'fire',
        }));
        // The auto-miss return short-circuits the wrapper — no plain-damage
        // re-stamp downstream.
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    });

    // -----------------------------------------------------------------------
    // Wrapper returns before any handler runs when sanctuary blocks the
    // attack — nothing may stamp lastAttack. (Prompt mechanics are owned
    // by useLoggedDiceRollDamage.sanctuary.test.js.)
    // -----------------------------------------------------------------------
    it('sanctuary block returns early without writing lastAttack', async () => {
        getRuntimeValue.mockImplementation((key, subKey) => {
            if (key === 'campaign' && subKey === 'targetEffects') {
                return [{ effect: 'sanctuary', target: 'Goblin', source: 'Healer', saveDc: 13 }];
            }
            return key === 'campaign' ? {} : null;
        });

        const promise = createLogDamageAndShow(deps)(fireBolt({
            targetName: 'Goblin',
            damageType: 'fire',
            saveDc: 13,
            saveType: 'WIS',
        }));

        // The save-result listener registers synchronously inside
        // handleSanctuarySave and utils.guid is mocked to 'test-guid',
        // so the failed save can be dispatched immediately — no polling.
        window.dispatchEvent(new CustomEvent('save-result', {
            detail: { promptId: 'test-guid', success: false, roll: 8, bonus: 0, rawRolls: [8] },
        }));
        await promise;

        // Sentinel: the block took effect (automation_info popup), yet nothing stamped.
        expect(deps.setPopupHtml).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'automation_info', name: 'Sanctuary' })
        );
        expect(lastAttackWrites()).toHaveLength(0);
    });

    // -----------------------------------------------------------------------
    // Magic-missile immunity short-circuits the wrapper before handlers —
    // popup/log contract is owned by shield-immunity lane; here only the
    // no-stamp guarantee.
    // -----------------------------------------------------------------------
    it('magic missile immunity short-circuits without writing lastAttack', async () => {
        isMagicMissileImmune.mockReturnValue(true);

        await createLogDamageAndShow(deps)({
            name: 'Magic Missile', formula: '1d4+1', total: 5, rolls: [4, 1], modifier: 0, context: {
                attackerName: 'TestFighter',
                targetName: 'Goblin',
                damageType: 'force',
            },
        });

        // Sentinel that the immunity branch actually ran (log row is written):
        expect(deps.logEntry).toHaveBeenCalledWith(
            expect.objectContaining({ note: 'Shield: Immune to Magic Missile' })
        );
        // ... yet the short-circuit means no damage application and no stamp.
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(lastAttackWrites()).toHaveLength(0);
    });

    // -----------------------------------------------------------------------
    // A target missing from the combat summary must not block the stamp —
    // downstream lanes (executeManeuver, spellThief) key on this record.
    // -----------------------------------------------------------------------
    it('stamps lastAttack even when the target is not in combat summary', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        loadCombatSummary.mockResolvedValue({
            creatures: [{ name: 'OtherCreature', type: 'npc', currentHp: 10, maxHp: 10 }],
        });

        await createLogDamageAndShow(deps)(fireBolt({
            attackerName: 'TestFighter',
            targetName: 'NonExistent',
            damageType: 'fire',
            attackName: 'Fire Bolt',
        }));

        // The write survives the missing roster entry: targetName/attackName
        // come from context, the raw roll rides rawDamage/primaryDamage, and
        // affectedTargets falls back to [] because there is no resolved target
        // to name. fixpass#646 (??-face sweep, #613 honest-null contract):
        // with NO apply ran (target absent), the applied fields are honest —
        // actualDamage 0 + damageApplied false (the engine-processed
        // predicate), never the old `?? adjustedTotal` raw claim with
        // `damageApplied: true` hardcoded (the gated backlog :356 pin this
        // test carried — "damageApplied:true even when ... no apply ran").
        expect(lastAttackWrites()).toEqual([
            ['campaign', 'lastAttack', {
                attackerName: 'TestFighter',
                targetName: 'NonExistent',
                attackName: 'Fire Bolt',
                rolls: [5],
                rawDamage: 5,
                primaryDamage: 5,
                primaryDamageType: 'fire',
                damageTypes: ['fire'],
                actualDamage: 0,
                damageApplied: false,
                statusEffects: null,
                affectedTargets: [],
            }, 'test-campaign'],
        ]);
        errSpy.mockRestore();
    });

    // -----------------------------------------------------------------------
    // fixpass#1114 (S9 F1) — handleAutoMiss BOOK EDITION gate: the
    // attack-roll-miss half is a 2024 ADDITION (2014 PHB Evoker lv6 grants
    // the SAVE-success half only; the save face lives in the edition-blind
    // handleNpcSaveDamage lane). Handler-seam pins for the gate (the edition
    // legs of the run2#1778 handler-lane gap): a 2014 holder falls through
    // to the plain auto-miss path; a 2024 holder takes the potent half.
    // -----------------------------------------------------------------------
    describe('handleAutoMiss — S9 F1 BOOK edition gate (miss half is 2024-only)', () => {
        const potentContext = (rules) => ({
            attackerName: 'TestFighter',
            targetName: 'Goblin',
            damageType: 'fire',
            isAutoMiss: true,
            isCantrip: true,
            playerStats: { rules, automation: { passives: [{ type: 'potent_cantrip' }] } },
        });

        it('a 2014 (rules 5e) holder falls through to the plain auto-miss path — no miss half', async () => {
            hasPotentCantrip.mockReturnValueOnce(true);
            await createLogDamageAndShow(deps)(fireBolt(potentContext('5e')));

            expect(deps.logEntry.mock.calls.some((call) => call[0].rollType === 'cantrip-miss-half-damage')).toBe(false);
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            // The plain auto-miss path stamps lastAttack — the gate refused the
            // potent benefit, so the handler continued to the stamp.
            expect(lastAttackWrites()).toHaveLength(1);
        });

        it('a 2024 holder takes the potent miss half and skips the lastAttack stamp', async () => {
            hasPotentCantrip.mockReturnValueOnce(true);
            await createLogDamageAndShow(deps)(fireBolt(potentContext('2024')));

            const missLogs = deps.logEntry.mock.calls.filter((call) => call[0].rollType === 'cantrip-miss-half-damage');
            expect(missLogs).toHaveLength(1);
            expect(missLogs[0][0]).toEqual(expect.objectContaining({
                name: 'Fire Bolt',
                total: 5, // floor(10 / 2) — half of the rolled '1d10'
                isPotentCantrip: true,
            }));
            expect(applyDamageToTarget).toHaveBeenCalledWith(
                { creatures: [{ name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 }] },
                'Goblin',
                5,
                ['fire'],
                expect.objectContaining({ attackerName: 'TestFighter' }),
            );
            // The potent leg returns true → handleAutoMiss short-circuits before
            // the lastAttack stamp.
            expect(lastAttackWrites()).toHaveLength(0);
        });
    });
});
