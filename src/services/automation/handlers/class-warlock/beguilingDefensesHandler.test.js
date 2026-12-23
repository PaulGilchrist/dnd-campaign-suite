// @maintained-by-ai 2026-10-15
// Activation sub-lane of the beguilingDefenses pair: covers handle()'s
// activation flow — uses gate (incl. Pact Magic recharge), heal, save-prompt
// creation, popup composition, and the activation ability_use/hp_change logs.
// The save-result listener (promptId guard, lastAttack stamping, psychic
// retaliation, listener teardown) is owned by
// beguilingDefensesHandler.save-results.test.js — not covered here.
// Deterministic: all seams mocked, no game timers.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { handle } from './beguilingDefensesHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn().mockResolvedValue({
        attackEvent: null,
        attackerName: null,
        targetName: null,
        primaryDamage: 0,
        secondaryDamage: 0,
        totalDamage: 0,
        damageTypes: [],
    }),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(),
    createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { findLastAttack } = await import('../../common/damageRollback.js');
const { addEntry } = await import('../../../ui/logService.js');
const { getCombatContext } = await import('../../../rules/combat/damageUtils.js');
const { buildSaveDc, createSaveListener } = await import('../../common/savePrompt.js');
const { applyHealingToTarget } = await import('../../../rules/combat/applyHealing.js');
const { applyDamageToTarget } = await import('../../../rules/combat/applyDamage.js');

const campaignName = 'test-campaign';
const playerName = 'WarlockGirl';

beforeEach(() => {
    vi.clearAllMocks();
});

afterEach(() => {
    vi.restoreAllMocks();
});

// B2-9(b) (owner ruling 2026-12-20): the handler is ruleset-gated — this
// file's fixtures pin the 2024 lane (the pre-ruling behavior), so the factory
// defaults to rules:'2024'. The 5e charm-reflection lane (rules ABSENT → the
// canonical '5e' default, or explicit '5e') is pinned in the B2-9 describe
// below; its save-result listener lane lives in
// beguilingDefensesHandler.save-results.test.js.
function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        abilities: [{ name: 'CHA', bonus: 4 }],
        proficiency: 3,
        rules: '2024',
        ...overrides,
    };
}

// The rules-ABSENT fixture — no `rules` key at all → the handler's canonical
// '5e' default leg (rulesFactory.js:27 idiom). The 5e charm-reflection tests
// use this for the ABSENT-default pin; explicit-'5e' coverage rides
// makePlayerStats({ rules: '5e' }).
function make5ePlayerStats(overrides = {}) {
    return {
        name: playerName,
        abilities: [{ name: 'CHA', bonus: 4 }],
        proficiency: 3,
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    return {
        name: 'Beguiling Defenses',
        automation: {
            type: 'beguiling_defenses',
            saveDc: 15,
            // Disk shape (S260 — 2026-12-23): the 2024 disk row DECLARES
            // uses 1 (the capped face — the fixture default models it). The
            // 2014 disk row declares NO uses key at all (book-verified
            // unlimited — pinned in the S260 unlimited-face describe below).
            // The retired `auto.uses || 1` handler tail is gone, so fixtures
            // carry the declared face like production rows.
            uses: 1,
            // Disk shape (fixpass#1160 S94a no-legacy migration): BOTH disk
            // rows AUTHOR saveType 'WIS' — the retired `auto.saveType || 'WIS'`
            // lane tails are gone (validate-first handle()-entry guard), so
            // fixtures carry the declared face like production rows.
            saveType: 'WIS',
            ...overrides.automation,
        },
        ...overrides,
    };
}

function makeAttackResult(overrides = {}) {
    return {
        attackEvent: overrides.attackEvent ?? null,
        attackerName: overrides.attackerName ?? null,
        targetName: overrides.targetName ?? null,
        primaryDamage: overrides.primaryDamage ?? 0,
        secondaryDamage: overrides.secondaryDamage ?? 0,
        totalDamage: overrides.totalDamage ?? 0,
        damageTypes: overrides.damageTypes ?? [],
    };
}

function makeHitAttack(attacker, target) {
    return makeAttackResult({
        attackEvent: { timestamp: Date.now(), targetName: target, damageTypes: ['Piercing'] },
        attackerName: attacker,
        targetName: target,
        primaryDamage: 20,
        secondaryDamage: 0,
        totalDamage: 20,
        damageTypes: ['Piercing'],
    });
}

function setupHappyPath(attackResult) {
    findLastAttack.mockResolvedValue(attackResult || makeHitAttack('Goblin', playerName));
    getRuntimeValue.mockReturnValue(0);
    getCombatContext.mockResolvedValue({ creatures: [] });
    buildSaveDc.mockReturnValue(15);
    createSaveListener.mockReturnValue({ promptId: 'test-prompt-id' });
    applyHealingToTarget.mockReturnValue({ actualHeal: 10, oldHp: 15, newHp: 25 });
    applyDamageToTarget.mockReturnValue(null);
}

describe('beguilingDefensesHandler', () => {
    describe('no recent attack', () => {
        it('returns popup when no attackEvent or target does not match the player', async () => {
            // Scenario 1: no attackEvent
            findLastAttack.mockResolvedValue(makeAttackResult());
            let result = await handle(makeAction(), makePlayerStats(), campaignName, null, []);
            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No recent attack roll against you found');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();

            vi.clearAllMocks();

            // Scenario 2: attackEvent exists but targetName does not match player
            findLastAttack.mockResolvedValue(makeHitAttack('Goblin', 'OtherPlayer'));
            getRuntimeValue.mockReturnValue(0);
            getCombatContext.mockResolvedValue({ creatures: [] });
            buildSaveDc.mockReturnValue(15);
            createSaveListener.mockReturnValue({ promptId: 'test-prompt-id' });
            applyHealingToTarget.mockReturnValue({ actualHeal: 10, oldHp: 15, newHp: 25 });
            applyDamageToTarget.mockReturnValue(null);

            result = await handle(makeAction(), makePlayerStats(), campaignName, null, []);
            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No recent attack roll against you found');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });
    });

    describe('uses', () => {
        it('returns popup when uses exhausted and pactMagicRecharge is false', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));
            getRuntimeValue.mockImplementation((_name, key) => {
                if (key === 'beguilingDefensesUses') return 1;
                return null;
            });

            const action = makeAction({ automation: { uses: 1, saveType: 'WIS', pactMagicRecharge: false } });
            const result = await handle(action, makePlayerStats(), campaignName, null, []);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('no uses remaining');
            expect(result.payload.description).toContain('Long Rest');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
        });

        it('returns popup when uses exhausted and no pact magic slots available', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));
            getRuntimeValue.mockImplementation((_name, key) => {
                if (key === 'beguilingDefensesUses') return 1;
                if (key === 'spell_slots_level_5') return 0;
                return null;
            });

            const action = makeAction({ automation: { uses: 1, saveType: 'WIS', pactMagicRecharge: true } });
            const result = await handle(action, makePlayerStats({ spellAbilities: { spell_slots_level_5: 2 } }), campaignName, null, []);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('no uses remaining');
            expect(result.payload.description).toContain('No Pact Magic slots available');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
        });

        // S257 census (2026-12-23): the spend lane draws from the universal
        // spell_slots_level_N ladder — the ONE pool the book's pact-slot
        // economy maps to (the landed majority shape: pactMagicUtils, the
        // Hurl/Clairvoyant modals, magicalCunningHandler and the short-rest
        // warlock recovery all read/spend it). The retired raw
        // warlockPactMagic key was a DISTINCT counter — a cross-lane
        // double-dip. Falsifier: the phantom key is never READ and never
        // WRITTEN, even when a stale warlockPactMagic value would say
        // something different from the ladder.
        it('spends a pact magic slot from the ONE ladder pool to restore a use when available', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));
            getRuntimeValue.mockImplementation((_name, key) => {
                if (key === 'beguilingDefensesUses') return 1;
                if (key === 'spell_slots_level_5') return 1; // one of the two lv5 slots already spent on a spell
                if (key === 'warlockPactMagic') return 5; // stale phantom — must NOT steer the restore
                return null;
            });

            const action = makeAction({ automation: { uses: 1, saveType: 'WIS', pactMagicRecharge: true } });
            await handle(action, makePlayerStats({ spellAbilities: { spell_slots_level_5: 2 } }), campaignName, null, []);

            // The ladder pool draws down (2 max, 1 stored → 0 after the spend)
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'spell_slots_level_5', 0, campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'beguilingDefensesUses', 0, campaignName);
            // Double-dip falsifier: the phantom pool is neither read nor spent
            expect(getRuntimeValue).not.toHaveBeenCalledWith(playerName, 'warlockPactMagic', campaignName);
            expect(setRuntimeValue).not.toHaveBeenCalledWith(playerName, 'warlockPactMagic', expect.anything(), campaignName);
        });

        // S257 census (2026-12-23) — the spend-lane pool faces (the landed
        // two-operand read shape: stored ?? data ?? 0).
        it('restore draws the DATA max when the stored slot bucket is absent (the unset baseline flows, rules-true)', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));
            getRuntimeValue.mockImplementation((_name, key) => {
                if (key === 'beguilingDefensesUses') return 1;
                return null; // spell_slots_level_5 absent from the store
            });

            const action = makeAction({ automation: { uses: 1, saveType: 'WIS', pactMagicRecharge: true } });
            await handle(action, makePlayerStats({ spellAbilities: { spell_slots_level_5: 2 } }), campaignName, null, []);

            // The data max (2) flows through the absent stored leg; spend → 1
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'spell_slots_level_5', 1, campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'beguilingDefensesUses', 0, campaignName);
        });

        it('refuses loudly with zero writes on a corrupt stored slot bucket (the readPactSlotSpend fence twin)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            setupHappyPath(makeHitAttack('Goblin', playerName));
            getRuntimeValue.mockImplementation((_name, key) => {
                if (key === 'beguilingDefensesUses') return 1;
                if (key === 'spell_slots_level_5') return 'abc';
                return null;
            });

            const action = makeAction({ automation: { uses: 1, saveType: 'WIS', pactMagicRecharge: true } });
            const result = await handle(action, makePlayerStats({ spellAbilities: { spell_slots_level_5: 2 } }), campaignName, null, []);

            expect(result.type).toBe('popup');
            // A corrupt store is NOT an exhaustion face — the defect copy rides,
            // never the no-slots copy.
            expect(result.payload.description).toContain('could not be used');
            expect(result.payload.description).toContain('spell_slots_level_5');
            expect(result.payload.description).not.toContain('no uses remaining');
            expect(consoleError).toHaveBeenCalledTimes(1);
            // Zero writes: no slot spend, no use restore, no heal, no save
            // listener, no log row.
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            consoleError.mockRestore();
        });

        it('refuses with the no-slots popup when the character data carries no pact slots (the findPactSlotLevel 0 sentinel)', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));
            getRuntimeValue.mockImplementation((_name, key) => {
                if (key === 'beguilingDefensesUses') return 1;
                return null;
            });

            const action = makeAction({ automation: { uses: 1, saveType: 'WIS', pactMagicRecharge: true } });
            // No spellAbilities at all — findPactSlotLevel's 0 sentinel.
            const result = await handle(action, makePlayerStats(), campaignName, null, []);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No Pact Magic slots available');
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it('increments use counter on activation from zero', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));

            await handle(makeAction(), makePlayerStats(), campaignName, null, []);

            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'beguilingDefensesUses', 1, campaignName);
        });

        it('supports configurable uses greater than 1', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));
            getRuntimeValue.mockReturnValue(0);

            const action = makeAction({ automation: { uses: 2, saveType: 'WIS' } });
            const result = await handle(action, makePlayerStats(), campaignName, null, []);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Uses remaining: 1 / 2');
        });

        // ── Corrupt uses bucket (validate-first, NaN-GATE family face) ─────
        // fixpass#842 census FENCE W lane 6: the gate's `?? 0` default leg is
        // provably finite, so a non-finite currentUses is ONLY a corrupt stored
        // bucket (BARE form). Pre-fix the base `currentUses < maxUses` gate was
        // fail-CLOSED on NaN, BUT the Pact Magic branch below spent a slot on
        // the corrupt counter and handed the caller a proceed result whose
        // `currentUses + 1` write landed on the hole. The guard at the gate
        // ENTRY refuses first — zero writes, no slot spend. Finiteness, not
        // typeof.
        it('refuses on a corrupt uses bucket even when a Pact Magic slot is available: defect popup, zero writes, no slot spend (NaN-GATE FENCE W lane 6)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            setupHappyPath(makeHitAttack('Goblin', playerName));
            getRuntimeValue.mockImplementation((_name, key) => {
                if (key === 'beguilingDefensesUses') return 'abc';
                if (key === 'spell_slots_level_5') return 2;
                return null;
            });

            const action = makeAction({ automation: { uses: 1, saveType: 'WIS', pactMagicRecharge: true } });
            const result = await handle(action, makePlayerStats({ spellAbilities: { spell_slots_level_5: 2 } }), campaignName, null, []);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Beguiling Defenses',
                    description: 'Beguiling Defenses could not be used — its stored beguilingDefensesUses counter is invalid. Nothing was spent.',
                    automation: action.automation,
                },
            });
            expect(consoleError).toHaveBeenCalledTimes(1);
            // Zero writes: NO spell_slots_level_5 spend, NO beguilingDefensesUses
            // write (the NaN+1 hole), no heal, no save listener, no log row.
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
        });

        it('refuses on a corrupt uses bucket with the defect copy (not the exhaustion copy) when pactMagicRecharge is false (NaN-GATE FENCE W lane 6)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            setupHappyPath(makeHitAttack('Goblin', playerName));
            getRuntimeValue.mockImplementation((_name, key) => (key === 'beguilingDefensesUses' ? 'abc' : null));

            const action = makeAction({ automation: { uses: 1, saveType: 'WIS', pactMagicRecharge: false } });
            const result = await handle(action, makePlayerStats(), campaignName, null, []);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe('Beguiling Defenses could not be used — its stored beguilingDefensesUses counter is invalid. Nothing was spent.');
            // A corrupt store is NOT an exhaustion face — the base gate's copy
            // must NOT ride the corrupt bucket.
            expect(result.payload.description).not.toContain('no uses remaining');
            expect(consoleError).toHaveBeenCalledTimes(1);
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('flows the 0 default when the uses bucket is unset and increments on activation (NaN-GATE FENCE W lane 6 unset pin)', async () => {
            // The key is genuinely absent — the rules-true `?? 0` baseline flows
            // (0 < 1 → proceed) and the activation spends the use. The UNSET
            // baseline the guard must never refuse.
            setupHappyPath(makeHitAttack('Goblin', playerName));
            getRuntimeValue.mockReturnValue(null);

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null, []);

            expect(result.type).toBe('popup');
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'beguilingDefensesUses', 1, campaignName);
        });

        // No-fallback law (charter Class A — fixpass#1118 S49 face [b]): the
        // retired `auto.uses || 1` gate tail re-fabricated the honest null the
        // builder passes for an undeclared uses face. S260 (book-verified
        // 2026-12-23) split that null: the 2014 row's UNDECLARED cap is the
        // unlimited face (the S260 describe below pins it — never a refusal),
        // while a PRESENT but corrupt declared cap (0 / negative /
        // non-numeric) still refuses LOUDLY at handle() entry — console.error
        // + uses_invalid refusal row + popup — BEFORE the combat read, with
        // ZERO writes (no heal, no save prompt, no slot spend). The 2024 disk
        // row DECLARES uses 1, so the healthy control is the migrated
        // makeAction default (uses: 1, disk shape). The guard sits in handle()
        // so BOTH ruleset lanes share it (the 5e lane's pins ride the same
        // entry).
        it.each([
            ['zero', 0],
            ['negative', -1],
            ['a non-numeric string', 'abc'],
        ])('refuses loudly with zero writes when the automation row uses is %s — the retired `|| 1` fabrication is gone', async (_label, uses) => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const action = makeAction({ automation: { pactMagicRecharge: true, uses } });

                const result = await handle(action, makePlayerStats(), campaignName, null, []);

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Beguiling Defenses',
                        description: "Beguiling Defenses refused: the automation row's use count could not be resolved. Nothing spent.",
                        automation: action.automation,
                    },
                });
                expect(consoleError).toHaveBeenCalledTimes(1);
                expect(consoleError).toHaveBeenCalledWith(
                    '[beguilingDefensesHandler] Refusing — automation row carries no usable uses count (never fabricate):',
                    action.automation,
                );
                // Validate-first: the guard fires BEFORE the combat read.
                expect(findLastAttack).not.toHaveBeenCalled();
                // Zero writes: no use counter, no Pact Magic slot spend, no
                // heal, no save listener, no log row beyond the refusal.
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(createSaveListener).not.toHaveBeenCalled();
                expect(addEntry).toHaveBeenCalledTimes(1);
                expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                    type: 'automation',
                    automationType: 'beguiling_defenses_refused',
                    reason: 'uses_invalid',
                    description: "Beguiling Defenses refused: the automation row's use count could not be resolved Nothing spent.",
                }));
            } finally {
                consoleError.mockRestore();
            }
        });
    });

    // ── S260: the unlimited face — a row that declares NO uses cap ─────────
    // PHB 2014 Archfey 'Beguiling Defenses' carries NO uses/recharge clause
    // (three mirrors: sage5e.wikidot.com/subclass:the-archfey ·
    // tgla.wikidot.com/warlock:archfey · dnd5e.wikidot.com/warlock:archfey —
    // the sibling Fey Presence / Misty Escape / Dark Delirium rows DO carry
    // rest clauses; Beguiling carries none). The 2014 disk row therefore
    // declares no cap keys (the landed no-limit shape — 146 of 156
    // classes.json automation rows carry no uses key), and the gate degrades
    // honestly to UNLIMITED: repeated use passes, NO counter write, NO uses
    // claim. The gate is ROW-driven, not ruleset-driven — a capless row is
    // unlimited on either lane. Mutant: restore the old `maxUses == null`
    // refusal (or a `|| 1` cap tail) → every pin below reddens.
    describe('S260 unlimited face — row declares no uses cap', () => {
        // The 2014 disk shape: no uses key (the landed no-limit shape).
        const UNLIMITED_ROW = { saveDc: 15, saveType: 'WIS' };

        it('2024 lane: undeclared cap proceeds — no refusal, no counter write, no uses claim', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));
            getRuntimeValue.mockReturnValue(null);

            const action = makeAction({ automation: { ...UNLIMITED_ROW } });
            const result = await handle(action, makePlayerStats(), campaignName, null, []);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Attacker: <b>Goblin</b>');
            expect(result.payload.description).not.toContain('Uses remaining');
            expect(result.payload.description).not.toContain('no uses remaining');
            // Zero counter writes — the unlimited face has no counter to spend.
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(createSaveListener).toHaveBeenCalled();
        });

        it('the ticket face: repeated use within a rest period passes — a stale spent bucket cannot refuse the unlimited face, and no counter accumulates', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));
            // The bucket reads spent (1) — leftover from the pre-S260 capped
            // row. The unlimited gate NEVER reads the bucket, so the stale
            // face cannot refuse a use the book grants.
            getRuntimeValue.mockImplementation((_name, key) => (key === 'beguilingDefensesUses' ? 1 : null));

            const action = makeAction({ automation: { ...UNLIMITED_ROW } });
            const first = await handle(action, makePlayerStats(), campaignName, null, []);
            const second = await handle(action, makePlayerStats(), campaignName, null, []);

            expect(first.type).toBe('popup');
            expect(second.type).toBe('popup');
            expect(first.payload.description).not.toContain('no uses remaining');
            expect(second.payload.description).not.toContain('no uses remaining');
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it('the builder\'s honest-absence face (uses: null — what the production built face carries for a capless row) is the same unlimited face', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));
            getRuntimeValue.mockReturnValue(null);

            // The press path delivers the BUILT face (CharReactions ← playerStats
            // .automation.reactions): resolveUsesFace passes a capless row's
            // absence through as uses: null — the production unlimited face.
            // Same honest unlimited face as the raw key-absent row.
            const action = makeAction({ automation: { ...UNLIMITED_ROW, uses: null } });
            const result = await handle(action, makePlayerStats(), campaignName, null, []);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Attacker: <b>Goblin</b>');
            expect(result.payload.description).not.toContain('Uses remaining');
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it('a corrupt bucket cannot refuse the unlimited face either (dead state — the gate never reads it)', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));
            getRuntimeValue.mockImplementation((_name, key) => (key === 'beguilingDefensesUses' ? 'abc' : null));

            const action = makeAction({ automation: { ...UNLIMITED_ROW } });
            const result = await handle(action, makePlayerStats(), campaignName, null, []);

            expect(result.type).toBe('popup');
            expect(result.payload.description).not.toContain('could not be used');
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it('5e lane: the 2014 charm reflection rides the unlimited face — proceeds, no counter write, no uses claim', async () => {
            findLastAttack.mockResolvedValue(makeAttackResult({
                attackEvent: { timestamp: Date.now(), targetName: playerName, rollType: 'save', saveResult: 'failure', saveConditions: ['charmed'] },
                attackerName: 'Dryad',
                targetName: playerName,
            }));
            getRuntimeValue.mockReturnValue(null);
            buildSaveDc.mockReturnValue(16);
            createSaveListener.mockReturnValue({ promptId: '5e-prompt-id' });

            const action = makeAction({ automation: { ...UNLIMITED_ROW } });
            const result = await handle(action, make5ePlayerStats(), campaignName, null, []);

            expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({ targetName: 'Dryad' }));
            expect(result.payload.description).toContain('Charmer: <b>Dryad</b>');
            expect(result.payload.description).not.toContain('Uses remaining');
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });
    });

    // No-fallback law (charter Class A — fixpass#1160 S94a): the retired
    // `auto.saveType || 'WIS'` lane tails are gone. A corrupt row (no authored
    // saveType) refuses LOUDLY at handle() entry — console.error +
    // saveType_missing refusal row + popup — BEFORE the combat read, with ZERO
    // writes (no heal, no save prompt, no slot spend). Both disk rows AUTHOR
    // saveType 'WIS', so every face below is corrupt-only; the healthy control
    // is the migrated makeAction default (saveType: 'WIS', disk shape — the
    // 'save prompt creation' + 'popup result' pins read it byte-identically).
    // The guard sits in handle() so BOTH ruleset lanes share it (the 5e
    // lane's pin rides the B2-9 describe below).
    describe('saveType row face (S94a)', () => {
        it.each([
            ['absent', undefined],
            ['null', null],
            ['empty string', ''],
        ])('refuses loudly with zero writes when the automation row saveType is %s — the retired `|| \'WIS\'` fabrication is gone', async (_label, saveType) => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const action = makeAction({ automation: { uses: 1, saveType } });

                const result = await handle(action, makePlayerStats(), campaignName, null, []);

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Beguiling Defenses',
                        description: "Beguiling Defenses refused: the automation row's saving throw type could not be resolved. Nothing spent.",
                        automation: action.automation,
                    },
                });
                expect(consoleError).toHaveBeenCalledTimes(1);
                expect(consoleError).toHaveBeenCalledWith(
                    '[beguilingDefensesHandler] Refusing — automation row carries no saving throw type (never fabricate):',
                    action.automation,
                );
                // Validate-first: the guard fires BEFORE the combat read.
                expect(findLastAttack).not.toHaveBeenCalled();
                // Zero writes: no use counter, no Pact Magic slot spend, no
                // heal, no save listener, no log row beyond the refusal.
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(createSaveListener).not.toHaveBeenCalled();
                expect(addEntry).toHaveBeenCalledTimes(1);
                expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                    type: 'automation',
                    automationType: 'beguiling_defenses_refused',
                    reason: 'saveType_missing',
                    description: "Beguiling Defenses refused: the automation row's saving throw type could not be resolved Nothing spent.",
                }));
            } finally {
                consoleError.mockRestore();
            }
        });
    });

    // Validate-first guard (charter Class A — fixpass#1166 S100[a]): the
    // retired `attackResult.totalDamage || 0` tail in the 2024 activation lane
    // laundered a corrupt-store NaN into an honest-looking "0 damage" claim on
    // the activation log + popup and armed a 0-stakes retaliation save. The
    // findLastAttack producer ALWAYS authors totalDamage as a number, so a
    // non-finite face is ONLY a corrupt stored lastAttack — the guard refuses
    // loudly (console-only per the refusalLog W13=A developer-guard header —
    // a corrupt store is NOT a rules event), ZERO writes. The healthy zero
    // face (totalDamage 0 proceeds — 'does not heal when no damage dealt') is
    // the byte-identity control; mutant: restore the `|| 0` tail → the corrupt
    // faces proceed and fabricate the 0-damage claims → every assertion reddens.
    describe('corrupt attack record (S100[a])', () => {
        // The producer NEVER authors an absent totalDamage (findLastAttack's
        // contract) — the absent face pins the guard's finiteness coverage
        // against a Number.isNaN narrowing mutant, via the raw record shape
        // (makeAttackResult's `?? 0` fixture default would launder it — the
        // exact laundering the retired tail performed).
        const ABSENT = Symbol('absent');
        it.each([
            ['NaN (the corrupt-store poison the `|| 0` tail laundered)', NaN],
            ['absent (finiteness-coverage pin)', ABSENT],
        ])('refuses loudly with zero writes when the attack record totalDamage is %s', async (_label, totalDamage) => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const attackResult = makeAttackResult({
                    attackEvent: { timestamp: Date.now(), targetName: playerName, damageTypes: ['Piercing'] },
                    attackerName: 'Goblin',
                    targetName: playerName,
                    totalDamage,
                    damageTypes: ['Piercing'],
                });
                if (totalDamage === ABSENT) delete attackResult.totalDamage;
                findLastAttack.mockResolvedValue(attackResult);
                getRuntimeValue.mockReturnValue(0);
                getCombatContext.mockResolvedValue({ creatures: [] });
                buildSaveDc.mockReturnValue(15);
                createSaveListener.mockReturnValue({ promptId: 'test-prompt-id' });
                applyHealingToTarget.mockReturnValue({ actualHeal: 10, oldHp: 15, newHp: 25 });

                const action = makeAction();
                const result = await handle(action, makePlayerStats(), campaignName, null, []);

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Beguiling Defenses',
                        description: 'Beguiling Defenses could not be used — the recent attack record carries no usable damage total. Nothing was spent.',
                        automation: action.automation,
                    },
                });
                expect(consoleError).toHaveBeenCalledTimes(1);
                // Zero writes: no use counter, no heal, no save listener, and
                // NO refusal row (a corrupt store is a developer guard —
                // console-only, the uses-gate NaN-GATE twin's shape).
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(createSaveListener).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleError.mockRestore();
            }
        });
    });

    describe('healing', () => {
        it('heals warlock for half the attack damage', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));

            await handle(makeAction(), makePlayerStats(), campaignName, null, []);

            expect(applyHealingToTarget).toHaveBeenCalledWith(
                expect.any(Object),
                playerName,
                10, // Math.floor(20 / 2)
                campaignName
            );
        });

        it('does not heal when no combat context', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));
            getCombatContext.mockResolvedValue(null);

            await handle(makeAction(), makePlayerStats(), campaignName, null, []);

            expect(applyHealingToTarget).not.toHaveBeenCalled();
        });

        it('does not heal when no damage dealt', async () => {
            findLastAttack.mockResolvedValue(makeAttackResult({
                attackEvent: { timestamp: Date.now(), targetName: playerName },
                attackerName: 'Goblin',
                targetName: playerName,
                totalDamage: 0,
                damageTypes: [],
            }));
            getRuntimeValue.mockReturnValue(0);
            getCombatContext.mockResolvedValue({ creatures: [] });
            buildSaveDc.mockReturnValue(15);
            createSaveListener.mockReturnValue({ promptId: 'test-prompt-id' });

            await handle(makeAction(), makePlayerStats(), campaignName, null, []);

            expect(applyHealingToTarget).not.toHaveBeenCalled();
        });
    });

    describe('save prompt creation', () => {
        it('calls buildSaveDc and creates save listener with correct config', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));

            const action = makeAction();
            await handle(action, makePlayerStats(), campaignName, null, []);

            expect(buildSaveDc).toHaveBeenCalledWith(action.automation, expect.any(Object));
            expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                saveType: 'WIS',
                saveDc: 15,
            }));
        });

        it('uses custom saveType from automation config', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));

            // Disk shape (S49 face [b] + #1160 S94a migrations): makeAction's
            // automation override REPLACES the merged default, so the override
            // carries the declared faces (uses + saveType) like every
            // production row.
            const action = makeAction({ automation: { uses: 1, saveType: 'CHA' } });
            await handle(action, makePlayerStats(), campaignName, null, []);

            expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                saveType: 'CHA',
            }));
        });

        it('resolves attacker from combat context or falls back to attackerName or "Attacker"', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));
            getCombatContext.mockResolvedValue({
                creatures: [{ name: 'Orc', targetName: playerName }],
            });
            await handle(makeAction(), makePlayerStats(), campaignName, null, []);
            expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                targetName: 'Orc',
            }));

            vi.clearAllMocks();
            setupHappyPath(makeHitAttack('Goblin', playerName));
            getCombatContext.mockResolvedValue({ creatures: [] });
            await handle(makeAction(), makePlayerStats(), campaignName, null, []);
            expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                targetName: 'Goblin',
            }));

            vi.clearAllMocks();
            findLastAttack.mockResolvedValue(makeAttackResult({
                attackEvent: { timestamp: Date.now(), targetName: playerName },
                attackerName: null,
                targetName: playerName,
            }));
            getRuntimeValue.mockReturnValue(0);
            getCombatContext.mockResolvedValue(null);
            buildSaveDc.mockReturnValue(15);
            createSaveListener.mockReturnValue({ promptId: 'test-prompt-id' });
            await handle(makeAction(), makePlayerStats(), campaignName, null, []);
            expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                targetName: 'Attacker',
            }));
        });
    });

    describe('popup result', () => {
        it('returns popup with correct metadata, description, and feature name fallback', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));

            let result = await handle(makeAction(), makePlayerStats(), campaignName, null, []);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Beguiling Defenses');
            expect(result.payload.saveType).toBe('WIS');
            expect(result.payload.saveDc).toBe(15);
            expect(result.payload.damageType).toBe('Psychic');
            expect(result.payload.targetName).toBe('Goblin');
            expect(result.payload.description).toContain('Attacker: <b>Goblin</b>');
            expect(result.payload.description).toContain('Attack dealt <b>20</b> damage');
            expect(result.payload.description).toContain('Damage Halved');
            expect(result.payload.description).toContain('heal for <b>10</b> HP');
            expect(result.payload.description).toContain('Psychic Retaliation');
            expect(result.payload.description).toContain('Psychic damage');
            expect(result.payload.description).toContain('Uses remaining: 0 / 1');
            expect(result.payload.description).not.toMatch(/^<b>Beguiling Defenses<\/b>/);

            vi.clearAllMocks();
            setupHappyPath(makeHitAttack('Goblin', playerName));

            const action = makeAction({ name: null });
            result = await handle(action, makePlayerStats(), campaignName, null, []);

            expect(result.payload.name).toBe('Beguiling Defenses');
        });

        it('handles healResult without actualHeal property', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));
            applyHealingToTarget.mockReturnValue({ oldHp: 15, newHp: 25 });

            await handle(makeAction(), makePlayerStats(), campaignName, null, []);

            expect(addEntry).not.toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'hp_change',
            }));
        });

        // #1158 S92: the popup claim carries NO type word on a typeless record
        // (the same honest-absence lineage as the log-entry pin — same row
        // class → same claims). Mutant: restore the 'unknown' tail →
        // 'damage (unknown).' → the assertions redden.
        it('typeless attack record: popup claim carries no type word (no fabricated "unknown")', async () => {
            setupHappyPath(makeAttackResult({
                attackEvent: { timestamp: Date.now(), targetName: playerName, damageTypes: [] },
                attackerName: 'Goblin',
                targetName: playerName,
                totalDamage: 20,
                damageTypes: [],
            }));

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null, []);

            expect(result.payload.description).toContain('Attack dealt <b>20</b> damage.');
            expect(result.payload.description).not.toContain('unknown');
            expect(result.payload.description).not.toContain('()');
        });
    });

    describe('log entries', () => {
        it('logs ability_use and hp_change entries with correct fields on activation', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));

            await handle(makeAction(), makePlayerStats(), campaignName, null, []);

            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'ability_use',
                characterName: playerName,
                abilityName: 'Beguiling Defenses',
                targetName: 'Goblin',
                promptId: 'test-prompt-id',
                timestamp: expect.any(Number),
            }));

            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'hp_change',
                targetName: playerName,
                delta: 10,
                isHealing: true,
                sourceName: 'Beguiling Defenses',
            }));

            const abilityUseCall = addEntry.mock.calls.find(
                call => call[1].type === 'ability_use' && call[1].abilityName === 'Beguiling Defenses'
            );
            expect(abilityUseCall[1].description).toContain('Attack dealt 20 damage');
            expect(abilityUseCall[1].description).toContain('Piercing');
            expect(abilityUseCall[1].description).toContain('healed for 10 HP');
            expect(abilityUseCall[1].description).toContain('take 10 Psychic damage');
        });

        // #1158 S92 (Class C — the #1152[a]/#1142 typeWord honest-absence
        // lineage, #1154's array adaptation): the fabricated 'unknown' label
        // is RETIRED. Typeless faces (the #668 canonical [] stamp + the
        // degenerate [null] — both LIVE via the #1138-deferred prose-only
        // rows) claim the damage with NO type word and NO empty parens.
        // Mutant: restore the 'unknown' tail → 'damage (unknown).' → the
        // not.toContain assertions redden.
        it.each([
            ['canonical [] stamp', []],
            ['degenerate [null] array', [null]],
        ])('typeless attack record (%s): activation log claim carries no type word', async (_label, damageTypes) => {
            setupHappyPath(makeAttackResult({
                attackEvent: { timestamp: Date.now(), targetName: playerName, damageTypes },
                attackerName: 'Goblin',
                targetName: playerName,
                totalDamage: 20,
                damageTypes,
            }));

            await handle(makeAction(), makePlayerStats(), campaignName, null, []);

            const abilityUseCall = addEntry.mock.calls.find(
                call => call[1].type === 'ability_use' && call[1].abilityName === 'Beguiling Defenses'
            );
            expect(abilityUseCall[1].description).toContain('Attack dealt 20 damage.');
            expect(abilityUseCall[1].description).not.toContain('unknown');
            expect(abilityUseCall[1].description).not.toContain('()');
        });

        it('handles activation addEntry rejection without throwing', async () => {
            setupHappyPath(makeHitAttack('Goblin', playerName));
            const errorSpy = vi.spyOn(console, 'error');
            // Reject only the activation ability_use entry — the heal's
            // hp_change entry resolves, so the rejection lands exactly where
            // this test claims (handle()'s final activation log).
            addEntry.mockImplementation((_campaign, entry) =>
                entry && entry.type === 'ability_use'
                    ? Promise.reject(new Error('log error'))
                    : Promise.resolve()
            );

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null, []);

            expect(result.type).toBe('popup');
            expect(createSaveListener).toHaveBeenCalled();
            // Heal still logged successfully before the rejected activation entry.
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'hp_change',
            }));
            // Exactly one rejection (activation only) surfaced as one error log.
            expect(errorSpy).toHaveBeenCalledTimes(1);
            expect(errorSpy).toHaveBeenCalledWith(
                '[beguilingDefenses] Error:',
                expect.any(Error),
            );
            errorSpy.mockRestore();
        });

    });

    // B2-9(b) (owner ruling 2026-12-20) — the 2014 charm-reflection lane for
    // 5e characters (rules ABSENT → the canonical '5e' default per
    // rulesFactory.js:27, or explicit '5e'). PHB 2014 Archfey 10: a creature
    // that attempts to charm you → your Reaction turns the charm back on it —
    // WIS save vs your warlock spell DC or Charmed by you for 1 minute or
    // until it takes any damage. Trigger evidence: the save lane stamps the
    // charm attempt's condition onto lastAttack.saveConditions (the
    // countercharm/beguilingTwist precedent face). The resolution listener
    // (charm application + clock) is pinned in the save-results file.
    describe('B2-9(b) 5e charm reflection activation', () => {
        const charmAttempt = (overrides = {}) => makeAttackResult({
            attackEvent: { timestamp: Date.now(), targetName: playerName, rollType: 'save', saveResult: 'failure', saveConditions: ['charmed'] },
            attackerName: 'Dryad',
            targetName: playerName,
            ...overrides,
        });

        function setup5e(attackResult) {
            findLastAttack.mockResolvedValue(attackResult || charmAttempt());
            getRuntimeValue.mockReturnValue(0);
            buildSaveDc.mockReturnValue(16);
            createSaveListener.mockReturnValue({ promptId: '5e-prompt-id' });
        }

        it('charm attempt → reflection save prompt against the charmer (rules ABSENT → 5e default)', async () => {
            setup5e();
            const action = makeAction();
            const result = await handle(action, make5ePlayerStats(), campaignName, null, []);

            expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                targetName: 'Dryad',
                saveType: 'WIS',
                saveDc: 16,
            }));
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'beguilingDefensesUses', 1, campaignName);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'ability_use',
                characterName: playerName,
                abilityName: 'Beguiling Defenses',
                targetName: 'Dryad',
                promptId: '5e-prompt-id',
            }));
            expect(result.payload.name).toBe('Beguiling Defenses');
            expect(result.payload.targetName).toBe('Dryad');
            expect(result.payload.description).toContain('Charmer: <b>Dryad</b>');
            // No heal — the 2014 reflection is a save + charm, not damage halving.
            expect(applyHealingToTarget).not.toHaveBeenCalled();
        });

        it('explicit rules:"5e" — same charm-reflection lane', async () => {
            setup5e();
            await handle(makeAction(), makePlayerStats({ rules: '5e' }), campaignName, null, []);
            expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({ targetName: 'Dryad' }));
        });

        it('no recent event → refusal, zero writes', async () => {
            findLastAttack.mockResolvedValue(makeAttackResult());
            getRuntimeValue.mockReturnValue(0);

            const result = await handle(makeAction(), make5ePlayerStats(), campaignName, null, []);

            expect(result.payload.description).toContain('No recent charm attempt against you found');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('last event targeted someone else → refusal, zero writes', async () => {
            setup5e(makeAttackResult({
                attackEvent: { timestamp: Date.now(), targetName: 'OtherPlayer', rollType: 'save', saveConditions: ['charmed'] },
                attackerName: 'Dryad',
                targetName: 'OtherPlayer',
            }));

            const result = await handle(makeAction(), make5ePlayerStats(), campaignName, null, []);

            expect(result.payload.description).toContain('No recent charm attempt against you found');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('last event was not a charm attempt → refusal, zero writes', async () => {
            setup5e(charmAttempt({
                attackEvent: { timestamp: Date.now(), targetName: playerName, rollType: 'save', saveResult: 'failure', saveConditions: ['frightened'] },
            }));

            const result = await handle(makeAction(), make5ePlayerStats(), campaignName, null, []);

            expect(result.payload.description).toContain('was not a charm attempt');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('charm attempt with no attackerName → loud refusal naming the defect, zero writes', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            setup5e(charmAttempt({ attackerName: null }));

            const result = await handle(makeAction(), make5ePlayerStats(), campaignName, null, []);

            expect(errorSpy).toHaveBeenCalledWith(
                '[beguilingDefenses] Refusing Beguiling Defenses — the charm attempt record carries no attackerName:',
                playerName
            );
            expect(result.payload.description).toContain('no identifiable creature');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            errorSpy.mockRestore();
        });

        it('uses exhausted → refusal before any write (shared gate)', async () => {
            setup5e();
            getRuntimeValue.mockImplementation((_name, key) => (key === 'beguilingDefensesUses' ? 1 : null));

            const action = makeAction({ automation: { uses: 1, saveType: 'WIS', pactMagicRecharge: false } });
            const result = await handle(action, make5ePlayerStats(), campaignName, null, []);

            expect(result.payload.description).toContain('no uses remaining');
            expect(createSaveListener).not.toHaveBeenCalled();
        });

        // fixpass#1160 S94a: the saveType entry guard is LANE-SHARED — the 5e
        // charm-reflection lane refuses the same corrupt row before any write
        // (the guard sits in handle(), before the ruleset dispatch). Mutant:
        // restore either `|| 'WIS'` lane tail → the 5e lane proceeds and
        // fabricates WIS → every assertion below reddens.
        it('corrupt row without saveType → shared entry guard refuses before any write (5e lane)', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            setup5e();

            const action = makeAction({ automation: { uses: 1, saveType: undefined } });
            const result = await handle(action, make5ePlayerStats(), campaignName, null, []);

            expect(result.payload.description).toContain("saving throw type could not be resolved");
            expect(errorSpy).toHaveBeenCalledWith(
                '[beguilingDefensesHandler] Refusing — automation row carries no saving throw type (never fabricate):',
                action.automation,
            );
            // Validate-first: the guard fires BEFORE the combat read.
            expect(findLastAttack).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            // The refusal row is the ONLY log row.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'beguiling_defenses_refused',
                reason: 'saveType_missing',
            }));
            errorSpy.mockRestore();
        });
    });
});

// ── Disk-row census: the pactMagicRecharge ruleset split (S254 —
// data-vs-book divergence, filed 2026-12-23) + the S260 uses-cap drop ────
// The field arms the uses-gate's pact-slot restore arm (gateBeguilingUses —
// the shared gate BOTH activation lanes call: the 2024 retaliation lane and
// the 5e charm-reflection lane). BOOK LAW per row:
//   PHB 2014, The Archfey 10 'Beguiling Defenses' (mirrors:
//   sage5e.wikidot.com/subclass:the-archfey + tgla.wikidot.com/warlock:archfey,
//   both quoting the PHB): "...The creature must succeed on a Wisdom saving
//   throw against your warlock spell save DC or be charmed by you for 1 minute
//   or until the creature takes any damage." — NO uses clause AND NO slot
//   clause (unlike the sibling Fey Presence / Misty Escape / Dark Delirium
//   rows, which DO carry rest clauses). S254 flipped pactMagicRecharge to
//   FALSE; the row's uses/recharge model was reported as a follow-on — and
//   that follow-on LANDED as S260 (book-verified 2026-12-23, third mirror
//   dnd5e.wikidot.com/warlock:archfey): the 2014 row now declares NO cap keys
//   at all (the landed no-limit shape — key absence; 146 of 156 classes.json
//   automation rows carry no uses key). The S254 "slot arm NOT armed" intent
//   is carried structurally: with no declared cap the gate's pact-slot arm is
//   unreachable on this row.
//   PHB 2024, Archfey Patron 10 (aidedd.org/en/warlock-2024): "Once you use
//   this Reaction, you can't use it again until you finish a Long Rest unless
//   you expend a Pact Magic spell slot (no action required) to restore your
//   use of it." — the slot lane IS granted → the 2024 row stays TRUE.
describe('disk rows — pactMagicRecharge ruleset split (S254) + S260 unlimited 2014 row', () => {
    it('the 2014 Archfey Beguiling Defenses row declares NO cap keys — its book text carries NO uses, NO slot, NO rest clause (S260)', () => {
        const row = JSON.parse(readFileSync('public/data/classes.json', 'utf8'))
            .find((c) => c.name === 'Warlock')
            .subclasses.find((s) => s.name === 'The Archfey')
            .class_levels.find((l) => l.level === 10)
            .features.find((f) => f.name === 'Beguiling Defenses');

        const auto = row.automation.find((a) => a.type === 'beguiling_defenses');
        // S260: the cap keys are GONE — the landed no-limit shape (key
        // absence). Strongest form of the S254 "not armed" intent: an
        // unreachable arm, not a disarmed one.
        expect(auto.uses).toBeUndefined();
        expect(auto.recharge).toBeUndefined();
        expect(auto.pactMagicRecharge).toBeUndefined();
        expect(row.description).not.toMatch(/Pact Magic/i);
        expect(row.description).not.toMatch(/long rest/i);
    });

    it('the 2024 Archfey Patron Beguiling Defenses row carries pactMagicRecharge true — the 2024 book grants the slot restore', () => {
        const row = JSON.parse(readFileSync('public/data/2024/classes.json', 'utf8'))
            .find((c) => c.name === 'Warlock')
            .majors.find((m) => m.name === 'Archfey Patron')
            .features.find((f) => f.name === 'Beguiling Defenses');

        const auto = row.automation.find((a) => a.type === 'beguiling_defenses');
        expect(auto.pactMagicRecharge).toBe(true);
        expect(row.description).toContain('expend Pact Magic spell slot');
    });
});
