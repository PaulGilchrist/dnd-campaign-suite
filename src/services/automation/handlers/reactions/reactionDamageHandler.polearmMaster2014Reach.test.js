// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 19:03:47
// S312 Face 2 — deterministic full-mock lane over the 2014 Polearm Master
// reach-reaction gate/latch/economy contracts.
// S312 Face 2: the 2014 PHB p.168 reach-entry reaction clause ("While you
// are wielding a glaive, halberd, pike, quarterstaff, or spear, other
// creatures provoke an opportunity attack from you when they enter the reach
// you have with that weapon.") — the trigger token
// creature_enters_reach_while_wielding_polearm rides the book's own verb
// (2014 "wielding" vs the 2024 Reactive Strike's "holding") as the
// data-declared edition gate. The lane mirrors the FT-103 Reactive Strike
// shape (reactionDamageHandler.reactiveStrike.test.js): equipped-2014-list
// gate (playerStats.inventory.equipped + the explicit book list — the shared
// isPolearmWeapon predicate is NEVER consulted, edition separation), target
// = armed entering creature (never lastAttack.attackerName), per-weapon reach
// ("the reach you have with that weapon" — the wielded weapon's OWN range,
// never a row-declared fixed range), once-per-round reaction latch
// _Polearm_Master_usedRound from a FRESH getCombatContext, spend + refusal
// logs (the 'polearm_master_refused' fleet token). The 2024 twin's pins live
// in reactiveStrike.test.js — zero overlap (distinct trigger/gate/latch).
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
const LATCH_KEY = '_Polearm_Master_usedRound';

// The 2014 disk row's reaction face (feats.json — polearm-master, S312):
// type + trigger + casting_time only (the reach is per-weapon — the row
// declares NO fixed range face; the 2024 '5_ft' face is the 2024 text's).
const AUTO = {
    type: 'reaction_damage',
    trigger: 'creature_enters_reach_while_wielding_polearm',
    casting_time: '1 reaction',
};

function makeAction() {
    return { name: 'Polearm Master', description: 'Reach-entry opportunity attack', automation: AUTO };
}

// A 5e polearm fighter — the Glaive row carries the weapon's OWN 10-ft reach
// (buildWeaponAttack stamps weapon.range.normal), the reach-derivation face.
function polearmFighter(overrides = {}) {
    return {
        name: 'EvasiveFighter',
        level: 5,
        rules: '5e',
        inventory: { equipped: ['Glaive'] },
        attacks: [
            { name: 'Glaive', type: 'Action', range: 10, hitBonus: 8, damage: '1d10+4', damageType: 'Slashing' },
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

function refusalEntries() {
    return addEntry.mock.calls
        .map(([, entry]) => entry)
        .filter(e => e && e.type === 'automation' && /_refused$/.test(e.automationType || ''));
}

beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtimeStore).forEach(k => delete runtimeStore[k]);
    getRuntimeValue.mockImplementation((characterKey, propertyName) => runtimeStore[`${characterKey}.${propertyName}`]);
    setRuntimeValue.mockImplementation(async (characterKey, propertyName, value) => {
        runtimeStore[`${characterKey}.${propertyName}`] = value;
    });
    addEntry.mockImplementation(() => Promise.resolve());
    isWithinRange.mockResolvedValue(true);
    csRound(1);
    armedTarget();
    findLastAttack.mockResolvedValue({ attackEvent: { attackName: 'Scimitar', damageName: 'Scimitar' }, attackerName: 'Bandit 1' });
});

describe('S312 Face 2: 2014 Polearm Master reach-reaction lane', () => {
    it('resolves attack_roll against the armed entering creature, not lastAttack.attackerName', async () => {
        armedTarget('Thug');
        findLastAttack.mockResolvedValue({ attackEvent: { attackName: 'Scimitar' }, attackerName: 'GhostAttacker' });

        const result = await handle(makeAction(), polearmFighter(), campaignName, null, []);

        expect(result.type).toBe('attack_roll');
        expect(result.payload.targetName).toBe('Thug');
        expect(result.payload.targetName).not.toBe('GhostAttacker');
        expect(result.payload.sourceName).toBe('Polearm Master');
        expect(findLastAttack).not.toHaveBeenCalled();
    });

    it('ACCEPTS Pike — the 2014 reaction clause INCLUDES Pike (the bonus-action clause excludes it), and the 2024 isPolearmWeapon predicate is NEVER consulted (edition separation)', async () => {
        const fighter = polearmFighter({
            inventory: { equipped: ['Pike'] },
            attacks: [
                { name: 'Pike', type: 'Action', range: 10, hitBonus: 8, damage: '1d10+4', damageType: 'Piercing' },
            ],
        });

        const result = await handle(makeAction(), fighter, campaignName, null, []);

        expect(result.type).toBe('attack_roll');
        expect(result.payload.attack.name).toBe('Pike');
        expect(isPolearmWeapon).not.toHaveBeenCalled();
    });

    it('refuses with the 2014 book-text popup + polearm_master_refused log when no 2014-list weapon is wielded (stale polearm lastAttack ignored, FT-102 gate family), zero spend', async () => {
        const fighter = polearmFighter({
            inventory: { equipped: ['Scimitar'] },
            attacks: [{ name: 'Scimitar', type: 'Action', range: 5, hitBonus: 8, damage: '1d6+4', damageType: 'Slashing' }],
        });
        findLastAttack.mockResolvedValue({ attackEvent: { damageName: 'Glaive', attackName: 'Glaive' }, attackerName: 'Bandit 1' });

        const result = await handle(makeAction(), fighter, campaignName, null, []);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe('Polearm Master requires you to be wielding a glaive, halberd, pike, quarterstaff, or spear.');
        expect(isPolearmWeapon).not.toHaveBeenCalled();
        expect(findLastAttack).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(refusalEntries()).toHaveLength(1);
        expect(refusalEntries()[0]).toEqual(expect.objectContaining({
            type: 'automation',
            automationType: 'polearm_master_refused',
            characterName: 'EvasiveFighter',
        }));
        expect(addEntry.mock.calls.every(([, e]) => e.type !== 'ability_use')).toBe(true);
    });

    it('derives BOTH reach and RAW dice from the wielded weapon\'s OWN attack row (Glaive: 10 ft reach, 1d10+4 Slashing — "the reach you have with that weapon"), never a row-declared fixed range', async () => {
        const result = await handle(makeAction(), polearmFighter(), campaignName, null, []);

        expect(result.type).toBe('attack_roll');
        expect(result.payload.attack).toMatchObject({
            name: 'Glaive', hitBonus: 8, damage: '1d10+4', damageType: 'Slashing',
        });
        expect(isWithinRange).toHaveBeenCalledWith('EvasiveFighter', 'Bandit 1', 10);
    });

    it('refuses when the entering creature is outside the wielded weapon\'s reach, with the derived-reach copy, nothing spent', async () => {
        isWithinRange.mockResolvedValue(false);

        const result = await handle(makeAction(), polearmFighter(), campaignName, null, []);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('not within 10 feet');
        expect(result.payload.description).toContain('10-foot reach you have with your Glaive');
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('refuses loudly with zero writes when the wielded weapon attack row carries no usable reach (corrupt row — no-fallback law)', async () => {
        const fighter = polearmFighter({
            attacks: [
                { name: 'Glaive', type: 'Action', hitBonus: 8, damage: '1d10+4', damageType: 'Slashing' },
            ],
        });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        try {
            const result = await handle(makeAction(), fighter, campaignName, null, []);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe('Polearm Master could not be used — its weapon row carries no usable reach. Nothing was spent.');
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[reactionDamageHandler] Refusing Polearm Master reach reaction — the wielded weapon attack row carries no usable reach (a fabricated reach is forbidden):',
                'EvasiveFighter',
                expect.objectContaining({ name: 'Glaive' }),
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(refusalEntries()).toHaveLength(0);
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('resolves an enhancement-suffixed equipped weapon (equipped "Glaive +1" passes the 2014-list gate via the base-name strip; its own suffixed row is the dice source)', async () => {
        const fighter = polearmFighter({
            inventory: { equipped: ['Glaive +1'] },
            attacks: [
                { name: 'Glaive +1', type: 'Action', range: 10, hitBonus: 9, damage: '1d10+5', damageType: 'Slashing' },
            ],
        });

        const result = await handle(makeAction(), fighter, campaignName, null, []);

        expect(result.type).toBe('attack_roll');
        expect(result.payload.attack.name).toBe('Glaive +1');
    });

    it('spends the Reaction: stamps _Polearm_Master_usedRound at the fresh cs round and logs ability_use', async () => {
        csRound(3);

        const result = await handle(makeAction(), polearmFighter(), campaignName, null, []);

        expect(result.type).toBe('attack_roll');
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', LATCH_KEY, { round: 3, activeCreature: 'EvasiveFighter' }, campaignName);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: 'EvasiveFighter',
            abilityName: 'Polearm Master',
            targetName: 'Bandit 1',
            description: expect.stringContaining('who entered the 10-foot reach of their Glaive'),
        }));
    });

    it('refuses a second use in the same round: popup + polearm_master_refused log, zero spend', async () => {
        await handle(makeAction(), polearmFighter(), campaignName, null, []);
        addEntry.mockClear();
        setRuntimeValue.mockClear();

        const second = await handle(makeAction(), polearmFighter(), campaignName, null, []);

        expect(second.type).toBe('popup');
        expect(second.payload.description).toContain('already used');
        expect(getRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', LATCH_KEY, campaignName);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(refusalEntries()).toHaveLength(1);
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
    // precedent — the reactiveStrike.test.js twin): a corrupt stored latch
    // coerces to NaN, `NaN === currentRound` is FALSE and the round latch
    // FAILS OPEN. The guard FAILS CLOSED: loud console.error, defect-naming
    // popup, ZERO writes, NO refusal row (a corrupt store is NOT an
    // already-used row). Two shapes cover the family: a non-record latch
    // (`.round` reads undefined → NaN) and a record with a non-finite round
    // field (Infinity reaches the guard as itself). Every other corrupt
    // shape ({} / NaN / Infinity as the whole latch) coerces through the
    // SAME undefined→NaN path — no distinct branch (the twin's trim law).
    it.each([
        ['a non-record latch', 'abc'],
        ['a record with a non-finite round', { round: Infinity }],
    ])('corrupt round latch (%s): refuses loudly with zero writes and no refusal row', async (_label, stored) => {
        runtimeStore[`EvasiveFighter.${LATCH_KEY}`] = stored;
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(makeAction(), polearmFighter(), campaignName, null, []);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('stored round latch is invalid');
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[reactionDamageHandler] Refusing Polearm Master reach reaction — stored round latch is not a finite number:',
                'EvasiveFighter', '_Polearm_Master_usedRound',
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('round latch refuses BEFORE the wielded-weapon gate (spent-Reaction authoritative guard)', async () => {
        runtimeStore[`EvasiveFighter.${LATCH_KEY}`] = { round: 1, activeCreature: 'EvasiveFighter' };
        const fighter = polearmFighter({
            inventory: { equipped: ['Scimitar'] },
            attacks: [{ name: 'Scimitar', type: 'Action', range: 5, hitBonus: 8, damage: '1d6+4', damageType: 'Slashing' }],
        });

        const result = await handle(makeAction(), fighter, campaignName, null, []);
        expect(result.payload.description).toContain('already used');
        expect(result.payload.description).not.toContain('requires you to be wielding');
    });

    // Target-identity refusals (the shared reactiveStrikeTargetRefusal helper,
    // wired to THIS lane's refuse callback): missing / self / downed armed
    // target. Every face: defect copy, a polearm_master_refused row, ZERO
    // spend, and feature-name-agnostic copy (the helper's old wording named
    // the 2024 Reactive Strike benefit; a 2014 character has none).
    it.each([
        ['no armed target', () => resolveTarget.mockResolvedValue(null), 'requires a target'],
        ['a self-armed target', () => armedTarget('EvasiveFighter'), 'cannot attack yourself'],
        ['a downed entering creature', () => csRound(1, [{ name: 'Bandit 1', currentHp: 0 }]), 'already defeated'],
    ])('refuses %s — popup + polearm_master_refused row, nothing spent', async (_label, arm, expectedCopy) => {
        arm();

        const result = await handle(makeAction(), polearmFighter(), campaignName, null, []);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain(expectedCopy);
        expect(result.payload.description).not.toContain('Reactive Strike');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(refusalEntries()).toHaveLength(1);
        expect(refusalEntries()[0]).toEqual(expect.objectContaining({
            type: 'automation',
            automationType: 'polearm_master_refused',
        }));
        expect(addEntry.mock.calls.every(([, e]) => e.type !== 'ability_use')).toBe(true);
    });

    it('prefers the melee row over a same-name thrown ranged row (Spear)', async () => {
        const fighter = polearmFighter({
            inventory: { equipped: ['Spear'] },
            attacks: [
                // Thrown row FIRST on purpose — the melee-preference leg
                // (find(range === MELEE_REACH_FEET)) must still rescue the
                // melee row when it is not listed first.
                { name: 'Spear', type: 'Action', range: 20, hitBonus: 8, damage: '1d6+4', damageType: 'Piercing' },
                { name: 'Spear', type: 'Action', range: 5, hitBonus: 8, damage: '1d6+4', damageType: 'Piercing' },
            ],
        });

        const result = await handle(makeAction(), fighter, campaignName, null, []);
        expect(result.type).toBe('attack_roll');
        expect(result.payload.attack.range).toBe(5);
    });
});
