// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 08:57:44 — deterministic full-mock lane over the stable
// handle() trigger-dispatch table, the generic save / no-save paths, the generic
// damage-application envelope (save-prompt + save-result wiring), resource-cost
// validation (Focus Points + uses), Physicians' Touch poison fail-rider, Energy
// Redirection, CLA-297 Retaliation, and the fixpass#398/#399/#402 + PP173
// trigger gates (Mage Slayer / Sentinel Guardian). Test-trim audit 2026-12-25
// (95→81 cases): dropped the Mage Slayer 'monster utility cast' twin (the gate
// legs carry NO creature-kind branch — identical execution of the utility-cast
// fire pin), the cast-event-leg 'not adjacent' refusal (shared adjacency loop —
// the gate-order it.each row pins the out_of_range face), the 'holder cast does
// not mask' leg (same candidate self-exclusion as the holder-own-cast refusal,
// and it passed under the mutation it named), the Guardian gate-order 'attack
// missed' row (same hit !== true branch + copy as the stronger production
// save-stamp row), and the FP-exhaustion 'unset' row (indistinguishable from
// stored-0 here — maxFocus is 0 with no class row). Corrupt-latch families
// (Retaliation / Mage Slayer / Guardian) cut 4→2 rows: the old bare values ALL
// lost `.round` (undefined → NaN), ONE identical execution that never exercised
// the documented "finiteness, not typeof" law — the new pair (bare scalar;
// {round: Infinity}) discriminates the `.round` read and the isFinite guard.
// Resource NaN-GATE families cut 4→2 rows on the same equivalence-class logic
// ('abc' → NaN coercion; Infinity → the typeof-number non-finite face).
// STRENGTHENED: the Mage Slayer weapon-stamp + cast-event test now carries a
// DISTINCT attacker (Orc 2) on the weapon stamp, so a broken spell-origin
// filter would fire against it and redden the target assertion; the FP 'unset
// bucket' face became a real default-ladder pin (unset store + non-zero class
// max → charges max−1, prompt arms — previously unpinned anywhere).
//
// TRIO MAP on reactionDamageHandler.js (test-trim audit 2026-10-15):
// - THIS file owns the generic save-type/no-save paths, Energy Redirection
//   (damage_taken_of_chosen_resistance_type — sole handler home, verified),
//   CLA-297 Retaliation (damage_from_adjacent_creature — sole handler home) and
//   the fixpass#398 Mage Slayer spell-cast trigger gate + the fixpass#399 Mage
//   Slayer once-per-round latch (creature_within_5ft_casts_spell — sole handler
//   home, dataset-census-verified), plus the fixpass#402 Sentinel Guardian
//   ally-defense trigger gate (creature_disengages_or_hits_other_within_5ft —
//   sole handler home, dataset-census-verified; the 2024 Sentinel row is the
//   ONLY carrier of the token in any dataset) + the fixpass#402 follow-on 1
//   Guardian once-per-round latch (the #398→#399 class on this face — the
//   Mage Slayer latch lane below is the exact sibling idiom; the clear-lane
//   registration rides navigationHandlers.crosscombat-same-round-latch.test.js
//   + initiative-init-rolled-handler.test.jsx) + the PP173/#402 Wave 19
//   DISENGAGE-disjunct event-source leg (the campaign-level
//   lastDisengageAction record — the true-disjunction face: the disjunct
//   check lands BEFORE the hits-another refusal legs, so a disengage-only
//   press FIRES; the #398 cast-event-leg rig below is the exact sibling).
// - reactionDamageHandler.reactiveStrike.test.js owns FT-103
//   creature_enters_reach_while_holding_polearm: full gate lane there, incl.
//   the honest empty-equipped holding refusal — this file keeps only the two
//   findEquippedPolearmAttack fallback legs the sibling's rigs never reach.
// - reactionDamageHandler.handOfHarm.test.js owns the CLA-158 holder-hit save
//   trigger creature_within_5ft_hits_on_attack_roll. Its canonical shed pins
//   live HERE and stay: 'builds the DC, arms the save listener with exact
//   config, returns the popup, and logs the full ability_use row' and
//   'applies zero damage and zero targetEffects when the save succeeds'.
//   handOfHarm keeps its own holder-lane 'charges 1 Focus Point on commit';
//   the generic non-holder FP-write pin lives HERE.
// - CLA-361 Thought Shield: canonical lane lives in
//   src/services/rules/combat/applyDamage.thoughtShield.test.js — SAME
//   handle(), every gate refusal, latch, and persist leg, with a MUTATING
//   applyDamageToTarget mock so persistence is actually verified.
//   No CLA-361 block in this file.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { handle } from './reactionDamageHandler.js';

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(),
    createSaveListener: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveTarget: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(),
}));

// The REAL computeDamageAfterSave is a pure 3-branch function, but
// importOriginal on applyDamage.js pulls a 30+ module feature-service graph —
// so it is mirrored here. The mirror is exact for this lane's call contract
// (energy lane passes dcSuccess=null → fail pays raw, success pays 0).
vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
    computeDamageAfterSave: vi.fn(),
}));

vi.mock('../../../shared/abilityLookup.js', () => ({
    getAbilityModifier: vi.fn(),
}));

vi.mock('../../../combat/baseCombatActions.js', () => ({
    MELEE_REACH_FEET: 5,
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(),
}));

vi.mock('../../common/polearmUtils.js', () => ({
    isPolearmWeapon: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn(),
}));

const { buildSaveDc, createSaveListener } = await import('../../common/savePrompt.js');
const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../ui/logService.js');
const { resolveTarget } = await import('../../common/targetResolver.js');
const { getCombatContext } = await import('../../../rules/combat/damageUtils.js');
const { findLastAttack } = await import('../../common/damageRollback.js');
const { evaluateAutoExpression } = await import('../../../combat/automation/automationService.js');
const { applyDamageToTarget, computeDamageAfterSave } = await import('../../../rules/combat/applyDamage.js');
const { getAbilityModifier } = await import('../../../shared/abilityLookup.js');
const { rollExpression } = await import('../../../dice/diceRoller.js');
const { isWithinRange } = await import('../../../rules/combat/rangeCheck.js');
const { isPolearmWeapon } = await import('../../common/polearmUtils.js');

// FROZEN clock: every timestamped log row is pinned full-shape.
const FROZEN_NOW = 1735689600000;

// Lane defaults re-installed EVERY test (mockReset-style semantics, so no
// per-test impl residue survives).
beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);
    rollExpression.mockReturnValue({ total: 5, rolls: [3, 2] });
    buildSaveDc.mockReturnValue(15);
    createSaveListener.mockReturnValue({
        promptId: 'test-prompt-id',
        promise: Promise.resolve({ success: true }),
    });
    computeDamageAfterSave.mockImplementation((raw, saveSuccess) => (saveSuccess ? 0 : raw));
    applyDamageToTarget.mockResolvedValue({});
    getRuntimeValue.mockReturnValue(undefined);
    setRuntimeValue.mockResolvedValue(undefined);
    addEntry.mockResolvedValue(undefined);
    resolveTarget.mockResolvedValue(null);
    getCombatContext.mockResolvedValue({ round: 1, creatures: [] });
    findLastAttack.mockResolvedValue({ attackEvent: null, attackerName: null, targetName: null, totalDamage: 0, damageTypes: [] });
    evaluateAutoExpression.mockImplementation((expr) => expr);
    getAbilityModifier.mockImplementation((_abilities, ability) => (ability === 'CON' ? 2 : 0));
    isPolearmWeapon.mockResolvedValue(true);
    isWithinRange.mockResolvedValue(true);
});

// The save branch registers a window 'save-result' listener keyed on the
// shared mock promptId. Tests that never dispatch would otherwise leak a live
// listener into later tests; this sweep dispatch fires and self-removes any
// strays (success=true is a no-op for the fail legs).
afterEach(() => {
    window.dispatchEvent(new CustomEvent('save-result', {
        detail: { promptId: 'test-prompt-id', success: true },
    }));
});

// Flush the async save-result listener chain (CLA-158 async fail legs).
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestHero',
        // Energy-Redirection validate-first guard (the retired `proficiency || 0`
        // / getAbilityModifier-`?? 0` fabrications) reads the CON row + PB
        // DIRECTLY off the sheet — the base fixture carries the rules-true face
        // (CON +2, PB +2 → DC 12). No other lane in this file reads these keys.
        abilities: [{ name: 'Constitution', bonus: 2 }],
        proficiency: 2,
        ...overrides,
    };
}

// MERGE-override helper — automation overrides ride INTO the base automation
// row (never replace it wholesale).
function makeAction(overrides = {}) {
    return {
        name: 'Reaction Strike',
        automation: {
            type: 'reaction_damage',
            ...overrides.automation,
        },
        ...overrides,
    };
}

const SAVE_AUTO = { type: 'reaction_damage', saveType: 'CON' };
const saveAction = (extra = {}) => makeAction({ automation: { ...SAVE_AUTO, ...extra } });

describe('reactionDamageHandler', () => {
    // FT-103 dispatch legs ONLY — the full gate/latch/economy lane lives in
    // reactionDamageHandler.reactiveStrike.test.js (which stronger-covers the
    // direct equipped-row match and the melee-over-thrown preference; the old
    // 'Spear direct match' leg was dropped as its duplicate, and the
    // 'other trigger never consults isPolearmWeapon' leg as a duplicate of the
    // generic no-save dispatch pin below — under a dispatch mutation that rig
    // hits the FT-103 target refusal, so the generic test already fails).
    // Weapon-classification truth lives in
    // polearmUtils.test.js — isPolearmWeapon is mocked here, so only CONSULTS
    // + row-selection legs pin.
    describe('creature_enters_reach_while_holding_polearm dispatch legs (FT-103)', () => {
        function armedPolearmRig() {
            resolveTarget.mockResolvedValue({ target: { name: 'Bandit 1' } });
            getCombatContext.mockResolvedValue({ round: 1, creatures: [{ name: 'Bandit 1', currentHp: 11 }] });
        }
        const polearmAction = () => makeAction({
            automation: { trigger: 'creature_enters_reach_while_holding_polearm' },
        });

        it('falls back to the melee row when the equipped polearm has no own attack row', async () => {
            armedPolearmRig();
            const shortsword = { name: 'Shortsword', type: 'Action', range: 5, damage: '1d6+3' };
            const ps = makePlayerStats({
                inventory: { equipped: ['Quarterstaff'] },
                attacks: [shortsword],
            });
            isPolearmWeapon.mockResolvedValue(true);

            const result = await handle(polearmAction(), ps, 'test-campaign', null, []);

            // findEquippedPolearmAttack finds no polearm-named row, then
            // prefers the melee (range 5) row. This fallback leg is owned here
            // (the sibling rigs always carry a matching polearm row).
            expect(result).toEqual({
                type: 'attack_roll',
                payload: { attack: shortsword, targetName: 'Bandit 1', sourceName: 'Reaction Strike' },
            });
            expect(isPolearmWeapon.mock.calls).toEqual([['Quarterstaff']]);
        });

        it('consults the full name then strips the magic-plus suffix, still delivering the full-named row', async () => {
            armedPolearmRig();
            const glaiveRow = { name: 'Glaive +2', type: 'Action', range: 5, damage: '1d10+5', damageType: 'Slashing' };
            const ps = makePlayerStats({
                inventory: { equipped: ['Glaive +2'] },
                attacks: [glaiveRow],
            });
            isPolearmWeapon.mockImplementation(async (name) => name === 'Glaive');

            const result = await handle(polearmAction(), ps, 'test-campaign', null, []);

            // Full-name consult false → base-name consult true → the plus-number
            // strip seam, and the full-named row is still the delivered attack.
            expect(result).toEqual({
                type: 'attack_roll',
                payload: { attack: glaiveRow, targetName: 'Bandit 1', sourceName: 'Reaction Strike' },
            });
            expect(isPolearmWeapon.mock.calls).toEqual([['Glaive +2'], ['Glaive']]);
        });
    });

    describe('damage_taken_of_chosen_resistance_type trigger (Energy Redirection)', () => {
        const ENERGY_AUTO = { type: 'reaction_damage', trigger: 'damage_taken_of_chosen_resistance_type' };
        const FIRE_HIT_ON_HERO = { targetName: 'TestHero', damageTypes: ['Fire'] };

        // Arm the pass-chain inputs. Keyed by propertyName only — several reads
        // in the handler chain omit the campaign argument.
        function armEnergy({ chosenTypes = ['Fire'], lastAttack = FIRE_HIT_ON_HERO, playerHp } = {}) {
            getRuntimeValue.mockImplementation((characterKey, propertyName) => {
                if (propertyName === '_Energy_Resistances_chosenTypes') return chosenTypes;
                if (propertyName === 'lastAttack') return lastAttack;
                if (propertyName === 'characters') return [];
                if (playerHp && characterKey === 'OtherPC') return playerHp[propertyName];
                return undefined;
            });
        }

        function heroAndGoblin() {
            return {
                creatures: [
                    { name: 'TestHero', type: 'player', currentHp: 20 },
                    { name: 'Goblin', type: 'monster', currentHp: 10, maxHp: 10 },
                ],
            };
        }

        const energyAction = (extraAuto = {}) => makeAction({
            automation: { ...ENERGY_AUTO, ...extraAuto },
        });

        const REFUSE = (description, withAutomation) => ({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Reaction Strike',
                description,
                ...(withAutomation ? { automation: ENERGY_AUTO } : {}),
            },
        });

        // Gate census: ctx reads 0 before the combat-context gate, 1 after it;
        // the chosen-types popup carries `automation`, the mid-chain refusers
        // do not (source shape asymmetry, pinned). Empty-array and non-array
        // (bare string) chosen types cover both refusal branches of
        // getChosenResistanceTypes (length-0 vs Array.isArray coercion).
        // W13=A flip (unlogged-refusal residue part (ii), PP157 follow-on):
        // the length-0 chosen-types gate is a GENUINE player-facing refusal —
        // the reaction press is denied after it was made (the disk row is a
        // '1 reaction' feature). W13=A closure sweep (part (iii)): the five
        // mid-chain refusers were adjudicated POST-PRESS denials too — every
        // gate surfaces a player-facing denial (the silent Face-C shape,
        // caller-discarded null, does NOT apply) — so ALL SEVEN rows now carry
        // exactly-one-call + full row census (`refusalReason` + `refusalWhy`).
        // The zero-log residue is consumed.
        it.each([
            { label: 'chosen types is empty', chosen: [], csCalls: 0, description: 'Reaction Strike requires you to have chosen damage types for Energy Resistances.', withAutomation: true, refusalReason: 'no_chosen_resistance_types', refusalWhy: 'you have not chosen damage types for Energy Resistances.' },
            { label: 'chosen types is a bare string', chosen: 'Fire', csCalls: 0, description: 'Reaction Strike requires you to have chosen damage types for Energy Resistances.', withAutomation: true, refusalReason: 'no_chosen_resistance_types', refusalWhy: 'you have not chosen damage types for Energy Resistances.' },
            { label: 'no combat context exists', chosen: ['Fire'], cs: null, csCalls: 1, description: 'No combat context available.', refusalReason: 'no_combat_context', refusalWhy: 'no combat context available.' },
            { label: 'no recent attack exists', chosen: ['Fire'], cs: {}, lastAttack: null, csCalls: 1, description: "No recent attack found. Energy Redirection requires you to have taken damage of a type you've chosen resistance against.", refusalReason: 'no_recent_attack', refusalWhy: 'no recent attack found.' },
            { label: 'the holder was not the target', chosen: ['Fire'], cs: {}, lastAttack: { targetName: 'OtherPC', damageTypes: ['Fire'] }, csCalls: 1, description: 'You were not the target of the last attack (OtherPC was). Energy Redirection only works when you take damage.', refusalReason: 'not_target_of_last_attack', refusalWhy: 'you were not the target of the last attack.' },
            { label: 'the damage type is not one of the chosen types', chosen: ['Fire'], cs: {}, lastAttack: { targetName: 'TestHero', damageTypes: ['Psychic'] }, csCalls: 1, description: 'The last attack dealt Psychic damage, not one of your chosen resistance types (Fire).', refusalReason: 'damage_type_not_chosen', refusalWhy: 'the last attack did not deal one of your chosen resistance types.' },
            // fixpass#1154 (S88 twin 2): typeless record — honest absence. The
            // retired `|| 'unknown'` tail fabricated "dealt unknown damage.";
            // the typeless face carries NO type word. The [] shape is the #668
            // canonical typeless stamp (handlePlainDamage.js:737). MUTANT:
            // revert the tail → the exact-match description reddens.
            { label: 'the last attack is typeless (no fabricated type word)', chosen: ['Fire'], cs: {}, lastAttack: { targetName: 'TestHero', damageTypes: [] }, csCalls: 1, description: 'The last attack dealt damage, not one of your chosen resistance types (Fire).', refusalReason: 'damage_type_not_chosen', refusalWhy: 'the last attack did not deal one of your chosen resistance types.' },
            { label: 'no other creature exists to redirect to', chosen: ['Fire'], cs: { creatures: [{ name: 'TestHero', type: 'player', currentHp: 20 }] }, csCalls: 1, description: 'Reaction Strike: No other creatures available to redirect to.', withAutomation: true, refusalReason: 'no_redirect_target', refusalWhy: 'no other creatures available to redirect to.' },
        ])('refuses when $label — full popup shape, zero spend, log census per row', async (c) => {
            armEnergy({ chosenTypes: c.chosen, lastAttack: c.lastAttack });
            getCombatContext.mockResolvedValue('cs' in c ? c.cs : heroAndGoblin());

            const result = await handle(energyAction(), makePlayerStats(), 'test-campaign');

            expect(result).toEqual(REFUSE(c.description, c.withAutomation));
            expect(getCombatContext.mock.calls.length).toBe(c.csCalls);
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'reaction_strike_refused',
                reason: c.refusalReason,
                characterName: 'TestHero',
                abilityName: 'Reaction Strike',
                description: `Reaction Strike refused: ${c.refusalWhy} Nothing spent.`,
                timestamp: FROZEN_NOW,
            });
            expect(createSaveListener).not.toHaveBeenCalled();
        });

        it('returns the full-shape redirect modal with runtime-HP-merged targets when all checks pass', async () => {
            // OtherPC's stale cs HP must lose to the runtime store read.
            armEnergy({ playerHp: { currentHitPoints: 14, hitPoints: 16 } });
            getCombatContext.mockResolvedValue({
                creatures: [
                    { name: 'TestHero', type: 'player', currentHp: 20 },
                    { name: 'OtherPC', type: 'player', currentHp: 99 },
                    { name: 'Goblin', type: 'monster', currentHp: 10, maxHp: 10 },
                ],
            });

            const result = await handle(
                energyAction({ damageExpression: '2d12 + CON modifier' }),
                makePlayerStats(),
                'test-campaign',
            );

            // saveDc = 8 + CON(mod 2) + prof(2) = 12; matched type threads through.
            expect(result).toEqual({
                type: 'modal',
                modalName: 'energyRedirection',
                payload: {
                    title: 'Reaction Strike — Redirect Energy',
                    targets: [
                        { name: 'OtherPC', type: 'player', currentHp: 14, maxHp: 16 },
                        { name: 'Goblin', type: 'monster', currentHp: 10, maxHp: 10 },
                    ],
                    confirmLabel: 'Redirect',
                    confirmIcon: 'fa-bolt',
                    featureDescription: 'Target must make a DEX saving throw (DC 12) or take 2d12 + CON modifier Fire damage.',
                    description: 'You redirect damage of the Fire type toward another creature you can see within 60 feet.',
                    onTargetSelected: expect.any(Function),
                    onSkip: expect.any(Function),
                },
            });
            expect(getCombatContext.mock.calls).toEqual([['test-campaign']]);
            // Nothing is spent by opening the modal.
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addEntry.mock.calls).toEqual([]);
            expect(createSaveListener).not.toHaveBeenCalled();
        });

        it('onTargetSelected commits on save failure: roll, DEX listener config, damage apply, full log row, response popup', async () => {
            armEnergy();
            const cs = heroAndGoblin();
            getCombatContext.mockResolvedValue(cs);
            createSaveListener.mockReturnValue({
                promptId: 'test-prompt-id',
                promise: Promise.resolve({ success: false }),
            });

            const result = await handle(
                energyAction({ damageExpression: '2d12 + CON modifier' }),
                makePlayerStats(),
                'test-campaign',
            );
            const response = await result.payload.onTargetSelected('Goblin');

            expect(rollExpression.mock.calls).toEqual([['2d12 + CON modifier']]);
            expect(createSaveListener.mock.calls).toEqual([[
                'test-campaign', { targetName: 'Goblin', saveType: 'DEX', saveDc: 12 },
            ]]);
            // Generic damage envelope: matched type, resistance respected.
            expect(applyDamageToTarget.mock.calls).toEqual([[
                cs, 'Goblin', 5, ['Fire'],
                { campaignName: 'test-campaign', characters: [], ignoreResistance: false, attackerName: 'TestHero' },
            ]]);
            expect(addEntry.mock.calls).toEqual([[
                'test-campaign', {
                    type: 'ability_use',
                    characterName: 'TestHero',
                    abilityName: 'Reaction Strike',
                    description: 'TestHero redirects Fire energy to Goblin. Goblin failed their DEX save (DC 12) and took 5 Fire damage.',
                    targetName: 'Goblin',
                    timestamp: FROZEN_NOW,
                },
            ]]);
            expect(response).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Reaction Strike',
                    targetName: 'Goblin',
                    description: 'Goblin failed their DEX save (DC 12) and took 5 Fire damage.',
                },
            });
        });

        // #344 saveType-family pin: the redirect row's saveType is data (the
        // disk row is DEX; the listener has always honored auto.saveType ||
        // 'DEX'), so ALL copy surfaces must follow the row's value. Synthetic
        // non-DEX row proves the contract on every surface with exact bytes;
        // the stock DEX pins above remain the default-row contract.
        it('honors a non-default saveType row across every copy surface', async () => {
            armEnergy();
            getCombatContext.mockResolvedValue(heroAndGoblin());
            createSaveListener.mockReturnValue({
                promptId: 'test-prompt-id',
                promise: Promise.resolve({ success: false }),
            });

            const result = await handle(
                energyAction({ damageExpression: '2d12 + CON modifier', saveType: 'CON' }),
                makePlayerStats(),
                'test-campaign',
            );

            expect(result.payload.featureDescription).toBe('Target must make a CON saving throw (DC 12) or take 2d12 + CON modifier Fire damage.');

            const response = await result.payload.onTargetSelected('Goblin');

            expect(createSaveListener.mock.calls).toEqual([[
                'test-campaign', { targetName: 'Goblin', saveType: 'CON', saveDc: 12 },
            ]]);
            expect(addEntry.mock.calls).toEqual([[
                'test-campaign', {
                    type: 'ability_use',
                    characterName: 'TestHero',
                    abilityName: 'Reaction Strike',
                    description: 'TestHero redirects Fire energy to Goblin. Goblin failed their CON save (DC 12) and took 5 Fire damage.',
                    targetName: 'Goblin',
                    timestamp: FROZEN_NOW,
                },
            ]]);
            expect(response).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Reaction Strike',
                    targetName: 'Goblin',
                    description: 'Goblin failed their CON save (DC 12) and took 5 Fire damage.',
                },
            });
        });

        // #414 damage-expression pin: the featureDescription damage text is the
        // row's OWN auto.damageExpression verbatim — the SAME string the commit
        // roll evaluates — so the modal cannot describe 2d12 for a row that
        // rolls something else (the filed hardcode). Synthetic non-2d12 row
        // proves text AND roll read one data source.
        it('describes a non-2d12 row with its own damage expression', async () => {
            armEnergy();
            getCombatContext.mockResolvedValue(heroAndGoblin());
            createSaveListener.mockReturnValue({
                promptId: 'test-prompt-id',
                promise: Promise.resolve({ success: false }),
            });

            const result = await handle(
                energyAction({ damageExpression: '4d10 + WIS modifier' }),
                makePlayerStats(),
                'test-campaign',
            );

            expect(result.payload.featureDescription).toBe('Target must make a DEX saving throw (DC 12) or take 4d10 + WIS modifier Fire damage.');

            await result.payload.onTargetSelected('Goblin');

            expect(rollExpression.mock.calls).toEqual([['4d10 + WIS modifier']]);
        });

        it('onTargetSelected applies zero damage on save success but still logs the outcome', async () => {
            armEnergy();
            getCombatContext.mockResolvedValue(heroAndGoblin());

            const result = await handle(
                energyAction({ damageExpression: '2d12 + CON modifier' }),
                makePlayerStats(),
                'test-campaign',
            );
            const response = await result.payload.onTargetSelected('Goblin');

            expect(applyDamageToTarget.mock.calls).toEqual([]);
            expect(addEntry.mock.calls).toEqual([[
                'test-campaign', {
                    type: 'ability_use',
                    characterName: 'TestHero',
                    abilityName: 'Reaction Strike',
                    description: 'TestHero redirects Fire energy to Goblin. Goblin succeeded their DEX save (DC 12) and took 0 Fire damage.',
                    targetName: 'Goblin',
                    timestamp: FROZEN_NOW,
                },
            ]]);
            expect(response).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Reaction Strike',
                    targetName: 'Goblin',
                    description: 'Goblin succeeded their DEX save (DC 12) and took 0 Fire damage.',
                },
            });
        });

        it('onSkip logs the declination only — no roll, no listener, no damage', async () => {
            armEnergy();
            getCombatContext.mockResolvedValue(heroAndGoblin());

            const result = await handle(
                energyAction({ damageExpression: '2d12 + CON modifier' }),
                makePlayerStats(),
                'test-campaign',
            );
            await result.payload.onSkip();

            expect(addEntry.mock.calls).toEqual([[
                'test-campaign', {
                    type: 'ability_use',
                    characterName: 'TestHero',
                    abilityName: 'Reaction Strike',
                    description: 'TestHero chose not to redirect energy.',
                },
            ]]);
            expect(applyDamageToTarget.mock.calls).toEqual([]);
            expect(rollExpression.mock.calls).toEqual([]);
            expect(createSaveListener).not.toHaveBeenCalled();
        });

        // Validate-first guard (charter Class A no-fallback law — the PB-tail
        // class-feature-DC family; landed precedent wrathOfTheSeaHandler.js):
        // the retired `proficiency || 0` tail FABRICATED a LOWER save DC on a
        // corrupt/absent proficiency, and getAbilityModifier's `?? 0` tail
        // launders a missing/corrupt CON row to a fabricated +0 (it never
        // returns NaN/undefined — the missing-row face is the laundered finite
        // 0). The guard FAILS CLOSED: loud console.error, defect-naming popup
        // (the no_redirect_target shape minus the log row), ZERO writes, NO
        // refusal-log row (a corrupt row is NOT a feature-refusal row —
        // console-only, refusalLog.js data-hole-guard law). The six faces
        // discriminate the two census legs: the PB rows redden the integer>0
        // census (missing / the retired `|| 0` fabrication face / non-numeric),
        // the CON rows redden the finiteness census (missing row — the face the
        // `?? 0` laundering would have passed — absent row, corrupt bonus).
        it.each([
            ['proficiency missing', { proficiency: undefined }, { constitutionBonus: 2, proficiency: undefined }],
            ['proficiency zero (the retired `|| 0` fabrication face)', { proficiency: 0 }, { constitutionBonus: 2, proficiency: 0 }],
            ['proficiency a non-numeric string', { proficiency: 'abc' }, { constitutionBonus: 2, proficiency: 'abc' }],
            ['CON abilities row missing', { abilities: undefined }, { constitutionBonus: undefined, proficiency: 2 }],
            ['CON row absent from abilities', { abilities: [{ name: 'Strength', bonus: 3 }] }, { constitutionBonus: undefined, proficiency: 2 }],
            ['CON bonus corrupt', { abilities: [{ name: 'Constitution', bonus: 'abc' }] }, { constitutionBonus: 'abc', proficiency: 2 }],
        ])('corrupt character row (%s): refuses loudly with zero writes and no refusal row', async (_label, overrides, errArg) => {
            armEnergy();
            getCombatContext.mockResolvedValue(heroAndGoblin());
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(energyAction(), makePlayerStats(overrides), 'test-campaign');

                expect(result).toEqual(REFUSE(
                    "Reaction Strike could not be used — the character's Constitution bonus or proficiency bonus is missing or corrupt. Nothing was spent.",
                    true,
                ));
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[reactionDamageHandler] Refusing Energy Redirection — Constitution bonus or proficiency bonus missing/corrupt (corrupt character row; never fabricate):',
                    'TestHero',
                    errArg,
                );
                expect(createSaveListener).not.toHaveBeenCalled();
                expect(setRuntimeValue.mock.calls).toEqual([]);
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });
    });

    describe('no saveType - generic melee reaction path', () => {
        const genericAction = () => makeAction();

        it('delivers the melee attack row (preferred over ranged) with lastAttack.attackerName as target', async () => {
            findLastAttack.mockResolvedValue({ attackerName: 'Enemy' });
            const shortsword = { name: 'Shortsword', type: 'Action', range: 5, damage: '1d6+3' };
            const longbow = { name: 'Longbow', type: 'Action', range: 150, damage: '1d8+3' };
            const ps = makePlayerStats({ attacks: [longbow, shortsword] });

            const result = await handle(genericAction(), ps, 'test-campaign', null);

            expect(result).toEqual({
                type: 'attack_roll',
                payload: { attack: shortsword, targetName: 'Enemy', sourceName: 'Reaction Strike' },
            });
            expect(findLastAttack.mock.calls).toEqual([['test-campaign']]);
            // Generic OA lane spends and logs nothing at offer time.
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addEntry.mock.calls).toEqual([]);
        });

        it('falls back to the first attack when no melee (range 5) row exists', async () => {
            findLastAttack.mockResolvedValue({ attackerName: 'Enemy' });
            const longbow = { name: 'Longbow', type: 'Action', range: 150, damage: '1d8+3' };
            const ps = makePlayerStats({ attacks: [longbow] });

            const result = await handle(genericAction(), ps, 'test-campaign', null);

            expect(result).toEqual({
                type: 'attack_roll',
                payload: { attack: longbow, targetName: 'Enemy', sourceName: 'Reaction Strike' },
            });
        });

        // Empty covers the no-attack refusal; undefined covers the `|| []`
        // guard on a character with no attacks row (null is the same coercion).
        // W13=A flip (part iv-a): the no-melee popup is the terminal denial of
        // the press — exactly-one-call + full row census; the token mirrors the
        // fleet 'no_spells_available' shape (no attack-side fleet twin exists).
        it.each([
            { label: 'empty', attacks: [] },
            { label: 'undefined', attacks: undefined },
        ])('refuses with the no-melee-attack popup when attacks is $label — zero spend, log census', async ({ attacks }) => {
            const ps = makePlayerStats({ attacks });

            const result = await handle(genericAction(), ps, 'test-campaign', null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Reaction Strike',
                    description: 'Reaction Strike: No melee attack available.',
                    automation: { type: 'reaction_damage' },
                },
            });
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'reaction_strike_refused',
                reason: 'no_melee_attack_available',
                characterName: 'TestHero',
                abilityName: 'Reaction Strike',
                description: 'Reaction Strike refused: no melee attack available. Nothing spent.',
                timestamp: FROZEN_NOW,
            });
            expect(getCombatContext.mock.calls).toEqual([]);
        });
    });

    describe('CLA-297 damage_from_adjacent_creature gates (Retaliation)', () => {
        const RETALIATION_USED_ROUND_KEY = '_Retaliation_usedRound';
        const RETALIATION_AUTO = {
            type: 'reaction_damage',
            trigger: 'damage_from_adjacent_creature',
            range: '5 ft',
            effect: 'melee_attack_reaction',
            casting_time: '1 reaction',
        };
        const WARHAMMER = { name: 'Warhammer', type: 'Action', range: 5, damage: '1d8+7' };

        const makeRetaliation = () => makeAction({ name: 'Retaliation', automation: RETALIATION_AUTO });
        const makeHero = () => makePlayerStats({ attacks: [WARHAMMER] });

        function armTrigger(overrides = {}) {
            findLastAttack.mockResolvedValue({
                attackEvent: {
                    attackerName: 'Thug 1',
                    targetName: 'TestHero',
                    weaponType: 'melee',
                    hit: true,
                    actualDamage: 3,
                    timestamp: 5000,
                    ...overrides.attackEvent,
                },
                attackerName: 'Thug 1',
                targetName: 'TestHero',
                totalDamage: overrides.totalDamage != null ? overrides.totalDamage : 3,
                damageTypes: ['Bludgeoning'],
                ...overrides.result,
            });
        }

        const retaliationRefusal = (description) => ({
            type: 'popup',
            payload: { type: 'automation_info', name: 'Retaliation', description, automation: RETALIATION_AUTO },
        });

        it('offers attack_roll against the attacker, stamps the round latch once, and logs the full ability_use row', async () => {
            armTrigger();

            const result = await handle(makeRetaliation(), makeHero(), 'test-campaign', null, []);

            expect(result).toEqual({
                type: 'attack_roll',
                payload: { attack: WARHAMMER, targetName: 'Thug 1', sourceName: 'Retaliation' },
            });
            expect(isWithinRange.mock.calls).toEqual([['TestHero', 'Thug 1', 5]]);
            // Gate reads cs, then the commit leg re-reads it for a FRESH round.
            expect(getCombatContext.mock.calls).toEqual([['test-campaign'], ['test-campaign']]);
            expect(setRuntimeValue.mock.calls).toEqual([
                ['TestHero', RETALIATION_USED_ROUND_KEY, { round: 1, activeCreature: 'TestHero' }, 'test-campaign'],
            ]);
            expect(addEntry.mock.calls).toEqual([[
                'test-campaign', {
                    type: 'ability_use',
                    characterName: 'TestHero',
                    abilityName: 'Retaliation',
                    description: 'TestHero used Retaliation (Reaction) — melee attack against Thug 1 in response to the 3 damage taken from them.',
                    targetName: 'Thug 1',
                    timestamp: FROZEN_NOW,
                },
            ]]);
        });

        it('refuses a second use in the same round (round-keyed latch) with a zero-spend census', async () => {
            armTrigger();
            getRuntimeValue.mockImplementation((_name, key) =>
                key === RETALIATION_USED_ROUND_KEY ? { round: 1, activeCreature: 'TestHero' } : undefined);

            const result = await handle(makeRetaliation(), makeHero(), 'test-campaign', null, []);

            expect(result).toEqual(retaliationRefusal(
                'You have already used Retaliation this round — your Reaction is spent until your next turn.',
            ));
            expect(setRuntimeValue.mock.calls).toEqual([]);
            // W13=A closure sweep (unlogged-refusal residue part (iii)): the
            // round-latch denial was popup-only — a divergence from the holder-hit
            // lane's refuse() (which logs). Fleet round-latch token
            // 'already_used_this_round'; row before the unchanged popup.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'retaliation_refused',
                reason: 'already_used_this_round',
                characterName: 'TestHero',
                abilityName: 'Retaliation',
                description: 'Retaliation refused: already used this round — your Reaction is spent until your next turn. Nothing spent.',
                timestamp: FROZEN_NOW,
            });
        });

        it('re-arms on the next round and re-stamps the latch at the fresh round', async () => {
            armTrigger();
            getCombatContext.mockResolvedValue({ round: 2, creatures: [] });
            getRuntimeValue.mockImplementation((_name, key) =>
                key === RETALIATION_USED_ROUND_KEY ? { round: 1, activeCreature: 'TestHero' } : undefined);

            const result = await handle(makeRetaliation(), makeHero(), 'test-campaign', null, []);

            expect(result.type).toBe('attack_roll');
            expect(setRuntimeValue.mock.calls).toEqual([
                ['TestHero', RETALIATION_USED_ROUND_KEY, { round: 2, activeCreature: 'TestHero' }, 'test-campaign'],
            ]);
        });

        // corrupt-store FAIL-OPEN LATCH family (fixpass⚠#361 NaN-GATE family
        // precedent, dispatch 2026-12-16): a corrupt stored _Retaliation_usedRound
        // coerces to NaN, `NaN === currentRound` is FALSE and the once-per-round
        // gate FAILS OPEN (same-round re-use — a DECISION leak, not a NaN write).
        // The guard FAILS CLOSED: loud console.error, defect-naming popup, ZERO
        // writes, NO retaliation_refused row (a corrupt store is NOT an
        // already_used_this_round row). The finite spent-face pin above stays
        // byte-identical.
        // Trim audit 2026-12-25: the old four rows ('abc' / {} / NaN / bare
        // Infinity) were ONE identical execution — the guard reads
        // storedLatch.round, and every bare scalar lacks it, so all four
        // coerced to NaN and never exercised the "finiteness, not typeof"
        // law. Two DISCRIMINATING rows now: a bare non-record scalar (catches
        // a `?? 0`-style fail-open mutation of the read) and a record whose
        // round is typeof-number non-finite (the real isFinite face).
        it.each([
            ['bare non-record scalar', 'abc'],
            ['non-finite round in record', { round: Infinity }],
        ])('corrupt round latch (%s): refuses loudly with zero writes and no refusal row', async (_label, stored) => {
            armTrigger();
            getRuntimeValue.mockImplementation((_name, key) =>
                key === RETALIATION_USED_ROUND_KEY ? stored : undefined);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(makeRetaliation(), makeHero(), 'test-campaign', null, []);

                expect(result).toEqual(retaliationRefusal(
                    'Retaliation could not be used — its stored round latch is invalid. Nothing was spent.',
                ));
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[reactionDamageHandler] Refusing adjacent-damage reaction — stored round latch is not a finite number:',
                    'TestHero', '_Retaliation_usedRound',
                );
                expect(setRuntimeValue.mock.calls).toEqual([]);
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        // Gate-order census: every identity/damage check short-circuits BEFORE
        // isWithinRange and getCombatContext, and spends nothing. The
        // 'no recent attack' case rides the beforeEach empty lastAttack default.
        // W13=A flip (unlogged-refusal residue part iv-a): these five gates plus
        // the not-adjacent gate below are POST-PRESS denials of the '1 reaction'
        // press (same press path as the round-latch face fixed in part (iii)) —
        // exactly-one-call + full row census per the part-(iii) idiom. Tokens:
        // no_recent_attack / not_target_of_last_attack = in-file
        // Energy-Redirection twins byte-exact; no_damage_dealt = giantAncestry
        // attackerHitRefusal twin; out_of_range = reaction-family range token
        // (bardic attacker-range / countercharm); self_attack / attack_was_ranged
        // minted (no twin names those blockers).
        it.each([
            {
                label: 'the holder was not the target',
                arm: { attackEvent: { targetName: 'HexWarlock' }, result: { targetName: 'HexWarlock' } },
                description: 'You were not the target of the last attack (HexWarlock was). Retaliation only triggers when you take damage.',
                refusalReason: 'not_target_of_last_attack',
                refusalWhy: 'you were not the target of the last attack.',
            },
            {
                label: 'the attack came from the holder (stale lastAttack)',
                arm: { attackEvent: { attackerName: 'TestHero', targetName: 'Thug 1' }, result: { attackerName: 'TestHero', targetName: 'Thug 1' } },
                description: 'Retaliation: you cannot attack yourself — the triggering attack must come from another creature.',
                refusalReason: 'self_attack',
                refusalWhy: 'you cannot attack yourself — the triggering attack must come from another creature.',
            },
            {
                label: 'the attack dealt no damage',
                arm: { totalDamage: 0, attackEvent: { hit: false, actualDamage: null } },
                description: 'The last attack dealt you no damage. Retaliation triggers only when you take damage.',
                refusalReason: 'no_damage_dealt',
                refusalWhy: 'the last attack dealt you no damage.',
            },
            {
                label: 'the attack was ranged',
                arm: { attackEvent: { weaponType: 'ranged' } },
                description: 'The last attack was a Ranged attack. Retaliation only triggers when a creature within 5 feet of you deals damage to you.',
                refusalReason: 'attack_was_ranged',
                refusalWhy: 'the last attack was a Ranged attack.',
            },
            {
                label: 'no recent attack exists',
                arm: null,
                description: 'Retaliation: No recent attack found. Retaliation triggers when a creature within 5 feet of you deals damage to you.',
                refusalReason: 'no_recent_attack',
                refusalWhy: 'no recent attack found.',
            },
        ])('refuses when $label — full popup, zero spend, gated before range/context, log census per row', async ({ arm, description, refusalReason, refusalWhy }) => {
            if (arm) armTrigger(arm);

            const result = await handle(makeRetaliation(), makeHero(), 'test-campaign', null, []);

            expect(result).toEqual(retaliationRefusal(description));
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'retaliation_refused',
                reason: refusalReason,
                characterName: 'TestHero',
                abilityName: 'Retaliation',
                description: `Retaliation refused: ${refusalWhy} Nothing spent.`,
                timestamp: FROZEN_NOW,
            });
            expect(isWithinRange.mock.calls).toEqual([]);
            expect(getCombatContext.mock.calls).toEqual([]);
        });

        it('refuses when the attacker is beyond 5 feet — range consulted, context never read', async () => {
            armTrigger();
            isWithinRange.mockResolvedValue(false);

            const result = await handle(makeRetaliation(), makeHero(), 'test-campaign', null, []);

            expect(result).toEqual(retaliationRefusal(
                'Thug 1 is not within 5 feet of you. Retaliation requires the attacker to be adjacent.',
            ));
            expect(isWithinRange.mock.calls).toEqual([['TestHero', 'Thug 1', 5]]);
            expect(getCombatContext.mock.calls).toEqual([]);
            expect(setRuntimeValue.mock.calls).toEqual([]);
            // W13=A flip (part iv-a): post-press denial — row before the popup.
            // Fleet 'out_of_range' token (bardic attacker-range / countercharm
            // lanes); why mirrors the popup's first sentence.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'retaliation_refused',
                reason: 'out_of_range',
                characterName: 'TestHero',
                abilityName: 'Retaliation',
                description: 'Retaliation refused: Thug 1 is not within 5 feet of you. Nothing spent.',
                timestamp: FROZEN_NOW,
            });
        });
    });

    // fixpass#398: the Mage Slayer creature_within_5ft_casts_spell trigger gate —
    // pre-fix the generic no-save path accepted ANY press (a weapon-attack press
    // fired the reaction; targetName rode lastAttack.attackerName raw — null with
    // no recent event, stale after a different creature). Cast stamps use the
    // production producer shapes: a PC save cast (saveProcessing
    // stampPlayerSaveLastAttack — rollType 'save' + isSpellDamage) and a monster
    // spell-attack cast (MA-0245 storeCampaignLastAttack shape — rollType
    // 'attack' + damageSchool, the Fire Bolt face).
    // fixpass#399: the once-per-round LATCH face (#398 follow-on 1) — the
    // trigger gate re-fired on repeated same-round presses while enforcement
    // was off; the latch rows below mirror the CLA-297 Retaliation latch lane.
    // PP170 filing 2 (#399 follow-on 2): the fire-path ability_use row — the
    // constitution-class logging gap (all five sibling reactions —
    // Retaliation/Reactive Strike/Thought Shield/Hand of Harm/Counterspell —
    // log an ability_use row on fire; Mage Slayer logged nothing about the
    // reaction itself). The fire pins below carry the full row census (the
    // Retaliation fire-pin idiom — the exact sibling lane).
    describe('creature_within_5ft_casts_spell gate (Mage Slayer, fixpass#398)', () => {
        const MAGE_SLAYER_USED_ROUND_KEY = '_Mage_Slayer_usedRound';
        const MAGE_SLAYER_AUTO = {
            type: 'reaction_damage',
            trigger: 'creature_within_5ft_casts_spell',
            damageExpression: 'weapon_attack',
            range: '5 ft',
            casting_time: '1 reaction',
        };
        const LONGSWORD = { name: 'Longsword', type: 'Action', range: 5, damage: '1d8+3' };

        const makeMageSlayer = () => makeAction({ name: 'Mage Slayer', automation: MAGE_SLAYER_AUTO });
        const makeHero = () => makePlayerStats({ attacks: [LONGSWORD] });

        function armCast(overrides = {}) {
            findLastAttack.mockResolvedValue({
                attackEvent: {
                    attackerName: 'Cultist',
                    targetName: 'TestHero',
                    rollType: 'save',
                    isSpellDamage: true,
                    saveType: 'DEX',
                    saveDc: 13,
                    attackName: 'Fireball',
                    ...overrides.attackEvent,
                },
                attackerName: 'Cultist',
                targetName: 'TestHero',
                totalDamage: 0,
                damageTypes: [],
                ...overrides.result,
            });
        }

        const mageSlayerRefusal = (description) => ({
            type: 'popup',
            payload: { type: 'automation_info', name: 'Mage Slayer', description, automation: MAGE_SLAYER_AUTO },
        });

        it('a nearby spell cast fires the reaction against the caster — attack_roll, stamps the round latch once, and logs the full ability_use row', async () => {
            armCast();

            const result = await handle(makeMageSlayer(), makeHero(), 'test-campaign', null, []);

            expect(result).toEqual({
                type: 'attack_roll',
                payload: { attack: LONGSWORD, targetName: 'Cultist', sourceName: 'Mage Slayer' },
            });
            expect(isWithinRange.mock.calls).toEqual([['TestHero', 'Cultist', 5]]);
            // fixpass#399: the gate reads cs for the latch, then the stamp block
            // re-reads it for a FRESH round (the Retaliation fire-pin census).
            expect(getCombatContext.mock.calls).toEqual([['test-campaign'], ['test-campaign']]);
            expect(setRuntimeValue.mock.calls).toEqual([
                ['TestHero', MAGE_SLAYER_USED_ROUND_KEY, { round: 1, activeCreature: 'TestHero' }, 'test-campaign'],
            ]);
            // PP170 filing 2 (#399 follow-on 2): the fire-path ability_use row —
            // the Retaliation fire-pin census idiom (the exact sibling lane),
            // the row's trigger clause naming the trigger event (the spell cast)
            // per the trigger token creature_within_5ft_casts_spell.
            expect(addEntry.mock.calls).toEqual([[
                'test-campaign', {
                    type: 'ability_use',
                    characterName: 'TestHero',
                    abilityName: 'Mage Slayer',
                    description: 'TestHero used Mage Slayer (Reaction) — melee attack against Cultist in response to their spell cast.',
                    targetName: 'Cultist',
                    timestamp: FROZEN_NOW,
                },
            ]]);
        });

        it('a monster spell-attack cast (damageSchool stamp — the MA-0245 Fire Bolt shape) also fires', async () => {
            armCast({ attackEvent: {
                rollType: 'attack',
                isSpellDamage: false,
                saveType: null,
                saveDc: null,
                damageSchool: 'Evocation',
                attackName: 'Fire Bolt',
                isCantrip: true,
            } });

            const result = await handle(makeMageSlayer(), makeHero(), 'test-campaign', null, []);

            expect(result).toEqual({
                type: 'attack_roll',
                payload: { attack: LONGSWORD, targetName: 'Cultist', sourceName: 'Mage Slayer' },
            });
            // PP170 filing 2 (#399 follow-on 2): the same fire-path ability_use
            // census — the row shape is stamp-shape-agnostic (player + target).
            expect(addEntry.mock.calls).toEqual([[
                'test-campaign', {
                    type: 'ability_use',
                    characterName: 'TestHero',
                    abilityName: 'Mage Slayer',
                    description: 'TestHero used Mage Slayer (Reaction) — melee attack against Cultist in response to their spell cast.',
                    targetName: 'Cultist',
                    timestamp: FROZEN_NOW,
                },
            ]]);
        });

        // Gate-order census: existence → self → spell-origin all short-circuit
        // BEFORE isWithinRange; the out-of-range leg consults it once. Tokens:
        // no_recent_attack / self_attack / out_of_range = in-file fleet twins
        // (Energy-Redirection / Retaliation lanes); not_a_spell_cast MINTED (no
        // fleet or in-file twin names the non-spell blocker — the
        // self_attack/attack_was_ranged minting precedent). Every refusal: zero
        // writes, exactly-one refusal row.
        it.each([
            {
                label: 'no recent event exists',
                arm: null,
                isWithinRangeResult: true,
                rangeConsulted: false,
                description: 'Mage Slayer: No recent spell cast found. Mage Slayer triggers when a creature within 5 feet of you casts a spell.',
                refusalReason: 'no_recent_attack',
                refusalWhy: 'no recent spell cast found.',
            },
            {
                label: "the cast was the holder's own",
                arm: { attackEvent: { attackerName: 'TestHero' }, result: { attackerName: 'TestHero' } },
                isWithinRangeResult: true,
                rangeConsulted: false,
                description: 'Mage Slayer: you cannot trigger this reaction on yourself — the triggering spell must come from another creature.',
                refusalReason: 'self_attack',
                refusalWhy: 'you cannot trigger this reaction on yourself — the triggering spell must come from another creature.',
            },
            {
                label: 'the last recorded event was a weapon attack (the filed fail-open)',
                arm: { attackEvent: { rollType: 'attack', isSpellDamage: false, saveType: null, saveDc: null, attackName: 'Longsword', weaponType: 'melee', hit: true } },
                isWithinRangeResult: true,
                rangeConsulted: false,
                description: 'Mage Slayer: The most recent attack was not a spell cast. Mage Slayer triggers when a creature within 5 feet of you casts a spell.',
                refusalReason: 'not_a_spell_cast',
                refusalWhy: 'the most recent attack was not a spell cast.',
            },
            {
                label: 'the caster is not adjacent',
                arm: {},
                isWithinRangeResult: false,
                rangeConsulted: true,
                description: 'Cultist is not within 5 feet of you. Mage Slayer requires the caster to be adjacent.',
                refusalReason: 'out_of_range',
                refusalWhy: 'Cultist is not within 5 feet of you.',
            },
        ])('refuses when $label — full popup, zero spend, log census per row', async ({ arm, isWithinRangeResult, rangeConsulted, description, refusalReason, refusalWhy }) => {
            if (arm) armCast(arm);
            isWithinRange.mockResolvedValue(isWithinRangeResult);

            const result = await handle(makeMageSlayer(), makeHero(), 'test-campaign', null, []);

            expect(result).toEqual(mageSlayerRefusal(description));
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'mage_slayer_refused',
                reason: refusalReason,
                characterName: 'TestHero',
                abilityName: 'Mage Slayer',
                description: `Mage Slayer refused: ${refusalWhy} Nothing spent.`,
                timestamp: FROZEN_NOW,
            });
            expect(isWithinRange.mock.calls).toEqual(rangeConsulted ? [['TestHero', 'Cultist', 5]] : []);
        });

        // fixpass#399: the once-per-round LATCH face — the filed gap (#398
        // follow-on 1): repeated same-round presses re-fired while enforcement
        // was off (the enforcement layer is a no-op there — the assertCanAct
        // fast path — and never consults per-feature keys). The CLA-297
        // Retaliation latch lane above is the exact sibling idiom: a second
        // same-round press refuses with the fleet 'already_used_this_round'
        // token, the stamp re-arms when the round advances (the === comparison
        // self-re-arms), and a corrupt stored latch fails CLOSED (#369/#373
        // shape law — loud console.error, zero writes, NO refusal row).
        it('refuses a second use in the same round (round-keyed latch) with a zero-spend census', async () => {
            armCast();
            getRuntimeValue.mockImplementation((_name, key) =>
                key === MAGE_SLAYER_USED_ROUND_KEY ? { round: 1, activeCreature: 'TestHero' } : undefined);

            const result = await handle(makeMageSlayer(), makeHero(), 'test-campaign', null, []);

            expect(result).toEqual(mageSlayerRefusal(
                'You have already used Mage Slayer this round — your Reaction is spent until your next turn.',
            ));
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'mage_slayer_refused',
                reason: 'already_used_this_round',
                characterName: 'TestHero',
                abilityName: 'Mage Slayer',
                description: 'Mage Slayer refused: already used this round — your Reaction is spent until your next turn. Nothing spent.',
                timestamp: FROZEN_NOW,
            });
        });

        it('re-arms on the next round and re-stamps the latch at the fresh round', async () => {
            armCast();
            getCombatContext.mockResolvedValue({ round: 2, creatures: [] });
            getRuntimeValue.mockImplementation((_name, key) =>
                key === MAGE_SLAYER_USED_ROUND_KEY ? { round: 1, activeCreature: 'TestHero' } : undefined);

            const result = await handle(makeMageSlayer(), makeHero(), 'test-campaign', null, []);

            expect(result.type).toBe('attack_roll');
            expect(setRuntimeValue.mock.calls).toEqual([
                ['TestHero', MAGE_SLAYER_USED_ROUND_KEY, { round: 2, activeCreature: 'TestHero' }, 'test-campaign'],
            ]);
        });

        // Trim audit 2026-12-25: same discrimination fix as the Retaliation
        // family — the old four bare values all lost `.round` (undefined →
        // NaN), one identical execution. Bare scalar + non-finite-round record
        // are the two distinct faces of the finiteness guard.
        it.each([
            ['bare non-record scalar', 'abc'],
            ['non-finite round in record', { round: Infinity }],
        ])('corrupt round latch (%s): refuses loudly with zero writes and no refusal row', async (_label, stored) => {
            armCast();
            getRuntimeValue.mockImplementation((_name, key) =>
                key === MAGE_SLAYER_USED_ROUND_KEY ? stored : undefined);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(makeMageSlayer(), makeHero(), 'test-campaign', null, []);

                expect(result).toEqual(mageSlayerRefusal(
                    'Mage Slayer could not be used — its stored round latch is invalid. Nothing was spent.',
                ));
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[reactionDamageHandler] Refusing Mage Slayer — stored round latch is not a finite number:',
                    'TestHero', MAGE_SLAYER_USED_ROUND_KEY,
                );
                expect(setRuntimeValue.mock.calls).toEqual([]);
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        // PP169/#398 Wave 19 (a): the cast-event source leg — the campaign-level
        // lastSpellCast record stamped at the central PC cast seam
        // (spellCastService/execution/index.js executeSpellCast). The utility
        // cast (Bless face: no damage/save/roll) stamps NO lastAttack record,
        // so the pre-fix gate was blind to it ("No recent spell cast found" on
        // a trigger that DID fire — the filed blind spot). The gate reads the
        // record as a second trigger leg; the staleness guard is round-seam
        // ONLY (never wall-clock — constitution). The stub seam (lastAttack
        // stamps) is untouched — the legs are additive.
        const LAST_SPELL_CAST_KEY = 'lastSpellCast';
        const CAST_EVENT = { casterName: 'Cultist', spellName: 'Bless', round: 1, timestamp: FROZEN_NOW };
        const armCastEvent = (castEvent) => {
            getRuntimeValue.mockImplementation((_scope, key) =>
                key === LAST_SPELL_CAST_KEY ? castEvent : undefined);
        };

        it('a utility cast (the cast-event leg — no lastAttack record at all) fires the reaction against the caster with the full fire census', async () => {
            // findLastAttack stays at its lane default (attackEvent null) — the
            // blind-spot face: the utility cast stamped nothing on lastAttack.
            armCastEvent(CAST_EVENT);

            const result = await handle(makeMageSlayer(), makeHero(), 'test-campaign', null, []);

            expect(result).toEqual({
                type: 'attack_roll',
                payload: { attack: LONGSWORD, targetName: 'Cultist', sourceName: 'Mage Slayer' },
            });
            expect(isWithinRange.mock.calls).toEqual([['TestHero', 'Cultist', 5]]);
            // staleness cs read (the record exists) + the latch cs read + the
            // stamp-block cs read (the Retaliation fire-pin census idiom).
            expect(getCombatContext.mock.calls).toEqual([['test-campaign'], ['test-campaign'], ['test-campaign']]);
            expect(setRuntimeValue.mock.calls).toEqual([
                ['TestHero', MAGE_SLAYER_USED_ROUND_KEY, { round: 1, activeCreature: 'TestHero' }, 'test-campaign'],
            ]);
            // The fire-path ability_use row — the reaction's target IS the
            // cast-event caster (the gate's pass face), NOT lastAttackResult
            // .attackerName (null on this face).
            expect(addEntry.mock.calls).toEqual([[
                'test-campaign', {
                    type: 'ability_use',
                    characterName: 'TestHero',
                    abilityName: 'Mage Slayer',
                    description: 'TestHero used Mage Slayer (Reaction) — melee attack against Cultist in response to their spell cast.',
                    targetName: 'Cultist',
                    timestamp: FROZEN_NOW,
                },
            ]]);
        });

        // Trim audit 2026-12-25: the 'monster utility cast (Ice Devil 1)'
        // twin was dropped — the gate legs carry NO creature-kind branch
        // (readFreshSpellCastCaster / spellCastTriggerCandidates treat the
        // caster as a name string), so it was an identical execution of the
        // utility-cast fire pin above with a different string. The monster
        // PRODUCER lanes (monsterUtilitySpellCast.js / CLA-325 advisory) own
        // their own stamp tests.

        it('a cast from a previous combat (record round above the board round) does not satisfy existence — refuses with the no-cast face, zero spend', async () => {
            armCastEvent({ ...CAST_EVENT, round: 5 }); // board is at round 1 (lane default)

            const result = await handle(makeMageSlayer(), makeHero(), 'test-campaign', null, []);

            expect(result).toEqual(mageSlayerRefusal('Mage Slayer: No recent spell cast found. Mage Slayer triggers when a creature within 5 feet of you casts a spell.'));
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'mage_slayer_refused',
                reason: 'no_recent_attack',
                characterName: 'TestHero',
                abilityName: 'Mage Slayer',
                description: 'Mage Slayer refused: no recent spell cast found. Nothing spent.',
                timestamp: FROZEN_NOW,
            });
            expect(isWithinRange).not.toHaveBeenCalled();
        });

        it("refuses the holder's own cast on the cast-event leg (self face) — zero spend, range never consulted", async () => {
            armCastEvent({ ...CAST_EVENT, casterName: 'TestHero' });

            const result = await handle(makeMageSlayer(), makeHero(), 'test-campaign', null, []);

            expect(result).toEqual(mageSlayerRefusal('Mage Slayer: you cannot trigger this reaction on yourself — the triggering spell must come from another creature.'));
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(isWithinRange).not.toHaveBeenCalled();
        });

        // Trim audit 2026-12-25: the standalone 'cast-event-leg caster not
        // adjacent' refusal was dropped — the shared adjacency loop's
        // out_of_range face is pinned by the gate-order it.each row 'the
        // caster is not adjacent', and the cast-event leg feeding that loop
        // is pinned by the utility-cast fire test. The 'holder's own cast
        // does not mask' leg was dropped for the same reason: the candidate
        // self-exclusion is pinned by the holder-own-cast refusal above, and
        // the mask leg PASSED under the mutation it named (the lastAttack
        // leg's candidate is checked first, so a missing exclusion filter
        // still fired against the right caster).
        it('dedupes a PC damage cast that stamped BOTH legs (same caster) — one adjacency consult, fires', async () => {
            armCast(); // lastAttack: Cultist Fireball — the spell-origin leg
            armCastEvent({ ...CAST_EVENT, spellName: 'Fireball' });

            const result = await handle(makeMageSlayer(), makeHero(), 'test-campaign', null, []);

            expect(result.type).toBe('attack_roll');
            expect(result.payload.targetName).toBe('Cultist');
            expect(isWithinRange.mock.calls).toEqual([['TestHero', 'Cultist', 5]]); // deduped — single consult
        });

        it('a utility cast after a weapon-attack stamp by ANOTHER creature still fires against the caster (the weapon stamp is no candidate and does not mask the cast leg)', async () => {
            // STRENGTHENED (trim audit 2026-12-25): the weapon stamp carries
            // a DISTINCT attacker (Orc 2) — leg order puts the lastAttack leg
            // FIRST, so a spell-origin filter that ever let a weapon stamp
            // become a candidate would consult Orc 2's adjacency first and
            // fire against it; the full-shape target assertion reddens.
            armCast({
                attackEvent: { attackerName: 'Orc 2', targetName: 'TestHero', rollType: 'attack', isSpellDamage: false, saveType: null, saveDc: null, attackName: 'Longsword', weaponType: 'melee', hit: true },
                result: { attackerName: 'Orc 2', targetName: 'TestHero' },
            });
            armCastEvent(CAST_EVENT);

            const result = await handle(makeMageSlayer(), makeHero(), 'test-campaign', null, []);

            expect(result).toEqual({
                type: 'attack_roll',
                payload: { attack: LONGSWORD, targetName: 'Cultist', sourceName: 'Mage Slayer' },
            });
        });

        it('a corrupt cast-event record (non-finite round) fails closed as stale — loud console.error, the no-cast face, zero spend', async () => {
            armCastEvent({ ...CAST_EVENT, round: 'abc' });
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(makeMageSlayer(), makeHero(), 'test-campaign', null, []);

                expect(result).toEqual(mageSlayerRefusal('Mage Slayer: No recent spell cast found. Mage Slayer triggers when a creature within 5 feet of you casts a spell.'));
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[reactionDamageHandler] cast-event record carries a non-finite round — ignoring it (fail closed):',
                    { casterName: 'Cultist', spellName: 'Bless', round: 'abc', timestamp: FROZEN_NOW },
                );
                expect(setRuntimeValue.mock.calls).toEqual([]);
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });
    });

    describe('creature_disengages_or_hits_other_within_5ft gate (Sentinel Guardian, fixpass#402)', () => {
        const GUARDIAN_USED_ROUND_KEY = '_Guardian_usedRound';
        const GUARDIAN_AUTO = {
            type: 'reaction_damage',
            trigger: 'creature_disengages_or_hits_other_within_5ft',
            effect: 'opportunity_attack',
            range: '5_ft',
            oaType: 'any_attack_miss_or_disengage',
            casting_time: '1 reaction',
        };
        const LONGSWORD = { name: 'Longsword', type: 'Action', range: 5, damage: '1d8+3' };

        const makeGuardian = () => makeAction({ name: 'Guardian', automation: GUARDIAN_AUTO });
        const makeHero = () => makePlayerStats({ attacks: [LONGSWORD] });

        // The qualifying event for the verifiable disjunct: a creature hits a
        // target OTHER than the holder with an attack (the storeCampaignLastAttack
        // attack-roll stamp shape — hit: true, targetName ≠ holder; PC and
        // monster attacker lanes stamp identically).
        function armAllyHit(overrides = {}) {
            findLastAttack.mockResolvedValue({
                attackEvent: {
                    attackerName: 'Goblin 1',
                    targetName: 'Fighter 2',
                    rollType: 'attack',
                    hit: true,
                    attackName: 'Shortsword',
                    weaponType: 'melee',
                    ...overrides.attackEvent,
                },
                attackerName: 'Goblin 1',
                targetName: 'Fighter 2',
                totalDamage: 7,
                damageTypes: ['Piercing'],
                ...overrides.result,
            });
        }

        const guardianRefusal = (description) => ({
            type: 'popup',
            payload: { type: 'automation_info', name: 'Guardian', description, automation: GUARDIAN_AUTO },
        });

        it('a nearby creature hitting a target other than the holder fires the reaction against it — attack_roll, stamps the round latch once, and logs the full ability_use row', async () => {
            armAllyHit();

            const result = await handle(makeGuardian(), makeHero(), 'test-campaign', null, []);

            expect(result).toEqual({
                type: 'attack_roll',
                payload: { attack: LONGSWORD, targetName: 'Goblin 1', sourceName: 'Guardian' },
            });
            // The row's '5_ft' range parses to 5 (rangeToFeet) — the §42
            // gridless-lenient adjacency check runs holder → attacker.
            expect(isWithinRange.mock.calls).toEqual([['TestHero', 'Goblin 1', 5]]);
            // fixpass#402 follow-on 1: the gate reads cs for the latch, then
            // the stamp block re-reads it for a FRESH round (the Mage Slayer
            // fire-pin census — the exact sibling lane). fixpass#402 follow-on
            // 3 (ride-along with #472 — the PP170 filing 2 twin): the fire-path
            // ability_use row lands — the Retaliation/Mage Slayer fire-pin
            // census idiom, the row's trigger clause naming the trigger event
            // (the attack on a target other than the holder) per the trigger
            // token creature_disengages_or_hits_other_within_5ft.
            expect(getCombatContext.mock.calls).toEqual([['test-campaign'], ['test-campaign']]);
            expect(setRuntimeValue.mock.calls).toEqual([
                ['TestHero', GUARDIAN_USED_ROUND_KEY, { round: 1, activeCreature: 'TestHero' }, 'test-campaign'],
            ]);
            expect(addEntry.mock.calls).toEqual([[
                'test-campaign', {
                    type: 'ability_use',
                    characterName: 'TestHero',
                    abilityName: 'Guardian',
                    description: 'TestHero used Guardian (Reaction) — melee attack against Goblin 1 in response to their attack on a target other than you.',
                    targetName: 'Goblin 1',
                    timestamp: FROZEN_NOW,
                },
            ]]);
        });

        // fixpass#402 follow-on 1: the once-per-round LATCH face — the filed
        // gap (#402 follow-on 1, the #398→#399 class on this face): repeated
        // same-round presses re-fired while enforcement was off (the
        // enforcement layer is a no-op there — the assertCanAct fast path —
        // and never consults per-feature keys). The Mage Slayer latch lane
        // above is the exact sibling idiom: a second same-round press refuses
        // with the fleet 'already_used_this_round' token, the stamp re-arms
        // when the round advances (the === comparison self-re-arms), and a
        // corrupt stored latch fails CLOSED (#369/#373 shape law — loud
        // console.error, zero writes, NO refusal row).
        it('refuses a second use in the same round (round-keyed latch) with a zero-spend census', async () => {
            armAllyHit();
            getRuntimeValue.mockImplementation((_name, key) =>
                key === GUARDIAN_USED_ROUND_KEY ? { round: 1, activeCreature: 'TestHero' } : undefined);

            const result = await handle(makeGuardian(), makeHero(), 'test-campaign', null, []);

            expect(result).toEqual(guardianRefusal(
                'You have already used Guardian this round — your Reaction is spent until your next turn.',
            ));
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'guardian_refused',
                reason: 'already_used_this_round',
                characterName: 'TestHero',
                abilityName: 'Guardian',
                description: 'Guardian refused: already used this round — your Reaction is spent until your next turn. Nothing spent.',
                timestamp: FROZEN_NOW,
            });
        });

        it('re-arms on the next round and re-stamps the latch at the fresh round', async () => {
            armAllyHit();
            getCombatContext.mockResolvedValue({ round: 2, creatures: [] });
            getRuntimeValue.mockImplementation((_name, key) =>
                key === GUARDIAN_USED_ROUND_KEY ? { round: 1, activeCreature: 'TestHero' } : undefined);

            const result = await handle(makeGuardian(), makeHero(), 'test-campaign', null, []);

            expect(result.type).toBe('attack_roll');
            expect(setRuntimeValue.mock.calls).toEqual([
                ['TestHero', GUARDIAN_USED_ROUND_KEY, { round: 2, activeCreature: 'TestHero' }, 'test-campaign'],
            ]);
        });

        // Trim audit 2026-12-25: same discrimination fix as the Retaliation
        // family — the old four bare values all lost `.round` (undefined →
        // NaN), one identical execution. Bare scalar + non-finite-round record
        // are the two distinct faces of the finiteness guard.
        it.each([
            ['bare non-record scalar', 'abc'],
            ['non-finite round in record', { round: Infinity }],
        ])('corrupt round latch (%s): refuses loudly with zero writes and no refusal row', async (_label, stored) => {
            armAllyHit();
            getRuntimeValue.mockImplementation((_name, key) =>
                key === GUARDIAN_USED_ROUND_KEY ? stored : undefined);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(makeGuardian(), makeHero(), 'test-campaign', null, []);

                expect(result).toEqual(guardianRefusal(
                    'Guardian could not be used — its stored round latch is invalid. Nothing was spent.',
                ));
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[reactionDamageHandler] Refusing Guardian — stored round latch is not a finite number:',
                    'TestHero', GUARDIAN_USED_ROUND_KEY,
                );
                expect(setRuntimeValue.mock.calls).toEqual([]);
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        // Gate-order census: existence → self → holder-targeted → hit all
        // short-circuit BEFORE isWithinRange; the out-of-range leg consults it
        // once. Tokens: no_recent_attack / self_attack / attack_missed /
        // out_of_range = fleet or in-file twins; target_was_you MINTED (no fleet
        // or in-file twin names the holder-as-target blocker — the
        // not_a_spell_cast minting precedent). The holder-targeted row IS the
        // filed fail-open's sharpest face (a press after an attack on the holder
        // itself fired pre-fix); the save-stamp row pins the production
        // storeSpellLastAttack shape (no attack-roll hit) as a non-trigger.
        // PP173/#402: these faces are the NO-DISENGAGE-EVENT census — the
        // disjunct leg (the lastDisengageAction record, pinned in the
        // disjunct block below) found nothing and the press fell through to
        // the hits-another legs, which are byte-stable from fixpass#402.
        // Every refusal: zero writes, exactly-one refusal row.
        it.each([
            {
                label: 'no recent event exists',
                arm: null,
                isWithinRangeResult: true,
                rangeConsulted: false,
                description: 'Guardian: No recent attack found. Guardian triggers when a creature within 5 feet of you hits a target other than you with an attack.',
                refusalReason: 'no_recent_attack',
                refusalWhy: 'no recent attack found.',
            },
            {
                label: "the attack was the holder's own",
                arm: { attackEvent: { attackerName: 'TestHero' }, result: { attackerName: 'TestHero' } },
                isWithinRangeResult: true,
                rangeConsulted: false,
                description: 'Guardian: you cannot trigger this reaction on yourself — the triggering attack must come from another creature.',
                refusalReason: 'self_attack',
                refusalWhy: 'you cannot trigger this reaction on yourself — the triggering attack must come from another creature.',
            },
            {
                label: 'the last attack targeted the holder (the filed fail-open — pre-fix it fired)',
                arm: { attackEvent: { targetName: 'TestHero' }, result: { targetName: 'TestHero' } },
                isWithinRangeResult: true,
                rangeConsulted: false,
                description: 'Guardian: The last attack targeted you — Guardian triggers when a creature within 5 feet of you hits a target other than you with an attack.',
                refusalReason: 'target_was_you',
                refusalWhy: 'the last attack targeted you, not another creature.',
            },
            // Trim audit 2026-12-25: the plain 'attack missed' (hit: false)
            // row was dropped — the save-stamp row below runs the SAME
            // `hit !== true` branch with the SAME copy, and is strictly
            // stronger (a `hit === false` mutation slips past the plain row).
            {
                label: 'the last recorded event was a save-based spell cast (the production storeSpellLastAttack shape — no attack-roll hit)',
                arm: { attackEvent: { rollType: 'spell-save', hit: undefined, attackName: 'Fireball' } },
                isWithinRangeResult: true,
                rangeConsulted: false,
                description: 'The last attack by Goblin 1 missed — Guardian requires a hit on a target other than you with an attack.',
                refusalReason: 'attack_missed',
                refusalWhy: 'the last attack missed.',
            },
            {
                label: 'the attacker is not adjacent',
                arm: {},
                isWithinRangeResult: false,
                rangeConsulted: true,
                description: 'Goblin 1 is not within 5 feet of you. Guardian requires the attacker to be adjacent.',
                refusalReason: 'out_of_range',
                refusalWhy: 'Goblin 1 is not within 5 feet of you.',
            },
        ])('refuses when $label — full popup, zero spend, log census per row', async ({ arm, isWithinRangeResult, rangeConsulted, description, refusalReason, refusalWhy }) => {
            if (arm) armAllyHit(arm);
            isWithinRange.mockResolvedValue(isWithinRangeResult);

            const result = await handle(makeGuardian(), makeHero(), 'test-campaign', null, []);

            expect(result).toEqual(guardianRefusal(description));
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'guardian_refused',
                reason: refusalReason,
                characterName: 'TestHero',
                abilityName: 'Guardian',
                description: `Guardian refused: ${refusalWhy} Nothing spent.`,
                timestamp: FROZEN_NOW,
            });
            expect(isWithinRange.mock.calls).toEqual(rangeConsulted ? [['TestHero', 'Goblin 1', 5]] : []);
        });

        // PP173/#402 Wave 19: the DISENGAGE disjunct's event source — the
        // campaign-level lastDisengageAction record stamped by every producer
        // lane (common/disengageEvent.js — the base-action seam's click
        // handler + the bonus-action lanes ALONGSIDE their state writes). The
        // gate is now a TRUE DISJUNCTION: the disjunct check lands BEFORE the
        // hits-another refusal legs, so a disengage-only press (no lastAttack
        // record at all — the pre-fix blind spot) FIRES against the
        // disengager. The staleness guard is the #398 readFreshSpellCastCaster
        // shape EXACTLY (round-seam only — never wall-clock; a corrupt
        // non-finite round fails CLOSED with the loud console.error). The rig
        // mirrors the cast-event-leg block above (armX via the getRuntimeValue
        // mock; the latch read stays lane-default undefined).
        const LAST_DISENGAGE_KEY = 'lastDisengageAction';
        const DISENGAGE_EVENT = { creatureName: 'Goblin 1', sourceName: 'Disengage', round: 1, timestamp: FROZEN_NOW };
        const armDisengageEvent = (disengageEvent) => {
            getRuntimeValue.mockImplementation((_scope, key) =>
                key === LAST_DISENGAGE_KEY ? disengageEvent : undefined);
        };

        it('a disengage-only press (the disjunct leg — no lastAttack record at all) fires the reaction against the disengager with the full fire census', async () => {
            // findLastAttack stays at its lane default (attackEvent null) — the
            // blind-spot face: the base Disengage action stamps no lastAttack.
            armDisengageEvent(DISENGAGE_EVENT);

            const result = await handle(makeGuardian(), makeHero(), 'test-campaign', null, []);

            expect(result).toEqual({
                type: 'attack_roll',
                payload: { attack: LONGSWORD, targetName: 'Goblin 1', sourceName: 'Guardian' },
            });
            // §42 gridless-lenient adjacency: holder → disengager, one consult
            // (the disjunct leg fired — the hits-another legs never ran).
            expect(isWithinRange.mock.calls).toEqual([['TestHero', 'Goblin 1', 5]]);
            // staleness cs read (the record exists) + the latch cs read + the
            // stamp-block cs read (the #398 fire-pin census idiom).
            expect(getCombatContext.mock.calls).toEqual([['test-campaign'], ['test-campaign'], ['test-campaign']]);
            expect(setRuntimeValue.mock.calls).toEqual([
                ['TestHero', GUARDIAN_USED_ROUND_KEY, { round: 1, activeCreature: 'TestHero' }, 'test-campaign'],
            ]);
            // The fire-path ability_use row — the reaction's target IS the
            // disengager (the gate's pass face), NOT lastAttackResult
            // .attackerName (null on this face), and the trigger clause names
            // the DISJUNCT that fired (guardianTriggerClause).
            expect(addEntry.mock.calls).toEqual([[
                'test-campaign', {
                    type: 'ability_use',
                    characterName: 'TestHero',
                    abilityName: 'Guardian',
                    description: 'TestHero used Guardian (Reaction) — melee attack against Goblin 1 in response to their taking the Disengage action.',
                    targetName: 'Goblin 1',
                    timestamp: FROZEN_NOW,
                },
            ]]);
        });

        it('a disengage from a previous combat (record round above the board round) does not satisfy the disjunct — refuses with the no-event face, zero spend', async () => {
            armDisengageEvent({ ...DISENGAGE_EVENT, round: 5 }); // board is at round 1 (lane default)

            const result = await handle(makeGuardian(), makeHero(), 'test-campaign', null, []);

            expect(result).toEqual(guardianRefusal(
                'Guardian: No recent attack found. Guardian triggers when a creature within 5 feet of you hits a target other than you with an attack.',
            ));
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'guardian_refused',
                reason: 'no_recent_attack',
                characterName: 'TestHero',
                abilityName: 'Guardian',
                description: 'Guardian refused: no recent attack found. Nothing spent.',
                timestamp: FROZEN_NOW,
            });
            // The stale record fails before any adjacency consult (the
            // staleness guard precedes the disjunct leg's range check).
            expect(isWithinRange).not.toHaveBeenCalled();
        });

        it('a corrupt disengage-event record (non-finite round) fails closed as stale — loud console.error, the no-event face, zero spend', async () => {
            armDisengageEvent({ ...DISENGAGE_EVENT, round: 'abc' });
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(makeGuardian(), makeHero(), 'test-campaign', null, []);

                expect(result).toEqual(guardianRefusal(
                    'Guardian: No recent attack found. Guardian triggers when a creature within 5 feet of you hits a target other than you with an attack.',
                ));
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[reactionDamageHandler] disengage-event record carries a non-finite round — ignoring it (fail closed):',
                    { creatureName: 'Goblin 1', sourceName: 'Disengage', round: 'abc', timestamp: FROZEN_NOW },
                );
                expect(setRuntimeValue.mock.calls).toEqual([]);
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it("refuses the holder's own disengage on the disjunct leg (self face) — falls through to the hits-another legs, range never consulted", async () => {
            armDisengageEvent({ ...DISENGAGE_EVENT, creatureName: 'TestHero' });

            const result = await handle(makeGuardian(), makeHero(), 'test-campaign', null, []);

            expect(result).toEqual(guardianRefusal(
                'Guardian: No recent attack found. Guardian triggers when a creature within 5 feet of you hits a target other than you with an attack.',
            ));
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(isWithinRange).not.toHaveBeenCalled();
        });

        it('a non-adjacent disengager does not mask another creature\'s hit on the hits-another leg', async () => {
            armAllyHit(); // Goblin 1 hits Fighter 2
            armDisengageEvent({ ...DISENGAGE_EVENT, creatureName: 'Orc 2' });
            isWithinRange
                .mockResolvedValueOnce(false) // disjunct leg: Orc 2 not adjacent
                .mockResolvedValueOnce(true); // hits-another leg: Goblin 1 adjacent

            const result = await handle(makeGuardian(), makeHero(), 'test-campaign', null, []);

            expect(result).toEqual({
                type: 'attack_roll',
                payload: { attack: LONGSWORD, targetName: 'Goblin 1', sourceName: 'Guardian' },
            });
            expect(isWithinRange.mock.calls).toEqual([
                ['TestHero', 'Orc 2', 5],
                ['TestHero', 'Goblin 1', 5],
            ]);
        });

        it('a fresh disengage takes precedence over a hits-another attack when both legs are present (disjunct-first order)', async () => {
            armAllyHit(); // Goblin 1 hits Fighter 2 — the hits-another leg would fire
            armDisengageEvent({ ...DISENGAGE_EVENT, creatureName: 'Orc 2' });

            const result = await handle(makeGuardian(), makeHero(), 'test-campaign', null, []);

            expect(result.type).toBe('attack_roll');
            // The disjunct leg fired — ONE adjacency consult (holder → Orc 2)
            // and the reaction targets THE DISENGAGER, not the attacker: the
            // hits-another legs never ran (the disjunct check lands BEFORE
            // them — the owner ruling's ordering law).
            expect(isWithinRange.mock.calls).toEqual([['TestHero', 'Orc 2', 5]]);
            expect(result.payload.targetName).toBe('Orc 2');
        });
    });

    describe('saveType path - target and resource validation', () => {
        it('refuses requiring a target when resolveTarget returns null — no prompt, zero spend', async () => {
            resolveTarget.mockResolvedValue(null);

            const result = await handle(saveAction(), makePlayerStats(), 'test-campaign', null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Reaction Strike',
                    description: 'Reaction Strike requires a target. Select a creature in combat and try again.',
                    automation: SAVE_AUTO,
                },
            });
            expect(buildSaveDc).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(setRuntimeValue.mock.calls).toEqual([]);
            // W13=A flip (part iv-a): post-press denial — row before the popup;
            // the sibling resource refusals below already logged
            // (resource_cost_unavailable). Fleet token 'no_armed_target'
            // (warMagicSpellHandler — same missing-armed-target semantics).
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'reaction_strike_refused',
                reason: 'no_armed_target',
                characterName: 'TestHero',
                abilityName: 'Reaction Strike',
                description: 'Reaction Strike refused: requires a target. Select a creature in combat and try again. Nothing spent.',
                timestamp: FROZEN_NOW,
            });
        });

        // FP read is `stored ?? maxFocus` — a spent-out bucket refuses. The
        // old it.each 'unset' twin was dropped: with no class row maxFocus is
        // 0, so it ran the SAME branch with the SAME value as stored-0. The
        // default leg's real face (unset bucket spends from a NON-ZERO class
        // max — a first-press monk) is pinned by the test below.
        it('refuses a focus-point reaction when the stored count is 0 — zero spend', async () => {
            const action = saveAction({ resourceCost: 'focus_point' });
            resolveTarget.mockResolvedValue({ target: { name: 'Enemy' } });
            getRuntimeValue.mockImplementation((_name, key) =>
                key === 'focusPoints' ? 0 : undefined);

            const result = await handle(action, makePlayerStats(), 'test-campaign', null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Reaction Strike',
                    description: 'No Focus Points remaining.',
                    automation: { ...SAVE_AUTO, resourceCost: 'focus_point' },
                },
            });
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(setRuntimeValue.mock.calls).toEqual([]);
            // W13=G12c promotion (G11-b list): the non-holder resource lane now
            // logs exactly one refusal row via refusalLog (popup kept, no spend).
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'reaction_strike_refused',
                reason: 'resource_cost_unavailable',
                description: 'Reaction Strike refused: No Focus Points remaining. Nothing spent.',
            }));
        });

        it('defaults an unset focusPoints bucket to the class max and charges it (first press)', async () => {
            const action = saveAction({ resourceCost: 'focus_point' });
            resolveTarget.mockResolvedValue({ target: { name: 'Enemy' } });
            const ps = makePlayerStats({
                level: 1,
                class: { class_levels: [{ level: 1, focus_points: 4 }] },
            });

            const result = await handle(action, ps, 'test-campaign', null);

            // `stored ?? maxFocus` → 4 → charge 3, prompt arms (no refusal).
            expect(setRuntimeValue.mock.calls).toEqual([
                ['TestHero', 'focusPoints', 3, 'test-campaign'],
            ]);
            expect(result.resolved).toBe(true);
        });

        // NaN-GATE family PART 2(3) (fixpass⚠#361 remainder): consumeResourceCost's
        // focus_point arm. A non-numeric focusPoints bucket coerces to NaN, and
        // `NaN <= 0` is FALSE — pre-fix a corrupt bucket sailed the gate and the
        // spend wrote NaN−1. The guard refuses loudly (console.error), ZERO writes.
        // The default leg (focus_points || 0) is provably finite, so non-finite is
        // a corrupt bucket only. Finiteness, not typeof.
        // PP143 ruling (2026-12-18, SESSION 25 Wave 2): the caller-side remainder
        // the pre-ruling pins recorded as follow-up — the resource_cost_unavailable
        // row on corrupt faces — is FIXED in the same change: family law wins (a
        // corrupt store is NOT an exhaustion row; refusalLog.js — data-hole guards
        // stay console-only). Honest census = the landed corrupt round-latch idiom:
        // loud console.error + defect-naming popup, zero writes, NO campaign-log
        // row (addEntry never called).
        it.each([
            ['a non-numeric string', 'abc'],
            ['an infinite number', Infinity],
        ])('NaN-GATE corrupt focusPoints (%s): refuses loudly with zero writes and no refusal row', async (_label, stored) => {
            const action = saveAction({ resourceCost: 'focus_point' });
            resolveTarget.mockResolvedValue({ target: { name: 'Enemy' } });
            getRuntimeValue.mockImplementation((_name, key) =>
                key === 'focusPoints' ? stored : undefined);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(action, makePlayerStats(), 'test-campaign', null);
                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Reaction Strike',
                        description: 'Reaction Strike could not be used — its stored focusPoints counter is invalid. Nothing was spent.',
                        automation: { ...SAVE_AUTO, resourceCost: 'focus_point' },
                    },
                });
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[reactionDamageHandler] Refusing Focus Point spend — stored focusPoints is not a finite number:',
                    'TestHero',
                );
                expect(createSaveListener).not.toHaveBeenCalled();
                expect(setRuntimeValue.mock.calls).toEqual([]);
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('charges 1 Focus Point before the prompt opens (CLA-113 pre-modal spend)', async () => {
            const action = saveAction({ resourceCost: 'focus_point' });
            resolveTarget.mockResolvedValue({ target: { name: 'Enemy' } });
            getRuntimeValue.mockImplementation((_name, key) =>
                key === 'focusPoints' ? 3 : undefined);

            const result = await handle(action, makePlayerStats(), 'test-campaign', null);

            expect(setRuntimeValue.mock.calls).toEqual([
                ['TestHero', 'focusPoints', 2, 'test-campaign'],
            ]);
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Reaction Strike',
                    targetName: 'Enemy',
                    description: 'Enemy must make a CON saving throw (DC 15).',
                    automation: { ...SAVE_AUTO, resourceCost: 'focus_point' },
                },
                resolved: true, // ledger #21 Design I — save prompt armed (committed use); resolution-leg pin
            });
        });

        it('debits the uses counter, defaulting an unset store to the evaluated max', async () => {
            const action = saveAction({ uses_expression: '1d4' });
            resolveTarget.mockResolvedValue({ target: { name: 'Enemy' } });
            evaluateAutoExpression.mockReturnValue(2);

            const result = await handle(action, makePlayerStats(), 'test-campaign', null);

            // getRuntimeUsesKey('Reaction Strike') → 'reactionStrikeUses'
            // (real pure helper, unmocked); unset store defaults to max 2 → 1.
            expect(setRuntimeValue.mock.calls).toEqual([
                ['TestHero', 'reactionStrikeUses', 1, 'test-campaign'],
            ]);
            expect(result.payload.description).toContain('CON saving throw');
        });

        it('refuses an exhausted uses counter — zero spend', async () => {
            const action = saveAction({ uses_expression: '1d4' });
            resolveTarget.mockResolvedValue({ target: { name: 'Enemy' } });
            getRuntimeValue.mockImplementation((_name, key) =>
                key === 'reactionStrikeUses' ? 0 : undefined);

            const result = await handle(action, makePlayerStats(), 'test-campaign', null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Reaction Strike',
                    description: 'Reaction Strike has no uses remaining.',
                    automation: { ...SAVE_AUTO, uses_expression: '1d4' },
                },
            });
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(setRuntimeValue.mock.calls).toEqual([]);
            // W13=G12c promotion (G11-b list): one refusal row, no spend.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'reaction_strike_refused',
                reason: 'resource_cost_unavailable',
                description: 'Reaction Strike refused: Reaction Strike has no uses remaining. Nothing spent.',
            }));
        });

        // NaN-GATE family PART 2(3): consumeResourceCost's uses_expression arm.
        // TWO-operand guard — the default leg is evaluateAutoExpression (NOT
        // provably finite), so only a PRESENT non-finite stored bucket is
        // refused. A corrupt bucket coerces to NaN, `NaN <= 0` is FALSE, and the
        // spend would write NaN−1. ZERO writes. Caller-side honest census per the
        // PP143 ruling (2026-12-18) as the focus_point pin above: defect-naming
        // popup, NO campaign-log row. Finiteness, not typeof.
        it.each([
            ['a non-numeric string', 'abc'],
            ['an infinite number', Infinity],
        ])('NaN-GATE corrupt uses counter (%s): refuses loudly with zero writes and no refusal row', async (_label, stored) => {
            const action = saveAction({ uses_expression: '1d4' });
            resolveTarget.mockResolvedValue({ target: { name: 'Enemy' } });
            getRuntimeValue.mockImplementation((_name, key) =>
                key === 'reactionStrikeUses' ? stored : undefined);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(action, makePlayerStats(), 'test-campaign', null);
                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Reaction Strike',
                        description: 'Reaction Strike could not be used — its stored uses counter is invalid. Nothing was spent.',
                        automation: { ...SAVE_AUTO, uses_expression: '1d4' },
                    },
                });
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[reactionDamageHandler] Refusing uses spend — stored uses bucket is not a finite number:',
                    'TestHero',
                    'reactionStrikeUses',
                    stored,
                );
                expect(createSaveListener).not.toHaveBeenCalled();
                expect(setRuntimeValue.mock.calls).toEqual([]);
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });
    });

    describe('saveType path - save prompt commit', () => {
        // CANONICAL home (shed from handOfHarm.test.js — do not trim).
        it('builds the DC, arms the save listener with exact config, returns the popup, and logs the full ability_use row', async () => {
            const action = saveAction();
            const ps = makePlayerStats();
            resolveTarget.mockResolvedValue({ target: { name: 'Enemy' } });

            const result = await handle(action, ps, 'test-campaign', null);

            // CLA-144: non-Monk defaults the DC ability to CON.
            expect(buildSaveDc).toHaveBeenCalledWith(
                expect.objectContaining({ saveType: 'CON', saveAbility: 'CON' }), ps);
            expect(createSaveListener.mock.calls).toEqual([[
                'test-campaign', { targetName: 'Enemy', attackerName: 'TestHero', saveType: 'CON', saveDc: 15 },
            ]]);
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Reaction Strike',
                    targetName: 'Enemy',
                    description: 'Enemy must make a CON saving throw (DC 15).',
                    automation: SAVE_AUTO,
                },
                resolved: true, // ledger #21 Design I — save prompt armed (committed use); resolution-leg pin
            });
            expect(addEntry.mock.calls).toEqual([[
                'test-campaign', {
                    type: 'ability_use',
                    characterName: 'TestHero',
                    abilityName: 'Reaction Strike',
                    description: 'Reaction Strike triggered — Enemy must make CON save (DC 15)',
                    promptId: 'test-prompt-id',
                },
            ]]);
        });
    });

    describe('save result handling', () => {
        // Generic damage-application envelope for the trigger-agnostic save lane.
        it('ignores foreign promptIds, then commits roll + full log row + damage apply on save failure', async () => {
            const action = saveAction({ damageExpression: '2d6', damageType: 'Necrotic' });
            resolveTarget.mockResolvedValue({ target: { name: 'Enemy' } });
            const cs = { creatures: [{ name: 'Enemy', type: 'monster', currentHp: 27, maxHp: 27 }] };
            getCombatContext.mockResolvedValue(cs);

            await handle(action, makePlayerStats(), 'test-campaign', null);

            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: 'someone-elses-prompt', success: false },
            }));
            await flush();
            expect(rollExpression.mock.calls).toEqual([]);
            expect(applyDamageToTarget.mock.calls).toEqual([]);
            expect(addEntry.mock.calls.length).toBe(1); // commit row only

            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: 'test-prompt-id', success: false },
            }));
            await flush();

            expect(rollExpression.mock.calls).toEqual([['2d6']]);
            expect(addEntry.mock.calls).toEqual([
                ['test-campaign', expect.objectContaining({ type: 'ability_use' })],
                ['test-campaign', {
                    type: 'roll',
                    characterName: 'TestHero',
                    rollType: 'damage',
                    name: 'Reaction Strike Damage',
                    targetName: 'Enemy',
                    damageType: 'Necrotic',
                    total: 5,
                    formula: '2d6',
                    rolls: [3, 2],
                    description: 'Reaction Strike dealt 5 Necrotic damage to Enemy.',
                }],
            ]);
            expect(applyDamageToTarget.mock.calls).toEqual([[
                cs, 'Enemy', 5, ['Necrotic'],
                { campaignName: 'test-campaign', characters: [], ignoreResistance: false, attackerName: 'TestHero' },
            ]]);
            expect(setRuntimeValue.mock.calls).toEqual([]);
        });

        it('skips the damage apply when no combat context exists (roll still logged, error surfaced)', async () => {
            const action = saveAction({ damageExpression: '2d6' });
            resolveTarget.mockResolvedValue({ target: { name: 'Enemy' } });
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            await handle(action, makePlayerStats(), 'test-campaign', null);
            getCombatContext.mockResolvedValue(null);

            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: 'test-prompt-id', success: false },
            }));
            await flush();

            expect(rollExpression.mock.calls).toEqual([['2d6']]);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({ rollType: 'damage' }));
            expect(applyDamageToTarget.mock.calls).toEqual([]);
            expect(errSpy).toHaveBeenCalledWith(
                '[reactionDamage] No combat context — damage not applied:',
                { actionName: 'Reaction Strike', targetName: 'Enemy' });
            errSpy.mockRestore();
        });

        // CANONICAL (shed from handOfHarm.test.js — do not trim). Merged the
        // former 'does not apply damage' + 'does not apply targetEffects'
        // success tests: one branch, union of pins.
        it('applies zero damage and zero targetEffects when the save succeeds', async () => {
            const action = saveAction({ damageExpression: '2d6', alsoInflicts: 'frightened' });
            resolveTarget.mockResolvedValue({ target: { name: 'Enemy' } });
            getCombatContext.mockResolvedValue({ creatures: [] });

            await handle(action, makePlayerStats(), 'test-campaign', null);

            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: 'test-prompt-id', success: true },
            }));
            await flush();

            expect(rollExpression.mock.calls).toEqual([]);
            expect(applyDamageToTarget.mock.calls).toEqual([]);
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addEntry.mock.calls.length).toBe(1); // commit row only
        });

        // Carries alsoInflicts but NO damageExpression and pins the exact
        // [commit, condition] census — this also pins the `!damageExpression`
        // early-return guard in applyFailDamage (a broken guard would inject a
        // roll row here and fail the toEqual).
        it('appends the full targetEffect row and a condition log on save failure when alsoInflicts exists', async () => {
            const action = saveAction({ alsoInflicts: 'frightened' });
            resolveTarget.mockResolvedValue({ target: { name: 'Enemy' } });
            getRuntimeValue.mockImplementation((_key, propertyName) =>
                propertyName === 'targetEffects' ? [] : undefined);

            await handle(action, makePlayerStats(), 'test-campaign', null);

            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: 'test-prompt-id', success: false },
            }));
            await flush();

            expect(setRuntimeValue.mock.calls).toEqual([[
                'campaign', 'targetEffects', [{
                    target: 'Enemy',
                    source: 'Reaction Strike',
                    option: 'frightened',
                    effect: 'frightened',
                    duration: 'until_used',
                }], 'test-campaign',
            ]]);
            expect(addEntry.mock.calls).toEqual([
                ['test-campaign', expect.objectContaining({ type: 'ability_use' })],
                ['test-campaign', {
                    type: 'condition',
                    characterName: 'Enemy',
                    action: 'applied',
                    condition: 'frightened',
                    reason: "TestHero's Reaction Strike (failed saving throw)",
                    timestamp: FROZEN_NOW,
                }],
            ]);
        });

        // fixpass#416 derive-once contract pin: a REGISTERED alsoInflicts token
        // logs its registry LABEL ('disadvantage_next_attack' → 'Disadv On Next
        // Attack Roll', targetEffectDefinitions.js) — never the old hardcoded
        // prose, never the raw token. The unregistered-token leg ('frightened' →
        // raw token, the data truth) is pinned by the census row above.
        it('logs the registry label for a registered alsoInflicts token on save failure', async () => {
            const action = saveAction({ alsoInflicts: 'disadvantage_next_attack' });
            resolveTarget.mockResolvedValue({ target: { name: 'Enemy' } });
            getRuntimeValue.mockImplementation((_key, propertyName) =>
                propertyName === 'targetEffects' ? [] : undefined);

            await handle(action, makePlayerStats(), 'test-campaign', null);

            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: 'test-prompt-id', success: false },
            }));
            await flush();

            expect(addEntry.mock.calls).toEqual([
                ['test-campaign', expect.objectContaining({ type: 'ability_use' })],
                ['test-campaign', {
                    type: 'condition',
                    characterName: 'Enemy',
                    action: 'applied',
                    condition: 'Disadv On Next Attack Roll',
                    reason: "TestHero's Reaction Strike (failed saving throw)",
                    timestamp: FROZEN_NOW,
                }],
            ]);
        });

        // applyFailPhysiciansTouch reads activeConditions WITHOUT a campaign arg —
        // mock keyed by propertyName so the branch is exercised honestly.
        it('inflicts poisoned on the holder\'s Physicians\' Touch rider when the save fails', async () => {
            const action = saveAction();
            resolveTarget.mockResolvedValue({ target: { name: 'Enemy' } });
            getRuntimeValue.mockImplementation((_key, propertyName) =>
                propertyName === 'activeConditions' ? [] : undefined);
            const ps = makePlayerStats({ specialActions: [{ name: "Physician's Touch" }] });

            await handle(action, ps, 'test-campaign', null);

            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: 'test-prompt-id', success: false },
            }));
            await flush();

            expect(setRuntimeValue.mock.calls).toEqual([[
                'Enemy', 'activeConditions', ['poisoned'], 'test-campaign',
            ]]);
            expect(applyDamageToTarget.mock.calls).toEqual([]);
        });

        it('writes nothing when the target is already poisoned (dedup guard)', async () => {
            const action = saveAction();
            resolveTarget.mockResolvedValue({ target: { name: 'Enemy' } });
            getRuntimeValue.mockImplementation((_key, propertyName) =>
                propertyName === 'activeConditions' ? ['poisoned'] : undefined);
            const ps = makePlayerStats({ specialActions: [{ name: "Physician's Touch" }] });

            await handle(action, ps, 'test-campaign', null);

            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: 'test-prompt-id', success: false },
            }));
            await flush();

            expect(setRuntimeValue.mock.calls).toEqual([]);
        });
    });
});
