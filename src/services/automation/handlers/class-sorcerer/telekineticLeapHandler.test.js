// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// telekineticLeapHandler — Psionic Shift: Telekinetic Leap (sorcerer lane).
// handle() is the automation/index.js registry entry for type 'telekinetic_leap'.
// Deterministic: runtime store fully mocked; popup payloads and buff arrays are
// pinned exact via the shared expectedPopup()/leapBuff() builders. Turn-based
// only — no game timers.
import { handle } from './telekineticLeapHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

const campaignName = 'test-campaign';
const playerName = 'TestHero';

function makeAction(auto = {}) {
    return {
        name: 'Telekinetic Leap',
        automation: { type: 'telekinetic_leap', flySpeed: '2x_speed', ...auto },
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        speed: 30,
        ...overrides,
    };
}

// Exact buff shape written to activeBuffs on activation (defaults per handle).
function leapBuff(overrides = {}) {
    return {
        name: 'Telekinetic Leap',
        effect: 'telekinetic_leap',
        flySpeed: 60,
        duration: 'until_end_of_turn',
        leapEffect: true,
        ...overrides,
    };
}

// The four popup description variants — the behavioral payload of each path.
const activatedDescription = 'Telekinetic Leap activated — Fly Speed 60 ft until end of turn.';
const refreshedDescription = 'Telekinetic Leap refreshed — spent 1 Psionic Energy Die. Fly Speed 60 ft until end of turn.';
const blockedDescription = 'Telekinetic Leap is already active. Spend a Psionic Energy Die to refresh, or wait for end of turn to expire.';
const corruptDescription = 'Telekinetic Leap could not be used — its stored psionicEnergy counter is invalid. Nothing was spent.';

// Full automation_info popup contract with the default action automation echoed.
// Pinned exactly on every path; the description is the only per-path variable.
function expectedPopup(description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Telekinetic Leap',
            automationType: 'telekinetic_leap',
            description,
            automation: { type: 'telekinetic_leap', flySpeed: '2x_speed' },
        },
    };
}

describe('telekineticLeapHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('handle', () => {
        describe('initial activation (not already active)', () => {
            it('returns the full activation popup contract and writes the default buff', async () => {
                runtimeState.getRuntimeValue.mockReturnValue(null);

                const result = await handle(makeAction(), makePlayerStats(), campaignName, 'map');

                expect(result).toEqual(expectedPopup(activatedDescription));
                expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
                expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                    playerName,
                    'activeBuffs',
                    [leapBuff()],
                    campaignName,
                );
            });

            it.each([
                ['doubles a normal base speed', 40, 80],
                ['floors at 30 via Math.max when base speed is below 30', 20, 60],
                ['falls back to 30 base speed when speed is undefined', undefined, 60],
            ])('computes 2x_speed flySpeed: %s', async (_label, speed, expectedFlySpeed) => {
                runtimeState.getRuntimeValue.mockReturnValue(null);

                const result = await handle(makeAction(), makePlayerStats({ speed }), campaignName, 'map');

                expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                    playerName,
                    'activeBuffs',
                    [leapBuff({ flySpeed: expectedFlySpeed })],
                    campaignName,
                );
                expect(result.payload.description).toBe(
                    `Telekinetic Leap activated — Fly Speed ${expectedFlySpeed} ft until end of turn.`,
                );
            });

            it('uses a custom flySpeed directly', async () => {
                runtimeState.getRuntimeValue.mockReturnValue(null);

                const result = await handle(makeAction({ flySpeed: 45 }), makePlayerStats(), campaignName, 'map');

                expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                    playerName,
                    'activeBuffs',
                    [leapBuff({ flySpeed: 45 })],
                    campaignName,
                );
                expect(result.payload.description).toBe(
                    'Telekinetic Leap activated — Fly Speed 45 ft until end of turn.',
                );
            });

            it('uses custom duration from automation', async () => {
                runtimeState.getRuntimeValue.mockReturnValue(null);

                await handle(makeAction({ duration: '1_minute' }), makePlayerStats(), campaignName, 'map');

                expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                    playerName,
                    'activeBuffs',
                    [leapBuff({ duration: '1_minute' })],
                    campaignName,
                );
            });

            it('treats non-array stored activeBuffs as empty', async () => {
                runtimeState.getRuntimeValue.mockReturnValue('not-an-array');

                const result = await handle(makeAction(), makePlayerStats(), campaignName, 'map');

                expect(result.payload.description).toBe(activatedDescription);
                expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                    playerName,
                    'activeBuffs',
                    [leapBuff()],
                    campaignName,
                );
            });
        });

        describe('already active — psionic energy refresh', () => {
            // Key-based mock: activeBuffs holds the active leap buff, psionicEnergy
            // holds the stored die pool (or undefined/null when absent/corrupt).
            function mockAlreadyActive(psionicEnergy) {
                runtimeState.getRuntimeValue.mockImplementation((_name, key) =>
                    key === 'activeBuffs' ? [leapBuff()] : psionicEnergy,
                );
            }

            // 0 discriminates the zero gate's `<=` (and `??` vs `||` on the stored
            // pool); -1 discriminates an equality-style gate (`=== 0`).
            it.each([0, -1])(
                'blocks with no state write when psionic energy is %i',
                async (energy) => {
                    mockAlreadyActive(energy);

                    const result = await handle(makeAction(), makePlayerStats(), campaignName, 'map');

                    expect(result).toEqual(expectedPopup(blockedDescription));
                    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
                },
            );

            it('spends one psionic energy die, rewrites only the energy ledger, and shows the refresh popup', async () => {
                mockAlreadyActive(3);

                const result = await handle(makeAction(), makePlayerStats(), campaignName, 'map');

                expect(result).toEqual(expectedPopup(refreshedDescription));
                expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
                expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                    playerName,
                    'psionicEnergy',
                    2,
                    campaignName,
                );
            });

            it('defaults max psionic energy to 6 when no stored pool exists', async () => {
                mockAlreadyActive(undefined);

                const result = await handle(makeAction(), makePlayerStats(), campaignName, 'map');

                expect(result).toEqual(expectedPopup(refreshedDescription));
                expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                    playerName,
                    'psionicEnergy',
                    5,
                    campaignName,
                );
            });

            it('uses _trackedResources max when available', async () => {
                mockAlreadyActive(undefined);

                await handle(
                    makeAction(),
                    makePlayerStats({ _trackedResources: { psionicEnergy: { max: 8 } } }),
                    campaignName,
                    'map',
                );

                expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                    playerName,
                    'psionicEnergy',
                    7,
                    campaignName,
                );
            });

            // fixpass#583 pin: `?.max || 6` resurrected an explicit max:0 pool over
            // the fabricated 6; `??` honors the genuine 0 — an unset stored pool
            // against a zeroed max resolves to 0 and refuses at the zero gate.
            // Mutant-discriminating: revert `??` to `||` → RED.
            it('honors an explicit max:0 pool — an unset pool against a zero-max refuses, not resurrects to 6', async () => {
                mockAlreadyActive(undefined);

                const result = await handle(
                    makeAction(),
                    makePlayerStats({ _trackedResources: { psionicEnergy: { max: 0 } } }),
                    campaignName,
                    'map',
                );

                expect(result).toEqual(expectedPopup(blockedDescription));
                expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            });

            it('corrupt stored psionicEnergy refuses the refresh: loud console.error, zero writes (NaN-GATE FENCE S lane 5)', async () => {
                const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
                mockAlreadyActive('abc');

                const result = await handle(makeAction(), makePlayerStats(), campaignName, 'map');

                expect(result).toEqual(expectedPopup(corruptDescription));
                expect(consoleError).toHaveBeenCalledTimes(1);
                expect(consoleError.mock.calls[0][0]).toContain('psionicEnergy is not a finite number');
                // Zero writes: the refresh is denied — the active buff is untouched.
                expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            });

            // Wave-77 absent-stored ruling (digest #25): with the stored bucket
            // ABSENT, a corrupt _trackedResources max flows into currentUses RAW →
            // NaN passes the `NaN <= 0` zero gate → the spend would write NaN−1
            // (counter back to "full" = infinite uses). The single-operand guard
            // validates the resolved counter regardless of stored presence.
            // Mutant-discriminating: revert the guard to the two-operand presence
            // form (`storedUses != null && ...`) → RED.
            it('corrupt tracked max + ABSENT stored psionicEnergy refuses the refresh: loud console.error, zero writes', async () => {
                const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
                mockAlreadyActive(undefined);

                const result = await handle(
                    makeAction(),
                    makePlayerStats({ _trackedResources: { psionicEnergy: { max: 'abc' } } }),
                    campaignName,
                    'map',
                );

                expect(result).toEqual(expectedPopup(corruptDescription));
                expect(consoleError).toHaveBeenCalledTimes(1);
                expect(consoleError.mock.calls[0][0]).toContain('psionicEnergy is not a finite number');
                // Zero writes: the refresh is denied — the active buff is untouched.
                expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            });
        });

        describe('already-active matching predicate (name AND leapEffect)', () => {
            // Also the home of append-preservation: the written array is exactly
            // [...existing buffs, new leap buff].
            it.each([
                ['leapEffect flag is missing', [{ name: 'Telekinetic Leap', effect: 'telekinetic_leap' }]],
                ['buff name differs', [{ name: 'Other Leap', effect: 'telekinetic_leap', leapEffect: true }]],
            ])('freshly activates and appends when %s', async (_label, buffs) => {
                runtimeState.getRuntimeValue.mockReturnValue(buffs);

                const result = await handle(makeAction(), makePlayerStats(), campaignName, 'map');

                expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
                expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                    playerName,
                    'activeBuffs',
                    [...buffs, leapBuff()],
                    campaignName,
                );
                expect(result.payload.description).toBe(activatedDescription);
            });
        });
    });
});