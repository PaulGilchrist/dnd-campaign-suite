// @maintained-by-ai 2026-12-13
// Behavioral coverage for displayCreatureUtils.js:
//  1. buildRuntimeConditions — maps the runtime activeConditions bucket to
//     badge rows, merging activeConditionMeta dc/ability and combatSummary-row
//     labels; crash-proof against malformed rows (2026-11-10 GB incident: one
//     object entry — key.charAt is not a function — froze the ENTIRE
//     Initiative view to zero cards in every tab; the label path now defends
//     via String(), so a stray entry renders a sanitized label and the board
//     keeps rendering).
//  2. buildPlayerDisplayFields hpPending settle gate (2026-11-16 XB) — while
//     BOTH the runtime hitPoints bucket and the roster character's own
//     hitPoints are absent (an SSE-replayed board paints before the
//     rules-engine enrichment resolves) the `?? 0` fallback is fabricated, so
//     the row is flagged hpPending and CreatureHp can disable the HP input
//     instead of showing a misleading live 0. Data-derived flip, never a
//     timer. Adjacent coverage lives elsewhere and is NOT duplicated here:
//     CreatureHp.test.jsx owns the component's consumption of the flag, and
//     createCreatureHandlers.hp-zero-fresh-bucket.test.js owns the
//     fresh-bucket AT-MAX face of resolvePlayerHpTruth ({hitPoints:max}, no
//     currentHitPoints → hpPending false).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
}));

import { buildRuntimeConditions, buildDisplayCreature, buildPlayerDisplayFields } from './displayCreatureUtils.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

const LOOKUP = 'ElderPaladin';

function stubRuntime(buckets) {
    getRuntimeValue.mockImplementation((name, key) => buckets[key] ?? null);
}

beforeEach(() => {
    getRuntimeValue.mockReset();
});

describe('buildRuntimeConditions — well-formed rows', () => {
    it('maps bare string keys to capitalized labels with stable ids; speed_zero keeps its special label', () => {
        stubRuntime({ activeConditions: ['poisoned', 'prone', 'speed_zero'] });
        const result = buildRuntimeConditions({ name: LOOKUP }, LOOKUP);
        expect(result).toEqual([
            { id: 'runtime-poisoned-0', key: 'poisoned', label: 'Poisoned', dc: 0, ability: 'con' },
            { id: 'runtime-prone-1', key: 'prone', label: 'Prone', dc: 0, ability: 'con' },
            { id: 'runtime-speed_zero-2', key: 'speed_zero', label: 'Speed 0', dc: 0, ability: 'con' },
        ]);
    });

    it('meta dc/ability rides the row; a matching combatSummary condition supplies label/dc/ability', () => {
        stubRuntime({
            activeConditions: ['poisoned', 'frightened'],
            activeConditionMeta: { poisoned: { dc: 13, ability: 'con' } },
        });
        const creature = { name: LOOKUP, conditions: [{ key: 'FRIGHTENED', label: 'Frightened (source)', dc: 11, ability: 'wis' }] };
        const [poisoned, frightened] = buildRuntimeConditions(creature, LOOKUP);
        expect(poisoned).toMatchObject({ label: 'Poisoned', dc: 13, ability: 'con' });
        expect(frightened).toMatchObject({ label: 'Frightened (source)', dc: 11, ability: 'wis' });
    });
});

describe('buildRuntimeConditions — malformed rows (crash-proof face)', () => {
    it('renders sanitized labels for non-string entries (number, object) and keeps mapping the rest', () => {
        stubRuntime({ activeConditions: ['poisoned', 7, { key: 'x', name: 'Prone' }, 'stunned'] });
        let result;
        expect(() => { result = buildRuntimeConditions({ name: LOOKUP }, LOOKUP); }).not.toThrow();
        expect(result).toHaveLength(4);
        expect(result[0].label).toBe('Poisoned');
        expect(result[1].label).toBe('7');
        // The GB incident entry: a sanitized non-empty string, never a crash.
        expect(typeof result[2].label).toBe('string');
        expect(result[2].label.length).toBeGreaterThan(0);
        expect(result[3].label).toBe('Stunned');
    });

    it('treats a non-array activeConditions value as empty (never throws)', () => {
        stubRuntime({ activeConditions: { 0: 'poisoned' } });
        expect(buildRuntimeConditions({ name: LOOKUP }, LOOKUP)).toEqual([]);
    });

    it('buildDisplayCreature keeps non-player cards rendering past a malformed row', () => {
        stubRuntime({ activeConditions: [{ key: 'x' }] });
        let displayed;
        expect(() => { displayed = buildDisplayCreature({ name: 'Goblin', type: 'monster' }, []); }).not.toThrow();
        expect(displayed.conditions).toHaveLength(1);
        expect(typeof displayed.conditions[0].label).toBe('string');
    });
});

describe('buildPlayerDisplayFields — hpPending fresh-mount settle flag', () => {
    const row = { name: LOOKUP, type: 'player' };

    it('pending while neither the runtime hitPoints bucket nor roster stats carry a max', () => {
        stubRuntime({});
        const fields = buildPlayerDisplayFields(row, LOOKUP, []);
        // The fabricated 0 fallback still rides the object — the gate consumes
        // the flag, not the number.
        expect(fields).toMatchObject({ currentHp: 0, maxHp: 0, hpPending: true });
    });

    it('settles when the roster character arrives with its own hitPoints', () => {
        stubRuntime({});
        const characters = [{ name: LOOKUP, hitPoints: 143 }];
        const fields = buildPlayerDisplayFields(row, LOOKUP, characters);
        expect(fields).toMatchObject({ currentHp: 143, maxHp: 143, hpPending: false });
    });

    it('settles on the runtime bucket — the currentHitPoints mirror flows, and a 0-valued max is data, not a gap', () => {
        // Mirror-distinct values: currentHp must come from currentHitPoints (15),
        // not the bucket max (20). The 1/1 creation-bake placeholder (pitfall 37)
        // is the same lane with equal values.
        stubRuntime({ hitPoints: 20, currentHitPoints: 15 });
        expect(buildPlayerDisplayFields(row, LOOKUP, [])).toMatchObject({ currentHp: 15, maxHp: 20, hpPending: false });
        // A baked 0 max settles enabled — the gate tests `== null`, never falsy.
        stubRuntime({ hitPoints: 0 });
        expect(buildPlayerDisplayFields(row, LOOKUP, []).hpPending).toBe(false);
    });

    it('buildDisplayCreature stamps hpPending only on player rows — monster rows ride their own HP', () => {
        stubRuntime({});
        const goblin = buildDisplayCreature({ name: 'Goblin', type: 'npc', currentHp: 5, maxHp: 7 }, []);
        expect(goblin.hpPending).toBeUndefined();
        expect(goblin.currentHp).toBe(5);
        const pc = buildDisplayCreature(row, []);
        expect(pc.hpPending).toBe(true);
    });
});
