// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// FT-103: Reactive Strike (2024 Polearm Master) reaction lane — trigger
// creature_enters_reach_while_holding_polearm, dispatched in handle() before
// the generic paths. Deterministic full-mock lane over the stable
// gate/latch/economy contracts. Pinned here: equipped-polearm gate
// (playerStats.inventory.equipped via isPolearmWeapon — never the
// campaign-global lastAttack identity), target = the armed entering creature
// (never lastAttack.attackerName), once-per-round latch
// _Reactive_Strike_usedRound read from a FRESH getCombatContext round, the
// corrupt-latch fail-closed guard, spend + refusal log rows, and gate order
// (round latch before the weapon gate).
//
// Scope map (verified no overlap): handOfHarm.test.js owns the holder-hit
// save trigger; the MAIN reactionDamageHandler.test.js owns the generic
// save/no-save paths, Energy Redirection, Thought Shield, Retaliation, Mage
// Slayer, Guardian, and the FT-103 finder-fallback dispatch legs (magic-
// weapon suffix strip, no-own-row fallback); polearmMaster2014Reach.test.js
// owns the 2014 wielding lane (distinct trigger token, latch key, finder,
// refusal token); CharReactions.reactiveStrike.test.jsx owns the component
// delegation seam with executeHandler mocked.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './reactionDamageHandler.js';

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 15),
    createSaveListener: vi.fn(() => ({ promptId: 'p', promise: Promise.resolve({ success: true }) })),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 5, rolls: [3, 2] })),
}));

const runtimeStore = {};
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((characterKey, propertyName) => runtimeStore[`${characterKey}.${propertyName}`]),
    setRuntimeValue: vi.fn(async (characterKey, propertyName, value) => {
        runtimeStore[`${characterKey}.${propertyName}`] = value;
    }),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveTarget: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(() => 1),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(async () => ({})),
    computeDamageAfterSave: vi.fn((raw, saveSuccess) => (saveSuccess ? 0 : raw)),
}));

vi.mock('../../../shared/abilityLookup.js', () => ({
    getAbilityModifier: vi.fn(() => 2),
}));

vi.mock('../../../combat/baseCombatActions.js', () => ({
    MELEE_REACH_FEET: 5,
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(),
}));

vi.mock('../../common/polearmUtils.js', () => ({
    isPolearmWeapon: vi.fn(async () => false),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn(async () => true),
}));

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../ui/logService.js');
const { resolveTarget } = await import('../../common/targetResolver.js');
const { getCombatContext } = await import('../../../rules/combat/damageUtils.js');
const { findLastAttack } = await import('../../common/damageRollback.js');
const { isPolearmWeapon } = await import('../../common/polearmUtils.js');
const { isWithinRange } = await import('../../../rules/combat/rangeCheck.js');

const campaignName = 'test-campaign';
const LATCH_KEY = '_Reactive_Strike_usedRound';

const AUTO = {
    type: 'reaction_damage',
    trigger: 'creature_enters_reach_while_holding_polearm',
    range: '5_ft',
    effect: 'melee_attack',
    casting_time: '1 reaction',
};

function makeAction() {
    return { name: 'Reactive Strike', description: 'Reach-entry melee attack', automation: AUTO };
}

function polearmFighter(overrides = {}) {
    return {
        name: 'EvasiveFighter',
        level: 18,
        rules: '2024',
        inventory: { equipped: ['Glaive'] },
        attacks: [
            { name: 'Glaive', type: 'Action', range: 5, hitBonus: 8, damage: '1d10+2', damageType: 'Slashing' },
        ],
        ...overrides,
    };
}

function armedTarget(name = 'Bandit 1') {
    resolveTarget.mockResolvedValue({ target: { name } });
}

function csRound(round, creatures = [{ name: 'Bandit 1', currentHp: 11 }]) {
    getCombatContext.mockResolvedValue({ round, creatures });
}

beforeEach(() => {
    // clearAllMocks (not resetAllMocks — §45: keep factory implementations alive,
    // the runtime-store mock must stay wired across the latch economy tests).
    vi.clearAllMocks();
    Object.keys(runtimeStore).forEach(k => delete runtimeStore[k]);
    getRuntimeValue.mockImplementation((characterKey, propertyName) => runtimeStore[`${characterKey}.${propertyName}`]);
    setRuntimeValue.mockImplementation(async (characterKey, propertyName, value) => {
        runtimeStore[`${characterKey}.${propertyName}`] = value;
    });
    addEntry.mockImplementation(() => Promise.resolve());
    isPolearmWeapon.mockImplementation(async (name) => ['Glaive', 'Quarterstaff', 'Spear'].includes(name));
    isWithinRange.mockResolvedValue(true);
    csRound(1);
    armedTarget();
    // No findLastAttack default on purpose: this lane NEVER consults lastAttack
    // (pinned in the armed-target and holding-refusal tests below).
});

describe('FT-103 Reactive Strike lane', () => {
    it('resolves attack_roll against the armed entering creature, not lastAttack.attackerName', async () => {
        armedTarget('Thug');
        findLastAttack.mockResolvedValue({ attackEvent: { attackName: 'Scimitar' }, attackerName: 'GhostAttacker' });

        const result = await handle(makeAction(), polearmFighter(), campaignName, null, []);

        expect(result.type).toBe('attack_roll');
        expect(result.payload.targetName).toBe('Thug');
        expect(result.payload.targetName).not.toBe('GhostAttacker');
        expect(findLastAttack).not.toHaveBeenCalled();
    });

    it('uses the equipped polearm attack row (Glaive 1d10+2 Slashing) as the RAW dice source', async () => {
        const result = await handle(makeAction(), polearmFighter(), campaignName, null, []);

        expect(result.payload.attack).toMatchObject({
            name: 'Glaive', hitBonus: 8, damage: '1d10+2', damageType: 'Slashing',
        });
    });

    it('prefers the melee polearm row over a same-name thrown ranged row', async () => {
        const fighter = polearmFighter({
            inventory: { equipped: ['Spear'] },
            attacks: [
                { name: 'Spear', type: 'Action', range: 5, hitBonus: 8, damage: '1d6+3', damageType: 'Piercing' },
                { name: 'Spear', type: 'Action', range: 20, hitBonus: 8, damage: '1d6+3', damageType: 'Piercing' },
            ],
        });

        const result = await handle(makeAction(), fighter, campaignName, null, []);
        expect(result.payload.attack.range).toBe(5);
    });

    it('spends the Reaction: stamps _Reactive_Strike_usedRound at the fresh cs round and logs ability_use', async () => {
        csRound(3);

        const result = await handle(makeAction(), polearmFighter(), campaignName, null, []);

        expect(result.type).toBe('attack_roll');
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', LATCH_KEY, { round: 3, activeCreature: 'EvasiveFighter' }, campaignName);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: 'EvasiveFighter',
            abilityName: 'Reactive Strike',
            targetName: 'Bandit 1',
        }));
    });

    it('refuses a second use in the same round: popup + reactive_strike_refused log, zero spend', async () => {
        await handle(makeAction(), polearmFighter(), campaignName, null, []);
        addEntry.mockClear();
        setRuntimeValue.mockClear();

        const second = await handle(makeAction(), polearmFighter(), campaignName, null, []);

        expect(second.type).toBe('popup');
        expect(second.payload.description).toContain('already used');
        expect(getRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', LATCH_KEY, campaignName);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'reactive_strike_refused',
            characterName: 'EvasiveFighter',
        }));
        expect(addEntry.mock.calls.every(([, e]) => e.type !== 'ability_use')).toBe(true);
    });

    it('re-arms next round: latch from round 1 does not refuse at round 2 and re-stamps round 2', async () => {
        runtimeStore[`EvasiveFighter.${LATCH_KEY}`] = { round: 1, activeCreature: 'EvasiveFighter' };
        csRound(2);

        const result = await handle(makeAction(), polearmFighter(), campaignName, null, []);

        expect(result.type).toBe('attack_roll');
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', LATCH_KEY, { round: 2, activeCreature: 'EvasiveFighter' }, campaignName);
    });

    // corrupt-store FAIL-OPEN LATCH family (fixpass⚠#361 NaN-GATE family
    // precedent, dispatch 2026-12-16): a corrupt stored LATCH_KEY coerces to a
    // non-finite number, `nonFinite === currentRound` is FALSE and the round
    // latch FAILS OPEN (same-round re-use — a DECISION leak, not a NaN write).
    // The guard FAILS CLOSED: loud console.error, defect-naming popup, ZERO
    // writes, NO reactive_strike_refused row (a corrupt store is NOT an
    // already-used row). Two representative faces of the one Number.isFinite
    // guard: the NaN-coercion face and the Infinity face (a literal NaN or an
    // object coerce through the same NaN path as the string — no distinct
    // branch).
    it.each([
        ['a non-numeric string', 'abc'],
        ['an infinite number', Infinity],
    ])('corrupt round latch (%s): refuses loudly with zero writes and no refusal row', async (_label, stored) => {
        runtimeStore[`EvasiveFighter.${LATCH_KEY}`] = stored;
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(makeAction(), polearmFighter(), campaignName, null, []);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('stored round latch is invalid');
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[reactionDamageHandler] Refusing Reactive Strike — stored round latch is not a finite number:',
                'EvasiveFighter', '_Reactive_Strike_usedRound',
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    // Merged (test-trim 2026-10-15): the two identical-scimitar-rig refusals —
    // armed-state refusal legs + the FT-102 stale-polearm-lastAttack ignore —
    // exercise the same findEquippedPolearmAttack→null branch; kept as one test
    // with the union of pins. This is the honest isPolearmWeapon-consults-false
    // leg the MAIN lane's 'returns popup when isPolearmWeapon returns false'
    // names but never reaches (that rig has no inventory at all).
    it('refuses with no polearm equipped (stale polearm lastAttack ignored, FT-102 gate family): popup + refusal log, no latch stamp, no attack', async () => {
        const fighter = polearmFighter({
            inventory: { equipped: ['Scimitar'] },
            attacks: [{ name: 'Scimitar', type: 'Action', range: 5, hitBonus: 8, damage: '1d6+4', damageType: 'Slashing' }],
        });
        findLastAttack.mockResolvedValue({ attackEvent: { damageName: 'Glaive', attackName: 'Glaive' }, attackerName: 'Bandit 1' });

        const result = await handle(makeAction(), fighter, campaignName, null, []);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('requires you to be holding');
        // Equipped state decides the gate — never the campaign-global lastAttack identity.
        expect(isPolearmWeapon).toHaveBeenCalledWith('Scimitar');
        expect(findLastAttack).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            automationType: 'reactive_strike_refused',
        }));
    });

    // Target-identity refusals (the shared reactiveStrikeTargetRefusal helper):
    // missing / self / downed armed target. Every face: defect copy, a
    // reactive_strike_refused row, ZERO spend.
    it.each([
        ['no armed target', () => resolveTarget.mockResolvedValue(null), 'requires a target'],
        ['a self-armed target', () => armedTarget('EvasiveFighter'), 'cannot attack yourself'],
        ['a downed entering creature', () => csRound(1, [{ name: 'Bandit 1', currentHp: 0 }]), 'already defeated'],
    ])('refuses %s — popup + refusal log, nothing spent', async (_label, arm, expectedCopy) => {
        arm();

        const result = await handle(makeAction(), polearmFighter(), campaignName, null, []);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain(expectedCopy);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'reactive_strike_refused',
        }));
    });

    it('refuses when the entering creature is out of range', async () => {
        isWithinRange.mockResolvedValue(false);

        const result = await handle(makeAction(), polearmFighter(), campaignName, null, []);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('not within 5 feet');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(isWithinRange).toHaveBeenCalledWith('EvasiveFighter', 'Bandit 1', 5);
    });

    it('round latch refuses BEFORE the equipped-polearm gate (spent-Reaction authoritative guard)', async () => {
        runtimeStore[`EvasiveFighter.${LATCH_KEY}`] = { round: 1, activeCreature: 'EvasiveFighter' };
        const fighter = polearmFighter({
            inventory: { equipped: ['Scimitar'] },
            attacks: [{ name: 'Scimitar', type: 'Action', range: 5, hitBonus: 8, damage: '1d6+4', damageType: 'Slashing' }],
        });

        const result = await handle(makeAction(), fighter, campaignName, null, []);
        expect(result.payload.description).toContain('already used');
        expect(result.payload.description).not.toContain('requires you to be holding');
    });
});
