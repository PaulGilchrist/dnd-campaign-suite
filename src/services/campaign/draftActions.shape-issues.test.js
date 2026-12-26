// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-02
// Backlog 2026-12-02 run V: the Drafts list pre-flights rows with the PURE
// collector draftRowShapeIssues(kind, row) so the GM sees which drafts the
// approve belt will refuse BEFORE clicking Approve/Approve all. These pins
// cover every kind × issue face in EDITOR_SHAPE_FIELDS PLUS the converging
// faces that must yield ZERO issues (drift guard: converging bare-string
// ties/services, canonical objects, absent/empty fields, list-summary rows
// that do not carry the policed data). The belt-vs-collector same-producer
// drift guard lives in draftActions.editor-shape.test.js. The collector is
// pure — no service mocks needed.
import { describe, it, expect } from 'vitest';
import { draftRowShapeIssues } from './draftActions.js';

describe('draftRowShapeIssues — refusal faces (every kind in the table)', () => {
    it('settlements: tie/service objects missing required subfields, wrong containers, non-string rumors', () => {
        expect(draftRowShapeIssues('settlements', { name: 'B', notableNPCs: [{ role: 'Guard' }] }))
            .toEqual([expect.stringMatching(/notableNPCs entry 1 of settlement draft “B” is missing "name"/)]);
        expect(draftRowShapeIssues('settlements', { name: 'B', services: [{ name: 'Nameless' }] }))
            .toEqual([expect.stringMatching(/services entry 1 of settlement draft “B” is missing "type"/)]);
        expect(draftRowShapeIssues('settlements', { name: 'B', services: 'blacksmith' }))
            .toEqual([expect.stringMatching(/services of settlement draft “B” is not a list/)]);
        expect(draftRowShapeIssues('settlements', { name: 'B', rumors: [{ text: 'Whisper' }] }))
            .toEqual([expect.stringMatching(/rumors entry 1 of settlement draft “B” is not plain text/)]);
    });

    it('npcs: action objects missing description, non-object actions, non-string resistance lists', () => {
        expect(draftRowShapeIssues('npcs', { name: 'Grix', actions: [{ name: 'Slam' }] }))
            .toEqual([expect.stringMatching(/actions entry 1 of npc draft “Grix” is missing "description"/)]);
        expect(draftRowShapeIssues('npcs', { name: 'Grix', actions: ['Sneaks about'] }))
            .toEqual([expect.stringMatching(/actions entry 1 of npc draft “Grix” is not an object/)]);
        expect(draftRowShapeIssues('npcs', { name: 'Grix', damageResistances: [{ type: 'cold' }] }))
            .toEqual([expect.stringMatching(/damageResistances entry 1 .* is not plain text/)]);
        expect(draftRowShapeIssues('npcs', { name: 'Grix', damageImmunities: [[]] }))
            .toEqual([expect.stringMatching(/damageImmunities entry 1 .* is not plain text/)]);
        expect(draftRowShapeIssues('npcs', { name: 'Grix', conditionImmunities: [{ name: 'Frightened' }] }))
            .toEqual([expect.stringMatching(/conditionImmunities entry 1 .* is not plain text/)]);
    });

    it('sessions: object items under links keys, non-object links container, non-string contingencies', () => {
        expect(draftRowShapeIssues('sessions', { name: 'S', links: { npcs: [{ name: 'Marta' }] } }))
            .toEqual([expect.stringMatching(/links\.npcs entry 1 of session draft “S” is not plain text/)]);
        expect(draftRowShapeIssues('sessions', { name: 'S', links: 'npcs: Marta' }))
            .toEqual([expect.stringMatching(/links of session draft “S” is not an object/)]);
        expect(draftRowShapeIssues('sessions', { name: 'S', contingencies: [42] }))
            .toEqual([expect.stringMatching(/contingencies entry 1 of session draft “S” is not plain text/)]);
    });

    it('encounters: selected-monster rows missing the editor-bound subfields', () => {
        expect(draftRowShapeIssues('encounters', { name: 'E', selectedMonsters: ['goblin'] }))
            .toEqual([expect.stringMatching(/selectedMonsters entry 1 of encounter draft “E” is not an object/)]);
        expect(draftRowShapeIssues('encounters', { name: 'E', selectedMonsters: [{ name: 'Goblin' }] }))
            .toEqual([expect.stringMatching(/selectedMonsters entry 1 .* is missing "index" and "qty"/)]);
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

describe('draftRowShapeIssues — converging and honest faces yield ZERO issues', () => {
    it('bare-string settlement ties/services converge (the run-R rulings)', () => {
        expect(draftRowShapeIssues('settlements', {
            name: 'B',
            notableNPCs: ['Marta', { name: 'Dell', role: 'Smith' }],
            services: ['blacksmith', { type: 'inn', name: 'The Copper Kettle' }],
            rumors: ['The lighthouse went dark twice this week.'],
        })).toEqual([]);
    });

    it('absent, empty and null policed fields are honest pass-throughs', () => {
        expect(draftRowShapeIssues('npcs', { name: 'Grix' })).toEqual([]);
        expect(draftRowShapeIssues('settlements', { name: 'B', rumors: [], notableNPCs: null })).toEqual([]);
        expect(draftRowShapeIssues('sessions', { name: 'S', links: {} })).toEqual([]);
    });

    it('canonical session links/contingencies and npc actions pass', () => {
        expect(draftRowShapeIssues('sessions', {
            name: 'S',
            links: { npcs: ['Marta'], quests: [] },
            contingencies: ['If the party splits, send the hawk.'],
        })).toEqual([]);
        expect(draftRowShapeIssues('npcs', {
            name: 'Grix',
            actions: [{ name: 'Slam', description: 'Hits hard.' }],
            damageImmunities: ['poison'],
        })).toEqual([]);
    });

    it('encounter LIST SUMMARY rows (no selectedMonsters re-read yet) are never flagged', () => {
        // The approve lane re-reads the full document at approve time; the
        // summary carries only {name, savedAt, effectiveXP, draft}. Absence
        // of data is not evidence of brokenness.
        expect(draftRowShapeIssues('encounters', { name: 'E', savedAt: 'x', draft: true })).toEqual([]);
    });

    it('no-op kinds (factions/quests/maps) and unknown kinds yield no issues', () => {
        expect(draftRowShapeIssues('factions', { id: 'f', name: 'F', influence: 4 })).toEqual([]);
        expect(draftRowShapeIssues('quests', { id: 'q', name: 'Q', goals: [{ weird: true }] })).toEqual([]);
        expect(draftRowShapeIssues('maps', { slug: 'm', pois: [{}] })).toEqual([]);
        expect(draftRowShapeIssues('gizmos', { name: 'whatever' })).toEqual([]);
    });
});
