// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 17:34:23
// Unit lane for the Cloak of Shadows handler (monk Way of Shadow, 3-focus toggle).
// Pins the toggle semantics: deactivation removes the buff by action name, strips
// invisible without touching other conditions, clears the campaign
// '_activeInvisibility_<player>' latch, logs, and returns the end popup. Activation
// walks the focus chain (runtime focusPoints > class_levels.focus_points >
// getClassFeatures().maxFocusPoints > 0), spends 3, stamps the cloak_of_shadows
// buff (duration passthrough vs '1_minute' default — the makeAction factory
// deliberately ships NO duration so the default cases exercise the handler's own
// fallback), arms its OWN invisibility stamps (invisible condition + latch +
// initiative expiration), and releases the S314 Hide reveal marker. This handler
// does NOT delegate to invisibilityShared; the shared invisibility lanes live in
// the buffs/invisibilityHandler suites (canonical there). Consumers (stale-effect
// expiry, CharSummary badge rendering, automationCollector typing,
// automationInfoBuilder temp handlers) are covered in their own suites.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './cloakOfShadowsHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../character/classFeatures.js', () => ({
    getClassFeatures: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

const { getRuntimeValue, setRuntimeValue } = await import(
    '../../../../hooks/runtime/useRuntimeState.js'
);
const { getClassFeatures } = await import('../../../character/classFeatures.js');
const { addExpiration } = await import('../../../rules/effects/expirations.js');
const { addEntry } = await import('../../../ui/logService.js');

const campaignName = 'TestCampaign';
const playerName = 'TestMonk';

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        level: 17,
        class: {
            class_levels: [{ level: 17, focus_points: 4 }],
            ...overrides.class,
        },
        ...overrides,
    };
}

// Deliberately ships NO automation.duration: the handler's
// `auto.duration || '1_minute'` fallback stays exercised by the duration cases.
function makeAction(overrides = {}) {
    return {
        name: 'Cloak of Shadows',
        automation: {
            type: 'cloak_of_shadows',
            ...overrides.automation,
        },
        ...overrides,
    };
}

// getRuntimeValue router: resolves the player's stored keys (activeBuffs /
// activeConditions / focusPoints) from the given values; anything else is null.
function mockRuntime(playerValues = {}) {
    getRuntimeValue.mockImplementation((name, key) => {
        if (name === playerName) return playerValues[key] ?? null;
        return null;
    });
}

describe('cloakOfShadowsHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('deactivation (toggle off)', () => {
        it('removes the buff by action name, clears the invisibility latch, logs, and returns the end popup', async () => {
            mockRuntime({
                activeBuffs: [
                    { name: 'Cloak of Shadows', effect: 'cloak_of_shadows' },
                    { name: 'Other Buff' },
                ],
            });

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe('Cloak of Shadows ended');
            expect(result.payload.name).toBe('Cloak of Shadows');
            expect(result.payload.automationType).toBe('cloak_of_shadows');

            expect(setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                'activeBuffs',
                [{ name: 'Other Buff' }],
                campaignName,
            );
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                `_activeInvisibility_${playerName}`,
                null,
                campaignName,
            );

            // Exactly one honest deactivation row — no fabricated extras.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'ability_use',
                characterName: playerName,
                abilityName: 'Cloak of Shadows',
                description: 'TestMonk ended Cloak of Shadows.',
            });
        });

        it('removes invisible from conditions, leaving other conditions intact', async () => {
            mockRuntime({
                activeBuffs: [{ name: 'Cloak of Shadows', effect: 'cloak_of_shadows' }],
                activeConditions: ['invisible', 'frightened'],
            });

            await handle(makeAction(), makePlayerStats(), campaignName);

            expect(setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                'activeConditions',
                ['frightened'],
                campaignName,
            );
        });

        it('leaves conditions untouched when invisible is not present', async () => {
            mockRuntime({
                activeBuffs: [{ name: 'Cloak of Shadows', effect: 'cloak_of_shadows' }],
                activeConditions: ['frightened'],
            });

            await handle(makeAction(), makePlayerStats(), campaignName);

            expect(setRuntimeValue).not.toHaveBeenCalledWith(
                playerName,
                'activeConditions',
                expect.anything(),
                campaignName,
            );
        });
    });

    describe('focus point validation', () => {
        it('refuses activation below 3 focus with an honest error and zero writes', async () => {
            mockRuntime({ activeBuffs: [], focusPoints: 2 });

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(
                'Not enough Focus Points. Need 3, have 2.',
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        // fixpass⚠#480 twin-family census (CLASS C extension — the
        // superiorDefenseHandler / reactionDamageHandler focus-spend twin): a
        // corrupt focus face coerces to NaN through Number(), and `NaN < 3` is
        // FALSE — the insufficient gate FAILS OPEN and the spend would write
        // NaN−3 into focusPoints. Validate-first: loud console.error +
        // defect-naming popup, ZERO writes, no refusal-log row (PP143: a corrupt
        // store is NOT an exhaustion face). Three faces: the stored bucket
        // (non-numeric string), the stored bucket (Infinity), and the class
        // ladder's corrupt-TRUTHY face via the `||` chain. Finiteness, not typeof.
        it.each([
            ['the stored bucket is a non-numeric string', { activeBuffs: [], focusPoints: 'abc' }, makePlayerStats(), NaN],
            ['the stored bucket is infinite', { activeBuffs: [], focusPoints: Infinity }, makePlayerStats(), Infinity],
            ['the class ladder authors a corrupt face', { activeBuffs: [] }, makePlayerStats({ class: { class_levels: [{ level: 17, focus_points: 'abc' }] } }), NaN],
        ])('refuses activation loudly with zero writes when %s', async (_label, runtimeValues, ps, expectedCorrupt) => {
            mockRuntime(runtimeValues);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(makeAction(), ps, campaignName);
                expect(result.type).toBe('popup');
                expect(result.payload.description).toBe(
                    'Cloak of Shadows could not be used — its focus counter is invalid. Nothing was spent.',
                );
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[cloakOfShadowsHandler] Refusing Focus Point spend — resolved focusPoints is not a finite number:',
                    playerName, expectedCorrupt,
                );
                // Zero writes (no focus spend, no grant stamps) and no
                // refusal-log row — a corrupt store is NOT an exhaustion face.
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
                expect(addExpiration).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });
    });

    describe('focus point fallback', () => {
        const noFocus = { activeBuffs: [], focusPoints: null };

        it('funds the cast from getClassFeatures maxFocusPoints when class_levels is missing', async () => {
            mockRuntime(noFocus);
            getClassFeatures.mockReturnValue({ maxFocusPoints: 3 });

            const stats = makePlayerStats({ class: null });
            const result = await handle(makeAction(), stats, campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('activated');
            expect(getClassFeatures).toHaveBeenCalledWith(stats);
            // maxFocus 3 (fallback) minus 3 cost — proves the fallback funded the cast.
            expect(setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                'focusPoints',
                0,
                campaignName,
            );
        });

        it('refuses with "have 0" when no class data and no fallback exist', async () => {
            mockRuntime(noFocus);
            getClassFeatures.mockReturnValue({});

            const result = await handle(
                makeAction(),
                makePlayerStats({ class: null }),
                campaignName,
            );

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(
                'Not enough Focus Points. Need 3, have 0.',
            );
        });
    });

    describe('activation', () => {
        it('spends 3 runtime focus points (precedence over class_levels) and stamps the grant buff + popup', async () => {
            mockRuntime({ activeBuffs: [], focusPoints: 5 });

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            // runtime focusPoints (5→2) wins over class_levels focus_points (4→1)
            expect(setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                'focusPoints',
                2,
                campaignName,
            );
            // The fixture ships no automation.duration — '1_minute' is the
            // handler's own default.
            expect(setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                'activeBuffs',
                expect.arrayContaining([
                    expect.objectContaining({
                        name: 'Cloak of Shadows',
                        effect: 'cloak_of_shadows',
                        duration: '1_minute',
                        hasAutomation: true,
                    }),
                ]),
                campaignName,
            );
            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(
                'Cloak of Shadows activated. You gain Invisibility, can move through occupied spaces, and Flurry of Blows costs no Focus Points.',
            );
        });

        it('tolerates a non-array activeBuffs value as empty', async () => {
            mockRuntime({ activeBuffs: 'not-an-array', focusPoints: 5 });

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('activated');
            expect(setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                'activeBuffs',
                expect.arrayContaining([
                    expect.objectContaining({ name: 'Cloak of Shadows' }),
                ]),
                campaignName,
            );
        });

        it.each([
            {
                label: 'custom duration passes through',
                automation: { duration: 'until_end_of_turn' },
                expectedDuration: 'until_end_of_turn',
            },
            {
                label: 'missing duration defaults to 1_minute',
                automation: {},
                expectedDuration: '1_minute',
            },
        ])('buff duration: $label', async ({ automation, expectedDuration }) => {
            mockRuntime({ activeBuffs: [], focusPoints: 5 });

            await handle(makeAction({ automation }), makePlayerStats(), campaignName);

            expect(setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                'activeBuffs',
                expect.arrayContaining([
                    expect.objectContaining({ duration: expectedDuration }),
                ]),
                campaignName,
            );
        });

        it('arms the grant: Invisible condition + campaign latch + initiative expiration', async () => {
            mockRuntime({ activeBuffs: [], focusPoints: 5, activeConditions: [] });

            await handle(makeAction(), makePlayerStats(), campaignName);

            expect(setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                'activeConditions',
                ['invisible'],
                campaignName,
            );
            // Latch consumed by endInvisibilityOnHostileAction.
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                `_activeInvisibility_${playerName}`,
                playerName,
                campaignName,
            );
            expect(addExpiration).toHaveBeenCalledWith({
                attackerName: playerName,
                targetName: playerName,
                effects: [{ type: 'condition', condition: 'invisible' }],
                campaignName,
                expireOnCreatureName: playerName,
            });
        });

        it('does not re-stamp invisible when already present', async () => {
            mockRuntime({
                activeBuffs: [],
                focusPoints: 5,
                activeConditions: ['invisible', 'frightened'],
            });

            await handle(makeAction(), makePlayerStats(), campaignName);

            const activeCondCalls = setRuntimeValue.mock.calls.filter(
                call => call[1] === 'activeConditions'
            );
            expect(activeCondCalls).toHaveLength(0);
        });

        it('logs activation to campaign log', async () => {
            mockRuntime({ activeBuffs: [], focusPoints: 5, activeConditions: [] });

            await handle(makeAction(), makePlayerStats(), campaignName);

            // Exactly one honest activation row — no fabricated extras.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'ability_use',
                characterName: playerName,
                abilityName: 'Cloak of Shadows',
                description: 'TestMonk activated Cloak of Shadows. You gain Invisibility, can move through occupied spaces, and Flurry of Blows costs no Focus Points.',
            });
        });
    });

    // ── S314 — the Hide reveal marker release (the S311 grant-side shape,
    // mirrored from invisibilityShared.js resolveGrantBuffs) ──
    // A creature that Hid FIRST carries the reveal marker; Cloak of Shadows
    // landing on it LATER must retire the marker so hiddenRevealService leg 2
    // can never fire on the grant's condition (a damage-taken Hide terminator
    // must not cut the feature's "1 minute / Incapacitated / Bright Light"
    // duration short — the feature's own text carries no such terminator).
    // The release rides the grant buff stamp in ONE coherent write.
    const HIDE_MARKER = { name: 'Hide', effect: 'advantage_on_stealth' };

    describe('S314 Hide reveal marker release (activation)', () => {
        it('releases the Hide marker and stamps the grant buff in ONE write, with an honest release row', async () => {
            mockRuntime({
                activeBuffs: [HIDE_MARKER, { name: 'Existing Buff', effect: 'existing' }],
                focusPoints: 5,
                activeConditions: [],
            });

            await handle(makeAction(), makePlayerStats(), campaignName);

            // Focus still spent.
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'focusPoints', 2, campaignName);

            // ONE activeBuffs write: the exact-array equality below proves the
            // marker was filtered out and the sibling buff survived, with the
            // grant buff riding the SAME write.
            const buffCalls = setRuntimeValue.mock.calls.filter(
                call => call[1] === 'activeBuffs' && call[0] === playerName,
            );
            expect(buffCalls).toHaveLength(1);
            expect(buffCalls[0][2]).toEqual([
                { name: 'Existing Buff', effect: 'existing' },
                expect.objectContaining({ name: 'Cloak of Shadows', effect: 'cloak_of_shadows' }),
            ]);

            // TWO rows: the activation + the marker release (release-only-on-actual-release).
            expect(addEntry).toHaveBeenCalledTimes(2);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'ability_use',
                characterName: playerName,
                abilityName: 'Cloak of Shadows',
                description: expect.stringContaining('Hide reveal marker was released'),
            }));
        });

        it('inert control: no marker → the grant append is byte-unchanged and no release row is fabricated', async () => {
            mockRuntime({
                activeBuffs: [{ name: 'Existing Buff', effect: 'existing' }],
                focusPoints: 5,
                activeConditions: [],
            });

            await handle(makeAction(), makePlayerStats(), campaignName);

            const buffCalls = setRuntimeValue.mock.calls.filter(
                call => call[1] === 'activeBuffs' && call[0] === playerName,
            );
            expect(buffCalls).toHaveLength(1);
            expect(buffCalls[0][2]).toEqual([
                { name: 'Existing Buff', effect: 'existing' },
                expect.objectContaining({ name: 'Cloak of Shadows', effect: 'cloak_of_shadows' }),
            ]);
            // The activation row is the only log row — the inert release never
            // fabricates a second one.
            expect(addEntry).toHaveBeenCalledTimes(1);
        });

        it('marker identity is exact: a differently-named advantage_on_stealth row is NOT the marker (no release)', async () => {
            // hiddenRevealService.js:42 keys on BOTH name AND effect — a
            // Trickster's-Blessing-style row must never be released by this grant.
            mockRuntime({
                activeBuffs: [{ name: 'Blessing of the Trickster', effect: 'advantage_on_stealth' }],
                focusPoints: 5,
                activeConditions: [],
            });

            await handle(makeAction(), makePlayerStats(), campaignName);

            const buffCalls = setRuntimeValue.mock.calls.filter(
                call => call[1] === 'activeBuffs' && call[0] === playerName,
            );
            expect(buffCalls).toHaveLength(1);
            expect(buffCalls[0][2]).toEqual([
                { name: 'Blessing of the Trickster', effect: 'advantage_on_stealth' },
                expect.objectContaining({ name: 'Cloak of Shadows', effect: 'cloak_of_shadows' }),
            ]);
            expect(addEntry).toHaveBeenCalledTimes(1);
        });
    });
});