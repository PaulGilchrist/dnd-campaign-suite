// @maintained-by-ai 2026-12-20
// Unit lane for the Bastion of Law handler (sorcery-point-funded ward cast on an ally).
// Pins the runtime-key write contract (exact keys: bastionOfLawActive/WardDice/WardSource/
// WardUsed/LastAttackDamage/WardTarget), modal/popup shapes, SP clamp/deduct semantics,
// spend-dice guards, dice-pool clamping, pre-roll pass-through, heal clamping (remaining
// unwarded damage and max HP), ward-used accumulation, and full deactivation cleanup.
// Ruling 2026-12-19 [1] (rank 84) pins: the falsy-derived-max face heals UNCLAMPED
// (the b2879e042 zeroing face stays dead), the damage-taken cap binds regardless of
// max, and the roll + pool write precede the heal (rejected-option-(b) ordering stays).
// S276 census convergence (#1312 follow-on): the handleApply absent-bucket face rides
// the FLEET SP-spend canon — getCurrentSorceryPoints(playerName, sheetMaxSP) with the
// book-granted sheet max as fallback (a mid-session wizard add / Long-Rest null is a
// LEGITIMATE unseeded state; S269's dead playerStats.resources leg stays retired and
// the corrupt-bucket NaN gate still refuses loudly).
// Long-rest cleanup of these keys is covered by restRules-longRest.test.js; modal UI
// wiring lives in CharActionModals/CharReactions suites (handler mocked there).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle, handleApply, handleSpendDice } from './bastionOfLawHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
    getAllyList: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../../services/character/classFeatures.js', () => ({
    getClassFeatures: vi.fn(),
}));

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { getAllyList } = await import('../../../../hooks/useAllySelection.js');
const { rollExpression } = await import('../../../dice/diceRoller.js');
const { addEntry } = await import('../../../ui/logService.js');
const { getCombatContext } = await import('../../../rules/combat/damageUtils.js');
const { getClassFeatures } = await import('../../../../services/character/classFeatures.js');

const campaignName = 'test-campaign';
const playerName = 'PaladinRogue';
const targetName = 'AllyWarrior';

// S269: production playerStats carries NO `resources` field (rulesFactory
// stamps _trackedResources) — the fixture must model that shape.
function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        level: 5,
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    return {
        name: 'Bastion of Law',
        automation: {
            type: 'bastion_of_law',
            range: '30_ft',
            maxSP: 5,
            minSP: 1,
            ...overrides.automation,
        },
        ...overrides,
    };
}

function makeLastAttack(overrides = {}) {
    return { targetName: playerName, primaryDamage: 10, secondaryDamage: 0, actualDamage: 50, ...overrides };
}

// getRuntimeValue router for handleSpendDice scenarios: campaign.lastAttack plus the
// player's ward keys (anything unlisted resolves to null; target-side keys to null too).
function mockRuntime({ lastAttack = makeLastAttack(), ...playerValues } = {}) {
    getRuntimeValue.mockImplementation((name, key) => {
        if (name === 'campaign' && key === 'lastAttack') return lastAttack;
        if (name === playerName) return playerValues[key] ?? null;
        return null;
    });
}

function setupDefaultMocks() {
    getAllyList.mockReturnValue([playerName, targetName]);
    getCombatContext.mockResolvedValue({
        creatures: [
            { name: playerName, type: 'player', currentHp: 45, maxHp: 45 },
            { name: targetName, type: 'npc', currentHp: 30, maxHp: 30 },
        ],
    });
    getRuntimeValue.mockImplementation((name, key, _campaign) => {
        if (name === 'campaign' && key === 'lastAttack') {
            return { targetName: playerName, primaryDamage: 10, secondaryDamage: 0, actualDamage: 10 };
        }
        if (name === playerName && key === 'bastionOfLawActive') {
            return true;
        }
        if (name === playerName && key === 'bastionOfLawWardDice') {
            return [1, 1, 1];
        }
        if (name === playerName && key === 'bastionOfLawLastAttackDamage') {
            return 10;
        }
        if (name === playerName && key === 'bastionOfLawWardUsed') {
            return 0;
        }
        return 5;
    });
    rollExpression.mockReturnValue({ total: 5 });
}

describe('bastionOfLawHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // S276: default = the classless-sheet face (the fixture's shape) — the
        // real getClassFeatures returns null when no FEATURE_GETTERS entry
        // matches, so the sheet max derives 0. vi.clearAllMocks does NOT clear
        // mockReturnValue, so this per-test reset keeps a sorcerer fixture's
        // { maxSorceryPoints: N } from leaking into later tests.
        getClassFeatures.mockReturnValue(null);
        setupDefaultMocks();
    });

    describe('handle', () => {
        it('returns modal with ally list when allies are available', async () => {
            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('bastionOfLaw');
            expect(result.payload.creatureTargets).toHaveLength(2);
            expect(result.payload.creatureTargets[0].name).toBe(playerName);
            expect(result.payload.creatureTargets[1].name).toBe(targetName);
            expect(result.payload.playerName).toBe(playerName);
            expect(result.payload.maxSP).toBe(5);
            expect(result.payload.minSP).toBe(1);
            expect(result.payload.campaignName).toBe(campaignName);
            expect(result.payload.auto).toEqual(makeAction().automation);
            // S269 (Class E): the payload carries NO sheet-max leg — the
            // former `playerStats.resources?.sorceryPoints?.max` read was
            // dead (the field is never assigned in src) and is retired.
            expect(result.payload.sorceryPointMax).toBeUndefined();
        });

        it('ignores a phantom resources.sorceryPoints.max — the payload carries no sheet-max leg (S269 falsifier)', async () => {
            // S269 Class E: the handler's `playerStats.resources?.sorceryPoints?.max`
            // payload read was DEAD (playerStats.resources is never assigned in
            // src — rulesFactory stamps _trackedResources) and is REMOVED.
            // Falsifier: a phantom resources.sorceryPoints.max with a
            // DISCRIMINATING value must NOT surface on the payload; a re-added
            // dead read fails this test.
            const result = await handle(makeAction(), makePlayerStats({ resources: { sorceryPoints: { max: 99 } } }), campaignName);

            expect(result.type).toBe('modal');
            expect(result.payload.sorceryPointMax).toBeUndefined();
        });

        it('filters ally names that are not present in the combat context', async () => {
            getAllyList.mockReturnValue([playerName, 'GhostAlly']);

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result.type).toBe('modal');
            expect(result.payload.creatureTargets).toHaveLength(1);
            expect(result.payload.creatureTargets[0].name).toBe(playerName);
        });

        it('returns popup when no allies available', async () => {
            getAllyList.mockReturnValue([]);

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('No creatures available');
            // S258 (Class C final sweep, #1298 remainder): Face-D — the roster
            // resolves to zero creatures, so no target can be armed BEFORE the
            // modal opens; the fleet no_armed_target canon
            // (bardicInspirationHandler.js:122/:145 twins — "no target can be
            // armed, whether combat context is absent or the roster is
            // empty"). Exact row before the unchanged popup; zero writes (the
            // spend rides handleApply, downstream of this gate).
            expect(addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'automation',
                automationType: 'bastion_of_law_refused',
                reason: 'no_armed_target',
                characterName: playerName,
                abilityName: 'Bastion of Law',
                description: 'Bastion of Law refused: bastion of Law: No creatures available to select. Nothing spent.',
                timestamp: expect.any(Number),
            });
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });
    });

    describe('handleApply', () => {
        it('does NOT modify state when not enough sorcery points', async () => {
            getRuntimeValue.mockReturnValue(2);

            const result = await handleApply(makeAction(), makePlayerStats(), campaignName, 4, targetName);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('Not enough Sorcery Points');
            expect(result.payload.description).toContain('Need 4, have 2');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // S256 (Class D refusal-row family): 'resource_cost_unavailable'
            // REUSED — the fleet plain-exhaustion canon (damageReductionHandler.js:711).
            // Exact row before the unchanged popup; zero writes (the deduction
            // is downstream of the gate).
            expect(addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'automation',
                automationType: 'bastion_of_law_refused',
                reason: 'resource_cost_unavailable',
                characterName: playerName,
                abilityName: 'Bastion of Law',
                description: 'Bastion of Law refused: bastion of Law: Not enough Sorcery Points. Need 4, have 2. Nothing spent.',
                timestamp: expect.any(Number),
            });
        });

        it('refuses with honest "have 0" and zero writes when stored sorceryPoints is 0 (all SP spent)', async () => {
            // A stored 0 is a LEGITIMATE state (every writer clamps to >= 0); it must not
            // fall back to the max pool — that would fabricate currency and pass affordability.
            getRuntimeValue.mockReturnValue(0);

            const result = await handleApply(makeAction(), makePlayerStats(), campaignName, 1, targetName);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('Not enough Sorcery Points');
            expect(result.payload.description).toContain('Need 1, have 0');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // S256: the same exhaustion row on the honest "have 0" face.
            expect(addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'automation',
                automationType: 'bastion_of_law_refused',
                reason: 'resource_cost_unavailable',
                characterName: playerName,
                abilityName: 'Bastion of Law',
                description: 'Bastion of Law refused: bastion of Law: Not enough Sorcery Points. Need 1, have 0. Nothing spent.',
                timestamp: expect.any(Number),
            });
        });

        // NaN-GATE family PART 2(1) (fixpass⚠#360): a non-numeric sorceryPoints
        // bucket coerces to NaN through Number(), and `NaN < sp` is FALSE —
        // pre-fix a corrupt bucket sailed the gate and the deduction wrote
        // NaN−sp into sorceryPoints. The guard refuses with static copy (no
        // corrupt value in player-facing text): loud console.error, ZERO
        // writes, no ward state. Finiteness, not typeof.
        it.each([
            ['a non-numeric string', 'abc'],
            ['an object', {}],
            ['a literal NaN', NaN],
            ['an infinite number', Infinity],
        ])('refuses loudly with zero writes when stored sorceryPoints is %s — NaN would sail past `< sp` into the deduction', async (_label, sp) => {
            getRuntimeValue.mockReturnValue(sp);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const action = makeAction();

                const result = await handleApply(action, makePlayerStats(), campaignName, 2, targetName);

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Bastion of Law',
                        description: 'Bastion of Law: Not enough Sorcery Points.',
                        automation: action.automation,
                    },
                });
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[bastionOfLaw] Refusing Sorcery Point spend — stored sorceryPoints is not a finite number:',
                    playerName,
                );
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('finite coercion faces are untouched: a numeric-string sorceryPoints bucket still deducts', async () => {
            // The guard checks FINITENESS, not typeof — '4' coerces finite and deducts.
            getRuntimeValue.mockReturnValue('4');

            const result = await handleApply(makeAction(), makePlayerStats(), campaignName, 2, targetName);

            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'sorceryPoints', 2, campaignName);
            expect(result.payload.description).not.toContain('Not enough');
        });

        it('deducts SP, creates the ward on the target, and returns the ward-info popup', async () => {
            const result = await handleApply(makeAction(), makePlayerStats(), campaignName, 3, targetName);

            // SP deducted from the sorcerer's pool
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'sorceryPoints', 2, campaignName);
            // Ward state lives on the TARGET
            expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'bastionOfLawActive', true, campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith(
                targetName,
                'bastionOfLawWardDice',
                ['1d8', '1d8', '1d8'],
                campaignName
            );
            expect(setRuntimeValue).toHaveBeenCalledWith(
                targetName,
                'bastionOfLawWardSource',
                playerName,
                campaignName
            );
            expect(setRuntimeValue).toHaveBeenCalledWith(
                targetName,
                'bastionOfLawWardUsed',
                0,
                campaignName
            );
            expect(setRuntimeValue).toHaveBeenCalledWith(
                targetName,
                'bastionOfLawLastAttackDamage',
                0,
                campaignName
            );
            // Sorcerer-side tracking key (used for long-rest cleanup)
            expect(setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                'bastionOfLawWardTarget',
                targetName,
                campaignName
            );
            // Confirmation popup
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Bastion of Law');
            expect(result.payload.description).toContain('Ward has 3d8');
            expect(result.payload.description).toContain(targetName);
            expect(result.payload.automationType).toBe('bastion_of_law');
            expect(result.payload.automation).toEqual(makeAction().automation);
        });

        it('clamps SP to minSP when below minimum', async () => {
            await handleApply(makeAction(), makePlayerStats(), campaignName, 0, targetName);

            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'sorceryPoints', 4, campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith(
                targetName,
                'bastionOfLawWardDice',
                ['1d8'],
                campaignName
            );
        });

        it('clamps SP to maxSP when above maximum', async () => {
            getRuntimeValue.mockReturnValue(10);

            await handleApply(makeAction(), makePlayerStats(), campaignName, 10, targetName);

            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'sorceryPoints', 5, campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith(
                targetName,
                'bastionOfLawWardDice',
                ['1d8', '1d8', '1d8', '1d8', '1d8'],
                campaignName
            );
        });

        it('ignores a phantom resources.sorceryPoints.max with the runtime pool unset — the honest "have 0" refusal stands (S269 falsifier)', async () => {
            // S269 Class E: the handleApply `playerStats.resources?.sorceryPoints?.max
            // || 0` derivation was DEAD (the field is never assigned in src) and
            // is REMOVED. S276 census convergence: the absent-bucket fallback
            // now rides the FLEET canon (getClassFeatures sheet max), but this
            // fixture is a classless sheet — the book grants it NO pool
            // (maxSorceryPoints derives 0) — so the absent bucket still refuses
            // "have 0". Falsifier: a phantom sheet max of 10 (which a re-added
            // dead playerStats.resources read would have spent from — 10−3=7)
            // must NOT fabricate currency; the refusal stands with zero writes.
            getRuntimeValue.mockReturnValue(null);
            const playerStats = makePlayerStats({ resources: { sorceryPoints: { max: 10 } } });

            const result = await handleApply(makeAction(), playerStats, campaignName, 3, targetName);

            expect(result.payload.description).toContain('Need 3, have 0');
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it('refuses honestly with zero writes when the SP pool is absent and the sheet grants no pool — the book-grants-no-pool face', async () => {
            // S276 census convergence: the absent bucket falls back to the
            // FLEET canon's sheet max (getClassFeatures.maxSorceryPoints — the
            // book-granted pool expression), NOT a literal 0 floor. This
            // fixture is a classless sheet: the book grants it NO pool
            // (maxSorceryPoints derives 0), so the absent bucket honestly
            // refuses "have 0". A SORCERER sheet's absent bucket spends from
            // the full pool instead — pinned by the unseeded-fresh test below.
            // The S269 constraint still holds: the fallback never threads
            // undefined into the corrupt-bucket NaN gate.
            getRuntimeValue.mockReturnValue(null);

            const result = await handleApply(makeAction(), makePlayerStats(), campaignName, 2, targetName);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('Not enough Sorcery Points');
            expect(result.payload.description).toContain('Need 2, have 0');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // S256: the no-pool face is the same resource_cost_unavailable
            // exhaustion row.
            expect(addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'automation',
                automationType: 'bastion_of_law_refused',
                reason: 'resource_cost_unavailable',
                characterName: playerName,
                abilityName: 'Bastion of Law',
                description: 'Bastion of Law refused: bastion of Law: Not enough Sorcery Points. Need 2, have 0. Nothing spent.',
                timestamp: expect.any(Number),
            });
        });

        it('spends from the full book pool when the bucket is absent on a sorcerer sheet — the unseeded-fresh face (S276 census)', async () => {
            // S276 census convergence: an absent bucket is a LEGITIMATE healthy
            // state — a mid-session wizard add never rides the tracked-resource
            // seed lane (App.jsx useRuntimeSeedAndRebake's seededCampaignRef
            // guard), and a Long Rest nulls the gated sorceryPoints key for its
            // owner (restRules-longRest.js buildLongRestCharData) — so the
            // fleet canon's sheet-max fallback IS the book refill. The 2024
            // Clockwork Sorcerer lv6 grant (disk class_levels sorcery_points:
            // 6) is the pool the fresh/rested character spends from: 6 − 3 = 3.
            getClassFeatures.mockReturnValue({ maxSorceryPoints: 6 });
            getRuntimeValue.mockReturnValue(null);

            const result = await handleApply(makeAction(), makePlayerStats(), campaignName, 3, targetName);

            // SP deducted from the FULL book pool (the bucket materializes at
            // the post-spend value — the spend persists)
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'sorceryPoints', 3, campaignName);
            // Ward created on the target with 3d8
            expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'bastionOfLawWardDice', ['1d8', '1d8', '1d8'], campaignName);
            expect(result.payload.description).toContain('Ward has 3d8');
            // The ability_use log row rides the spend (no refusal row)
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'ability_use',
                description: expect.stringContaining('spending 3 Sorcery Points'),
            }));
        });

        it('never fabricates currency from the sheet max on a stored-0 face — the fallback is absence-only (S276 census)', async () => {
            // The stored-0 face is a LEGITIMATE spent-pool state (every writer
            // clamps to >= 0): a sorcerer sheet with 0 stored must refuse
            // "have 0", NOT fall back to the 6-point sheet max — that would
            // fabricate currency and pass affordability.
            getClassFeatures.mockReturnValue({ maxSorceryPoints: 6 });
            getRuntimeValue.mockReturnValue(0);

            const result = await handleApply(makeAction(), makePlayerStats(), campaignName, 1, targetName);

            expect(result.payload.description).toContain('Need 1, have 0');
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it('logs ability use on apply', async () => {
            await handleApply(makeAction(), makePlayerStats(), campaignName, 3, targetName);

            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'ability_use',
                characterName: playerName,
                abilityName: 'Bastion of Law',
                description: expect.stringContaining('spending 3 Sorcery Points'),
            }));
        });
    });

    describe('handleSpendDice', () => {
        it.each([
            { label: 'no last attack is recorded', lastAttack: null },
            { label: 'the last attack targeted another creature', lastAttack: makeLastAttack({ targetName: targetName }) },
        ])('refuses to spend dice when $label', async ({ lastAttack }) => {
            mockRuntime({ lastAttack });

            const result = await handleSpendDice(makeAction({ numDice: 1 }), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('did not target you');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // S253 (Class D refusal-row family): the compound gate (missing
            // record / wrong target) shares the one refusal face → the same
            // W13=A row on both faces; nothing spent in this call (the ward
            // writes/heal are downstream of the gate).
            expect(addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'automation',
                automationType: 'bastion_of_law_refused',
                reason: 'not_target_of_last_attack',
                characterName: playerName,
                abilityName: 'Bastion of Law',
                description: 'Bastion of Law refused: bastion of Law: The last attack did not target you. Nothing spent.',
                timestamp: expect.any(Number),
            });
        });

        it.each([
            { label: 'inactive', ward: { bastionOfLawActive: false, bastionOfLawWardDice: [] } },
            { label: 'active but out of dice', ward: { bastionOfLawActive: true, bastionOfLawWardDice: [] } },
        ])('refuses to spend dice when the ward is $label', async ({ ward }) => {
            mockRuntime({ ...ward });

            const result = await handleSpendDice(makeAction({ numDice: 1 }), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('No ward active');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // S256: 'ward_not_active' MINTED (the X_not_active naming twin —
            // tempTeleportHandler.js:112 illusion_not_active); the compound gate
            // (inactive / dice exhausted) shares the one refusal face → the same
            // exact row on both faces; nothing spent in this call.
            expect(addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'automation',
                automationType: 'bastion_of_law_refused',
                reason: 'ward_not_active',
                characterName: playerName,
                abilityName: 'Bastion of Law',
                description: 'Bastion of Law refused: bastion of Law: No ward active. Nothing spent.',
                timestamp: expect.any(Number),
            });
        });

        it('returns modal when no dice count specified and initializes tracking', async () => {
            mockRuntime({
                bastionOfLawActive: true,
                bastionOfLawWardDice: ['1d8', '1d8', '1d8'],
            });

            const result = await handleSpendDice(makeAction(), makePlayerStats(), campaignName, undefined);

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('bastionOfLawSpend');
            expect(result.payload.featureName).toBe('Bastion of Law');
            expect(setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                'bastionOfLawLastAttackDamage',
                50,
                campaignName
            );
            expect(setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                'bastionOfLawWardUsed',
                0,
                campaignName
            );
        });

        it('rolls dice and returns reduction with remaining count', async () => {
            mockRuntime({
                bastionOfLawActive: true,
                bastionOfLawWardDice: ['1d8', '1d8', '1d8'],
                bastionOfLawLastAttackDamage: 50,
                bastionOfLawWardUsed: 0,
            });
            rollExpression.mockReturnValue({ total: 12 });

            const result = await handleSpendDice(makeAction({ numDice: 2 }), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.damageReduction).toBe(12);
            expect(result.remainingDice).toBe(1);
            expect(result.actualHeal).toBe(12);
            expect(setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                'bastionOfLawWardDice',
                ['1d8'],
                campaignName
            );
        });

        it('tracks ward usage across multiple spends', async () => {
            mockRuntime({
                bastionOfLawActive: true,
                bastionOfLawWardDice: ['1d8', '1d8', '1d8'],
                bastionOfLawLastAttackDamage: 50,
                bastionOfLawWardUsed: 0,
            });
            rollExpression.mockReturnValue({ total: 10 });

            await handleSpendDice(makeAction({ numDice: 1 }), makePlayerStats(), campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'bastionOfLawWardUsed', 10, campaignName);

            vi.clearAllMocks();
            mockRuntime({
                bastionOfLawActive: true,
                bastionOfLawWardDice: ['1d8', '1d8'],
                bastionOfLawLastAttackDamage: 50,
                bastionOfLawWardUsed: 10,
            });
            rollExpression.mockReturnValue({ total: 8 });

            await handleSpendDice(makeAction({ numDice: 1 }), makePlayerStats(), campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'bastionOfLawWardUsed', 18, campaignName);
        });

        it('clamps healing to remaining unwarded damage', async () => {
            mockRuntime({
                lastAttack: makeLastAttack({ actualDamage: 15 }),
                bastionOfLawActive: true,
                bastionOfLawWardDice: ['1d8', '1d8', '1d8'],
                bastionOfLawLastAttackDamage: 15,
                bastionOfLawWardUsed: 10,
            });
            rollExpression.mockReturnValue({ total: 10 });

            const result = await handleSpendDice(makeAction({ numDice: 1 }), makePlayerStats(), campaignName);

            expect(result.damageReduction).toBe(10);
            expect(result.actualHeal).toBe(5);
        });

        it.each([
            { label: 'below max HP', currentHitPoints: 30, expectedNewHp: 40, expectedActualHeal: 10 },
            { label: 'capped at max HP', currentHitPoints: 45, expectedNewHp: 50, expectedActualHeal: 5 },
        ])('heals the ward target $label', async ({ currentHitPoints, expectedNewHp, expectedActualHeal }) => {
            mockRuntime({
                bastionOfLawActive: true,
                bastionOfLawWardDice: ['1d8'],
                bastionOfLawLastAttackDamage: 50,
                bastionOfLawWardUsed: 0,
                currentHitPoints,
                hitPoints: 50,
            });
            rollExpression.mockReturnValue({ total: 10 });

            const result = await handleSpendDice(makeAction({ numDice: 1 }), makePlayerStats(), campaignName);

            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'currentHitPoints', expectedNewHp, campaignName);
            expect(result.actualHeal).toBe(expectedActualHeal);
        });

        // Ruling 2026-12-19 [1] (rank 84) pins — the falsy-derived-max face:
        // runtime `hitPoints` bucket absent AND playerStats.hitPoints absent
        // (a MALFORMED sheet — the bucket mirrors the sheet, CharSheet.jsx:435,
        // so a valid sheet can never land here) ⇒ the maxHp derivation lands 0
        // ⇒ the UNCLAMPED branch heals with no upper clamp — the fleet
        // chokepoint's canonical answer to an unknown max (clampHpLadder,
        // hpModifier.js:71-80). The first case is the b2879e042 face: the
        // pre-fix unconditional Math.min(0, x) zeroed (here: silently kept)
        // the character at 0 — it stays dead.
        it.each([
            { label: 'from zero HP — the b2879e042 zeroing face stays dead', currentHitPoints: 0, expectedNewHp: 10 },
            { label: 'with no upper clamp', currentHitPoints: 45, expectedNewHp: 55 },
        ])('heals UNCLAMPED on the falsy-derived-max face ($label)', async ({ currentHitPoints, expectedNewHp }) => {
            mockRuntime({
                bastionOfLawActive: true,
                bastionOfLawWardDice: ['1d8'],
                bastionOfLawLastAttackDamage: 50,
                bastionOfLawWardUsed: 0,
                currentHitPoints,
            });
            rollExpression.mockReturnValue({ total: 10 });

            const result = await handleSpendDice(makeAction({ numDice: 1 }), makePlayerStats(), campaignName);

            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'currentHitPoints', expectedNewHp, campaignName);
            expect(result.actualHeal).toBe(10);
        });

        it('spends the dice and writes the pool BEFORE healing on the falsy-max face — the rejected-option-(b) ordering stays', async () => {
            // Ruling 2026-12-19 [1]: the roll + pool write precede the heal;
            // gating the reaction on sheet shape (family-canon refusal) was
            // REJECTED — it would require reordering this sequence and would
            // block a rules-legal reaction over an unrelated sheet defect.
            mockRuntime({
                bastionOfLawActive: true,
                bastionOfLawWardDice: ['1d8', '1d8'],
                bastionOfLawLastAttackDamage: 50,
                bastionOfLawWardUsed: 0,
                currentHitPoints: 45,
            });
            rollExpression.mockReturnValue({ total: 10 });

            await handleSpendDice(makeAction({ numDice: 1 }), makePlayerStats(), campaignName);

            expect(rollExpression).toHaveBeenCalledWith('1d8');
            const calls = setRuntimeValue.mock.calls;
            const poolIdx = calls.findIndex(c => c[1] === 'bastionOfLawWardDice');
            const hpIdx = calls.findIndex(c => c[1] === 'currentHitPoints');
            expect(poolIdx).toBeGreaterThanOrEqual(0);
            expect(hpIdx).toBeGreaterThan(poolIdx);
        });

        it('the damage-taken cap binds regardless of max, then the valid-sheet max trims the write', async () => {
            // Ruling 2026-12-19 [1]: the rules-true cap is DAMAGE TAKEN —
            // min(roll 10, remaining 5) = 5 holds no matter what max says;
            // the max-HP clamp is the heal-back-up artifact that trims the
            // write afterward (48+5 → 50), and wardUsed accumulates the
            // damage-capped amount (10+5), not the trimmed heal.
            mockRuntime({
                bastionOfLawActive: true,
                bastionOfLawWardDice: ['1d8'],
                bastionOfLawLastAttackDamage: 15,
                bastionOfLawWardUsed: 10,
                currentHitPoints: 48,
                hitPoints: 50,
            });
            rollExpression.mockReturnValue({ total: 10 });

            const result = await handleSpendDice(makeAction({ numDice: 1 }), makePlayerStats(), campaignName);

            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'currentHitPoints', 50, campaignName);
            expect(result.actualHeal).toBe(2);
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'bastionOfLawWardUsed', 15, campaignName);
        });

        it('clamps numDice to the pool, empties it, and deactivates the ward', async () => {
            mockRuntime({
                bastionOfLawActive: true,
                bastionOfLawWardDice: ['1d8', '1d8'],
                bastionOfLawLastAttackDamage: 50,
                bastionOfLawWardUsed: 0,
                bastionOfLawWardTarget: targetName,
            });
            rollExpression.mockReturnValue({ total: 9 });

            const result = await handleSpendDice(makeAction({ numDice: 5 }), makePlayerStats(), campaignName);

            // numDice 5 clamped to the 2 dice available: pool joined, rolled, emptied
            expect(rollExpression).toHaveBeenCalledWith('1d8+1d8');
            expect(setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                'bastionOfLawWardDice',
                [],
                campaignName
            );
            expect(result.remainingDice).toBe(0);

            // Last dice spent → full deactivation cleanup on sorcerer + target keys
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'bastionOfLawActive', false, campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'bastionOfLawWardSource', null, campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'bastionOfLawWardUsed', null, campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'bastionOfLawLastAttackDamage', null, campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'bastionOfLawWardTarget', null, campaignName);
        });

        it('handles pre-rolled result', async () => {
            mockRuntime({
                bastionOfLawActive: true,
                bastionOfLawWardDice: ['1d8', '1d8', '1d8'],
                bastionOfLawLastAttackDamage: 50,
                bastionOfLawWardUsed: 0,
            });

            const preRoll = { total: 99 };
            const action = { ...makeAction({ numDice: 2 }), preRollResult: preRoll };

            const result = await handleSpendDice(action, makePlayerStats(), campaignName);

            expect(result.damageReduction).toBe(99);
            expect(rollExpression).not.toHaveBeenCalled();
        });

        it('logs ability use on spend', async () => {
            mockRuntime({
                bastionOfLawActive: true,
                bastionOfLawWardDice: ['1d8', '1d8'],
                bastionOfLawLastAttackDamage: 50,
                bastionOfLawWardUsed: 0,
            });
            rollExpression.mockReturnValue({ total: 6 });

            await handleSpendDice(makeAction({ numDice: 1 }), makePlayerStats(), campaignName);

            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'ability_use',
                characterName: playerName,
                abilityName: 'Bastion of Law',
                description: expect.stringContaining('spent 1d8'),
            }));
        });
    });
});