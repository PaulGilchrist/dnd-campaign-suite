// P5-01 — the rules-as-written "why" registry (services/rules/rollWhy.js).
// Pins the honesty law: a line fires ONLY for a mechanic that actually fired
// on this roll (base mechanic always, mode/crit conditionally), the critical
// line is attack-surface-only, an unknown surface is a loud refusal (never a
// fabricated line), and every string is human English with a book citation —
// no code identifiers in any casing (the P4-02b owner law).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildRollWhy, ROLL_WHY } from './rollWhy.js';

afterEach(() => vi.restoreAllMocks());

describe('buildRollWhy — the base mechanic always fires', () => {
    it('the attack surface leads with the attack-roll rule and its citation', () => {
        const lines = buildRollWhy({ surface: 'attack' });
        expect(lines).toHaveLength(1);
        expect(lines[0].text).toBe(ROLL_WHY.attackRoll.text);
        expect(lines[0].citation).toContain('Making an Attack');
    });

    it('the save surface leads with the saving-throw rule and its citation', () => {
        const lines = buildRollWhy({ surface: 'save' });
        expect(lines).toHaveLength(1);
        expect(lines[0].text).toBe(ROLL_WHY.savingThrow.text);
        expect(lines[0].citation).toContain('Saving Throws');
    });

    it('an unknown surface refuses loudly and builds NOTHING', () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const lines = buildRollWhy({ surface: 'damage' });
        expect(lines).toEqual([]);
        expect(err).toHaveBeenCalledTimes(1);
        expect(err.mock.calls[0][0]).toContain('damage');
    });

    it('a missing surface refuses loudly too (never a default line)', () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(buildRollWhy({})).toEqual([]);
        expect(err).toHaveBeenCalledTimes(1);
    });
});

describe('buildRollWhy — conditional lines fire only on real facts', () => {
    it('advantage mode appends the two-dice rule after the base line', () => {
        const lines = buildRollWhy({ surface: 'attack', mode: 'advantage' });
        expect(lines.map(l => l.text)).toEqual([ROLL_WHY.attackRoll.text, ROLL_WHY.advantage.text]);
        expect(lines[1].citation).toContain('Advantage/Disadvantage');
    });

    it('disadvantage mode appends the lower-die rule', () => {
        const lines = buildRollWhy({ surface: 'save', mode: 'disadvantage' });
        expect(lines.map(l => l.text)).toEqual([ROLL_WHY.savingThrow.text, ROLL_WHY.disadvantage.text]);
    });

    it('normal mode appends NOTHING beyond the base line', () => {
        expect(buildRollWhy({ surface: 'attack', mode: 'normal' })).toHaveLength(1);
        expect(buildRollWhy({ surface: 'save', mode: undefined })).toHaveLength(1);
    });

    it('a critical appends the doubled-dice rule on the attack surface', () => {
        const lines = buildRollWhy({ surface: 'attack', isCrit: true });
        expect(lines.map(l => l.text)).toEqual([ROLL_WHY.attackRoll.text, ROLL_WHY.criticalHit.text]);
    });

    it('the critical line NEVER fires on the save surface even with a stray flag', () => {
        const lines = buildRollWhy({ surface: 'save', isCrit: true });
        expect(lines).toHaveLength(1);
        expect(lines[0].text).toBe(ROLL_WHY.savingThrow.text);
    });

    it('all three facts stack in order: base, mode, crit', () => {
        const lines = buildRollWhy({ surface: 'attack', mode: 'advantage', isCrit: true });
        expect(lines).toHaveLength(3);
        expect(lines[2].text).toBe(ROLL_WHY.criticalHit.text);
    });
});

describe('the registry text law (owner 2027-01-01)', () => {
    it('every line is human English with a citation — no code identifiers, any casing', () => {
        for (const entry of Object.values(ROLL_WHY)) {
            for (const field of [entry.text, entry.citation]) {
                expect(field).not.toMatch(/[a-z]+_[a-z]+/);       // snake_case
                expect(field).not.toMatch(/[a-z]+[A-Z][a-z]+/);   // camelCase
                expect(field).not.toMatch(/\bPascalCase\b/);
            }
            expect(entry.citation).toMatch(/Player’s Handbook/);
            // Section-title citation only — never a page number (honesty law:
            // no invented page refs).
            expect(entry.citation).not.toMatch(/p\.\s*\d/i);
        }
    });
});