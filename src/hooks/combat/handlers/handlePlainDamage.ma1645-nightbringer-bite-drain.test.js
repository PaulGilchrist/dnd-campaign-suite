// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// MA-1645: Vampire Nightbringer "Bite" attack-lane (handlePlainDamage) drain +
// regain CONSUMER lane. Ownership map — do NOT re-litigate here: row bytes,
// parseHitHpMaxReduce/parseHitAttackerRecover grammar and
// buildHitConditionClause threading → MonsterCardHelpers.ma1645-...test.js;
// the drain core, ledger accumulation, PC-victim shape, death clamp, registry
// copy and clauseless-row zero state → the MA-1489 suite (+
// handlePlainDamage.hitClause.test.js for the clauseless null) and
// hpMaxReduceService; the SAVE-lane regain twin (full/half/zero/refused faces)
// → saveProcessing.ma1639-vampire-bite-recover.test.js. This file locks only
// what the MA-1645 attack lane owns:
// (1) equal_to:"secondary" scope — drain AND regain consume
//     secondaryFinalDamage (NECROTIC), NEVER applyResult.finalDamage (PRIMARY
//     Piercing — the bug-file honesty flag: the plain byte-twin drains the
//     WRONG pool); a zero secondary NEVER falls back to the primary (disk
//     wording is canonical);
// (2) hit_attacker_recover heals the ATTACKER the SAME RAW amount via the
//     canonical applyHealingToTarget choke point (real service, fake cs —
//     MA-1639 applySaveAttackerRecoverLeg mirror): cs currentHp + storage.set
//     + recover log, full amount (disk RAW "equal to that amount", NOT half);
// (3) byte-inertia — the Specter equal_to:"damage" twin drains finalDamage
//     and heals NOBODY (attacker present in cs): the regain rider arms ONLY
//     on its structured hit_attacker_recover key;
// (4) the refused lane — an unresolvable attacker HP pool pays the honest
//     hit_attacker_recover_refused advisory: no success log, no crash
//     (result.actualHeal is never read on null), drain leg unaffected.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionDoubled: vi.fn(),
    parseConstant: vi.fn(),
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
    setRuntimeObject: vi.fn(() => Promise.resolve()),
    getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
    getCombatSummary: vi.fn(),
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(),
    playerIsImmuneToCondition: vi.fn(),
    hasGreatWeaponFighting: vi.fn(),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
}));

vi.mock('../../../services/rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
    clearReTriggeredSequence: vi.fn(),
}));

vi.mock('../../../services/npcs/monsterUtils.js', () => ({
    getMonsterData: vi.fn(),
}));

vi.mock('../../../services/ui/storage.js', () => ({
    default: { set: vi.fn() },
}));

vi.mock('../../../services/combat/conditions/targetEffectDefinitions.js', async (importActual) => ({
    ...(await importActual()),
    registerTargetEffect: vi.fn(),
}));

vi.mock('../../../services/rules/effects/expirationQueue.js', () => ({
    addExpiration: vi.fn(),
}));

import { rollExpression } from '../../../services/dice/diceRoller.js';
import { getRuntimeValue } from '../../runtime/useRuntimeState.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { registerTargetEffect } from '../../../services/combat/conditions/targetEffectDefinitions.js';
import { addExpiration } from '../../../services/rules/effects/expirationQueue.js';
import storage from '../../../services/ui/storage.js';
import { createPlainDamageHandler } from './handlePlainDamage.js';
import { buildHitConditionClause } from '../../../components/encounter/MonsterCardHelpers.js';
import monsters from '../../../../public/data/monsters.json';

const NIGHTBRINGER_BITE = monsters.find(m => m.index === 'vampire-nightbringer').actions[1];
const SPECTER_DRAIN = monsters.find(m => m.index === 'specter').actions[0];

const ATTACKER = 'Vampire Nightbringer 1';
const VICTIM = 'Bandit 1';

describe('MA-1645 Nightbringer Bite attack-lane drain + regain', () => {
    const deps = {
        characterName: ATTACKER,
        campaignName: 'test-campaign',
        characters: [{ name: VICTIM, computedStats: { armorClass: 12 } }],
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
    };

    function freshCs() {
        return {
            round: 1,
            creatures: [
                { name: ATTACKER, type: 'npc', size: 'Medium', ac: 16, currentHp: 100, maxHp: 142 },
                { name: VICTIM, type: 'npc', size: 'Medium', ac: 12, currentHp: 999, maxHp: 999, resistances: [] },
            ],
        };
    }

    async function resolveHit({ cs = freshCs(), primary = 6, secondary = 9, clause = buildHitConditionClause(NIGHTBRINGER_BITE), includeSecondary = true, primaryFinal = null } = {}) {
        // Secondary leg rolls through resolveSecondaryRoll → rollExpression(secondaryFormula); drive its total per-test.
        rollExpression.mockImplementation((formula) => (formula === '3d6' ? { rolls: [secondary], total: secondary } : null));
        applyDamageToTarget.mockImplementation(async (_cs, _name, dmg) => {
            const finalDamage = primaryFinal != null && dmg === primary ? primaryFinal : dmg;
            return { finalDamage, newHp: 999 - finalDamage, damageReduced: false };
        });
        await createPlainDamageHandler(deps)({
            name: 'Bite', formula: '1d6 + 4', total: 6, rolls: [2], modifier: 4,
            adjustedTotal: primary, combatSummary: cs,
            context: {
                targetName: VICTIM, damageType: 'Piercing', attackerName: ATTACKER, hitClause: clause,
                ...(includeSecondary ? { autoDamageSecondaryFormula: '3d6', autoDamageSecondaryName: 'Bite', autoDamageSecondaryDamageType: 'Necrotic' } : {}),
            },
        });
        return {
            victim: cs.creatures.find(c => c.name === VICTIM),
            attacker: cs.creatures.find(c => c.name === ATTACKER),
        };
    }

    const logs = () => deps.logEntry.mock.calls.map(c => c[0]);
    const recoverLogs = () => logs().filter(e => e.automationType === 'hit_attacker_recover');

    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockReturnValue(null);
    });

    it('HIT: victim maxHp drops by secondaryFinalDamage (NOT finalDamage), te ledger + drain log + attacker regain via canonical heal', async () => {
        const { victim, attacker } = await resolveHit({ primary: 6, secondary: 9 });

        expect(victim.maxHp).toBe(990);
        expect(victim.currentHp).toBe(990);
        expect(registerTargetEffect).toHaveBeenCalledWith(
            'test-campaign',
            VICTIM,
            'hp_max_reduce',
            ATTACKER,
            { baseMax: 999, reduced: 9, max: 990, duration: 'until_cured' },
        );
        expect(addExpiration).not.toHaveBeenCalled();
        const grant = logs().find(e => e.type === 'condition' && e.action === 'applied' && e.condition === 'Max HP Reduced');
        expect(grant.reason).toBe('Bite — max HP 999 → 990 (−9, equal to damage taken)');

        // Attacker regain: full RAW amount through applyHealingToTarget (cs + storage.set).
        expect(attacker.currentHp).toBe(109);
        expect(storage.set).toHaveBeenCalledWith('combatSummary', expect.objectContaining({ round: 1 }), 'test-campaign');
        const recover = recoverLogs()[0];
        expect(recover.characterName).toBe(ATTACKER);
        expect(recover.description).toContain('regains 9 Hit Points');
        expect(recover.description).toContain('100 → 109');
    });

    it('BYTE-INERTIA: Specter equal_to:"damage" twin drains finalDamage and heals NOBODY — the regain rider arms ONLY on its structured key', async () => {
        // Attacker PRESENT in cs (unlike the MA-1489/MA-1728 fixtures): a
        // damage-scope row must still heal no one — the regain rider's clause
        // key is parser-pinned absent in the companion suite; this is the
        // dispatch-side pin (a cross-armed rider would heal the 100 → 106).
        const { victim, attacker } = await resolveHit({ clause: buildHitConditionClause(SPECTER_DRAIN), includeSecondary: false });

        expect(victim.maxHp).toBe(993); // finalDamage 6 consumed — the absent secondary pool (0) never leaks in
        expect(attacker.currentHp).toBe(100);
        expect(recoverLogs()).toHaveLength(0);
    });

    it('SECONDARY ZERO: a zero necrotic pool pays zero drain + zero regain and NEVER falls back to the primary — both logged honestly', async () => {
        const { victim, attacker } = await resolveHit({ secondary: 0 });

        expect(victim.maxHp).toBe(999); // no primary-6 fallback
        expect(attacker.currentHp).toBe(100);
        expect(logs().some(e => e.automationType === 'hp_max_reduce' && /reduced by 0/.test(e.description))).toBe(true);
        expect(recoverLogs().some(e => /regains 0 Hit Points/.test(e.description))).toBe(true);
    });

    it('REFUSED: attacker HP unresolvable in cs → hit_attacker_recover_refused advisory instead of the heal, no crash, drain leg unaffected', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const cs = freshCs();
            cs.creatures = cs.creatures.filter(c => c.name !== ATTACKER);

            await resolveHit({ cs });

            // The canonical choke point was still attempted (the real
            // applyHealingToTarget → modifyHitPoints returns null for an
            // absent creature) ...and the null result swaps the face log for
            // the advisory — result.actualHeal is never read on null.
            expect(recoverLogs()).toHaveLength(0);
            const refused = logs().filter(e => e.automationType === 'hit_attacker_recover_refused');
            expect(refused).toHaveLength(1);
            expect(refused[0].description).toMatch(/drained 9 Hit Points/); // the refused face ALSO consumes the secondary pool
            expect(refused[0].description).toMatch(/advisory only/);
            expect(errSpy).toHaveBeenCalled();
            // The drain leg is unaffected by the refused regain.
            expect(cs.creatures.find(c => c.name === VICTIM).maxHp).toBe(990);
        } finally {
            errSpy.mockRestore();
        }
    });
});