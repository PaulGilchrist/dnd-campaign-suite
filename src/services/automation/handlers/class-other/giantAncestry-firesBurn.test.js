// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Deterministic mocked-seam lane: every external module (runtime store, dice, log,
// damage, findLastAttack) is mocked, so only the Fire's Burn handler composition
// runs under test and no churn is needed unless the handler contract itself moves.
//
// Seam vs. giantAncestry-firesBurn.regression.test.js: THIS lane MOCKS
// findLastAttack and owns the direct-entry pins — the steady-state exact-key
// `firesBurnUses` spend + own log composition, the zero-uses exhaustion face, the
// resolver corrupt-uses face, the single attackerRollGate wiring refusal
// (not_your_attack — the one branch the regression table does not carry), and the
// damage-resolver refusal faces (corrupt damage/damageType fields + honest-null
// roll). The regression sibling runs the REAL findLastAttack parser against
// campaign.lastAttack record shapes (CLA-141 defect locks) and owns the logged
// no-record / not-an-attack / miss / no-damage refusals plus the
// applyDamageToTarget argument pin — no parser-shape tests live here. The
// fire_burn info-builder envelope and routeAutomation routing are pinned by
// automationInfoBuilder/elemental-handlers.test.js and
// automationCollector.types.test.js — not re-pinned here.
//
// Fire's Burn has NO save-for-half: the handler deals full damage with no
// SavePrompt dispatch, so there is no save-shape pin on this seam.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((_name, _key, _campaign) => null),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn((_expr) => ({ total: 5, rolls: [5], modifier: 0 })),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

// Not a tested collaborator: damageRollback → conditionSaveService loads the real
// automationService module at import time; this factory stubs that deep load only.
vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn((_expr) => 5),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => null),
    getTargetFromAttacker: vi.fn(() => null),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    // fixpass#649: async contract — the engine is async (applyDamage.js:1286);
    // a sync mock hides the un-awaited shape (the census class).
    applyDamageToTarget: vi.fn(async () => ({ finalDamage: 5, newHp: 15, oldHp: 20, damageReduced: false })),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(() => ({ actualHeal: 12, oldHp: 10, newHp: 22 })),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(async () => ({
        attackEvent: { rollType: 'attack', attackerName: 'TestHero', hit: true },
        attackerName: 'TestHero',
        targetName: 'Goblin',
        primaryDamage: 10,
        secondaryDamage: 0,
        totalDamage: 10,
        damageTypes: ['slashing'],
    })),
}));

import {
    handleFiresBurnDirect,
} from './giantAncestryHandler.js';
import { setRuntimeValue, getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { makePlayerStats } from './giantAncestry.test.setup.js';

// resetAllMocks restores the factory defaults above (incl. the full-hit findLastAttack
// record) after per-test mockResolvedValue overrides, and clears call counts.
beforeEach(() => { vi.resetAllMocks(); });

function makeUsesMock(usesKey, value) {
    getRuntimeValue.mockImplementation((_name, key) => {
        if (key === usesKey) return value;
        return null;
    });
}

describe('giantAncestry Fire\'s Burn (mocked findLastAttack seam)', () => {
    describe('handleFiresBurnDirect (fire_burn automation type)', () => {
        const directAction = {
            name: "Fire's Burn",
            automation: {
                type: 'fire_burn',
                damage: '1d10',
                damageType: 'Fire',
                trigger: 'hit',
                uses: 'proficiency_bonus',
                recharge: 'long_rest',
                casting_time: '1 action',
            },
        };

        it('derives formula from action.automation, consumes an exact-key use, and logs its own composition', async () => {
            makeUsesMock('firesBurnUses', 3);
            const result = await handleFiresBurnDirect(directAction, makePlayerStats(), 'campaign');

            expect(result.type).toBe('popup');
            expect(result.payload).toEqual({
                type: 'damage',
                name: "Fire's Burn",
                formula: '1d10',
                rolls: [5],
                total: 5,
                finalDamage: 5,
                damageApplied: true,
                targetName: 'Goblin',
                targetOldHp: 20,
                targetCurrentHp: 15,
                damageType: 'Fire',
            });
            expect(rollExpression).toHaveBeenCalledTimes(1);
            expect(rollExpression).toHaveBeenCalledWith('1d10');
            expect(setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'firesBurnUses', 2, 'campaign');
            // Direct owns its log composition — lowercase 'fire damage'.
            expect(addEntry).toHaveBeenCalledWith('campaign', {
                type: 'roll',
                rollType: 'damage',
                name: "Fire's Burn Damage",
                characterName: 'TestHero',
                targetName: 'Goblin',
                damageType: 'Fire',
                total: 5,
                formula: '1d10',
                rolls: [5],
                description: 'TestHero used Fire\'s Burn to deal 5 fire damage to Goblin.',
            });
        });

        it('runs the shared attackerRollGate at the direct entry with zero spend', async () => {
            makeUsesMock('firesBurnUses', 3);
            findLastAttack.mockResolvedValue({
                attackEvent: { rollType: 'attack', hit: true },
                attackerName: 'Orc',
                targetName: 'Goblin',
            });

            const result = await handleFiresBurnDirect(directAction, makePlayerStats(), 'campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe("Fire's Burn can only be used after you make an attack. Wait for your turn.");
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // W13=A part iv-c: the attacker-mismatch gate now logs through the
            // file's OWN attackerHitRefusal helper (not_your_attack — the token
            // IV-B minted for this exact attacker-mismatch semantics).
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'automation',
                characterName: 'TestHero',
                automationType: 'fires_burn_refused',
                name: "Fire's Burn",
                description: "Fire's Burn refused — not_your_attack: Fire's Burn can only be used after you make an attack. Wait for your turn.",
            }));
        });

        it('refuses a corrupt stored uses bucket through the resolver guard with the defect popup, console.error, zero writes, and no row (FENCE M lanes 1+3)', async () => {
            // fixpass#842 census NaN-GATE TIER-2 FENCE M lanes 1+3: the
            // resolver (resolveAncestryUses) refuses a corrupt firesBurnUses
            // bucket BEFORE the zero gate — `NaN <= 0` is FALSE and the gate
            // would PASS into the NaN−1 spend. The resolver guard fires the
            // console.error; the handler returns the defect popup with ZERO
            // writes and no fires_burn_refused row (a corrupt store is NOT a
            // no-uses row). This is the lane-1 family's visible-refusal
            // demonstration through a resolver-fed gate (lanes 4-7 — Frost's
            // Chill / Hill's Tumble / Stone's Endurance / Storm's Thunder —
            // ride the identical corrupt check before their zero gates).
            makeUsesMock('firesBurnUses', 'abc');
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await handleFiresBurnDirect(directAction, makePlayerStats(), 'campaign');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: "Fire's Burn",
                    description: "Fire's Burn could not be used — its stored firesBurnUses counter is invalid. Nothing was spent.",
                    automation: directAction.automation,
                },
            });
            expect(consoleSpy).toHaveBeenCalledTimes(1);
            expect(consoleSpy).toHaveBeenCalledWith(
                "[giantAncestryUtils] Refusing Fire's Burn uses read — stored firesBurnUses is not a finite number:",
                'TestHero',
                'abc',
            );
            expect(findLastAttack).not.toHaveBeenCalled();
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();

            consoleSpy.mockRestore();
        });

        // The zero-uses exhaustion face at the direct entry (ancestryNoUsesPopup):
        // the gate sits BEFORE the trigger probe, so the exhaustion copy wins and
        // the trigger is never consulted; the shared helper logs the
        // fires_burn_refused (no_uses_remaining) row with zero writes. Family
        // precedent: the cloudsJaunt / hillsTumble lanes each pin their own
        // handler's zero face — this lane owns Fire's Burn's.
        it('refuses at zero uses with the Long-Rest message, logs fires_burn_refused (no_uses_remaining), and never probes the trigger', async () => {
            makeUsesMock('firesBurnUses', 0);

            const result = await handleFiresBurnDirect(directAction, makePlayerStats(), 'campaign');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: "Fire's Burn",
                    description: "Fire's Burn has no uses remaining. Uses will reset on the next Long Rest.",
                    automation: directAction.automation,
                },
            });
            expect(findLastAttack).not.toHaveBeenCalled();
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // objectContaining: logFeatureRefusal adds a timestamp.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'fires_burn_refused',
                reason: 'no_uses_remaining',
                characterName: 'TestHero',
                abilityName: "Fire's Burn",
                description: "Fire's Burn refused: no uses remaining (uses will reset on the next Long Rest). Nothing spent.",
            }));
        });

        // fixpass#1250 (B5-13 S207 batch 2 — the #1247-H2 follow-on): the
        // retired `damage || '1d10'` / `damageType || 'Fire'` tails FABRICATED
        // game value for a corrupt automation row — the formula is the ROLLED
        // damage input and the type rides applyDamageToTarget's resistance/
        // immunity lanes. Producer census: the sole live fire_burn row authors
        // BOTH fields (2024/races.json:548-549 — the book's "1d10 Fire
        // damage"), so a valueless/garbage field is corrupt-only → the
        // resolver refuses LOUDLY with the defect-popup idiom, ZERO writes
        // (before the uses spend: no spend, no roll, no damage, no log).
        // One disjunctive guard branch — the two corrupt faces share the
        // identical refusal, so they share one assertion-identical table.
        it.each([
            ['damage field', { damage: undefined }],
            ['damageType field', { damageType: undefined }],
        ])('a corrupt %s refuses loudly — zero roll/spend/damage/log (B5-13, fixpass#1250)', async (_label, override) => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            makeUsesMock('firesBurnUses', 3);
            const corruptAction = {
                name: "Fire's Burn",
                automation: { ...directAction.automation, ...override },
            };

            const result = await handleFiresBurnDirect(corruptAction, makePlayerStats(), 'campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe("Fire's Burn could not be used — its automation row authors no valid damage formula or damage type. Nothing was spent.");
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(consoleError).toHaveBeenCalledWith(
                "[giantAncestry] Fire's Burn automation authors no valid damage formula/damage type — refusing to fabricate the roll (B5-13):",
                corruptAction.automation,
            );
            consoleError.mockRestore();
        });

        // The roll-result gate (the #1247 envenom gate-(b) precedent —
        // attackRiderHandler.js:786-790): a junk formula passes the string
        // field gate, but the #945 honest-null roll (rollExpression → null on
        // junk, diceRoller.js:163-164) must NOT launder into a spent use +
        // 0-damage log through applyAncestryDamage's `?? 0` leg (out of
        // fence — giantAncestryUtils.js:75).
        it('a junk damage formula (honest-null roll) refuses loudly — zero spend/damage/log (B5-13, fixpass#1250)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            makeUsesMock('firesBurnUses', 3);
            rollExpression.mockReturnValue(null);
            const corruptAction = {
                name: "Fire's Burn",
                automation: { ...directAction.automation, damage: 'banana' },
            };

            const result = await handleFiresBurnDirect(corruptAction, makePlayerStats(), 'campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe("Fire's Burn could not be used — its damage roll produced no valid total. Nothing was spent.");
            expect(rollExpression).toHaveBeenCalledWith('banana');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(consoleError).toHaveBeenCalledWith(
                "[giantAncestry] Fire's Burn damage roll produced no valid total — refusing to fabricate damage (B5-13):",
                'banana',
            );
            consoleError.mockRestore();
        });
    });
});