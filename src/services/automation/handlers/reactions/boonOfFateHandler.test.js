// @maintained-by-ai 2026-12-11
// Unit contract for the Boon of Fate handler (registered in automation/index.js
// as modify_d20_roll; applyBoonFateChoice consumed by BoonFateModal.jsx, which
// mocks this handler in its own lane). Pins the handle early-exit popup branches
// (used flag, missing lastAttack, missing attacker, out of range, roll failed)
// with no-side-effect guards, the boonFateChoice modal payload composition, and
// roll-type/event-label classification. applyBoonFateChoice pins the
// boonOfFateUsed latch PAIRED WITH THE COMMIT (via applyD20Modifier's onSpent —
// the fixpass#24 committed contract) and DELEGATION to
// reactionBonus.applyD20Modifier — modifier/log/description internals are
// canonical in reactionBonusHandler.test.js; rest resets of the latch flag live
// in restRules-*.test.js.
// @maintained-by-ai 2026-12-15 — fixpass⚠#40 (fixpass#24 spend-without-effect
// sibling): the old pin ("latches boonOfFateUsed BEFORE delegating") flipped —
// the pre-written latch burned the feature on applyD20Modifier's uncommitted
// refusal face. applyD20Modifier is now a spy over the REAL function (dep mocks
// mirror reactionBonusHandler.test.js's census): the delegation tests keep the
// stub, and the pairing lane runs the REAL modifier — committed face (attack +
// combat context): latch written exactly once on commit; refusal face (null
// combat context): latch NOT written, zero writes, zero log rows, honest popup.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle, applyBoonFateChoice } from './boonOfFateHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as reactionBonus from './reactionBonusHandler.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js');
vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue({}),
}));
vi.mock('../../../dice/diceRoller.js');
vi.mock('../../../rules/combat/rangeCheck.js');
// Dep mocks for the REAL reactionBonusHandler module (census mirrors
// reactionBonusHandler.test.js) so the pairing lane can run the real
// applyD20Modifier. index.js / zoneDurationClock / infoPopup / refusalLog /
// attackWeaponUtils stay REAL, per the sibling lane's idiom.
vi.mock('../../../rules/effects/expirations.js', () => ({ addExpiration: vi.fn() }));
vi.mock('../../../../../hooks/combat/useMetamagic.js', () => ({
    spendSorceryPoints: vi.fn(),
    getCurrentSorceryPoints: vi.fn(),
}));
vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));
vi.mock('../../../../services/character/classFeatures.js', () => ({ getClassFeatures: vi.fn() }));
vi.mock('../../common/damageRollback.js', () => ({ findAttackRollAgainstTarget: vi.fn() }));
vi.mock('../../common/buffToggle.js', () => ({ toggleBuff: vi.fn() }));
vi.mock('../../../rules/combat/applyDamage.js', () => ({ applyDamageToTarget: vi.fn() }));
vi.mock('../../../rules/combat/applyHealing.js', () => ({ applyHealingToTarget: vi.fn() }));
// Spy over the REAL applyD20Modifier: the delegation tests stub it per-test;
// the pairing lane installs the captured real function. The old wholesale mock
// hid the real refusal face from this file (fixpass⚠#40).
const rbMock = vi.hoisted(() => ({ realApplyD20Modifier: null }));
vi.mock('./reactionBonusHandler.js', async (importOriginal) => {
    const actual = await importOriginal();
    rbMock.realApplyD20Modifier = actual.applyD20Modifier;
    return { ...actual, applyD20Modifier: vi.fn() };
});

const PLAYER_NAME = 'TestFighter';
const CAMPAIGN = 'TestCampaign';

const ACTION = {
    name: 'Improve Fate',
    automation: { type: 'modify_d20_roll', modifier: '2d4', range: '60 ft', canBeBonusOrPenalty: true, recharge: 'initiative_or_short_or_long_rest', casting_time: '1 reaction' },
};

const PLAYER_STATS = { name: PLAYER_NAME, level: 20, class: { name: 'Fighter' } };

const LAST_ATTACK = {
    d20: 8,
    bonus: 5,
    targetAc: 15,
    hit: false,
    attackerName: 'Goblin',
    targetName: 'Player',
    rollType: 'attack',
    saveDc: undefined,
    saveResult: undefined,
};

// Strict exact-key table: only the two read sites the handler is allowed to use.
// Owner-scoped so a refactor that moves a read off its expected key breaks here.
function mockRuntime(store) {
    runtimeState.getRuntimeValue.mockImplementation((characterKey, key) => store[`${characterKey}|${key}`]);
}

function defaultRuntime(overrides = {}) {
    mockRuntime({
        [`${PLAYER_NAME}|boonOfFateUsed`]: false,
        'campaign|lastAttack': LAST_ATTACK,
        ...overrides,
    });
}

describe('boonOfFateHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        diceRoller.rollExpression.mockReturnValue({ total: 6 });
        rangeCheck.isWithinRange.mockResolvedValue(true);
        defaultRuntime();
    });

    it('returns used popup and rolls nothing when the boon flag is already set', async () => {
        defaultRuntime({ [`${PLAYER_NAME}|boonOfFateUsed`]: true });

        const result = await handle(ACTION, PLAYER_STATS, CAMPAIGN);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Improve Fate');
        expect(result.payload.description).toContain('no uses remaining');
        expect(result.payload.description).toContain('Initiative or Short or Long Rest');
        expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        // W13=G12c promotion (G11-b list): latch-exhausted refusal logs
        // exactly one row via refusalLog (which calls the mocked addEntry).
        const { addEntry } = await import('../../../ui/logService.js');
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'automation',
            automationType: 'improve_fate_refused',
            reason: 'no_uses_remaining',
            characterName: PLAYER_NAME,
            description: 'Improve Fate refused: no uses remaining (recharges on Initiative or a Short or Long Rest). Nothing spent.',
        }));
    });

    it.each([
        { label: 'no recent D20 test exists', lastAttack: null, text: 'No recent D20 test found', reason: 'no_recent_roll', rowDescription: 'Improve Fate refused: no recent D20 test found. This feature can only be used shortly after a creature rolls a d20. Nothing spent.' },
        { label: 'the recent test has no attacker', lastAttack: { d20: 8, bonus: 5, attackerName: null }, text: 'No attacker found', reason: 'no_attacker', rowDescription: 'Improve Fate refused: no attacker found in recent D20 test. Nothing spent.' },
    ])('returns a popup when $label', async ({ lastAttack, text, reason, rowDescription }) => {
        defaultRuntime({ 'campaign|lastAttack': lastAttack });

        const result = await handle(ACTION, PLAYER_STATS, CAMPAIGN);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toContain(text);
        expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        // W13=A (unlogged-refusal family, tail-B): both early-exit refusals now
        // log exactly one '<improve_fate>_refused' row via the file's refusalLog
        // canon (the no-uses + out-of-range legs' idiom) before the popup —
        // 'no_recent_roll' (PP32 mint, record-missing) and 'no_attacker' (PP33
        // mint, the record-exists gate above isolates the missing field).
        // Unfrozen clock ⇒ count + objectContaining, no timestamp (this
        // file's idiom — the out-of-range twin above).
        const { addEntry } = await import('../../../ui/logService.js');
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'automation',
            automationType: 'improve_fate_refused',
            reason,
            characterName: PLAYER_NAME,
            description: rowDescription,
        }));
    });

    it('returns popup and skips the roll when attacker is out of range', async () => {
        rangeCheck.isWithinRange.mockResolvedValue(false);

        const result = await handle(ACTION, PLAYER_STATS, CAMPAIGN);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toContain('out of range');
        expect(result.payload.description).toContain('Goblin');
        expect(result.payload.description).toContain('60 ft');
        expect(rangeCheck.isWithinRange).toHaveBeenCalledWith(PLAYER_NAME, 'Goblin', 60);
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        // W13=A (unlogged-refusal family): the out-of-range refusal now logs
        // exactly one '<improve_fate>_refused' row via the file's OWN
        // refusalLog canon (the no-uses leg twin) before the popup; reason
        // token 'out_of_range' REUSED (fleet reaction-family range token).
        const { addEntry } = await import('../../../ui/logService.js');
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'automation',
            automationType: 'improve_fate_refused',
            reason: 'out_of_range',
            characterName: PLAYER_NAME,
            description: 'Improve Fate refused: Goblin is out of range (must be within 60 ft). Nothing spent.',
        }));
    });

    it('returns popup when the 2d4 roll fails', async () => {
        diceRoller.rollExpression.mockReturnValue(null);

        const result = await handle(ACTION, PLAYER_STATS, CAMPAIGN);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toContain('Roll failed');
        expect(diceRoller.rollExpression).toHaveBeenCalledWith('2d4');
    });

    it('returns boonFateChoice modal with full payload for a successful attack invocation', async () => {
        const result = await handle(ACTION, PLAYER_STATS, CAMPAIGN);

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('boonFateChoice');
        expect(rangeCheck.isWithinRange).toHaveBeenCalledWith(PLAYER_NAME, 'Goblin', 60);
        expect(diceRoller.rollExpression).toHaveBeenCalledWith('2d4');
        expect(result.payload).toEqual({
            action: ACTION,
            playerStats: PLAYER_STATS,
            campaignName: CAMPAIGN,
            roll2d4: { total: 6 },
            lastAttack: LAST_ATTACK,
            attackerName: 'Goblin',
            eventLabel: 'Attack by Goblin',
            hitStatus: 'Miss',
            saveStatus: null,
            isAttack: true,
            isSave: false,
            isCheck: false,
        });
    });

    it.each([
        {
            label: 'save roll',
            lastAttack: { d20: 10, bonus: 3, saveDc: 14, saveResult: 'failure', saveType: 'constitution', attackerName: 'Dragon', targetName: 'Player', rollType: 'save' },
            eventLabel: 'CONSTITUTION by Dragon',
            isAttack: false,
            isSave: true,
            isCheck: false,
            hitStatus: null,
            saveStatus: 'Failure',
        },
        {
            label: 'attack carrying an embedded save',
            lastAttack: { d20: 10, bonus: 3, targetAc: 15, saveDc: 12, saveResult: 'failure', attackerName: 'Dragon', targetName: 'Player', rollType: 'attack' },
            eventLabel: 'Attack by Dragon',
            isAttack: true,
            isSave: true,
            isCheck: false,
            hitStatus: 'Miss',
            saveStatus: 'Success',
        },
        {
            label: 'named ability check',
            lastAttack: { d20: 10, bonus: 3, checkName: 'Perception', attackerName: 'Dragon', targetName: 'Player', rollType: 'check' },
            eventLabel: 'Perception by Dragon',
            isAttack: false,
            isSave: false,
            isCheck: true,
            hitStatus: null,
            saveStatus: null,
        },
        {
            label: 'skill roll without a checkName',
            lastAttack: { d20: 2, bonus: 1, attackerName: 'Dragon', targetName: 'Player', rollType: 'skill' },
            eventLabel: 'Ability check by Dragon',
            isAttack: false,
            isSave: false,
            isCheck: true,
            hitStatus: null,
            saveStatus: null,
        },
    ])('classifies $label', async ({ lastAttack, eventLabel, isAttack, isSave, isCheck, hitStatus, saveStatus }) => {
        defaultRuntime({ 'campaign|lastAttack': lastAttack });

        const result = await handle(ACTION, PLAYER_STATS, CAMPAIGN);

        expect(result.modalName).toBe('boonFateChoice');
        expect(result.payload.eventLabel).toBe(eventLabel);
        expect(result.payload.isAttack).toBe(isAttack);
        expect(result.payload.isSave).toBe(isSave);
        expect(result.payload.isCheck).toBe(isCheck);
        expect(result.payload.hitStatus).toBe(hitStatus);
        expect(result.payload.saveStatus).toBe(saveStatus);
    });
});

describe('boonOfFateHandler.applyBoonFateChoice', () => {
    const DELEGATED = { type: 'popup', payload: { type: 'automation_info', name: 'Improve Fate' } };

    beforeEach(() => {
        vi.clearAllMocks();
        reactionBonus.applyD20Modifier.mockImplementation(() => DELEGATED);
    });

    it('delegates with exact args and passes the result through', async () => {
        const result = await applyBoonFateChoice({
            action: ACTION,
            playerStats: PLAYER_STATS,
            campaignName: CAMPAIGN,
            roll2d4: { total: 6 },
            lastAttack: LAST_ATTACK,
            mode: 'bonus',
        });

        expect(reactionBonus.applyD20Modifier).toHaveBeenCalledWith({
            action: ACTION,
            playerName: PLAYER_NAME,
            campaignName: CAMPAIGN,
            diceValue: 6,
            lastAttack: LAST_ATTACK,
            mode: 'bonus',
            options: {
                featureName: 'Improve Fate',
                onSpent: expect.any(Function),
            },
        });
        expect(result).toBe(DELEGATED);
    });

    it('normalizes a plain-number roll and an unnamed action before delegating', async () => {
        await applyBoonFateChoice({
            action: { automation: ACTION.automation },
            playerStats: PLAYER_STATS,
            campaignName: CAMPAIGN,
            roll2d4: 4,
            lastAttack: LAST_ATTACK,
            mode: 'penalty',
        });

        expect(reactionBonus.applyD20Modifier).toHaveBeenCalledWith(expect.objectContaining({
            diceValue: 4,
            mode: 'penalty',
            options: expect.objectContaining({ featureName: 'Improve Fate' }),
        }));
    });
});

// fixpass⚠#40: the latch pairing against the REAL applyD20Modifier — the old
// wholesale mock hid the real refusal face. These run the real fixpass#24
// committed contract: onSpent fires ONLY when a commit branch committed.
describe('boonOfFateHandler.applyBoonFateChoice — latch paired with commit (REAL applyD20Modifier)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        reactionBonus.applyD20Modifier.mockImplementation(rbMock.realApplyD20Modifier);
    });

    it('committed face (attack + combat context): latch written exactly once on commit, commit + used row + committed popup pass through', async () => {
        getCombatContext.mockReturnValue({ lastAttack: LAST_ATTACK });

        const result = await applyBoonFateChoice({
            action: ACTION,
            playerStats: PLAYER_STATS,
            campaignName: CAMPAIGN,
            roll2d4: { total: 6 },
            lastAttack: LAST_ATTACK,
            mode: 'bonus',
        });

        // The boonOfFateUsed latch: exactly one write, exact args — fired via
        // onSpent AFTER the commit, never before.
        const latchWrites = runtimeState.setRuntimeValue.mock.calls.filter(call => call[1] === 'boonOfFateUsed');
        expect(latchWrites).toEqual([[PLAYER_NAME, 'boonOfFateUsed', true, CAMPAIGN]]);
        // The commit itself (canonical in reactionBonusHandler.test.js): the
        // shifted lastAttack write rides the same commit.
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack',
            expect.objectContaining({ total: 19, hit: true, bendFateApplied: true, bendFateModifier: 6, bendFateD4: 6, bendFateMode: 'bonus' }),
            CAMPAIGN);
        // The 'used' log row rides the commit (unfrozen clock ⇒ count +
        // objectContaining, no timestamp — this file's idiom).
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'ability_use',
            characterName: PLAYER_NAME,
            abilityName: 'Improve Fate',
            description: "TestFighter used Improve Fate on Goblin. Dice: 6. Applied as bonus. Goblin's roll: d20(8) + 5 = 13 → 19. Outcome: The attack now hits!.",
        }));
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Improve Fate',
                description: 'Target: Goblin<br/>Rolled <b>6</b><br/>Applied as <b>bonus</b>: <b>+6</b><br/><br/>Attack: d20(8) + 5+6 = <strong>19</strong> vs AC 15 → HIT → The attack now hits!',
                automation: ACTION.automation,
            },
        });
    });

    it('refusal face (null combat context — REAL uncommitted branch): latch NOT written, zero writes, zero log rows, honest popup', async () => {
        // The REAL fixpass#24 refusal face: an attack roll with null combat
        // context commits nothing, so applyD20Modifier pops up without calling
        // onSpent. The pre-fix source pre-wrote the latch before delegating,
        // burning the feature on this no-effect refusal (spend-without-effect).
        getCombatContext.mockReturnValue(null);

        const result = await applyBoonFateChoice({
            action: ACTION,
            playerStats: PLAYER_STATS,
            campaignName: CAMPAIGN,
            roll2d4: { total: 6 },
            lastAttack: LAST_ATTACK,
            mode: 'bonus',
        });

        // Zero spend: the boonOfFateUsed latch survives the no-effect refusal.
        expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
        // Zero log rows (the lane's pre-commit refusal idiom is popup-only).
        expect(addEntry).not.toHaveBeenCalled();
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Improve Fate',
                description: 'Improve Fate: This roll can no longer be modified.',
                automation: ACTION.automation,
            },
        });
    });
});