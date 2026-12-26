// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Encounter battle-map display-name seam: one source of truth for the label
// BOTH the Maps list (via the map document's displayName) and the
// auto_encounter_started audit show — `<Parent> - <Event|Encounter> at (col,row)`.
// Exact bytes pinned: slug-only callers title-case the parent (with .json
// stripped), an AUTHORED parent displayName wins verbatim (trimmed, no casing
// coercion), and an absent/blank authored name falls back to the title-cased
// slug. End-to-end wiring through the spawn hook is covered separately in
// useEncounterGeneration.test.js; formatMapName's title-casing itself is
// covered in mapsService.test.js — this file pins the assembly matrix only.
import { describe, it, expect } from 'vitest';
import { buildEncounterMapDisplayName } from './encounterMapNaming.js';

describe('buildEncounterMapDisplayName', () => {
    it('names an event-driven spawn after the title-cased parent map, the event title, and the hex', () => {
        expect(
            buildEncounterMapDisplayName({ parentMapName: 'test-map.json', col: 5, row: 5, eventTitle: 'Ambush from the Brush' })
        ).toBe('Test Map - Ambush from the Brush at (5,5)');
    });

    it.each([
        ['no event title at all', {}],
        ['a whitespace-only event title', { eventTitle: '   ' }],
    ])('names an event-less (manual/context-menu) spawn — %s — with the generic Encounter wording', (_label, extra) => {
        expect(
            buildEncounterMapDisplayName({ parentMapName: 'test-map', col: 15, row: -8, ...extra })
        ).toBe('Test Map - Encounter at (15,-8)');
    });

    it('falls back to "Battle Map" when the parent name is empty', () => {
        expect(
            buildEncounterMapDisplayName({ parentMapName: '', col: 2, row: 3, eventTitle: 'Dire Bear' })
        ).toBe('Battle Map - Dire Bear at (2,3)');
    });

    it('uses an AUTHORED parent displayName verbatim — trimmed, no casing coercion', () => {
        expect(
            buildEncounterMapDisplayName({
                parentMapName: 'qa-hex-2.json',
                col: 25,
                row: 10,
                eventTitle: 'Giant Eagle',
                parentDisplayName: '  QA Hex 2 ',
            })
        ).toBe('QA Hex 2 - Giant Eagle at (25,10)');
    });

    it.each([undefined, '   '])(
        'falls back to the title-cased slug when the parent displayName is absent or blank (%s)',
        (parentDisplayName) => {
            expect(
                buildEncounterMapDisplayName({
                    parentMapName: 'qa-hex-2.json',
                    col: 25,
                    row: 10,
                    eventTitle: 'Giant Eagle',
                    parentDisplayName,
                })
            ).toBe('Qa Hex 2 - Giant Eagle at (25,10)');
        }
    );
});
