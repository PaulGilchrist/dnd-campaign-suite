// @maintained-by-ai 2026-12-11
// BUG CLA-099 handler lane: activation economy, the 0-uses SP gate/refusal,
// the ONE expiry-clock registration, the retract DELEGATION pin.
// Owner duration law (AGENTS.md restated 2026-11-29): '1_hour' ⇒ FINITE
// hours×600 = 600 rounds at 1 round = 6 s + ladder class until:'rest' (lane C —
// an initiative roll NEVER drains an hour-scale clock); the 2026-10 Infinity
// sentinel and the fabricated-600 parse-failure fallback stay retired
// (unparseable duration throws LOUD, consuming nothing — no-fallbacks law).
// Scope map (NOT re-pinned here): service internals (endDragonWingsBuff
// writes, log copy, isDragonWingsBuff, formatWingsDuration) →
// dragonWingsService.test.js; expiry consumption →
// clearExpirationEffects.dragon-wings-expiry.test.js; LONG_REST_RESOURCES
// re-arm → restRules-constants.cla099-dragon-wings.test.js; exhaustive ladder
// proofs → expirationQueue.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './dragonWingsHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as metamagic from '../../../../hooks/combat/useMetamagic.js';
import * as classFeatures from '../../../character/classFeatures.js';
import * as logService from '../../../ui/logService.js';
import * as expirationQueue from '../../../rules/effects/expirationQueue.js';
import { endDragonWingsBuff } from '../../../rules/features/dragonWingsService.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../hooks/combat/useMetamagic.js', () => ({
    spendSorceryPoints: vi.fn(),
    getCurrentSorceryPoints: vi.fn(),
}));

vi.mock('../../../character/classFeatures.js', () => ({
    getClassFeatures: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/effects/expirationQueue.js', () => ({
    addExpiration: vi.fn(),
    // Mirror of the real universal-ladder classifier + copy (lane C); the
    // exhaustive ladder proofs live in expirationQueue.test.js.
    sweepClassForRounds: (rounds) => {
        if (!Number.isFinite(rounds)) return undefined;
        if (rounds < 10) return undefined;
        if (rounds < 600) return 'combat';
        if (rounds < 14400) return 'rest';
        return 'longRest';
    },
    sweepClassEarlyEndCopy: (until) => {
        if (until === 'combat') return 'a new combat or a rest ends it earlier';
        if (until === 'rest') return 'a rest ends it earlier';
        if (until === 'longRest') return 'a long rest ends it earlier';
        return null;
    },
}));

// Partial mock: retract lane becomes a delegation pin; isDragonWingsBuff,
// formatWingsDuration, and the key constants stay real (service test owns internals).
vi.mock('../../../rules/features/dragonWingsService.js', async (importOriginal) => ({
    ...(await importOriginal()),
    endDragonWingsBuff: vi.fn(() => true),
}));

const campaignName = 'test-campaign';
const playerName = 'Test Character';
const usesKey = 'dragonWingsUses';
const activeKey = 'dragonWingsActive';
const WINGS_BUFF = { name: 'Dragon Wings', effect: 'dragon_wings', duration: '1_hour', flySpeed: 60, hover: true };

function makeAction(overrides = {}) {
    const { automation = {}, ...rest } = overrides;
    return {
        name: 'Dragon Wings',
        automation: {
            type: 'dragon_wings',
            action: 'bonus_action',
            duration: '1_hour',
            flySpeed: 60,
            hover: true,
            uses: 1,
            recharge: 'long_rest',
            resourceCost: 'sorcery_points',
            restoreCost: 3,
            ...automation,
        },
        ...rest,
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        level: 20,
        class: { name: 'Sorcerer' },
        ...overrides,
    };
}

function mockRuntimeGet(mapping) {
    runtimeState.getRuntimeValue.mockImplementation((_name, storedKey) => mapping[storedKey] ?? null);
}

describe('CLA-099 dragonWingsHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        runtimeState.getRuntimeValue.mockReturnValue(null);
        runtimeState.setRuntimeValue.mockResolvedValue(undefined);
        classFeatures.getClassFeatures.mockReturnValue({ maxSorceryPoints: 20 });
        metamagic.getCurrentSorceryPoints.mockReturnValue(20);
    });

    describe('activation', () => {
        it('fresh activation: consumes the use, stamps active + full buff composition, arms the ONE finite owner-law clock (1_hour ⇒ 600 rounds, until:"rest") and logs — without touching SP', async () => {
            mockRuntimeGet({ activeBuffs: [] });

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            // Economy: a fresh (key-absent) store starts at usesMax — no SP restore.
            expect(metamagic.spendSorceryPoints).not.toHaveBeenCalled();
            // Writes: use consumed, active flag, full buff composition.
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(playerName, usesKey, 0, campaignName);
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(playerName, activeKey, true, campaignName);
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(playerName, 'activeBuffs', [WINGS_BUFF], campaignName);
            // Owner duration law (AGENTS.md 2026-11-29): disk '1_hour' ⇒ FINITE
            // hours×600 = 600 rounds at 1 round = 6 s + ladder class until:'rest'
            // (expirationQueue.js — a short OR long rest drains it early; an
            // initiative roll NEVER does). The Infinity sentinel stays retired.
            expect(expirationQueue.addExpiration).toHaveBeenCalledWith({
                attackerName: playerName,
                targetName: playerName,
                effects: [{ type: 'dragon_wings' }],
                campaignName,
                rounds: 600,
                until: 'rest',
            });
            // User-facing copy: formatted duration (no raw '1_hour' enum) + exact audit log.
            expect(result.payload.description).toBe('Dragon Wings activated. Fly Speed 60 feet (hover) for 1 hour (600 rounds at 1 round = 6 seconds; a rest ends it earlier).');
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'ability_use',
                characterName: playerName,
                abilityName: 'Dragon Wings',
                description: 'Test Character activated Dragon Wings (Bonus Action, 1 hour (600 rounds at 1 round = 6 seconds; a rest ends it earlier)). Fly Speed 60 feet (hover).',
            }));
        });

        it('honors a custom uses count — first activation of uses:2 writes uses=1', async () => {
            mockRuntimeGet({ activeBuffs: [] });

            await handle(makeAction({ automation: { uses: 2 } }), makePlayerStats(), campaignName, null);

            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(playerName, usesKey, 1, campaignName);
        });

        it('pure sub-minute N_rounds durations keep arming FINITE clocks unchanged (policy-legal passthrough)', async () => {
            mockRuntimeGet({ [usesKey]: 1, activeBuffs: [] });

            await handle(makeAction({ automation: { duration: '3_rounds' } }), makePlayerStats(), campaignName, null);

            expect(expirationQueue.addExpiration).toHaveBeenCalledWith({
                attackerName: playerName,
                targetName: playerName,
                effects: [{ type: 'dragon_wings' }],
                campaignName,
                rounds: 3,
                until: null,
            });
        });

        it('an unparseable authored duration throws LOUD before any economy spend — no fabricated 600-round clock (no-fallbacks law)', async () => {
            mockRuntimeGet({ [usesKey]: 0, activeBuffs: [] });
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            await expect(
                handle(makeAction({ automation: { duration: 'whenever the stars align' } }), makePlayerStats(), campaignName, null),
            ).rejects.toThrow(/unparseable duration/);

            // LOUD: console.error names the defect and the offending value…
            expect(errorSpy).toHaveBeenCalledWith(
                expect.stringContaining('Unparseable authored duration "whenever the stars align"'),
            );
            // …and NOTHING was consumed: no SP spend, no use writes, no clock.
            expect(metamagic.spendSorceryPoints).not.toHaveBeenCalled();
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(expirationQueue.addExpiration).not.toHaveBeenCalled();
            errorSpy.mockRestore();
        });
    });

    describe('retract (click while buff stands)', () => {
        it('routes through the endDragonWingsBuff choke point — deactivates, touches no economy, registers no clock', async () => {
            mockRuntimeGet({ [usesKey]: 0, activeBuffs: [WINGS_BUFF] });

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(endDragonWingsBuff).toHaveBeenCalledWith(playerName, campaignName, 'retracted');
            expect(result.payload.description).toBe('Dragon Wings deactivated.');
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(expirationQueue.addExpiration).not.toHaveBeenCalled();
        });
    });

    describe('0-uses lanes', () => {
        it('refuses with no uses and insufficient SP — no spend, refusal popup + refusal log', async () => {
            mockRuntimeGet({ [usesKey]: 0, activeBuffs: [] });
            metamagic.getCurrentSorceryPoints.mockReturnValue(2);

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result.payload.description).toBe('Dragon Wings has no uses remaining. Recharges on a Long Rest, or you can spend 3 Sorcery Points to restore.');
            expect(metamagic.spendSorceryPoints).not.toHaveBeenCalled();
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'dragon_wings_refused',
                automationDetail: 'long_rest',
                characterName: playerName,
                abilityName: 'Dragon Wings',
                description: 'Test Character attempted Dragon Wings but it has no uses remaining — refills after a Long Rest or 3 Sorcery Points.',
            }));
        });

        it.each([
            ['the default 3 SP cost', 3, 10, {}],
            ['a custom restoreCost from automation', 5, 10, { restoreCost: 5 }],
            ['the exact SP boundary (currentSP === restoreCost restores, not refuses)', 3, 3, {}],
        ])('restores at 0 uses — %s: spends %i SP, then activates with the use consumed', async (_label, expectedCost, currentSP, automationOverrides) => {
            mockRuntimeGet({ [usesKey]: 0, activeBuffs: [] });
            metamagic.getCurrentSorceryPoints.mockReturnValue(currentSP);

            const result = await handle(makeAction({ automation: automationOverrides }), makePlayerStats(), campaignName, null);

            expect(metamagic.spendSorceryPoints).toHaveBeenCalledWith(playerName, expectedCost, campaignName, 20);
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(playerName, usesKey, 0, campaignName);
            expect(result.payload.description).toBe(`Dragon Wings activated. Fly Speed 60 feet (hover) for 1 hour (600 rounds at 1 round = 6 seconds; a rest ends it earlier). (${expectedCost} SP spent to restore the use)`);
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'ability_use',
                description: `${playerName} restored Dragon Wings by spending ${expectedCost} Sorcery Points.`,
            }));
        });
    });

    // Digest #25 corrupt-max family (SESSION 29 wave-77 absent-stored ruling) —
    // the dragonWings sibling face. The TIER-2 two-operand presence pins do NOT
    // cover the ABSENT-stored leg: stored absent → the corrupt automation-data
    // max ('abc' survives `?? 1`) flows into the resolved counter → `'abc' <= 0`
    // FAILS OPEN → activateWings would stamp Math.max(0, NaN) = NaN into the
    // bucket (the #458 floor misses NaN; NaN → JSON null → re-arm = infinite
    // uses). The single-operand finitude guard refuses REGARDLESS of stored
    // presence — loud console.error, ZERO writes, no refusal row (a corrupt
    // pool is NOT an exhaustion face).
    describe('corrupt uses bucket — absent-stored divergent face', () => {
        it('corrupt automation uses max + ABSENT stored bucket refuses activation: loud console.error, zero writes, no refusal row (wave-77 absent-stored ruling)', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            // stored dragonWingsUses ABSENT (null) — the corrupt max leg flows RAW.
            mockRuntimeGet({ activeBuffs: [] });

            const result = await handle(makeAction({ automation: { uses: 'abc' } }), makePlayerStats(), campaignName, null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Dragon Wings',
                    description: 'Dragon Wings could not be used — its stored dragonWingsUses counter is invalid. Nothing was spent.',
                    automation: {
                        type: 'dragon_wings',
                        action: 'bonus_action',
                        duration: '1_hour',
                        flySpeed: 60,
                        hover: true,
                        uses: 'abc',
                        recharge: 'long_rest',
                        resourceCost: 'sorcery_points',
                        restoreCost: 3,
                    },
                },
            });
            expect(errorSpy).toHaveBeenCalledTimes(1);
            expect(errorSpy).toHaveBeenCalledWith(
                expect.stringContaining('dragonWingsUses is not a finite number'),
                playerName,
                { storedUses: null, usesMax: 'abc' },
            );
            // Zero writes: no use stamp, no active flag, no buff, no clock, no SP, no rows.
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(expirationQueue.addExpiration).not.toHaveBeenCalled();
            expect(metamagic.spendSorceryPoints).not.toHaveBeenCalled();
            expect(logService.addEntry).not.toHaveBeenCalled();
            errorSpy.mockRestore();
        });

        it('corrupt STORED bucket with a finite max refuses too — the family-consistent face (NaN resolved counter)', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            mockRuntimeGet({ [usesKey]: 'abc', activeBuffs: [] });

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result.payload.description).toBe('Dragon Wings could not be used — its stored dragonWingsUses counter is invalid. Nothing was spent.');
            expect(errorSpy).toHaveBeenCalledTimes(1);
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(expirationQueue.addExpiration).not.toHaveBeenCalled();
            errorSpy.mockRestore();
        });

        it('numeric-string max ("5") passes the guard — behavior preserved (the resolver coerces, not rejects; writes 4)', async () => {
            // Mutant-discriminating for the family-canonical resolver shape
            // Number(stored ?? max): a bare isFinite on the OLD RAW absent leg
            // would REFUSE '5' (Number.isFinite('5') === false) — a working-face
            // regression. The coerced resolver keeps finiteness, not typeof.
            mockRuntimeGet({ activeBuffs: [] });

            const result = await handle(makeAction({ automation: { uses: '5' } }), makePlayerStats(), campaignName, null);

            expect(result.payload.description).toContain('Dragon Wings activated');
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(playerName, usesKey, 4, campaignName);
        });
    });
});
