// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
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
        ['2024', true],
        ['5e', false],
        [undefined, false],
    ])('rules %s → %s', (rules, expected) => {
        expect(isRules2024({ rules })).toBe(expected);
    });
    it('a missing playerStats reads as not-2024 (everything else is 2014)', () => {
        expect(isRules2024(null)).toBe(false);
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

    it('an empty / missing board yields no observers (the honest nothing-to-hide-from face)', () => {
        expect(resolveHideObservers(null, HIDER)).toEqual([]);
        expect(resolveHideObservers({ creatures: [] }, HIDER)).toEqual([]);
    });

    it('a board with only players / allies / dead yields no observers', () => {
        const observers = resolveHideObservers({
            creatures: [
                { name: HIDER, type: 'player' },
                { name: 'Ally PC', type: 'player' },
                { name: 'Friendly NPC', type: 'npc', attitude: 'friendly' },
            ],
        }, HIDER);
        expect(observers).toEqual([]);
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

    it('refuses LOUDLY and carries null when the Perception is unresolvable (never fabricates)', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const getMonsterData = vi.fn(async (name) =>
                name === 'Goblin 1' ? { senses: { passive_perception: 12 } } : null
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

    it('a non-numeric passive_perception is treated as unresolvable', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const getMonsterData = vi.fn(async () => ({ senses: { passive_perception: 'twelve' } }));
            const result = await resolveObserverPerceptions([{ name: 'Goblin 1' }], [], getMonsterData);
            expect(result).toEqual([{ name: 'Goblin 1', passivePerception: null }]);
            expect(errSpy).toHaveBeenCalled();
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

    it('beats only the observers whose Perception is STRICTLY lower (a tie keeps the seen state)', () => {
        // 15 beats Goblin (12), ties Orc (15 → NOT beaten), never beats Corrupt (null).
        expect(computeBeatenObservers(perceptions, 15).map(o => o.name)).toEqual(['Goblin 1']);
    });

    it('a total below every Perception beats no one', () => {
        expect(computeBeatenObservers(perceptions, 10)).toEqual([]);
    });

    it('a missing roll total (undefined) beats no one — the honest failure face', () => {
        expect(computeBeatenObservers(perceptions, undefined)).toEqual([]);
    });

    it('a high total beats every resolvable observer', () => {
        expect(computeBeatenObservers(perceptions, 20).map(o => o.name)).toEqual(['Goblin 1', 'Orc 1']);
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
    it('false when the creature carries no hidden row', () => {
        getRuntimeValue.mockReturnValue([]);
        expect(isAlreadyHidden(HIDER, CAMPAIGN)).toBe(false);
    });

    it('true when the creature carries a hidden te row', () => {
        getRuntimeValue.mockReturnValue([{ target: HIDER, effect: 'hidden', observers: ['Goblin 1'] }]);
        expect(isAlreadyHidden(HIDER, CAMPAIGN)).toBe(true);
    });

    it('false when only OTHER creatures carry hidden rows', () => {
        getRuntimeValue.mockReturnValue([{ target: 'Goblin 1', effect: 'hidden' }]);
        expect(isAlreadyHidden(HIDER, CAMPAIGN)).toBe(false);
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

    it('S306: a Blessing of the Trickster buff does NOT suppress the marker — the blessing is preserved ALONGSIDE it (merge, not drop)', () => {
        expect(withHideStealthMarker([BLESSING])).toEqual([BLESSING, HIDE_MARKER]);
        // The blessing row itself is untouched (its own long-rest/re-use ender).
        expect(withHideStealthMarker([BLESSING])[0]).toBe(BLESSING);
    });

    it('preserves unrelated buffs and appends the marker after them', () => {
        const bless = { name: 'Bless', effect: 'bless' };
        expect(withHideStealthMarker([bless])).toEqual([bless, HIDE_MARKER]);
    });
});
