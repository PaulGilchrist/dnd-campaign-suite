// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 00:12:27
// Lane: encounterDeploy — PURE deploy planner (encounter-map-bindings Phase 3).
// OWNED here: qty expansion, unique-name draws against existing tokens,
// nearest-free clustering (the real findNearestValid BFS), the loud-refusal
// contract (console.error + throw, zero rows) for every malformed ask, and
// the armed-token predicate (isEncounterArmed) that the badge/menu/hook share.
// NOT owned: the drop-lane wiring → hooks/useMapDrops.test.js; the badge
// render → PlacedItems.encounter-badge.test.jsx.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { buildEncounterTokenRows, isEncounterArmed } from './encounterDeploy.js';

// Deterministic ids: safeUuid is mocked to a sequence (the real one is
// random; uniqueness is the contract, the VALUES are not).
const { guidFn } = vi.hoisted(() => ({ guidFn: vi.fn() }));
vi.mock('../ui/utils.js', () => ({ default: { safeUuid: guidFn } }));

let idCounter = 0;
beforeEach(() => {
    idCounter = 0;
    guidFn.mockImplementation(() => `id-${++idCounter}`);
});

const baseArgs = (overrides = {}) => ({
    roster: [{ name: 'Goblin', qty: 1 }],
    existingTokens: [],
    gridX: 5,
    gridY: 5,
    gridSize: 30,
    encounterName: 'goblin-ambush',
    ...overrides,
});

const expectLoudThrow = (args, messagePart) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => buildEncounterTokenRows(args)).toThrow(messagePart);
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
};

describe('buildEncounterTokenRows — happy path', () => {
    it('expands qty into one stamped monster row per unit, in roster order', () => {
        const rows = buildEncounterTokenRows(baseArgs({
            roster: [{ name: 'Goblin', qty: 3 }, { name: 'Bugbear' }],
        }));
        expect(rows).toHaveLength(4);
        expect(rows.map(r => r.name)).toEqual(['Goblin', 'Goblin 2', 'Goblin 3', 'Bugbear']);
        for (const row of rows) {
            expect(row).toMatchObject({ type: 'monster', visible: true, fromEncounter: 'goblin-ambush' });
            expect(typeof row.id).toBe('string');
        }
        expect(new Set(rows.map(r => r.id)).size).toBe(4);
    });

    it('treats an absent or null qty as one unit', () => {
        const rows = buildEncounterTokenRows(baseArgs({ roster: [{ name: 'Ogre' }, { name: 'Troll', qty: null }] }));
        expect(rows.map(r => r.name)).toEqual(['Ogre', 'Troll']);
    });

    it('clusters the first tokens on the nearest free cells around the drop cell', () => {
        // Empty 30×30 board, drop (5,5): the real findNearestValid BFS fills
        // the drop cell then adjacent cells. The contract is the cluster's
        // COMPOSITION — distinct cells, drop cell included, every cell an
        // orthogonal neighbour of the drop (Manhattan ≤ 1) — not which
        // neighbour the BFS scan order happens to pick first.
        const rows = buildEncounterTokenRows(baseArgs({
            roster: [{ name: 'Goblin', qty: 3 }],
        }));
        const cells = rows.map(r => `${r.gridX},${r.gridY}`);
        expect(new Set(cells).size).toBe(3);
        expect(cells).toContain('5,5');
        for (const cell of cells) {
            const [x, y] = cell.split(',').map(Number);
            expect(Math.abs(x - 5) + Math.abs(y - 5)).toBeLessThanOrEqual(1);
        }
    });

    it('skips cells already occupied by existing tokens', () => {
        const rows = buildEncounterTokenRows(baseArgs({
            roster: [{ name: 'Goblin', qty: 2 }],
            existingTokens: [
                { id: 't1', type: 'table', gridX: 5, gridY: 5 },
                { id: 't2', type: 'monster', name: 'Ogre', gridX: 6, gridY: 5 },
            ],
        }));
        const cells = rows.map(r => `${r.gridX},${r.gridY}`);
        expect(cells).not.toContain('5,5');
        expect(cells).not.toContain('6,5');
        expect(new Set(cells).size).toBe(2);
        for (const row of rows) {
            expect(Math.max(Math.abs(row.gridX - 5), Math.abs(row.gridY - 5))).toBeLessThanOrEqual(2);
        }
    });

    it('draws unique names against existing token names: base first, then " 2", " 3" past the highest sibling', () => {
        const names = (tokens, qty) => buildEncounterTokenRows(baseArgs({
            roster: [{ name: 'Goblin', qty }],
            existingTokens: tokens,
        })).map(r => r.name);
        // Base name free even with numbered siblings on the map.
        expect(names([{ name: 'Goblin 5' }], 1)).toEqual(['Goblin']);
        // Base taken → numbering starts at 2 and climbs past the max sibling.
        expect(names([{ name: 'Goblin' }], 2)).toEqual(['Goblin 2', 'Goblin 3']);
        expect(names([{ name: 'Goblin' }, { name: 'Goblin 2' }], 1)).toEqual(['Goblin 3']);
        // Non-token rows still seed names (any named row counts as taken).
        expect(names([{ id: 'x', type: 'npc', name: 'Goblin', gridX: 0, gridY: 0 }], 1)).toEqual(['Goblin 2']);
    });
});

describe('buildEncounterTokenRows — loud refusals (no-fallback law: zero rows out)', () => {
    it('throws loudly when the board cannot host every unit, with correct singular/plural copy', () => {
        const tokens = [];
        for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) tokens.push({ id: `t${x}${y}`, gridX: x, gridY: y });
        // One unit → singular "1 token". The trailing ";" pins the singular:
        // a bare "1 token" substring would also match the wrong plural
        // "1 tokens".
        expectLoudThrow(baseArgs({
            gridSize: 3,
            gridX: 0,
            gridY: 0,
            existingTokens: tokens,
            roster: [{ name: 'Goblin', qty: 1 }],
        }), 'the board cannot host 1 token;');
        // Two units → plural "2 tokens".
        expectLoudThrow(baseArgs({
            gridSize: 3,
            gridX: 0,
            gridY: 0,
            existingTokens: tokens,
            roster: [{ name: 'Goblin', qty: 2 }],
        }), 'the board cannot host 2 tokens;');
    });

    it.each([
        ['empty encounterName', { encounterName: '' }],
        ['empty roster', { roster: [] }],
        ['non-array roster', { roster: 'Goblin' }],
        ['nameless roster row', { roster: [{ name: '  ', qty: 1 }] }],
        ['zero qty', { roster: [{ name: 'Goblin', qty: 0 }] }],
        ['fractional qty', { roster: [{ name: 'Goblin', qty: 1.5 }] }],
        ['string qty', { roster: [{ name: 'Goblin', qty: '3' }] }],
        ['non-array existingTokens', { existingTokens: null }],
        ['broken gridSize', { gridSize: undefined }],
        ['off-board drop cell (oversized)', { gridX: 30 }],
        ['off-board drop cell (negative)', { gridY: -1 }],
        ['non-finite drop cell', { gridX: NaN }],
    ])('refuses loud with zero rows: %s', (_label, overrides) => {
        expectLoudThrow(baseArgs(overrides), 'Encounter deploy refused');
    });
});

describe('isEncounterArmed — the ONE stamp predicate (badge/menu/hook)', () => {
    it('arms a monster or npc token carrying a non-empty fromEncounter stamp', () => {
        expect(isEncounterArmed({ type: 'monster', fromEncounter: 'goblin-ambush' })).toBe(true);
        expect(isEncounterArmed({ type: 'npc', fromEncounter: 'goblin-ambush' })).toBe(true);
    });

    it('leaves unstamped tokens, empty/whitespace stamps and non-creature rows unarmed', () => {
        expect(isEncounterArmed({ type: 'monster' })).toBe(false);
        expect(isEncounterArmed({ type: 'monster', fromEncounter: '' })).toBe(false);
        expect(isEncounterArmed({ type: 'monster', fromEncounter: '   ' })).toBe(false);
        expect(isEncounterArmed({ type: 'table', fromEncounter: 'goblin-ambush' })).toBe(false);
        expect(isEncounterArmed(undefined)).toBe(false);
        expect(isEncounterArmed(null)).toBe(false);
    });
});