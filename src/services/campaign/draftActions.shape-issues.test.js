// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:13:11
// Pure-collector contract for draftRowShapeIssues — the Drafts list pre-flight
// that shows the GM which drafts the approve belt will refuse BEFORE clicking.
// This file pins the collector's two unique promises:
//   1. every editor-incompatible face in EDITOR_SHAPE_FIELDS yields exactly its
//      plain-English issue (REFUSAL_FACES below IS the face map), and
//   2. all broken fields are named, not just the first (tooltip shows all).
// Deliberately NOT re-pinned here — stronger siblings own them: belt
// enforcement + the collector/belt one-producer drift guard live in
// draftActions.editor-shape.test.js; the zero-issue faces for converged
// bare-string ties/services, canonical rows and encounter LIST SUMMARY rows
// are witnessed end-to-end with the REAL collector by
// campaign-builder/CampaignBuilder.shape-preview.test.jsx (expectNotFlagged
// requires draftRowShapeIssues to return []). The collector is pure — no
// service mocks needed.
import { describe, it, expect } from 'vitest';
import { draftRowShapeIssues } from './draftActions.js';

// Every editor-incompatible face in EDITOR_SHAPE_FIELDS: [kind, row, the one
// issue the collector must return]. The curly-quoted draft name matches the
// producer verbatim; belt refusal copy is drift-guarded against these strings
// in draftActions.editor-shape.test.js.
const REFUSAL_FACES = [
    ['settlements', { name: 'B', notableNPCs: [{ role: 'Guard' }] },
        /notableNPCs entry 1 of settlement draft “B” is missing "name"/],
    ['settlements', { name: 'B', services: [{ name: 'Nameless' }] },
        /services entry 1 of settlement draft “B” is missing "type"/],
    ['settlements', { name: 'B', services: 'blacksmith' },
        /services of settlement draft “B” is not a list/],
    ['settlements', { name: 'B', rumors: [{ text: 'Whisper' }] },
        /rumors entry 1 of settlement draft “B” is not plain text/],
    ['npcs', { name: 'Grix', actions: [{ name: 'Slam' }] },
        /actions entry 1 of npc draft “Grix” is missing "description"/],
    ['npcs', { name: 'Grix', actions: ['Sneaks about'] },
        /actions entry 1 of npc draft “Grix” is not an object/],
    ['npcs', { name: 'Grix', damageResistances: [{ type: 'cold' }] },
        /damageResistances entry 1 .* is not plain text/],
    ['npcs', { name: 'Grix', damageImmunities: [[]] },
        /damageImmunities entry 1 .* is not plain text/],
    ['npcs', { name: 'Grix', conditionImmunities: [{ name: 'Frightened' }] },
        /conditionImmunities entry 1 .* is not plain text/],
    ['sessions', { name: 'S', links: { npcs: [{ name: 'Marta' }] } },
        /links\.npcs entry 1 of session draft “S” is not plain text/],
    ['sessions', { name: 'S', links: 'npcs: Marta' },
        /links of session draft “S” is not an object/],
    ['sessions', { name: 'S', contingencies: [42] },
        /contingencies entry 1 of session draft “S” is not plain text/],
    ['encounters', { name: 'E', selectedMonsters: ['goblin'] },
        /selectedMonsters entry 1 of encounter draft “E” is not an object/],
    ['encounters', { name: 'E', selectedMonsters: [{ name: 'Goblin' }] },
        /selectedMonsters entry 1 .* is missing "index" and "qty"/],
];

describe('draftRowShapeIssues — refusal faces (every kind × face in the table)', () => {
    it('every editor-incompatible face yields exactly its one plain-English issue', () => {
        for (const [kind, row, pattern] of REFUSAL_FACES) {
            expect(draftRowShapeIssues(kind, row), `kind=${kind} row=${JSON.stringify(row)}`)
                .toEqual([expect.stringMatching(pattern)]);
        }
    });

    it('names every broken field, not just the first (tooltip shows all issues)', () => {
        const issues = draftRowShapeIssues('npcs', {
            name: 'Grix',
            actions: [{ name: 'Slam' }],
            conditionImmunities: [{ name: 'Frightened' }],
        });
        expect(issues).toHaveLength(2);
        expect(issues[0]).toMatch(/actions entry 1/);
        expect(issues[1]).toMatch(/conditionImmunities entry 1/);
    });
});

describe('draftRowShapeIssues — honest pass-throughs yield ZERO issues', () => {
    it('absence is never fabricated into a problem (absent/empty/null fields, no-op kinds, unknown kinds)', () => {
        // Policed kinds whose data is simply not there (null/empty = no rows).
        expect(draftRowShapeIssues('npcs', { name: 'Grix' })).toEqual([]);
        expect(draftRowShapeIssues('settlements', { name: 'B', rumors: [], notableNPCs: null })).toEqual([]);
        expect(draftRowShapeIssues('sessions', { name: 'S', links: {} })).toEqual([]);
        // Kinds with an explicit EMPTY shape table — no AI-authored list to police.
        expect(draftRowShapeIssues('factions', { id: 'f', name: 'F', influence: 4 })).toEqual([]);
        expect(draftRowShapeIssues('quests', { id: 'q', name: 'Q', goals: [{ weird: true }] })).toEqual([]);
        expect(draftRowShapeIssues('maps', { slug: 'm', pois: [{}] })).toEqual([]);
        // Unknown kinds fail loudly in the approve belt's switch, not in the collector.
        expect(draftRowShapeIssues('gizmos', { name: 'whatever' })).toEqual([]);
    });
});