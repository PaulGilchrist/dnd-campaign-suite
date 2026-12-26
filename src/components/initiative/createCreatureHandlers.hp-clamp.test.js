// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Regression lane for bug-initiative-hp-input-no-range-clamp: the GM HP input on
// Initiative creature cards used to write ANY parsed int straight into combatSummary
// (HP 99/7, HP −3/7 — un-dead monster, broken readout, zero hp_change audit rows).
// Pins, in the handler lane (leaf display bytes stay in CreatureHp.test.jsx):
//   - monster commits clamp into [0, effective max] (> max → max, ≤ 0 → 0 = the
//     app's monster death model, mirroring applyDamage's Math.max(0,…) floor)
//   - every committed override logs an hp_change entry in the damage-lane shape
//     (sourceName 'GM HP override', threshold 'dead'/'bloodied' stamps)
//   - player lane keeps the UNCLAMPED ceiling (temp-HP overshoot is legitimate);
//     the shared 0 death floor + death-save lane are pinned in
//     createCreatureHandlers.gm-hp-death-floor.test.js
//   - max-edit third-arg lane bypasses the clamp (MaxHpInput pre-clamps against
//     the NEW max, so the handler must not re-clamp against the old cap)
//   - delta-0 commits (clamped no-ops, untouched max-edit blurs) are silent:
//     zero writes, zero log
//   - placeholder rows without maxHp stay unclamped (legacy lane, cf. SP-069 table)
//   - SP-114: a spell summon clamped to 0 still vanishes
// Mock set mirrors createCreatureHandlers.sp069.test.js (+ logService).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createCreatureHandlers } from './createCreatureHandlers.js';
import { addEntry } from '../../services/ui/logService.js';
import storage from '../../services/ui/storage.js';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { vanishSummonAtZeroHp } from '../../services/combat/summons/summonedCreatureService.js';

vi.mock('../../services/ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));
vi.mock('../../services/ui/logService.js', () => ({
    getLog: vi.fn(async () => []),
    addEntry: vi.fn(async () => ({})),
}));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));
vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
    clearDeathSavePrompt: vi.fn(),
    sendDeathSavePrompt: vi.fn(),
}));
vi.mock('../../services/encounters/initiativeService.js', () => ({
    clearCombat: vi.fn(),
    setInitiative: vi.fn(),
    renameNpc: vi.fn(),
    setTarget: vi.fn(),
    removeNpc: vi.fn(),
    addNpc: vi.fn(),
    // createCreatureHandlers imports the shared PC-merge used by the guarded
    // +NPC lane (bug-initiative-concurrent-npc-spawn-lost-update) — the HP
    // lanes below never reach it, but the module mock must carry the export.
    mergeCombatSummaryWithCharacters: vi.fn((summary) => summary),
}));
vi.mock('../../services/combat/sessionService.js', () => ({ setSessionPhase: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/items/autoRewardService.js', () => ({ autoAwardCombatRewards: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/combat/thiefsReflexesService.js', () => ({
    maybeGrantThiefsReflexesSecondTurn: vi.fn(),
}));
vi.mock('../../services/combat/summons/summonedCreatureService.js', () => ({
    vanishSummonAtZeroHp: vi.fn(),
}));
vi.mock('../../services/rules/features/hypnoticPatternService.js', () => ({
    breakHypnoticPatternOnDamage: vi.fn(() => false),
}));
vi.mock('../../services/rules/effects/zoneDurationClock.js', () => ({
    sweepNewCombatClocks: vi.fn(() => Promise.resolve()),
}));

const campaignName = 'test-campaign';

function makeHandlers(creatures) {
    const combatSummary = { round: 1, creatures };
    const setCombatSummary = vi.fn();
    const handlers = createCreatureHandlers({
        combatSummary,
        campaignName,
        campaignNpcs: [],
        setNpcImages: vi.fn(),
        overlays: [],
        setCombatSummary,
        setActiveCreatureName: vi.fn(),
        characters: [],
        isLocalhost: true,
    });
    return { handlers, combatSummary, setCombatSummary };
}

const hpEntry = () => addEntry.mock.calls.find((c) => c[1]?.type === 'hp_change')?.[1];

beforeEach(() => {
    vi.clearAllMocks();
    // Deterministic runtime reads: no Aid/Feast bonuses, PC at 10/20.
    getRuntimeValue.mockImplementation((_key, prop) => {
        if (prop === 'currentHitPoints') return 10;
        if (prop === 'hitPoints') return 20;
        return null;
    });
});

describe('handleCreatureHpChange — monster clamp (bug-initiative-hp-input-no-range-clamp)', () => {
    it.each`
        committed | expected | desc
        ${99}     | ${7}     | ${'HP 99 on a 7-max goblin clamps to maxHp'}
        ${-3}     | ${0}     | ${'HP −3 clamps to 0 — the app\'s monster death floor'}
        ${0}      | ${0}     | ${'HP 0 stays 0'}
        ${5}      | ${5}     | ${'in-range edit persists cleanly'}
    `('$desc — commits $expected verbatim', ({ committed, expected }) => {
        const { handlers, combatSummary } = makeHandlers([
            { name: 'Goblin 1', type: 'npc', currentHp: 3, maxHp: 7 },
        ]);

        handlers.handleCreatureHpChange('Goblin 1', committed);

        expect(combatSummary.creatures[0].currentHp).toBe(expected);
    });

    it('clamp ceiling is the EFFECTIVE max (Aid/Heroes-Feast increases included)', () => {
        getRuntimeValue.mockImplementation((_key, prop) => {
            if (prop === 'aidHpMaxIncrease') return 5;
            return null;
        });
        const { handlers, combatSummary } = makeHandlers([
            { name: 'Goblin 1', type: 'npc', currentHp: 3, maxHp: 7 },
        ]);

        handlers.handleCreatureHpChange('Goblin 1', 99);

        expect(combatSummary.creatures[0].currentHp).toBe(12);
    });

    it('placeholder row without maxHp stays unclamped (legacy lane)', () => {
        const { handlers, combatSummary } = makeHandlers([
            { name: 'NPC 1', type: 'npc', currentHp: 10 },
        ]);

        handlers.handleCreatureHpChange('NPC 1', 50);

        expect(combatSummary.creatures[0].currentHp).toBe(50);
    });

    it('max-edit third-arg bypasses the clamp — current commits ABOVE the old cap when max is raised', () => {
        const { handlers, combatSummary } = makeHandlers([
            { name: 'Goblin 1', type: 'npc', currentHp: 3, maxHp: 7 },
        ]);

        // MaxHpInput pre-clamps current to the NEW max (9 > old cap 7); a
        // re-clamp against the old cap would stall currentHp at 7.
        handlers.handleCreatureHpChange('Goblin 1', 9, 9);

        expect(combatSummary.creatures[0].currentHp).toBe(9);
        expect(combatSummary.creatures[0].maxHp).toBe(9);
    });

    it.each([
        { desc: 'current-HP commit clamping to the unchanged value', committed: 99, newMax: undefined },
        { desc: 'max-edit blur with an untouched base max', committed: 7, newMax: 7 },
    ])('$desc is a silent no-op — zero writes, zero log', ({ committed, newMax }) => {
        const { handlers, combatSummary, setCombatSummary } = makeHandlers([
            { name: 'Goblin 1', type: 'npc', currentHp: 7, maxHp: 7 },
        ]);

        handlers.handleCreatureHpChange('Goblin 1', committed, newMax);

        expect(combatSummary.creatures[0].currentHp).toBe(7);
        expect(storage.set).not.toHaveBeenCalled();
        expect(setCombatSummary).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('spell-summon clamped to 0 still vanishes (SP-114 rides the clamped value)', () => {
        const { handlers, combatSummary } = makeHandlers([
            { name: 'Sprite', type: 'npc', currentHp: 5, maxHp: 30, summonedBy: 'Alice', summonSource: 'spell' },
        ]);

        handlers.handleCreatureHpChange('Sprite', -1);

        expect(combatSummary.creatures[0].currentHp).toBe(0);
        expect(vanishSummonAtZeroHp).toHaveBeenCalled();
    });
});

describe('handleCreatureHpChange — hp_change audit log', () => {
    it('logs the death override in the damage-lane entry shape with threshold dead', () => {
        const { handlers } = makeHandlers([
            { name: 'Goblin 1', type: 'npc', currentHp: 3, maxHp: 7 },
        ]);

        handlers.handleCreatureHpChange('Goblin 1', -3);

        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(hpEntry()).toEqual({
            type: 'hp_change',
            targetName: 'Goblin 1',
            sourceName: 'GM HP override',
            delta: -3,
            currentHp: 0,
            maxHp: 7,
            isHealing: false,
            isUnconscious: true,
            note: 'Manual GM edit from the initiative card.',
            threshold: 'dead',
        });
    });

    it.each([
        { desc: 'bloodied crossing stamps threshold bloodied', currentHp: 7, committed: 3, delta: -4, newHp: 3, threshold: 'bloodied' },
        // No threshold stamped on a within-combat bump (mirrors applyDamage: the
        // key is only added when a dead/bloodied line is actually crossed).
        { desc: 'upward override logs healing with the clamped currentHp and NO threshold', currentHp: 3, committed: 99, delta: 4, newHp: 7, threshold: undefined },
    ])('$desc', ({ currentHp, committed, delta, newHp, threshold }) => {
        const { handlers } = makeHandlers([
            { name: 'Goblin 1', type: 'npc', currentHp, maxHp: 7 },
        ]);

        handlers.handleCreatureHpChange('Goblin 1', committed);

        expect(hpEntry()).toMatchObject({ delta, currentHp: newHp, maxHp: 7, isHealing: delta > 0 });
        expect(hpEntry().threshold).toBe(threshold);
    });
});

describe('handleCreatureHpChange — player lane (unclamped ceiling; 0 floor lives in gm-hp-death-floor.test.js)', () => {
    it('player commit above max passes through unclamped (temp-HP overshoot)', () => {
        const { handlers, combatSummary } = makeHandlers([
            { name: 'Alice', type: 'player', currentHp: 10, maxHp: 20 },
        ]);

        handlers.handleCreatureHpChange('Alice', 99);

        expect(setRuntimeValue).toHaveBeenCalledWith('Alice', 'currentHitPoints', 99, campaignName);
        expect(combatSummary.creatures[0].currentHp).toBe(10); // card stays the NPC-lane store
        expect(hpEntry()).toMatchObject({ delta: 89, currentHp: 99, maxHp: 20, isHealing: true });
    });
});