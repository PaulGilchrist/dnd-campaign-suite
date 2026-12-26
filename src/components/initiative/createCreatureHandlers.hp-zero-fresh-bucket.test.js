// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-01
// Regression lane for bug-initiative-player-hp-zero-commit-dead-noop-before-
// bucket-hydration: on a freshly-entered board the character bucket carries
// only {hitPoints:max} (the mount seed never writes currentHitPoints until
// the first HP event) while the card DISPLAYS the max (buildPlayerDisplayFields
// ladder: currentHitPoints → hitPoints → roster stats). The commit handler's
// former `getRuntimeValue(currentHitPoints) ?? 0` floor fabricated an invisible
// 0, so committing 0 computed delta 0 and returned BEFORE any write, hp_change
// row, or death-save arm — the GM zero-HP adjudication lane was silently
// absent. Pins the fixed contract: the player old-HP read walks the SAME
// ladder the display uses; a 0-commit against a displayed 143 arms honestly
// (bucket write + counter reset + prompt + audit row); the display and the
// commit share resolvePlayerHpTruth.
// Mock set mirrors createCreatureHandlers.gm-hp-death-floor.test.js;
// displayCreatureUtils.js is NOT mocked — it rides the useRuntimeState mock.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createCreatureHandlers } from './createCreatureHandlers.js';
import { addEntry } from '../../services/ui/logService.js';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { clearDeathSavePrompt, sendDeathSavePrompt } from '../../services/combat/conditions/savePromptService.js';
import { resolvePlayerHpTruth, buildPlayerDisplayFields } from './displayCreatureUtils.js';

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
const CLEARED = [false, false, false];

function makeHandlers(creatures, characters = []) {
    const combatSummary = { round: 1, creatures };
    const handlers = createCreatureHandlers({
        combatSummary,
        campaignName,
        campaignNpcs: [],
        setNpcImages: vi.fn(),
        overlays: [],
        setCombatSummary: vi.fn(),
        setActiveCreatureName: vi.fn(),
        characters,
        isLocalhost: true,
    });
    return { handlers, combatSummary };
}

const hpEntry = () => addEntry.mock.calls.find((c) => c[1]?.type === 'hp_change')?.[1];
const hpWrites = () => setRuntimeValue.mock.calls.filter((c) => c[1] === 'currentHitPoints').map((c) => c[2]);

// Fresh-entered bucket (live-repro shape): mount-seeded {hitPoints:143} max,
// NO currentHitPoints mirror until the first HP event.
function freshBucket() {
    getRuntimeValue.mockImplementation((_key, prop) => {
        if (prop === 'hitPoints') return 143;
        return null;
    });
}

beforeEach(() => {
    vi.clearAllMocks();
});

describe('handleCreatureHpChange — fresh-entered bucket 0-commit (live repro)', () => {
    it('committing 0 arms the death-save lane against the DISPLAYED max, not an invisible 0 floor', () => {
        freshBucket();
        const { handlers } = makeHandlers([
            { name: 'AasimarTest', type: 'player', currentHp: 1, maxHp: 1 },
        ]);

        handlers.handleCreatureHpChange('AasimarTest', 0);

        // The canonical HP key + fresh death-save counters + the prompt — the
        // exact lane the pre-fix delta-0 early-return never reached.
        expect(setRuntimeValue).toHaveBeenCalledWith('AasimarTest', 'currentHitPoints', 0, campaignName);
        expect(setRuntimeValue).toHaveBeenCalledWith('AasimarTest', 'deathSaves', CLEARED, campaignName);
        expect(setRuntimeValue).toHaveBeenCalledWith('AasimarTest', 'deathFailures', CLEARED, campaignName);
        expect(sendDeathSavePrompt).toHaveBeenCalledWith(campaignName, expect.objectContaining({ targetName: 'AasimarTest' }));
        expect(clearDeathSavePrompt).not.toHaveBeenCalled();
        // Audit row rides the displayed truth: a 143-point crossing, dead threshold.
        expect(hpEntry()).toMatchObject({
            type: 'hp_change',
            targetName: 'AasimarTest',
            delta: -143,
            currentHp: 0,
            maxHp: 143,
            isHealing: false,
            isUnconscious: true,
            isPlayer: true,
            threshold: 'dead',
        });
    });

    it('a sub-max commit on the same fresh bucket records the honest delta from the displayed max', () => {
        freshBucket();
        const { handlers } = makeHandlers([
            { name: 'AasimarTest', type: 'player', currentHp: 1, maxHp: 1 },
        ]);

        handlers.handleCreatureHpChange('AasimarTest', 100);

        expect(hpWrites()).toEqual([100]);
        expect(hpEntry()).toMatchObject({ delta: -43, currentHp: 100, maxHp: 143 });
        // Still alive — no prompt, no counter churn.
        expect(sendDeathSavePrompt).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalledWith('AasimarTest', 'deathSaves', CLEARED, campaignName);
    });

    it('with no bucket at all the ladder falls back through roster stats (display parity)', () => {
        getRuntimeValue.mockReturnValue(null);
        const characters = [{ name: 'AasimarTest', computedStats: { hitPoints: 143 } }];
        const { handlers } = makeHandlers(
            [{ name: 'AasimarTest', type: 'player', currentHp: 1, maxHp: 1 }],
            characters,
        );

        handlers.handleCreatureHpChange('AasimarTest', 0);

        expect(hpWrites()).toEqual([0]);
        expect(sendDeathSavePrompt).toHaveBeenCalledWith(campaignName, expect.objectContaining({ targetName: 'AasimarTest' }));
        expect(hpEntry()).toMatchObject({ delta: -143, isUnconscious: true, threshold: 'dead' });
    });

    it('hpPending window (no bucket, no roster max yet): a 0-commit stays the delta-0 no-op the disabled input already prevents', () => {
        getRuntimeValue.mockReturnValue(null);
        const { handlers } = makeHandlers([
            { name: 'AasimarTest', type: 'player', currentHp: 1, maxHp: 1 },
        ]);

        handlers.handleCreatureHpChange('AasimarTest', 0);

        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(sendDeathSavePrompt).not.toHaveBeenCalled();
    });
});

describe('handleCreatureHpChange — hydrated-bucket controls (byte-unchanged)', () => {
    it('mirror present: oldHp still comes from currentHitPoints, never the ladder below it', () => {
        getRuntimeValue.mockImplementation((_key, prop) => {
            if (prop === 'currentHitPoints') return 100;
            if (prop === 'hitPoints') return 143;
            return null;
        });
        const { handlers } = makeHandlers([
            { name: 'AasimarTest', type: 'player', currentHp: 1, maxHp: 1 },
        ]);

        handlers.handleCreatureHpChange('AasimarTest', 0);

        expect(hpWrites()).toEqual([0]);
        expect(hpEntry()).toMatchObject({ delta: -100, currentHp: 0 });
        expect(sendDeathSavePrompt).toHaveBeenCalledTimes(1);
    });

    it('commit equal to the displayed truth stays the silent delta-0 no-op', () => {
        freshBucket();
        const { handlers } = makeHandlers([
            { name: 'AasimarTest', type: 'player', currentHp: 1, maxHp: 1 },
        ]);

        handlers.handleCreatureHpChange('AasimarTest', 143);

        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });
});

describe('resolvePlayerHpTruth — the ONE ladder display and commit share', () => {
    const row = { name: 'AasimarTest', type: 'player' };

    it('fresh bucket {hitPoints:max} reads AT MAX — currentHitPoints absence never fabricates 0', () => {
        freshBucket();
        expect(resolvePlayerHpTruth('AasimarTest', [])).toEqual({ maxHp: 143, currentHp: 143, hpPending: false });
    });

    it('display and commit see byte-identical HP through the same call', () => {
        freshBucket();
        const fields = buildPlayerDisplayFields(row, 'AasimarTest', []);
        expect(resolvePlayerHpTruth('AasimarTest', []).currentHp).toBe(fields.currentHp);
    });
});
