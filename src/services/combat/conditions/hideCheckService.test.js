// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 19:43:45
/* ------------------------------------------------------------------ */
/*  S302 — hideCheckService: the book-true Hide-check producer shared  */
/*  by both Hide producers (base action lane + bonus-action chooser).  */
/*  Faces:                                                             */
/*   - isRules2024: the ruleset discriminant.                          */
/*   - resolveHideObservers: the GM-board observer set (other, living,  */
/*     non-player, not-marked-friendly creatures).                     */
/*   - resolveObserverPerceptions: Passive Wisdom (Perception) lookup   */
/*     + the Class A no-fallback loud refusal.                         */
/*   - computeBeatenObservers: the STRICT > contest (tie keeps the      */
/*     pre-contest "seen" state — 2014 Contests rule).                 */
/*   - writeHiddenState: the registerTargetEffect per-observer write.  */
/*   - formatBeatenObservers: the citation shape.                      */
/*   - isAlreadyHidden: the S287 getHiddenState null-check face.       */
/*   - withHideStealthMarker: the S306 reveal-marker merge (the marker  */
/*     survives a pre-existing Blessing of the Trickster buff).         */
/*                                                                     */
/*  Book anchors: 2014 Basic Rules ch.7 "HIDING" (Passive-Perception   */
/*  contest, no flat DC) + Contests (tie → prior state); 2024 PHB      */
/*  p.368 (DC 15 → Invisible). See the module header for the cites.    */
/*                                                                     */
/*  Campaign lockdown: test-campaign.                                   */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
}));
vi.mock('./targetEffectDefinitions.js', () => ({
    registerTargetEffect: vi.fn(),
}));

import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { registerTargetEffect } from './targetEffectDefinitions.js';
import {
    isRules2024,
    resolveHideObservers,
    resolveObserverPerceptions,
    computeBeatenObservers,
    writeHiddenState,
    formatBeatenObservers,
    isAlreadyHidden,
    withHideStealthMarker,
} from './hideCheckService.js';

const CAMPAIGN = 'test-campaign';
const HIDER = 'HalfElfRogue';

beforeEach(() => {
    vi.clearAllMocks();
});

describe('isRules2024 — the ruleset discriminant', () => {
    it.each([
        [{ rules: '2024' }, true],
        [{ rules: '5e' }, false],
        [{ rules: undefined }, false],
        [null, false],
    ])('playerStats %o → %s (everything but "2024" reads as 2014, a missing playerStats included)', (playerStats, expected) => {
        expect(isRules2024(playerStats)).toBe(expected);
    });
});

describe('resolveHideObservers — the GM-board observer set', () => {
    const board = {
        creatures: [
            { name: HIDER, type: 'player' },                 // the hider — never an observer
            { name: 'Ally PC', type: 'player' },             // another player — ally, excluded
            { name: 'Goblin 1', type: 'npc' },               // hostile (null attitude) — observer
            { name: 'Orc 1', type: 'npc', attitude: 'negative' }, // hostile — observer
            { name: 'Village Elder', type: 'npc', attitude: 'friendly' }, // marked friendly — excluded
            { name: 'Dead Goblin', type: 'npc', currentHp: 0 }, // defeated — excluded
        ],
    };

    it('keeps other living non-player creatures the GM has not marked friendly', () => {
        const observers = resolveHideObservers(board, HIDER);
        expect(observers.map(o => o.name)).toEqual(['Goblin 1', 'Orc 1']);
    });

    it('an empty / missing board, or one carrying only players / allies / friendlies, yields no observers (the honest nothing-to-hide-from face)', () => {
        expect(resolveHideObservers(null, HIDER)).toEqual([]);
        expect(resolveHideObservers({ creatures: [] }, HIDER)).toEqual([]);
        expect(resolveHideObservers({
            creatures: [
                { name: HIDER, type: 'player' },
                { name: 'Ally PC', type: 'player' },
                { name: 'Friendly NPC', type: 'npc', attitude: 'friendly' },
            ],
        }, HIDER)).toEqual([]);
    });
});

describe('resolveObserverPerceptions — Passive Wisdom (Perception) + no-fallback', () => {
    const observers = [{ name: 'Goblin 1' }, { name: 'Corrupt 1' }];

    it('resolves the authored/computed passive_perception from the stat block', async () => {
        const getMonsterData = vi.fn(async (name) =>
            name === 'Goblin 1' ? { senses: { passive_perception: 12 } } : { senses: { passive_perception: 17 } }
        );
        const result = await resolveObserverPerceptions(observers, [], getMonsterData);
        expect(result).toEqual([
            { name: 'Goblin 1', passivePerception: 12 },
            { name: 'Corrupt 1', passivePerception: 17 },
        ]);
        expect(getMonsterData).toHaveBeenCalledWith('Goblin 1', []);
    });

    it.each([
        ['a missing stat block', null],
        ['a non-numeric passive_perception', { senses: { passive_perception: 'twelve' } }],
    ])('unresolvable Perception (%s) → loud refusal + null carried, never fabricated; the resolvable observer in the same batch is unaffected', async (label, corruptData) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const getMonsterData = vi.fn(async (name) =>
                name === 'Goblin 1' ? { senses: { passive_perception: 12 } } : corruptData
            );
            const result = await resolveObserverPerceptions(observers, [], getMonsterData);
            expect(result).toEqual([
                { name: 'Goblin 1', passivePerception: 12 },
                { name: 'Corrupt 1', passivePerception: null },
            ]);
            expect(errSpy).toHaveBeenCalledTimes(1);
            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('Corrupt 1'));
        } finally {
            errSpy.mockRestore();
        }
    });
});

describe('computeBeatenObservers — the STRICT > contest', () => {
    const perceptions = [
        { name: 'Goblin 1', passivePerception: 12 },
        { name: 'Orc 1', passivePerception: 15 },
        { name: 'Corrupt 1', passivePerception: null },
    ];

    it.each([
        [15, ['Goblin 1']],           // beats Goblin (12); ties Orc (15 → NOT beaten); never Corrupt (null)
        [20, ['Goblin 1', 'Orc 1']],  // a high total beats every resolvable observer
    ])('roll total %i beats exactly the observers with STRICTLY lower Passive Perception', (total, expected) => {
        expect(computeBeatenObservers(perceptions, total).map(o => o.name)).toEqual(expected);
    });

    it('a total at or below every Perception — and a MISSING roll total — beat no one (honest failure face)', () => {
        expect(computeBeatenObservers(perceptions, 10)).toEqual([]);
        expect(computeBeatenObservers(perceptions, undefined)).toEqual([]);
    });
});

describe('writeHiddenState — the registerTargetEffect per-observer write', () => {
    it('writes the hidden te with the beaten observers + a null duration (class 5, no clock)', () => {
        writeHiddenState(CAMPAIGN, HIDER, ['Goblin 1', 'Orc 1']);
        expect(registerTargetEffect).toHaveBeenCalledWith(CAMPAIGN, HIDER, 'hidden', 'Hide', {
            observers: ['Goblin 1', 'Orc 1'],
            duration: null,
        });
    });
});

describe('formatBeatenObservers — the citation shape', () => {
    it('names each beaten observer with its Passive Perception', () => {
        expect(formatBeatenObservers([
            { name: 'Goblin 1', passivePerception: 12 },
            { name: 'Orc 1', passivePerception: 15 },
        ])).toBe('Goblin 1 (PP 12), Orc 1 (PP 15)');
    });
});

describe('isAlreadyHidden — the S287 getHiddenState null-check face', () => {
    // The row-fold / target-filtering faces (absent, other-creature, other-effect
    // rows) are owned by hiddenStateService.test.js — getHiddenState nulls on all
    // of them; isAlreadyHidden is the `!== null` wrapper only, never re-tested here.
    it('false with no hidden row; true once the creature itself carries one', () => {
        getRuntimeValue.mockReturnValue([]);
        expect(isAlreadyHidden(HIDER, CAMPAIGN)).toBe(false);
        getRuntimeValue.mockReturnValue([{ target: HIDER, effect: 'hidden', observers: ['Goblin 1'] }]);
        expect(isAlreadyHidden(HIDER, CAMPAIGN)).toBe(true);
    });
});

// S306 — the Hide grant's reveal marker: merge semantics. The marker
// { name: 'Hide', effect: 'advantage_on_stealth' } is hiddenRevealService's
// positive-marker gate (2024 PHB p.368 automatic terminators ride it); the
// dedup is scoped to the marker's NAME+EFFECT identity, never the bare effect
// key — a Blessing of the Trickster buff (2024 PHB Trickery Domain Cleric 3,
// same effect key, different owner row) must NOT suppress it.
describe('withHideStealthMarker — the reveal marker always survives (S306)', () => {
    const HIDE_MARKER = { name: 'Hide', effect: 'advantage_on_stealth' };
    const BLESSING = { name: 'Blessing of the Trickster', effect: 'advantage_on_stealth', duration: 'long_rest' };

    it('appends the marker to an empty / missing list', () => {
        expect(withHideStealthMarker([])).toEqual([HIDE_MARKER]);
        expect(withHideStealthMarker(null)).toEqual([HIDE_MARKER]);
        expect(withHideStealthMarker(undefined)).toEqual([HIDE_MARKER]);
    });

    it('is idempotent — an existing Hide marker (name + effect) is returned as-is, never duplicated', () => {
        const list = [HIDE_MARKER];
        expect(withHideStealthMarker(list)).toBe(list);
    });

    it('S306: a Blessing of the Trickster buff (same effect KEY, different name) does NOT suppress the marker — the blessing row, ender and all, is preserved ALONGSIDE it (merge, not drop)', () => {
        expect(withHideStealthMarker([BLESSING])).toEqual([BLESSING, HIDE_MARKER]);
    });
});
