// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle, applyWarCasterReaction } from './reactionSpellHandler.js';
import * as logService from '../../../ui/logService.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as oncePerTurn from '../../common/oncePerTurn.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';

// Mock surface honesty notes:
// - rangeToFeet mock is a simplification of the real parser (rangeValidation.js:53):
//   'Self' → null (range gate skipped, matching the real contract); every other
//   range → flat 120. The apply-lane range tests use '120 feet', which the real
//   parser also yields 120 for, so the isWithinRange call-arg pin stays honest.
// - markOncePerTurn (oncePerTurn.js:120) runs REAL here through a passthrough
//   spy (family-doctrine latch pins, Class C #478 shape): it pulls the mocked
//   getCombatContext + setRuntimeValue, so the latch write is genuinely exercised.
vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn().mockResolvedValue({ round: 1 }),
    getTargetFromAttacker: vi.fn(() => ({ name: 'Goblin' })),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
    rangeToFeet: vi.fn((range) => (range === 'Self' ? null : 120)),
}));

// Family-doctrine latch pins (Class C #478 shape): spy markOncePerTurn so the
// commit face can pin call args + the double-burn count WITHOUT replacing the
// real latch — the passthrough keeps the real-latch pins (the exact 4-arg
// setRuntimeValue writer pin + the latch-before-record order) intact.
vi.mock('../../common/oncePerTurn.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        markOncePerTurn: vi.fn(actual.markOncePerTurn),
    };
});

// ── Helpers ──────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const playerName = 'TestCleric';

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        level: 10,
        spellAbilities: {
            spells: [
                { name: 'Burning Hands', casting_time: '1 action', prepared: 'Always', level: 1, range: '30 feet' },
                { name: 'Shield', casting_time: '1 reaction', prepared: 'Always', level: 1, range: 'Self' },
                { name: 'Fireball', casting_time: '1 action', prepared: 'Always', level: 3, range: '150 feet', area_of_effect: { shape: 'sphere', size: '20-foot-radius' } },
                { name: 'Mage Armor', casting_time: '1 bonus action', prepared: 'Always', level: 1, range: 'Touch' },
            ],
        },
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    const { automation, ...rest } = overrides;
    return {
        name: 'Reactive Spell',
        ...rest,
        automation: { type: 'reaction_spell', ...automation },
    };
}

// ── Tests ────────────────────────────────────────────────────────

describe('reactionSpellHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        useRuntimeState.getRuntimeValue.mockReset().mockReturnValue(null);
        useRuntimeState.setRuntimeValue.mockReset().mockResolvedValue(undefined);
        getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
        isWithinRange.mockReset().mockResolvedValue(true);
    });

    describe('handle — picker payload', () => {
        it('returns the automation_info popup: trigger, automation passthrough, eligible list and Excluded warning', async () => {
            const action = makeAction();

            const result = await handle(action, makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Reactive Spell');
            expect(result.payload.trigger).toBe('opportunity_attack_reaction');
            expect(result.payload.automation).toEqual(action.automation);
            // Default book: Burning Hands eligible; Fireball (AoE) excluded + warned.
            expect(result.payload.eligibleSpells.map(s => s.name)).toEqual(['Burning Hands']);
            expect(result.payload.hasWarnings).toBe(true);
            expect(result.payload.description).toContain('leaves your reach');
            expect(result.payload.description).toContain('Available spells: Burning Hands.');
            expect(result.payload.description).toContain('Excluded');
            expect(result.payload.description).toContain('Fireball');
        });

        it('refuses with "requires a target" when there is no combat context — no crash, no writes', async () => {
            getCombatContext.mockResolvedValueOnce(null);

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result.payload.eligibleSpells).toBeUndefined();
            expect(result.payload.description).toContain('requires a target');
            expect(logService.addEntry.mock.calls.find(c => c[1]?.automationType === 'reactive_spell_refused')).toBeTruthy();
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        });
    });

    describe('handle — spell eligibility', () => {
        it('offers exactly the 1-action/Action spells in book order and excludes every other casting time', async () => {
            const ps = makePlayerStats({ spellAbilities: { spells: [
                { name: 'Burning Hands', casting_time: '1 action', prepared: 'Always', level: 1 },
                { name: 'Cure Wounds', casting_time: 'Action', prepared: 'Always', level: 1 },
                { name: 'Haste', casting_time: '1 bonus action', prepared: 'Always', level: 3 },
                { name: 'Shield', casting_time: '1 reaction', prepared: 'Always', level: 1 },
                { name: 'Castigate', casting_time: '1 minute', prepared: 'Always', level: 5 },
            ] } });

            const result = await handle(makeAction(), ps, campaignName);

            expect(result.payload.eligibleSpells.map(s => s.name)).toEqual(['Burning Hands', 'Cure Wounds']);
            expect(result.payload.hasWarnings).toBe(false);
            expect(result.payload.description).toContain('Available spells: Burning Hands, Cure Wounds.');
        });

        it('offers only prepared spells — excludes "Not Prepared" and boolean false', async () => {
            const ps = makePlayerStats({ spellAbilities: { spells: [
                { name: 'UnpreparedString', casting_time: '1 action', prepared: 'Not Prepared', level: 1 },
                { name: 'UnpreparedBool', casting_time: '1 action', prepared: false, level: 1 },
                { name: 'PreparedSpell', casting_time: '1 action', prepared: 'Prepared', level: 1 },
                { name: 'AlwaysSpell', casting_time: '1 action', prepared: 'Always', level: 1 },
            ] } });

            const result = await handle(makeAction(), ps, campaignName);

            expect(result.payload.eligibleSpells.map(s => s.name)).toEqual(['PreparedSpell', 'AlwaysSpell']);
        });

        it('handles null/missing spell data gracefully — empty picker with the "No spells" copy', async () => {
            const cases = [
                makePlayerStats({ spellAbilities: null }),
                makePlayerStats({ spellAbilities: {} }),
                null,
            ];
            for (const ps of cases) {
                const result = await handle(makeAction(), ps, campaignName);
                expect(result.payload.eligibleSpells).toHaveLength(0);
                expect(result.payload.hasWarnings).toBe(false);
                expect(result.payload.description).toContain('No spells');
            }
        });

        it('excludes multi-target spells (AoE or maxTargets > 1) with a warning; includes single-target spells', async () => {
            // AoE spell → excluded and listed in the Excluded warning section.
            let result = await handle(makeAction(), makePlayerStats(), campaignName);
            expect(result.payload.eligibleSpells.find(s => s.name === 'Fireball')).toBeUndefined();
            expect(result.payload.hasWarnings).toBe(true);
            expect(result.payload.description).toContain('Excluded');
            expect(result.payload.description).toContain('Fireball');

            // maxTargets > 1 → excluded + warned.
            result = await handle(makeAction(), makePlayerStats({ spellAbilities: { spells: [
                { name: 'Acid Splash', casting_time: '1 action', prepared: 'Always', level: 1, automation: { maxTargets: 2 } },
            ] } }), campaignName);
            expect(result.payload.eligibleSpells).toHaveLength(0);
            expect(result.payload.hasWarnings).toBe(true);

            // Plain single-target spell → included, and NO warning section at all.
            result = await handle(makeAction(), makePlayerStats({ spellAbilities: { spells: [
                { name: 'Burning Hands', casting_time: '1 action', prepared: 'Always', level: 1 },
            ] } }), campaignName);
            expect(result.payload.eligibleSpells).toHaveLength(1);
            expect(result.payload.hasWarnings).toBe(false);
            expect(result.payload.description).not.toContain('Excluded');

            // maxTargets <= 1 → included.
            result = await handle(makeAction(), makePlayerStats({ spellAbilities: { spells: [
                { name: 'Magic Missile', casting_time: '1 action', prepared: 'Always', level: 1, automation: { maxTargets: 1 } },
            ] } }), campaignName);
            expect(result.payload.eligibleSpells).toHaveLength(1);
            expect(result.payload.hasWarnings).toBe(false);
        });

        it('stamps derived picker fields (isSingleTarget, hasAreaOfEffect, maxTargets default 1) and passes the disk row through', async () => {
            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            const spell = result.payload.eligibleSpells.find(s => s.name === 'Burning Hands');
            expect(spell.name).toBe('Burning Hands');
            expect(spell.level).toBe(1);
            expect(spell.casting_time).toBe('1 action');
            expect(spell.range).toBe('30 feet');
            expect(spell.isSingleTarget).toBe(true);
            expect(spell.hasAreaOfEffect).toBe(false);
            expect(spell.maxTargets).toBe(1);
        });

        // Class A #1076-fu4 (B5-13 no-fallback law): the retired
        // `level: spell.level || 0` stamp LAUNDERED a corrupt spellbook entry
        // (level missing) into a level-0 cantrip cast — prepareSpellCast's
        // isCantrip branch then skips slot payment AND concentration. The honest
        // face pinned here: the corrupt row is NOT offered in the picker, with a
        // loud console.error, zero writes.
        it('Class A #1076-fu4: a corrupt spellbook entry (no level) is NOT offered in the picker (never laundered to a level-0 cantrip)', async () => {
            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
            const ps = makePlayerStats({ spellAbilities: { spells: [
                { name: 'Corrupt', casting_time: '1 action', prepared: 'Always' },
            ] } });

            const result = await handle(makeAction(), ps, campaignName);

            expect(result.payload.eligibleSpells).toHaveLength(0);
            expect(consoleSpy).toHaveBeenCalledTimes(1);
            consoleSpy.mockRestore();
        });

        it('excludes Self-range spells (they target the caster, not the leaving creature)', async () => {
            const ps = makePlayerStats({ spellAbilities: { spells: [
                { name: 'Armor of Agathys', casting_time: '1 action', prepared: 'Always', level: 1, range: 'Self' },
                { name: 'Fire Bolt', casting_time: '1 action', prepared: 'Always', level: 0, range: '120 feet' },
            ] } });

            const result = await handle(makeAction(), ps, campaignName);

            expect(result.payload.eligibleSpells.map(s => s.name)).toEqual(['Fire Bolt']);
            expect(result.payload.hasWarnings).toBe(true);
        });
    });

    describe('handle — once-per-round gate (FT-099)', () => {
        it('refuses at the row click when the latch is stamped this round — picker never opens, zero spend', async () => {
            useRuntimeState.getRuntimeValue.mockImplementation((_c, key) => {
                if (key === '_Reactive_Spell_usedRound') return { round: 1, activeCreature: playerName };
                return null;
            });

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result.payload.eligibleSpells).toBeUndefined();
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('already used this round');
            expect(logService.addEntry.mock.calls.find(c => c[1]?.automationType === 'reactive_spell_refused')).toBeTruthy();
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            // Latch-refusal face (family doctrine): the row-click gate refusal
            // never burns — zero burns.
            expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
        });

        it('refuses without an armed target — picker never opens, zero spend', async () => {
            getTargetFromAttacker.mockReturnValueOnce(null);

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result.payload.eligibleSpells).toBeUndefined();
            expect(result.payload.description).toContain('requires a target');
            expect(logService.addEntry.mock.calls.find(c => c[1]?.automationType === 'reactive_spell_refused')).toBeTruthy();
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        });
    });

    describe('applyWarCasterReaction', () => {
        beforeEach(() => {
            useRuntimeState.getRuntimeValue.mockImplementation((_c, key) => {
                if (key === 'warCasterReactions') return [];
                return null;
            });
        });

        it('commits: stamps the round latch (awaited, before the record), appends the campaign-level reaction row, logs ability_use, returns ok', async () => {
            const ps = makePlayerStats();
            const spellData = { name: 'Burning Hands', level: 3, range: '120 feet' };

            const result = await applyWarCasterReaction('Goblin', 'Burning Hands', spellData, ps, campaignName);

            expect(result).toEqual({ ok: true });

            // Latch: canonical markOncePerTurn writer shape { round, activeCreature },
            // keyed to the HOLDER's store — exact 4-arg call pin.
            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                '_Reactive_Spell_usedRound',
                { round: 1, activeCreature: playerName },
                campaignName,
            );
            // Latch-count pin (double-burn face — family doctrine, #478 shape):
            // the commit burns the latch EXACTLY once with the fixed feature name.
            expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledWith('Reactive Spell', '_Reactive_Spell_usedRound', ps, campaignName);
            expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledTimes(1);

            // CLA-371: the latch is stamped BEFORE the reaction is recorded.
            const latchIdx = useRuntimeState.setRuntimeValue.mock.calls.findIndex(c => c[1] === '_Reactive_Spell_usedRound');
            const storedIdx = useRuntimeState.setRuntimeValue.mock.calls.findIndex(c => c[1] === 'warCasterReactions');
            expect(latchIdx).toBeGreaterThanOrEqual(0);
            expect(latchIdx).toBeLessThan(storedIdx);

            // Reaction row: campaign-level store (campaignKeys.js registration),
            // appended with the full record shape.
            const storedCall = useRuntimeState.setRuntimeValue.mock.calls[storedIdx];
            expect(storedCall[0]).toBe('campaign');
            expect(storedCall[2]).toEqual(expect.arrayContaining([
                expect.objectContaining({
                    targetName: 'Goblin',
                    spellName: 'Burning Hands',
                    spellData,
                    characterName: playerName,
                }),
            ]));

            // ability_use log row.
            expect(logService.addEntry).toHaveBeenCalledWith(
                campaignName,
                expect.objectContaining({
                    type: 'ability_use',
                    characterName: playerName,
                    abilityName: 'War Caster - Reactive Spell',
                    description: 'War Caster Reactive Spell: Casting Burning Hands as a reaction on Goblin.',
                }),
            );
        });

        it('appends to existing reactions without mutating the stored array', async () => {
            const existing = [{ targetName: 'Orc', spellName: 'Magic Missile' }];
            useRuntimeState.getRuntimeValue.mockImplementation((_c, key) => (key === 'warCasterReactions' ? existing : null));

            await applyWarCasterReaction('Goblin', 'Fireball', { name: 'Fireball', level: 3, range: '150 feet' }, makePlayerStats(), campaignName);

            const storedCall = useRuntimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'warCasterReactions');
            expect(storedCall[2]).toHaveLength(2);
            expect(existing).toHaveLength(1);
        });

        it('refuses on the same-round latch — zero spend, refused log, exact copy', async () => {
            useRuntimeState.getRuntimeValue.mockImplementation((_c, key) => {
                if (key === '_Reactive_Spell_usedRound') return { round: 1, activeCreature: playerName };
                return null;
            });

            const result = await applyWarCasterReaction('Goblin', 'Burning Hands', { name: 'Burning Hands', level: 3, range: '120 feet' }, makePlayerStats(), campaignName);

            expect(result).toEqual({ ok: false, refused: 'Once per round — Reactive Spell already used this round.' });
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            // Latch-refusal face (family doctrine): the same-round refusal
            // returns before the burn — zero burns.
            expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
            expect(logService.addEntry).toHaveBeenCalledWith(
                campaignName,
                expect.objectContaining({ automationType: 'reactive_spell_refused' }),
            );
        });

        it('refuses when the leaving creature is out of the spell range — no latch, no spend, exact copy', async () => {
            isWithinRange.mockResolvedValueOnce(false);

            const result = await applyWarCasterReaction('Goblin', 'Fire Bolt', { name: 'Fire Bolt', level: 0, range: '120 feet' }, makePlayerStats(), campaignName);

            expect(isWithinRange).toHaveBeenCalledWith(playerName, 'Goblin', 120);
            expect(result).toEqual({ ok: false, refused: 'Goblin is out of range for Fire Bolt (120 feet).' });
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            // Latch-refusal face (family doctrine): the pre-latch range refusal
            // never burns — zero burns (the test's own "no latch" canon).
            expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
            expect(logService.addEntry).toHaveBeenCalledWith(
                campaignName,
                expect.objectContaining({ automationType: 'reactive_spell_refused' }),
            );
        });
    });
});