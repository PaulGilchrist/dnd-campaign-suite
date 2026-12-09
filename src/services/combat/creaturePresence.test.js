// @maintained-by-ai 2026-11-08
// Split-party presence core (plan initiative-split-party): the away-flag
// predicate, the end-of-round rejoin slot, board sort (away rows LAST), and
// the shared presence mutation both the card toggle and the bulk modal ride.
// Ruling 2026-12-09 (run CF): the end-of-round arrival tie law — a landing
// rejoiner carries `initiativeArrival` and sorts strictly after same-value
// natives. Turn-navigation consumption is pinned in
// initiativeService.presence.test.js.
import { describe, it, expect } from 'vitest';
import {
    isCreaturePresent,
    computeEndOfRoundInitiative,
    sortCreaturesForBoard,
    applyPresenceChanges,
} from './creaturePresence.js';

const pc = (name, extra = {}) => ({ name, type: 'player', initiative: '', ...extra });
const npc = (name, extra = {}) => ({ name, type: 'npc', initiative: '10', ...extra });

describe('isCreaturePresent', () => {
    it('player rows: only away===true is absent (undefined/false ⇒ present)', () => {
        expect(isCreaturePresent(pc('A'))).toBe(true);
        expect(isCreaturePresent(pc('A', { away: false }))).toBe(true);
        expect(isCreaturePresent(pc('A', { away: true }))).toBe(false);
    });
    it('NPC/monster rows are always present (flag meaningless off players)', () => {
        expect(isCreaturePresent(npc('Goblin', { away: true }))).toBe(true);
    });
});

describe('computeEndOfRoundInitiative', () => {
    it('returns the lowest rolled value among PRESENT creatures', () => {
        expect(computeEndOfRoundInitiative([
            pc('A', { initiative: '18' }), pc('B', { initiative: '7' }), npc('G', { initiative: '12' }),
        ])).toBe(7);
    });
    it('blank slots are unrolled, not zero; away rows contribute nothing', () => {
        expect(computeEndOfRoundInitiative([
            pc('A', { initiative: '' }), pc('B', { initiative: '9', away: true }), npc('G', { initiative: '12' }),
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

    it('equal-value ties: arrival key after natives, higher sequence after lower, absent ⇒ 0', () => {
        const cs = { creatures: [
            pc('FeyRanger', { initiative: '10', initiativeArrival: 2 }),
            pc('Bo', { initiative: '10', initiativeArrival: 1 }),
            npc('Goblin', { initiative: '10' }), // native — no key ⇒ sequence 0
            pc('Aria', { initiative: '10', away: true, initiativeArrival: 9 }), // away wins over any key
        ] };
        sortCreaturesForBoard(cs);
        expect(cs.creatures.map(c => c.name)).toEqual(['Goblin', 'Bo', 'FeyRanger', 'Aria']);
    });

    it('the arrival key only ever consumes EQUAL-value ties — values still rule outright', () => {
        const cs = { creatures: [
            pc('Bo', { initiative: '9', initiativeArrival: 1 }),
            npc('Goblin', { initiative: '10' }),
        ] };
        sortCreaturesForBoard(cs);
        expect(cs.creatures.map(c => c.name)).toEqual(['Goblin', 'Bo']);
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

    it('rejoin clears the flag and auto-lands at the lowest PRESENT roll', () => {
        const cs = { creatures: [pc('Ann', { initiative: '17' }), pc('Bo', { initiative: '9', away: true, }) , pc('Cy', { initiative: '12' })] };
        cs.creatures[1].initiative = ''; // split wipes it — the realistic rejoin base
        const changes = applyPresenceChanges(cs, { Bo: false });
        expect(changes).toEqual([{ name: 'Bo', away: false, initiative: '12' }]);
        expect(cs.creatures.find(c => c.name === 'Bo').away).toBeUndefined();
        // Lowest present roll is 12 (Cy); Bo lands there and sorts AFTER the
        // native 12-holder (arrival key, ruling 2026-12-09) — pre-fix the name
        // tie (Bo < Cy) wrongly put the rejoiner first.
        expect(cs.creatures.map(c => c.name)).toEqual(['Ann', 'Cy', 'Bo']);
        expect(cs.creatures.find(c => c.name === 'Bo').initiativeArrival).toBe(1);
    });

    it('rejoin with nobody rolled leaves the slot blank', () => {
        const cs = { creatures: [pc('Ann', { initiative: '' }), pc('Bo', { away: true, initiative: '' })] };
        const changes = applyPresenceChanges(cs, { Bo: false });
        expect(changes).toEqual([{ name: 'Bo', away: false, initiative: '' }]);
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
        // among themselves (Bo, Cy); blanked away Ann last.
        expect(cs.creatures.map(c => c.name)).toEqual(['Goblin', 'Bo', 'Cy', 'Ann']);
        const bo = cs.creatures.find(c => c.name === 'Bo');
        const cy = cs.creatures.find(c => c.name === 'Cy');
        expect(bo.initiativeArrival).toBe(1);
        expect(cy.initiativeArrival).toBe(1); // co-rejoiners share ONE sequence
        expect(cs.creatures.find(c => c.name === 'Goblin').initiativeArrival).toBeUndefined();
        expect(cs.creatures.find(c => c.name === 'Ann').initiativeArrival).toBeUndefined();
    });

    it('inert inputs: unknown names, NPCs, unchanged state, missing rows', () => {
        const cs = { creatures: [pc('Ann', { initiative: '17' }), npc('Goblin')] };
        expect(applyPresenceChanges(cs, { Ghost: true, Goblin: true, Ann: false })).toEqual([]);
        expect(applyPresenceChanges(cs, { Ann: true })).toHaveLength(1);
        expect(applyPresenceChanges(cs, { Ann: true })).toEqual([]); // already away
        expect(applyPresenceChanges(null, { Ann: true })).toEqual([]);
        expect(applyPresenceChanges({ creatures: [] }, {})).toEqual([]);
    });

    // ── End-of-round arrival tie law (owner ruling 2026-12-09, run CF) ─────
    // "End of the round" governs ORDERING, not just the value: a landing
    // rejoiner sorts strictly AFTER every present creature already holding
    // that initiative value, and still before anything lower. The value law
    // stays String(min present roll) — the clause only touches equal ties.
    it('run-CF inversion pin: FeyRanger rejoining at the Goblin\'s 10 sorts AFTER Goblin', () => {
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
        // Pre-fix name tie (FeyRanger < Goblin) wrongly acted before the slot
        // it copied. Post-fix: native first, then the rejoiner, then unrolled.
        expect(cs.creatures.map(c => c.name)).toEqual(['Ann', 'Goblin', 'FeyRanger', 'Wren']);
    });

    it('run-CF inversion at the lowest roll too: rejoiner lands at 8, sorts after Zed(8) before unrolled rows', () => {
        // Orc is unrolled (blank = −1), not a present 4 — a present lower roll
        // would BE the min and move the landing slot itself.
        const cs = { creatures: [
            npc('Goblin', { initiative: '10' }),
            npc('Zed', { initiative: '8' }),
            pc('Orc', { initiative: '' }),
            pc('FeyRanger', { initiative: '', away: true }),
        ] };
        const changes = applyPresenceChanges(cs, { FeyRanger: false });
        expect(changes).toEqual([{ name: 'FeyRanger', away: false, initiative: '8' }]);
        expect(cs.creatures.map(c => c.name)).toEqual(['Goblin', 'Zed', 'FeyRanger', 'Orc']);
    });

    it('non-tie landing keeps its value-derived position (clause only touches ties)', () => {
        // Hero end-of-round always ties the lowest native; the plain
        // strictly-between landing is the twin anchor (holder − 10 = 15,
        // between Zed 20 and Cy 12 — no equal-value native at all).
        const cs = { creatures: [
            pc('Zed', { initiative: '20' }),
            pc('Ann', { initiative: '25' }),
            twin('Ann', { initiative: '', away: true }),
            pc('Cy', { initiative: '12' }),
        ] };
        const changes = applyPresenceChanges(cs, { 'Ann (Second Turn)': false });
        expect(changes).toEqual([
            { name: 'Ann (Second Turn)', away: false, initiative: '15', holderName: 'Ann' },
        ]);
        expect(cs.creatures.map(c => c.name)).toEqual(['Ann', 'Zed', 'Ann (Second Turn)', 'Cy']);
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

    it('blank landing (nobody rolled) mints no arrival key; split wipes one', () => {
        const cs = { creatures: [pc('Ann', { initiative: '' }), pc('Bo', { initiative: '', away: true })] };
        applyPresenceChanges(cs, { Bo: false });
        expect(cs.creatures.find(c => c.name === 'Bo').initiativeArrival).toBeUndefined();
        // Land with a value, then split again — the wipe clears the key too.
        const cs2 = { creatures: [npc('Goblin', { initiative: '10' }), pc('Bo', { initiative: '', away: true })] };
        applyPresenceChanges(cs2, { Bo: false });
        expect(cs2.creatures.find(c => c.name === 'Bo').initiativeArrival).toBe(1);
        applyPresenceChanges(cs2, { Bo: true });
        expect(cs2.creatures.find(c => c.name === 'Bo').initiativeArrival).toBeUndefined();
    });

    // ── Second-turn twin rejoin anchoring (FU 2026-11-09) ──────────────────
    // The grant law (thiefsReflexesService.js) authors the twin at holder
    // initiative − 10; Away→Rejoin must re-anchor to that seam instead of
    // re-rolling to the end-of-round slot (the old 19→10→3 drift).
    const twin = (holder, extra = {}) => pc(`${holder} (Second Turn)`, { secondTurn: true, holderName: holder, ...extra });

    it('split still wipes a second-turn twin (away law unchanged)', () => {
        const cs = { creatures: [pc('Ann', { initiative: '25' }), twin('Ann', { initiative: '15' })] };
        const changes = applyPresenceChanges(cs, { 'Ann (Second Turn)': true });
        expect(changes).toEqual([{ name: 'Ann (Second Turn)', away: true, initiative: '' }]);
        const row = cs.creatures.find(c => c.name === 'Ann (Second Turn)');
        expect(row).toMatchObject({ away: true, initiative: '', secondTurn: true, holderName: 'Ann' });
        // Away rows park strictly last (holder 25 first).
        expect(cs.creatures.map(c => c.name)).toEqual(['Ann', 'Ann (Second Turn)']);
    });

    it('ST rejoin re-anchors to holder initiative − 10 (grant law), not end-of-round', () => {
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
    });

    it('ST rejoin anchors to the holder\'s CURRENT initiative (seam follows edits)', () => {
        const cs = { creatures: [pc('Ann', { initiative: '8' }), twin('Ann', { initiative: '', away: true })] };
        const changes = applyPresenceChanges(cs, { 'Ann (Second Turn)': false });
        // 8 − 10 = −2: the grant arithmetic has no clamp — mirrored exactly.
        expect(changes[0].initiative).toBe('-2');
    });

    it('ST rejoin falls back to end-of-round when holder initiative is blank', () => {
        const cs = { creatures: [
            pc('Ann', { initiative: '' }), // holder unrolled
            twin('Ann', { initiative: '', away: true }),
            pc('Cy', { initiative: '12' }),
        ] };
        const changes = applyPresenceChanges(cs, { 'Ann (Second Turn)': false });
        expect(changes).toEqual([{ name: 'Ann (Second Turn)', away: false, initiative: '12' }]);
    });

    it('ST rejoin falls back to end-of-round when the holder row is absent', () => {
        const cs = { creatures: [twin('Ghost', { initiative: '', away: true }), pc('Cy', { initiative: '12' })] };
        const changes = applyPresenceChanges(cs, { 'Ghost (Second Turn)': false });
        expect(changes).toEqual([{ name: 'Ghost (Second Turn)', away: false, initiative: '12' }]);
    });

    it('ST twin without holderName keeps the end-of-round law', () => {
        const cs = { creatures: [pc('Zed', { initiative: '', away: true, secondTurn: true }), pc('Cy', { initiative: '9' })] };
        const changes = applyPresenceChanges(cs, { Zed: false });
        expect(changes).toEqual([{ name: 'Zed', away: false, initiative: '9' }]);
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

    it('non-ST rows are byte-identical to the old law (PC lands lowest present roll)', () => {
        // Same fixture as the classic rejoin test — no holderName/secondTurn
        // anywhere, end-of-round must win exactly as before.
        const cs = { creatures: [pc('Ann', { initiative: '17' }), pc('Bo', { away: true }), pc('Cy', { initiative: '12' })] };
        const changes = applyPresenceChanges(cs, { Bo: false });
        expect(changes).toEqual([{ name: 'Bo', away: false, initiative: '12' }]);
    });
});
