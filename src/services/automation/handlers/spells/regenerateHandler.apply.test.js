// @maintained-by-ai 2026-10-16
// ── regenerate QUARTET lane #1947 .apply — applyRegenerateEffect application ─────
// Seam map lives in regenerateHandler.active.test.js header (#1946). Lanes:
//   #1946 .active — load guard (isRegenerateActive dead export DELETED from
//                          source 2026-12-14; predicate describe removed there
//                          earlier per #1916).
//   #1947 .apply  (this) — expression resolution, HP source resolution (runtime vs
//                          combatSummary), max-HP clamp, applyHealingToTarget
//                          delegation, logs, regenerate stamp, regenerateActive pin.
//   #1948 .sp096  — PC 1/1-placeholder fix locks incl. applyResult consumption
//                          (mock returns {actualHeal,newHp} there; this lane keeps
//                          the undefined-applyResult fallback path — no overlap).
//   #1949 .test   — RETIRED 2026-12-22 (S45 dead-registry-arm removal,
//                   fixpass#1130): handle() orchestration pins deleted with
//                   the face; see the seam map in regenerateHandler.active.
//                   test.js.
//
// Export liveness re-verified 2026-10-16 (grep incl. string dispatch);
// handle leg RE-VERIFIED 2026-12-22 by fixpass#1130 S45:
//   applyRegenerateEffect — LIVE: index.js imports + re-exports it; sole
//   production consumer is regenerateService.js confirmRegenerate (the modal
//   lane's target-selection confirm). isRegenerateActive — DELETED
//   2026-12-14 (dead, per #1946 header); every live 'regenerateActive' reader
//   (turnStartEffects, restRules short/long, useInitiativeEffects,
//   clearExpirationEffects) reads the
//   runtime key directly, so THIS file's flag-write pin is the subject's only
//   forward-contract pin for the key. Strengthened to an exact one-write table.
//
// abilities-ARRAY audit: honest verdict — no bug class in this subject.
//   applyRegenerateEffect reads only playerStats.name (the resolver's
//   playerStats.hitPoints fallback tails were RETIRED by the healer-frame
//   census fix — resolveRegenerateMaxHp no longer reads playerStats at all)
//   and forwards the object untouched to the mocked evaluateAutoExpression;
//   the array fixture is inert here.
// diceRoller is un-mocked: every numeric-mock test still returns a number from
// evaluateAutoExpression (rollExpression never reached), and the S63 roll-junk
// pin exercises the REAL rollExpression honest-null path (#945 — 'banana'
// parses to null, no dice randomness).
//
// Trims applied this pass (33 -> 21 its):
//   • 3x input-validation its -> 1 (single falsy-guard branch; table loop).
//   • 2x loose 'default to 33' its -> 1 exact '= 33' popup pin (the only surface
//     where the un-clamped default is visible; old version passed with any >=2).
//   • 'use evaluated result as heal amount' — misnomer, amount was clamped (2);
//     same min() path as the healing-cap block.
//   • Orc no-runtime cap — same storedHp-null branch as Goblin null-fallback.
//   • 'fall back to playerStats.hitPoints when creature has no currentHp' —
//     did not test its name (maxHp resolved from creature.maxHp); outcome
//     (zero-heal at full) pinned by the at-max test.
//   • actualHeal-0 return-value dup of at-max test (popup assert folded in).
//   • 'popup description contains' x2 — substrings of the full-string popupText
//     pinned via EXPECTED_POPUP_TEXT in the automation_info test.
//   • self-heal source test — zero discriminating power (entry.sourceName is
//     undefined on ability_use, so the || fell back to characterName, which holds
//     for every target).
//   • dedupe + other-target badge filters -> one exact-output-table test pinning
//     both operands of the filter predicate.
//   • null targetEffects — same '|| [] || isArray' one-liner as non-array case.
// ──────────────────────────────────────────────────────────────────────────────
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../combat/automation/automationExpressions.js', () => ({
    evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

import { applyRegenerateEffect } from './regenerateHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { addEntry } from '../../../ui/logService.js';

const campaignName = 'TestCampaign';
const casterName = 'Cleric1';

const baseCombatSummary = {
    creatures: [
        { name: 'Goblin', type: 'monster', maxHp: 7, currentHp: 3 },
        { name: 'Orc', type: 'monster', maxHp: 15, currentHp: 10 },
        { name: casterName, type: 'player', maxHp: 50, currentHp: 25 },
    ],
};

function makeAction(overrides = {}) {
    return {
        name: 'Regenerate',
        automation: overrides.automation || {},
        // Fixture migrated with the S132/fixpass#1219 guard (S49-style
        // migration owed alongside the guard — #1158 §8 idiom): the base now
        // authors the DISK-FAITHFUL shape (both editions' rows carry
        // heal_at_slot_level {'7': '4d8 + 15'} at level 7 — sp096.test.js:80
        // twin). The pre-migration fixture authored NO ladder and rode the
        // retired `return '4d8 + 15'` no-ladder constant for every
        // no-override call; that face now refuses (pinned in 'healing
        // calculation'). Overrides still replace the ladder wholesale.
        spell: { name: 'Regenerate', range: 'Touch', level: 7, heal_at_slot_level: { '7': '4d8 + 15' }, ...overrides.spell },
    };
}

function makeCaster() {
    return { name: casterName, level: 7, proficiency: 4, abilities: [{ name: 'Wisdom', bonus: 3 }], hitPoints: 50 };
}

function applyEffect(targetName, actionOverrides = {}, runtimeOverrides = {}) {
    getCombatSummary.mockReturnValue(baseCombatSummary);
    getRuntimeValue.mockImplementation((scope, key) => {
        if (key === 'targetEffects') return runtimeOverrides.targetEffects ?? [];
        if (key === 'currentHitPoints') return runtimeOverrides.currentHitPoints ?? null;
        return null;
    });
    return applyRegenerateEffect(makeAction(actionOverrides), makeCaster(), campaignName, null, targetName);
}

// Handler-composed popupText for the standard scenario: roll 10, Goblin 3/7
// runtime-HP-missing -> clamped heal 4. Reused across popup + log full-string pins.
const heal10Text = 'Regained 4 HP (rolled 4d8 + 15 = 10)';
const EXPECTED_POPUP_TEXT = `Regenerate on Goblin: ${heal10Text}. Target gains 1 HP per turn and is restored to full HP when the effect ends.`;

describe('applyRegenerateEffect', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        evaluateAutoExpression.mockReturnValue(18);
    });

    describe('input validation', () => {
        it('should return null for any falsy targetName (guard runs before any roll or write)', async () => {
            for (const targetName of [null, undefined, '']) {
                const result = await applyRegenerateEffect(makeAction(), { name: casterName }, campaignName, null, targetName);
                expect(result).toBeNull();
            }
            expect(evaluateAutoExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it('Class A #1072: a ladder-authored row with NO level refuses — null, loud console.error, zero rolls/writes', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            // Built inline: makeAction's spell merge always carries level 7; the
            // corrupt face is a row that authors a heal ladder but NO level — the
            // retired `|| 7` tail used to fabricate the base rung into the lookup.
            const result = await applyRegenerateEffect(
                { name: 'Regenerate', automation: {}, spell: { name: 'Regenerate', heal_at_slot_level: { '7': '4d8 + 15' } } },
                { name: casterName }, campaignName, null, 'Goblin',
            );
            expect(result).toBeNull();
            expect(errorSpy).toHaveBeenCalledTimes(1);
            expect(errorSpy.mock.calls[0][0]).toContain('regenerate');
            expect(evaluateAutoExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            errorSpy.mockRestore();
        });
    });

    describe('healing calculation', () => {
        // Flipped to the strongest form by S132/fixpass#1219 (Class A B5-13
        // no-fallback law — S28/falseLife #1088-S4 precedent): the retired
        // `if (!healAtSlotLevel) return '4d8 + 15'` constant FABRICATED the
        // book-true base expression onto a ladderless corrupt row and healed +
        // logged it (real hp_change/ability_use/spell_effect rows + popup
        // claim — the `return 33` write consequence, #1155). The resolver now
        // refuses: loud console.error + null + ZERO writes. The no-ladder face
        // is authored EXPLICITLY (the base fixture carries the disk-faithful
        // ladder; `heal_at_slot_level: undefined` is the sibling-lane idiom —
        // massCureWoundsHandler.test.js:243). Mutant: restore the constant →
        // '4d8 + 15' rolls + heals + logs → every not-call assertion reddens.
        it('Class A #1219: a ladderless row refuses — null, loud console.error, zero writes (no fabricated constant)', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await applyEffect('Goblin', { spell: { name: 'Regenerate', heal_at_slot_level: undefined } }, { currentHitPoints: 5 });
                expect(result).toBeNull();
                expect(errorSpy).toHaveBeenCalledTimes(1);
                expect(errorSpy.mock.calls[0][0]).toBe('[regenerate] resolveInitialHealExpression: refusing — the spell row authors no heal_at_slot_level ladder, so no rung exists for the cast slot (a fabricated heal expression is forbidden); corrupt spell row {"name":"Regenerate","range":"Touch","level":7} (developer/data issue — console-only per family law). No heal, no stamp, no log row.');
                expect(evaluateAutoExpression).not.toHaveBeenCalled();
                expect(getCombatSummary).not.toHaveBeenCalled();
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                errorSpy.mockRestore();
            }
        });

        it('should use heal_at_slot_level expression when available at current slot', async () => {
            await applyEffect('Goblin', { spell: { level: 7, heal_at_slot_level: { '7': '6d8 + 20' } } }, { currentHitPoints: 5 });
            expect(evaluateAutoExpression).toHaveBeenCalledWith('6d8 + 20', expect.any(Object));
        });

        // Flipped to the strongest form by S132/fixpass#1219: the retired
        // highest-key adjacent-rung read FABRICATED the ADJACENT rung ('3d8 +
        // 10') onto a slot whose rung does not exist — the exact "no rung for
        // the input" face the S28/falseLife precedent refuses. The resolver now
        // refuses: loud console.error naming the slot + the authored keys +
        // ZERO writes. Mutant: restore the adjacent read → '3d8 + 10' rolls +
        // heals → the not-call assertions + the refusal message redden.
        it('Class A #1219: a slot with no rung refuses — null, loud console.error, zero writes (no adjacent-rung read)', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await applyEffect('Goblin', { spell: { level: 7, heal_at_slot_level: { '5': '3d8 + 10' } } }, { currentHitPoints: 5 });
                expect(result).toBeNull();
                expect(errorSpy).toHaveBeenCalledTimes(1);
                expect(errorSpy.mock.calls[0][0]).toBe('[regenerate] resolveInitialHealExpression: refusing — heal_at_slot_level[7] carries no usable rung (authored keys: 5; a fabricated adjacent rung or constant is forbidden); corrupt spell row {"name":"Regenerate","range":"Touch","level":7,"heal_at_slot_level":{"5":"3d8 + 10"}} (developer/data issue — console-only per family law). No heal, no stamp, no log row.');
                expect(evaluateAutoExpression).not.toHaveBeenCalled();
                expect(getCombatSummary).not.toHaveBeenCalled();
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                errorSpy.mockRestore();
            }
        });

        // Added by S132/fixpass#1219 — the falsy-rung face the retired
        // `|| '4d8 + 15'` tail fabricated through: a rung EXISTS for the slot
        // but its value is corrupt-falsy. The resolver refuses rather than
        // substituting the book constant. Mutant: restore the tail →
        // '' || '4d8 + 15' → the constant rolls + heals → the not-call
        // assertions redden.
        it('Class A #1219: a falsy rung refuses — null, loud console.error, zero writes (no constant substitution)', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await applyEffect('Goblin', { spell: { level: 7, heal_at_slot_level: { '7': '' } } }, { currentHitPoints: 5 });
                expect(result).toBeNull();
                expect(errorSpy).toHaveBeenCalledTimes(1);
                expect(errorSpy.mock.calls[0][0]).toBe('[regenerate] resolveInitialHealExpression: refusing — heal_at_slot_level[7] carries no usable rung (authored keys: 7; a fabricated adjacent rung or constant is forbidden); corrupt spell row {"name":"Regenerate","range":"Touch","level":7,"heal_at_slot_level":{"7":""}} (developer/data issue — console-only per family law). No heal, no stamp, no log row.');
                expect(evaluateAutoExpression).not.toHaveBeenCalled();
                expect(getCombatSummary).not.toHaveBeenCalled();
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                errorSpy.mockRestore();
            }
        });

        // Flipped to the strongest form by S63/fixpass#1155 (Class A B5-13
        // no-fallback law): the retired `return 33` tail FABRICATED the AVERAGE
        // of the book's 4d8+15 (no edition states a fixed value — PHB'14 p.271
        // / PHB'24 p.311 author the expression) onto a corrupt evaluation and
        // healed/logged it. The guard now refuses: loud console.error + null +
        // ZERO writes; '33' appears nowhere. Exact-message pins per this file's
        // landed strongest-form idiom (:373/:410/:430).
        it('Class A #1155: a non-positive evaluated heal refuses — null, loud console.error, zero writes (0 and negative legs)', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                evaluateAutoExpression.mockReturnValue(0);
                const result = await applyEffect('Goblin', {}, { currentHitPoints: 5 });
                expect(result).toBeNull();
                expect(errorSpy).toHaveBeenCalledTimes(1);
                expect(errorSpy.mock.calls[0][0]).toBe('[regenerate] resolveRegenerateHealAmount: heal expression "4d8 + 15" did not resolve to a finite positive heal amount (got 0) — refusing to fabricate one; corrupt spell expression face (developer/data issue — console-only per family law). No heal, no stamp, no log row.');
                expect(getCombatSummary).not.toHaveBeenCalled();
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();

                evaluateAutoExpression.mockReturnValue(-5);
                const result2 = await applyEffect('Goblin', {}, { currentHitPoints: 5 });
                expect(result2).toBeNull();
                expect(errorSpy).toHaveBeenCalledTimes(2);
                expect(errorSpy.mock.calls[1][0]).toContain('(got -5)');
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                errorSpy.mockRestore();
            }
        });

        // S63 leg B (previously unpinned — the retired tail fabricated 33 here
        // too): production-faithful topology — the corrupt LADDER VALUE itself
        // is the junk string; resolveInitialHealExpression forwards it, the
        // mocked evaluateAutoExpression echoes it (its real behavior for a
        // non-arithmetic string), and the REAL rollExpression honest-nulls
        // (#945); diceRoller stays un-mocked.
        it('Class A #1155: an unrollable dice string refuses — null, loud console.error, zero writes (roll-junk leg)', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                evaluateAutoExpression.mockImplementation(expr => expr);
                const result = await applyEffect('Goblin', { spell: { level: 7, heal_at_slot_level: { '7': 'banana' } } }, { currentHitPoints: 5 });
                expect(result).toBeNull();
                expect(errorSpy).toHaveBeenCalledTimes(1);
                expect(errorSpy.mock.calls[0][0]).toBe('[regenerate] resolveRegenerateHealAmount: heal expression "banana" did not resolve to a finite positive heal amount (got null) — refusing to fabricate one; corrupt spell expression face (developer/data issue — console-only per family law). No heal, no stamp, no log row.');
                expect(getCombatSummary).not.toHaveBeenCalled();
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                errorSpy.mockRestore();
            }
        });
    });

    describe('healing cap at max HP', () => {
        it('should cap healing so target does not exceed maxHp', async () => {
            evaluateAutoExpression.mockReturnValue(25);
            await applyEffect('Goblin', {}, { currentHitPoints: 6 });
            expect(applyHealingToTarget).toHaveBeenCalledWith(baseCombatSummary, 'Goblin', 1, campaignName);
        });

        it('should skip applyHealingToTarget and still return popup when target is already at max HP', async () => {
            evaluateAutoExpression.mockReturnValue(25);
            const result = await applyEffect('Goblin', {}, { currentHitPoints: 7 });
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(result.type).toBe('popup');
        });
    });

    describe('HP source resolution', () => {
        it('should use runtime currentHitPoints when stored', async () => {
            evaluateAutoExpression.mockReturnValue(50);
            await applyEffect('Goblin', {}, { currentHitPoints: 2 });
            expect(applyHealingToTarget).toHaveBeenCalledWith(baseCombatSummary, 'Goblin', 5, campaignName);
        });

        it('should fall back to creature.currentHp when runtime is null', async () => {
            evaluateAutoExpression.mockReturnValue(50);
            await applyEffect('Goblin', {}, { currentHitPoints: null });
            expect(applyHealingToTarget).toHaveBeenCalledWith(baseCombatSummary, 'Goblin', 4, campaignName);
        });

        it('should fall back to creature.currentHp when runtime is empty string', async () => {
            evaluateAutoExpression.mockReturnValue(50);
            await applyEffect('Goblin', {}, { currentHitPoints: '' });
            expect(applyHealingToTarget).toHaveBeenCalledWith(baseCombatSummary, 'Goblin', 4, campaignName);
        });
    });

    describe('regenerateActive flag', () => {
        // ONLY flag-write pin in the subject (isRegenerateActive predicate was
        // removed as dead in #1946). Exact one-write table — the runtime key's
        // forward contract for turnStartEffects/restRules/clearExpiration readers.
        it('should write regenerateActive=true to the target exactly once', async () => {
            evaluateAutoExpression.mockReturnValue(10);
            await applyEffect('Goblin');
            const flagWrites = setRuntimeValue.mock.calls.filter(([, key]) => key === 'regenerateActive');
            expect(flagWrites).toEqual([['Goblin', 'regenerateActive', true, campaignName]]);
        });
    });

    describe('targetEffects badge registration', () => {
        it('should stamp exactly one {target, effect, source} regenerate entry on a clean registry', async () => {
            evaluateAutoExpression.mockReturnValue(10);
            await applyEffect('Goblin');
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'campaign', 'targetEffects',
                [{ target: 'Goblin', effect: 'regenerate', source: casterName }],
                campaignName,
            );
        });

        it('should preserve other effect entries in order and append the regenerate entry', async () => {
            evaluateAutoExpression.mockReturnValue(10);
            await applyEffect('Goblin', {}, { targetEffects: [{ target: 'Goblin', effect: 'faerie_fire', source: 'Wizard' }] });
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'campaign', 'targetEffects',
                [
                    { target: 'Goblin', effect: 'faerie_fire', source: 'Wizard' },
                    { target: 'Goblin', effect: 'regenerate', source: casterName },
                ],
                campaignName,
            );
        });

        it('should replace a stale regenerate on this target only — other targets regenerate survives untouched', async () => {
            evaluateAutoExpression.mockReturnValue(10);
            await applyEffect('Goblin', {}, { targetEffects: [
                { target: 'Goblin', effect: 'regenerate', source: 'OldCleric' },
                { target: 'Orc', effect: 'regenerate', source: 'OtherCleric' },
            ] });
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'campaign', 'targetEffects',
                [
                    { target: 'Orc', effect: 'regenerate', source: 'OtherCleric' },
                    { target: 'Goblin', effect: 'regenerate', source: casterName },
                ],
                campaignName,
            );
        });

        it('should recover from a non-array targetEffects store', async () => {
            evaluateAutoExpression.mockReturnValue(10);
            await applyEffect('Goblin', {}, { targetEffects: 'not-an-array' });
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'campaign', 'targetEffects',
                [{ target: 'Goblin', effect: 'regenerate', source: casterName }],
                campaignName,
            );
        });
    });

    describe('logging', () => {
        it('should log an hp_change entry with exact heal fields', async () => {
            evaluateAutoExpression.mockReturnValue(10);
            await applyEffect('Goblin');
            const hpCalls = addEntry.mock.calls.filter(([, entry]) => entry && entry.type === 'hp_change');
            expect(hpCalls).toHaveLength(1);
            const entry = hpCalls[0][1];
            expect(entry).toMatchObject({
                type: 'hp_change',
                targetName: 'Goblin',
                delta: 4,
                currentHp: 7,
                maxHp: 7,
                isHealing: true,
                sourceName: casterName,
                note: 'Regenerate',
                formula: '4d8 + 15',
                rollTotal: 10,
            });
            // Numeric-eval lane produces no individual dice (rolls surfaced in #1948 notation lane).
            expect(entry.rolls).toBeUndefined();
            expect(hpCalls[0][0]).toBe(campaignName);
        });

        it('should log an ability_use entry with the full composed popup text', async () => {
            evaluateAutoExpression.mockReturnValue(10);
            await applyEffect('Goblin');
            const abilityCalls = addEntry.mock.calls.filter(([, entry]) => entry && entry.type === 'ability_use');
            expect(abilityCalls).toHaveLength(1);
            expect(abilityCalls[0][1]).toMatchObject({
                characterName: casterName,
                abilityName: 'Regenerate',
                targetName: 'Goblin',
                description: EXPECTED_POPUP_TEXT,
            });
        });

        it('should log a spell_effect entry with the exact effects string', async () => {
            evaluateAutoExpression.mockReturnValue(10);
            await applyEffect('Goblin');
            const spellCalls = addEntry.mock.calls.filter(([, entry]) => entry && entry.type === 'spell_effect');
            expect(spellCalls).toHaveLength(1);
            expect(spellCalls[0][1]).toMatchObject({
                characterName: casterName,
                spellName: 'Regenerate',
                targetName: 'Goblin',
                effects: ['Initial heal: 4 HP (rolled 4d8 + 15 = 10), Ongoing: 1 HP/turn'],
            });
        });

        it('should use the resolved slot expression as formula in hp_change log', async () => {
            await applyEffect('Goblin', { spell: { level: 7, heal_at_slot_level: { '7': '6d8 + 20' } } });
            const hpCalls = addEntry.mock.calls.filter(([, entry]) => entry && entry.type === 'hp_change');
            expect(hpCalls[0][1].formula).toBe('6d8 + 20');
        });
    });

    describe('return value', () => {
        it('should return automation_info popup with the handler-composed description', async () => {
            evaluateAutoExpression.mockReturnValue(10);
            const result = await applyEffect('Goblin');
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Regenerate');
            expect(result.payload.description).toBe(EXPECTED_POPUP_TEXT);
        });

        // Flipped to the strongest form by the healer-frame census fix: combatSummary
        // null leaves no row to resolve the target against — the retired tails healed
        // against the caster's fabricated frame ("Already at full HP" lie over a target
        // that was never evaluated); the landed guard now refuses loudly, zero writes.
        it('refuses with the unresolvable-maxHp popup and zero writes when combatSummary is null', async () => {
            getCombatSummary.mockReturnValue(null);
            getRuntimeValue.mockReturnValue(null);
            evaluateAutoExpression.mockReturnValue(10);
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await applyRegenerateEffect(makeAction(), makeCaster(), campaignName, null, 'Goblin');
                expect(errorSpy).toHaveBeenCalledTimes(1);
                expect(errorSpy.mock.calls[0][0]).toBe("[regenerate] refusing Regenerate on Goblin — unresolvable target maxHp (runtime 'hitPoints'=null, no combatSummary row max). No heal, no regenerateActive, no effect stamp, no log row.");
                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Regenerate',
                        description: "Regenerate: cannot resolve Goblin's maximum HP — no runtime 'hitPoints' bucket and no combatSummary row max. No healing applied, no effect stamped.",
                    },
                });
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(addEntry.mock.calls).toEqual([]);
                expect(setRuntimeValue.mock.calls).toEqual([]);
            } finally {
                errorSpy.mockRestore();
            }
        });
    });

    // fixpass census (healer-frame tail retirement — the #378/#397 idiom applied to
    // this lane): the resolver's `|| playerStats.hitPoints || 0` (monster leg) and
    // `?? playerStats.hitPoints ?? 0` (player leg) tails fabricated the CASTER's 50
    // as a corrupt row's ceiling — FINITE, so the heal sailed with a wrong clamp +
    // lying hp_change row + an effect stamp on an unadjudicated target (the #397
    // shape). The tails are deleted; an unresolvable max returns undefined into the
    // validate-first guard: loud console.error, ZERO writes. The sane-row faces are
    // pinned above (row max wins) and in #1948 (PC placeholder precedence).
    describe('unresolvable maxHp refusal (healer-frame tail retirement)', () => {
        it('refuses a corrupt maxHp-less monster row: loud console.error, zero writes (monster leg — the census face)', async () => {
            getCombatSummary.mockReturnValue({
                creatures: [{ name: 'Goblin', type: 'monster' }, { name: casterName, type: 'player', maxHp: 50, currentHp: 25 }],
            });
            getRuntimeValue.mockReturnValue(null);
            evaluateAutoExpression.mockReturnValue(10);
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await applyRegenerateEffect(makeAction(), makeCaster(), campaignName, null, 'Goblin');
                expect(errorSpy).toHaveBeenCalledTimes(1);
                expect(errorSpy.mock.calls[0][0]).toBe("[regenerate] refusing Regenerate on Goblin — unresolvable target maxHp (runtime 'hitPoints'=null, no combatSummary row max). No heal, no regenerateActive, no effect stamp, no log row.");
                expect(result.payload.description).toBe("Regenerate: cannot resolve Goblin's maximum HP — no runtime 'hitPoints' bucket and no combatSummary row max. No healing applied, no effect stamped.");
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(addEntry.mock.calls).toEqual([]);
                expect(setRuntimeValue.mock.calls).toEqual([]);
            } finally {
                errorSpy.mockRestore();
            }
        });

        it('refuses a player row with no maxHp and no runtime hitPoints bucket: loud console.error, zero writes (player leg)', async () => {
            getCombatSummary.mockReturnValue({
                creatures: [{ name: 'BlightedAlly', type: 'player' }, { name: casterName, type: 'player', maxHp: 50, currentHp: 25 }],
            });
            getRuntimeValue.mockReturnValue(null);
            evaluateAutoExpression.mockReturnValue(10);
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await applyRegenerateEffect(makeAction(), makeCaster(), campaignName, null, 'BlightedAlly');
                expect(errorSpy).toHaveBeenCalledTimes(1);
                expect(errorSpy.mock.calls[0][0]).toBe("[regenerate] refusing Regenerate on BlightedAlly — unresolvable target maxHp (runtime 'hitPoints'=null, no combatSummary row max). No heal, no regenerateActive, no effect stamp, no log row.");
                expect(result.payload.description).toBe("Regenerate: cannot resolve BlightedAlly's maximum HP — no runtime 'hitPoints' bucket and no combatSummary row max. No healing applied, no effect stamped.");
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(addEntry.mock.calls).toEqual([]);
                expect(setRuntimeValue.mock.calls).toEqual([]);
            } finally {
                errorSpy.mockRestore();
            }
        });
    });
});
