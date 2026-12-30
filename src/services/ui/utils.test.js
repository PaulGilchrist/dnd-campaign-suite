// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:26:31
import { describe, it, expect } from 'vitest';
import utils, { DEBUG_FORCE_CRIT } from './utils.js';

// Mock-completeness census: utils.js is pure — no fetch, no localStorage,
// no timers, no Date. guid() uses Math.random (randomness, not a clock) and
// is pinned by structural law + per-call uniqueness, never by byte snapshot.
// Caller boundaries (re-verified 2026-12-29):
//   • getAbilityLongName — classRules2024.js:112 keeps the original on
//     undefined (`longName || savingThrow` — 2024 disk data may already
//     carry long names); race-rules/5e.js:38,:53 map ability bonuses;
//     rules.js:389 re-exports. The silent-undefined arm is load-bearing —
//     this file is the contract HOME.
//   • getName — initiative / combat-summary name-matching lanes
//     (concentrationPromptRoll.js:13, savePromptUtils.js:61,
//     useInitiativeEffects.js:309, displayCreatureUtils.js:79,
//     initiativeProcessing.js:12): the 'Unknown' fallback byte is what gets
//     compared there. storage.js no longer delegates to getName.
//   • safeUuid — both arms are already pinned in sibling SpellOverlay tests
//     (SpellOverlay.test.js secure branch via a randomUUID spy;
//     SpellOverlay.nonSecureOrigin.test.js fallback arm end-to-end).
//     Do NOT duplicate them here.
//   • DEBUG_FORCE_CRIT — named export consumed by hitResolution.js:476
//     (computeIsCrit), bonusAttacksHandler.js:943,
//     concentrationBonusAttackHandler.js:286, warMagicSpellHandler.js:276:
//     flipping it true would force every d20 into a critical.

describe('utils', () => {
    describe('getAbilityLongName', () => {
        // disk-derived inputs: STR/DEX/CON/INT/WIS/CHA appear verbatim in
        // public/data/classes.json saving_throws/ability arrays; long-name
        // outputs are the 5e canonical spellings, never retyped from memory.
        const abilityMap = [
            ['STR', 'Strength'],
            ['DEX', 'Dexterity'],
            ['CON', 'Constitution'],
            ['INT', 'Intelligence'],
            ['WIS', 'Wisdom'],
            ['CHA', 'Charisma'],
        ];

        it('maps every disk abbreviation to its canonical long name', () => {
            for (const [short, long] of abilityMap) {
                expect(utils.getAbilityLongName(short)).toBe(long);
            }
        });

        it('returns undefined outside the abbreviation domain (silent-undefined arm is load-bearing)', () => {
            // Consumers rely on undefined to mean "already long / unknown,
            // keep original" (classRules2024.js:113; race-rules 5e.js:38).
            expect(utils.getAbilityLongName('UNKNOWN')).toBeUndefined();
            expect(utils.getAbilityLongName('Strength')).toBeUndefined(); // not idempotent: abbreviation-domain only
            expect(utils.getAbilityLongName('str')).toBeUndefined(); // case-sensitive: lowercase abbreviation does not map
            expect(utils.getAbilityLongName('')).toBeUndefined();
            expect(utils.getAbilityLongName(null)).toBeUndefined();
            expect(utils.getAbilityLongName(undefined)).toBeUndefined();
            expect(utils.getAbilityLongName(0)).toBeUndefined(); // one representative per non-string input class
            expect(utils.getAbilityLongName({})).toBeUndefined();
        });
    });

    describe('getName', () => {
        // Name-matching contract: the initiative / combat-summary lanes compare
        // getName() outputs, so passthrough bytes and the exact 'Unknown'
        // fallback byte must not drift.
        it('returns the input string byte-identical for valid names', () => {
            expect(utils.getName('John Doe')).toBe('John Doe');
            expect(utils.getName('John')).toBe('John');
            expect(utils.getName('John Michael Doe')).toBe('John Michael Doe');
            expect(utils.getName("O'Brien")).toBe("O'Brien");
            expect(utils.getName('Ária 20%')).toBe('Ária 20%'); // unicode + punctuation bytes preserved
        });

        it('collapses falsy and non-string inputs to "Unknown"; truthy-string lookalikes pass through', () => {
            expect(utils.getName(null)).toBe('Unknown');
            expect(utils.getName(undefined)).toBe('Unknown');
            expect(utils.getName('')).toBe('Unknown');
            expect(utils.getName(0)).toBe('Unknown');
            expect(utils.getName(false)).toBe('Unknown');
            expect(utils.getName(NaN)).toBe('Unknown');
            expect(utils.getName(123)).toBe('Unknown');
            expect(utils.getName({})).toBe('Unknown');
            expect(utils.getName([])).toBe('Unknown');
            // observably-distinct arms: truthy strings are NOT collapsed, no trim
            expect(utils.getName('false')).toBe('false');
            expect(utils.getName('0')).toBe('0');
            expect(utils.getName(' ')).toBe(' ');
        });
    });

    describe('guid', () => {
        // Math.random-based v4-shaped id: pinned by structural law over a
        // sample (deterministic assertions, random bytes), never byte-stable.
        it('produces lowercase v4-shaped ids honoring the version/variant nibble law, unique per call', () => {
            const seen = new Set();
            for (let i = 0; i < 20; i++) {
                const id = utils.guid();
                expect(typeof id).toBe('string');
                // case-SENSITIVE: the template only ever emits lowercase hex
                expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
                seen.add(id);
            }
            expect(seen.size).toBe(20); // fresh value per call (kills constant-stub mutants)
        });
    });

    it('pins the live DEBUG_FORCE_CRIT debug byte to false', () => {
        // Named export consumed by hitResolution.js:476 (computeIsCrit) and 3
        // production handlers (bonusAttacksHandler.js:943,
        // concentrationBonusAttackHandler.js:286, warMagicSpellHandler.js:276):
        // flipping it true would force every d20 into a critical.
        expect(DEBUG_FORCE_CRIT).toBe(false);
    });
});