// @maintained-by-ai 2026-11-28
// Base Hide lane for handleHideAction (useCharActionsBaseActions): cannotAct gate,
// L5-002 action-slot charge (fires only when the roll does — refusals never
// charge), already-hidden refusal (case-insensitive), the success/failure channel with
// byte-exact popup/log canon and Invisible + advantage_on_stealth stamping
// (+ dedupe/preserve), checkContext channel resolution (dis/hex/advantage/peerless
// precedence, Skulker gate), Stealth bonus arithmetic (exhaustion, Pass Without
// Trace, Jack of All Trades, listed-bonus-minus-penalty matrix), and Skulker
// fog-of-war copy on both legs.
// Naturally Stealthy trait branches are owned by
// useCharActionsHideAction.naturallyStealthy.test.js; Hide/Dodge button click
// wiring is owned by CharActions.baseActionsHide.test.jsx — not restated here.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useCharActionsBaseActions from './useCharActionsBaseActions.js';
import { chargeSlot } from '../../services/combat/chargeEconomy.js';
import { createHooks, mockSetPopupHtml, mockRollSkillCheck, mockAddEntry, campaignName, basePlayerStats } from './useCharActionsBaseActions.test-utils.js';
import { CANNOT_ACT_REASON } from '../../services/combat/canTakeAction.js';
// S302: the 2014 contest lane's two store seams — the already-hidden refusal
// reads S287's getHiddenState, and the hidden-te write goes through
// registerTargetEffect. Both partial-mocked (real exports kept) so the contest
// faces are assertable without the real runtime store.
import { getHiddenState } from '../../services/combat/conditions/hiddenStateService.js';
import { registerTargetEffect } from '../../services/combat/conditions/targetEffectDefinitions.js';

// Pin the L5-002 seam the same way the Dodge (#2066) and Grapple (#2067) sites
// do: a live-returning stub so charge/never-charge is observable.
vi.mock('../../services/combat/chargeEconomy.js', () => ({
    chargeSlot: vi.fn(() => true),
}));

vi.mock('../../services/combat/conditions/hiddenStateService.js', async (importOriginal) => ({
    ...(await importOriginal()),
    getHiddenState: vi.fn(() => null),
}));

vi.mock('../../services/combat/conditions/targetEffectDefinitions.js', async (importOriginal) => ({
    ...(await importOriginal()),
    registerTargetEffect: vi.fn(),
}));

// Fresh channels stub per test (no fixture aliasing between mounts).
function grv({ conditions = [], lastAttack = null, buffs = [] } = {}) {
    return vi.fn((_charKey, key) => {
        if (key === 'activeConditions') return conditions;
        if (key === 'lastAttack') return lastAttack;
        if (key === 'activeBuffs') return buffs;
        return undefined;
    });
}

// S302: the 2014 contest observer fixture — a board carrying the hider (a
// player, never an observer) + one hostile NPC whose Passive Wisdom
// (Perception) is the contest value. getMonsterData resolves the PP.
function contestBoard(pp = 12) {
    const loadCombatSummary = vi.fn().mockResolvedValue({
        creatures: [{ name: 'TestFighter', type: 'player' }, { name: 'Goblin 1', type: 'npc' }],
    });
    const getMonsterData = vi.fn().mockResolvedValue({ senses: { passive_perception: pp } });
    return { loadCombatSummary, getMonsterData };
}

// Base abilities layout with a listed Stealth skill total on the Dexterity entry
// (the channel findStealthSkill reads: abilities[].skills[].bonus).
function stealthAbilities(bonus) {
    return [
        { name: 'Strength', bonus: 4, skills: [] },
        { name: 'Dexterity', bonus: 2, skills: [{ name: 'Stealth', bonus }] },
        { name: 'Wisdom', bonus: 1, skills: [] },
        { name: 'Constitution', bonus: 3, skills: [] },
        { name: 'Intelligence', bonus: 0, skills: [] },
        { name: 'Charisma', bonus: 0, skills: [] },
    ];
}

describe('useCharActionsBaseActions — handleHideAction (base Hide lane)', () => {
    beforeEach(() => {
        // clearAllMocks clears call history but NOT the factory-provided
        // chargeSlot implementation (#2065 trap) — intended, it stays live.
        vi.clearAllMocks();
        // S302: getHiddenState's factory default is null (not hidden); a prior
        // test's mockReturnValue would otherwise persist (clearAllMocks does not
        // reset implementations) — force the not-hidden default every test.
        getHiddenState.mockReturnValue(null);
    });

    it('cannotAct gate refuses without reading state, charging, rolling, writing, or logging — and pops the shared reason (RB-1115)', async () => {
        const hooks = createHooks({ cannotAct: true });
        await useCharActionsBaseActions(hooks).handleHideAction();

        expect(hooks.getRuntimeValue).not.toHaveBeenCalled();
        expect(hooks.setRuntimeValue).not.toHaveBeenCalled();
        expect(mockRollSkillCheck).not.toHaveBeenCalled();
        // L5-002: the gate refuses before the action is taken — no charge.
        expect(chargeSlot).not.toHaveBeenCalled();
        // RB-1115: silent gate → assertCanAct reason popup (UI-only feedback).
        expect(mockSetPopupHtml).toHaveBeenCalledWith(CANNOT_ACT_REASON);
        expect(mockAddEntry).not.toHaveBeenCalled();
    });

    // S302: the already-hidden refusal is ruleset-aware. The 2024 lane keys the
    // Invisible CONDITION it grants (case-insensitive); the 2014 lane keys the
    // per-observer hidden te state (S287's getHiddenState).
    it.each([
        { name: 'exact lowercase', condition: 'invisible' },
        { name: 'uppercase (case-insensitive match)', condition: 'INVISIBLE' },
    ])('2024: refuses with the already-hidden popup when the Invisible condition is $name — no charge, roll, write, or log', async ({ condition }) => {
        const srw = vi.fn().mockResolvedValue(undefined);
        const hooks = createHooks({
            getRuntimeValue: grv({ conditions: [condition] }),
            setRuntimeValue: srw,
            playerStats: { ...basePlayerStats, rules: '2024' },
        });
        await useCharActionsBaseActions(hooks).handleHideAction();

        expect(mockRollSkillCheck).not.toHaveBeenCalled();
        // L5-002 deferral: the refusal must not consume the action slot.
        expect(chargeSlot).not.toHaveBeenCalled();
        expect(srw).not.toHaveBeenCalled();
        expect(mockAddEntry).not.toHaveBeenCalled();
        expect(mockSetPopupHtml).toHaveBeenCalledWith({
            type: 'automation_info',
            name: 'Hide',
            description: 'You are already hidden (Invisible condition active).',
        });
    });

    it('2014: refuses with the already-hidden popup when the hidden te state is active — no charge, roll, write, or log', async () => {
        getHiddenState.mockReturnValue({ hiddenFromAll: false, hiddenFrom: ['Goblin 1'] });
        const srw = vi.fn().mockResolvedValue(undefined);
        const hooks = createHooks({ getRuntimeValue: grv({}), setRuntimeValue: srw });
        await useCharActionsBaseActions(hooks).handleHideAction();

        expect(getHiddenState).toHaveBeenCalledWith('TestFighter', campaignName);
        expect(mockRollSkillCheck).not.toHaveBeenCalled();
        expect(chargeSlot).not.toHaveBeenCalled();
        expect(srw).not.toHaveBeenCalled();
        expect(mockAddEntry).not.toHaveBeenCalled();
        expect(mockSetPopupHtml).toHaveBeenCalledWith({
            type: 'automation_info',
            name: 'Hide',
            description: 'You are already hidden.',
        });
    });

    // S302: the 2014 lane is a Passive-Perception CONTEST — the Stealth total
    // is compared against each observer's Passive Wisdom (Perception); the
    // creatures it STRICTLY beat (> — a tie keeps the pre-contest "seen" state)
    // become the hidden te's observers list. NO flat DC. The fixture observer
    // (Goblin 1) carries PP 12, so total 15 beats, total 10 / undefined do not.
    it.each([
        {
            name: 'success when the Stealth total beats the observer Passive Perception',
            lastAttack: { total: 15, d20: 13 },
            beats: true,
            popup: 'Hide successful! (d20: 13 + 0 = 15) You are hidden from Goblin 1 (PP 12) until you attack, take damage, or a creature finds you.',
            log: 'Stealth check: 15 (d20: 13 + 0) vs Passive Wisdom (Perception) — Success. Hidden from Goblin 1 (PP 12).',
        },
        {
            name: 'failure when the observer Passive Perception beats the Stealth total',
            lastAttack: { total: 10, d20: 8 },
            beats: false,
            popup: "Hide failed! (d20: 8 + 0 = 10) No observer's Passive Wisdom (Perception) was beaten — you remain visible.",
            log: 'Stealth check: 10 (d20: 8 + 0) vs Passive Wisdom (Perception) — Failure. No observer beaten; you remain visible.',
        },
        {
            name: 'missing lastAttack data reads as a failure',
            lastAttack: null,
            beats: false,
            popup: "Hide failed! (d20: ? + 0 = undefined) No observer's Passive Wisdom (Perception) was beaten — you remain visible.",
            log: 'Stealth check: undefined (d20: ? + 0) vs Passive Wisdom (Perception) — Failure. No observer beaten; you remain visible.',
        },
    ])('rolls Stealth once and reports on $name', async ({ lastAttack, beats, popup, log }) => {
        const srw = vi.fn().mockResolvedValue(undefined);
        const { loadCombatSummary, getMonsterData } = contestBoard(12);
        const hooks = createHooks({ getRuntimeValue: grv({ lastAttack }), setRuntimeValue: srw, loadCombatSummary, getMonsterData });
        await useCharActionsBaseActions(hooks).handleHideAction();

        // L5-002: once the roll fires the action is taken — exactly one charge,
        // whatever the outcome (a failed Hide still consumed the action).
        expect(chargeSlot).toHaveBeenCalledTimes(1);
        expect(chargeSlot).toHaveBeenCalledWith({ creatureName: 'TestFighter', bucket: 'action', campaignName });
        expect(mockRollSkillCheck).toHaveBeenCalledWith('Stealth', 0, {});
        const conditionWrites = srw.mock.calls.filter(c => c[1] === 'activeConditions');
        const buffWrites = srw.mock.calls.filter(c => c[1] === 'activeBuffs');
        if (beats) {
            // 2014: the per-observer hidden te (registerTargetEffect) — NOT the
            // Invisible condition (2014 hidden ≠ Invisible).
            expect(registerTargetEffect).toHaveBeenCalledWith(campaignName, 'TestFighter', 'hidden', 'Hide', { observers: ['Goblin 1'], duration: null });
            expect(conditionWrites).toEqual([]);
            expect(buffWrites).toEqual([['TestFighter', 'activeBuffs', [{ name: 'Hide', effect: 'advantage_on_stealth' }], campaignName]]);
        } else {
            expect(registerTargetEffect).not.toHaveBeenCalled();
            expect(conditionWrites).toEqual([]);
            expect(buffWrites).toEqual([]);
        }
        expect(mockSetPopupHtml).toHaveBeenCalledWith({ type: 'automation_info', name: 'Hide', description: popup });
        expect(mockAddEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: 'TestFighter',
            abilityName: 'Hide',
            description: log,
        });
    });

    // S302: the no-observer face — a board with no hostile creature to contest
    // records NO hidden state (an empty observers list would mean hidden-from-
    // ALL in the S287 fold — never fabricated).
    it('2014: reports the no-observer face and records no hidden state when no hostile creature can observe', async () => {
        const srw = vi.fn().mockResolvedValue(undefined);
        const loadCombatSummary = vi.fn().mockResolvedValue({
            creatures: [{ name: 'TestFighter', type: 'player' }, { name: 'Ally NPC', type: 'npc', attitude: 'friendly' }],
        });
        const hooks = createHooks({ getRuntimeValue: grv({ lastAttack: { total: 18, d20: 12 } }), setRuntimeValue: srw, loadCombatSummary });
        await useCharActionsBaseActions(hooks).handleHideAction();

        expect(chargeSlot).toHaveBeenCalledTimes(1);
        expect(registerTargetEffect).not.toHaveBeenCalled();
        expect(srw).not.toHaveBeenCalled();
        expect(mockSetPopupHtml).toHaveBeenCalledWith({
            type: 'automation_info',
            name: 'Hide',
            description: 'No hostile creatures can observe you — there is nothing to hide from.',
        });
        expect(mockAddEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: 'TestFighter',
            abilityName: 'Hide',
            description: 'Hide: no hostile creatures on the board to contest — nothing to hide from; no hidden state recorded.',
        });
    });

    // S310 (S309 family extension): the base 2014 leg over a PRE-EXISTING
    // spell Invisibility — the hidden te (Hide's own state) IS written, the
    // reveal marker is WITHHELD (hiddenRevealService's leg-2 name strip would
    // otherwise let a Hide terminator — attack/cast/damage — cut the spell's
    // duration short; 2014 Invisibility ends on attack/cast, NOT damage), and
    // the popup/log carry the honest already-invisible clause in the 2024
    // chooser leg's voice. The success outcome is KEPT (charge + roll fired).
    it('2014: over a pre-existing Invisible condition writes the hidden te, WITHHOLDS the reveal marker, and pops the already-invisible clause (S310)', async () => {
        const srw = vi.fn().mockResolvedValue(undefined);
        const { loadCombatSummary, getMonsterData } = contestBoard(12);
        const hooks = createHooks({
            getRuntimeValue: grv({ lastAttack: { total: 18, d20: 12 }, conditions: ['invisible'] }),
            setRuntimeValue: srw,
            loadCombatSummary,
            getMonsterData,
        });
        await useCharActionsBaseActions(hooks).handleHideAction();

        // Success outcome kept: the roll fired and the action was charged.
        expect(chargeSlot).toHaveBeenCalledTimes(1);
        // The hidden te (Hide's own state) IS written.
        expect(registerTargetEffect).toHaveBeenCalledWith(campaignName, 'TestFighter', 'hidden', 'Hide', { observers: ['Goblin 1'], duration: null });
        // The reveal marker is NOT stamped — no activeBuffs write at all.
        const buffWrites = srw.mock.calls.filter(c => c[1] === 'activeBuffs');
        expect(buffWrites).toEqual([]);
        // No condition write either (2014 grants no Invisible condition).
        const conditionWrites = srw.mock.calls.filter(c => c[1] === 'activeConditions');
        expect(conditionWrites).toEqual([]);
        // Popup + log carry the already-invisible clause; success kept.
        expect(mockSetPopupHtml).toHaveBeenCalledWith({
            type: 'automation_info',
            name: 'Hide',
            description: 'Hide successful! (d20: 12 + 0 = 18) You are hidden from Goblin 1 (PP 12) until you attack, take damage, or a creature finds you. You are already invisible from another effect; its duration is untouched.',
        });
        expect(mockAddEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: 'TestFighter',
            abilityName: 'Hide',
            description: 'Stealth check: 18 (d20: 12 + 0) vs Passive Wisdom (Perception) — Success. Hidden from Goblin 1 (PP 12). You are already invisible from another effect; its duration is untouched.',
        });
    });

    // Fresh-append on empty buffs is pinned by the canonical success row above;
    // these rows cover the remaining activeBuffs branches on a success roll.
    it.each([
        {
            name: 'unrelated buffs are preserved and Hide is appended',
            buffs: [{ name: 'Bless', effect: 'bless' }],
            expected: [{ name: 'Bless', effect: 'bless' }, { name: 'Hide', effect: 'advantage_on_stealth' }],
        },
        {
            name: 'an existing Hide reveal marker is not duplicated (name+effect identity)',
            buffs: [{ name: 'Hide', effect: 'advantage_on_stealth' }],
            expected: [{ name: 'Hide', effect: 'advantage_on_stealth' }],
        },
        {
            // S306: the dedup is scoped to the marker itself — a DIFFERENT
            // feature's advantage_on_stealth buff (Blessing of the Trickster)
            // must NOT suppress the reveal marker (the hiddenRevealService
            // gate keys name+effect; a dropped marker kills the 2024 PHB
            // p.368 automatic terminators for a blessed hider).
            name: 'a Blessing of the Trickster buff does not suppress the reveal marker (S306 — merge, not drop)',
            buffs: [{ name: 'Blessing of the Trickster', effect: 'advantage_on_stealth', duration: 'long_rest' }],
            expected: [
                { name: 'Blessing of the Trickster', effect: 'advantage_on_stealth', duration: 'long_rest' },
                { name: 'Hide', effect: 'advantage_on_stealth' },
            ],
        },
    ])('writes activeBuffs exactly once with byte-exact contents when $name', async ({ buffs, expected }) => {
        const srw = vi.fn().mockResolvedValue(undefined);
        const { loadCombatSummary, getMonsterData } = contestBoard(12);
        const hooks = createHooks({ getRuntimeValue: grv({ lastAttack: { total: 18, d20: 12 }, buffs }), setRuntimeValue: srw, loadCombatSummary, getMonsterData });
        await useCharActionsBaseActions(hooks).handleHideAction();

        const buffWrites = srw.mock.calls.filter(c => c[1] === 'activeBuffs');
        expect(buffWrites).toEqual([['TestFighter', 'activeBuffs', expected, campaignName]]);
    });

    // S306: the 2024 leg — a 2024 hider who ALREADY carries Blessing of the
    // Trickster (2024 PHB Trickery Domain Cleric 3: "Advantage on Dexterity
    // (Stealth) checks… lasts until you finish a Long Rest or you use this
    // feature again" — self-targetable, so the cleric can bless themself and
    // hide) must still get the Hide reveal marker. The old effect-scoped dedup
    // dropped it; the marker is hiddenRevealService's positive-marker gate,
    // and without it the book's automatic terminators (2024 PHB p.368: the
    // Invisible condition ends on an attack roll / verbal cast / sound louder
    // than a whisper / being found) never fired for a blessed hider.
    it('2024: a Blessing of the Trickster buff does not dedup the Hide reveal marker away (S306 — the marker always survives)', async () => {
        const srw = vi.fn().mockResolvedValue(undefined);
        const blessing = { name: 'Blessing of the Trickster', effect: 'advantage_on_stealth', duration: 'long_rest' };
        const hooks = createHooks({
            getRuntimeValue: grv({ lastAttack: { total: 18, d20: 12 }, buffs: [blessing] }),
            setRuntimeValue: srw,
            playerStats: { ...basePlayerStats, rules: '2024' },
        });
        await useCharActionsBaseActions(hooks).handleHideAction();

        const buffWrites = srw.mock.calls.filter(c => c[1] === 'activeBuffs');
        expect(buffWrites).toEqual([['TestFighter', 'activeBuffs', [blessing, { name: 'Hide', effect: 'advantage_on_stealth' }], campaignName]]);
        // The Invisible-condition grant is unchanged (the reveal gate stays
        // positive-marker — never widened by this fix).
        const conditionWrites = srw.mock.calls.filter(c => c[1] === 'activeConditions');
        expect(conditionWrites).toEqual([['TestFighter', 'activeConditions', ['invisible'], campaignName]]);
    });

    // resolveStealthCheckContext channels: every conditionEffects/feats channel,
    // one row per guard branch; bonus is 0 throughout (base sheet, no exhaustion).
    it.each([
        { name: 'abilityCheckDisadvantage forces disadvantage', ce: { abilityCheckDisadvantage: true }, ctx: { forcedMode: 'disadvantage' } },
        { name: 'hexAbilityCheckDisadvantage on DEX forces disadvantage', ce: { hexAbilityCheckDisadvantage: true, hexAbilityCheckDisadvantageAbility: 'DEX' }, ctx: { forcedMode: 'disadvantage' } },
        { name: 'hexAbilityCheckDisadvantage on STR is ignored', ce: { hexAbilityCheckDisadvantage: true, hexAbilityCheckDisadvantageAbility: 'STR' }, ctx: {} },
        { name: 'skill-scoped abilityCheckAdvantage matches Stealth', ce: { abilityCheckAdvantage: true, abilityCheckAdvantageSkill: 'Stealth' }, ctx: { forcedMode: 'advantage' } },
        { name: 'skill-scoped abilityCheckAdvantage for Athletics is ignored', ce: { abilityCheckAdvantage: true, abilityCheckAdvantageSkill: 'Athletics' }, ctx: {} },
        { name: 'abilityCheckAdvantage without a skill applies to Stealth', ce: { abilityCheckAdvantage: true }, ctx: { forcedMode: 'advantage' } },
        { name: 'peerlessAthleteAdvantageSkills matches Stealth', ce: { peerlessAthleteAdvantageSkills: ['Stealth'] }, ctx: { forcedMode: 'advantage' } },
        { name: 'peerlessAthleteAdvantageSkills without Stealth is ignored', ce: { peerlessAthleteAdvantageSkills: ['Athletics'] }, ctx: {} },
        { name: 'advantage cancels disadvantage to neutral', ce: { abilityCheckDisadvantage: true, abilityCheckAdvantage: true }, ctx: { forcedMode: undefined } },
        { name: 'Skulker advantage requires 2024 rules (5e ignored)', stats: { rules: '5e', feats: ['Skulker'] }, ctx: {} },
        { name: '2024 without the Skulker feat rolls plain', stats: { rules: '2024', feats: [] }, ctx: {} },
    ])('resolves checkContext $name', async ({ ce, stats, ctx }) => {
        const hooks = createHooks({
            getRuntimeValue: grv({ lastAttack: { total: 18, d20: 12 } }),
            ...(ce ? { conditionEffects: ce } : {}),
            ...(stats ? { playerStats: { ...basePlayerStats, ...stats } } : {}),
        });
        await useCharActionsBaseActions(hooks).handleHideAction();

        expect(mockRollSkillCheck).toHaveBeenCalledWith('Stealth', 0, ctx);
    });

    it.each([
        {
            name: 'success',
            lastAttack: { total: 18, d20: 12 },
            popup: 'Hide successful! (Advantage from Skulker - Fog of War) (d20: 12 + 0 = 18) You gain the Invisible condition and advantage on Dexterity (Stealth) checks until you attack, take damage, or use Lesser Restoration to remove the condition.',
            log: 'Stealth check: 18 (Advantage from Skulker - Fog of War) (d20: 12 + 0) vs DC 15 — Success. Gained Invisible condition and advantage on Stealth checks.',
        },
        {
            name: 'failure',
            lastAttack: { total: 10, d20: 8 },
            popup: 'Hide failed! (Advantage from Skulker - Fog of War) (d20: 8 + 0 = 10) You remain visible.',
            log: 'Stealth check: 10 (Advantage from Skulker - Fog of War) (d20: 8 + 0) vs DC 15 — Failure. Did not gain the Invisible condition.',
        },
    ])('cites Skulker - Fog of War byte-exact in popup and log on $name', async ({ lastAttack, popup, log }) => {
        const hooks = createHooks({
            getRuntimeValue: grv({ lastAttack }),
            playerStats: { ...basePlayerStats, rules: '2024', feats: ['Skulker'] },
        });
        await useCharActionsBaseActions(hooks).handleHideAction();

        expect(mockRollSkillCheck).toHaveBeenCalledWith('Stealth', 0, { forcedMode: 'advantage' });
        expect(mockSetPopupHtml).toHaveBeenCalledWith({ type: 'automation_info', name: 'Hide', description: popup });
        expect(mockAddEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: 'TestFighter',
            abilityName: 'Hide',
            description: log,
        });
    });

    it.each([
        { name: 'exhaustion penalty subtracts from the bonus', exhaustionPenalty: 2, expected: -2 },
        { name: 'Pass Without Trace adds its bonus', ce: { passWithoutTraceBonus: 10 }, expected: 10 },
        { name: 'Jack of All Trades adds half proficiency when not proficient', stats: { skillProficiencies: [], automation: { passives: [{ type: 'jack_of_all_trades' }] } }, expected: 1 },
        { name: 'Jack of All Trades is skipped when proficient', stats: { skillProficiencies: ['Stealth'], automation: { passives: [{ type: 'jack_of_all_trades' }] } }, expected: 0 },
    ])('computes the Stealth bonus: $name', async ({ exhaustionPenalty, ce, stats, expected }) => {
        const hooks = createHooks({
            getRuntimeValue: grv({ lastAttack: { total: 18, d20: 12 } }),
            exhaustionPenalty: exhaustionPenalty ?? 0,
            ...(ce ? { conditionEffects: ce } : {}),
            ...(stats ? { playerStats: { ...basePlayerStats, ...stats } } : {}),
        });
        await useCharActionsBaseActions(hooks).handleHideAction();

        expect(mockRollSkillCheck).toHaveBeenCalledWith('Stealth', expected, {});
    });

    // Exhaustion x listed-bonus combine (2024 PHB Exhaustion: "When you make a
    // D20 Test, the roll is reduced by 2 times your Exhaustion level",
    // public/data/conditions.json; penalty produced at CharSheet.conditionEffects.js
    // `exhausted = 2 * exhaustionLevel`). computeStealthBonus is one linear
    // expression — `(listed ?? 0) - exhaustionPenalty` — so rows are picked by
    // distinguishable guard-mutation classes, not value permutations (the
    // bonus-absent controls are already pinned by the canonical rows above):
    // both-present subtraction, listed-intact zero-penalty control, and
    // listed-ZERO-still-penalized (kills a truthiness-skip `if (stealthSkill?.bonus)`
    // regression that would silently drop the penalty at listed 0).
    it.each([
        { name: 'listed bonus minus penalty (5 - 2)', listed: 5, exhaustionPenalty: 2, expected: 3 },
        { name: 'listed bonus intact at zero penalty (5 - 0)', listed: 5, exhaustionPenalty: 0, expected: 5 },
        { name: 'listed ZERO bonus still pays the penalty (0 - 2)', listed: 0, exhaustionPenalty: 2, expected: -2 },
    ])(
        'listed Stealth bonus and exhaustion penalty combine: $name',
        async ({ listed, exhaustionPenalty, expected }) => {
            const hooks = createHooks({
                getRuntimeValue: grv({ lastAttack: { total: 18, d20: 12 } }),
                playerStats: { ...basePlayerStats, abilities: stealthAbilities(listed) },
                exhaustionPenalty,
            });
            await useCharActionsBaseActions(hooks).handleHideAction();

            expect(mockRollSkillCheck).toHaveBeenCalledWith('Stealth', expected, {});
        }
    );

    // Sign-convention byte pin: a negative combined modifier flows into the popup/log
    // template unchanged ('+ -2'), preserving the existing display shape.
    it('renders the combined negative modifier byte-exact in popup and log (2 - 4 = -2)', async () => {
        const srw = vi.fn().mockResolvedValue(undefined);
        const { loadCombatSummary, getMonsterData } = contestBoard(12);
        const hooks = createHooks({
            getRuntimeValue: grv({ lastAttack: { total: 11, d20: 13 } }),
            setRuntimeValue: srw,
            playerStats: { ...basePlayerStats, abilities: stealthAbilities(2) },
            exhaustionPenalty: 4,
            loadCombatSummary,
            getMonsterData,
        });
        await useCharActionsBaseActions(hooks).handleHideAction();

        expect(mockRollSkillCheck).toHaveBeenCalledWith('Stealth', -2, {});
        expect(mockSetPopupHtml).toHaveBeenCalledWith({
            type: 'automation_info',
            name: 'Hide',
            description: "Hide failed! (d20: 13 + -2 = 11) No observer's Passive Wisdom (Perception) was beaten — you remain visible.",
        });
        expect(mockAddEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: 'TestFighter',
            abilityName: 'Hide',
            description: 'Stealth check: 11 (d20: 13 + -2) vs Passive Wisdom (Perception) — Failure. No observer beaten; you remain visible.',
        });
    });
});
