// @maintained-by-ai 2026-10-25
// Encounter battle-map display-name seam (backlog 2026-10-25 pm): the label
// built here is what BOTH the Maps list (via the map document's displayName)
// and the auto_encounter_started audit show — one source of truth so the log
// names exactly what the GM sees in the list. Exact bytes pinned: parent map
// slug is title-cased, event title (or "Encounter") and hex coords follow.
// When the caller knows the parent's AUTHORED displayName (backlog
// 2026-10-25 eve) it wins verbatim — no casing coercion.
import { describe, it, expect } from 'vitest';
import { buildEncounterMapDisplayName } from './encounterMapNaming.js';

describe('buildEncounterMapDisplayName', () => {
    it('names an event-driven spawn after the parent map, the event title, and the hex', () => {
        expect(
            buildEncounterMapDisplayName({ parentMapName: 'test-map.json', col: 5, row: 5, eventTitle: 'Ambush from the Brush' })
        ).toBe('Test Map - Ambush from the Brush at (5,5)');
    });

    it('names an event-less (manual/context-menu) spawn with the generic Encounter wording', () => {
        expect(
            buildEncounterMapDisplayName({ parentMapName: 'test-map', col: 15, row: -8 })
        ).toBe('Test Map - Encounter at (15,-8)');
    });

    it('treats blank/whitespace event titles as no title', () => {
        expect(
            buildEncounterMapDisplayName({ parentMapName: 'test-map', col: 0, row: 0, eventTitle: '   ' })
        ).toBe('Test Map - Encounter at (0,0)');
    });

    it('falls back to "Battle Map" when the parent name is empty', () => {
        expect(
            buildEncounterMapDisplayName({ parentMapName: '', col: 2, row: 3, eventTitle: 'Dire Bear' })
        ).toBe('Battle Map - Dire Bear at (2,3)');
    });

    it('never emits the raw kebab slug or the legacy ---encounter-at-<q><r> string as the label', () => {
        const label = buildEncounterMapDisplayName({ parentMapName: 'test-map.json', col: 15, row: 8, eventTitle: 'Wolves on the Hunt' });
        expect(label).toBe('Test Map - Wolves on the Hunt at (15,8)');
        expect(label).not.toContain('---encounter-at-');
        expect(label).not.toContain('test-map');
    });

    describe('authored parent displayName precedence (backlog 2026-10-25 eve)', () => {
        it('uses the parent displayName VERBATIM — no title-case coercion', () => {
            expect(
                buildEncounterMapDisplayName({
                    parentMapName: 'qa-hex-2.json',
                    col: 25,
                    row: 10,
                    eventTitle: 'Giant Eagle',
                    parentDisplayName: 'QA Hex 2',
                })
            ).toBe('QA Hex 2 - Giant Eagle at (25,10)');
        });

        it('honours the authored bytes even with irregular whitespace/padding', () => {
            expect(
                buildEncounterMapDisplayName({
                    parentMapName: 'qa-hex-2',
                    col: 1,
                    row: -2,
                    eventTitle: 'Giant Eagle',
                    parentDisplayName: '  QA Hex 2 ',
                })
            ).toBe('QA Hex 2 - Giant Eagle at (1,-2)');
        });

        it.each([undefined, null, '', '   '])(
            'falls back to the title-cased slug when parentDisplayName is %s (legacy bytes)',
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

        it('names an event-less spawn with the authored parent + Encounter wording', () => {
            expect(
                buildEncounterMapDisplayName({
                    parentMapName: 'qa-hex-2',
                    col: 3,
                    row: 4,
                    parentDisplayName: 'QA Hex 2',
                })
            ).toBe('QA Hex 2 - Encounter at (3,4)');
        });
    });
});
