// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Split-party presence core (plan initiative-split-party): the away-flag
// predicate, the end-of-round rejoin slot, board sort (away rows LAST), and
// the shared presence mutation both the card toggle and the bulk modal ride.
// Ruling 2026-12-09 (run CF): the end-of-round arrival tie law — a landing
// rejoiner carries `initiativeArrival` and sorts strictly after same-value
// natives. Turn-navigation consumption is pinned in
// initiativeService.presence.test.js; the valued-away-last sort trap is
// pinned stronger at the SSE adoption seam (sseHandlers.board-order.test.js),
// so the unit sort tests here only assert the away rows the split law
// actually produces (blank initiative).
import { describe, it, expect } from 'vitest';
import {
    isCreaturePresent,
    computeEndOfRoundInitiative,
    sortCreaturesForBoard,
    applyPresenceChanges,
} from './creaturePresence.js';

const pc = (name, extra = {}) => ({ name, type: 'player', initiative: '', ...extra });
const npc = (name, extra = {}) => ({ name, type: 'npc', initiative: '10', ...extra });
// Second-turn twin shape as authored by the grant law (thiefsReflexesService).
const twin = (holder, extra = {}) => pc(`${holder} (Second Turn)`, { secondTurn: true, holderName: holder, ...extra });

describe('isCreaturePresent', () => {
    it('only player rows with away===true are absent; NPC rows are always present', () => {
        expect(isCreaturePresent(pc('A'))).toBe(true); // undefined ⇒ present
        expect(isCreaturePresent(pc('A', { away: false }))).toBe(true);
        expect(isCreaturePresent(pc('A', { away: true }))).toBe(false);
        expect(isCreaturePresent(npc('Goblin', { away: true }))).toBe(true); // flag meaningless off players
    });
});

describe('computeEndOfRoundInitiative', () => {
    it('lowest rolled value among PRESENT — blank ≠ 0, away rows contribute nothing', () => {
        expect(computeEndOfRoundInitiative([
            pc('A', { initiative: '18' }),
            pc('B', { initiative: '' }),               // unrolled — would yield 0 if blank counted
            pc('C', { initiative: '5', away: true }),  // would BE the min if away counted
            npc('G', { initiative: '12' }),
        ])).toBe(12);
    });
    it('null when nobody present has rolled', () => {
        expect(computeEndOfRoundInitiative([pc('A'), pc('B', { away: true, initiative: '5' })])).toBeNull();
        expect(computeEndOfRoundInitiative([])).toBeNull();
        expect(computeEndOfRoundInitiative(null)).toBeNull();
    });
});

describe('sortCreaturesForBoard', () => {
    it('rolled descending, unrolled after, AWAY rows strictly last', () => {
        const cs = { creatures: [
            pc('ZedAway', { initiative: '', away: true }),
            pc('AnnUnrolled', { initiative: '' }),
            npc('Goblin', { initiative: '3' }),
            pc('Bo', { initiative: '15' }),
            npc('Orc', { initiative: '20' }),
            pc('Cy', { initiative: '20' }),
        ] };
        sortCreaturesForBoard(cs);
        expect(cs.creatures.map(c => c.name)).toEqual(['Cy', 'Orc', 'Bo', 'Goblin', 'AnnUnrolled', 'ZedAway']);
    });

    it('equal-value ties: arrival key after natives; the key never overrides VALUES', () => {
        const cs = { creatures: [
            pc('FeyRanger', { initiative: '10', initiativeArrival: 2 }),
            pc('Bo', { initiative: '10', initiativeArrival: 1 }),
            npc('Goblin', { initiative: '10' }), // native — no key ⇒ sequence 0
            pc('Zed', { initiative: '9', initiativeArrival: 1 }), // lower value + key ⇒ still below every 10
        ] };
        sortCreaturesForBoard(cs);
        expect(cs.creatures.map(c => c.name)).toEqual(['Goblin', 'Bo', 'FeyRanger', 'Zed']);
    });
});

describe('applyPresenceChanges', () => {
    it('split marks away AND wipes initiative (card parks at the back)', () => {
        const cs = { creatures: [pc('Ann', { initiative: '17' }), pc('Bo', { initiative: '9' }), npc('Goblin')] };
        const changes = applyPresenceChanges(cs, { Ann: true });
        expect(changes).toEqual([{ name: 'Ann', away: true, initiative: '' }]);
        // Goblin(10) > Bo(9) > blanked-away Ann parked last.
        expect(cs.creatures.map(c => c.name)).toEqual(['Goblin', 'Bo', 'Ann']);
        expect(cs.creatures[2]).toMatchObject({ name: 'Ann', away: true, initiative: '' });
    });

    it('rejoin clears the flag and lands at the lowest PRESENT roll — strictly AFTER the same-value native (ruling 2026-12-09)', () => {
        // Pre-change present rolls: Ann 17 + Goblin 10 ⇒ end-of-round = 10.
        // Wren is unrolled (blank sorts below every rolled row) — a present
        // lower roll would itself be the min and become the landing slot.
        const cs = { creatures: [
            pc('Ann', { initiative: '17' }),
            npc('Goblin', { initiative: '10' }),
            pc('Wren', { initiative: '' }),
            pc('FeyRanger', { initiative: '', away: true }),
        ] };
        const changes = applyPresenceChanges(cs, { FeyRanger: false });
        expect(changes).toEqual([{ name: 'FeyRanger', away: false, initiative: '10' }]);
        expect(cs.creatures.find(c => c.name === 'FeyRanger').away).toBeUndefined();
        // Pre-fix name tie (FeyRanger < Goblin) wrongly acted before the slot
        // it copied: native first, then the rejoiner, then unrolled rows.
        expect(cs.creatures.map(c => c.name)).toEqual(['Ann', 'Goblin', 'FeyRanger', 'Wren']);
        expect(cs.creatures.find(c => c.name === 'FeyRanger').initiativeArrival).toBe(1);
    });

    it('blank landing (nobody rolled) leaves the slot blank and mints no arrival key', () => {
        const cs = { creatures: [pc('Ann', { initiative: '' }), pc('Bo', { initiative: '', away: true })] };
        const changes = applyPresenceChanges(cs, { Bo: false });
        expect(changes).toEqual([{ name: 'Bo', away: false, initiative: '' }]);
        expect(cs.creatures.find(c => c.name === 'Bo').initiativeArrival).toBeUndefined();
    });

    it('split wipes a landed arrival key (a stale arrival never bends a later tie)', () => {
        const cs = { creatures: [npc('Goblin', { initiative: '10' }), pc('Bo', { initiative: '', away: true })] };
        applyPresenceChanges(cs, { Bo: false }); // lands at 10, stamps seq 1
        expect(cs.creatures.find(c => c.name === 'Bo').initiativeArrival).toBe(1);
        applyPresenceChanges(cs, { Bo: true }); // split again — the key must not survive
        expect(cs.creatures.find(c => c.name === 'Bo').initiativeArrival).toBeUndefined();
    });

    it('bulk change computes the end-of-round slot ONCE against the pre-change present set', () => {
        const cs = { creatures: [
            pc('Ann', { initiative: '17' }),
            pc('Bo', { away: true, initiative: '' }),
            pc('Cy', { away: true, initiative: '' }),
            npc('Goblin', { initiative: '6' }),
        ] };
        const changes = applyPresenceChanges(cs, { Ann: true, Bo: false, Cy: false });
        // Pre-change lowest present = Goblin 6 — both rejoiners land there.
        expect(changes).toEqual([
            { name: 'Ann', away: true, initiative: '' },
            { name: 'Bo', away: false, initiative: '6' },
            { name: 'Cy', away: false, initiative: '6' },
        ]);
        // Board: the 6s land TOGETHER immediately after the native 6-holder
        // (one shared arrival sequence per call), deterministic name order
        // among themselves (Bo, Cy); blanked away Ann last. The native is
        // never stamped; co-rejoiners share ONE sequence.
        expect(cs.creatures.map(c => c.name)).toEqual(['Goblin', 'Bo', 'Cy', 'Ann']);
        expect(cs.creatures.find(c => c.name === 'Bo').initiativeArrival).toBe(1);
        expect(cs.creatures.find(c => c.name === 'Cy').initiativeArrival).toBe(1);
        expect(cs.creatures.find(c => c.name === 'Goblin').initiativeArrival).toBeUndefined();
    });

    it('inert inputs: unknown names, NPCs, unchanged state, missing rows', () => {
        const cs = { creatures: [pc('Ann', { initiative: '17' }), npc('Goblin')] };
        expect(applyPresenceChanges(cs, { Ghost: true, Goblin: true, Ann: false })).toEqual([]);
        expect(applyPresenceChanges(cs, { Ann: true })).toHaveLength(1);
        expect(applyPresenceChanges(cs, { Ann: true })).toEqual([]); // already away
        expect(applyPresenceChanges(null, { Ann: true })).toEqual([]);
        expect(applyPresenceChanges({ creatures: [] }, {})).toEqual([]);
    });

    it('successive calls re-stamp above prior arrivals (strict arrival order at shared values)', () => {
        const cs = { creatures: [
            npc('Goblin', { initiative: '10' }),
            pc('Bo', { initiative: '', away: true }),
            pc('Cy', { initiative: '', away: true }),
        ] };
        applyPresenceChanges(cs, { Bo: false }); // first landing ⇒ seq 1
        expect(cs.creatures.map(c => c.name)).toEqual(['Goblin', 'Bo', 'Cy']); // Cy away, parked last
        applyPresenceChanges(cs, { Cy: false }); // second call ⇒ seq 2 (above seq 1)
        expect(cs.creatures.find(c => c.name === 'Bo').initiativeArrival).toBe(1);
        expect(cs.creatures.find(c => c.name === 'Cy').initiativeArrival).toBe(2);
        expect(cs.creatures.map(c => c.name)).toEqual(['Goblin', 'Bo', 'Cy']);
    });

    // ── Second-turn twin rejoin anchoring (FU 2026-11-09) ──────────────────
    // The grant law (thiefsReflexesService.js) authors the twin at holder
    // initiative − 10; Away→Rejoin must re-anchor to that seam instead of
    // re-rolling to the end-of-round slot (the old 19→10→3 drift).

    it('ST rejoin re-anchors to the holder\'s CURRENT initiative − 10 (grant law, no clamp), not end-of-round', () => {
        const cs = { creatures: [
            pc('Ann', { initiative: '25' }),
            twin('Ann', { initiative: '', away: true }), // split wiped the slot
            pc('Cy', { initiative: '12' }), // end-of-round would be 12 — anchor wins
        ] };
        const changes = applyPresenceChanges(cs, { 'Ann (Second Turn)': false });
        expect(changes).toEqual([
            { name: 'Ann (Second Turn)', away: false, initiative: '15', holderName: 'Ann' },
        ]);
        expect(cs.creatures.find(c => c.name === 'Ann (Second Turn)').away).toBeUndefined();
        // The grant arithmetic has no clamp — mirrored exactly (8 − 10 = −2).
        const edited = { creatures: [pc('Ann', { initiative: '8' }), twin('Ann', { initiative: '', away: true })] };
        expect(applyPresenceChanges(edited, { 'Ann (Second Turn)': false })[0].initiative).toBe('-2');
    });

    it.each([
        // [label, creatures, toggled name, expected landing] — every shape
        // where the anchor is unavailable (null) must fall through to the
        // unchanged end-of-round law.
        ['holder initiative blank', [pc('Ann', { initiative: '' }), twin('Ann', { initiative: '', away: true }), pc('Cy', { initiative: '12' })], 'Ann (Second Turn)', '12'],
        ['holder row absent', [twin('Ghost', { initiative: '', away: true }), pc('Cy', { initiative: '12' })], 'Ghost (Second Turn)', '12'],
        ['twin without holderName', [pc('Zed', { initiative: '', away: true, secondTurn: true }), pc('Cy', { initiative: '9' })], 'Zed', '9'],
    ])('anchor unavailable (%s) ⇒ end-of-round law unchanged', (_label, creatures, name, expected) => {
        const changes = applyPresenceChanges({ creatures }, { [name]: false });
        expect(changes).toEqual([{ name, away: false, initiative: expected }]);
    });

    it('ST twin landing reuses the after-natives clause; anchor VALUE law unchanged', () => {
        // Ruling 2026-12-09: a twin re-anchor is still a rejoin landing — the
        // tie clause applies; String(holder − 10) is untouched. Holder Ann at
        // 20 ⇒ the twin lands at 10, tying native Goblin, above Zed 8.
        const cs = { creatures: [
            pc('Ann', { initiative: '20' }),
            npc('Goblin', { initiative: '10' }),
            pc('Zed', { initiative: '8' }),
            twin('Ann', { initiative: '', away: true }),
        ] };
        const changes = applyPresenceChanges(cs, { 'Ann (Second Turn)': false });
        expect(changes).toEqual([
            { name: 'Ann (Second Turn)', away: false, initiative: '10', holderName: 'Ann' },
        ]);
        expect(cs.creatures.map(c => c.name)).toEqual(['Ann', 'Goblin', 'Ann (Second Turn)', 'Zed']);
    });

    it('split still wipes a second-turn twin (away law unchanged)', () => {
        const cs = { creatures: [pc('Ann', { initiative: '25' }), twin('Ann', { initiative: '15' })] };
        const changes = applyPresenceChanges(cs, { 'Ann (Second Turn)': true });
        expect(changes).toEqual([{ name: 'Ann (Second Turn)', away: true, initiative: '' }]);
        const row = cs.creatures.find(c => c.name === 'Ann (Second Turn)');
        expect(row).toMatchObject({ away: true, initiative: '', secondTurn: true, holderName: 'Ann' });
        // Away rows park strictly last (holder 25 first).
        expect(cs.creatures.map(c => c.name)).toEqual(['Ann', 'Ann (Second Turn)']);
    });

    it('mixed bulk rejoin: PC lands end-of-round, ST twin anchors holder−10 (own law each)', () => {
        const cs = { creatures: [
            pc('Ann', { initiative: '25' }),
            twin('Ann', { initiative: '', away: true }),
            pc('Bo', { initiative: '', away: true }),
            npc('Goblin', { initiative: '6' }),
        ] };
        const changes = applyPresenceChanges(cs, { 'Ann (Second Turn)': false, Bo: false });
        expect(changes).toEqual([
            { name: 'Ann (Second Turn)', away: false, initiative: '15', holderName: 'Ann' },
            { name: 'Bo', away: false, initiative: '6' },
        ]);
    });
});
