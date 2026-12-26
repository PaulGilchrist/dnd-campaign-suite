// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CLA-158: Hand of Harm standalone reaction lane — the holder-targeted trigger
// creature_within_5ft_hits_on_attack_roll (registered reaction_damage in
// services/automation/index.js). The holder is the DEFENDER: the save target is
// lastAttack.attackerName (the attacker that hit the holder), gated by the #803
// attack-only rollType check (fail-closed), the identity checks, adjacency and
// the CLA-361 once-per-round round latch (a corrupt stored latch FAILS CLOSED:
// loud console.error, zero writes, no refusal row). Commit spends 1 Focus Point
// pre-modal (CLA-113, paid value — standalone RAW is never free; the Flurry
// free-harm leg lives in bonusAttacksHandler, a different module) and stamps
// the latch.
//
// TRIO map on reactionDamageHandler.js: THIS file owns the holder-hit save
// trigger; reactionDamageHandler.reactiveStrike.test.js owns FT-103
// creature_enters_reach_while_holding_polearm; reactionDamageHandler.test.js
// owns the generic save/no-save paths, Energy Redirection, CLA-297 Retaliation
// and the Mage Slayer/Guardian gates. Canonical sheds that STAY in the main
// file (do not trim there): the trigger-agnostic 'save success → zero damage,
// zero targetEffects' skip and the generic DC/listener/log pin.
// bonusAttacksHandler.cla144-flurry-healing-harm.test.js owns the Flurry-
// embedded harm leg inside bonusAttacksHandler.js (handleBonusAttacks never
// dispatches here).
//
// 2026-12-24 trim audit: 16 definitions / 21 runs → 5 definitions / 15 runs,
// coverage held or strengthened. The four same-rig commit tests (arms / FP
// charge / latch stamp / ability_use row) consolidated into ONE full fire-
// census (popup shape + exact listener config + exact write order + log row).
// The nine gate refusals folded into one it.each over the shared zero-write
// census (the corrupt-latch family keeps its own census — no refusal row
// there). Corrupt-latch rows 4→2: all four original raw values coerce
// identically through storedLatch.round (→ undefined → NaN); kept the NaN face
// plus the distinct {round: Infinity} record face an isNaN-only guard would
// leak. The two scaling rungs merged into one parameterized save-fail census.
// ADDED: the afterEach save-result sweep — fire-path tests register a window
// listener on the shared mock promptId and never dispatch, so a stray listener
// would double-fire applySaveFailureEffects on the next fail dispatch (the same
// promptId matches every rig here; previously masked by toHaveBeenCalledWith).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { handle } from './reactionDamageHandler.js';

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn((auto, playerStats) => {
        const mods = { WIS: 7, CON: 0 };
        return 8 + (mods[auto.saveAbility] || 0) + (playerStats.proficiency || 0);
    }),
    createSaveListener: vi.fn((_campaignName, _config) => ({
        promptId: 'hoh-prompt-id',
        promise: Promise.resolve({ success: true }),
    })),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 11, rolls: [3, 4, 4] })),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => undefined),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveTarget: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => ({ round: 1, creatures: [] })),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(() => 1),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(async () => ({ finalDamage: 11, newHp: 0 })),
    computeDamageAfterSave: vi.fn((raw, saveSuccess) => (saveSuccess ? 0 : raw)),
}));

vi.mock('../../../shared/abilityLookup.js', () => ({
    getAbilityModifier: vi.fn((_abilities, ability) => (ability === 'WIS' ? 7 : 0)),
}));

vi.mock('../../../combat/baseCombatActions.js', () => ({
    MELEE_REACH_FEET: 5,
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(),
}));

vi.mock('../../common/polearmUtils.js', () => ({
    isPolearmWeapon: vi.fn(async () => true),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn(async () => true),
}));

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../ui/logService.js');
const { findLastAttack } = await import('../../common/damageRollback.js');
const { createSaveListener } = await import('../../common/savePrompt.js');
const { applyDamageToTarget } = await import('../../../rules/combat/applyDamage.js');
const { isWithinRange } = await import('../../../rules/combat/rangeCheck.js');
const { rollExpression } = await import('../../../dice/diceRoller.js');
const { getCombatContext } = await import('../../../rules/combat/damageUtils.js');

const CAMPAIGN = 'test-campaign';

// Canonical 2024 classes.json Warrior of Mercy lv3 row (raw automation — the
// scaling map + saveDc:'ability' token are resolved at execution time).
const HOH_ROW = {
    name: 'Hand of Harm',
    automation: {
        type: 'reaction_damage',
        trigger: 'creature_within_5ft_hits_on_attack_roll',
        damageExpression: '1d6',
        damageType: 'Necrotic',
        saveType: 'CON',
        saveDc: 'ability',
        scaling: { 11: '2d6', 17: '3d6' },
        resourceCost: 'focus_point',
        alsoInflicts: 'disadvantage_next_attack',
        casting_time: '1 reaction',
    },
};

function makeMonk(overrides = {}) {
    return {
        name: 'Disciplined_Monk',
        level: 20,
        proficiency: 6,
        class: { name: 'Monk', class_levels: [{ level: 20, focus_points: 20 }] },
        abilities: [{ name: 'Wisdom', bonus: 7 }],
        ...overrides,
    };
}

function armedState(runtimeMap = {}) {
    getRuntimeValue.mockImplementation((_key, prop) => runtimeMap[prop]);
}

// A qualifying lastAttack record: an attack-roll hit AGAINST the holder by
// 'Bandit 1'. Overrides replace the face under test — attackEvent keys spread
// over the defaults (an explicit undefined rollType WINS, spreading last),
// record keys (attackerName/targetName) ride the rest.
function lastAttackRecord(overrides = {}) {
    const { attackEvent = {}, ...record } = overrides;
    findLastAttack.mockResolvedValue({
        attackEvent: { rollType: 'attack', hit: true, weaponType: 'melee', ...attackEvent },
        attackerName: 'Bandit 1',
        targetName: 'Disciplined_Monk',
        totalDamage: 9,
        damageTypes: ['Slashing'],
        ...record,
    });
}

async function flush() {
    await new Promise(r => setTimeout(r, 0));
}

beforeEach(() => {
    vi.resetAllMocks();
    setRuntimeValue.mockImplementation(async () => {});
    addEntry.mockResolvedValue(undefined);
    createSaveListener.mockReturnValue({ promptId: 'hoh-prompt-id', promise: Promise.resolve({ success: true }) });
    rollExpression.mockReturnValue({ total: 11, rolls: [3, 4, 4] });
    applyDamageToTarget.mockResolvedValue({ finalDamage: 11, newHp: 0 });
    isWithinRange.mockResolvedValue(true);
    getCombatContext.mockResolvedValue({ round: 1, creatures: [] });
    // Lane defaults: a qualifying attack record + an armed 20-FP bucket.
    lastAttackRecord();
    armedState({ focusPoints: 20 });
});

// The save branch registers a window 'save-result' listener keyed on the
// shared mock promptId; fire-path tests never dispatch, so this sweep drains
// any stray listener (success:true is side-effect-free and self-removing).
afterEach(() => {
    window.dispatchEvent(new CustomEvent('save-result', {
        detail: { promptId: 'hoh-prompt-id', success: true },
    }));
});

describe('CLA-158 Hand of Harm standalone reaction', () => {
    it('arms after a qualifying hit: CON save vs the holder WIS DC, target = the attacker, 1 FP spent, round latch stamped, full ability_use row', async () => {
        const result = await handle(HOH_ROW, makeMonk(), CAMPAIGN, null, []);

        // DC 21 = 8 + WIS 7 + prof 6 — the 'ability' token resolves to WIS for
        // a Monk (CLA-144), and the save targets the attacker from lastAttack.
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Hand of Harm',
                targetName: 'Bandit 1',
                description: 'Bandit 1 must make a CON saving throw (DC 21).',
                automation: HOH_ROW.automation,
            },
            resolved: true, // ledger #21 — save prompt armed (committed use)
        });
        expect(createSaveListener.mock.calls).toEqual([[
            CAMPAIGN,
            { targetName: 'Bandit 1', saveType: 'CON', saveDc: 21, attackerName: 'Disciplined_Monk' },
        ]]);
        // Commit order: the CLA-113 pre-modal FP spend, then the round latch —
        // and nothing else written.
        expect(setRuntimeValue.mock.calls).toEqual([
            ['Disciplined_Monk', 'focusPoints', 19, CAMPAIGN],
            ['Disciplined_Monk', '_Hand_of_Harm_usedRound', { round: 1, activeCreature: 'Disciplined_Monk' }, CAMPAIGN],
        ]);
        // Holder-lane-unique log row: the attacker-derived target in the
        // composed description (the main file's pin is promptId-only).
        expect(addEntry.mock.calls).toEqual([[
            CAMPAIGN,
            {
                type: 'ability_use',
                characterName: 'Disciplined_Monk',
                abilityName: 'Hand of Harm',
                description: 'Hand of Harm triggered — Bandit 1 must make CON save (DC 21)',
                promptId: 'hoh-prompt-id',
            },
        ]]);
    });

    // Every refusal face: the gate denies the press BEFORE any write — the
    // hand_of_harm_refused row, the popup, NO save prompt, ZERO runtime writes
    // (no FP spend, no latch stamp).
    it.each([
        { label: 'no recent attack', arm: () => findLastAttack.mockResolvedValue({ attackEvent: null, attackerName: null, targetName: null, totalDamage: 0 }), description: 'No recent attack' },
        // #803 rollType gate (owner ruling 2026-12-19): the trigger is
        // ATTACK-ONLY. The save lane stamps attackerName + targetName, so
        // WITHOUT the rollType gate a save record against the holder would
        // pass the self/target checks and fire Hand of Harm; a missing
        // rollType fails CLOSED on the same face.
        { label: 'a save-roll record (#803 rollType gate)', arm: () => lastAttackRecord({ attackEvent: { rollType: 'save' } }), description: 'No recent attack' },
        { label: 'a record with no rollType (fail-closed)', arm: () => lastAttackRecord({ attackEvent: { rollType: undefined } }), description: 'No recent attack' },
        { label: 'the last attack missed', arm: () => lastAttackRecord({ attackEvent: { hit: false } }), description: 'missed' },
        { label: 'the holder was not the target of the last attack', arm: () => lastAttackRecord({ targetName: 'ElderPaladin' }), description: 'not the target' },
        // Self-check lands BEFORE the target check: the fixture's target is
        // NOT the holder, so a target-first order would refuse 'not the
        // target' — the asserted copy pins the order.
        { label: "the attack was the holder's own (self-check before target check)", arm: () => lastAttackRecord({ attackerName: 'Disciplined_Monk', targetName: 'ElderPaladin' }), description: 'cannot trigger this reaction on yourself' },
        { label: 'a second press in the same round (Reaction spent)', arm: () => armedState({ focusPoints: 20, _Hand_of_Harm_usedRound: { round: 1, activeCreature: 'Disciplined_Monk' } }), description: 'already used Hand of Harm this round' },
        { label: 'the attacker is out of range (isWithinRange lenient seam)', arm: () => isWithinRange.mockResolvedValue(false), description: 'not within 5 feet' },
        { label: 'no Focus Points remaining', arm: () => armedState({ focusPoints: 0 }), description: 'No Focus Points remaining' },
    ])('refuses $label — refusal row, zero writes, no prompt armed', async ({ arm, description }) => {
        arm();

        const result = await handle(HOH_ROW, makeMonk(), CAMPAIGN, null, []);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain(description);
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'automation',
            automationType: 'hand_of_harm_refused',
        }));
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(setRuntimeValue.mock.calls).toEqual([]);
    });

    // corrupt-store FAIL-OPEN LATCH family (fixpass⚠#361 NaN-GATE family
    // precedent, dispatch 2026-12-16): a corrupt stored _Hand_of_Harm_usedRound
    // coerces to a non-finite usedRound through Number(), `NaN === currentRound`
    // is FALSE and the once-per-round gate would FAIL OPEN (same-round re-use —
    // a DECISION leak, not a NaN write). The guard FAILS CLOSED: loud
    // console.error, defect-naming popup, ZERO writes (no FP spend, no latch
    // stamp), NO hand_of_harm_refused row (a corrupt store is NOT an
    // already-used row). Two coercion faces: a non-record corrupt value (the
    // .round access reads undefined → NaN) and a record carrying a non-finite
    // round (the Infinity face an isNaN-only guard would leak).
    it.each([
        ['a corrupt stored value', 'abc'],
        ['a latch record with a non-finite round', { round: Infinity, activeCreature: 'Disciplined_Monk' }],
    ])('corrupt round latch (%s): refuses loudly with zero writes and no refusal row', async (_label, stored) => {
        armedState({ focusPoints: 20, _Hand_of_Harm_usedRound: stored });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(HOH_ROW, makeMonk(), CAMPAIGN, null, []);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('stored round latch is invalid');
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[reactionDamageHandler] Refusing holder-hit reaction — stored round latch is not a finite number:',
                'Disciplined_Monk', '_Hand_of_Harm_usedRound',
            );
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addEntry).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('re-arms on a new round: a previous-round latch does not block, and the stamp lands at the fresh round', async () => {
        armedState({ focusPoints: 20, _Hand_of_Harm_usedRound: { round: 1, activeCreature: 'Disciplined_Monk' } });
        getCombatContext.mockResolvedValue({ round: 2, creatures: [] });

        const result = await handle(HOH_ROW, makeMonk(), CAMPAIGN, null, []);

        expect(result.type).toBe('popup');
        expect(setRuntimeValue).toHaveBeenCalledWith('Disciplined_Monk', '_Hand_of_Harm_usedRound', { round: 2, activeCreature: 'Disciplined_Monk' }, CAMPAIGN);
    });

    // Save-fail commit leg at BOTH scaling rungs: the expression resolves at
    // execution time from the row's scaling map (lv11 → 2d6, lv20 → 3d6), the
    // full roll lands on the ATTACKER (the holder-lane target), and the
    // registered disadvantage_next_attack token commits its te row + the
    // registry-label condition log (fixpass#416 — the REAL getEffectDefinition
    // runs unmocked here).
    it.each([
        { level: 11, proficiency: 3, expression: '2d6' },
        { level: 20, proficiency: 6, expression: '3d6' },
    ])('save fail at lv$level: $expression scaled necrotic on the attacker + disadvantage te + condition log', async ({ level, proficiency, expression }) => {
        armedState({ focusPoints: 20, targetEffects: [] });
        getCombatContext.mockResolvedValue({
            round: 1,
            creatures: [{ name: 'Bandit 1', type: 'npc', currentHp: 11, maxHp: 11 }],
        });
        const monk = makeMonk({
            level,
            proficiency,
            class: { name: 'Monk', class_levels: [{ level, focus_points: level }] },
        });

        await handle(HOH_ROW, monk, CAMPAIGN, null, []);

        window.dispatchEvent(new CustomEvent('save-result', {
            detail: { promptId: 'hoh-prompt-id', success: false },
        }));
        await flush();

        expect(rollExpression).toHaveBeenCalledWith(expression);
        expect(applyDamageToTarget).toHaveBeenCalledWith(
            expect.objectContaining({ round: 1 }),
            'Bandit 1',
            11,
            ['Necrotic'],
            expect.objectContaining({ campaignName: CAMPAIGN, attackerName: 'Disciplined_Monk' }),
        );
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', expect.arrayContaining([
            expect.objectContaining({ target: 'Bandit 1', effect: 'disadvantage_next_attack', duration: 'until_used' }),
        ]), CAMPAIGN);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'condition',
            action: 'applied',
            condition: 'Disadv On Next Attack Roll',
        }));
    });
});