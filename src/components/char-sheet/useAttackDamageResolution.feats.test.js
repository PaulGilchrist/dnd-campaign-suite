// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * Feats lane (#298-#303 family): which FEAT passives actually DISPATCH at the
 * hook seam of resolveAttackDamage — real buildPipelineForAction() wiring,
 * mocked services. Step internals are owned by the co-located step tests and
 * this lane does NOT re-litigate them: shieldBash.test.js owns every gate
 * branch and both DC-resolution branches; crusher.test.js owns the latch
 * cycle, push payload, and enhanced-critical silences; slasher.test.js owns
 * the crit gate both faces; piercer.test.js owns the formula/die bytes and
 * non-crit silence; tavernBrawlerPush.test.js owns the unarmed condition and
 * exact latch-then-te tuples. What stays here is the seam's unique value:
 * positive dispatch per feat family against fixtures mirroring what
 * automationInfoBuilder collects from the authored 2024 feats.json rows, the
 * Shield Bash save-prompt consumer args and failed-save chooser at the seam,
 * and damage committing at Done while rider modals hold only their rider
 * (FT-074 lane, post
 * bug-sheet-attack-shield-bash-rider-drops-weapon-damage). The Charger row
 * is the file's only full-lane test: pause → applyRiderOption → resume with
 * the chosen die folded into the resumed formula.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useAttackDamageResolution from './useAttackDamageResolution.js';

// Mock audit: every entry below is imported by the transitively-loaded pipeline
// (steps/index → feature steps + attackRiderHandler) or guards real side effects
// (applyDamage network, savePromptSSE, log disk). Nothing else is stubbed.
// diceRoller: ONLY the two roll functions stay mocked (the deterministic table
// below); the real module spreads in so the pure guard canRollExpression stays
// real — shieldBash.js imports the REAL expression engine directly
// (automationExpressions.js:10), and its isRollableDiceFormula gate calls
// canRollExpression, which an incomplete mock would leave undefined. The real
// load side effect is the dev-only __forceNextD20 seam (diceRoller.js:31-37).
vi.mock('../../services/dice/diceRoller.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        rollExpression: vi.fn(),
        rollExpressionDoubled: vi.fn(),
    };
});

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getStore: vi.fn(() => new Map()),
    useSyncedState: vi.fn(() => [null, vi.fn()]),
    listeners: new Map(),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/automation/common/buffToggle.js', () => ({
    getActiveBuffs: vi.fn(),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    collectWeaponMastery: vi.fn(),
    evaluateAutoExpression: vi.fn(),
    hasTwoWeaponFighting: vi.fn(),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

vi.mock('../../services/rules/core/attackCalc.js', () => ({
    parseMagicItemName: vi.fn(),
}));

// Save seam mocked so no window-event timing is needed at this lane
// (savePrompt.js plumbing is owned by its own tests).
vi.mock('../../services/automation/common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 14),
    createSaveListener: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: {
        getAbilityLongName: vi.fn(),
        getName: vi.fn((name) => name),
        guid: vi.fn(() => 'test-prompt-id-12345'),
    },
    DEBUG_FORCE_CRIT: false,
}));

import { rollExpression, rollExpressionDoubled } from '../../services/dice/diceRoller.js';
import { getCombatContext, getTargetFromAttacker } from '../../services/rules/combat/damageUtils.js';
import { getCurrentCombatRound } from '../../services/encounters/combatData.js';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { getActiveBuffs } from '../../services/automation/common/buffToggle.js';
import { collectWeaponMastery, evaluateAutoExpression, hasTwoWeaponFighting } from '../../services/combat/automation/automationService.js';
import { parseMagicItemName } from '../../services/rules/core/attackCalc.js';
import { createSaveListener } from '../../services/automation/common/savePrompt.js';
import { addEntry } from '../../services/ui/logService.js';
import utils from '../../services/ui/utils.js';

// Deterministic mock dice keyed by exact expression — every pinned total below
// derives from this table; unknown expressions log a drift-guard error. The
// pipeline appends a ' [damageType]' tag to damage expressions before rolling
// ('1d8+5 [slashing]'), so the lookup strips the trailing tag — the guard
// still logs the ORIGINAL expression for anything genuinely unknown.
const stripDamageTag = (expr) => String(expr).replace(/\s*\[[^\]]*\]\s*$/, '');
const MOCK_DICE = {
    '1d8+5': { total: 11, rolls: [6], modifier: 5 },
    '1d8': { total: 6, rolls: [6], modifier: 0 },
    '1d4': { total: 3, rolls: [3], modifier: 0 },
};
const MOCK_DICE_DOUBLED = {
    '1d8': { total: 12, rolls: [6, 6], modifier: 0 },
    '1d8+5': { total: 17, rolls: [6, 6], modifier: 5 },
};

const mockCampaignName = 'test-campaign';
const attackerName = 'TestFighter';

const mockRollDamage = vi.fn();
const mockSetPopupHtml = vi.fn();
const mockBuildCtx = vi.fn(() => Promise.resolve({ targetName: 'Goblin' }));
const mockBuildCtxSync = vi.fn(() => Promise.resolve({ targetName: 'Goblin' }));

const modalState = {};
const mockSetModalState = vi.fn((updates) => {
    if (typeof updates === 'function') {
        return updates(modalState);
    }
    Object.assign(modalState, updates);
});

function makeStats(passives = [], overrides = {}) {
    return {
        name: attackerName,
        level: 20,
        abilities: [
            { name: 'Strength', bonus: 5 },
            { name: 'Dexterity', bonus: 2 },
        ],
        proficiency: 6,
        class: { name: 'Fighter', class_levels: [{ level: 20, rage_damage: 2 }] },
        automation: { actions: [], passives },
        inventory: { equipped: ['Shield'] },
        equipment: [{ name: 'Shield', equipment_category: 'Shield' }],
        ...overrides,
    };
}

function makeAttack(overrides = {}) {
    return {
        name: 'Longsword',
        damage: '1d8+5',
        damageType: 'Slashing',
        weaponType: 'melee',
        properties: [],
        ...overrides,
    };
}

function createCombatContext() {
    return {
        creatures: [
            { name: attackerName, type: 'player' },
            { name: 'Goblin', type: 'npc' },
        ],
    };
}

// Campaign runtime backed by a Map so latch round-trips are real reads/writes.
function useKeyValueStore(seed = {}) {
    const store = new Map(Object.entries(seed));
    getRuntimeValue.mockImplementation((name, key) => store.get(`${name}:${key}`) ?? null);
    setRuntimeValue.mockImplementation((name, key, value) => {
        if (value === null || value === undefined) store.delete(`${name}:${key}`);
        else store.set(`${name}:${key}`, value);
        return Promise.resolve();
    });
    return store;
}

function UseAttackDamageResolution(overrides = {}) {
    return useAttackDamageResolution({
        playerStats: makeStats(),
        campaignName: mockCampaignName,
        mapName: null,
        popupHtml: null,
        setPopupHtml: mockSetPopupHtml,
        rollDamage: mockRollDamage,
        buildCtx: mockBuildCtx,
        buildCtxSync: mockBuildCtxSync,
        modalState,
        setModalState: mockSetModalState,
        pendingDamageRef: { current: null },
        ...overrides,
    });
}

function tick() {
    return new Promise((r) => setTimeout(r, 0));
}

const callsForKey = (key) => setRuntimeValue.mock.calls.filter((c) => c[1] === key);
const writtenEffects = () => callsForKey('targetEffects').flatMap((c) => c[2]);

const playerMeleeHit = {
    hit: true,
    attackerName: attackerName,
    weaponType: 'melee',
    targetName: 'Goblin',
};

describe('useAttackDamageResolution - feats', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        rollExpression.mockImplementation((expr) => {
            const result = MOCK_DICE[stripDamageTag(expr)];
            if (!result) console.error(`[feats-test] unexpected roll expression: ${expr}`);
            return result || { total: 5, rolls: [5], modifier: 0 };
        });
        rollExpressionDoubled.mockImplementation((expr) => {
            const result = MOCK_DICE_DOUBLED[stripDamageTag(expr)];
            if (!result) console.error(`[feats-test] unexpected doubled roll expression: ${expr}`);
            return result || { total: 10, rolls: [5, 5], modifier: 0 };
        });
        getRuntimeValue.mockReturnValue(null);
        setRuntimeValue.mockReturnValue(undefined);
        getActiveBuffs.mockReturnValue([]);
        hasTwoWeaponFighting.mockReturnValue(false);
        collectWeaponMastery.mockReturnValue({ baseMastery: null, extraMasteries: [] });
        evaluateAutoExpression.mockReturnValue(5);
        getCombatContext.mockResolvedValue(createCombatContext());
        getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
        getCurrentCombatRound.mockReturnValue(1);
        parseMagicItemName.mockImplementation((name) => ({ baseName: name }));
        createSaveListener.mockReturnValue({
            promptId: 'test-prompt-id-12345',
            promise: Promise.resolve({ success: false, roll: 5, total: 8, saveBonus: 3 }),
        });
        addEntry.mockResolvedValue(undefined);
        utils.getAbilityLongName.mockImplementation((a) => a);
        utils.getName.mockImplementation((name) => name);
        utils.guid.mockReturnValue('test-prompt-id-12345');
        mockBuildCtx.mockReturnValue(Promise.resolve({ targetName: 'Goblin' }));
        mockBuildCtxSync.mockReturnValue(Promise.resolve({ targetName: 'Goblin' }));
        Object.keys(modalState).forEach((key) => delete modalState[key]);
    });

    afterEach(() => {
        Object.keys(modalState).forEach((key) => delete modalState[key]);
    });

    describe('Shield Master', () => {
        // The only authored Shield Bash row in the rule data (2024 feats.json,
        // "Shield Bash" benefit) collects into the passive shape pinned below —
        // the automationInfoBuilder attack_rider output (attack.js:136-173):
        // trigger + push_or_prone + oncePerTurn + the synthesized {Push, Prone}
        // option set (fixpass#1222 face (a) — the book's "your choice" set; was
        // Prone-only since batch e385d0a85) + the row's saveDcExpression HOISTED
        // TO THE TOP LEVEL (attack.js:166 — collected passives carry NO
        // .automation sub-object). shieldBash.js imports the REAL expression
        // engine directly (automationExpressions.js:10), so the real-data path
        // is the data-driven branch: '8 + STR modifier + proficiency_bonus'
        // evaluates against the fixture stats (STR +5, PB +6) to 19. The
        // 8+STR+PB fallback serves custom riders that author NO expression only
        // — shieldBash.js:45-47: "no repo-data row reaches this resolver
        // without one" — and both branches coincide at 19 for this row by
        // design (ruling 13b keeps the expression rules-correct); branch bytes
        // are owned by shieldBash.test.js. Gate refusals
        // (attacker/shield/range/oncePerTurn) stay there too — this seam pins
        // the real shape's dispatch, the expression-driven DC on the save-prompt
        // consumer args, plus FT-074: the triggering hit's weapon damage
        // commits synchronously at Done while the open chooser may only hold
        // the push/prone rider, never the base damage (exactly one rollDamage —
        // bug-sheet-attack-shield-bash-rider-drops-weapon-damage).
        it('the authored 2024 shape drives the STR save DC from the row saveDcExpression (real engine → 19) and opens the chooser on a failed save', async () => {
            getRuntimeValue.mockImplementation((_name, key) =>
                key === 'lastAttack' ? { ...playerMeleeHit } : null
            );
            const { resolveAttackDamage } = UseAttackDamageResolution({
                playerStats: makeStats([{
                    type: 'attack_rider',
                    name: 'Shield Bash',
                    trigger: 'melee_hit_with_shield_equipped',
                    effect: 'push_or_prone',
                    options: [
                        { name: 'Push', effect: 'push', value: 5 },
                        { name: 'Prone', effect: 'prone', saveType: 'STR', saveDc: 'ability', saveAbility: 'STR' },
                    ],
                    oncePerTurn: true,
                    saveType: 'STR',
                    // The collector hoists the row's automation.saveDcExpression
                    // to the passive's top level (attack.js:166) — the real
                    // shape real data reaches.
                    saveDcExpression: '8 + STR modifier + proficiency_bonus',
                }]),
            });

            await resolveAttackDamage(makeAttack(), { hit: true });
            await tick();

            expect(createSaveListener).toHaveBeenCalledWith(
                mockCampaignName,
                expect.objectContaining({
                    targetName: 'Goblin',
                    saveType: 'STR',
                    saveDc: 19, // the row's saveDcExpression through the REAL engine: 8 + STR 5 + PB 6
                    dcSuccess: false,
                    sourceName: 'Shield Bash',
                })
            );
            expect(modalState.shieldBashModal).toEqual(
                expect.objectContaining({ targetName: 'Goblin', saveDc: 19 })
            );
            expect(mockRollDamage).toHaveBeenCalledTimes(1);
        });
    });

    describe('Enhanced critical (Crusher/Slasher)', () => {
        // Step internals (effect/expiration/log bytes, non-crit silence) are
        // owned by crusher.test.js and slasher.test.js; these rows pin the
        // seam's unique value: the real pipeline dispatches each feat family's
        // conditional_advantage passive on its crit trigger, and the feat gate
        // never blocks the weapon damage itself.
        it.each([
            {
                branch: 'bludgeoning crit rides advantage onto the target',
                passiveName: 'Crusher Enhanced Critical',
                trigger: 'critical_hit_bludgeoning',
                attack: { name: 'Warhammer', damageType: 'Bludgeoning' },
                expectedEffect: 'crusher_enhanced_critical',
            },
            {
                branch: 'slashing crit rides disadvantage onto the target',
                passiveName: 'Slasher Enhanced Critical',
                trigger: 'critical_hit_slashing',
                attack: {},
                expectedEffect: 'slasher_enhanced_critical',
            },
        ])('$branch', async ({ passiveName, trigger, attack, expectedEffect }) => {
            const { resolveAttackDamage } = UseAttackDamageResolution({
                playerStats: makeStats([{
                    type: 'conditional_advantage',
                    trigger,
                    name: passiveName,
                }]),
                popupHtml: { isCrit: true },
            });

            await resolveAttackDamage(makeAttack(attack), { hit: true });
            await tick();

            const effects = writtenEffects().filter((e) => e.source === passiveName);
            expect(effects).toEqual([{
                target: 'Goblin',
                source: passiveName,
                effect: expectedEffect,
                duration: 'until_start_of_next_turn',
            }]);
            // Positive leg: the feat gate never blocks the weapon damage itself.
            expect(mockRollDamage).toHaveBeenCalledTimes(1);
        });
    });

    describe('Piercer', () => {
        // Step internals (formula/total/rolls/critLabels bytes, die-size parsing,
        // non-crit silence) are owned by piercer.test.js; this row pins the seam:
        // the real pipeline dispatches the damage_bonus passive on a piercing
        // crit and the bonus-die token rides the resumed formula.
        it('piercing crit rides a bonus weapon die onto the formula', async () => {
            const { resolveAttackDamage } = UseAttackDamageResolution({
                playerStats: makeStats([{
                    type: 'damage_bonus',
                    trigger: 'critical_hit_piercing',
                    diceType: 'weapon_die',
                    name: 'Piercer Critical',
                }]),
                popupHtml: { isCrit: true },
            });

            await resolveAttackDamage(makeAttack({ name: 'Rapier', damageType: 'Piercing' }), { hit: true });
            await tick();

            expect(mockRollDamage).toHaveBeenCalledTimes(1);
            // Bonus die VALUE is Math.random() inside the step — pin the token only.
            expect(mockRollDamage.mock.calls[0][0].formula).toContain('plus 1d8 [Enhanced Critical]');
        });
    });

    describe('Tavern Brawler', () => {
        // Unarmed/armed condition gate and the exact latch-then-te tuples are
        // owned by tavernBrawlerPush.test.js; here the seam proves the
        // effect-keyed passive (the shape automationInfoBuilder collects from
        // the 2024 feats.json Tavern Brawler row) dispatches through the real
        // pipeline and the MA-0079 push marker + latch survive real wiring.
        it('unarmed strike lands the MA-0079 push marker through the seam', async () => {
            const { resolveAttackDamage } = UseAttackDamageResolution({
                playerStats: makeStats([{
                    type: 'passive_rule',
                    name: 'Tavern Brawler Push',
                    effect: 'tavern_brawler_push',
                    oncePerTurn: true,
                }]),
            });

            await resolveAttackDamage(
                makeAttack({ name: 'Unarmed Strike', damage: '1d4', damageType: 'Bludgeoning', weaponType: 'unarmed' }),
                { hit: true }
            );
            await tick();

            expect(writtenEffects().filter((e) => e.source === attackerName && e.effect === 'push')).toEqual([
                { target: 'Goblin', source: attackerName, effect: 'push', value: 5, duration: 'instant' },
            ]);
            // #1062 fix#363: seam pins PRESENCE-once only — the exact latch-value
            // tuple and the latch-then-te ordering are byte-owned at the push
            // lane, tavernBrawlerPush.test.js (pair-split table #1061).
            expect(callsForKey('_Tavern_Brawler_Push_UsedRound')).toHaveLength(1);
            expect(mockRollDamage).toHaveBeenCalledTimes(1);
        });
    });

    describe('Charger', () => {
        it('pauses with the Charge Attack modal, then folds the chosen 1d8 into the resumed roll', async () => {
            const store = useKeyValueStore({
                'campaign:lastAttack': { ...playerMeleeHit },
            });
            const stats = makeStats([{
                type: 'attack_rider',
                trigger: 'melee_hit_after_10ft_charge',
                chooseOne: true,
                oncePerTurn: true,
                name: 'Charge Attack',
                options: [
                    { name: 'Damage Bonus', effect: 'damage_bonus', damageExpression: '1d8' },
                    { name: 'Push 10 ft', effect: 'push', value: 10, sizeLimit: 'one_size_larger' },
                ],
            }]);
            const { resolveAttackDamage, resumeAttackPipeline } = UseAttackDamageResolution({ playerStats: stats });

            await resolveAttackDamage(makeAttack(), { hit: true });
            await tick();

            expect(modalState.attackRiderModal).toEqual(
                expect.objectContaining({ targetName: 'Goblin' })
            );
            expect(modalState.attackRiderModal.action.name).toBe('Charge Attack');
            // No choice yet: nothing pushed, nothing latched, damage stalled.
            expect(writtenEffects()).toHaveLength(0);
            expect(mockRollDamage).not.toHaveBeenCalled();

            const { applyRiderOption } = await import('../../services/automation/handlers/combat/attackRiderHandler.js');
            await applyRiderOption(modalState.attackRiderModal.action, stats, mockCampaignName, 'Goblin', ['Damage Bonus']);

            expect(store.get('campaign:targetEffects')).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        source: attackerName,
                        effect: 'damage_bonus',
                        damageExpression: '1d8',
                    }),
                ])
            );
            // FT-074 latch owner recipe: { round, activeCreature } stamped by markOncePerTurn.
            expect(store.get(`${attackerName}:_Charge_Attack_usedRound`)).toEqual({
                round: 1,
                activeCreature: attackerName,
            });

            await resumeAttackPipeline();
            await tick();

            expect(mockRollDamage).toHaveBeenCalledTimes(1);
            expect(mockRollDamage.mock.calls[0][0].formula).toContain(' + 1d8 [Charge Attack]');
        });
    });
});