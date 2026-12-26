// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Spell Thief reaction handler (CLA-325). Fully mocked runtime/log/save-prompt/
// combat-context — deterministic, no timers, Date.now frozen. Full-shape census pins:
// refusal family (spend nothing, exactly one refusal log entry), success and failure
// commit censuses (exact addEntry/setRuntimeValue mock.calls arrays in write ORDER).
// Trigger-gate faces: every refusal branch plus the two gate-PASS faces (AoE
// affectedTargets, saveType/saveDc-pair stamp). Block advisory wording pinned for BOTH
// caster faces (monster = GM-enforced note, player = plain note). saveType interpolation
// pins (backlog run2#1749): a synthetic non-INT automation row drives the
// listener/description bytes; stock INT rows stay unchanged. The old 'missing
// automation.saveType defaulting to INT' blessing row is FLIPPED by fixpass#1216 S134
// (no-fallback law, charter Class A) into the loud-refusal pin. Consumer key contract
// (isBlockedBySpellThief/hasStolenSpell) pinned here; long-rest recharge lives in
// restRules-longRest tests, discovery in postCastRiderService tests, stolen-spell
// injection in spellCalc tests.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle, isBlockedBySpellThief, hasStolenSpell } from './spellThiefHandler.js';
import { makeAction, makePlayerStats } from './spellThief.test-utils.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));
vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(),
    createSaveListener: vi.fn(),
}));
vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));
vi.mock('../../common/damageRollback.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, rollbackSpellEffects: vi.fn() };
});

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../ui/logService.js');
const { buildSaveDc, createSaveListener } = await import('../../common/savePrompt.js');
const { getCombatContext } = await import('../../../rules/combat/damageUtils.js');
const { rollbackSpellEffects } = await import('../../common/damageRollback.js');

const CAMPAIGN = 'test-campaign';
const THIEF = 'FighterRogue';
const NOW = 1700000000000;
const COMBAT = {
    creatures: [{ name: 'Goblin' }, { name: 'Wizard' }, { name: 'HiddenAttacker' }, { name: 'Orc' }],
    round: 1,
};
const ROLLBACK_NOTHING = { targetsHealed: 0, conditionsRemoved: [], effectsRemoved: 0, damageHealed: 0 };

beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    getCombatContext.mockResolvedValue(COMBAT);
    rollbackSpellEffects.mockResolvedValue(ROLLBACK_NOTHING);
});

// CLA-325 trigger gate: handler refuses unless lastAttack is a spell-origin cast by
// another creature that targeted the thief. This stamp satisfies the gate by default.
function spellCastStamp(overrides = {}) {
    return {
        attackerName: 'Goblin',
        targetName: THIEF,
        rollType: 'spell-save',
        saveType: 'DEX',
        saveDc: 13,
        isSpellDamage: true,
        actualDamage: 7,
        primaryDamage: 7,
        affectedTargets: [THIEF],
        ...overrides,
    };
}

// The campaign `lastAttack` stub lives here (findLastAttack reads it via the mocked
// runtime); every other runtime key reads as null unless a test layers its own impl.
function mockUses(uses, lastAttack) {
    getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'spellThiefUses') return uses;
        if (name === 'campaign' && key === 'lastAttack') return lastAttack !== undefined ? lastAttack : spellCastStamp();
        return null;
    });
}

function mockSave(saveResult) {
    createSaveListener.mockReturnValue({ promptId: 'test-prompt-id', promise: Promise.resolve(saveResult) });
}

const SUCCESS_SAVE = { success: true, roll: 12, total: 16, saveBonus: 4 };
const FAILURE_SAVE = { success: false, roll: 5, total: 9, saveBonus: 4 };

// W13=A conversion (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet idiom):
// the fleet <feature-slug>_refused row — machine `reason` token + abilityName +
// 'Nothing spent.' description (twin: tacticalMindHandler.test.js expectRefusal).
const refusalLog = (reason, why) => [CAMPAIGN, {
    type: 'automation',
    automationType: 'spell_thief_refused',
    reason,
    characterName: THIEF,
    abilityName: 'Spell Thief',
    description: `Spell Thief refused: ${why} Nothing spent.`,
    timestamp: NOW,
}];

const promptLog = (dc = 13) => [CAMPAIGN, {
    type: 'ability_use',
    characterName: THIEF,
    abilityName: 'Spell Thief',
    description: `FighterRogue used Spell Thief — Goblin must make INT save (DC ${dc}) or lose the spell.`,
}];

const rollLog = (dc, saveResult, save, formula, saveType = 'INT') => [CAMPAIGN, {
    type: 'roll',
    name: 'Spell Thief',
    characterName: THIEF,
    rollType: 'save-damage',
    targetName: 'Goblin',
    saveDc: dc,
    saveType,
    saveResult,
    total: save.total,
    rolls: [save.roll],
    bonus: save.saveBonus,
    formula,
    timestamp: NOW,
}];

const abilityLog = (description) => [CAMPAIGN, {
    type: 'ability_use',
    characterName: THIEF,
    abilityName: 'Spell Thief',
    description,
}];

describe('spellThiefHandler', () => {
    it.each([0, -1])('refuses with %i uses remaining and spends/logs nothing', async (uses) => {
        mockUses(uses);
        const action = makeAction();

        const result = await handle(action, makePlayerStats(), CAMPAIGN, null);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Spell Thief',
                description: 'Spell Thief has no uses remaining. Recharges after a Long Rest.',
                automation: action.automation,
            },
        });
        expect(addEntry).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(rollbackSpellEffects).not.toHaveBeenCalled();
    });

    // ── Corrupt uses bucket (validate-first, NaN-GATE family face) ───
    // fixpass#18 idiom (revivificationHandler run2#1831 precedent): `Number()`
    // coercion turns a non-numeric bucket into NaN, `NaN <= 0` is FALSE — pre-fix
    // the gate PASSED and the decrement wrote NaN into the runtime store.
    // Validate-first (gateSpellThiefUses, #360 extraction): loud console.error,
    // the exhaustion popup, ZERO writes, no refusal-log row (a corrupt store is
    // NOT a W13 row). Finite faces untouched.
    // Two coercion faces suffice: 'abc', {} and NaN all coerce to NaN through
    // Number() and land on the SAME Number.isFinite branch; Infinity pins the
    // finiteness check itself (not merely a NaN check).
    it.each([
        ['a non-numeric string', 'abc'],
        ['an infinite number', Infinity],
    ])('refuses loudly with zero writes when spellThiefUses is %s', async (_label, corrupt) => {
        mockUses(corrupt);
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Spell Thief',
                    description: 'Spell Thief has no uses remaining. Recharges after a Long Rest.',
                    automation: makeAction().automation,
                },
            });
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[spellThiefHandler] Refusing uses spend — stored uses bucket is not a finite number:',
                'FighterRogue', 'spellThiefUses', corrupt,
            );
            expect(addEntry).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(rollbackSpellEffects).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('finite coercion faces are untouched: a numeric-string bucket still decrements by exactly one, silently', async () => {
        // The guard checks FINITENESS, not typeof — '1' coerces finite and must
        // ride the historical path exactly (no over-refusal).
        mockUses('1');
        buildSaveDc.mockReturnValue(13);
        mockSave(SUCCESS_SAVE);
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await handle(makeAction(), makePlayerStats(), CAMPAIGN, null);

            expect(setRuntimeValue.mock.calls).toEqual([[THIEF, 'spellThiefUses', 0, CAMPAIGN]]);
            expect(consoleErrorSpy).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    describe('CLA-325 trigger-gate refusals', () => {
        // Refusal family: each gate branch returns the refusal popup, logs exactly one
        // fleet `automation`/`spell_thief_refused` row (machine reason token +
        // 'Nothing spent.'), and touches no runtime write, no save prompt, no rollback.
        it.each([
            ['no combat summary',
                () => { mockUses(1); getCombatContext.mockResolvedValue(null); },
                'Spell Thief requires an active combat. Select a creature in combat and try again.',
                'no_active_combat',
                'requires an active combat — select a creature in combat and try again.'],
            ['no recent attack',
                () => mockUses(1, null),
                'Spell Thief — no recent spell cast to respond to.',
                'no_recent_spell',
                'no recent spell cast to respond to.'],
            ['last attack was a weapon attack',
                () => mockUses(1, { attackerName: 'Goblin', targetName: THIEF, rollType: 'attack', saveType: null, saveDc: null, isSpellDamage: false, actualDamage: 5 }),
                'Spell Thief — the most recent attack was not a spell cast. No spell to steal.',
                'not_a_spell',
                'the most recent attack was not a spell cast — no spell to steal.'],
            ['thief cast the spell themselves',
                () => mockUses(1, spellCastStamp({ attackerName: THIEF })),
                "Spell Thief responds to another creature's spell — you cannot steal from yourself.",
                'own_spell',
                'responds to another creature\'s spell — you cannot steal from yourself.'],
            ['unidentifiable caster',
                () => mockUses(1, spellCastStamp({ attackerName: null })),
                'Spell Thief — could not identify the spellcaster.',
                'caster_unidentified',
                'could not identify the spellcaster.'],
            ['spell did not target the thief',
                () => mockUses(1, spellCastStamp({ targetName: 'Orc', affectedTargets: ['Orc'] })),
                'Spell Thief — the most recent spell did not target you.',
                'not_target_of_last_attack',
                'the most recent spell did not target you.'],
            ['caster is not in combat',
                () => mockUses(1, spellCastStamp({ attackerName: 'FarAwayCaster' })),
                'Spell Thief — FarAwayCaster is not in combat.',
                'caster_not_in_combat',
                'FarAwayCaster is not in combat.'],
        ])('refuses for %s and spends nothing', async (_label, setup, description, reason, why) => {
            setup();
            buildSaveDc.mockReturnValue(13);
            const action = makeAction({ casterName: null });

            const result = await handle(action, makePlayerStats(), CAMPAIGN, null);

            expect(result).toEqual({
                type: 'popup',
                payload: { type: 'automation_info', name: 'Spell Thief', description, automation: action.automation },
            });
            expect(addEntry.mock.calls).toEqual([refusalLog(reason, why)]);
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(rollbackSpellEffects).not.toHaveBeenCalled();
        });

        it('passes the target gate when the thief is one of several AoE affected targets', async () => {
            mockUses(1, spellCastStamp({ attackScope: 'aoe', targetName: null, affectedTargets: ['DivinationWizard', THIEF] }));
            buildSaveDc.mockReturnValue(14);
            mockSave(SUCCESS_SAVE);

            const result = await handle(makeAction({ casterName: null }), makePlayerStats(), CAMPAIGN, null);

            expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, { targetName: 'Goblin', saveType: 'INT', saveDc: 14 });
            expect(result.payload.description).toBe('Goblin succeeded on INT save (DC 14). Spell Thief has no effect.');
        });

        // isSpellOrigin's third leg: a save-attack stamp carrying ONLY a
        // saveType/saveDc pair (no rollType, no isSpellDamage) is still a spell
        // origin — the production face the handler comment documents for
        // monster-card save attacks. Mutant: drop the leg → 'not_a_spell' refusal.
        it('passes the spell-origin gate on a saveType/saveDc pair alone', async () => {
            mockUses(1, { attackerName: 'Goblin', targetName: THIEF, saveType: 'CON', saveDc: 15, actualDamage: 9 });
            buildSaveDc.mockReturnValue(13);
            mockSave(FAILURE_SAVE);

            const result = await handle(makeAction({ casterName: null }), makePlayerStats(), CAMPAIGN, null);

            expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, { targetName: 'Goblin', saveType: 'INT', saveDc: 13 });
            expect(result.payload.description).toContain('failed INT save');
        });
    });

    describe('save flow commit censuses', () => {
        it.each([
            [{ ...SUCCESS_SAVE }, '1d20+4'],
            // saveBonus 0 renders a bare 1d20 formula with bonus pinned at 0
            [{ success: true, roll: 12, total: 12, saveBonus: 0 }, '1d20'],
        ])('defaults uses to 1 when unset and commits the full success sequence (formula %s)', async (save, formula) => {
            mockUses(undefined);
            buildSaveDc.mockReturnValue(13);
            mockSave(save);
            const action = makeAction();

            const result = await handle(action, makePlayerStats(), CAMPAIGN, null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Spell Thief',
                    description: 'Goblin succeeded on INT save (DC 13). Spell Thief has no effect.',
                    automation: action.automation,
                },
                resolved: true, // ledger #21 Design I — save resolved + uses spent (committed use); resolution-leg pin
            });
            expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, { targetName: 'Goblin', saveType: 'INT', saveDc: 13 });
            expect(setRuntimeValue.mock.calls).toEqual([[THIEF, 'spellThiefUses', 0, CAMPAIGN]]);
            expect(addEntry.mock.calls).toEqual([
                promptLog(),
                rollLog(13, 'success', save, formula),
                abilityLog('Goblin succeeded on INT save (DC 13). Spell Thief has no effect.'),
            ]);
            expect(rollbackSpellEffects).not.toHaveBeenCalled();
        });

        it.each([
            ['rolled-back damage, conditions and effects',
                { targetsHealed: 1, conditionsRemoved: ['frightened'], effectsRemoved: 2, damageHealed: 9 },
                'Goblin failed INT save (DC 13). Spell negated. 9 HP restored, 1 condition(s) and 2 effect(s) rolled back. FighterRogue steals Burning Hands for 8 hours.',
                "Spell Thief negated 'Burning Hands' — 9 HP restored, 1 condition(s) removed, 2 target effect(s) cleared."],
            ['nothing left to roll back',
                ROLLBACK_NOTHING,
                'Goblin failed INT save (DC 13). Spell negated. FighterRogue steals Burning Hands for 8 hours.',
                null],
        ])('commits the full steal sequence on a failed save with %s', async (_label, rollback, description, negationLine) => {
            rollbackSpellEffects.mockResolvedValue(rollback);
            mockUses(1);
            buildSaveDc.mockReturnValue(13);
            mockSave(FAILURE_SAVE);
            const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
            const action = makeAction();

            const result = await handle(action, makePlayerStats(), CAMPAIGN, null);

            expect(result).toEqual({
                type: 'popup',
                payload: { type: 'automation_info', name: 'Spell Thief', description, automation: action.automation },
                resolved: true, // ledger #21 Design I — save resolved + uses spent (committed use); resolution-leg pin
            });
            expect(rollbackSpellEffects).toHaveBeenCalledWith(
                expect.objectContaining({ attackerName: 'Goblin', targetName: THIEF, rollType: 'spell-save' }),
                CAMPAIGN,
                'Spell Thief',
                COMBAT,
            );
            // Uses decrement first, then blocked bool -> blocked list -> caster list,
            // then stolen bool -> stolen list. The Goblin stamp has no type: 'player',
            // so the monster-caster advisory block wording applies.
            const spellEntry = JSON.stringify([{ casterName: 'Goblin', spellName: 'Burning Hands' }]);
            const casterEntry = JSON.stringify([{ thiefName: THIEF, spellName: 'Burning Hands' }]);
            expect(setRuntimeValue.mock.calls).toEqual([
                [THIEF, 'spellThiefUses', 0, CAMPAIGN],
                [THIEF, 'spellThiefBlocked_Goblin_Burning Hands', true, CAMPAIGN],
                [THIEF, '_spellThiefBlockedList', spellEntry, CAMPAIGN],
                ['Goblin', '_spellThiefCasterBlock', casterEntry, CAMPAIGN],
                [THIEF, 'spellThiefStolen_Goblin_Burning Hands', true, CAMPAIGN],
                [THIEF, '_spellThiefStolenList', spellEntry, CAMPAIGN],
            ]);
            const expectedLog = [promptLog(), rollLog(13, 'failure', FAILURE_SAVE, '1d20+4')];
            if (negationLine) expectedLog.push(abilityLog(negationLine));
            expectedLog.push(abilityLog(
                `${description} Goblin is blocked from recasting Burning Hands for 8 hours (recorded; GM-enforced for monsters).`,
            ));
            expect(addEntry.mock.calls).toEqual(expectedLog);
            expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'combat-summary-updated' }));
            dispatchSpy.mockRestore();
        });

        // The block advisory has two faces (owner decision 2026-09-07): a monster
        // caster is "GM-enforced" (no monster-path consumer), a PLAYER caster is
        // engine-enforced on their spell lists — the wording must stay honest.
        it('uses the player-caster block wording when the caster is a player', async () => {
            mockUses(1);
            getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin', type: 'player' }], round: 1 });
            buildSaveDc.mockReturnValue(13);
            mockSave(FAILURE_SAVE);

            await handle(makeAction(), makePlayerStats(), CAMPAIGN, null);

            const finalDescription = addEntry.mock.calls.at(-1)[1].description;
            expect(finalDescription).toContain('Goblin cannot cast Burning Hands for 8 hours.');
            expect(finalDescription).not.toContain('GM-enforced');
        });

        it('propagates a save-listener rejection instead of swallowing it', async () => {
            mockUses(1);
            buildSaveDc.mockReturnValue(13);
            createSaveListener.mockReturnValue({
                promptId: 'test-prompt-id',
                promise: Promise.reject(new Error('save prompt failed')),
            });

            await expect(handle(makeAction(), makePlayerStats(), CAMPAIGN, null))
                .rejects.toThrow('save prompt failed');
        });

        // No-fallback law flip (charter Class A — fixpass#1216 S134): the old
        // it.each row ['missing automation.saveType defaulting to INT', {}, 'INT']
        // BLESSED the `|| 'INT'` fabrication — and doubly so: its `{}` fixture
        // never exercised the tail at all (makeAction's default automation
        // AUTHORS saveType 'INT' and the spread kept it — the fixture laundered
        // the absence; the #1166 §2.3 raw-record lesson). The flipped pin rides
        // the RAW record shape (delete the key — the honest missing face) and
        // asserts the fixed behavior: loud refusal, ZERO writes. Mutant:
        // restore `|| 'INT'` → the corrupt row proceeds with a fabricated INT
        // save → every assertion reddens.
        it('refuses loudly with zero writes when the automation row carries no saveType', async () => {
            mockUses(1);
            buildSaveDc.mockReturnValue(15);
            const action = makeAction();
            delete action.automation.saveType;
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(action, makePlayerStats(), CAMPAIGN, null);

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Spell Thief',
                        description: 'Spell Thief — the automation row defines no saving throw.',
                        automation: action.automation,
                    },
                });
                expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[spellThiefHandler] Refusing — automation row carries no saveType (never fabricate):', action,
                );
                // The fleet refusal row is the ONLY addEntry call — the use
                // row, the roll row and every state write never happen.
                expect(addEntry.mock.calls).toEqual([refusalLog('saveType_missing', 'the automation row defines no saving throw.')]);
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(createSaveListener).not.toHaveBeenCalled();
                expect(rollbackSpellEffects).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });
    });

    // Backlog fix-then-pin (run2#1749): the description strings used to hardcode
    // 'INT save' regardless of automation.saveType while the roll-log field honored it.
    // A synthetic non-INT row (the #320 pattern — the data model permits the shape;
    // the only disk row, 2024 classes.json Spell Thief, is INT) drives every fixed
    // surface; the stock INT census pins above stay byte-identical and unmodified.
    describe('saveType interpolation in descriptions', () => {
        it('threads the automation saveType through the save listener and every description', async () => {
            mockUses(1);
            buildSaveDc.mockReturnValue(13);
            mockSave(SUCCESS_SAVE);

            const result = await handle(makeAction({ automation: { saveType: 'WIS' } }), makePlayerStats(), CAMPAIGN, null);

            expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, { targetName: 'Goblin', saveType: 'WIS', saveDc: 13 });
            expect(result.payload.description).toBe('Goblin succeeded on WIS save (DC 13). Spell Thief has no effect.');
            expect(addEntry.mock.calls).toEqual([
                abilityLog('FighterRogue used Spell Thief — Goblin must make WIS save (DC 13) or lose the spell.'),
                rollLog(13, 'success', SUCCESS_SAVE, '1d20+4', 'WIS'),
                abilityLog('Goblin succeeded on WIS save (DC 13). Spell Thief has no effect.'),
            ]);
        });

        it('renders the failure descriptions with the automation saveType', async () => {
            mockUses(1);
            buildSaveDc.mockReturnValue(13);
            mockSave(FAILURE_SAVE);

            const result = await handle(makeAction({ automation: { saveType: 'WIS' } }), makePlayerStats(), CAMPAIGN, null);

            const failureDescription = 'Goblin failed WIS save (DC 13). Spell negated. FighterRogue steals Burning Hands for 8 hours.';
            expect(result.payload.description).toBe(failureDescription);
            expect(addEntry.mock.calls).toEqual([
                abilityLog('FighterRogue used Spell Thief — Goblin must make WIS save (DC 13) or lose the spell.'),
                rollLog(13, 'failure', FAILURE_SAVE, '1d20+4', 'WIS'),
                abilityLog(`${failureDescription} Goblin is blocked from recasting Burning Hands for 8 hours (recorded; GM-enforced for monsters).`),
            ]);
        });
    });

    describe('feature naming and uses-key derivation', () => {
        it.each([
            ['Custom Feature', 'customFeatureUses'],
            [undefined, 'spellThiefUses'],
        ])('names the popup %s and reads/writes the derived uses key', async (name, usesKey) => {
            mockUses(1);
            buildSaveDc.mockReturnValue(13);
            mockSave(SUCCESS_SAVE);
            const label = name || 'Spell Thief';
            const action = makeAction({ name });

            const result = await handle(action, makePlayerStats(), CAMPAIGN, null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: label,
                    description: `Goblin succeeded on INT save (DC 13). ${label} has no effect.`,
                    automation: action.automation,
                },
                resolved: true, // ledger #21 Design I — save resolved + uses spent (committed use); resolution-leg pin
            });
            expect(getRuntimeValue).toHaveBeenCalledWith(THIEF, usesKey);
            expect(setRuntimeValue.mock.calls).toEqual([[THIEF, usesKey, 0, CAMPAIGN]]);
        });
    });

    describe('stolen-spell bookkeeping', () => {
        it.each([
            ['action.casterName wins over the stamp attacker',
                { casterName: 'Wizard' }, spellCastStamp(), 'Wizard', 'Burning Hands'],
            ['falls back to the stamp attacker',
                { casterName: null }, spellCastStamp({ attackerName: 'HiddenAttacker' }), 'HiddenAttacker', 'Burning Hands'],
            ['falls back to attackName for the spell name',
                { casterName: null, spellName: null }, spellCastStamp({ attackerName: 'HiddenAttacker', attackName: 'Hidden Spell' }), 'HiddenAttacker', 'Hidden Spell'],
            ['falls back to "unknown spell" when every spell source is missing',
                { casterName: null, spellName: null }, spellCastStamp({ attackName: null }), 'Goblin', 'unknown spell'],
            // CLA-325: monster-card cast stamps carry the MONSTER action label
            // ("3. Frost Ray") — the leading action number is stripped so block
            // keys, the stolen list and the spellCalc injection all agree.
            ['strips the leading action number from monster-card spell labels',
                { casterName: null, spellName: null }, spellCastStamp({ attackName: '3. Frost Ray' }), 'Goblin', 'Frost Ray'],
        ])('resolves keys: %s', async (_label, actionOverrides, stamp, caster, spell) => {
            mockUses(1, stamp);
            buildSaveDc.mockReturnValue(13);
            mockSave(FAILURE_SAVE);

            await handle(makeAction(actionOverrides), makePlayerStats(), CAMPAIGN, null);

            expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ targetName: caster }));
            const spellEntry = JSON.stringify([{ casterName: caster, spellName: spell }]);
            const casterEntry = JSON.stringify([{ thiefName: THIEF, spellName: spell }]);
            expect(setRuntimeValue.mock.calls).toEqual([
                [THIEF, 'spellThiefUses', 0, CAMPAIGN],
                [THIEF, `spellThiefBlocked_${caster}_${spell}`, true, CAMPAIGN],
                [THIEF, '_spellThiefBlockedList', spellEntry, CAMPAIGN],
                [caster, '_spellThiefCasterBlock', casterEntry, CAMPAIGN],
                [THIEF, `spellThiefStolen_${caster}_${spell}`, true, CAMPAIGN],
                [THIEF, '_spellThiefStolenList', spellEntry, CAMPAIGN],
            ]);
        });

        it('does not rewrite any stored list when the entries are already present', async () => {
            mockUses(1);
            buildSaveDc.mockReturnValue(13);
            mockSave(FAILURE_SAVE);
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'spellThiefUses') return 1;
                if (name === 'campaign' && key === 'lastAttack') return spellCastStamp();
                if (key === '_spellThiefBlockedList' || key === '_spellThiefStolenList') {
                    return JSON.stringify([{ casterName: 'Goblin', spellName: 'Burning Hands' }]);
                }
                if (key === '_spellThiefCasterBlock') {
                    return JSON.stringify([{ thiefName: THIEF, spellName: 'Burning Hands' }]);
                }
                return null;
            });

            await handle(makeAction(), makePlayerStats(), CAMPAIGN, null);

            expect(setRuntimeValue.mock.calls).toEqual([
                [THIEF, 'spellThiefUses', 0, CAMPAIGN],
                [THIEF, 'spellThiefBlocked_Goblin_Burning Hands', true, CAMPAIGN],
                [THIEF, 'spellThiefStolen_Goblin_Burning Hands', true, CAMPAIGN],
            ]);
        });

        it('parses stored JSON lists and appends the new entry', async () => {
            mockUses(1);
            buildSaveDc.mockReturnValue(13);
            mockSave(FAILURE_SAVE);
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'spellThiefUses') return 1;
                if (name === 'campaign' && key === 'lastAttack') return spellCastStamp();
                if (key === '_spellThiefBlockedList') return JSON.stringify([{ casterName: 'Other', spellName: 'Other Spell' }]);
                if (key === '_spellThiefStolenList') return '[]';
                if (key === '_spellThiefCasterBlock') return JSON.stringify([{ thiefName: 'OtherThief', spellName: 'Other Spell' }]);
                return null;
            });

            await handle(makeAction(), makePlayerStats(), CAMPAIGN, null);

            const single = JSON.stringify([{ casterName: 'Goblin', spellName: 'Burning Hands' }]);
            expect(setRuntimeValue.mock.calls).toEqual([
                [THIEF, 'spellThiefUses', 0, CAMPAIGN],
                [THIEF, 'spellThiefBlocked_Goblin_Burning Hands', true, CAMPAIGN],
                [THIEF, '_spellThiefBlockedList', JSON.stringify([
                    { casterName: 'Other', spellName: 'Other Spell' },
                    { casterName: 'Goblin', spellName: 'Burning Hands' },
                ]), CAMPAIGN],
                ['Goblin', '_spellThiefCasterBlock', JSON.stringify([
                    { thiefName: 'OtherThief', spellName: 'Other Spell' },
                    { thiefName: THIEF, spellName: 'Burning Hands' },
                ]), CAMPAIGN],
                [THIEF, 'spellThiefStolen_Goblin_Burning Hands', true, CAMPAIGN],
                [THIEF, '_spellThiefStolenList', single, CAMPAIGN],
            ]);
        });
    });

    describe('log resilience', () => {
        it.each([true, false])('still completes the handler when every addEntry rejects (save %s)', async (success) => {
            mockUses(1);
            buildSaveDc.mockReturnValue(13);
            mockSave(success ? SUCCESS_SAVE : FAILURE_SAVE);
            // Rollback content on the shared mock so the failure face ALSO fires
            // the negation log row — between the two faces every addEntry .catch
            // site (prompt, roll, success, negation, block note) is pinned.
            rollbackSpellEffects.mockResolvedValue({ targetsHealed: 1, conditionsRemoved: [], effectsRemoved: 0, damageHealed: 5 });
            addEntry.mockRejectedValue(new Error('log error'));
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, null);

            expect(result.payload.description).toContain(success ? 'succeeded on INT save' : 'failed INT save');
            expect(errorSpy).toHaveBeenCalled();
            errorSpy.mockRestore();
        });
    });

    describe('consumer key contract', () => {
        // Strict `=== true` contract: the positive face plus the two honest
        // negative faces (explicit false, absent key). Every other falsy value
        // ('' / 0 / null) rides the identical branch — undefined is the realistic
        // missing-key read and catches a `!== false`-style inversion.
        it.each([[true, true], [false, false], [undefined, false]])(
            'isBlockedBySpellThief returns %s when the blocked key reads %s',
            async (stored, expected) => {
                getRuntimeValue.mockReturnValue(stored);

                expect(isBlockedBySpellThief(THIEF, 'Goblin', 'Burning Hands')).toBe(expected);
                expect(getRuntimeValue).toHaveBeenCalledWith(THIEF, 'spellThiefBlocked_Goblin_Burning Hands');
            },
        );

        it.each([[true, true], [false, false], [undefined, false]])(
            'hasStolenSpell returns %s when the stolen key reads %s',
            async (stored, expected) => {
                getRuntimeValue.mockReturnValue(stored);

                expect(hasStolenSpell(THIEF, 'Goblin', 'Burning Hands')).toBe(expected);
                expect(getRuntimeValue).toHaveBeenCalledWith(THIEF, 'spellThiefStolen_Goblin_Burning Hands');
            },
        );
    });
});
