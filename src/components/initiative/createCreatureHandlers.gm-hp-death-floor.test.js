// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Regression lane for bug-gm-hp-input-negative-player-hp: the GM HP input on a PLAYER
// card used to (a) persist negative commits straight into the canonical runtime key
// currentHitPoints (e.g. −50), (b) log a self-contradicting hp_change row — threshold
// 'dead' but isUnconscious:false (the !isPlayer exclusion) — and (c) skip the death-save
// adjudication the whole combat pipeline depends on (no prompt on a drop to 0).
// Pins the fixed PLAYER-lane contract, mirroring the damage lane (applyDamage death
// floor, logDamageApplication isUnconscious:isDead, handlePlayerZeroHpAndConcentration
// prompt):
//   - a negative commit floors at 0, and the flopped row is coherent: dead threshold
//     AND isUnconscious:true, in one alive→down crossing that also arms the death-save
//     lane (fresh counter reset + sendDeathSavePrompt keyed to the target)
//   - down→down (floor no-op) never re-prompts; revival across 0 still clears the prompt
//   - the monster lane never pays a death-save prompt (currentHp <= 0 IS the monster
//     death model). Sibling coverage kept out of this file: the monster clamp +
//     dead-row bytes live in hp-clamp.test.js; the fresh-bucket HP ladder and the
//     plain 0-commit arming live in hp-zero-fresh-bucket.test.js.
// Mock set mirrors createCreatureHandlers.hp-clamp.test.js (+ sendDeathSavePrompt).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createCreatureHandlers } from './createCreatureHandlers.js';
import { addEntry } from '../../services/ui/logService.js';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { clearDeathSavePrompt, sendDeathSavePrompt } from '../../services/combat/conditions/savePromptService.js';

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
    // +NPC lane (bug-initiative-concurrent-npc-spawn-lost-update) — the death-floor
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
const CLEARED = [false, false, false];

function makeHandlers(creatures) {
    const combatSummary = { round: 1, creatures };
    const handlers = createCreatureHandlers({
        combatSummary,
        campaignName,
        campaignNpcs: [],
        setNpcImages: vi.fn(),
        overlays: [],
        setCombatSummary: vi.fn(),
        setActiveCreatureName: vi.fn(),
        characters: [],
        isLocalhost: true,
    });
    return { handlers, combatSummary };
}

const hpEntry = () => addEntry.mock.calls.find((c) => c[1]?.type === 'hp_change')?.[1];
const hpWrites = () => setRuntimeValue.mock.calls.filter((c) => c[1] === 'currentHitPoints').map((c) => c[2]);

// AasimarTest-sized PC: runtime 143/143.
function playerAt(hp) {
    getRuntimeValue.mockImplementation((_key, prop) => {
        if (prop === 'currentHitPoints') return hp;
        if (prop === 'hitPoints') return 143;
        return null;
    });
}

beforeEach(() => {
    vi.clearAllMocks();
    playerAt(143);
});

describe('handleCreatureHpChange — player death floor (bug-gm-hp-input-negative-player-hp)', () => {
    it('negative commit floors at 0, logs the coherent dead row, and arms the death-save lane', () => {
        const { handlers } = makeHandlers([{ name: 'AasimarTest', type: 'player', currentHp: 143, maxHp: 143 }]);

        handlers.handleCreatureHpChange('AasimarTest', -50);

        // The canonical key never sees the negative — exactly one write, at 0.
        expect(setRuntimeValue).toHaveBeenCalledWith('AasimarTest', 'currentHitPoints', 0, campaignName);
        expect(hpWrites()).toEqual([0]);
        // The flopped row is coherent: dead threshold AND isUnconscious:true (the
        // damage-lane byte the old !isPlayer exclusion contradicted).
        expect(hpEntry()).toMatchObject({
            type: 'hp_change',
            targetName: 'AasimarTest',
            sourceName: 'GM HP override',
            delta: -143,
            currentHp: 0,
            maxHp: 143,
            isHealing: false,
            isUnconscious: true,
            threshold: 'dead',
        });
        // The alive→down crossing engages the death-save lane: fresh counter
        // reset + prompt keyed to the target.
        expect(setRuntimeValue).toHaveBeenCalledWith('AasimarTest', 'deathSaves', CLEARED, campaignName);
        expect(setRuntimeValue).toHaveBeenCalledWith('AasimarTest', 'deathFailures', CLEARED, campaignName);
        expect(sendDeathSavePrompt).toHaveBeenCalledWith(campaignName, {
            promptId: expect.any(String),
            targetName: 'AasimarTest',
        });
    });

    it('already-down PC: negative floors to a delta-0 silent no-op — never re-prompts', () => {
        playerAt(0);
        const { handlers, combatSummary } = makeHandlers([{ name: 'AasimarTest', type: 'player', currentHp: 0, maxHp: 143 }]);

        handlers.handleCreatureHpChange('AasimarTest', -50);

        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(sendDeathSavePrompt).not.toHaveBeenCalled();
        expect(combatSummary.creatures[0].currentHp).toBe(0);
    });

    it('revival across 0 still clears death-save state and the pending prompt, no new prompt', () => {
        playerAt(0);
        const { handlers } = makeHandlers([{ name: 'AasimarTest', type: 'player', currentHp: 0, maxHp: 143 }]);

        handlers.handleCreatureHpChange('AasimarTest', 143);

        expect(setRuntimeValue).toHaveBeenCalledWith('AasimarTest', 'currentHitPoints', 143, campaignName);
        expect(setRuntimeValue).toHaveBeenCalledWith('AasimarTest', 'isDead', 0, campaignName);
        expect(clearDeathSavePrompt).toHaveBeenCalledWith(campaignName, 'AasimarTest');
        expect(sendDeathSavePrompt).not.toHaveBeenCalled();
        expect(hpEntry()).toMatchObject({ delta: 143, currentHp: 143, isHealing: true, isUnconscious: false });
    });
});

describe('handleCreatureHpChange — monster lane control (clamp + dead-row bytes live in hp-clamp.test.js)', () => {
    it('a monster dropped to 0 never pays a death-save prompt — currentHp <= 0 IS the monster death model', () => {
        const { handlers, combatSummary } = makeHandlers([{ name: 'Goblin', type: 'npc', currentHp: 7, maxHp: 7 }]);

        handlers.handleCreatureHpChange('Goblin', -3);

        // Sanity: the commit was processed and floored, so the negative prompt
        // assertion below is not vacuously true.
        expect(combatSummary.creatures[0].currentHp).toBe(0);
        expect(sendDeathSavePrompt).not.toHaveBeenCalled();
    });
});
