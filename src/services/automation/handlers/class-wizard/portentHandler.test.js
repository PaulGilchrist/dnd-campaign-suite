// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Portent (Divination Wizard) automation handler. Deterministic pure-behaviour suite:
// guard clauses, portentDiceChoice modal payload contract, and applyPortentChoice
// outcome math / pool / log behavior (consumed by CharSpecialActions.jsx).
import { handle, applyPortentChoice } from './portentHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { rollExpression } from '../../../../services/dice/diceRoller.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { findMostRecentRollAcrossCreatures } from '../../common/damageRollback.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findMostRecentRollAcrossCreatures: vi.fn(),
}));

vi.mock('../../common/infoPopup.js', () => ({
    infoPopup: vi.fn().mockImplementation((name, description, automation) => ({
        type: 'popup',
        payload: {
            type: 'automation_info',
            name,
            description,
            automation,
        },
    })),
}));

const mockPlayerStats = {
    name: 'TestWizard',
    level: 3,
    class: { class_levels: [{ level: 3 }] },
};

const mockAction = {
    name: 'Portent',
    automation: { type: 'portent', effect: 'portent', casting_time: 'passive' },
};

const mockCampaignName = 'test-campaign';

function makeTimestamp() {
    return Date.now() - 1000;
}

function setupMocks() {
    vi.clearAllMocks();
    getRuntimeValue.mockImplementation((_name, _key, _campaign) => undefined);
    setRuntimeValue.mockReturnValue(undefined);
    rollExpression.mockReturnValue(null);
    addEntry.mockResolvedValue(undefined);
    getCombatContext.mockResolvedValue(null);
    // fixpass#630: async contract — the engine is async (applyDamage.js:1286);
    // a sync mock hides the un-awaited shape (the census class).
    applyDamageToTarget.mockResolvedValue(null);
    findMostRecentRollAcrossCreatures.mockResolvedValue(null);
}

function mockLastAttack(eventData) {
    findMostRecentRollAcrossCreatures.mockResolvedValue(eventData ? {
        creatureName: eventData.attackerName || eventData.targetName || null,
        eventType: eventData.rollType === 'check' || eventData.rollType === 'skill' ? 'ability' : eventData.rollType === 'save' ? 'save' : 'attack',
        eventData,
        isStale: false,
    } : null);
}

function mockPortentDice(dice) {
    getRuntimeValue.mockImplementation((_name, key, _campaign) => {
        if (key === 'portentDice') return dice;
        if (key === 'portentUsedThisTurn') return false;
        return undefined;
    });
}

describe('Portent Handler', () => {
    beforeEach(setupMocks);

    describe('handle - guard clauses', () => {
        it.each([
            ['no stored dice', undefined],
            ['unparseable stored dice', '{broken'],
        ])('returns popup when %s', async (_label, storedDice) => {
            getRuntimeValue.mockImplementation((_name, key) => (key === 'portentDice' ? storedDice : undefined));
            const result = await handle(mockAction, mockPlayerStats, mockCampaignName);
            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No foretelling rolls remaining');
        });

        it('returns popup when already used this turn', async () => {
            getRuntimeValue.mockImplementation((_name, key, _campaign) => {
                if (key === 'portentDice') return '[15, 8]';
                if (key === 'portentUsedThisTurn') return true;
                return undefined;
            });
            const result = await handle(mockAction, mockPlayerStats, mockCampaignName);
            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('once per turn');
        });

        it('returns popup when no recent roll event', async () => {
            mockPortentDice('[15, 8]');
            findMostRecentRollAcrossCreatures.mockResolvedValue(null);
            const result = await handle(mockAction, mockPlayerStats, mockCampaignName);
            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No recent D20 test found');
        });
    });

    describe('handle - modal with event data', () => {
        it('returns modal with most recent attack event', async () => {
            mockPortentDice('[15, 8]');
            mockLastAttack({
                rollType: 'attack',
                attackerName: 'TestWizard',
                d20: 2,
                bonus: 6,
                targetName: 'Goblin',
                targetAc: 17,
                hit: false,
                damageFormula: '1d8+3',
                damageType: 'Slashing',
                primaryDamage: 0,
                rawDamage: 0,
                timestamp: makeTimestamp(),
            });

            const result = await handle(mockAction, mockPlayerStats, mockCampaignName);
            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('portentDiceChoice');
            expect(result.payload.targetName).toBe('TestWizard');
            expect(result.payload.eventType).toBe('attack');
            expect(result.payload.context.damageFormula).toBe('1d8+3');
            expect(result.payload.context.damageType).toBe('Slashing');
            expect(result.payload.context.oldHit).toBe(false);
            expect(result.payload.diceOptions).toEqual([15, 8]);
        });

        it('returns modal with most recent ability check event', async () => {
            mockPortentDice('[15, 8]');
            mockLastAttack({
                rollType: 'check',
                attackerName: 'RogueGal',
                d20: 4,
                bonus: 5,
                checkName: 'Stealth',
                timestamp: makeTimestamp(),
            });

            const result = await handle(mockAction, mockPlayerStats, mockCampaignName);
            expect(result.type).toBe('modal');
            expect(result.payload.targetName).toBe('RogueGal');
            expect(result.payload.eventType).toBe('ability');
            expect(result.payload.diceOptions).toEqual([15, 8]);
        });

        // fixpass#655 FACE 2: the save lane stamps an authored numeric saveDc: 0
        // (saveProcessing.js rides it raw) — the portent context transport must
        // ride it too; the old `|| null` re-collapsed it. MUTANT NOTE: reverting
        // findMostRecentEvent's saveDc leg to `|| null` reddens the saveDc: 0
        // row (null) — the DC-0 save flip then claimed no outcome note downstream.
        it.each([[14], [0]])('rides the authored saveDc (%s) into the portent modal context', async (saveDc) => {
            mockPortentDice('[15, 8]');
            mockLastAttack({
                rollType: 'save',
                attackerName: 'Wizard',
                d20: 10,
                bonus: 2,
                saveType: 'wisdom',
                saveResult: 'failure',
                saveDc,
                timestamp: makeTimestamp(),
            });

            const result = await handle(mockAction, mockPlayerStats, mockCampaignName);

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('portentDiceChoice');
            expect(result.payload.targetName).toBe('Wizard');
            expect(result.payload.eventType).toBe('save');
            expect(result.payload.context.saveDc).toBe(saveDc);
            expect(result.payload.context.oldSuccess).toBe(false);
        });

        it('sorts dice options in descending order', async () => {
            mockPortentDice('[8, 15, 3]');
            mockLastAttack({
                rollType: 'attack',
                attackerName: 'TestWizard',
                d20: 1,
                bonus: 0,
                targetAc: 15,
                hit: false,
                timestamp: makeTimestamp(),
            });

            const result = await handle(mockAction, mockPlayerStats, mockCampaignName);
            expect(result.payload.diceOptions).toEqual([15, 8, 3]);
        });
    });

    describe('applyPortentChoice - attack roll', () => {
        function baseAttackEvent() {
            return {
                d20: 2,
                bonus: 6,
                targetName: 'Goblin',
                targetAc: 17,
                hit: false,
                timestamp: makeTimestamp(),
            };
        }

        function baseContext() {
            return {
                type: 'attack',
                attackName: 'Longsword',
                damageFormula: '1d8+3',
                damageType: 'Slashing',
                targetName: 'Goblin',
                oldTotal: 8,
                oldHit: false,
            };
        }

        function missToHitArgs(eventData, context) {
            return {
                action: mockAction,
                playerStats: mockPlayerStats,
                campaignName: mockCampaignName,
                targetName: 'TestWizard',
                eventType: 'attack',
                eventData,
                context,
                chosenDie: 15,
            };
        }

        function hitToMissArgs(eventData, context) {
            return {
                action: mockAction,
                playerStats: mockPlayerStats,
                campaignName: mockCampaignName,
                targetName: 'TestWizard',
                eventType: 'attack',
                eventData,
                context,
                chosenDie: 8,
            };
        }

        it('triggers damage when miss becomes a hit', async () => {
            mockPortentDice('[15, 8]');
            rollExpression.mockReturnValue({ total: 8, rolls: [5, 3], modifier: 0 });
            applyDamageToTarget.mockResolvedValue({ applied: true });

            await applyPortentChoice(missToHitArgs(baseAttackEvent(), baseContext()));

            expect(rollExpression).toHaveBeenCalledWith('1d8+3');
            expect(applyDamageToTarget).toHaveBeenCalled();
            // #1147 (S82) byte-identity control: the TYPED face rides the real
            // type byte-identically and gets ZERO record-restoration calls.
            expect(applyDamageToTarget).toHaveBeenCalledWith(null, 'Goblin', 8, ['Slashing'], expect.anything());
            expect(setRuntimeValue).not.toHaveBeenCalledWith('campaign', 'lastAttack', expect.objectContaining({ damageTypes: [] }), expect.anything());
        });

        // fixpass#1147 (S82 — the #1142 face [a] outcome-faithful #661 shape,
        // Class C twin): the `[context?.damageType || 'unknown']` fabrication
        // is RETIRED — a TYPELESS context (the portent carry stamps
        // `damageType: lastAttack?.damageType || null`, portentHandler.js:71)
        // rides as the bare [null] apply array (the engine skips absent
        // entries — applyDamage.js:66 — full damage, mechanically identical
        // to 'unknown'; NEVER [] — the engine THROWS, applyDamage.js:82) and
        // the record stamp is restored to honest [] (the #661 overwrite —
        // never [null]).
        it('rides a typeless damageType as honest absence and restores the [] record (#1147)', async () => {
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            getRuntimeValue.mockImplementation((_name, key) => {
                if (key === 'portentDice') return '[15, 8]';
                if (key === 'portentUsedThisTurn') return false;
                if (key === 'lastAttack') return { rollType: 'attack', targetName: 'Goblin', damageTypes: [null] };
                return undefined;
            });
            rollExpression.mockReturnValue({ total: 8, rolls: [5, 3], modifier: 0 });
            applyDamageToTarget.mockResolvedValue({ applied: true });

            await applyPortentChoice(missToHitArgs(baseAttackEvent(), { ...baseContext(), damageType: null }));

            expect(applyDamageToTarget).toHaveBeenCalledWith(null, 'Goblin', 8, [null], expect.anything());
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack', expect.objectContaining({ damageTypes: [] }), mockCampaignName);
            // The damage claim is UNCHANGED — mechanically identical to the
            // fabricated-'unknown' era (full damage lands).
            const logEntry = addEntry.mock.calls.map(c => c[1]).find(e => e.abilityName === 'Portent');
            expect(logEntry.description).toContain('Damage rolled: 8.');
            expect(consoleErrorSpy).not.toHaveBeenCalled();
            consoleErrorSpy.mockRestore();
        });

        // fixpass#630 (census :1163 regression): the awaited engine result gates the
        // damage claim. Under the un-awaited shape the gate saw a truthy Promise and
        // claimed damage even on refusal — this refusal leg is the mutant
        // discriminator (no-await ⇒ "Damage rolled" present ⇒ fail). The
        // applied-face claim is pinned exactly by the shared-behavior log test below.
        it('drops the damage claim from the log when the application is refused (null)', async () => {
            mockPortentDice('[15, 8]');
            rollExpression.mockReturnValue({ total: 8, rolls: [5, 3], modifier: 0 });
            applyDamageToTarget.mockResolvedValue(null);

            await applyPortentChoice(missToHitArgs(baseAttackEvent(), baseContext()));

            expect(applyDamageToTarget).toHaveBeenCalled();
            const logEntry = addEntry.mock.calls.map(c => c[1]).find(e => e.abilityName === 'Portent');
            expect(logEntry.description).not.toContain('Damage rolled');
        });

        it.each([
            ['null result', null],
            ['zero total', { total: 0, rolls: [1], modifier: 0 }],
        ])('does not trigger damage when rollExpression returns a %s', async (_label, dmgResult) => {
            mockPortentDice('[15, 8]');
            rollExpression.mockReturnValue(dmgResult);

            await applyPortentChoice(missToHitArgs(baseAttackEvent(), baseContext()));

            expect(rollExpression).toHaveBeenCalledWith('1d8+3');
            expect(applyDamageToTarget).not.toHaveBeenCalled();
        });

        it('handles applyDamageToTarget throwing without crashing and claims no damage', async () => {
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            mockPortentDice('[15, 8]');
            rollExpression.mockReturnValue({ total: 8, rolls: [5, 3], modifier: 0 });
            applyDamageToTarget.mockImplementation(() => { throw new Error('damage failed'); });

            await expect(applyPortentChoice(missToHitArgs(baseAttackEvent(), baseContext())))
                .resolves.toBeDefined();

            // The awaited catch is live (fixpass#630): the failure is logged and
            // the refused apply claims NO damage in the usage log.
            expect(consoleErrorSpy).toHaveBeenCalledWith('[portent] applyDamageToTarget failed:', expect.any(Error));
            const logEntry = addEntry.mock.calls.map(c => c[1]).find(e => e.abilityName === 'Portent');
            expect(logEntry.description).not.toContain('Damage rolled');
            consoleErrorSpy.mockRestore();
        });

        // fixpass#655 FACE 1 FLIP: the undo heals the APPLIED damage, never the
        // pre-application raw total — the fixture is the resistance face (raw 12
        // → applied 6 after halving; storeDamageLastAttack stamps rawDamage +
        // primaryDamage + actualDamage together, handlePlainDamage.js:566-580).
        // MUTANT NOTE: reverting undoHitDamage to `primaryDamage || rawDamage || 0`
        // prints "Undid 12 damage." — the description pin below reddens (the HP
        // write caps at 20 either way; the claim sentence is the discriminator).
        it('reports hit becomes miss and rolls back the APPLIED damage, capped at maxHitPoints', async () => {
            getRuntimeValue.mockImplementation((_name, key, _campaign) => {
                if (key === 'portentDice') return '[15, 8]';
                if (key === 'currentHitPoints') return 18;
                if (key === 'maxHitPoints') return 20;
                return undefined;
            });

            const eventData = {
                ...baseAttackEvent(),
                d20: 16,
                hit: true,
                attackerName: 'TestWizard',
                primaryDamage: 12,
                rawDamage: 12,
                actualDamage: 6,
            };

            const result = await applyPortentChoice(hitToMissArgs(eventData, {
                ...baseContext(),
                oldTotal: 22,
                oldHit: true,
            }));

            expect(result.payload.description).toBe(
                'Target: TestWizard<br/>Attack vs Goblin: Original d20(16) + 6 = 22 → Portent d20(8) + 6 = <strong>14</strong><br/><i>The attack now misses! Undid 6 damage.</i>'
            );
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'Goblin',
                'currentHitPoints',
                20,
                mockCampaignName
            );
        });

        // fixpass#655 FACE 1 FLIP: same applied-value contract, uncapped face.
        // The HP write is byte-identical to the pre-fix pin (18 + 5 = 23) — the
        // fixture carries the resistance split (raw 12, applied 5) so the mutant
        // reader (18 + 12 = 30) reddens the write pin.
        it('heals uncapped when maxHitPoints is null', async () => {
            getRuntimeValue.mockImplementation((_name, key, _campaign) => {
                if (key === 'portentDice') return '[15, 8]';
                if (key === 'currentHitPoints') return 18;
                if (key === 'maxHitPoints') return null;
                return undefined;
            });

            const eventData = {
                ...baseAttackEvent(),
                d20: 16,
                hit: true,
                attackerName: 'TestWizard',
                primaryDamage: 12,
                rawDamage: 12,
                actualDamage: 5,
            };

            const result = await applyPortentChoice(hitToMissArgs(eventData, {
                ...baseContext(),
                oldTotal: 22,
                oldHit: true,
            }));

            expect(result.payload.description).toContain('Undid 5 damage.');
            // 18 + 5 = 23 (99999 sentinel cap not binding)
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'Goblin',
                'currentHitPoints',
                23,
                mockCampaignName
            );
        });

        // fixpass#655 FACE 1 regression (the #628/#637 family face): a refused or
        // immunity-floor hit stamps rawDamage > 0 with actualDamage 0 — the engine
        // never applied the damage, so the portent undo must heal NOTHING (the old
        // ||-reader fabricated a heal + a false "Undid N damage" claim). Row 2 is
        // the CONTRACT guard: behavior-identical under the old reader (no mutation
        // can discriminate) — it pins the `?? 0` honest-absent leg against a
        // future raw-fallback regression (#619's mutant-note convention).
        it.each([
            ['engine-resolved 0 (refusal/immunity floor)', { primaryDamage: 12, rawDamage: 12, actualDamage: 0 }],
            ['damage fields never stamped', {}],
        ])('does not undo damage that was never applied — %s', async (_label, damageFields) => {
            getRuntimeValue.mockImplementation((_name, key, _campaign) => {
                if (key === 'portentDice') return '[15, 8]';
                if (key === 'currentHitPoints') return 18;
                if (key === 'maxHitPoints') return 20;
                return undefined;
            });

            const eventData = {
                ...baseAttackEvent(),
                d20: 16,
                hit: true,
                attackerName: 'TestWizard',
                ...damageFields,
            };

            const result = await applyPortentChoice(hitToMissArgs(eventData, {
                ...baseContext(),
                oldTotal: 22,
                oldHit: true,
            }));

            expect(result.payload.description).not.toContain('Undid');
            expect(setRuntimeValue).not.toHaveBeenCalledWith(
                'Goblin',
                'currentHitPoints',
                expect.anything(),
                mockCampaignName
            );
        });

        it('handles attack with no targetAc (keeps original hit state)', async () => {
            mockPortentDice('[15, 8]');

            const eventData = {
                d20: 2,
                bonus: 6,
                targetName: 'Goblin',
                hit: false,
                timestamp: makeTimestamp(),
            };
            const context = {
                type: 'attack',
                attackName: 'Longsword',
                damageFormula: null,
                damageType: null,
                targetName: 'Goblin',
                oldTotal: 8,
                oldHit: false,
            };

            const result = await applyPortentChoice(missToHitArgs(eventData, context));

            expect(result.payload.description).toBe(
                'Target: TestWizard<br/>Attack vs Goblin: Original d20(2) + 6 = 8 → Portent d20(15) + 6 = <strong>21</strong>'
            );
        });

        it('updates lastAttack with portent fields', async () => {
            mockPortentDice('[15, 8]');
            const existingLastAttack = {
                rollType: 'attack',
                attackerName: 'TestWizard',
                d20: 2,
                bonus: 6,
                targetName: 'Goblin',
                targetAc: 17,
                hit: false,
                timestamp: makeTimestamp(),
            };
            getRuntimeValue.mockImplementation((_name, key, _campaign) => {
                if (key === 'portentDice') return '[15, 8]';
                if (key === 'lastAttack') return existingLastAttack;
                return undefined;
            });

            await applyPortentChoice(missToHitArgs(baseAttackEvent(), baseContext()));

            expect(setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                'lastAttack',
                expect.objectContaining({
                    d20: 15,
                    hit: true,
                    portentUsed: true,
                    portentOriginalD20: 2,
                }),
                mockCampaignName
            );
        });

        it('does not update lastAttack when existing is null', async () => {
            mockPortentDice('[15, 8]');
            getRuntimeValue.mockImplementation((_name, key, _campaign) => {
                if (key === 'portentDice') return '[15, 8]';
                if (key === 'lastAttack') return null;
                return undefined;
            });

            await applyPortentChoice(missToHitArgs(baseAttackEvent(), baseContext()));

            expect(setRuntimeValue).not.toHaveBeenCalledWith(
                'campaign',
                'lastAttack',
                expect.any(Object),
                mockCampaignName
            );
        });
    });

    describe('applyPortentChoice - save roll', () => {
        function baseSaveEvent() {
            return {
                d20: 3,
                bonus: 4,
                saveType: 'wisdom',
                timestamp: makeTimestamp(),
            };
        }

        function baseSaveContext() {
            return {
                type: 'save',
                saveType: 'WIS',
                saveDc: 14,
                actionName: 'Hold Person',
                targetName: 'TestWizard',
                oldTotal: 7,
                oldSuccess: false,
            };
        }

        function applySave(eventData, context, chosenDie) {
            return applyPortentChoice({
                action: mockAction,
                playerStats: mockPlayerStats,
                campaignName: mockCampaignName,
                targetName: 'TestWizard',
                eventType: 'save',
                eventData,
                context,
                chosenDie,
            });
        }

        // fixpass#655 FACE 2 consumer leg: computeSaveOutcomeNote's == null gate
        // must SEE the authored 0 — a DC-0 save always succeeds, so the failure→
        // success flip must claim the note. The old `|| null` re-collapsed the 0
        // one hop downstream of the transport, leaving it behavior-inert.
        // MUTANT NOTE: reverting the consumer leg to `|| null` reddens the
        // saveDc: 0 row (no outcome note).
        it.each([
            ['failure to success', baseSaveEvent(), baseSaveContext(), 15,
                'Target: TestWizard<br/>WISDOM: Original d20(3) + 4 = 7 → Portent d20(15) + 4 = <strong>19</strong><br/><i>The save now succeeds!</i>'],
            ['success to failure', { ...baseSaveEvent(), d20: 18 }, { ...baseSaveContext(), oldSuccess: true }, 8,
                'Target: TestWizard<br/>WISDOM: Original d20(18) + 4 = 22 → Portent d20(8) + 4 = <strong>12</strong><br/><i>The save now fails!</i>'],
            ['authored saveDc: 0 failure to success', baseSaveEvent(), { ...baseSaveContext(), saveDc: 0 }, 15,
                'Target: TestWizard<br/>WISDOM: Original d20(3) + 4 = 7 → Portent d20(15) + 4 = <strong>19</strong><br/><i>The save now succeeds!</i>'],
        ])('reports the save outcome flip — %s', async (_label, eventData, context, chosenDie, expectedDescription) => {
            mockPortentDice('[15, 8]');

            const result = await applySave(eventData, context, chosenDie);

            expect(result.payload.description).toBe(expectedDescription);
        });

        it.each([
            ['outcome unchanged (still fails)', { ...baseSaveEvent(), d20: 5 }, baseSaveContext(), 8],
            ['outcome unchanged (still succeeds)', { ...baseSaveEvent(), d20: 18 }, { ...baseSaveContext(), oldSuccess: true }, 15],
            ['saveDc null', baseSaveEvent(), { ...baseSaveContext(), saveDc: null }, 15],
            ['context null', baseSaveEvent(), null, 15],
            ['oldSuccess null', baseSaveEvent(), { ...baseSaveContext(), oldSuccess: null }, 15],
        ])('reports no outcome note — %s', async (_label, eventData, context, chosenDie) => {
            mockPortentDice('[15, 8]');

            const result = await applySave(eventData, context, chosenDie);

            expect(result.payload.description).not.toContain('now succeeds');
            expect(result.payload.description).not.toContain('now fails');
        });
    });

    describe('applyPortentChoice - ability check', () => {
        function applyAbility(eventData) {
            return applyPortentChoice({
                action: mockAction,
                playerStats: mockPlayerStats,
                campaignName: mockCampaignName,
                targetName: 'TestWizard',
                eventType: 'ability',
                eventData,
                context: null,
                chosenDie: 15,
            });
        }

        it('labels check by checkName, falling back to Ability check', async () => {
            mockPortentDice('[15, 8]');

            const result = await applyAbility({
                d20: 4,
                bonus: 5,
                checkName: 'Stealth check',
                timestamp: makeTimestamp(),
            });
            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(
                'Target: TestWizard<br/>Stealth check: Original d20(4) + 5 = 9 → Portent d20(15) + 5 = <strong>20</strong>'
            );

            const unlabeled = await applyAbility({
                d20: 4,
                bonus: 5,
                timestamp: makeTimestamp(),
            });
            expect(unlabeled.payload.description).toContain('Ability check');
        });
    });

    describe('applyPortentChoice - shared behavior', () => {
        function baseAttackEvent() {
            return {
                d20: 2,
                bonus: 6,
                targetName: 'Goblin',
                targetAc: 17,
                hit: false,
                timestamp: makeTimestamp(),
            };
        }

        function applyToAttack(chosenDie, context = null) {
            return applyPortentChoice({
                action: mockAction,
                playerStats: mockPlayerStats,
                campaignName: mockCampaignName,
                targetName: 'TestWizard',
                eventType: 'attack',
                eventData: baseAttackEvent(),
                context,
                chosenDie,
            });
        }

        it.each([
            ['removes the chosen die at its index', '[8, 15, 8]', 15, '[8,8]'],
            ['removes the first matching die when duplicates exist', '[15, 15, 8]', 15, '[15,8]'],
            ['falls back to the sorted slice when the chosen die is not in the pool', '[10, 5]', 99, '[5]'],
        ])('die pool: %s', async (_label, pool, chosenDie, expected) => {
            mockPortentDice(pool);
            await applyToAttack(chosenDie);
            expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'portentDice', expected, mockCampaignName);
        });

        it('marks portentUsedThisTurn as true', async () => {
            mockPortentDice('[15, 8]');
            await applyToAttack(15);
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestWizard',
                'portentUsedThisTurn',
                true,
                mockCampaignName
            );
        });

        it('logs the usage entry', async () => {
            mockPortentDice('[15, 8]');

            await applyPortentChoice({
                action: mockAction,
                playerStats: mockPlayerStats,
                campaignName: mockCampaignName,
                targetName: 'TestWizard',
                eventType: 'ability',
                eventData: {
                    d20: 4,
                    bonus: 5,
                    checkName: 'Stealth check',
                    timestamp: makeTimestamp(),
                },
                context: null,
                chosenDie: 15,
            });

            expect(addEntry).toHaveBeenCalledWith(
                mockCampaignName,
                expect.objectContaining({
                    type: 'ability_use',
                    characterName: 'TestWizard',
                    abilityName: 'Portent',
                    description: 'TestWizard used Portent on TestWizard: replaced d20 with 15. Dice remaining: 1.',
                    portentDie: 15,
                    targetName: 'TestWizard',
                    diceRemaining: 1,
                    timestamp: expect.any(Number),
                })
            );
        });

        it('includes damage rolled in log when damage was applied', async () => {
            mockPortentDice('[15, 8]');
            rollExpression.mockReturnValue({ total: 7, rolls: [4, 3], modifier: 0 });
            // fixpass#630 async contract — the engine is async; mock the resolved
            // shape so the awaited gate is exercised honestly.
            applyDamageToTarget.mockResolvedValue({ applied: true });

            await applyPortentChoice({
                action: mockAction,
                playerStats: mockPlayerStats,
                campaignName: mockCampaignName,
                targetName: 'TestWizard',
                eventType: 'attack',
                eventData: baseAttackEvent(),
                context: {
                    type: 'attack',
                    attackName: 'Longsword',
                    damageFormula: '1d8+3',
                    damageType: 'Slashing',
                    targetName: 'Goblin',
                    oldTotal: 8,
                    oldHit: false,
                },
                chosenDie: 15,
            });

            const logEntry = addEntry.mock.calls[0][1];
            expect(logEntry.description).toBe(
                'TestWizard used Portent on TestWizard: replaced d20 with 15. Dice remaining: 1. Damage rolled: 7.'
            );
        });

        it('returns popup with full description and action automation', async () => {
            mockPortentDice('[15, 8]');

            const result = await applyPortentChoice({
                action: mockAction,
                playerStats: mockPlayerStats,
                campaignName: mockCampaignName,
                targetName: 'TestWizard',
                eventType: 'attack',
                eventData: baseAttackEvent(),
                context: {
                    type: 'attack',
                    attackName: 'Longsword',
                    damageFormula: '1d8+3',
                    damageType: 'Slashing',
                    targetName: 'Goblin',
                    oldTotal: 8,
                    oldHit: false,
                },
                chosenDie: 15,
            });

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(
                'Target: TestWizard<br/>Attack vs Goblin: Original d20(2) + 6 = 8 → Portent d20(15) + 6 = <strong>21</strong><br/><i>The attack now hits!</i>'
            );
            expect(result.payload.automation).toEqual(mockAction.automation);
        });
    });
});
