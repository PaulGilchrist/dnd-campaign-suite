// @maintained-by-ai 2026-11-28
// Damage lane of useModalHandlers (lane split #357): divine fury / generic / modifier /
// enhanced-unarmed choice-skip handlers + the no-pending gate table. Registry contract and
// handleMasteryClose live in useModalHandlers.test.js; consumers' wiring is mocked there.
//
// fixpass#390 regression (CLA-016 inert-rider family, MODAL-lane twin of #389):
// handleEnhancedUnarmedChoice token-resolves disk-row damageExpressions (2024 feats.json
// Unarmed Fighting '1d6/1d8 + STR modifier') through resolveDiceExpression BEFORE rolling —
// the raw token string is NULL to diceRoller (NdM/constants only), which silently dropped
// the bonus. The resolver runs REAL here (its bytes are owned by automationExpressions.test.js,
// cited, not re-pinned); positive-STR / negative-STR (the #385 sign-aware fold rides the
// resolver) / loud-refusal legs at the handleEnhancedUnarmedChoice tail, mirroring the
// step-side precedent lane (attackRollDamageSteps-featureDamage.test.js).
//
// W6(a) ruling (test-maintain-gated.md, Wave 6 — REPLACEMENT SEMANTICS): the disk feat
// text is literal ('1d6 plus your Strength modifier INSTEAD OF the normal damage of an
// Unarmed Strike' — 2024 feats.json:3248), so handleEnhancedUnarmedChoice REPLACES the
// normal unarmed-strike damage roll (formula/total/rolls), never adds to it. The #390 pins
// below flip with the ruling same-change; the step-side twin flips in
// attackRollDamageSteps-featureDamage.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useModalHandlers from './useModalHandlers.js';

// Services the damage lane calls directly — controllable, deterministic values.
// Owner ruling 2026-12-19 [10] (rider crit = CRIT-DOUBLES): rollExpressionDoubled
// joins the factory — the rider modal lane's crit face rolls the canonical
// doubled dispatcher (the step lane's twin pin lives in
// attackRollDamageSteps-featureDamage.test.js). markCritDoubledGroups is NOT
// mocked: the shared zero-import stamp (services/combat/critFormulaStamp.js)
// runs REAL here, so the `*2` formula bytes are pinned against the live idiom.
vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionDoubled: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(),
    // Hook destructures this at module load for the flurry lane (not exercised here).
    getCombatSummary: vi.fn(),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    setRuntimeValue: vi.fn(),
    // Imported by live-graph savePrompt.js / openHandTechniqueHandler.js (never called here).
    getRuntimeValue: vi.fn(),
}));

// Non-damage deps imported at module level by useModalHandlers.js — or reached through the
// live openHandTechniqueHandler/conditionSaveService registry chain. Runtime-probed: removing
// these mocks (or the `handle`/`getTargetFromAttacker` keys) fails at import or via the
// feature registry, so each supplied name is load-required even though the damage lane
// never calls them.
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    // Imported by live-graph openHandTechniqueHandler.js (lazy binding, never called here).
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../services/automation/handlers/class-sorcerer/starryFormHandler.js', () => ({
    applyConstellationOption: vi.fn(),
    handle: vi.fn(),
}));

vi.mock('../../services/automation/handlers/class-sorcerer/twinklingConstellationHandler.js', () => ({
    applyConstellationOption: vi.fn(),
    handle: vi.fn(),
}));

vi.mock('../../services/automation/handlers/combat/bonusAttacksHandler.js', () => ({
    applyFlurryOfBlows: vi.fn(),
    handle: vi.fn(),
}));

// B3 (fixpass#1137): the shared Elemental Strikes save-or-move leg — mocked so the
// handleElementalStrikesChoice commit is pinned deterministically (the service's own
// save/log/move contract lives in elementalStrikesHandler.test.js).
vi.mock('../../services/automation/handlers/combat/elementalStrikesHandler.js', () => ({
    applyElementalStrikesSave: vi.fn(() => Promise.resolve()),
}));

import { rollExpression, rollExpressionDoubled } from '../../services/dice/diceRoller.js';
import { getCurrentCombatRound } from '../../services/encounters/combatData.js';
import { setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { applyElementalStrikesSave } from '../../services/automation/handlers/combat/elementalStrikesHandler.js';

function createDeps(overrides = {}) {
    const modalState = {};
    return {
        playerStats: { name: 'TestFighter', ...overrides.playerStats },
        campaignName: 'test-campaign',
        pendingDamage: null,
        proceedWithDamage: vi.fn(),
        setPendingDamage: vi.fn(),
        setModalState: vi.fn((updates) => Object.assign(modalState, updates)),
        modalState,
        setPopupHtml: vi.fn(),
        ...overrides,
    };
}

describe('useModalHandlers - damage type handlers', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getCurrentCombatRound.mockReturnValue(4);
        rollExpression.mockReturnValue({ total: 3, rolls: [3], modifier: 0 });
    });

    describe('gate refusals (no pending damage)', () => {
        it.each([
            ['handleDivineFuryDamageType', 'divineFuryChoice'],
            ['handleDivineFurySkip', 'divineFuryChoice'],
            ['handleGenericDamageTypeChoice', 'damageTypeChoice'],
            ['handleGenericDamageTypeSkip', 'damageTypeChoice'],
            ['handleDamageTypeModifierChoice', 'damageTypeChoice'],
            ['handleDamageTypeModifierSkip', 'damageTypeChoice'],
            ['handleEnhancedUnarmedChoice', 'damageTypeChoice'],
            ['handleEnhancedUnarmedSkip', 'damageTypeChoice'],
        ])('%s closes its modal but never proceeds or records anything', (handlerName, modalKey) => {
            const deps = createDeps();
            useModalHandlers(deps)[handlerName]('Radiant');
            expect(deps.setModalState).toHaveBeenCalledWith({ [modalKey]: null });
            expect(deps.proceedWithDamage).not.toHaveBeenCalled();
            expect(deps.setPendingDamage).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });
    });

    // Divine Fury and the generic once-per-turn handler share one merge shape: append
    // 'bonusExpr [chosenType.toLowerCase()]', add totals/rolls, spend one runtime key.
    // Divine Fury hardcodes its key; the generic handler spends pending.oncePerTurnKey.
    // Shape (B5-1 re-census convergence 2026-12-20): BOTH stamps are the canonical
    // { round, activeCreature } record. The generic oncePerTurnKey writer was formerly
    // EXCLUDED from convergence (owner ruling 2026-12-19 BATCH-2, fixpass#847) while
    // the step lane was still bare-on-bare; the WAVE BATCH D reader convergence
    // (attackRollBonuses weaponHitBonusSpent reads stored.round + NaN-GATE) made the
    // bare stamp resolve NaN and FAIL CLOSED (the bonus refused for the rest of combat
    // after the first modal confirm), so B5-1 converged the generic writer onto the
    // record — its expected stamp is no longer BARE.
    describe('bonus-dice choice handlers (Divine Fury + generic)', () => {
        it.each([
            ['handleDivineFuryDamageType', 'divineFuryChoice', undefined, '_divineFuryUsedRound', { round: 4, activeCreature: 'TestFighter' }],
            ['handleGenericDamageTypeChoice', 'damageTypeChoice', '_DivineStrike_usedRound', '_DivineStrike_usedRound', { round: 4, activeCreature: 'TestFighter' }],
        ])('%s appends the bonus dice with lowercased type, records the used round on %s, then proceeds with combined damage', (handlerName, modalKey, oncePerTurnKey, expectedUsedKey, expectedStamp) => {
            const pending = {
                attack: { name: 'Fury of the Gods' },
                formula: '2d6',
                total: 7,
                rolls: [3, 4],
                modifier: 1,
                bonusExpr: '1d6',
                bonusTotal: 3,
                bonusRolls: [3],
                ...(oncePerTurnKey ? { oncePerTurnKey } : {}),
            };
            const deps = createDeps({ pendingDamage: pending });
            useModalHandlers(deps)[handlerName]('Thunder');
            expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', expectedUsedKey, expectedStamp, 'test-campaign');
            expect(deps.setModalState).toHaveBeenCalledWith({ [modalKey]: null });
            expect(deps.setPendingDamage).toHaveBeenCalledWith(null);
            expect(deps.proceedWithDamage).toHaveBeenCalledWith({
                attack: pending.attack,
                formula: '2d6 + 1d6 [thunder]',
                total: 10,
                rolls: [3, 4, 3],
                modifier: 1,
            });
        });

        it('generic choice still applies combined damage but spends nothing when oncePerTurnKey is absent', () => {
            const pending = {
                attack: { name: 'Extra Damage' },
                formula: '1d6',
                total: 5,
                rolls: [5],
                modifier: 0,
                bonusExpr: '1d6',
                bonusTotal: 3,
                bonusRolls: [3],
            };
            const deps = createDeps({ pendingDamage: pending });
            useModalHandlers(deps).handleGenericDamageTypeChoice('Fire');
            expect(deps.proceedWithDamage).toHaveBeenCalledWith({
                attack: pending.attack,
                formula: '1d6 + 1d6 [fire]',
                total: 8,
                rolls: [5, 3],
                modifier: 0,
            });
            expect(deps.setPendingDamage).toHaveBeenCalledWith(null);
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });
    });

    describe('bonus-dice skip handlers (Divine Fury + generic)', () => {
        it.each([
            ['handleDivineFurySkip', 'divineFuryChoice', '1d8+3', [5, 5], 3],
            ['handleGenericDamageTypeSkip', 'damageTypeChoice', '1d6', [5], 0],
        ])('%s proceeds with the untouched original damage — never peeking the bonus fields — and records no used round', (handlerName, modalKey, formula, rolls, modifier) => {
            const pending = {
                attack: { name: 'Skipped Attack' },
                formula,
                total: rolls.reduce((a, b) => a + b, 0) + modifier,
                rolls,
                modifier,
                bonusExpr: '1d8',
                bonusTotal: 4,
                bonusRolls: [4],
            };
            const deps = createDeps({ pendingDamage: pending });
            useModalHandlers(deps)[handlerName]();
            expect(deps.setModalState).toHaveBeenCalledWith({ [modalKey]: null });
            expect(deps.setPendingDamage).toHaveBeenCalledWith(null);
            expect(deps.proceedWithDamage).toHaveBeenCalledWith({
                attack: pending.attack,
                formula,
                total: pending.total,
                rolls,
                modifier,
            });
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });
    });

    describe('handleDamageTypeModifierChoice', () => {
        // Guard-table pair (#1348): two pendings differing ONLY in _damageTypeModifier
        // presence, fed the SAME multi-annotation formula, must produce DIFFERING outputs.
        // The bracket rewrite is legal only alongside the modifier spend — absence means
        // nothing was spent, so the displayed label stays byte-untouched (the pre-fix
        // defect rewrote '[bludgeoning]' to the chosen type while spending nothing).
        it('rewrites only the first annotation, lowercases attack.damageType, and spends the derived key ONLY when _damageTypeModifier is present', () => {
            const formula = '1d12+3 [bludgeoning] + 3d6 [fire]';
            const makePending = (modifier) => ({
                attack: { name: 'Unarmed Strike', damageType: 'bludgeoning' },
                formula,
                total: 31,
                rolls: [31],
                modifier: 3,
                ...(modifier ? { _damageTypeModifier: modifier } : {}),
            });

            // Absent modifier: pre-fix defect rewrote the first bracket while nothing was spent.
            const absent = makePending(null);
            const depsAbsent = createDeps({ pendingDamage: absent });
            useModalHandlers(depsAbsent).handleDamageTypeModifierChoice('Radiant');
            expect(absent.attack.damageType).toBe('bludgeoning');
            expect(depsAbsent.setPendingDamage).toHaveBeenCalledWith(null);
            expect(depsAbsent.proceedWithDamage).toHaveBeenCalledWith({
                attack: absent.attack,
                formula,
                total: 31,
                rolls: [31],
                modifier: 3,
            });
            expect(setRuntimeValue).not.toHaveBeenCalled();

            // Present modifier: first annotation only is rewritten, second stays, key spent.
            const present = makePending({ name: 'Empowered Strikes' });
            const depsPresent = createDeps({ pendingDamage: present });
            useModalHandlers(depsPresent).handleDamageTypeModifierChoice('Radiant');
            expect(present.attack.damageType).toBe('radiant');
            expect(depsPresent.setModalState).toHaveBeenCalledWith({ damageTypeChoice: null });
            expect(depsPresent.setPendingDamage).toHaveBeenCalledWith(null);
            expect(depsPresent.proceedWithDamage).toHaveBeenCalledWith({
                attack: present.attack,
                formula: '1d12+3 [radiant] + 3d6 [fire]',
                total: 31,
                rolls: [31],
                modifier: 3,
            });
            expect(setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', '_Empowered_Strikes_usedRound', { round: 4, activeCreature: 'TestFighter' }, 'test-campaign');
        });
    });

    describe('handleDamageTypeModifierSkip', () => {
        it('spends the derived runtime key but leaves damage type and formula untouched', () => {
            const pending = {
                attack: { name: 'Empowered Strikes', damageType: 'slashing' },
                formula: '1d8 [slashing]',
                total: 5,
                rolls: [5],
                modifier: 0,
                _damageTypeModifier: { name: 'Empowered Strikes' },
            };
            const deps = createDeps({ pendingDamage: pending });
            useModalHandlers(deps).handleDamageTypeModifierSkip();
            expect(pending.attack.damageType).toBe('slashing');
            expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', '_Empowered_Strikes_usedRound', { round: 4, activeCreature: 'TestFighter' }, 'test-campaign');
            expect(deps.setModalState).toHaveBeenCalledWith({ damageTypeChoice: null });
            expect(deps.setPendingDamage).toHaveBeenCalledWith(null);
            expect(deps.proceedWithDamage).toHaveBeenCalledWith({
                attack: pending.attack,
                formula: '1d8 [slashing]',
                total: 5,
                rolls: [5],
                modifier: 0,
            });
        });
    });

    // B3 (fixpass#1137) — Elemental Attunement ELEMENTAL STRIKES commit (hook lane).
    describe('handleElementalStrikesChoice / handleElementalStrikesSkip', () => {
        const eaToken = { featureName: 'Elemental Attunement', saveType: 'STR', saveDc: 15, targetName: 'Goblin' };

        it('choice swaps the damage type (bracket rewrite, NO once-per-turn latch), lands the typed damage, and forces the shared save leg', () => {
            const pending = {
                attack: { name: 'Unarmed Strike', damageType: 'bludgeoning' },
                formula: '1d8 [bludgeoning]',
                total: 7,
                rolls: [7],
                modifier: 3,
                _elementalStrikes: eaToken,
            };
            const deps = createDeps({ pendingDamage: pending });
            useModalHandlers(deps).handleElementalStrikesChoice('Fire');

            expect(pending.attack.damageType).toBe('fire');
            expect(deps.setModalState).toHaveBeenCalledWith({ damageTypeChoice: null });
            expect(deps.setPendingDamage).toHaveBeenCalledWith(null);
            expect(deps.proceedWithDamage).toHaveBeenCalledWith({
                attack: pending.attack,
                formula: '1d8 [fire]',
                total: 7,
                rolls: [7],
                modifier: 3,
            });
            // The row's save contract + target ride into the shared save-or-move leg.
            expect(applyElementalStrikesSave).toHaveBeenCalledWith({
                targetName: 'Goblin',
                saveType: 'STR',
                saveDc: 15,
                playerName: 'TestFighter',
                featureName: 'Elemental Attunement',
                campaignName: 'test-campaign',
            });
            // NO once-per-turn latch — the book grants the choice on EVERY hit.
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it('skip lands the normal damage untouched and forces NO save', () => {
            const pending = {
                attack: { name: 'Unarmed Strike', damageType: 'bludgeoning' },
                formula: '1d8 [bludgeoning]',
                total: 7,
                rolls: [7],
                modifier: 3,
                _elementalStrikes: eaToken,
            };
            const deps = createDeps({ pendingDamage: pending });
            useModalHandlers(deps).handleElementalStrikesSkip();

            expect(pending.attack.damageType).toBe('bludgeoning');
            expect(deps.proceedWithDamage).toHaveBeenCalledWith({
                attack: pending.attack,
                formula: '1d8 [bludgeoning]',
                total: 7,
                rolls: [7],
                modifier: 3,
            });
            expect(applyElementalStrikesSave).not.toHaveBeenCalled();
        });

        it('refuses LOUDLY without an _elementalStrikes token — lands base damage, forces no save', () => {
            const pending = {
                attack: { name: 'Unarmed Strike', damageType: 'bludgeoning' },
                formula: '1d8 [bludgeoning]',
                total: 7,
                rolls: [7],
                modifier: 3,
            };
            const deps = createDeps({ pendingDamage: pending });
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                useModalHandlers(deps).handleElementalStrikesChoice('Fire');
                expect(pending.attack.damageType).toBe('bludgeoning');
                expect(deps.proceedWithDamage).toHaveBeenCalledWith({
                    attack: pending.attack,
                    formula: '1d8 [bludgeoning]',
                    total: 7,
                    rolls: [7],
                    modifier: 3,
                });
                expect(applyElementalStrikesSave).not.toHaveBeenCalled();
                expect(errSpy).toHaveBeenCalled();
            } finally {
                errSpy.mockRestore();
            }
        });
    });

    // Owner ruling 2026-12-19 (Empowered Strikes latch fix): the once-per-turn
    // reader (attackRollPostDamage.js:59, W11(a)) gates on stored?.round ===
    // round. The writers above formerly stamped a BARE round number, so a spent
    // latch read unspent (undefined !== round), the gate never fired, and the
    // damage-type chooser re-offered on every unarmed hit in the same round.
    // These pins wire each writer's stamp through the reader's EXACT predicate:
    // a spent Empowered Strikes must read as SPENT — no re-offer. A regression
    // to the bare-number stamp fails both the toEqual and the predicate leg.
    describe('once-per-turn gate contract — a spent Empowered Strikes reads as spent', () => {
        const spentPending = () => ({
            attack: { name: 'Unarmed Strike', damageType: 'bludgeoning' },
            formula: '1d8 [bludgeoning]',
            total: 5,
            rolls: [5],
            modifier: 0,
            _damageTypeModifier: { name: 'Empowered Strikes' },
        });

        const stampedLatch = () => {
            const call = setRuntimeValue.mock.calls.find(([, key]) => key === '_Empowered_Strikes_usedRound');
            expect(call).toBeDefined();
            return call[2];
        };

        it('handleDamageTypeModifierChoice: the stamp satisfies the reader predicate (stored?.round === round) — the chooser does NOT re-offer', () => {
            const deps = createDeps({ pendingDamage: spentPending() });
            useModalHandlers(deps).handleDamageTypeModifierChoice('Radiant');
            const stored = stampedLatch();
            expect(stored).toEqual({ round: 4, activeCreature: 'TestFighter' });
            // The reader's verbatim comparison (attackRollPostDamage.js:59), fed
            // the same round source (getCurrentCombatRound → 4 in this lane).
            expect(stored?.round === getCurrentCombatRound('test-campaign')).toBe(true);
        });

        it('handleDamageTypeModifierSkip: the skip face burns the same gate-matching record', () => {
            const deps = createDeps({ pendingDamage: spentPending() });
            useModalHandlers(deps).handleDamageTypeModifierSkip();
            const stored = stampedLatch();
            expect(stored).toEqual({ round: 4, activeCreature: 'TestFighter' });
            expect(stored?.round === getCurrentCombatRound('test-campaign')).toBe(true);
        });
    });

    describe('handleEnhancedUnarmedChoice', () => {
        // fixpass#1159 (S87 — #1148's 6a/6b ruling shape on this lane's option
        // label): the retired `|| 'same_as_weapon'` tail FABRICATED the
        // declaration token whenever the option omitted damageType. Census: the
        // disk rows reaching this lane (2024/feats.json 'Unarmed Fighting' →
        // Enhanced Unarmed Strike, 1d6/1d8 options; 'Tavern Brawler' → Enhanced
        // Unarmed Strike, 1d4 option — S255) ALL author an EXPLICIT type on
        // every option ('Bludgeoning'), so the absent face is corrupt-only and
        // the DECLARED-token face is hand-built-runtime-only. Row 1 is the
        // explicit byte-identity control; row 2 is the declared-token name-leg
        // resolution (#1148's resolver shape — the rider's OWN name as authored).
        it.each([
            ['annotates the option damageType', 'force', '1d4 [force]'],
            ['resolves a declared same_as_weapon through the rider name leg', 'same_as_weapon', '1d4 [Unarmed Fighting]'],
        ])('rolls the damage_bonus rider and REPLACES the normal damage — %s', (_label, damageType, expectedFormula) => {
            const pending = {
                attack: { name: 'Unarmed Strike' },
                formula: '1d4',
                total: 5,
                rolls: [5],
                rider: 'rider-ctx',
                _attackRider: {
                    name: 'Unarmed Fighting',
                    options: [{ name: 'Damage Bonus', effect: 'damage_bonus', damageExpression: '1d4', damageType }],
                },
            };
            const deps = createDeps({ pendingDamage: pending });
            useModalHandlers(deps).handleEnhancedUnarmedChoice('Damage Bonus');
            expect(rollExpression).toHaveBeenCalledWith('1d4');
            // Non-crit face: the doubled roller is never touched (the dispatcher
            // gate is pending.isCrit — owner ruling 2026-12-19 [10]).
            expect(rollExpressionDoubled).not.toHaveBeenCalled();
            expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', '_Unarmed_Fighting_usedRound', { round: 4, activeCreature: 'TestFighter' }, 'test-campaign');
            expect(deps.setModalState).toHaveBeenCalledWith({ damageTypeChoice: null });
            expect(deps.setPendingDamage).toHaveBeenCalledWith(null);
            // W6(a) replacement: the rider roll REPLACES the base 1d4 payload
            // (total 3, rolls [3] from the lane stub) — never adds to it.
            expect(deps.proceedWithDamage).toHaveBeenCalledWith({
                attack: pending.attack,
                formula: expectedFormula,
                total: 3,
                rolls: [3],
                modifier: 'rider-ctx',
            });
        });

        // ── fixpass#1159 S87 — the 6a/6b refusal + borrow legs (the FLIP of the
        // old 'falls back to same_as_weapon when option omits damageType' blessing
        // row, which blessed '1d4 [same_as_weapon]'). ──
        it('refuses a typeless option label LOUDLY — no borrow-on-absent even with a named rider and a typed attack; base lands, latch untouched', () => {
            // MUTANT: restore the `|| 'same_as_weapon'` tail → the formula reddens
            // to '1d4 [same_as_weapon]' AND the latch is consumed on a face that
            // must refuse.
            const pending = {
                attack: { name: 'Unarmed Strike', damageType: 'bludgeoning' },
                formula: '1d4',
                total: 5,
                rolls: [5],
                rider: 'rider-ctx',
                _attackRider: {
                    name: 'Unarmed Fighting',
                    options: [{ name: 'Damage Bonus', effect: 'damage_bonus', damageExpression: '1d4' }],
                },
            };
            const deps = createDeps({ pendingDamage: pending });
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                useModalHandlers(deps).handleEnhancedUnarmedChoice('Damage Bonus');
                expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('no resolvable damage-type label'));
                expect(String(errSpy.mock.calls[0][0])).toContain('same_as_weapon');
                // validate-first: the rider die never rolls on a refusal face.
                expect(rollExpression).not.toHaveBeenCalled();
                // The fall-through lands the ORIGINAL payload; the latch stays untouched.
                expect(deps.proceedWithDamage).toHaveBeenCalledWith({
                    attack: pending.attack,
                    formula: '1d4',
                    total: 5,
                    rolls: [5],
                    modifier: 'rider-ctx',
                });
                expect(setRuntimeValue).not.toHaveBeenCalledWith('TestFighter', '_Unarmed_Fighting_usedRound', expect.anything(), 'test-campaign');
                expect(deps.setModalState).toHaveBeenCalledWith({ damageTypeChoice: null });
                expect(deps.setPendingDamage).toHaveBeenCalledWith(null);
            } finally {
                errSpy.mockRestore();
            }
        });

        it('resolves a DECLARED same_as_weapon through the attack-row leg when the rider carries no name — borrowed type lowercased, quiet', () => {
            // fixpass#1159 ADD (#1148's borrow leg). The rider name is the EMPTY
            // STRING, not undefined: a truly nameless rider crashes the lane's
            // PRE-EXISTING usedKey construction (`_attackRider.name.replace`) —
            // a recorded pre-existing face, out of this pass's scope. '' keeps the
            // key construction valid and is the only reachable nameless shape.
            const pending = {
                attack: { name: 'Unarmed Strike', damageType: 'Slashing' },
                formula: '1d4',
                total: 5,
                rolls: [5],
                rider: 'rider-ctx',
                _attackRider: {
                    name: '',
                    options: [{ name: 'Damage Bonus', effect: 'damage_bonus', damageExpression: '1d4', damageType: 'same_as_weapon' }],
                },
            };
            const deps = createDeps({ pendingDamage: pending });
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                useModalHandlers(deps).handleEnhancedUnarmedChoice('Damage Bonus');
                expect(rollExpression).toHaveBeenCalledWith('1d4');
                expect(deps.proceedWithDamage).toHaveBeenCalledWith(expect.objectContaining({
                    formula: '1d4 [slashing]',
                    total: 3,
                    rolls: [3],
                }));
                expect(errSpy).not.toHaveBeenCalled();
                expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', '__usedRound', { round: 4, activeCreature: 'TestFighter' }, 'test-campaign');
            } finally {
                errSpy.mockRestore();
            }
        });

        it('refuses a declared same_as_weapon option with NEITHER authored leg (empty-string rider name + typeless attack) — zero contribution, latch untouched', () => {
            const pending = {
                attack: { name: 'Unarmed Strike' },
                formula: '1d4',
                total: 5,
                rolls: [5],
                rider: 'rider-ctx',
                _attackRider: {
                    name: '',
                    options: [{ name: 'Damage Bonus', effect: 'damage_bonus', damageExpression: '1d4', damageType: 'same_as_weapon' }],
                },
            };
            const deps = createDeps({ pendingDamage: pending });
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                useModalHandlers(deps).handleEnhancedUnarmedChoice('Damage Bonus');
                expect(String(errSpy.mock.calls[0][0])).toContain('same_as_weapon');
                expect(rollExpression).not.toHaveBeenCalled();
                expect(deps.proceedWithDamage).toHaveBeenCalledWith(expect.objectContaining({
                    formula: '1d4',
                    total: 5,
                    rolls: [5],
                }));
                expect(setRuntimeValue).not.toHaveBeenCalled();
            } finally {
                errSpy.mockRestore();
            }
        });

        it("refuses the builder empty-string absence idiom (option damageType '') — absent, never fabricated", () => {
            // fixpass#1159 ADD (#1148's pin-4 mirror — the automationInfoBuilder
            // `|| ''` absence idiom, attack.js:111; at the OPTION level the row is
            // hand-built since the builder passes auto.options through verbatim).
            const pending = {
                attack: { name: 'Unarmed Strike', damageType: 'bludgeoning' },
                formula: '1d4',
                total: 5,
                rolls: [5],
                rider: 'rider-ctx',
                _attackRider: {
                    name: 'Unarmed Fighting',
                    options: [{ name: 'Damage Bonus', effect: 'damage_bonus', damageExpression: '1d4', damageType: '' }],
                },
            };
            const deps = createDeps({ pendingDamage: pending });
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                useModalHandlers(deps).handleEnhancedUnarmedChoice('Damage Bonus');
                expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('no resolvable damage-type label'));
                expect(rollExpression).not.toHaveBeenCalled();
                expect(deps.proceedWithDamage).toHaveBeenCalledWith(expect.objectContaining({
                    formula: '1d4',
                    total: 5,
                    rolls: [5],
                }));
                expect(setRuntimeValue).not.toHaveBeenCalled();
            } finally {
                errSpy.mockRestore();
            }
        });

        it.each([
            ['no _attackRider on pending', null, 'Damage Bonus', undefined],
            ['chosen option not found', { name: 'Unarmed Fighting', options: [{ name: 'Other Option', effect: 'other' }] }, 'Nonexistent Option', undefined],
            ['option exists but effect is not damage_bonus', { name: 'Unarmed Fighting', options: [{ name: 'Other Option', effect: 'other' }] }, 'Other Option', undefined],
            ['rollExpression returns null', { name: 'Unarmed Fighting', options: [{ name: 'Damage Bonus', effect: 'damage_bonus', damageExpression: '1d4', damageType: 'force' }] }, 'Damage Bonus', null],
        ])('falls back to the original unmodified payload when %s', (_label, rider, chosen, rollResult) => {
            const pending = {
                attack: { name: 'Unarmed Strike' },
                formula: '1d4',
                total: 5,
                rolls: [5],
                rider: 'rider-ctx',
                _attackRider: rider,
            };
            if (rollResult === null) {
                rollExpression.mockReturnValue(null);
            }
            const deps = createDeps({ pendingDamage: pending });
            useModalHandlers(deps).handleEnhancedUnarmedChoice(chosen);
            expect(deps.setModalState).toHaveBeenCalledWith({ damageTypeChoice: null });
            expect(deps.setPendingDamage).toHaveBeenCalledWith(null);
            expect(deps.proceedWithDamage).toHaveBeenCalledWith({
                attack: pending.attack,
                formula: '1d4',
                total: 5,
                rolls: [5],
                modifier: 'rider-ctx',
            });
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        // ── fixpass#390: CLA-016 inert-rider family regression, disk-row shape ──
        // The options below are verbatim the 2024 feats.json:3262/:3268 TOKEN-form rows
        // ('1d6/1d8 + STR modifier'). Defect-class anchor: rollExpression of the RAW token
        // string is NULL against the live parser (probe-verified at #389), so the pre-fix
        // handler applied NOTHING for every character — the bonus was silently dropped. The
        // handler must token-resolve FIRST; the resolved expression rolls AND carries the
        // formula label (the sibling idiom). The lane's blanket rollExpression mock stands
        // in for the live parser; the resolver itself runs REAL (no mock).
        const UNARMED_FIGHTING_RIDER = {
            name: 'Unarmed Fighting',
            options: [
                { name: '1d6 Damage', effect: 'damage_bonus', damageExpression: '1d6 + STR modifier', damageType: 'Bludgeoning' },
                { name: '1d8 Damage (No Weapons)', effect: 'damage_bonus', damageExpression: '1d8 + STR modifier', damageType: 'Bludgeoning' },
            ],
        };

        it('token-resolves the disk-row rider (1d6 + STR modifier, STR +3) and rolls it — the RESOLVED expression carries the formula label', () => {
            const pending = {
                attack: { name: 'Unarmed Strike' },
                formula: '1d4',
                total: 5,
                rolls: [5],
                rider: 'rider-ctx',
                _attackRider: UNARMED_FIGHTING_RIDER,
            };
            // Faithful parser face for '1d6 + 3': rolled 4 + mod 3 = 7 (the #389 stub shape).
            rollExpression.mockReturnValueOnce({ total: 7, rolls: [4], modifier: 3 });
            const deps = createDeps({
                pendingDamage: pending,
                playerStats: { name: 'TestFighter', abilities: [{ name: 'Strength', bonus: 3 }] },
            });
            useModalHandlers(deps).handleEnhancedUnarmedChoice('1d6 Damage');
            expect(rollExpression).toHaveBeenCalledWith('1d6 + 3');
            // W6(a) replacement: the resolved rider roll REPLACES the base 1d4
            // payload — formula is the rider expression alone, total/rolls its own.
            expect(deps.proceedWithDamage).toHaveBeenCalledWith({
                attack: pending.attack,
                formula: '1d6 + 3 [Bludgeoning]',
                total: 7,
                rolls: [4],
                modifier: 'rider-ctx',
            });
            expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', '_Unarmed_Fighting_usedRound', { round: 4, activeCreature: 'TestFighter' }, 'test-campaign');
        });

        it('resolves a NEGATIVE-STR disk-row rider sign-aware (#385 fold rides the resolver) and rolls NON-NULL', () => {
            const pending = {
                attack: { name: 'Unarmed Strike' },
                formula: '1d4',
                total: 5,
                rolls: [5],
                rider: 'rider-ctx',
                _attackRider: UNARMED_FIGHTING_RIDER,
            };
            // Sign-aware fold consumes the authored '+': '1d8 + STR modifier' → '1d8-2'
            // (never '+-2', which parseExpression rejects). Faithful face: rolled 5 − 2 = 3.
            rollExpression.mockReturnValueOnce({ total: 3, rolls: [5], modifier: -2 });
            const deps = createDeps({
                pendingDamage: pending,
                playerStats: { name: 'TestFighter', abilities: [{ name: 'Strength', bonus: -2 }] },
            });
            useModalHandlers(deps).handleEnhancedUnarmedChoice('1d8 Damage (No Weapons)');
            expect(rollExpression).toHaveBeenCalledWith('1d8-2');
            // W6(a) replacement: the sign-folded rider roll REPLACES the base
            // 1d4 payload (total 3, rolls [5]).
            expect(deps.proceedWithDamage).toHaveBeenCalledWith({
                attack: pending.attack,
                formula: '1d8-2 [Bludgeoning]',
                total: 3,
                rolls: [5],
                modifier: 'rider-ctx',
            });
        });

        // Owner ruling 2026-12-19 [10] (Enhanced Unarmed Strike rider crit =
        // CRIT-DOUBLES — rules-faithful: crits double damage dice): the modal
        // twin of the step lane's crit face (attackRollDamageSteps-featureDamage
        // .test.js). The crit flag rides pendingDamage from the pipeline pause
        // snapshot (actionPipeline.js stamps it; applyPauseState carries it),
        // so a crit rolls the rider die through the canonical doubled
        // dispatcher and stamps the `*2` marker with the REAL shared stamp
        // (critFormulaStamp.js — zero-import, not mocked). W6(a) REPLACEMENT
        // semantics UNCHANGED: the doubled rider roll still REPLACES the base
        // payload, never adds to it.
        it('CRIT-DOUBLES the rider die on a critical hit — doubled total via rollExpressionDoubled, *2 marker, single-set rolls, replacement intact', () => {
            const pending = {
                attack: { name: 'Unarmed Strike' },
                formula: '1d4',
                total: 5,
                rolls: [5],
                rider: 'rider-ctx',
                isCrit: true,
                _attackRider: {
                    name: 'Unarmed Fighting',
                    options: [{ name: '1d6 Damage', effect: 'damage_bonus', damageExpression: '1d6 + STR modifier', damageType: 'Bludgeoning' }],
                },
            };
            // Faithful doubled face for '1d6 + 3' (crit-ledger-shape twin
            // shape): rolled 4, doubled 2×4 + flat 3 = 11, single-set rolls.
            rollExpressionDoubled.mockReturnValueOnce({ total: 11, rolls: [4], doubledRolls: [4, 4], modifier: 3 });
            const deps = createDeps({
                pendingDamage: pending,
                playerStats: { name: 'TestFighter', abilities: [{ name: 'Strength', bonus: 3 }] },
            });
            useModalHandlers(deps).handleEnhancedUnarmedChoice('1d6 Damage');
            // The doubled roller receives the UNMARKED resolved expression
            // (marker is post-roll display — crit-ledger-shape idiom).
            expect(rollExpressionDoubled).toHaveBeenCalledWith('1d6 + 3');
            expect(rollExpression).not.toHaveBeenCalled();
            expect(deps.proceedWithDamage).toHaveBeenCalledWith({
                attack: pending.attack,
                formula: '1d6*2 + 3 [Bludgeoning]',
                total: 11,
                rolls: [4],
                modifier: 'rider-ctx',
            });
            expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', '_Unarmed_Fighting_usedRound', { round: 4, activeCreature: 'TestFighter' }, 'test-campaign');
        });

        it('refuses LOUDLY (console.error) on an unresolvable rider expression — the silent drop was the inertness face', () => {
            const pending = {
                attack: { name: 'Unarmed Strike' },
                formula: '1d4',
                total: 5,
                rolls: [5],
                rider: 'rider-ctx',
                _attackRider: {
                    name: 'Unarmed Fighting',
                    options: [{ name: 'Damage Bonus', effect: 'damage_bonus', damageExpression: 'garbage token', damageType: 'force' }],
                },
            };
            // The live parser returns null for the unresolvable face (probe-verified at #389);
            // the lane's blanket mock stands in for that null.
            rollExpression.mockReturnValue(null);
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const deps = createDeps({ pendingDamage: pending });
                useModalHandlers(deps).handleEnhancedUnarmedChoice('Damage Bonus');
                expect(rollExpression).toHaveBeenCalledWith('garbage token');
                expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('Unresolvable unarmed rider damage expression "garbage token"'));
                expect(deps.proceedWithDamage).toHaveBeenCalledWith({
                    attack: pending.attack,
                    formula: '1d4',
                    total: 5,
                    rolls: [5],
                    modifier: 'rider-ctx',
                });
                expect(setRuntimeValue).not.toHaveBeenCalled();
            } finally {
                errSpy.mockRestore();
            }
        });
    });

    describe('handleEnhancedUnarmedSkip', () => {
        it('spends the rider runtime key and passes the original payload through with its rider modifier', () => {
            const pending = {
                attack: { name: 'Unarmed Strike' },
                formula: '1d4',
                total: 5,
                rolls: [5],
                rider: 'rider-ctx',
                _attackRider: { name: 'Unarmed Fighting' },
            };
            const deps = createDeps({ pendingDamage: pending });
            useModalHandlers(deps).handleEnhancedUnarmedSkip();
            expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', '_Unarmed_Fighting_usedRound', { round: 4, activeCreature: 'TestFighter' }, 'test-campaign');
            expect(deps.setModalState).toHaveBeenCalledWith({ damageTypeChoice: null });
            expect(deps.setPendingDamage).toHaveBeenCalledWith(null);
            expect(deps.proceedWithDamage).toHaveBeenCalledWith({
                attack: pending.attack,
                formula: '1d4',
                total: 5,
                rolls: [5],
                modifier: 'rider-ctx',
            });
        });
    });

    describe('skip handlers with no spendable marker', () => {
        it.each([
            ['handleDamageTypeModifierSkip', { attack: { name: 'Some Attack', damageType: 'fire' }, formula: '1d8', total: 5, rolls: [5], modifier: 0 }],
            ['handleEnhancedUnarmedSkip', { attack: { name: 'Unarmed Strike' }, formula: '1d4', total: 5, rolls: [5], rider: 'no-rider' }],
        ])('%s proceeds with the untouched payload (rider passthrough as modifier) and spends nothing when the marker is absent', (handlerName, pending) => {
            const deps = createDeps({ pendingDamage: pending });
            useModalHandlers(deps)[handlerName]();
            expect(deps.setModalState).toHaveBeenCalledWith({ damageTypeChoice: null });
            expect(deps.setPendingDamage).toHaveBeenCalledWith(null);
            expect(deps.proceedWithDamage).toHaveBeenCalledWith({
                attack: pending.attack,
                formula: pending.formula,
                total: pending.total,
                rolls: pending.rolls,
                modifier: pending.rider ?? pending.modifier,
            });
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });
    });
});
