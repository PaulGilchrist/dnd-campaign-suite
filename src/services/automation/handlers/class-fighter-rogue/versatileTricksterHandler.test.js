// @maintained-by-ai 2026-12-13
// Canonical home for versatileTricksterHandler.applyVersatileTrickster's own
// behaviour: popup/log composition, inline size-order guard (this handler does
// NOT call the shared validateSizeLimit validator — that lives in
// validateSizeLimit.mn015.test.js), Trip descriptor append to an existing
// targetEffects store, save-success descriptor eviction — including the
// drain-to-DELETE seam when the bucket empties (the bucket helper itself is
// pinned in combat/conditions/targetEffectsBucket.test.js) — CLA-376
// secondary target DEX save dispatch + fail-face prone application, and
// zero-spend refusal censuses. The modal wiring (which mocks this handler)
// lives in AttackRiderModal.versatileTrickster.test.jsx; the primary leg lives
// in attackRiderHandler.vt-primary-save.test.js — neither belongs in this suite.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../automation/common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 16),
    createSaveListener: vi.fn(() => ({
        promptId: 'p-test',
        promise: Promise.resolve({ success: true, roll: 20, saveBonus: 2, total: 22 }),
    })),
}));

// fixpass#1064 — Ruling #34(i) condition-immunity oracle mocked wholesale
// (#1048/#1056 idiom): this lane owns the handler's CONSULTATION of the
// immunity gate, not the oracle's faces (charmImmunity.test.js owns those).
// importActual-spread keeps every other export real; the false default keeps
// every pre-existing pin byte-identical (those pins thread no roster).
vi.mock('../../../rules/features/charmImmunity.js', async (importOriginal) => ({
    ...(await importOriginal()),
    isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

const { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } = await import(
    '../../../../hooks/runtime/useRuntimeState.js'
);
const { buildSaveDc, createSaveListener } = await import(
    '../../../automation/common/savePrompt.js'
);
const { getCombatContext } = await import(
    '../../../rules/combat/damageUtils.js'
);
const { addEntry } = await import('../../../ui/logService.js');
const { isConditionImmune2024 } = await import(
    '../../../rules/features/charmImmunity.js'
);

import { applyVersatileTrickster } from './versatileTricksterHandler.js';

// resetAllMocks clears call history AND restores each vi.mock factory's
// original implementation (DC 16, resolving save, resolving log), so the
// per-test mockReturnValue/mockRejectedValue overrides never leak forward.
beforeEach(() => {
    vi.resetAllMocks();
});

function makeAction(overrides = {}) {
    return {
        name: 'Versatile Trickster',
        automation: { type: 'versatile_trickster', ...overrides.automation },
        ...overrides,
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestRogue',
        ...overrides,
    };
}

// Store-backed campaign.targetEffects mirror so the save-success eviction is
// observable: the append write lands in the store, and the eviction re-read
// (getRuntimeValue('campaign', 'targetEffects')) sees it. Seeded effects
// exercise the append-preserves-existing and eviction-does-not-collateral
// semantics in one pass.
function installTargetEffectsStore(seed = []) {
    const teStore = { effects: [...seed] };
    getRuntimeValue.mockImplementation((scope, key) =>
        scope === 'campaign' && key === 'targetEffects' ? teStore.effects : null
    );
    setRuntimeValue.mockImplementation(async (scope, key, value) => {
        if (scope === 'campaign' && key === 'targetEffects') {
            teStore.effects = value;
        }
    });
    return teStore;
}

const TRIP_DESCRIPTOR = {
    source: 'Versatile Trickster',
    option: 'Trip',
    effect: 'prone',
    value: null,
    noOpportunityAttacks: false,
    duration: 'until_start_of_next_turn',
    saveType: 'DEX',
    saveDc: 'ability',
    saveAbility: 'DEX',
    condition: 'prone',
    repeatingSave: false,
    requires: null,
    sizeLimit: 'large_or_smaller',
    movement: null,
    cost: null,
    ignoreResistance: false,
    restoreCost: null,
};

describe('versatileTricksterHandler', () => {
    describe('applyVersatileTrickster', () => {
        it('returns an automation_info popup and spends nothing at all when no secondary target is selected', async () => {
            const result = await applyVersatileTrickster(
                makeAction(),
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Versatile Trickster',
                    automationType: 'versatile_trickster',
                    description: 'Versatile Trickster: No secondary target selected.',
                    automation: { type: 'versatile_trickster' },
                },
            });
            // Early return: no combat lookup, no store read/write, no save,
            // no log.
            expect(getCombatContext).not.toHaveBeenCalled();
            expect(getRuntimeValue).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(buildSaveDc).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('propagates a custom action name to the popup fields and the effect source', async () => {
            getCombatContext.mockResolvedValue(
                makeCombatMediumContext('Goblin')
            );

            const result = await applyVersatileTrickster(
                makeAction({
                    name: 'MyFeature',
                    automation: { type: 'custom_type', extra: 'data' },
                }),
                makePlayerStats(),
                'test-campaign',
                'Goblin'
            );

            expect(result.payload.name).toBe('MyFeature');
            expect(result.payload.automationType).toBe('custom_type');
            expect(result.payload.automation).toEqual({
                type: 'custom_type',
                extra: 'data',
            });
            // fixpass#328: the success-face description prefix honors the
            // same hoisted name the popup name field shows — exact bytes.
            // fixpass#1095: the save-type word is the lane's row-sourced
            // 'DEX' in the savePrompt.js:137 raw-code idiom ("DEX save" —
            // never the author-remembered prose "Dexterity save").
            expect(result.payload.description).toBe(
                'MyFeature: Trip attempted on Goblin but Goblin succeeded its DEX save (DC 16) — no trip.'
            );
            // Source stamps the descriptor row (the log's characterName leg is
            // pinned by the full log lines in the success/fail-face tests).
            const teWrites = setRuntimeValue.mock.calls.filter(
                (c) => c[1] === 'targetEffects'
            );
            expect(teWrites[0][2][0].source).toBe('MyFeature');
        });

        // fixpass#328 (coexistence family, #323 law): the no-target early
        // return is the OTHER prefix-bearing call site — the custom name must
        // reach the description there too (exact popup bytes). The stock
        // no-target pin (makeAction() defaults to the row name) passes via
        // the fallback and stays; the production writer is NAMELESS
        // (attackRiderHandler stampVersatileTricksterTargets), so the
        // fallback renders identical production bytes.
        it('popup description prefix honors a custom action name on the no-target early return', async () => {
            const result = await applyVersatileTrickster(
                makeAction({ name: 'MyFeature' }),
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'MyFeature',
                    automationType: 'versatile_trickster',
                    description: 'MyFeature: No secondary target selected.',
                    automation: { type: 'versatile_trickster' },
                },
            });
        });

        // Regression pin (fixpass⚠#326 coexistence family, #323/#325 law):
        // the disk-row-name log pins in the face tests below pass with or
        // without the interpolation (makeAction() defaults to the row name),
        // so this pin exercises a CUSTOM name — the popup and effect source
        // already honor action.name; the log lane now mirrors the file's own
        // hoisted `action.name || 'Versatile Trickster'` idiom (tricksterName).
        it('log lane frames a custom action name, not a hardcoded one', async () => {
            getCombatContext.mockResolvedValue(
                makeCombatMediumContext('Goblin')
            );

            await applyVersatileTrickster(
                makeAction({ name: 'MyFeature' }),
                makePlayerStats(),
                'test-campaign',
                'Goblin'
            );

            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'ability_use',
                characterName: 'TestRogue',
                abilityName: 'MyFeature',
                description: 'Trip attempted on Goblin (secondary target via MyFeature) — Goblin rolled 20 on DEX save (DC 16), succeeded — no effect',
            });
        });

        it('applies Trip at the inclusive Large boundary: append after existing effects, full descriptor/popup/log shape, then evicts the row on save success leaving no prone residue', async () => {
            const blindedRow = { target: 'OldTarget', effect: 'blinded' };
            // A primary-leg Trip row on the SAME target (same option/effect,
            // different source): the eviction filter's source condition is
            // what keeps it alive when the secondary's save succeeds.
            const primaryTripRow = { target: 'Ogre', source: 'TestRogue', option: 'Trip', effect: 'prone' };
            const teStore = installTargetEffectsStore([blindedRow, primaryTripRow]);
            getCombatContext.mockResolvedValue(
                makeCombatMediumContext('Ogre', 'Large')
            );

            const result = await applyVersatileTrickster(
                makeAction(),
                makePlayerStats(),
                'test-campaign',
                'Ogre'
            );

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Versatile Trickster',
                    automationType: 'versatile_trickster',
                    description: 'Versatile Trickster: Trip attempted on Ogre but Ogre succeeded its DEX save (DC 16) — no trip.',
                    automation: { type: 'versatile_trickster' },
                },
            });

            // DG 2026-11-06 improve: the success popup must state the save
            // succeeded and no condition landed — never the old
            // self-contradictory "also applied … no effect" pairing.
            // fixpass#1095: the save-type word states the lane's row-sourced
            // 'DEX' (raw-code idiom) — the prose "Dexterity save" is gone.
            expect(result.payload.description).toContain(
                'succeeded its DEX save'
            );
            expect(result.payload.description).not.toContain('Dexterity save');
            expect(result.payload.description).not.toMatch(
                /also applied.*no effect/
            );

            // Success face (DG 2026-11-06 improve), ordered commit census:
            // append (both seeded rows preserved first), then eviction of ONLY
            // the matching VT Trip row — the other-target row AND the
            // same-target/other-source primary-leg row both survive.
            const teWrites = setRuntimeValue.mock.calls.filter(
                (c) => c[1] === 'targetEffects'
            );
            expect(teWrites).toEqual([
                [
                    'campaign',
                    'targetEffects',
                    [blindedRow, primaryTripRow, { target: 'Ogre', ...TRIP_DESCRIPTOR }],
                    'test-campaign',
                ],
                [
                    'campaign',
                    'targetEffects',
                    [blindedRow, primaryTripRow],
                    'test-campaign',
                ],
            ]);
            expect(teStore.effects).toEqual([blindedRow, primaryTripRow]);

            // No activeConditions write on a succeeded save.
            expect(
                setRuntimeValue.mock.calls.some(
                    (c) => c[1] === 'activeConditions'
                )
            ).toBe(false);

            // Success-face log copy says "attempted", never "applied".
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(
                'test-campaign',
                {
                    type: 'ability_use',
                    characterName: 'TestRogue',
                    abilityName: 'Versatile Trickster',
                    description: 'Trip attempted on Ogre (secondary target via Versatile Trickster) — Ogre rolled 20 on DEX save (DC 16), succeeded — no effect',
                }
            );
        });

        it('blocks Trip on a Huge target with a zero-spend census (guard trips strictly past Large)', async () => {
            getCombatContext.mockResolvedValue(
                makeCombatContext([{ name: 'T-Rex', size: 'Huge' }])
            );

            const result = await applyVersatileTrickster(
                makeAction(),
                makePlayerStats(),
                'test-campaign',
                'T-Rex'
            );

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Versatile Trickster',
                    automationType: 'versatile_trickster',
                    description: '<b>Trip</b> cannot be used on T-Rex: Target is Huge (too large for Trip — only Large or smaller affected).',
                    automation: { type: 'versatile_trickster' },
                },
            });
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            // The refusal short-circuits before any save or store read.
            expect(getRuntimeValue).not.toHaveBeenCalled();
            expect(buildSaveDc).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
        });

        it("evicts through the drain: when the succeeded save leaves the bucket empty, the key is DELETEd — never an [] ghost POST", async () => {
            installTargetEffectsStore();
            getCombatContext.mockResolvedValue(
                makeCombatMediumContext('Goblin')
            );

            const result = await applyVersatileTrickster(
                makeAction(),
                makePlayerStats(),
                'test-campaign',
                'Goblin'
            );

            expect(result.type).toBe('popup');
            // Producer law (targetEffectsBucket, 2026-12-01): the append is the
            // bucket's only te POST; the eviction that drains it to zero rows
            // DELETEs the key outright instead of POSTing [].
            expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', 'test-campaign');
            const teWrites = setRuntimeValue.mock.calls.filter(
                (c) => c[1] === 'targetEffects'
            );
            expect(teWrites).toEqual([
                ['campaign', 'targetEffects', [{ target: 'Goblin', ...TRIP_DESCRIPTOR }], 'test-campaign'],
            ]);
        });

        describe('target lookup fallbacks', () => {
            it.each([
                {
                    label: 'target is not found in creatures array',
                    context: makeCombatContext([{ name: 'OtherCreature', size: 'Small' }]),
                    target: 'UnknownCreature',
                },
                {
                    label: 'combat context is null',
                    context: null,
                    target: 'UnknownTarget',
                },
                {
                    label: 'target has an unrecognised size string',
                    context: makeCombatContext([{ name: 'MysteryBlob', size: 'Medium-ish' }]),
                    target: 'MysteryBlob',
                },
            ])('applies Trip when $label', async ({ context, target }) => {
                getCombatContext.mockResolvedValue(context);

                const result = await applyVersatileTrickster(
                    makeAction(),
                    makePlayerStats(),
                    'test-campaign',
                    target
                );

                expect(result.payload.description).toBe(
                    `Versatile Trickster: Trip attempted on ${target} but ${target} succeeded its DEX save (DC 16) — no trip.`
                );
                expect(setRuntimeValue).toHaveBeenCalledTimes(1);
                expect(setRuntimeValue).toHaveBeenCalledWith(
                    'campaign',
                    'targetEffects',
                    expect.arrayContaining([
                        expect.objectContaining({ target, effect: 'prone' }),
                    ]),
                    'test-campaign'
                );
            });
        });

        it('still returns the popup when the log write rejects', async () => {
            // Persistent (not *Once): beforeEach resetAllMocks restores the
            // factory's resolving implementation for the next test.
            addEntry.mockRejectedValue(new Error('network error'));
            getCombatContext.mockResolvedValue(
                makeCombatMediumContext('Goblin')
            );
            installTargetEffectsStore();

            const result = await applyVersatileTrickster(
                makeAction(),
                makePlayerStats(),
                'test-campaign',
                'Goblin'
            );

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            // The grant itself completed before the log seam failed.
            expect(
                setRuntimeValue.mock.calls.some((c) => c[1] === 'targetEffects')
            ).toBe(true);
        });

        describe('CLA-376 secondary-target save', () => {
            it('dispatches a real DEX save via buildSaveDc + createSaveListener mirroring the primary leg', async () => {
                getCombatContext.mockResolvedValue(
                    makeCombatMediumContext('Thug 2')
                );
                installTargetEffectsStore();

                await applyVersatileTrickster(
                    makeAction(),
                    makePlayerStats(),
                    'test-campaign',
                    'Thug 2'
                );

                expect(buildSaveDc).toHaveBeenCalledWith(
                    expect.objectContaining({ saveDc: 'ability', saveAbility: 'DEX' }),
                    expect.objectContaining({ name: 'TestRogue' })
                );
                expect(createSaveListener).toHaveBeenCalledWith(
                    'test-campaign',
                    expect.objectContaining({
                        targetName: 'Thug 2',
                        saveType: 'DEX',
                        saveDc: 16,
                        dcSuccess: false,
                        saveAbility: 'DEX',
                        attackerName: 'TestRogue',
                        condition: 'prone',
                    })
                );
            });

            it('applies prone on a failed save, deduping existing conditions case-insensitively, and logs the full roll line', async () => {
                createSaveListener.mockReturnValue({
                    promptId: 'p-test',
                    promise: Promise.resolve({ success: false, roll: 5, saveBonus: 2, total: 7 }),
                });
                getCombatContext.mockResolvedValue(
                    makeCombatMediumContext('Thug 2')
                );
                getRuntimeValue.mockImplementation((scope, key) => {
                    if (scope === 'campaign' && key === 'targetEffects') return [];
                    if (scope === 'Thug 2' && key === 'activeConditions') return ['restrained', 'Prone'];
                    return null;
                });

                const result = await applyVersatileTrickster(
                    makeAction(),
                    makePlayerStats(),
                    'test-campaign',
                    'Thug 2'
                );

                // Ordered commit census on the fail face: descriptor append
                // first (no eviction — save failed), then deduped condition
                // write ('Prone' dropped, lowercase 'prone' appended).
                expect(setRuntimeValue.mock.calls).toEqual([
                    [
                        'campaign',
                        'targetEffects',
                        [{ target: 'Thug 2', ...TRIP_DESCRIPTOR }],
                        'test-campaign',
                    ],
                    [
                        'Thug 2',
                        'activeConditions',
                        ['restrained', 'prone'],
                        'test-campaign',
                    ],
                ]);
                expect(result.payload.description).toBe(
                    'Versatile Trickster: Trip also applied to Thug 2 — failed its DEX save (DC 16) and gained the Prone condition.'
                );
                expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                    type: 'ability_use',
                    characterName: 'TestRogue',
                    abilityName: 'Versatile Trickster',
                    description: 'Trip applied to Thug 2 (secondary target via Versatile Trickster) — Thug 2 rolled 5 on DEX save (DC 16), failed — prone condition applied',
                });
            });
        });

        // fixpass#1064 — Ruling #34(i) (owner DECIDED, SESSION 34 ledger #34):
        // the 2024 GENERAL condition-immunity rule (2024 PHB p.28) applied to
        // this lane — a 2024 creature immune to Prone AUTOMATICALLY SUCCEEDS on
        // the Trip option (all-or-nothing per #34(iv): no descriptor append, no
        // save prompt, zero condition writes). The #1040 idiom (the
        // auto-success face: immune save_result row + honest popup) mirrors
        // telekineticThrustHandler's landed gate; the roster rides the 5th arg.
        describe('condition-immunity gate — ruling #34(i) (2024 PHB p.28)', () => {
            it('a 2024 Prone-immune target AUTOMATICALLY SUCCEEDS — no prompt, no descriptor, no activeConditions write, immune save_result row names the DC', async () => {
                isConditionImmune2024.mockResolvedValue(true);
                getCombatContext.mockResolvedValue(
                    makeCombatMediumContext('Goblin')
                );
                installTargetEffectsStore();
                const roster = [{ name: 'Goblin', rules: '2024', immunities: ['prone'] }];

                const result = await applyVersatileTrickster(
                    makeAction(),
                    makePlayerStats(),
                    'test-campaign',
                    'Goblin',
                    roster
                );

                // The oracle is consulted for the Prone condition with the threaded roster.
                expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, roster, 'prone');
                // saveDc is computed BEFORE the gate (pure computation) so the
                // immune save_result row can name the DC.
                expect(buildSaveDc).toHaveBeenCalled();
                // No save prompt armed, ZERO writes (all-or-nothing, #34(iv)).
                expect(createSaveListener).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(deleteRuntimeKey).not.toHaveBeenCalled();
                expect(getRuntimeValue).not.toHaveBeenCalled();
                // ONE log row: the immune save_result success row — never an
                // ability_use "applied" row.
                expect(addEntry).toHaveBeenCalledTimes(1);
                expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                    type: 'save_result',
                    targetName: 'Goblin',
                    saveDc: 16,
                    saveType: 'DEX',
                    success: true,
                    description: 'Goblin automatically succeeds on the save against Versatile Trickster (immune to the Prone condition).',
                }));
                expect(addEntry.mock.calls[0][1].type).toBe('save_result');
                // The honest popup.
                expect(result.payload.description).toBe(
                    'Versatile Trickster: Goblin is immune to the Prone condition and automatically succeeds on the saving throw.'
                );
            });

            it('FALSIFIER: a NON-immune target on a FAILED save IS Prone\'d — the strongest form is preserved', async () => {
                isConditionImmune2024.mockResolvedValue(false);
                createSaveListener.mockReturnValue({
                    promptId: 'p-test',
                    promise: Promise.resolve({ success: false, roll: 5, saveBonus: 2, total: 7 }),
                });
                getCombatContext.mockResolvedValue(
                    makeCombatMediumContext('Goblin')
                );
                getRuntimeValue.mockImplementation((scope, key) => {
                    if (scope === 'campaign' && key === 'targetEffects') return [];
                    if (scope === 'Goblin' && key === 'activeConditions') return [];
                    return null;
                });

                await applyVersatileTrickster(
                    makeAction(),
                    makePlayerStats(),
                    'test-campaign',
                    'Goblin',
                    []
                );

                expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, [], 'prone');
                expect(createSaveListener).toHaveBeenCalledTimes(1);
                // The failed save applies the prone condition (the gate did NOT fire).
                expect(setRuntimeValue).toHaveBeenCalledWith(
                    'Goblin', 'activeConditions', ['prone'], 'test-campaign'
                );
            });

            it('roster-miss (empty roster) degrades honestly through the oracle — the normal save path runs, nothing fabricated either way', async () => {
                // The factory default (false) IS the oracle's roster-miss law:
                // no roster hit is NOT immune — the handler fabricates neither
                // immunity nor non-immunity, it honors the oracle.
                getCombatContext.mockResolvedValue(
                    makeCombatMediumContext('Goblin')
                );
                installTargetEffectsStore();

                const result = await applyVersatileTrickster(
                    makeAction(),
                    makePlayerStats(),
                    'test-campaign',
                    'Goblin',
                    []
                );

                expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, [], 'prone');
                expect(createSaveListener).toHaveBeenCalledTimes(1);
                // fixpass#1095: the save-type word states the lane's
                // row-sourced 'DEX' (raw-code idiom) — the prose "Dexterity
                // save" never reappears in the popup copy.
                expect(result.payload.description).toContain(
                    'succeeded its DEX save'
                );
                expect(result.payload.description).not.toContain('Dexterity save');
            });
        });
    });
});

function makeCombatContext(creatures) {
    return { creatures };
}

function makeCombatMediumContext(name, size = 'Medium') {
    return makeCombatContext([{ name, size }]);
}
