// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// autoRerollHandler — main lane: handle() router dispatch, Guarded Mind, save-reroll
// resource-cost decrements (success side), bardic die lane, generic psionic_energy_die
// lane (incl. zero-pool + _trackedResources-default ordering BEFORE the homing
// dispatch), and ally-range routing.
//
// Seam map for the autoRerollHandler.test.js quint:
//   autoRerollHandler.test.js (this file)   — router dispatch, Guarded Mind, resource
//                                               costs, bardic/psionic die lanes, ally-range routing
//   autoRerollHandler.attackRoll.test.js    — handleAttackRoll popup description full-string
//                                               composition + rerollAttackLeg delegation
//                                               (exactly-once miss→hit damage, own ability_use log)
//   autoRerollHandler.damagePaths.test.js   — applyMissTurnedHitDamage payload content
//   autoRerollHandler.miscPaths.test.js     — handleAbilityCheck / handleSaveRoll popup
//                                               composition, consumeResourceCost refusals at
//                                               zero, findAllyMissedAttack guard ordering
//                                               (incl. out-of-range fallback), bardic die
//                                               resolver refusal (fixpass#1023 dual-key wave)
//   autoRerollHandler.soul-blades.test.js   — Homing Strikes (CLA-320) gates and economy
//
// Production traffic (verified against public/data JSON + automation/index.js
// `auto_reroll: handleAutoReroll`):
//   - Peerless Skill (5e + 2024 classes.json) → bardic_inspiration_die lane.
//   - Indomitable / Fanatical Focus / Disciplined Survivor → target:'saving_throw' reroll
//     lane (Disciplined Survivor carries resourceCost:'focus_points' — live focus shape).
//   - Soul Blades (2024) → psionic_energy_die WITH psychic_blade_miss trigger: homing
//     gates live in the soul-blades lane; the zero-pool check and _trackedResources
//     default are computed BEFORE that dispatch and are owned here.
//   - Lucky / Fearless Aim carry no numeric bonus → terminal automationInfoPopup
//     fallthrough, pinned here.
//
// Honest findings (this pass, 2026-12-25):
//   - Consolidated the two "nothing-found terminal" cases (a save lastAttack on a
//     numeric-bonus row; an ally miss with NO range authored) into one it.each —
//     identical terminal, identical no-range-consult/no-write assertions.
//   - Removed the focus_points success-decrement test: miscPaths' "finite coercion
//     faces" test already pins the stored-value decrement write on the save lane
//     (focusPoints '2' → 1); this file kept the channel_divinity success test for
//     the unique handleSavingThrowReroll ability_use log string.
//   - Folded the bardic stored-uses decrement into the own-attack bardic test and
//     the psionic stored-energy decrement into the own-attack psionic test (each
//     now seeds a stored value and pins the decrement write in the same run).
//   - Corrupt-face it.each waves trimmed to the two discriminating faces ('abc' =
//     Number() NaN-coercion; Infinity = finiteness-vs-isNaN choice) per the
//     miscPaths channelDivinityCharges precedent — object/NaN/zero faces coerce to
//     the identical guard path.
//   - Bardic corrupt-die faces (authored 0 / authored null) merged into one it.each,
//     both WITH a valid class_specific sibling die — pinning first-key-present
//     no-fall-through for both corrupt faces.
//   - Guarded Mind legacy caveat (confirmed, unchanged): the authored feat row
//     (2024/feats.json) carries effect:'override_fail_to_success' + oncePer but NO
//     target:'saving_throw', so live execution goes through SavePromptModal.
//     findGuardedMindAction; the handleGuardedMind branch pinned here is the routable
//     shape (any custom row with target+effect+oncePer).
//
// Deterministic by construction: authored numbers fixed, dice mocked; the Math.random
// die rolls (bardic/psionic) are value-independent of every assertion — rolls are never
// pinned. Turn-based only: no game timers.

import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './autoRerollHandler.js';

// ── Mocks ──────────────────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    loadCombatSummary: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
    getDistanceFeet: vi.fn(),
    rangeToFeet: vi.fn((r) => {
        const m = String(r).match(/^(\d+)_?ft$/i);
        return m ? parseInt(m[1], 10) : null;
    }),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../../services/character/classFeatures.js', () => ({
    getClassFeatures: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

// ── Re-import after mocking ────────────────────────────────────

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';

// ── Helpers ────────────────────────────────────────────────────

function makeAction(overrides = {}) {
    // NOTE: automation overrides MERGE onto the authored base (type/bonus survive) —
    // a naive trailing `...overrides` would replace automation wholesale and silently
    // drop type:'auto_reroll' (automationInfoPopup reads action.automation.type).
    const { automation: automationOverrides, ...rest } = overrides;
    return {
        name: 'Test Auto Reroll',
        description: 'Reroll ability.',
        automation: {
            type: 'auto_reroll',
            bonus: 2,
            ...automationOverrides,
        },
        ...rest,
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestHero',
        proficiency: 3,
        class: { class_levels: [{ level: 1 }] },
        level: 1,
        resources: {},
        ...overrides,
    };
}

function makePlayerStatsForLevel(level, classOverrides = {}) {
    return makePlayerStats({
        level,
        class: {
            class_levels: [{ level, ...classOverrides }],
        },
    });
}

function mockLastAttack(attack) {
    getRuntimeValue.mockImplementation((name, key) => {
        if (name === 'campaign' && key === 'lastAttack') return attack;
        return null;
    });
}

// ── Tests ──────────────────────────────────────────────────────

describe('autoRerollHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockLastAttack(null);
        isWithinRange.mockResolvedValue(true);
    });

    // ── Router terminal exits ─────────────────────────────────────

    describe('router terminal exits', () => {
        it('should fall through to automationInfoPopup when bonusExpression is unrecognized and no bonus exists', async () => {
            // Live-shaped by Lucky (target 'd20', no bonus) and Fearless Aim rows:
            // rows this router sends to the terminal builder. Fresh failed miss +
            // no bonus + unrecognized expression → automationInfoPopup, and the
            // numeric lane is never entered (description stays the action's own).
            mockLastAttack({ rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false });

            const action = makeAction({
                automation: { bonusExpression: 'unknown_expression', bonus: undefined },
            });
            const result = await handle(action, makePlayerStats(), 'campaign', 'map');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Test Auto Reroll');
            expect(result.payload.automationType).toBe('auto_reroll');
            expect(result.payload.description).toBe('Reroll ability.');
            expect(addEntry).not.toHaveBeenCalled();
        });
    });

    // ── Ally missed attack with range (main owns ally routing) ───

    describe('ally missed attack with range', () => {
        it('should apply bonus to ally missed attack within range and log the ally-routed ability_use', async () => {
            mockLastAttack({ rollType: 'attack', attackerName: 'Ally', d20: 3, bonus: 5, targetAc: 15, hit: false });

            const action = makeAction({
                automation: { bonus: 2, range: '30_ft' },
            });
            const result = await handle(action, makePlayerStats(), 'campaign', 'map');

            expect(result.type).toBe('popup');
            // Ally-routed ability_use log composition is owned by this lane
            // (attackRoll lane owns the own-attack string, miscPaths the guards).
            expect(addEntry).toHaveBeenCalledWith(
                'campaign',
                expect.objectContaining({
                    type: 'ability_use',
                    characterName: 'TestHero',
                    abilityName: 'Test Auto Reroll',
                    targetName: 'Ally',
                    description: "TestHero used Test Auto Reroll: +2 to Ally's failed attack roll.",
                })
            );
        });

        it.each([
            { label: 'a save lastAttack', lastAttack: { rollType: 'save', targetName: 'TestHero', d20: 3, bonus: 2, saveType: 'Wisdom' } },
            { label: 'an ally miss with no range authored', lastAttack: { rollType: 'attack', attackerName: 'Ally', d20: 3, bonus: 5, targetAc: 15, hit: false } },
        ])('never consults range and lands the nothing-found terminal on $label', async ({ lastAttack }) => {
            // isFreshPlayerRoll accepts neither a save (not attack/check) nor an
            // ally's attack as the player's own fresh roll, and without an authored
            // range findAllyMissedAttack is never reached — identical terminal,
            // zero range checks, zero writes, zero log.
            mockLastAttack(lastAttack);

            const result = await handle(makeAction(), makePlayerStats(), 'campaign', 'map');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(
                'No recent failed attack roll or ability check found for you or any ally within range.'
            );
            expect(isWithinRange).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });
    });

    // ── Guarded Mind (target:'saving_throw' + override_fail_to_success + oncePer) ──

    describe('saving_throw with override_fail_to_success (Guarded Mind)', () => {
        const guardedAutomation = {
            target: 'saving_throw',
            effect: 'override_fail_to_success',
            oncePer: 'short_rest',
        };

        it.each([
            { saveType: 'Wisdom', label: 'WISDOM' },
            { saveType: 'INT', label: 'INT' },
        ])('should override a failed $saveType save to SUCCESS, stamp the rest tracker, and log the override', async ({ saveType, label }) => {
            // 'Wisdom' satisfies isValidSave via validAbilities; the abbreviated 'INT'
            // satisfies it via the abilityAbbrMap branch — both pin the same success path.
            mockLastAttack({ rollType: 'save', targetName: 'TestHero', d20: 3, bonus: 2, saveType });

            const action = makeAction({ automation: guardedAutomation });
            const result = await handle(action, makePlayerStats(), 'campaign', 'map');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(
                `<b>Test Auto Reroll</b><br/>${label}: d20(3) + 2 = 5 → <strong>SUCCESS (Guarded Mind)</strong>`
            );
            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', '_guardedMind_usedRest', 'rest', 'campaign');
            expect(addEntry).toHaveBeenCalledWith(
                'campaign',
                expect.objectContaining({
                    type: 'ability_use',
                    characterName: 'TestHero',
                    description: `TestHero used Test Auto Reroll to override a failed ${label} save.`,
                })
            );
        });

        it('should reject if already used this rest', async () => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'lastAttack') return { rollType: 'save', targetName: 'TestHero', d20: 3, bonus: 2, saveType: 'Wisdom' };
                if (name === 'TestHero' && key === '_guardedMind_usedRest') return 'rest';
                return null;
            });

            const action = makeAction({ automation: guardedAutomation });
            const result = await handle(action, makePlayerStats(), 'campaign', 'map');

            expect(result.payload.description).toBe('Test Auto Reroll can only be used once per Short or Long Rest.');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });

        it.each([
            { label: 'a save belonging to another creature', lastAttack: { rollType: 'save', targetName: 'OtherPlayer', d20: 3, bonus: 2, saveType: 'Wisdom' } },
            { label: 'a non-save lastAttack (own attack miss)', lastAttack: { rollType: 'attack', attackerName: 'TestHero', d20: 8, bonus: 5, targetAc: 15, hit: false } },
        ])('should refuse $label — not-found popup, no writes, no log', async ({ lastAttack }) => {
            // Both conjuncts of the router-level `!isSave || !isPlayerSave` guard land on
            // the identical message. (miscPaths pins the same message on the separate
            // handleSavingThrowReroll function.)
            mockLastAttack(lastAttack);

            const action = makeAction({ automation: guardedAutomation });
            const result = await handle(action, makePlayerStats(), 'campaign', 'map');

            expect(result.payload.description).toBe(
                'No recent saving throw found for TestHero. This feature can only be used shortly after a saving throw.'
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('should reject invalid save type (Strength)', async () => {
            mockLastAttack({ rollType: 'save', targetName: 'TestHero', d20: 3, bonus: 2, saveType: 'Strength' });

            const action = makeAction({ automation: guardedAutomation });
            const result = await handle(action, makePlayerStats(), 'campaign', 'map');

            expect(result.payload.description).toBe(
                'Test Auto Reroll only works on Intelligence, Wisdom, or Charisma saving throws.'
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });
    });

    // ── Saving-throw reroll lane resource-cost decrements (success side) ──
    // Refusals-at-zero AND the focus_points stored-value decrement are owned by
    // miscPaths ("finite coercion faces" pins focusPoints '2' → 1); only the
    // channel_divinity success leg stays here for the unique
    // handleSavingThrowReroll ability_use log string.

    describe('saving_throw with resource cost', () => {
        it('should consume channel divinity charges on success', async () => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'lastAttack') return { rollType: 'save', targetName: 'TestHero', d20: 3, bonus: 2, saveType: 'Wisdom' };
                if (name === 'TestHero' && key === 'channelDivinityCharges') return 2;
                return null;
            });

            const action = makeAction({
                automation: { bonus: undefined, target: 'saving_throw', resourceCost: 'channel_divinity' },
            });
            const stats = makePlayerStatsForLevel(5, { channel_divinity: 2 });
            const result = await handle(action, stats, 'campaign', 'map');

            expect(result.type).toBe('popup');
            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'channelDivinityCharges', 1, 'campaign');
            // Reroll-lane ability_use log string is owned here.
            expect(addEntry).toHaveBeenCalledWith(
                'campaign',
                expect.objectContaining({
                    type: 'ability_use',
                    characterName: 'TestHero',
                    description: 'TestHero used Test Auto Reroll to reroll a saving throw.',
                })
            );
        });
    });

    // ── Bardic inspiration die lane (Peerless Skill rows) ─────────

    describe('bardic_inspiration_die', () => {
        const bardicAction = () => makeAction({
            automation: { bonus: undefined, bonusExpression: 'bardic_inspiration_die' },
        });

        it('should roll bardic die and apply to own failed attack, decrementing the stored uses', async () => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'lastAttack') return { rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false };
                if (name === 'TestHero' && key === 'bardicInspirationUses') return 3;
                return null;
            });

            const stats = makePlayerStatsForLevel(1, { bardic_die: 6 });
            const result = await handle(bardicAction(), stats, 'campaign', 'map');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('d20(5)');
            // Die roll itself is Math.random — pin only the deterministic composition.
            expect(addEntry).toHaveBeenCalledWith(
                'campaign',
                expect.objectContaining({
                    biDieSize: 6,
                    characterName: 'TestHero',
                    description: expect.stringContaining('on attack: d20(5) + 5 = 10'),
                })
            );
            // Stored-uses branch: 3 stored → exactly one spent.
            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'bardicInspirationUses', 2, 'campaign');
        });

        // Item #15 unification (effectiveAc-precedence): the bardic log line must
        // claim the SAME resolved AC the resolution faces — cover-differing
        // fixture (base 12, effective 18): the log says vs AC 18, never the base.
        it('logs the effective AC on the attack line — cover-differing base 12 / effective 18', async () => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'lastAttack') return { rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 12, effectiveAc: 18, hit: false };
                if (name === 'TestHero' && key === 'bardicInspirationUses') return 3;
                return null;
            });

            const stats = makePlayerStatsForLevel(1, { bardic_die: 6 });
            await handle(bardicAction(), stats, 'campaign', 'map');

            expect(addEntry).toHaveBeenCalledWith(
                'campaign',
                expect.objectContaining({
                    description: expect.stringContaining('on attack: d20(5) + 5 = 10 vs AC 18 → MISS'),
                })
            );
        });

        it('should roll bardic die and apply to own failed ability check', async () => {
            mockLastAttack({ rollType: 'check', attackerName: 'TestHero', d20: 8, bonus: 3, checkName: 'Athletics' });

            const stats = makePlayerStatsForLevel(3, { bardic_die: 6 });
            const result = await handle(bardicAction(), stats, 'campaign', 'map');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Athletics');
            expect(addEntry).toHaveBeenCalledWith(
                'campaign',
                expect.objectContaining({
                    biDieSize: 6,
                    description: expect.stringContaining('on Athletics: d20(8) + 3 = 11'),
                })
            );
        });

        it('should return info when bardic inspiration has no uses remaining', async () => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'lastAttack') return { rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false };
                if (name === 'TestHero' && key === 'bardicInspirationUses') return 0;
                return null;
            });

            const stats = makePlayerStatsForLevel(1, { bardic_die: 6 });
            const result = await handle(bardicAction(), stats, 'campaign', 'map');

            expect(result.payload.description).toBe('Test Auto Reroll has no uses remaining. Recharges on a Long Rest.');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // W13=G12c promotion (G11-a list): one refusal row, zero writes.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'test_auto_reroll_refused',
                reason: 'no_uses_remaining',
                description: 'Test Auto Reroll refused: no uses remaining (recharges on a Long Rest). Nothing spent.',
            }));
        });

        // Corrupt bucket (validate-first, NaN-GATE family face — the miscPaths
        // consume* twins): `Number('abc')` is NaN and `NaN <= 0` is FALSE —
        // pre-fix the zero-uses gate PASSED and the spend wrote NaN−1 into the
        // runtime store. Post-fix: FAILS CLOSED — loud console.error, defect-
        // naming popup (Q14 corrupt-face copy shape; the zero-uses copy is NOT
        // it), ZERO writes, no refusal-log row (a corrupt store is NOT a W13=A
        // exhaustion row). Two faces cover the guard's two distinct failure
        // modes: 'abc' pins the Number() NaN-coercion face; Infinity pins the
        // FINITENESS choice (a Number.isNaN-based guard would miss it) — the
        // miscPaths channelDivinityCharges precedent: object/NaN buckets coerce
        // to the identical NaN path as 'abc'. The unset/rules-true baselines
        // (null → usesMax, numeric-string coercion) stay pinned above/below.
        it.each([
            ['a non-numeric string', 'abc'],
            ['an infinite number', Infinity],
        ])('names the defect — never exhaustion — with zero writes when the stored bardicInspirationUses bucket is %s', async (_label, corrupt) => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'lastAttack') return { rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false };
                if (name === 'TestHero' && key === 'bardicInspirationUses') return corrupt;
                return null;
            });

            const stats = makePlayerStatsForLevel(1, { bardic_die: 6 });
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(bardicAction(), stats, 'campaign', 'map');

                expect(result.payload.name).toBe('Test Auto Reroll');
                expect(result.payload.description).toBe('Test Auto Reroll could not be used — its stored bardicInspirationUses counter is invalid. Nothing was spent.');
                expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[autoRerollHandler] Refusing Bardic Inspiration spend — stored bardicInspirationUses is not a finite number:',
                    'TestHero', corrupt,
                );
                expect(setRuntimeValue).not.toHaveBeenCalled();
                // A corrupt store is NOT a W13=A exhaustion row — no campaign-log row.
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        // fixpass#1023 (#955 dual-key wave extended to this lane): the old
        // single-2024-key `bardic_die || 0` read made an authored 0 SILENTLY
        // skip the lane to the terminal popup. The resolver now validates
        // first: an authored null/0/non-numeric IS corrupt — loud
        // console.error + defect-naming popup, the lane never entered, zero
        // writes, no campaign-log row (a corrupt die is NOT a feature face).
        // BOTH faces carry a valid class_specific sibling die: the authored
        // face is the FIRST key present, so a corrupt authored face must NEVER
        // fall through to the valid sibling beside it (fixpass#1023 contract).
        it.each([
            ['a corrupt 0', 0],
            ['an authored null', null],
        ])('refuses loudly on $label authored bardic_die — never fabricates, never falls through to class_specific', async (_label, corruptDie) => {
            mockLastAttack({ rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false });

            const stats = makePlayerStatsForLevel(1, { bardic_die: corruptDie, class_specific: { bardic_inspiration_die: 10 } });
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(bardicAction(), stats, 'campaign', 'map');

                expect(result.type).toBe('popup');
                expect(result.payload.description).toBe('Test Auto Reroll could not be used — its Bardic Inspiration die is invalid. Nothing was spent.');
                expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[autoRerollHandler] Refusing Bardic Inspiration reroll — Bardic Inspiration die is missing or corrupt:',
                    'TestHero', corruptDie,
                );
                // The die guard sits ABOVE the uses read — the stored bucket is never consulted.
                expect(getRuntimeValue).not.toHaveBeenCalledWith('TestHero', 'bardicInspirationUses');
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        // fixpass#1023 regression face (#955 dual-key wave): 5e authors the die
        // at class_specific.bardic_inspiration_die (public/data/classes.json —
        // the level-5 rung is d8); the pre-fix single-2024-key read made every
        // 5e bard silently skip this lane. A 5e bard now gets the reroll.
        it('rolls the 5e class_specific bardic_inspiration_die on an own failed attack', async () => {
            mockLastAttack({ rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false });

            const stats = makePlayerStatsForLevel(5, { class_specific: { bardic_inspiration_die: 8 } });
            const result = await handle(bardicAction(), stats, 'campaign', 'map');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('d20(5)');
            // Die roll itself is Math.random — pin the deterministic composition
            // and the resolver's exact die size flowing into the log.
            expect(addEntry).toHaveBeenCalledWith(
                'campaign',
                expect.objectContaining({
                    biDieSize: 8,
                    characterName: 'TestHero',
                    description: expect.stringContaining('on attack: d20(5) + 5 = 10'),
                })
            );
            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'bardicInspirationUses', 2, 'campaign');
        });
    });

    // ── Generic psionic_energy_die lane ───────────────────────────
    // Homing gates live in soul-blades.test.js; the zero-pool check and the
    // _trackedResources default run BEFORE the homing dispatch and are owned here.

    describe('psionic_energy_die (generic path)', () => {
        const psionicAction = () => makeAction({
            automation: { bonus: undefined, bonusExpression: 'psionic_energy_die' },
        });

        it('should use psionic energy die on own failed attack, preferring _trackedResources max, and decrement the stored pool', async () => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'lastAttack') return { rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false };
                if (name === 'TestHero' && key === 'psionicEnergy') return 4;
                return null;
            });
            vi.mocked(evaluateAutoExpression).mockReturnValue(6);

            const stats = makePlayerStats({ level: 1, _trackedResources: { psionicEnergy: { max: 8 } } });
            const result = await handle(psionicAction(), stats, 'campaign', 'map');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('d20(5)');
            // Stored-uses branch: 4 stored against the tracked max 8 → log shows
            // 3/8 and exactly one point is spent.
            expect(addEntry).toHaveBeenCalledWith(
                'campaign',
                expect.objectContaining({
                    characterName: 'TestHero',
                    description: expect.stringMatching(/Psionic Energy Die: 1d6 \(\d\)\. Psionic Energy: 3\/8\./),
                })
            );
            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'psionicEnergy', 3, 'campaign');
        });

        // Item #15 unification (effectiveAc-precedence): the generic psionic log
        // line must claim the SAME resolved AC the resolution faces —
        // cover-differing fixture (base 12, effective 18).
        it('logs the effective AC on the attack line — cover-differing base 12 / effective 18', async () => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'lastAttack') return { rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 12, effectiveAc: 18, hit: false };
                if (name === 'TestHero' && key === 'psionicEnergy') return 4;
                return null;
            });
            vi.mocked(evaluateAutoExpression).mockReturnValue(6);

            const stats = makePlayerStats({ level: 1, _trackedResources: { psionicEnergy: { max: 8 } } });
            await handle(psionicAction(), stats, 'campaign', 'map');

            expect(addEntry).toHaveBeenCalledWith(
                'campaign',
                expect.objectContaining({
                    description: expect.stringContaining('on attack: d20(5) + 5 = 10 vs AC 18 → MISS'),
                })
            );
        });

        it('should use psionic energy die on own failed ability check', async () => {
            mockLastAttack({ rollType: 'check', attackerName: 'TestHero', d20: 8, bonus: 3, checkName: 'Perception' });
            vi.mocked(evaluateAutoExpression).mockReturnValue(6);

            const stats = makePlayerStats({ level: 1, _trackedResources: { psionicEnergy: { max: 4 } } });
            const result = await handle(psionicAction(), stats, 'campaign', 'map');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Perception');
            // Pins the _trackedResources.max read on the check leg too.
            expect(addEntry).toHaveBeenCalledWith(
                'campaign',
                expect.objectContaining({
                    description: expect.stringContaining('Psionic Energy: 3/4'),
                })
            );
        });

        it('should reject at zero pool BEFORE homing dispatch even on a valid psychic-blade miss', async () => {
            // Ordering contract soul-blades.test.js defers to this lane: the zero-pool
            // check sits above the psychic_blade_miss dispatch, so a fully homing-valid
            // miss still refuses with the pool message, never a homing refusal.
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'lastAttack') return { rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false, isPsychicBlade: true };
                if (name === 'TestHero' && key === 'psionicEnergy') return 0;
                return null;
            });

            const action = makeAction({
                automation: {
                    bonus: undefined,
                    bonusExpression: 'psionic_energy_die',
                    trigger: 'psychic_blade_miss',
                    condition: 'psychic_blade_miss',
                },
            });
            const result = await handle(action, makePlayerStats({ level: 1 }), 'campaign', 'map');

            expect(result.payload.description).toBe('Test Auto Reroll: No Psionic Energy remaining. Recharges on a Short or Long Rest.');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // W13=A (unlogged-refusal fix 2026-12-15): the zero-pool gate now
            // leaves exactly one campaign-log refusal row (popup unchanged).
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'test_auto_reroll_refused',
                reason: 'no_psionic_energy',
                characterName: 'TestHero',
                description: 'Test Auto Reroll refused: no Psionic Energy remaining (recharges on a Short or Long Rest). Nothing spent.',
            }));
            expect(evaluateAutoExpression).not.toHaveBeenCalled();
        });

        // Corrupt bucket (validate-first, NaN-GATE family face — the same
        // idiom as the bardic lane above and the miscPaths consume* twins):
        // `NaN <= 0` is FALSE, so pre-fix the zero-pool gate PASSED and the
        // spend wrote NaN−1 (the homing and generic legs both sit below the
        // guard — same ordering as the zero-pool gate above). Two faces cover
        // the guard's two distinct failure modes ('abc' = Number() NaN-
        // coercion; Infinity = finiteness-vs-isNaN), per the miscPaths
        // precedent. The _trackedResources-default and unset baselines stay
        // pinned above/below.
        it.each([
            ['a non-numeric string', 'abc'],
            ['an infinite number', Infinity],
        ])('names the defect — never exhaustion — with zero writes when the stored psionicEnergy bucket is %s', async (_label, corrupt) => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'lastAttack') return { rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false };
                if (name === 'TestHero' && key === 'psionicEnergy') return corrupt;
                return null;
            });
            vi.mocked(evaluateAutoExpression).mockReturnValue(6);

            const stats = makePlayerStats({ level: 1, _trackedResources: { psionicEnergy: { max: 6 } } });
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(psionicAction(), stats, 'campaign', 'map');

                expect(result.payload.name).toBe('Test Auto Reroll');
                expect(result.payload.description).toBe('Test Auto Reroll could not be used — its stored psionicEnergy counter is invalid. Nothing was spent.');
                expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
                // wave-77 single-operand form: the defect names BOTH legs (the
                // corrupt stored bucket OR the corrupt tracked max) with the
                // raw faces for diagnosis.
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[autoRerollHandler] Refusing Psionic Energy spend — psionicEnergy is not a finite number (corrupt stored bucket or corrupt tracked max):',
                    'TestHero', { storedUses: corrupt, defaultMax: 6 },
                );
                expect(setRuntimeValue).not.toHaveBeenCalled();
                // The guard sits above the die-size evaluation — no roll work.
                expect(evaluateAutoExpression).not.toHaveBeenCalled();
                // A corrupt store is NOT a W13=A exhaustion row — no campaign-log row.
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        // Digest #25 absent-stored DIVERGENT face (SESSION 29 wave-77 ruling):
        // the it.each above corrupts the STORED bucket (the two-operand
        // presence form's first operand is TRUE there). Here the stored bucket
        // is ABSENT (first operand FALSE) — the corrupt _trackedResources max
        // ('abc' survives the `?? 6` leg, raw unwrapped) flows into currentUses
        // the same way → not finite → `NaN/'abc' <= 0` FALSE → the zero-pool
        // gate would PASS → the spend would write NaN−1. The single-operand
        // guard validates the resolved counter REGARDLESS of stored presence.
        it('corrupt tracked max + ABSENT stored psionicEnergy refuses loudly with zero writes (wave-77 absent-stored ruling, digest #25)', async () => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'lastAttack') return { rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false };
                if (name === 'TestHero' && key === 'psionicEnergy') return null; // stored ABSENT
                return null;
            });
            vi.mocked(evaluateAutoExpression).mockReturnValue(6);

            const stats = makePlayerStats({ level: 1, _trackedResources: { psionicEnergy: { max: 'abc' } } });
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(psionicAction(), stats, 'campaign', 'map');

                expect(result.payload.name).toBe('Test Auto Reroll');
                expect(result.payload.description).toBe('Test Auto Reroll could not be used — its stored psionicEnergy counter is invalid. Nothing was spent.');
                expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[autoRerollHandler] Refusing Psionic Energy spend — psionicEnergy is not a finite number (corrupt stored bucket or corrupt tracked max):',
                    'TestHero', { storedUses: null, defaultMax: 'abc' },
                );
                expect(setRuntimeValue).not.toHaveBeenCalled();
                // The guard sits above the die-size evaluation — no roll work.
                expect(evaluateAutoExpression).not.toHaveBeenCalled();
                // A corrupt pool is NOT a W13=A exhaustion row — no campaign-log row.
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('should default to 6 psionic energy when _trackedResources is missing', async () => {
            mockLastAttack({ rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false });
            vi.mocked(evaluateAutoExpression).mockReturnValue(6);

            const result = await handle(psionicAction(), makePlayerStats({ level: 1 }), 'campaign', 'map');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('d20(5)');
            // The log denominators pin the `?? 6` defaultMax (vs max-8 tracked above).
            expect(addEntry).toHaveBeenCalledWith(
                'campaign',
                expect.objectContaining({
                    description: expect.stringContaining('Psionic Energy: 5/6'),
                })
            );
        });

        // fixpass#583 / A3 template (protectiveFieldHandler max:0 pin):
        // `?.max || 6` resurrected an explicit max:0 pool. `??` honors the
        // genuine 0: a re-armed (null) pool against a zeroed max resolves to
        // 0 and refuses at the zero-pool gate — not resurrected to 6.
        // Mutant-discriminating: revert `??` to `||` → RED.
        it('honors an explicit max:0 pool — a re-armed zero-max pool refuses, not resurrects to 6', async () => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'lastAttack') return { rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false };
                if (name === 'TestHero' && key === 'psionicEnergy') return null;
                return null;
            });

            const stats = makePlayerStats({ level: 1, _trackedResources: { psionicEnergy: { max: 0 } } });
            const result = await handle(psionicAction(), stats, 'campaign', 'map');

            expect(result.payload.description).toBe('Test Auto Reroll: No Psionic Energy remaining. Recharges on a Short or Long Rest.');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                reason: 'no_psionic_energy',
            }));
            // The zero-pool gate sits above the die evaluation — no roll work.
            expect(evaluateAutoExpression).not.toHaveBeenCalled();
        });

        // No-fallback law (B5-13 family / charter Class A — A3b die-guard
        // wave, the protectiveFieldHandler corrupt-die suite template): the
        // resolver refuses a corrupt/missing energy_die_type with a
        // non-numeric face (the token survives verbatim). Pre-fix the generic
        // leg rolled the face as-is → NaN bonus (or, via the resolver's old
        // `|| 6`, a fabricated d6). Validate-first: loud refusal, no roll, no
        // spend, no log row, zero writes (developer guard — no W13=A row).
        // B5-13 test shape (it.each corrupt faces).
        // Two discriminating faces: the surviving token (the resolver's
        // production corrupt face — Number() → NaN refusal) and a FRACTIONAL
        // die (fixpass#1006, ledger #10, Theme-1 die family — #953 finding 3:
        // 1.5 → '1d1.5' junk; isInteger subsumes isFinite, which the old
        // finite-and-positive contract admitted). Non-numeric strings /
        // undefined / zero all coerce onto the token face's identical
        // NaN-or-non-positive refusal path.
        it.each([
            ['the surviving token face', 'psionic_energy_die'],
            ['a FRACTIONAL die (1.5)', 1.5],
        ])('refuses on a corrupt psionic die (%s) — zero writes, no roll, no log row', async (_label, dieFace) => {
            mockLastAttack({ rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false });
            vi.mocked(evaluateAutoExpression).mockReturnValue(dieFace);

            const stats = makePlayerStats({ level: 1, _trackedResources: { psionicEnergy: { max: 6 } } });
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(psionicAction(), stats, 'campaign', 'map');

                expect(result.payload.description).toBe('Test Auto Reroll could not be used — its Psionic Energy die is invalid. Nothing was spent.');
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[autoRerollHandler] psionic energy die is missing or corrupt — refusing to fabricate a die:',
                    'TestHero', dieFace,
                );
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });
    });
});
