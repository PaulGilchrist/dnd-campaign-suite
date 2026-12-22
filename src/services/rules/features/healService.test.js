// @maintained-by-ai 2026-12-12
/**
 * healService lane — fixed-amount PRODUCER for 'Heal' (lv6), live export.
 *
 * LIVE-vs-DEAD (#1370 method): triggerHeal has a production caller —
 * useSimpleSpellHandlers.js runHeal, forwarding {name, spell, level} +
 * {targetName}. Caller-side tuples are NOT pinned here —
 * useSpellMetamagicFlow/confirm-payloads.test.js MOCKS triggerHeal and owns
 * the forwarding lane; this file owns the module internals end-to-end
 * (verified: no other test exercises the real implementation). Single
 * export, nothing dead.
 *
 * Producer vs forwarder: this lane builds the heal amount itself — parseInt
 * ladder over heal_at_slot_level plus additive bonus stacking via
 * resolveHealingBonusesWithDetails. It never calls resolveHealExpression, so
 * dice-expression ownership does not apply: the disk 'Heal' rows carry
 * static numeric literals only and this lane owns that ladder end-to-end.
 *
 * DISK DETERMINATION (both rulesets read programmatically below):
 *  5e   'Heal': regain 70 HP; ends blindness, deafness, and any DISEASES;
 *       no effect on CONSTRUCTS OR UNDEAD; +10 per slot above 6th.
 *  2024 'Heal': 70 HP; status_effects ['Blinded','Deafened','Poisoned'].
 *  Both: heal_at_slot_level {6:'70',7:'80',8:'90',9:'100'} (the upcast row
 *  exercises the 2024 ladder at slot 7, the main row the 5e ladder at 6).
 *
 * SOURCE BUGS REPORTED (not fixed here):
 *  - resolveHealBaseAmount vs triggerHeal's result.formula asymmetry: an
 *    unknown slot heals at the highest-key tier (100) while result.formula
 *    reports '70'. Quirk pinned in the fallback row.
 *  - resolveTargetHpBounds null-guard asymmetry on the canonical HP pair
 *    (#1371): maxHp falls back only on null/undefined (??), currentHp
 *    additionally rejects ''. Both pinned (SP-060 row D).
 *
 * FIXED (W15(a) ruling, test-maintain-gated.md SESSION 25 :179 → Q13 item (4)
 * full-RAW convergence, owner 2026-12-19): the undead/construct exclusion gap
 * — the disk text "This spell has no effect on constructs or undead" (5e 'Heal'
 * row) is now enforced for 5e-context casters via the ONE shared mechanism
 * (undeadConstructExclusion.js — #796's massHealSpellFactory predicates,
 * extracted verbatim): a 5e/unset caster's undead/construct target gets NO
 * effect (silent null, zero downstream work — no heal, no condition removal,
 * no store reads, no log, no popup); a 2024 caster's IS healed (the 2024 books
 * REMOVED the clause — SRD 5.2.1 / PHB 2024 p.296; the 2024 disk row carries
 * none, so the old unconditional gate was STRICTER than 2024 RAW). The honest
 * gap pin (undead healed) flipped same-change, re-shaped to the real carrier
 * row (type:'npc' + monsterType per encounterToInitiative.js:177-178; the old
 * type:'undead' mock matched no producer). The gate reads the carrier
 * monsterType lowercased (fleet idiom: spellGateHelpers.js:37-38
 * isSpareTheDyingTarget); the rules branch is on the CASTER's `rules` field
 * (5e/unset blocks; '2024' allows) — pinned both faces below.
 *
 * Condition removal (fix#337S/#349, both FIXED in source, pinned here): the
 * remove-list is DISK-driven per ruleset — 5e disk prose set
 * blinded/deafened/diseased (NEVER Poisoned), 2024 status_effects
 * Blinded/Deafened/Poisoned (NEVER Diseased) — and the log names ONLY
 * conditions the target actually had. Rows E/F falsify the old hardcoded
 * trio; rows A/C/D pin stored-only logging and the full-HP gate bypass.
 *
 * Store machine-proof: strict fake permits exactly hitPoints /
 * currentHitPoints / activeConditions at CAMPAIGN and throws on any other
 * read; per-row read census asserted (order-independent — which keys are
 * consulted, not in what order). No clocks: duration is Instantaneous on disk
 * both rulesets; Date.now() stamps log payloads only — fake timers freeze
 * every timestamp at 0; nothing schedules anything.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerHeal } from './healService.js';
import spells5e from '../../../../public/data/spells.json';
import spells2024 from '../../../../public/data/2024/spells.json';

// ── Mocks (module boundaries only) ────────────────────────────

vi.mock('../combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../combat/automation/automationService.js', () => ({
    resolveHealingBonusesWithDetails: vi.fn(),
}));

import { getCombatContext } from '../combat/damageUtils.js';
import { applyHealingToTarget } from '../combat/applyHealing.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { resolveHealingBonusesWithDetails } from '../../combat/automation/automationService.js';

// ── Canon helpers ─────────────────────────────────────────────

const CAMPAIGN = 'test-campaign';

function diskRow(spells, name) {
    const spell = spells.find(s => s.name === name);
    if (!spell) throw new Error(`spell missing from disk: ${name}`);
    return spell;
}
const heal5e = diskRow(spells5e, 'Heal');
const heal2024 = diskRow(spells2024, 'Heal');

const playerStats = { name: 'TestCaster', proficiency: 4, level: 5 };

let combatCtx;
let store;
let reads;
let dispatchSpy;
let consoleSpy;

function seed(entity, key, value) {
    store.set(`${entity}|${key}|${CAMPAIGN}`, value);
}

function logsOfType(type) {
    return addEntry.mock.calls.filter(c => c[1].type === type).map(c => c[1]);
}

function popupCall() {
    const hit = dispatchSpy.mock.calls.find(c => c[0]?.type === 'healing-popup');
    return hit ? hit[0] : undefined;
}

const ALLOWED_KEYS = ['hitPoints', 'currentHitPoints', 'activeConditions'];

beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(0);
    dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // explicit re-seed every test: monster Target at 30/100, no stored conditions,
    // zero healing bonuses.
    reads = [];
    store = new Map([['Target|activeConditions|' + CAMPAIGN, []]]);
    getRuntimeValue.mockImplementation((entity, key, campaign) => {
        if (!ALLOWED_KEYS.includes(key)) {
            throw new Error(`unexpected store key read: ${key} (heal reads only ${ALLOWED_KEYS.join('/')})`);
        }
        if (campaign !== CAMPAIGN) {
            throw new Error(`unexpected store read campaign: ${campaign}`);
        }
        reads.push(key);
        return store.get(`${entity}|${key}|${campaign}`);
    });
    combatCtx = { creatures: [{ name: 'Target', type: 'npc', currentHp: 30, maxHp: 100 }] };
    getCombatContext.mockResolvedValue(combatCtx);
    resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 0, details: [] });
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('healService.triggerHeal', () => {
    it.each([
        // One real-disk near-miss (closest substring) + the malformed-name
        // shapes; every row fails the same isHealSpell gate, and undefined vs
        // '' targetName / {} vs {name:null} are the same falsy branches.
        ['real-disk near-miss Mass Heal', diskRow(spells5e, 'Mass Heal'), 'Target'],
        ['missing name', {}, 'Target'],
        ['targetName empty string', heal5e, ''],
    ])('returns null for %s and touches nothing downstream', async (_label, spell, targetName) => {
        const result = await triggerHeal(spell, { targetName }, playerStats, CAMPAIGN, null);
        expect(result).toBeNull();
        expect(getCombatContext).not.toHaveBeenCalled();
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(reads).toEqual([]);
        expect(dispatchSpy).not.toHaveBeenCalled();
        expect(consoleSpy).not.toHaveBeenCalled();
    });

    // fix#349 family (#1385): tryGateSpell (spellGates.js:950) lowercases the
    // spell name before the 'heal' gate-map lookup, so every casing it admits
    // PAYS the slot; the gate folds case on BOTH sides, so each admitted casing
    // must LAND the service, not silently null (the old honest reject row for
    // the case-drifted name flipped here per the MHW playbook). Canonical +
    // drifted casings pin the constant; the canonical 'Heal' face stays
    // byte-identical to the main-path pin below.
    it.each(['heal', 'HEAL', 'Heal'])(
        'admitted casing %s reaches the engine and heals (folded gate parity with dispatcher)',
        async (name) => {
            const result = await triggerHeal({ ...heal5e, name }, { targetName: 'Target' }, playerStats, CAMPAIGN, null);

            expect(result).not.toBeNull();
            expect(result.healAmount).toBe(70);
            expect(applyHealingToTarget).toHaveBeenCalledWith(combatCtx, 'Target', 70, CAMPAIGN);
        });

    it.each([
        ['null combat context', null],
        ['target not found in combatSummary (exact-name match)', { creatures: [{ name: 'OtherCreature', currentHp: 10, maxHp: 50 }] }],
    ])('returns null without healing or dispatching when %s', async (_label, ctx) => {
        getCombatContext.mockResolvedValue(ctx);
        const result = await triggerHeal(heal5e, { targetName: 'Target' }, playerStats, CAMPAIGN, null);
        expect(result).toBeNull();
        expect(getCombatContext).toHaveBeenCalledWith(CAMPAIGN);
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(dispatchSpy).not.toHaveBeenCalled();
    });

    it('main path (disk 5e row, slot 6, npc 30/100): exact tuples, envelopes, events, identity pins', async () => {
        const result = await triggerHeal(heal5e, { targetName: 'Target' }, playerStats, CAMPAIGN, null);

        const [statsArg, ctxArg] = resolveHealingBonusesWithDetails.mock.calls[0];
        expect(statsArg).toBe(playerStats);
        expect(ctxArg).toEqual({ prof: 4, level: 5, slotLevel: 6, campaignName: CAMPAIGN });
        expect(applyHealingToTarget).toHaveBeenCalledWith(combatCtx, 'Target', 70, CAMPAIGN);
        expect(setRuntimeValue).not.toHaveBeenCalled();

        expect(logsOfType('hp_change')).toEqual([{
            type: 'hp_change',
            targetName: 'Target',
            delta: 70,
            currentHp: 100,
            maxHp: 100,
            isHealing: true,
            sourceName: 'TestCaster',
            note: 'Heal',
            formula: '70',
            bonusDetails: undefined,
            timestamp: 0,
        }]);

        expect(result).toEqual({
            targetName: 'Target',
            healAmount: 70,
            formula: '70',
            rolls: [],
            rawTotal: 70,
            bonusHeal: 0,
            bonusDetails: [],
        });

        const events = dispatchSpy.mock.calls.map(c => c[0]);
        expect(events.map(e => e.type)).toEqual(['combat-summary-updated', 'healing-popup']);
        expect(events[1].detail).toEqual({
            targetName: 'Target',
            sourceName: 'TestCaster',
            healingName: 'Heal',
            rollInfo: '',
            maximizeHealingDice: false,
            popupText: 'Heal on Target: Regained 70 HP',
        });
    });

    it('upcast disk lv7 + bonus composition: ladder 80, Bless 10 stacks to 90, log formula exact', async () => {
        resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 10, details: [{ name: 'Bless', amount: 10 }] });
        combatCtx.creatures = [{ name: 'Target', type: 'npc', currentHp: 10, maxHp: 100 }];

        const result = await triggerHeal({ ...heal2024, level: 7 }, { targetName: 'Target' }, playerStats, CAMPAIGN, null);

        expect(resolveHealingBonusesWithDetails.mock.calls[0][1]).toEqual({ prof: 4, level: 5, slotLevel: 7, campaignName: CAMPAIGN });
        expect(applyHealingToTarget).toHaveBeenCalledWith(combatCtx, 'Target', 90, CAMPAIGN);
        expect(logsOfType('hp_change')[0]).toMatchObject({ formula: '80 + (10 Bless)', delta: 90, currentHp: 100, maxHp: 100 });
        expect(result).toEqual({
            targetName: 'Target',
            healAmount: 90,
            formula: '80',
            rolls: [],
            rawTotal: 90,
            bonusHeal: 10,
            bonusDetails: [{ name: 'Bless', amount: 10 }],
        });
        expect(popupCall().detail.popupText).toBe('Heal on Target: Regained 90 HP');
    });

    it.each([
        ['slot 10 not on the disk table: base falls back to highest tier 100 but result.formula reports the 70 quirk (resolveHealBaseAmount vs triggerHeal return)', { ...heal5e, level: 10 }, 200, 0, 100, '70', '70'],
        ['spell with no heal_at_slot_level at all: hardcoded 70 default', { name: 'Heal', level: 6 }, 100, 30, 70, '70', '70'],
    ])('base-amount fallbacks — %s', async (_label, spell, maxHp, currentHp, expectedHeal, expectedResultFormula, expectedLogFormula) => {
        combatCtx.creatures = [{ name: 'Target', type: 'npc', currentHp, maxHp }];

        const result = await triggerHeal(spell, { targetName: 'Target' }, playerStats, CAMPAIGN, null);

        expect(applyHealingToTarget).toHaveBeenCalledWith(combatCtx, 'Target', expectedHeal, CAMPAIGN);
        expect(result.healAmount).toBe(expectedHeal);
        expect(result.formula).toBe(expectedResultFormula);
        expect(logsOfType('hp_change')[0].formula).toBe(expectedLogFormula);
    });

    it('rejects with exact Error and exact-prefix console.error when the slot literal is non-numeric (synthetic row; disk is always numeric), before any store read', async () => {
        const spell = { ...heal5e, heal_at_slot_level: { 6: 'seventy' } };

        await expect(triggerHeal(spell, { targetName: 'Target' }, playerStats, CAMPAIGN, null))
            .rejects.toThrow('heal_at_slot_level expression must be a valid number for heal spell');

        expect(consoleSpy).toHaveBeenCalledWith('[heal] triggerHeal: heal_at_slot_level expression is not a valid number:', 'seventy');
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(reads).toEqual([]);
        expect(dispatchSpy).not.toHaveBeenCalled();
    });

    // Class A B5-13 bare slot guard (#1067): the retired `|| 6` tail fabricated a slot
    // level for a level-less row and fed the heal ladder, the bonus context and the
    // log formula. Nullish level -> LOUD refusal before any store read/write.
    it('rejects with exact Error and exact-prefix console.error when the spell level is missing, before any store read', async () => {
        await expect(triggerHeal({ ...heal5e, level: undefined }, { targetName: 'Target' }, playerStats, CAMPAIGN, null))
            .rejects.toThrow('spell level is required for heal');

        expect(consoleSpy).toHaveBeenCalledWith('[heal] triggerHeal: spell level is missing');
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(reads).toEqual([]);
        expect(dispatchSpy).not.toHaveBeenCalled();
    });

    it('coerces prof||0 and level||1 into the bonus context when playerStats omits them', async () => {
        await triggerHeal(heal5e, { targetName: 'Target' }, { name: 'TestCaster' }, CAMPAIGN, null);

        expect(resolveHealingBonusesWithDetails).toHaveBeenCalledWith(
            { name: 'TestCaster' },
            { prof: 0, level: 1, slotLevel: 6, campaignName: CAMPAIGN },
        );
    });

    it.each([
        // label, spell, stored conditions, creature HP, expectWrite (null = no write), expectLogged, expectApply
        ['A: 5e disk fallback list — only Blinded stored, only Blinded logged (fix#337S flipped the over-log quirk; Prone/phantom names never land)',
            heal5e, ['Blinded', 'Prone'], [30, 100], ['Prone'], ['Blinded'], 70],
        ['C: no matching conditions — zero writes, zero condition logs',
            heal5e, ['Prone', 'Restrained'], [30, 100], null, [], 70],
        ['D: target at full HP — no healing applied yet Blinded is still cleared (condition removal is outside the actualHeal>0 gate) and the log names only the real removal',
            heal5e, ['Blinded'], [100, 100], [], ['Blinded'], null],
        // fix#349 #1372 ruleset-split arms (disk BY-name rows, quoted in the
        // header): the 5e disk prose set NEVER includes Poisoned; the 2024
        // disk status_effects set NEVER includes Diseased. Each row falsifies
        // the old hardcoded trio: pre-fix 5e cleared Poisoned and never
        // Diseased — both flips land here.
        ['E: 5e disk clears Disease, NOT Poison — 5e cast on Poisoned+Diseased strips only Diseased, writes and logs exactly that',
            heal5e, ['Poisoned', 'Diseased'], [30, 100], ['Poisoned'], ['Diseased'], 70],
        ['F: 2024 disk status_effects clears Poison, NOT Disease — stored Poisoned+Diseased strips only Poisoned',
            heal2024, ['Poisoned', 'Diseased'], [30, 100], ['Diseased'], ['Poisoned'], 70],
    ])('condition removal — %s', async (_label, spell, stored, [currentHp, maxHp], expectWrite, expectLogged, expectApply) => {
        combatCtx.creatures = [{ name: 'Target', type: 'npc', currentHp, maxHp }];
        seed('Target', 'activeConditions', stored);

        await triggerHeal(spell, { targetName: 'Target' }, playerStats, CAMPAIGN, null);

        if (expectWrite === null) {
            expect(setRuntimeValue).not.toHaveBeenCalled();
        } else {
            expect(setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(setRuntimeValue).toHaveBeenCalledWith('Target', 'activeConditions', expectWrite, CAMPAIGN);
        }
        expect(logsOfType('condition')).toEqual(expectLogged.map(condition => ({
            type: 'condition',
            action: 'removed',
            characterName: 'Target',
            condition,
            reason: 'Heal',
            timestamp: 0,
        })));
        if (expectApply === null) {
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            // popup and log now agree — both name only ACTUALLY-stored removals (fix#337S)
            expect(popupCall().detail.popupText).toBe('Heal on Target: Already at full HP Also removed: Blinded.');
        } else {
            expect(applyHealingToTarget).toHaveBeenCalledWith(combatCtx, 'Target', expectApply, CAMPAIGN);
        }
    });

    it.each([
        // label, creature, store seeds, expectApply (null = not called), expectTriple
        ['A: player full-deficit — runtime hitPoints 122 beats combatSummary stub maxHp:1, heal 70 lands under cap',
            { name: 'Target', type: 'player', currentHp: 1, maxHp: 1 }, { hitPoints: 122, currentHitPoints: 50 }, 70, { delta: 70, currentHp: 120, maxHp: 122 }],
        ['B: player capped at runtime deficit 79-75',
            { name: 'Target', type: 'player', currentHp: 1, maxHp: 1 }, { hitPoints: 79, currentHitPoints: 75 }, 4, { delta: 4, currentHp: 79, maxHp: 79 }],
        ['C: player zero-deficit — never negative, popup reports full HP, no hp_change log',
            { name: 'Target', type: 'player', currentHp: 1, maxHp: 1 }, { hitPoints: 122, currentHitPoints: 122 }, null, null],
        ['D: currentHitPoints empty string falls back to creature stub (the resolveTargetHpBounds ??-vs-!=="" guard asymmetry)',
            { name: 'Target', type: 'player', currentHp: 1, maxHp: 1 }, { hitPoints: 50, currentHitPoints: '' }, 49, { delta: 49, currentHp: 50, maxHp: 50 }],
        ['E: monster keeps combatSummary HP (runtime hitPoints never read)',
            { name: 'Animated Rug of Smothering 1', type: 'npc', currentHp: 16, maxHp: 27 }, {}, 11, { delta: 11, currentHp: 27, maxHp: 27 }],
    ])('SP-060 HP resolution — %s', async (_label, creature, seeds, expectApply, expectTriple) => {
        combatCtx.creatures = [creature];
        Object.entries(seeds).forEach(([key, value]) => seed(creature.name, key, value));

        const result = await triggerHeal(heal5e, { targetName: creature.name }, playerStats, CAMPAIGN, null);

        if (expectApply === null) {
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(logsOfType('hp_change')).toEqual([]);
            expect(result.healAmount).toBe(0);
            expect(result.rawTotal).toBe(0);
            expect(popupCall().detail.popupText).toBe(`Heal on ${creature.name}: Already at full HP`);
            expect(popupCall().detail.popupText).not.toMatch(/-/);
        } else {
            expect(applyHealingToTarget).toHaveBeenCalledWith(combatCtx, creature.name, expectApply, CAMPAIGN);
            expect(result.healAmount).toBe(expectApply);
            expect(logsOfType('hp_change')[0]).toMatchObject(expectTriple);
        }
        // Which store keys are consulted (order-independent): players read
        // hitPoints; monsters never do.
        const expectedReads = (creature.type === 'player'
            ? ['hitPoints', 'currentHitPoints', 'activeConditions']
            : ['currentHitPoints', 'activeConditions']).sort();
        expect([...reads].sort()).toEqual(expectedReads);
    });

    // W15(a) ruling (test-maintain-gated.md SESSION 25 :179) → Q13 item (4)
    // full-RAW convergence (owner, 2026-12-19): the 5e disk text "This spell
    // has no effect on constructs or undead" is enforced for 5e-context
    // casters through the ONE shared mechanism (undeadConstructExclusion.js —
    // #796's massHealSpellFactory predicates, extracted verbatim). The rules
    // branch is EXPLICIT here ('5e'); the 2024 healed face + the
    // unset-default arm are pinned below (the #796
    // massCureWoundsService.test.js reshape pattern). Carrier-row shape per
    // the fleet census (encounterToInitiative.js:177-178: type:'npc' +
    // monsterType from monsters.json; the old type:'undead' mock matched no
    // producer). Case faces: monsters.json ships 'Undead'/'Construct' AND
    // 'undead'/'construct' — the gate folds consumer-side (sleepService.test.js:389
    // idiom). NO effect = silent null with ZERO downstream work (the strict
    // store fake's reads census proves the gate precedes every HP/condition
    // read).
    const playerStats5e = { ...playerStats, rules: '5e' };
    it.each([
        ['Undead carrier row (disk-canon mixed case)', { name: 'Target', type: 'npc', monsterType: 'Undead', currentHp: 30, maxHp: 100 }],
        ['undead lowercase disk face', { name: 'Target', type: 'npc', monsterType: 'undead', currentHp: 30, maxHp: 100 }],
        ['Construct carrier row', { name: 'Target', type: 'npc', monsterType: 'Construct', currentHp: 30, maxHp: 100 }],
        ['CONSTRUCT uppercase fold', { name: 'Target', type: 'npc', monsterType: 'CONSTRUCT', currentHp: 30, maxHp: 100 }],
    ])('undead/construct exclusion — %s gets NO effect (5e context; W15(a)→Q13(4) gap pin flipped)', async (_label, creature) => {
        combatCtx.creatures = [creature];

        const result = await triggerHeal(heal5e, { targetName: 'Target' }, playerStats5e, CAMPAIGN, null);

        expect(result).toBeNull();
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(dispatchSpy).not.toHaveBeenCalled();
        expect(reads).toEqual([]);
        expect(consoleSpy).not.toHaveBeenCalled();
    });

    // Control: the gate is type-specific, not a blanket npc rejection — a
    // Humanoid carrier row (disk-canon capitalization, monsters.json census)
    // heals exactly as the monsterType-less main fixture does.
    it('Humanoid carrier row is NOT excluded — heals through the main path (W15(a) control)', async () => {
        combatCtx.creatures = [{ name: 'Target', type: 'npc', monsterType: 'Humanoid', currentHp: 30, maxHp: 100 }];

        const result = await triggerHeal(heal5e, { targetName: 'Target' }, playerStats, CAMPAIGN, null);

        expect(applyHealingToTarget).toHaveBeenCalledWith(combatCtx, 'Target', 70, CAMPAIGN);
        expect(result.healAmount).toBe(70);
    });

    // Q13 item (4) ruling (owner, 2026-12-19; book-verified SRD 5.2.1 /
    // PHB 2024 p.296): the 2024 books REMOVED the "no effect on undead or
    // constructs" clause — the 2024 'Heal' disk row carries none, so a 2024
    // caster's undead/construct targets are RAW-legal: the shared gate is
    // inert and the heal lands exactly like any other target (exact values —
    // the 5e pins' refusal face is the mirror). Production-coupled face: the
    // 2024 disk row + the caster's '2024' rules field (dataLoader routes the
    // row by rules).
    it.each([
        ['Undead carrier row', { name: 'Target', type: 'npc', monsterType: 'Undead', currentHp: 30, maxHp: 100 }],
        ['Construct carrier row', { name: 'Target', type: 'npc', monsterType: 'Construct', currentHp: 30, maxHp: 100 }],
    ])('2024 caster: %s is HEALED — no type gate (2024 RAW removed the clause)', async (_label, creature) => {
        combatCtx.creatures = [creature];

        const result = await triggerHeal(heal2024, { targetName: 'Target' }, { ...playerStats, rules: '2024' }, CAMPAIGN, null);

        expect(applyHealingToTarget).toHaveBeenCalledWith(combatCtx, 'Target', 70, CAMPAIGN);
        expect(result.healAmount).toBe(70);
        expect(result.rawTotal).toBe(70);
        expect(logsOfType('hp_change')[0]).toMatchObject({
            type: 'hp_change', targetName: 'Target', delta: 70, currentHp: 100, maxHp: 100,
            isHealing: true, sourceName: 'TestCaster', note: 'Heal',
        });
        expect(popupCall().detail.popupText).toBe('Heal on Target: Regained 70 HP');
    });

    // The rulesFactory.js:27 `rules || '5e'` idiom arm: an UNSET caster rules
    // field defaults to 5e — the exclusion stands (the #796
    // massCureWoundsService.test.js:984 twin; "one pin suffices").
    it('unset caster rules defaults to 5e: the undead/construct exclusion stands', async () => {
        combatCtx.creatures = [{ name: 'Target', type: 'npc', monsterType: 'Undead', currentHp: 30, maxHp: 100 }];

        const result = await triggerHeal(heal5e, { targetName: 'Target' }, playerStats, CAMPAIGN, null);

        expect(result).toBeNull();
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(reads).toEqual([]);
    });
});
