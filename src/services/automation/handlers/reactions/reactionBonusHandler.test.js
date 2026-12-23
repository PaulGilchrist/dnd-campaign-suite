// @maintained-by-ai 2026-11-27 — main lane for reactionBonusHandler.js: handleBendFate
// gates + modal payload derivation (describeBendFateEvent), applyBendFateChoice →
// applyD20Modifier internals (outcome shifts, condition add/remove writes, ordered
// commit census set→roll→damage→spend→log, frozen-Date.now log rows, campaignName
// threading), handleAcBonus (Finesse gate incl. REAL parseMagicItemName fix#201 legs,
// toggleBuff/addExpiration/log census, heal-rollback branches) and the shared
// mount-gate family handleLeapAside/handleVeer (exact read censuses incl. Veer's
// deliberate mount-conditions NON-read). Test-trim audit 2026-11-27: orphan mocks
// purged (targetResolver, rangeValidation — never imported by the handler), ALL
// defaults re-installed after resetAllMocks in beforeEach, .mockReturnValueOnce
// chains (one leaked a null into the next branch and mis-routed a case) replaced by
// per-case harnesses, mid-test vi.clearAllMocks re-harnesses split into it.each
// families, full-shape popup/log toEqual throughout, gate-ORDER zero-read pins,
// rejecting-addEntry survivor leg added.
// Sibling lanes: inspiring movement lives in reactionBonusHandler.inspiringMovement.test.js
// (canonical for handle() default-fallthrough/applyInspiringMovement/resolveInspiringMovementUses/
// appendAgileStrikes); Unbreakable Majesty lives in reactionBonusHandler.unbreakableMajesty.test.js.
// @maintained-by-ai 2026-12-14 — applyD20Modifier spend paired with commit: the old
// null-combat-context pin (success popup describing an uncommitted shift, spend +
// 'used' row still firing) flipped to the refusal face (popup-only per this lane's
// pre-commit idiom, zero spend/writes/log rows); null-cs save + unrecognized-rollType
// refusals added; committed faces (attack+cs, save+cs, check) gained spend +
// byte-identical 'used'-row pins.
// @maintained-by-ai 2026-12-14 — run2#1877 null-AC miss fix: the attack reversal lane
// treated newHit===null (unknown target AC) as a miss, so a +BONUS rolled back a known
// hit and declared "The attack now misses!". Reversals now require a DEFINITIVE flip
// (newHit===false); the null face preserves the original hit outcome (store + copy)
// with "could not be recomputed (AC unknown)" wording, and describeAttackShift renders
// no HIT/MISS verdict when AC is unknown. The old quirk pin flipped to the honest face;
// the "unknown AC + unknown hit flag" no-shift case now expects the not-recomputed copy.
// @maintained-by-ai 2026-12-15 — fixpass⚠#39 follow-on (||-on-numeric-AC): the two
// AC-resolution faces (shiftAttackOutcome + describeAttackShift) used || on a NUMERIC
// AC — a legal targetAc: 0 fell through to effectiveAc, substituting a different AC
// than the record authoritatively carries (same fabricated-value family as the
// consumed null-AC twins). Both faces now resolve ?? per operand (a legal 0 wins;
// nullish falls through ONLY when targetAc is genuinely absent, honoring the derived
// effectiveAc fallback), and describeAttackShift's '—' placeholder renders ONLY for
// a genuinely absent AC. AC-known faces byte-identical; the run2#1877 AC-unknown
// tri-state faces untouched. Pins added: legal-0 no-fallthrough + nullish-fallback
// honored (null + undefined variants).
// @maintained-by-ai 2026-12-17 — fixpass⚠#436 (run2#1877 cosmetic): the Defensive
// Duelist null-targetAc face rendered '(Roll 19 >= AC null)' AND claimed "The attack
// still hits" against an unknown AC (reachable: save-lane lastAttack records carry NO
// targetAc and findAttackRollAgainstTarget does not filter rollType). The final else
// branch now tri-states on newAc: the computed-hit copy is byte-identical; the nullish
// face renders the honest AC-unknown sentence with the '—' placeholder (describeAttackShift
// / gloriousDefenseHandler idiom) and no verdict claim (attackOutcomeTail law). The
// "AC null" quirk pin FLIPPED to the honest face + an exact-string (toBe) strongest-form
// regression pin added; the known-AC "still hits" pin (:848) untouched.
// @maintained-by-ai 2026-12-18 — fixpass#589 (triage head #7 — Defensive
// Duelist toggle-first face skew): handleAcBonus called toggleBuff FIRST and
// only then returned "is already active" on wasActive — the toggle had already
// REMOVED the standing buff, so the copy claimed active while the state was
// off. The handler now pre-checks isBuffActive (buffHandler.js:243 idiom)
// BEFORE the toggle and returns the popup WITHOUT mutating state. The
// already-active pin FLIPPED from the toggleBuff wasActive driver to the
// pre-check lane with a zero-mutation toggleBuff census (mutant-discriminating:
// revert to toggle-first → the census goes RED); the activation commit census
// gained the isBuffActive leg ahead of toggleBuff.
// @maintained-by-ai 2026-12-18 — fixpass#657 (the #655 FACE 1 portent twin —
// #628/#637 undo-reader family): undoHitDamage read the RAW damage total
// (`primaryDamage || rawDamage || 0`) instead of the applied value — over-heal
// on resisted hits + a fabricated heal/claim on refused/immune hits. It now
// reads `actualDamage ?? 0` (the producer canon: storeDamageLastAttack always
// stamps it, handlePlainDamage.js:577-590). The hit→miss rollback pin FLIPPED
// to the resistance face (raw 8 → applied 5, mutant-discriminating on the
// heal-amount call pin); a refused/immune regression added (applied 0 → zero
// heals, no "Undid" claim); the zero-recorded-damage pin stays as the
// never-stamped contract guard.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { handle, applyBendFateChoice } from './reactionBonusHandler.js';

// ── Mocks (census-verified against the handler's import graph) ───

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../../../hooks/combat/useMetamagic.js', () => ({
    spendSorceryPoints: vi.fn(),
    getCurrentSorceryPoints: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../../services/character/classFeatures.js', () => ({
    getClassFeatures: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findAttackRollAgainstTarget: vi.fn(),
}));

vi.mock('../../common/buffToggle.js', () => ({
    toggleBuff: vi.fn(),
    isBuffActive: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

// Unmocked on purpose (REAL): ../../index.js (executeHandler — never reached from
// this lane's effects), durationParser, infoPopup (builder is the contract under
// test), attackWeaponUtils.parseMagicItemName (fix#201 pins use the real parser).

// ── Re-import after mocking ────────────────────────────────────

import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { getCurrentSorceryPoints, spendSorceryPoints } from '../../../../hooks/combat/useMetamagic.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { findAttackRollAgainstTarget } from '../../common/damageRollback.js';
import { toggleBuff, isBuffActive } from '../../common/buffToggle.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { getClassFeatures } from '../../../../services/character/classFeatures.js';

// ── Helpers ────────────────────────────────────────────────────

const CAMPAIGN = 'test-campaign';
const MAP = 'test-map';
const HERO_NAME = 'TestHero';
const FROZEN_NOW = 1700000000000;
const REAL_NOW = Date.now;

function makeAction(overrides = {}) {
    // Merge nested automation; never let a trailing overrides spread replace it wholesale.
    const { automation: automationOverrides, ...rest } = overrides;
    return {
        name: 'Test Reaction',
        description: 'A reaction bonus.',
        ...rest,
        automation: {
            type: 'reaction_bonus',
            ...automationOverrides,
        },
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: HERO_NAME,
        proficiency: 3,
        abilities: [
            { name: 'Charisma', bonus: 2 },
        ],
        conditions: [],
        speed: 30,
        inventory: {
            equipped: overrides.equipped || [],
        },
        equipment: overrides.equipment || [],
        ...overrides,
    };
}

/** Route 'campaign'/'lastAttack' reads to a fixture; everything else reads null. */
function mockLastAttack(overrides = {}) {
    const lastAttack = {
        rollType: 'attack', attackerName: 'Goblin', d20: 15, bonus: 5, targetName: 'Orc',
        ...overrides,
    };
    getRuntimeValue.mockImplementation((scope, key) =>
        key === 'lastAttack' ? lastAttack : null);
    return lastAttack;
}

const infoPopupShape = (name, description, automation) => ({
    type: 'popup',
    payload: { type: 'automation_info', name, description, automation },
});

// ── Tests ──────────────────────────────────────────────────────

describe('reactionBonusHandler main lane', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        Date.now = REAL_NOW;
        // Re-install EVERY lane default (resetAllMocks wipes factory defaults too).
        getRuntimeValue.mockReturnValue(null);
        setRuntimeValue.mockResolvedValue(undefined);
        addEntry.mockResolvedValue(undefined);
        addExpiration.mockResolvedValue(undefined);
        rollExpression.mockReturnValue({ total: 3, rolls: [3] });
        getCurrentSorceryPoints.mockReturnValue(3);
        getClassFeatures.mockReturnValue(null);
        getCombatContext.mockReturnValue(null);
        // fixpass#630: async contract — a sync null hides the un-awaited shape
        // (the census class): under no-await the gate would see a truthy Promise.
        applyDamageToTarget.mockResolvedValue(null);
        applyHealingToTarget.mockReturnValue(null);
        toggleBuff.mockReturnValue({ wasActive: false });
        isBuffActive.mockReturnValue(false);
        findAttackRollAgainstTarget.mockResolvedValue({ attackEvent: null, attackerName: null });
    });

    afterEach(() => {
        Date.now = REAL_NOW;
        vi.restoreAllMocks();
    });

    // ── handleBendFate (gates + modal) ─────────────────────────

    describe('handleBendFate', () => {
        const bendFateAction = () => makeAction({ automation: { effect: 'bonus_or_penalty_choice' } });
        const AUTO = { type: 'reaction_bonus', effect: 'bonus_or_penalty_choice' };

        it.each([
            {
                title: 'no Sorcery Points',
                setup: () => { getCurrentSorceryPoints.mockReturnValue(0); },
                description: 'Test Reaction: No Sorcery Points available. Requires 1 Sorcery Point.',
                // Gate-ORDER pin: the SP gate runs before the lastAttack channel read.
                expectReads: [],
                expectRolls: 0,
            },
            {
                title: 'no recent d20 test',
                setup: () => {},
                description: 'Test Reaction: No recent D20 test found. Bend Luck can only be used shortly after a creature rolls a d20.',
                // campaignName threading pin on the gate channel.
                expectReads: [['campaign', 'lastAttack', CAMPAIGN]],
                expectRolls: 0,
            },
            {
                title: 'target is the player',
                setup: () => { mockLastAttack({ targetName: HERO_NAME }); },
                description: 'Test Reaction can only be used on another creature, not yourself.',
                expectReads: [['campaign', 'lastAttack', CAMPAIGN]],
                expectRolls: 0,
            },
            {
                title: 'd4 roll fails',
                setup: () => { mockLastAttack({}); rollExpression.mockReturnValue(null); },
                description: 'Test Reaction: Roll failed.',
                expectReads: [['campaign', 'lastAttack', CAMPAIGN]],
                expectRolls: 1,
            },
        ])('handleBendFate refusal — $title', async (c) => {
            c.setup();
            const result = await handle(bendFateAction(), makePlayerStats(), CAMPAIGN, MAP);

            expect(result).toEqual(infoPopupShape('Test Reaction', c.description, AUTO));
            // Zero-spend census shared by every refusal family.
            expect(getRuntimeValue.mock.calls).toEqual(c.expectReads);
            expect(rollExpression.mock.calls.length).toBe(c.expectRolls);
            expect(spendSorceryPoints.mock.calls).toEqual([]);
            expect(addEntry.mock.calls).toEqual([]);
        });

        it.each([
            {
                title: 'tracked specialAction pool wins',
                stats: makePlayerStats({ automation: { specialActions: [{ name: 'Sorcery Points', uses: 7 }] } }),
                featureMax: null,
                expectedMax: 7,
                expectClassFeatures: 0,
            },
            {
                title: 'class features fill in when no tracked pool',
                stats: makePlayerStats(),
                featureMax: { maxSorceryPoints: 5 },
                expectedMax: 5,
                expectClassFeatures: 1,
            },
        ])('handleBendFate max-SP resolution — $title', async (c) => {
            getClassFeatures.mockReturnValue(c.featureMax);
            getCurrentSorceryPoints.mockReturnValue(c.expectedMax);
            mockLastAttack({});

            const result = await handle(bendFateAction(), c.stats, CAMPAIGN, MAP);

            expect(result.type).toBe('modal');
            expect(getCurrentSorceryPoints).toHaveBeenCalledWith(HERO_NAME, c.expectedMax);
            expect(getClassFeatures.mock.calls.length).toBe(c.expectClassFeatures);
        });

        it.each([
            {
                title: 'attack vs known AC → Hit',
                lastAttack: { rollType: 'attack', attackerName: 'Goblin', d20: 15, bonus: 5, targetName: 'Orc', targetAc: 16 },
                expected: { isAttack: true, isSave: false, isCheck: false, eventLabel: 'Attack by Goblin', hitStatus: 'Hit', saveStatus: null },
            },
            {
                title: 'attack below AC → Miss',
                lastAttack: { rollType: 'attack', attackerName: 'Goblin', d20: 5, bonus: 2, targetName: 'Orc', targetAc: 16 },
                expected: { isAttack: true, isSave: false, isCheck: false, eventLabel: 'Attack by Goblin', hitStatus: 'Miss', saveStatus: null },
            },
            {
                title: 'save vs DC → Success',
                lastAttack: { rollType: 'save', attackerName: 'Goblin', d20: 10, bonus: 3, targetName: 'Orc', saveType: 'dexterity', saveDc: 13 },
                expected: { isAttack: false, isSave: true, isCheck: false, eventLabel: 'DEXTERITY by Goblin', hitStatus: null, saveStatus: 'Success' },
            },
            {
                title: 'save below DC → Failure',
                lastAttack: { rollType: 'save', attackerName: 'Goblin', d20: 5, bonus: 2, targetName: 'Orc', saveType: 'wisdom', saveDc: 13 },
                expected: { isAttack: false, isSave: true, isCheck: false, eventLabel: 'WISDOM by Goblin', hitStatus: null, saveStatus: 'Failure' },
            },
            {
                title: 'attack rollType carrying saveDc+saveResult is also a save',
                lastAttack: { rollType: 'attack', attackerName: 'Goblin', d20: 10, bonus: 3, targetName: 'Orc', saveType: 'dexterity', saveDc: 13, saveResult: 'failure' },
                expected: { isAttack: true, isSave: true, isCheck: false, eventLabel: 'Attack by Goblin', hitStatus: null, saveStatus: 'Success' },
            },
            {
                title: 'check rollType',
                lastAttack: { rollType: 'check', attackerName: 'Goblin', d20: 18, bonus: 4, targetName: 'Orc', checkName: 'Stealth' },
                expected: { isAttack: false, isSave: false, isCheck: true, eventLabel: 'Stealth by Goblin', hitStatus: null, saveStatus: null },
            },
            {
                title: 'skill rollType shares the check path',
                lastAttack: { rollType: 'skill', attackerName: 'Goblin', d20: 18, bonus: 4, targetName: 'Orc', checkName: 'Stealth' },
                expected: { isAttack: false, isSave: false, isCheck: true, eventLabel: 'Stealth by Goblin', hitStatus: null, saveStatus: null },
            },
            {
                title: 'missing d20 still yields a modal with fallback totals',
                lastAttack: { rollType: 'attack', attackerName: 'Goblin', bonus: 5, targetName: 'Orc' },
                expected: { isAttack: true, isSave: false, isCheck: false, eventLabel: 'Attack by Goblin', hitStatus: null, saveStatus: null },
            },
        ])('handleBendFate modal payload — $title', async (c) => {
            getRuntimeValue.mockImplementation((scope, key) =>
                key === 'lastAttack' ? c.lastAttack : null);
            const action = bendFateAction();
            const stats = makePlayerStats();

            const result = await handle(action, stats, CAMPAIGN, MAP);

            // Full-shape modal envelope: no derived field left unpinned.
            expect(result).toEqual({
                type: 'modal',
                modalName: 'bendFateChoice',
                payload: {
                    action,
                    playerStats: stats,
                    campaignName: CAMPAIGN,
                    d4Roll: { total: 3, rolls: [3] },
                    lastAttack: c.lastAttack,
                    attackerName: 'Goblin',
                    ...c.expected,
                },
            });
        });
    });

    // ── applyBendFateChoice → applyD20Modifier ─────────────────

    describe('applyBendFateChoice', () => {
        const baseLastAttack = {
            d20: 12, bonus: 5, targetName: 'Goblin', rollType: 'attack', attackerName: 'Goblin',
        };

        const invokeChoice = (overrides = {}) => applyBendFateChoice({
            action: { name: 'Bend Luck', automation: { type: 'reaction_bonus' } },
            playerStats: makePlayerStats(),
            campaignName: CAMPAIGN,
            d4Roll: 3,
            lastAttack: { ...baseLastAttack },
            mode: 'bonus',
            ...overrides,
        });

        it('miss→hit commit census: set→roll→damage→spend→log order, frozen timestamps', async () => {
            Date.now = () => FROZEN_NOW;
            const playerStats = makePlayerStats();
            const lastAttack = {
                ...baseLastAttack, targetAc: 16, hit: false,
                damageFormula: '2d6+3', damageType: 'slashing',
            };
            const cs = { lastAttack, creatures: [{ name: 'Goblin' }] };
            getCombatContext.mockReturnValue(cs);

            const order = [];
            setRuntimeValue.mockImplementation(() => { order.push('setRuntimeValue'); return Promise.resolve(); });
            rollExpression.mockImplementation(() => { order.push('rollExpression'); return { total: 10 }; });
            applyDamageToTarget.mockImplementation(async () => { order.push('applyDamageToTarget'); return { finalDamage: 10 }; });
            spendSorceryPoints.mockImplementation(() => { order.push('spendSorceryPoints'); });
            addEntry.mockImplementation(() => { order.push('addEntry'); return Promise.resolve(); });

            const result = await applyBendFateChoice({
                action: { name: 'Bend Luck', automation: { type: 'reaction_bonus' } },
                playerStats,
                campaignName: CAMPAIGN,
                // object form pins the {total} extraction; the number form is exercised
                // by the check-roll-type test below.
                d4Roll: { total: 3, rolls: [3] },
                lastAttack,
                mode: 'bonus',
            });

            expect(order).toEqual(['setRuntimeValue', 'rollExpression', 'applyDamageToTarget', 'spendSorceryPoints', 'addEntry']);
            expect(getCombatContext).toHaveBeenCalledWith(CAMPAIGN);

            // Exact single lastAttack write with full bendFate stamp.
            expect(setRuntimeValue.mock.calls).toEqual([[
                'campaign', 'lastAttack',
                {
                    ...lastAttack,
                    total: 20, hit: true,
                    bendFateApplied: true, bendFateModifier: 3, bendFateD4: 3, bendFateMode: 'bonus',
                    timestamp: FROZEN_NOW,
                },
                CAMPAIGN,
            ]]);
            // d4 roll is never re-rolled; the formula roll applies to the target.
            expect(rollExpression.mock.calls).toEqual([['2d6+3']]);
            expect(applyDamageToTarget.mock.calls).toEqual([[
                cs, 'Goblin', 10, ['slashing'],
                { campaignName: CAMPAIGN, characters: [playerStats], ignoreResistance: false, attackerName: 'Goblin' },
            ]]);
            expect(spendSorceryPoints.mock.calls).toEqual([[HERO_NAME, 1, CAMPAIGN, 0]]);
            // NOTE: trailing '..' is the handler's real bytes — outcomeNote already
            // ends in '.' and the log template appends another.
            expect(addEntry.mock.calls).toEqual([[CAMPAIGN, {
                type: 'ability_use',
                characterName: HERO_NAME,
                abilityName: 'Bend Luck',
                description: "TestHero used Bend Luck on Goblin. Dice: 3. Applied as bonus. Goblin's roll: d20(12) + 5 = 17 → 20. Outcome: The attack now hits! Rolled 10 damage..",
                timestamp: FROZEN_NOW,
            }]]);
            expect(result).toEqual(infoPopupShape('Bend Luck',
                'Target: Goblin<br/>Rolled <b>3</b><br/>Applied as <b>bonus</b>: <b>+3</b><br/><br/>Attack: d20(12) + 5+3 = <strong>20</strong> vs AC 16 → HIT → The attack now hits! Rolled 10 damage.',
                { type: 'reaction_bonus' }));
        });

        // fixpass#1142 (S80 face [a]): the typeless-record reversal — the old
        // `[damageType || 'unknown']` fabricated a type claim. MUTANT: revert to
        // the fabricated array → the apply-argument pin reddens ('unknown').
        it('typeless miss→hit reversal: the apply rides the bare type array (never a fabricated \'unknown\') and the record restores honest [] — never [null]', async () => {
            // The typeless-record family (#658 canon): monster save rows stamp
            // damageType: null. The engine THROWS on the filter(Boolean) [] form
            // (applyDamage.js:82), so the bare single-entry array rides the apply
            // (classifyDamageTypeDetails skips absent entries — nothing resists
            // "nothing", mechanically identical to the old 'unknown') and the
            // record restores honest [] after (the #661 overwrite shape — a
            // [null] stamp would crash the Thought Shield reader).
            const lastAttack = { ...baseLastAttack, targetAc: 16, hit: false, damageFormula: '2d6+3' }; // NO damageType
            const cs = { lastAttack, creatures: [{ name: 'Goblin' }] };
            getCombatContext.mockReturnValue(cs);
            rollExpression.mockReturnValue({ total: 10 });
            applyDamageToTarget.mockResolvedValue({ finalDamage: 10 });
            // The engine's own stamp (what the read-back returns): the bare
            // array's [undefined] entry — the restoration rewrites it to [].
            const engineStamp = { ...lastAttack, total: 20, hit: true, damageTypes: [undefined], primaryDamageType: null };
            getRuntimeValue.mockImplementation((scope, key) => key === 'lastAttack' ? engineStamp : null);

            const result = await invokeChoice({ lastAttack, mode: 'bonus' });

            // The apply argument: the bare array — 'unknown' never appears.
            expect(applyDamageToTarget).toHaveBeenCalledWith(cs, 'Goblin', 10, [undefined], {
                campaignName: CAMPAIGN, characters: [expect.objectContaining({ name: HERO_NAME })], ignoreResistance: false, attackerName: 'Goblin',
            });
            // The restoration: honest [] over the engine's [undefined] stamp.
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack', expect.objectContaining({ damageTypes: [] }), CAMPAIGN);
            expect(result.payload.description).toContain('The attack now hits! Rolled 10 damage.');
        });

        it('survives a rejecting addEntry (log outage does not break the reaction)', async () => {
            getCombatContext.mockReturnValue({ lastAttack: { ...baseLastAttack, targetAc: 16, hit: false } });
            const err = new Error('log offline');
            addEntry.mockRejectedValue(err);
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await invokeChoice();

            expect(result.type).toBe('popup');
            expect(errSpy).toHaveBeenCalledWith('[Bend Luck] Error:', err);
        });

        // fixpass#657 FLIP (the #655 FACE 1 portent twin — #628/#637 family law):
        // the undo heals the APPLIED damage, never the pre-application raw total —
        // the fixture is the resistance face (raw 8 → applied 5 after halving;
        // storeDamageLastAttack stamps rawDamage + primaryDamage + actualDamage
        // together, handlePlainDamage.js:577-590). The old fixture pinned the raw
        // shape (no actualDamage, heal 8). MUTANT NOTE: reverting undoHitDamage to
        // `primaryDamage || rawDamage || 0` heals 8 — the applyHealingToTarget
        // call pin below reddens.
        it('hit→miss penalty reversal rolls back the APPLIED damage via healing', async () => {
            const lastAttack = { ...baseLastAttack, targetAc: 16, hit: true, primaryDamage: 8, rawDamage: 8, actualDamage: 5 };
            const cs = { lastAttack, creatures: [{ name: 'Goblin' }] };
            getCombatContext.mockReturnValue(cs);
            applyHealingToTarget.mockReturnValue({ actualHeal: 5, oldHp: 15, newHp: 20 });

            const result = await invokeChoice({ lastAttack, mode: 'penalty' });

            expect(applyHealingToTarget.mock.calls).toEqual([[cs, 'Goblin', 5, CAMPAIGN]]);
            expect(result.payload.description).toBe(
                'Target: Goblin<br/>Rolled <b>3</b><br/>Applied as <b>penalty</b>: <b>-3</b><br/><br/>Attack: d20(12) + 5-3 = <strong>14</strong> vs AC 16 → MISS → The attack now misses! Undid 5 damage.');
        });

        // fixpass#657 regression (the #628/#637 family face — #655 FACE 1's shape):
        // a refused or immunity-floor hit stamps rawDamage > 0 with actualDamage 0
        // — the engine never applied the damage, so the Bend Fate undo must heal
        // NOTHING and claim nothing (the old ||-reader fabricated a heal of damage
        // the target never lost). The never-stamped contract-guard face (no damage
        // fields at all) already lives in the 'zero recorded damage' pin below —
        // behavior-identical under both readers, it guards the `?? 0` honest-absent
        // leg against a future raw-fallback regression (#619's convention).
        it('refused/immune hit (raw > 0, applied 0) heals nothing — no fabricated undo claim', async () => {
            const lastAttack = { ...baseLastAttack, targetAc: 16, hit: true, primaryDamage: 8, rawDamage: 8, actualDamage: 0 };
            const cs = { lastAttack, creatures: [{ name: 'Goblin' }] };
            getCombatContext.mockReturnValue(cs);

            const result = await invokeChoice({ lastAttack, mode: 'penalty' });

            expect(applyHealingToTarget.mock.calls).toEqual([]);
            expect(result.payload.description).toContain('The attack now misses!');
            expect(result.payload.description).not.toContain('Undid');
        });

        it('hit→miss with zero recorded damage still declares a miss without healing', async () => {
            const lastAttack = { ...baseLastAttack, targetAc: 16, hit: true };
            getCombatContext.mockReturnValue({ lastAttack });

            const result = await invokeChoice({ lastAttack, mode: 'penalty' });

            expect(applyHealingToTarget.mock.calls).toEqual([]);
            expect(result.payload.description).toContain('The attack now misses!');
            expect(result.payload.description).not.toContain('Undid');
        });

        it.each([
            {
                title: 'no damageFormula on the original attack',
                lastAttack: { ...baseLastAttack, targetAc: 20, hit: false },
                setup: () => {},
                expectDamageCalls: 0,
            },
            {
                title: 'formula roll returns null',
                lastAttack: { ...baseLastAttack, targetAc: 20, hit: false, damageFormula: '2d6+3' },
                setup: () => { rollExpression.mockReturnValue(null); },
                expectDamageCalls: 0,
            },
            {
                title: 'applyDamageToTarget returns null',
                lastAttack: { ...baseLastAttack, targetAc: 20, hit: false, damageFormula: '2d6+3', damageType: 'slashing' },
                setup: () => { rollExpression.mockReturnValue({ total: 10 }); },
                expectDamageCalls: 1,
            },
        ])('miss→hit still reverses when damage cannot be applied — $title', async (c) => {
            getCombatContext.mockReturnValue({ lastAttack: c.lastAttack });
            c.setup();

            const result = await invokeChoice({ lastAttack: c.lastAttack });

            expect(applyDamageToTarget.mock.calls.length).toBe(c.expectDamageCalls);
            expect(result.payload.description).toContain('The attack now hits!');
            expect(result.payload.description).not.toMatch(/hits! Rolled/);
        });

        it('save failure→success strips each save condition from the target (exact write order)', async () => {
            const lastAttack = {
                d20: 8, bonus: 3, targetName: 'Goblin', rollType: 'save', attackerName: 'Goblin',
                saveType: 'wisdom', saveDc: 13, saveConditions: ['charmed', 'incapacitated'],
            };
            getCombatContext.mockReturnValue({ lastAttack });
            getRuntimeValue.mockImplementation((scope, key) =>
                key === 'activeConditions' ? ['charmed', 'incapacitated'] : null);

            const result = await invokeChoice({ lastAttack });

            expect(setRuntimeValue.mock.calls).toEqual([
                ['campaign', 'lastAttack', expect.objectContaining({
                    total: 14, saveResult: 'success', bendFateApplied: true, bendFateMode: 'bonus',
                }), CAMPAIGN],
                // Read is constant across iterations, so each filter only drops its own key.
                ['Goblin', 'activeConditions', ['incapacitated'], CAMPAIGN],
                ['Goblin', 'activeConditions', ['charmed'], CAMPAIGN],
            ]);
            // Read census: conditions read carries NO campaignName arg (2-arg call).
            expect(getRuntimeValue.mock.calls).toEqual([
                ['Goblin', 'activeConditions'],
                ['Goblin', 'activeConditions'],
            ]);
            expect(result.payload.description).toBe(
                'Target: Goblin<br/>Rolled <b>3</b><br/>Applied as <b>bonus</b>: <b>+3</b><br/><br/>WISDOM: d20(8) + 3+3 = <strong>14</strong> vs DC 13 → Success → The save now succeeds!<br/><i>Conditions removed: charmed, incapacitated</i>');
            // Committed face: the spend stays paired with the commit, and the
            // 'used' log row is byte-identical to the pre-fix committed behavior.
            expect(spendSorceryPoints).toHaveBeenCalledWith(HERO_NAME, 1, CAMPAIGN, 0);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                type: 'ability_use',
                characterName: HERO_NAME,
                abilityName: 'Bend Luck',
                description: "TestHero used Bend Luck on Goblin. Dice: 3. Applied as bonus. Goblin's roll: d20(8) + 3 = 11 → 14. Outcome: The save now succeeds!. Removed: charmed, incapacitated.",
            }));
        });

        it('save success→failure appends each save condition (exact write order)', async () => {
            const lastAttack = {
                d20: 10, bonus: 3, targetName: 'Goblin', rollType: 'save', attackerName: 'Goblin',
                saveType: 'wisdom', saveDc: 13, saveConditions: ['charmed', 'frightened'],
            };
            getCombatContext.mockReturnValue({ lastAttack });
            getRuntimeValue.mockImplementation((scope, key) =>
                key === 'activeConditions' ? ['frightened'] : null);

            const result = await invokeChoice({ lastAttack, mode: 'penalty' });

            expect(setRuntimeValue.mock.calls).toEqual([
                ['campaign', 'lastAttack', expect.objectContaining({
                    total: 10, saveResult: 'failure', bendFateApplied: true, bendFateMode: 'penalty',
                }), CAMPAIGN],
                ['Goblin', 'activeConditions', ['frightened', 'charmed'], CAMPAIGN],
                ['Goblin', 'activeConditions', ['frightened'], CAMPAIGN],
            ]);
            expect(result.payload.description).toContain('The save now fails!');
            expect(result.payload.description).toContain('Conditions applied: charmed, frightened');
        });

        it('save flip with no authored saveConditions writes only the lastAttack update', async () => {
            const lastAttack = {
                d20: 8, bonus: 3, targetName: 'Goblin', rollType: 'save', attackerName: 'Goblin',
                saveType: 'wisdom', saveDc: 13,
            };
            getCombatContext.mockReturnValue({ lastAttack });

            const result = await invokeChoice({ lastAttack });

            expect(setRuntimeValue.mock.calls.length).toBe(1);
            expect(getRuntimeValue.mock.calls).toEqual([]);
            expect(result.payload.description).toContain('The save now succeeds!');
            expect(result.payload.description).not.toContain('Conditions');
        });

        it.each([
            {
                title: 'bonus still hits',
                lastAttack: { ...baseLastAttack, targetAc: 14, hit: true },
                mode: 'bonus',
                expected: 'The attack still hits.',
            },
            {
                title: 'penalty still misses',
                lastAttack: { ...baseLastAttack, targetAc: 25, hit: false },
                mode: 'penalty',
                expected: 'The attack still misses.',
            },
            {
                title: 'unknown AC and unknown hit flag report the outcome as not recomputed',
                lastAttack: { ...baseLastAttack },
                mode: 'bonus',
                expected: 'The attack outcome could not be recomputed (AC unknown).',
            },
            {
                title: 'save still succeeds (bonus side)',
                lastAttack: { d20: 10, bonus: 5, targetName: 'Goblin', rollType: 'save', saveType: 'wisdom', saveDc: 12, saveConditions: ['charmed'] },
                mode: 'penalty',
                expected: 'The save still succeeds.',
            },
            {
                title: 'save still fails (penalty side)',
                lastAttack: { d20: 5, bonus: 2, targetName: 'Goblin', rollType: 'save', saveType: 'wisdom', saveDc: 13, saveConditions: ['charmed'] },
                mode: 'bonus',
                expected: 'The save still fails.',
            },
        ])('no outcome shift — $title: lastAttack still committed, zero damage ops', async (c) => {
            getCombatContext.mockReturnValue({ lastAttack: c.lastAttack });

            const result = await invokeChoice({ lastAttack: c.lastAttack, mode: c.mode });

            expect(result.payload.description).toContain(c.expected);
            expect(setRuntimeValue.mock.calls.length).toBe(1);
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack',
                expect.objectContaining({ bendFateApplied: true }), CAMPAIGN);
            expect(applyDamageToTarget.mock.calls).toEqual([]);
            expect(applyHealingToTarget.mock.calls).toEqual([]);
        });

        it('check roll-type shifts the total regardless of combat context', async () => {
            const lastAttack = {
                d20: 15, bonus: 4, targetName: 'Goblin', rollType: 'check',
                attackerName: 'Goblin', checkName: 'Stealth',
            };

            // d4Roll number form + combat-context-free check branch.
            const result = await invokeChoice({
                lastAttack, d4Roll: 3,
            });

            expect(setRuntimeValue.mock.calls).toEqual([[
                'campaign', 'lastAttack',
                expect.objectContaining({ total: 22, bendFateD4: 3, bendFateMode: 'bonus' }),
                CAMPAIGN,
            ]]);
            expect(spendSorceryPoints).toHaveBeenCalledWith(HERO_NAME, 1, CAMPAIGN, 0);
            // Committed face: the 'used' log row is byte-identical to the
            // pre-fix committed behavior. NOTE: the double space after
            // "Outcome:" and trailing '..' are the handler's real bytes —
            // outcomeNote carries a leading space and its own '.', and the
            // log template appends another.
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                type: 'ability_use',
                characterName: HERO_NAME,
                abilityName: 'Bend Luck',
                description: 'TestHero used Bend Luck on Goblin. Dice: 3. Applied as bonus. Goblin\'s roll: d20(15) + 4 = 19 → 22. Outcome:  New total: 22..',
            }));
            expect(result.payload.description).toBe(
                'Target: Goblin<br/>Rolled <b>3</b><br/>Applied as <b>bonus</b>: <b>+3</b><br/><br/>Stealth: d20(15) + 4+3 = <strong>22</strong> New total: 22.');
        });

        it('null combat context attack: refusal — zero spend, zero writes, no log row', async () => {
            const lastAttack = { ...baseLastAttack, targetAc: 20, hit: false };

            const result = await invokeChoice({ lastAttack });

            expect(result).toEqual(infoPopupShape('Bend Luck',
                'Bend Luck: This roll can no longer be modified.',
                { type: 'reaction_bonus' }));
            // Spend-without-effect is gone: the SP spend is PAIRED with a commit.
            expect(spendSorceryPoints.mock.calls).toEqual([]);
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(applyDamageToTarget.mock.calls).toEqual([]);
            expect(applyHealingToTarget.mock.calls).toEqual([]);
            // No commit → no 'used' row (this lane's pre-commit refusal idiom is popup-only).
            expect(addEntry.mock.calls).toEqual([]);
        });

        it('null combat context save: refusal — zero spend, zero writes, no log row', async () => {
            const lastAttack = {
                d20: 8, bonus: 3, targetName: 'Goblin', rollType: 'save', attackerName: 'Goblin',
                saveType: 'wisdom', saveDc: 13, saveConditions: ['charmed'],
            };

            const result = await invokeChoice({ lastAttack });

            expect(result).toEqual(infoPopupShape('Bend Luck',
                'Bend Luck: This roll can no longer be modified.',
                { type: 'reaction_bonus' }));
            expect(spendSorceryPoints.mock.calls).toEqual([]);
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addEntry.mock.calls).toEqual([]);
        });

        it('unrecognized roll type: refusal — zero spend, zero writes, no log row', async () => {
            // A rollType matching no commit branch (attack/save need cs, check needs
            // check/skill) is the same uncommitted face as null combat context —
            // pinned WITH a live cs so the refusal is proven branch-driven, not
            // context-driven.
            const lastAttack = {
                d20: 10, bonus: 2, targetName: 'Goblin', rollType: 'initiative', attackerName: 'Goblin',
            };
            getCombatContext.mockReturnValue({ lastAttack });

            const result = await invokeChoice({ lastAttack });

            expect(result).toEqual(infoPopupShape('Bend Luck',
                'Bend Luck: This roll can no longer be modified.',
                { type: 'reaction_bonus' }));
            expect(spendSorceryPoints.mock.calls).toEqual([]);
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addEntry.mock.calls).toEqual([]);
        });

        it('hit flag with unknown AC: bonus preserves the hit outcome — no undo, no miss copy', async () => {
            // run2#1877 fix (flipped from the old quirk pin): newHit===null (AC
            // unknown) is NOT a miss — the outcome could not be recomputed, so the
            // original hit outcome stands (store + copy) and the wording reports it
            // as not recomputed instead of declaring "The attack now misses!".
            const lastAttack = { ...baseLastAttack, hit: true };
            getCombatContext.mockReturnValue({ lastAttack });

            const result = await invokeChoice({ lastAttack });

            // Zero rollback: the hit was never recomputed, so nothing is undone.
            expect(applyHealingToTarget.mock.calls).toEqual([]);
            // Original hit outcome preserved in the store — not downgraded to null.
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack',
                expect.objectContaining({ total: 20, hit: true }), CAMPAIGN);
            // Committed face: the spend stays paired with the commit.
            expect(spendSorceryPoints).toHaveBeenCalledWith(HERO_NAME, 1, CAMPAIGN, 0);
            // Honest copy: no HIT/MISS verdict against an unknown AC, no miss claim,
            // and the original hit is stated.
            expect(result.payload.description).toBe(
                'Target: Goblin<br/>Rolled <b>3</b><br/>Applied as <b>bonus</b>: <b>+3</b><br/><br/>Attack: d20(12) + 5+3 = <strong>20</strong> vs AC — → The attack outcome could not be recomputed (AC unknown). (Original was a hit)');
            expect(result.payload.description).not.toContain('misses');
            expect(result.payload.description).not.toContain('MISS');
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                type: 'ability_use',
                characterName: HERO_NAME,
                abilityName: 'Bend Luck',
                description: "TestHero used Bend Luck on Goblin. Dice: 3. Applied as bonus. Goblin's roll: d20(12) + 5 = 17 → 20. Outcome: The attack outcome could not be recomputed (AC unknown)..",
            }));
        });

        // fixpass⚠#39 follow-on (the filed ||-on-numeric-AC faces): a LEGAL
        // targetAc: 0 is the record's authoritative AC and must NOT fall through
        // to effectiveAc. The old || substituted effectiveAc 18 for the record's
        // 0 and reversed a still-hit into a healed miss; the fixed ?? chain
        // resolves AC 0 on BOTH faces (verdict computation + popup display).
        it('legal targetAc: 0 does not fall through to effectiveAc — authoritative AC 0 keeps the hit', async () => {
            const lastAttack = { ...baseLastAttack, targetAc: 0, effectiveAc: 18, hit: true, primaryDamage: 8, rawDamage: 8 };
            getCombatContext.mockReturnValue({ lastAttack });

            const result = await invokeChoice({ lastAttack, mode: 'penalty' });

            // Zero rollback: the shifted total (14) still beats the authoritative
            // AC 0 — the substituted effectiveAc 18 never gates the reversal.
            expect(applyHealingToTarget.mock.calls).toEqual([]);
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack',
                expect.objectContaining({ total: 14, hit: true }), CAMPAIGN);
            expect(result.payload.description).toBe(
                'Target: Goblin<br/>Rolled <b>3</b><br/>Applied as <b>penalty</b>: <b>-3</b><br/><br/>Attack: d20(12) + 5-3 = <strong>14</strong> vs AC 0 → HIT → The attack still hits.');
        });

        it.each([
            { label: 'null', targetAc: null },
            { label: 'undefined', targetAc: undefined },
        ])('nullish targetAc ($label) falls through to effectiveAc — derived fallback honored, not AC-unknown', async (c) => {
            const lastAttack = { ...baseLastAttack, targetAc: c.targetAc, effectiveAc: 14, hit: true };
            getCombatContext.mockReturnValue({ lastAttack });

            const result = await invokeChoice({ lastAttack, mode: 'bonus' });

            // The derived effectiveAc 14 IS the resolved AC: real verdict + real
            // display, no '—' placeholder and no not-recomputed tail (the
            // both-fields-absent faces above pin the AC-unknown shape).
            expect(result.payload.description).toBe(
                'Target: Goblin<br/>Rolled <b>3</b><br/>Applied as <b>bonus</b>: <b>+3</b><br/><br/>Attack: d20(12) + 5+3 = <strong>20</strong> vs AC 14 → HIT → The attack still hits.');
            expect(result.payload.description).not.toContain('recomputed');
        });
    });

    // ── handleAcBonus (Defensive Duelist) ──────────────────────

    describe('handleAcBonus', () => {
        const finesseWeapon = { name: 'Shortsword', equipment_category: 'Weapon', properties: ['Finesse', 'Light'] };
        const nonFinesseWeapon = { name: 'Longsword', equipment_category: 'Weapon', properties: [] };
        const AC_AUTO = { type: 'reaction_bonus', effect: 'ac_bonus' };
        const mockAttackEvent = { d20: 14, bonus: 5, targetAc: 15, rawDamage: 8, attackerName: 'Goblin' };
        const wieldStats = (equipped, equipment) =>
            makePlayerStats({ equipped, equipment: equipment ?? [finesseWeapon] });

        it.each([
            {
                title: 'nothing equipped',
                stats: makePlayerStats(),
                expected: 'You must be wielding a Finesse weapon to use Test Reaction.',
                expectLookup: 0,
            },
            {
                title: 'equipped weapon lacks the Finesse property',
                stats: makePlayerStats({ equipped: ['Longsword'], equipment: [nonFinesseWeapon] }),
                expected: 'You must be wielding a Finesse weapon to use Test Reaction.',
                expectLookup: 0,
            },
            {
                title: 'equipment catalogue missing',
                stats: makePlayerStats({ equipped: ['Shortsword'], equipment: undefined }),
                expected: 'You must be wielding a Finesse weapon to use Test Reaction.',
                expectLookup: 0,
            },
            {
                title: 'inventory has no equipped array',
                stats: makePlayerStats({ inventory: {} }),
                expected: 'You must be wielding a Finesse weapon to use Test Reaction.',
                expectLookup: 0,
            },
            {
                title: 'only non-string equipped entries',
                stats: makePlayerStats({ equipped: [null, undefined] }),
                expected: 'You must be wielding a Finesse weapon to use Test Reaction.',
                expectLookup: 0,
            },
            {
                title: 'enhancement prefix stripped for catalogue lookup (+3 Shortsword)',
                stats: wieldStats(['+3 Shortsword']),
                expected: 'No recent attack targeting TestHero to react to.',
                expectLookup: 1,
            },
            {
                title: 'digit-less "+" keeps the name (fix#201 — old slice(3) produced "hortsword")',
                stats: wieldStats(['+ Shortsword']),
                expected: 'No recent attack targeting TestHero to react to.',
                expectLookup: 1,
            },
            {
                title: 'non-string entries skipped, valid entry still found',
                stats: wieldStats([null, undefined, 'Shortsword']),
                expected: 'No recent attack targeting TestHero to react to.',
                expectLookup: 1,
            },
        ])('handleAcBonus refusal — $title', async (c) => {
            const result = await handle(makeAction({ automation: { effect: 'ac_bonus' } }), c.stats, CAMPAIGN, MAP);

            expect(result).toEqual(infoPopupShape('Test Reaction', c.expected, AC_AUTO));
            // Gate-ORDER zero-call censuses: buff never toggled, log never written.
            expect(toggleBuff.mock.calls).toEqual([]);
            expect(addExpiration.mock.calls).toEqual([]);
            expect(addEntry.mock.calls).toEqual([]);
            expect(findAttackRollAgainstTarget.mock.calls.length).toBe(c.expectLookup);
        });

        it('activation commit census: lookup→isBuffActive→toggleBuff→addExpiration→log, popup shares log description', async () => {
            findAttackRollAgainstTarget.mockResolvedValue({ attackEvent: mockAttackEvent, attackerName: 'Goblin' });
            const order = [];
            isBuffActive.mockImplementation(() => { order.push('isBuffActive'); return false; });
            toggleBuff.mockImplementation(() => { order.push('toggleBuff'); });
            addExpiration.mockImplementation(() => { order.push('addExpiration'); return Promise.resolve(); });
            addEntry.mockImplementation(() => { order.push('addEntry'); return Promise.resolve(); });

            const result = await handle(
                makeAction({ automation: { effect: 'ac_bonus' } }),
                makePlayerStats({ equipped: ['Shortsword'], equipment: [finesseWeapon] }),
                CAMPAIGN, MAP
            );

            expect(findAttackRollAgainstTarget.mock.calls).toEqual([[HERO_NAME, CAMPAIGN]]);
            expect(order).toEqual(['isBuffActive', 'toggleBuff', 'addExpiration', 'addEntry']);
            expect(toggleBuff.mock.calls).toEqual([[
                HERO_NAME, 'Test Reaction',
                { type: 'reaction_bonus', effect: 'defensive_duelist', acBonus: 3 },
                CAMPAIGN,
            ]]);
            expect(addExpiration.mock.calls).toEqual([[{
                attackerName: HERO_NAME, targetName: HERO_NAME,
                effects: [{ type: 'remove_active_buff', buffName: 'Test Reaction' }],
                campaignName: CAMPAIGN, rounds: undefined, expireOnCreatureName: HERO_NAME,
            }]]);
            const expectedDescription = 'Test Reaction activated — +3 AC until start of your next turn. The attack still hits. (Roll 19 >= AC 18)';
            expect(addEntry.mock.calls).toEqual([[CAMPAIGN, {
                type: 'ability_use',
                characterName: HERO_NAME,
                abilityName: 'Test Reaction',
                description: expectedDescription,
            }]]);
            expect(result).toEqual({ ...infoPopupShape('Test Reaction', expectedDescription, AC_AUTO), resolved: true }); // ledger #21 Design I — buff toggled on (committed use); resolution-leg pin
            // "Still hits" path must not fetch the combat context at all.
            expect(getCombatContext.mock.calls).toEqual([]);
        });

        // Fix head #7 (triage #578): the old pin encoded the toggle-first skew —
        // it drove the "already active" face through toggleBuff.mockReturnValue({
        // wasActive: true }), i.e. the toggle had ALREADY removed the standing
        // buff before the copy claimed it was active. The face is now an
        // isBuffActive pre-check BEFORE the toggle: flip to the pre-check lane
        // with a ZERO-MUTATION census (mutant-discriminating — revert the
        // handler to toggle-first and the toggleBuff census goes RED).
        it('already-active pre-check refuses WITHOUT toggling — the standing buff stays ON', async () => {
            findAttackRollAgainstTarget.mockResolvedValue({ attackEvent: mockAttackEvent, attackerName: 'Goblin' });
            isBuffActive.mockReturnValue(true);

            const result = await handle(
                makeAction({ automation: { effect: 'ac_bonus' } }),
                makePlayerStats({ equipped: ['Shortsword'], equipment: [finesseWeapon] }),
                CAMPAIGN, MAP
            );

            expect(result).toEqual(infoPopupShape('Test Reaction', 'Test Reaction is already active.', AC_AUTO));
            expect(isBuffActive.mock.calls).toEqual([[HERO_NAME, 'Test Reaction', CAMPAIGN]]);
            expect(toggleBuff.mock.calls).toEqual([]);
            expect(addExpiration.mock.calls).toEqual([]);
            expect(addEntry.mock.calls).toEqual([]);
        });

        it.each([
            {
                title: 'damage rolled back via healing',
                attackEvent: { ...mockAttackEvent, rawDamage: 8, targetAc: 17 },
                setup: () => {
                    getCombatContext.mockReturnValue({ creatures: [{ name: HERO_NAME }] });
                    applyHealingToTarget.mockReturnValue({ actualHeal: 5, oldHp: 10, newHp: 15 });
                },
                expectedDescription: 'Test Reaction activated — +3 AC until start of your next turn. The attack misses! (Roll 19 < AC 20) — 5 HP healed.',
                expectContext: 1,
                expectHeal: 1,
            },
            {
                title: 'zero raw damage skips the context fetch entirely',
                attackEvent: { ...mockAttackEvent, rawDamage: 0, targetAc: 17 },
                setup: () => {},
                expectedDescription: 'Test Reaction activated — +3 AC until start of your next turn. The attack misses! (Roll 19 < AC 20)',
                expectContext: 0,
                expectHeal: 0,
            },
            {
                title: 'null combat context misses without healing',
                attackEvent: { ...mockAttackEvent, rawDamage: 8, targetAc: 17 },
                setup: () => { getCombatContext.mockReturnValue(null); },
                expectedDescription: 'Test Reaction activated — +3 AC until start of your next turn. The attack misses! (Roll 19 < AC 20)',
                expectContext: 1,
                expectHeal: 0,
            },
            {
                title: 'null heal result misses without healing',
                attackEvent: { ...mockAttackEvent, rawDamage: 8, targetAc: 17 },
                setup: () => {
                    getCombatContext.mockReturnValue({ creatures: [] });
                    applyHealingToTarget.mockReturnValue(null);
                },
                expectedDescription: 'Test Reaction activated — +3 AC until start of your next turn. The attack misses! (Roll 19 < AC 20)',
                expectContext: 1,
                expectHeal: 1,
            },
        ])('handleAcBonus miss reversal — $title', async (c) => {
            findAttackRollAgainstTarget.mockResolvedValue({ attackEvent: c.attackEvent, attackerName: 'Goblin' });
            c.setup();

            const result = await handle(
                makeAction({ automation: { effect: 'ac_bonus' } }),
                makePlayerStats({ equipped: ['Shortsword'], equipment: [finesseWeapon] }),
                CAMPAIGN, MAP
            );

            expect(result.payload.description).toBe(c.expectedDescription);
            expect(getCombatContext.mock.calls.length).toBe(c.expectContext);
            expect(applyHealingToTarget.mock.calls.length).toBe(c.expectHeal);
        });

        it('heal rollback targets the player with campaignName threading', async () => {
            findAttackRollAgainstTarget.mockResolvedValue({ attackEvent: { ...mockAttackEvent, targetAc: 17 }, attackerName: 'Goblin' });
            const cs = { creatures: [] };
            getCombatContext.mockReturnValue(cs);
            applyHealingToTarget.mockReturnValue({ actualHeal: 8, oldHp: 2, newHp: 10 });

            await handle(
                makeAction({ automation: { effect: 'ac_bonus' } }),
                makePlayerStats({ equipped: ['Shortsword'], equipment: [finesseWeapon] }),
                CAMPAIGN, MAP
            );

            expect(applyHealingToTarget.mock.calls).toEqual([[cs, HERO_NAME, 8, CAMPAIGN]]);
        });

        it.each([
            {
                title: 'undefined proficiency defaults to +0 AC',
                stats: makePlayerStats({ proficiency: undefined, equipped: ['Shortsword'], equipment: [finesseWeapon] }),
                expectIn: '+0 AC',
                expectAcBonus: 0,
            },
            {
                title: 'null targetAc renders the honest AC-unknown face (no "AC null", no hit verdict)',
                stats: makePlayerStats({ equipped: ['Shortsword'], equipment: [finesseWeapon] }),
                expectIn: 'The attack outcome could not be determined (AC unknown). (Roll 19 vs AC —)',
                expectAcBonus: 3,
                attackEvent: { ...mockAttackEvent, targetAc: null },
            },
        ])('handleAcBonus edge inputs — $title', async (c) => {
            findAttackRollAgainstTarget.mockResolvedValue({
                attackEvent: c.attackEvent || mockAttackEvent,
                attackerName: 'Goblin',
            });
            const result = await handle(makeAction({ automation: { effect: 'ac_bonus' } }), c.stats, CAMPAIGN, MAP);

            expect(result.payload.description).toContain(c.expectIn);
            expect(toggleBuff).toHaveBeenCalledWith(HERO_NAME, 'Test Reaction',
                expect.objectContaining({ effect: 'defensive_duelist', acBonus: c.expectAcBonus }), CAMPAIGN);
        });

        it('null targetAc — exact-string face: no fabricated AC, no verdict claim', async () => {
            findAttackRollAgainstTarget.mockResolvedValue({
                attackEvent: { ...mockAttackEvent, targetAc: null },
                attackerName: 'Goblin',
            });

            const result = await handle(
                makeAction({ automation: { effect: 'ac_bonus' } }),
                makePlayerStats({ equipped: ['Shortsword'], equipment: [finesseWeapon] }),
                CAMPAIGN, MAP
            );

            expect(result.payload.description).toBe(
                'Test Reaction activated — +3 AC until start of your next turn. The attack outcome could not be determined (AC unknown). (Roll 19 vs AC —)'
            );
        });
    });

    // ── handleLeapAside / handleVeer (shared mount gates) ──────
    // Both gate on mountName → player-incapacitated; only Leap Aside also
    // checks the mount's own conditions (the Veer activation census pins its
    // deliberate NON-read).

    const LEAP = { effect: 'zero_on_success_half_on_fail_for_mount', defaultName: 'Leap Aside', activeKey: 'leapAsideActive' };
    const VEER = { effect: 'redirect_attack_to_self', defaultName: 'Veer', activeKey: 'veerActive' };

    const mountAction = (feature, name) => {
        const action = makeAction({ automation: { effect: feature.effect } });
        if (name) action.name = name; else delete action.name;
        return action;
    };

    describe('mount-reaction gates', () => {
        it.each([
            {
                title: 'Leap Aside refuses when unmounted',
                feature: LEAP,
                setup: () => {},
                playerConditions: [],
                expected: 'Test Reaction requires you to be mounted. No mount is currently active.',
                // Gate-ORDER pin: refusal happens after the mountName read only.
                expectedReads: [[HERO_NAME, 'mountName', CAMPAIGN]],
            },
            {
                title: 'Veer refuses when unmounted',
                feature: VEER,
                setup: () => {},
                playerConditions: [],
                expected: 'Test Reaction requires you to be mounted. No mount is currently active.',
                expectedReads: [[HERO_NAME, 'mountName', CAMPAIGN]],
            },
            {
                title: 'Leap Aside refuses a player incapacitated (object format)',
                feature: LEAP,
                setup: () => { getRuntimeValue.mockImplementation((s, k) => k === 'mountName' ? 'Warhorse' : null); },
                playerConditions: [{ key: 'incapacitated' }],
                expected: 'Test Reaction requires you to not be Incapacitated.',
                // Mount-conditions channel never read once the player gate trips.
                expectedReads: [[HERO_NAME, 'mountName', CAMPAIGN]],
            },
            {
                title: 'Leap Aside refuses a player incapacitated (string format)',
                feature: LEAP,
                setup: () => { getRuntimeValue.mockImplementation((s, k) => k === 'mountName' ? 'Warhorse' : null); },
                playerConditions: ['incapacitated'],
                expected: 'Test Reaction requires you to not be Incapacitated.',
                expectedReads: [[HERO_NAME, 'mountName', CAMPAIGN]],
            },
            {
                title: 'Veer refuses a player incapacitated (object format)',
                feature: VEER,
                setup: () => { getRuntimeValue.mockImplementation((s, k) => k === 'mountName' ? 'Warhorse' : null); },
                playerConditions: [{ key: 'incapacitated' }],
                expected: 'Test Reaction requires you to not be Incapacitated.',
                expectedReads: [[HERO_NAME, 'mountName', CAMPAIGN]],
            },
            {
                title: 'Veer refuses a player incapacitated (string format)',
                feature: VEER,
                setup: () => { getRuntimeValue.mockImplementation((s, k) => k === 'mountName' ? 'Warhorse' : null); },
                playerConditions: ['incapacitated'],
                expected: 'Test Reaction requires you to not be Incapacitated.',
                expectedReads: [[HERO_NAME, 'mountName', CAMPAIGN]],
            },
            {
                title: 'Leap Aside refuses an incapacitated mount',
                feature: LEAP,
                setup: () => {
                    getRuntimeValue.mockImplementation((s, k) => {
                        if (k === 'mountName') return 'Warhorse';
                        if (k === 'conditions') return [{ key: 'incapacitated' }];
                        return null;
                    });
                },
                playerConditions: [],
                expected: 'Test Reaction requires your mount to not be Incapacitated.',
                expectedReads: [
                    [HERO_NAME, 'mountName', CAMPAIGN],
                    ['Warhorse', 'conditions', CAMPAIGN],
                ],
            },
        ])('$title', async (c) => {
            c.setup();
            const result = await handle(mountAction(c.feature, 'Test Reaction'), makePlayerStats({ conditions: c.playerConditions }), CAMPAIGN, MAP);

            expect(result).toEqual(infoPopupShape('Test Reaction', c.expected,
                { type: 'reaction_bonus', effect: c.feature.effect }));
            expect(getRuntimeValue.mock.calls).toEqual(c.expectedReads);
            // Zero-commit + zero-log census on every refusal.
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addEntry.mock.calls).toEqual([]);
        });
    });

    describe('mount-reaction activation', () => {
        it.each([
            {
                title: 'Leap Aside activates with clean mount conditions []',
                feature: LEAP,
                mountConditions: [],
                expectedPopup: 'Test Reaction activated for Warhorse. The mount takes no damage on a successful Dexterity saving throw, and only half damage on a failed save.',
                expectedSetArgs: [HERO_NAME, 'leapAsideActive', true, CAMPAIGN],
                expectedReads: [
                    [HERO_NAME, 'mountName', CAMPAIGN],
                    ['Warhorse', 'conditions', CAMPAIGN],
                ],
                // Log prose hardcodes "Leap Aside" while abilityName mirrors the
                // feature name — pinned as the handler's real bytes.
                expectedLogDescription: 'TestHero activated Leap Aside for Warhorse. Mount takes no damage on Dex save success, half on fail.',
            },
            {
                title: 'Leap Aside activates when mount conditions read null',
                feature: LEAP,
                mountConditions: null,
                expectedPopup: 'Test Reaction activated for Warhorse. The mount takes no damage on a successful Dexterity saving throw, and only half damage on a failed save.',
                expectedSetArgs: [HERO_NAME, 'leapAsideActive', true, CAMPAIGN],
                expectedReads: [
                    [HERO_NAME, 'mountName', CAMPAIGN],
                    ['Warhorse', 'conditions', CAMPAIGN],
                ],
                expectedLogDescription: 'TestHero activated Leap Aside for Warhorse. Mount takes no damage on Dex save success, half on fail.',
            },
            {
                title: 'Veer activates and never reads mount conditions',
                feature: VEER,
                mountConditions: [{ key: 'incapacitated' }],
                expectedPopup: 'Test Reaction activated for Warhorse. When an attack hits your mount, you can use your Reaction to force the attack to hit you instead.',
                expectedSetArgs: [HERO_NAME, 'veerActive', true, CAMPAIGN],
                // times(1)-style detector: the mount-conditions channel stays unread.
                expectedReads: [[HERO_NAME, 'mountName', CAMPAIGN]],
                expectedLogDescription: 'TestHero activated Veer for Warhorse. Attacks hitting the mount can be redirected to you.',
            },
        ])('$title', async (c) => {
            Date.now = () => FROZEN_NOW;
            getRuntimeValue.mockImplementation((scope, key) => {
                if (key === 'mountName') return 'Warhorse';
                if (key === 'conditions') return c.mountConditions;
                return null;
            });

            const result = await handle(mountAction(c.feature, 'Test Reaction'), makePlayerStats(), CAMPAIGN, MAP);

            expect(result).toEqual({
                ...infoPopupShape('Test Reaction', c.expectedPopup, { type: 'reaction_bonus', effect: c.feature.effect }),
                resolved: true, // ledger #21 Design I — activation flag set (committed use); resolution-leg pin
            });
            expect(getRuntimeValue.mock.calls).toEqual(c.expectedReads);
            expect(setRuntimeValue.mock.calls).toEqual([c.expectedSetArgs]);
            expect(addEntry.mock.calls).toEqual([[CAMPAIGN, {
                type: 'ability_use',
                characterName: HERO_NAME,
                abilityName: 'Test Reaction',
                description: c.expectedLogDescription,
                timestamp: FROZEN_NOW,
            }]]);
        });

        it.each([
            { title: 'Leap Aside keeps a custom name', feature: LEAP, fallback: 'Leap Aside' },
            { title: 'Veer keeps a custom name', feature: VEER, fallback: 'Veer' },
            { title: 'Leap Aside falls back when unnamed', feature: LEAP, fallback: 'Leap Aside', unnamed: true },
            { title: 'Veer falls back when unnamed', feature: VEER, fallback: 'Veer', unnamed: true },
        ])('feature naming — $title', async (c) => {
            getRuntimeValue.mockImplementation((scope, key) =>
                key === 'mountName' ? 'Warhorse' : key === 'conditions' ? [] : null);

            const result = await handle(mountAction(c.feature, c.unnamed ? null : 'Custom Name'), makePlayerStats(), CAMPAIGN, MAP);

            const expectedName = c.unnamed ? c.fallback : 'Custom Name';
            expect(result.payload.name).toBe(expectedName);
            expect(result.payload.description).toContain(expectedName);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                type: 'ability_use',
                characterName: HERO_NAME,
                abilityName: expectedName,
            }));
        });
    });
});
