// P5-02 (owner revision 2027-01-01) — the section-heading turn notes registry.
// Pins: all three sheet sections covered, each with a what-it-is line AND a
// "how it relates" line (the owner's ask: the popups explain the section AND
// how the three relate), every line cited to a section title verified to
// exist in BOTH rulesets, and the owner's human-English law (no code
// identifiers, any casing; no page numbers).
import { describe, it, expect } from 'vitest';
import { TURN_SECTION_NOTES } from './turnSections.js';

const SECTIONS = ['actions', 'bonusActions', 'reactions'];

describe('TURN_SECTION_NOTES', () => {
    it('covers exactly the three sheet sections the headings carry', () => {
        expect(Object.keys(TURN_SECTION_NOTES).sort()).toEqual([...SECTIONS].sort());
        for (const key of SECTIONS) {
            expect(TURN_SECTION_NOTES[key].title).toBeTruthy();
        }
    });

    it('every section explains itself AND how the three relate', () => {
        for (const key of SECTIONS) {
            const lines = TURN_SECTION_NOTES[key].lines;
            expect(lines.length).toBeGreaterThanOrEqual(2);
            expect(lines.some(l => /How it relates/.test(l.text)), `${key} lacks a relation line`).toBe(true);
        }
    });

    it('every line carries a citation from the verified both-books section set', () => {
        const VERIFIED = ['Your Turn', 'Bonus Actions', 'Reactions'];
        for (const key of SECTIONS) {
            for (const line of TURN_SECTION_NOTES[key].lines) {
                expect(line.citation).toMatch(/Player’s Handbook/);
                expect(VERIFIED.some(t => line.citation.includes(`“${t}”`)),
                    `citation "${line.citation}" names no verified section`).toBe(true);
            }
        }
    });

    it('no page numbers, no code identifiers (owner log law, any casing)', () => {
        for (const key of SECTIONS) {
            for (const line of TURN_SECTION_NOTES[key].lines) {
                expect(line.text).not.toMatch(/p\.\s*\d/i);
                expect(line.citation).not.toMatch(/p\.\s*\d/i);
                for (const field of [line.text, line.citation]) {
                    expect(field).not.toMatch(/[a-z]+_[a-z]+/);
                    expect(field).not.toMatch(/[a-z]+[A-Z][a-z]+/);
                }
            }
        }
    });
});