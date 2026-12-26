// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// W22=A (owner ruling 2026-11-30): hp_max_reduce is class 5 (no authored end
// ⇒ indeterminate ⇒ MANUAL GM ONLY — AGENTS.md duration law). This file owns
// the refund lane of manualEndHpMaxReduce: NPC cs refund + §296 variant
// discipline + currentHp re-fit, the PC hitPoints/hpMaxReduction pair,
// per-target isolation, ledger eviction wiring, the invalid-baseMax negative,
// and the no-ledger false branch. Sibling ownership: badge ✕ dispatch lives
// in ConditionEffectBadges.hp-max-reduce-removal.test.jsx; producers (register
// stamp, Aura-of-Life gate) in hpMaxReduceService.aura-of-life.test.js; the
// row→subject resolution law (scalar/array/targetName shapes) and the
// drain-to-evict bucket writer are unit-owned by targetEffectsBucket.test.js,
// so this file witnesses ONE regression shape (targetName-only, the live bug
// bug-te-badge-removal-inert-on-target-name-only-rows) instead of re-proving
// every shape through the service.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
}));
vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => null),
    setCombatSummaryCache: vi.fn(),
}));
vi.mock('../../ui/storage.js', () => ({
    default: { set: vi.fn() },
}));

import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary, setCombatSummaryCache } from '../../encounters/combatData.js';
import storage from '../../ui/storage.js';
import { manualEndHpMaxReduce } from './hpMaxReduceManualEnd.js';

const CAMPAIGN = 'test-campaign';

describe('manualEndHpMaxReduce — W22=A manual GM cure of the class-5 HP-max drain', () => {
    let effects;
    let cs;

    beforeEach(() => {
        vi.clearAllMocks();
        effects = [];
        cs = { creatures: [] };
        getRuntimeValue.mockImplementation((name, key) => {
            if (name === 'campaign' && key === 'targetEffects') return effects;
            return null;
        });
        setRuntimeValue.mockImplementation(() => {});
        getCombatSummary.mockReturnValue(cs);
    });

    const te = (overrides = {}) => ({
        effect: 'hp_max_reduce', target: 'Bandit 1', source: 'Specter 1',
        baseMax: 11, reduced: 7, max: 4, duration: 'until_cured', ...overrides,
    });

    const writes = (name, key) =>
        setRuntimeValue.mock.calls.filter(([n, k]) => n === name && k === key);

    it('refunds the NPC cs entry, leaves other rows and creatures untouched, and persists the summary', () => {
        const bandit = { name: 'Bandit 1', type: 'monster', maxHp: 4, currentHp: 3 };
        const theirs = { name: 'Bandit 2', type: 'monster', maxHp: 3, currentHp: 3 };
        cs.creatures = [bandit, theirs];
        // Scoping witnesses: a foreign EFFECT on the same victim (blur) and a
        // foreign hp_max_reduce row on ANOTHER victim — both must survive the
        // eviction POST byte-shape (4-arg SYNCED write; every seat sees the
        // cure and keeps its own effects).
        const other = { effect: 'blur', target: 'Bandit 1', source: 'Other' };
        const foreign = te({ target: 'Bandit 2', baseMax: 10, reduced: 7, max: 3 });
        effects = [te(), other, foreign];

        expect(manualEndHpMaxReduce(CAMPAIGN, 'Bandit 1')).toBe(true);
        expect(bandit).toMatchObject({ maxHp: 11, currentHp: 3 });
        // §296 discipline: only variants the entry already carries are
        // re-stamped — currentHp 3 ≤ baseMax stays, phantom keys never appear.
        expect('maxHitPoints' in bandit).toBe(false);
        expect('currentHitPoints' in bandit).toBe(false);
        // Per-creature isolation: Bandit 2's cs entry is untouched.
        expect(theirs).toMatchObject({ maxHp: 3, currentHp: 3 });
        expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, CAMPAIGN);
        expect(setCombatSummaryCache).toHaveBeenCalledWith(cs, CAMPAIGN);
        expect(writes('campaign', 'targetEffects')).toEqual([
            ['campaign', 'targetEffects', [other, foreign], CAMPAIGN],
        ]);
    });

    it('re-fits currentHp under the restored maximum and re-stamps the carried variants', () => {
        const bandit = {
            name: 'Bandit 1', type: 'monster',
            maxHp: 4, maxHitPoints: 11, currentHp: 12, currentHitPoints: 12,
        };
        cs.creatures = [bandit];
        effects = [te()];

        expect(manualEndHpMaxReduce(CAMPAIGN, 'Bandit 1')).toBe(true);
        expect(bandit).toMatchObject({ maxHp: 11, maxHitPoints: 11, currentHp: 11, currentHitPoints: 11 });
    });

    it('PC victims get the exact hitPoints + hpMaxReduction pair greaterRestorationHandler consumes', () => {
        const hero = { name: 'hero', type: 'player', maxHp: 20, currentHp: 8 };
        cs.creatures = [hero];
        effects = [te({ target: 'hero', baseMax: 30, reduced: 10, max: 20 })];

        expect(manualEndHpMaxReduce(CAMPAIGN, 'hero')).toBe(true);
        expect(hero).toMatchObject({ maxHp: 30, currentHp: 8 }); // 8 ≤ 30: untouched
        // SYNCED (4-arg) writes — byte-symmetric with the removed long-rest
        // lane's numbers, but broadcast per the manual-cure doctrine.
        expect(writes('hero', 'hitPoints')).toEqual([['hero', 'hitPoints', 30, CAMPAIGN]]);
        expect(writes('hero', 'hpMaxReduction')).toEqual([['hero', 'hpMaxReduction', 0, CAMPAIGN]]);
    });

    it('every drain row on the same victim is evicted; the emptied bucket DELETEs the key, never an [] ghost', () => {
        const bandit = { name: 'Bandit 1', type: 'monster', maxHp: 2, currentHp: 9 };
        cs.creatures = [bandit];
        effects = [te({ reduced: 9, max: 2 }), te({ reduced: 5, max: 6, source: 'Specter 2' })];

        expect(manualEndHpMaxReduce(CAMPAIGN, 'Bandit 1')).toBe(true);
        // Refund runs per ledger row (the loop does not stop at the first).
        expect(bandit).toMatchObject({ maxHp: 11, currentHp: 9 });
        expect(writes('campaign', 'targetEffects')).toEqual([]);
        expect(deleteRuntimeKey).toHaveBeenCalledTimes(1);
        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
    });

    it('unresolvable baseMax evicts the ledger honestly without fabricating a refund', () => {
        const bandit = { name: 'Bandit 1', type: 'monster', maxHp: 4, currentHp: 4 };
        cs.creatures = [bandit];
        effects = [te({ baseMax: undefined, max: undefined })];

        expect(manualEndHpMaxReduce(CAMPAIGN, 'Bandit 1')).toBe(true);
        expect(bandit).toMatchObject({ maxHp: 4, currentHp: 4 });
        expect(storage.set).not.toHaveBeenCalled();
        expect(setCombatSummaryCache).not.toHaveBeenCalled();
        // Sole ledger evicted → the drained bucket evicts the key, not `[]`.
        expect(writes('campaign', 'targetEffects')).toEqual([]);
        expect(deleteRuntimeKey).toHaveBeenCalledTimes(1);
        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
    });

    it('no standing ledger → false, zero writes, zero combatSummary touches', () => {
        effects = [{ effect: 'blur', target: 'Bandit 1' }];
        expect(manualEndHpMaxReduce(CAMPAIGN, 'Bandit 1')).toBe(false);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(deleteRuntimeKey).not.toHaveBeenCalled();
        expect(storage.set).not.toHaveBeenCalled();
        expect(setCombatSummaryCache).not.toHaveBeenCalled();
        expect(getCombatSummary).not.toHaveBeenCalled();
    });

    // Regression (bug-te-badge-removal-inert-on-target-name-only-rows): the
    // read law (1acc4a2e2) resolves a row's subject via resolveTeTarget, so a
    // targetName-only row (wildcard change-data writes skip the write-seam
    // normalizer) that DISPLAYS a badge must be refundable+evictable by the
    // same ✕ — previously both raw te.target filters treated it as invisible
    // and the click was a silent zero-delta no-op. ONE witness shape here;
    // the full shape matrix is unit-owned by targetEffectsBucket.test.js.
    it('targetName-only row (no target key) refunds the cs entry and evicts the ledger', () => {
        const bandit = { name: 'Bandit 1', type: 'monster', maxHp: 4, currentHp: 3 };
        cs.creatures = [bandit];
        effects = [{ effect: 'hp_max_reduce', targetName: 'Bandit 1', source: 'QA', baseMax: 11 }];

        expect(manualEndHpMaxReduce(CAMPAIGN, 'Bandit 1')).toBe(true);
        expect(bandit).toMatchObject({ maxHp: 11, currentHp: 3 });
        expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, CAMPAIGN);
        // Sole ledger evicted → drain-to-evict, never the `[]` ghost bucket.
        expect(writes('campaign', 'targetEffects')).toEqual([]);
        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
    });
});
