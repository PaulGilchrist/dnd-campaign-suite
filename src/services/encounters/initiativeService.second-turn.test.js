// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:44:42
// CLA-360 second-turn rows at the mount-merge seam: the Thief's-Reflexes
// "(Second Turn)" transport row is type:'player' by design but its name is
// suffixed, so the ghost-player name filter must exempt it (bug-initiative-
// remount-drops-second-turn-row: re-mounting Initiative silently evicted the
// row while the once-per-combat use stayed spent). The orphaned-twin eviction
// leg (holder gone) lives in initiativeService.active-creature-pointer.test.js;
// base merge contract bytes stay in initiativeService.test.js.
import { describe, it, expect, vi } from 'vitest';

vi.mock('../dice/diceRoller.js', () => ({ rollD20: vi.fn() }));
vi.mock('../ui/dataLoader.js', () => ({ loadMonsters: vi.fn(() => Promise.resolve([])) }));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    getAllStoreKeys: vi.fn(() => []),
}));

import { mergeCombatSummaryWithCharacters } from './initiativeService.js';

const getName = n => n;

// Verbatim shape pushed by thiefsReflexesService.maybeGrantThiefsReflexesSecondTurn.
const secondTurnByte = (holder, init) => ({
    name: `${holder} (Second Turn)`,
    type: 'player',
    initiative: String(init),
    targetName: null,
    concentration: null,
    secondTurn: true,
    holderName: holder,
});

describe('mergeCombatSummaryWithCharacters keeps second-turn rows', () => {
    it('CLA-360: the twin survives the remount merge in its init-desc slot while a genuine ghost player row is evicted from the same pass', () => {
        const board = {
            round: 1,
            creatures: [
                { name: 'Ann', type: 'player', initiative: '20' },
                secondTurnByte('Ann', 10),
                { name: 'OldPlayer', type: 'player', initiative: '8' },
            ],
        };
        const merged = mergeCombatSummaryWithCharacters(board, [{ name: 'Ann' }], getName);
        expect(merged.creatures.map(c => c.name)).toEqual(['Ann', 'Ann (Second Turn)']);
    });

    it('is not polluted by the monster-default leg (row stays byte-identical — no phantom HP/saveBonuses)', () => {
        const board = {
            round: 1,
            creatures: [secondTurnByte('Ann', 10)],
        };
        const merged = mergeCombatSummaryWithCharacters(board, [{ name: 'Ann' }], getName);
        expect(merged.creatures[0]).toEqual(secondTurnByte('Ann', 10));
    });

    it('a suffixed twin name does not mask the holder from the append leg (missing character still joins)', () => {
        const board = {
            round: 1,
            creatures: [secondTurnByte('Ann', 6)],
        };
        const merged = mergeCombatSummaryWithCharacters(board, [{ name: 'Ann' }, { name: 'Zoe' }], getName);
        expect(merged.creatures.find(c => c.name === 'Zoe')).toMatchObject({ type: 'player', initiative: '' });
        expect(merged.creatures.some(c => c.name === 'Ann (Second Turn)')).toBe(true);
    });
});