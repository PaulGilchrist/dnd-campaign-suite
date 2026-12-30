// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Owned contract: Initiative.jsx's INLINE window-event listeners —
//   concentration-result (Initiative.jsx:876-882 NOTE: regression-pinned as
//   ABSENT per bug-concentration-broken-double-log-rows — the page-singleton
//   consumer in useLoggedDiceRollEventHandlers is the ONE adjudicator),
//   death-save-result (Initiative.jsx:884-913), and the keydown navigation
//   block (Initiative.jsx:981-1003, fix#362 — re-homed here per the
//   navigationHandlers.test.jsx:16-20 ruling; factory lanes have no DOM).
//   These listeners are not factory-owned: no lane in createConcentrationHandlers,
//   createCreatureHandlers, createEffectAdderHandlers, createNpcClickHandler or
//   createRollConditionSaveHandler dispatches or handles these events. Dispatch-side
//   contracts live in ConcentrationPromptModal/DeathSavePromptModal tests; this file
//   pins only what the listeners DO with a dispatched event: name matching (exact
//   and "Name " prefix), runtime-store vs combatSummary-mirror persistence split,
//   the single-writer hpWritten law, and no-op honesty on every guard branch.
// Family map (initiative sweep, 2026-11-28) — cut with cites, do NOT re-test here:
//   mount census/adoption/clear-flow + ONE-shared-Subscriber → initiative.test.jsx (#2199)
//   initiative-rolled seam (per-creature clears, Hunter's Mark, dominated) → #2202
//   +NPC picker-open wiring ("+" keydown + button) → owned here; the picker's
//     list/popup faces → QuickNpcSpawn.test.jsx; the roster-join handler →
//     createCreatureHandlers.test.jsx (the guarded statless-spawn lane it used
//     to cite is RETIRED — improve 2026-12-30)
//   visitor keydown gate (isLocalhost false ⇒ inert) → initiative.localhost-gate.test.jsx
//   flesh-to-stone / prismatic-spray listeners → saveResultHandlers.test.jsx
// Determinism: vi.clearAllMocks() does NOT undo mid-test mockReturnValue — the
// three navigation mocks are cold re-pinned in beforeEach; renderWithSummary
// re-pins loadCombatSummary per mount.
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Initiative from './Initiative.jsx';
import { loadCombatSummary } from '../../services/encounters/combatData.js';
import { setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { getNextCreatureName, getPreviousCreatureName, isPreviousDisabled } from '../../services/encounters/initiativeService.js';
import { loadNPCs } from '../../services/npcs/npcsService.js';
import storage from '../../services/ui/storage.js';
import { cleanupConcentrationEffects } from '../../services/combat/concentration/concentrationService.js';

vi.mock('../../hooks/runtime/useSSEEqualityGuard.js', () => ({ default: (setter) => setter }));
vi.mock('../../services/ui/utils.js', () => ({ default: { getName: (name) => name } }));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getStore: vi.fn(() => new Map()),
    // L5-001: TurnEconomyStrip + navigation turn-state read via useRuntimeValue/
    // getRuntimeValue; null ⇒ enforcement off ⇒ zero turnState writes (legacy parity).
    useRuntimeValue: vi.fn(() => null),
    // useLootHandlers subscribes to cross-tab loot-draft echoes via addStorageChangeListener.
    addStorageChangeListener: vi.fn(() => () => {}),
    useSyncedState: vi.fn(() => [null, vi.fn()]),
    listeners: new Map(),
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    setRuntimeObject: vi.fn(),
}));
vi.mock('../../services/ui/storage.js', () => ({
    default: { get: vi.fn(), set: vi.fn(), getProperty: vi.fn(), setProperty: vi.fn() },
}));
// Prev lane reaches clearPerRoundMajestyTrackers, whose real body reads
// getRuntimeKeysByPrefix — absent from the store mock (live-proved).
vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({ clearPerRoundMajestyTrackers: vi.fn() }));
vi.mock('../../services/npcs/monsterUtils.js', () => ({ getMonsterImageUrl: vi.fn(() => Promise.resolve(null)), getMonsterData: vi.fn(() => Promise.resolve(null)) }));
vi.mock('../../services/npcs/npcsService.js', () => ({ loadNPCs: vi.fn(() => Promise.resolve({ npcs: [] })) }));
vi.mock('../../services/rules/effects/expirations.js', () => ({ expireStaleEffects: vi.fn(), applyTurnStartEffects: vi.fn(), applyTurnEndConditionRemoval: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(() => Promise.resolve(null)),
    getCombatSummary: vi.fn(() => null),
    getActiveCreatureName: vi.fn(() => null),
    setCombatSummaryCache: vi.fn(),
    setCombatSummaryCacheIfCurrent: vi.fn(() => true),
}));
vi.mock('../../services/encounters/initiativeService.js', () => ({
    setupCreatures: vi.fn((characters) => characters.map((ch) => ({ name: ch.name, type: 'player', initiative: '', targetName: null, concentration: null }))),
    removeNpc: vi.fn(),
    getNextCreatureName: vi.fn(),
    getPreviousCreatureName: vi.fn(),
    isPreviousDisabled: vi.fn(() => false),
    setInitiative: vi.fn(),
    rollNpcInitiative: vi.fn(() => ({ roll: 15, bonus: 2, total: 17 })),
    renameNpc: vi.fn(() => Promise.resolve()),
    setTarget: vi.fn(),
    clearCombat: vi.fn((characters) => ({ round: 1, creatures: characters.map((ch) => ({ name: ch.name, type: 'player', initiative: '', targetName: null, concentration: null })) })),
    mergeCombatSummaryWithCharacters: vi.fn((initialSummary, characters) => {
        const names = new Set((initialSummary?.creatures ?? []).map(c => c.name));
        const newCreatures = characters.filter(ch => !names.has(ch.name)).map((ch) => ({ name: ch.name, type: 'player', initiative: '', targetName: null, concentration: null }));
        return { round: initialSummary?.round ?? 1, creatures: [...(initialSummary?.creatures ?? []), ...newCreatures] };
    }),
}));
// concentrationService stays mocked so the concentration-result inertness pin can
// count cleanupConcentrationEffects; the full export shape mirrors Initiative's imports.
vi.mock('../../services/combat/concentration/concentrationService.js', () => ({
    rollConcentrationSave: vi.fn(), breakConcentration: vi.fn(), addConcentration: vi.fn(),
    buildConcentrationPopup: vi.fn(), cleanupConcentrationEffects: vi.fn(),
}));
vi.mock('../common/Subscriber.jsx', () => ({ default: () => <div data-testid="subscriber" /> }));
vi.mock('./CreatureCard.jsx', () => ({ default: ({ creature }) => (
    <div data-testid={`creature-card-${creature.name}`} className={`creature-card ${creature.type}`}>
        <span>{creature.name}</span>
    </div>
) }));

describe('Initiative window-event listeners', () => {
    let props;

    beforeEach(() => {
        vi.clearAllMocks();
        // clearAllMocks does NOT undo mid-test mockReturnValue — cold re-pin.
        vi.mocked(getNextCreatureName).mockReset();
        vi.mocked(getPreviousCreatureName).mockReset();
        vi.mocked(isPreviousDisabled).mockReturnValue(false);
        // Same doctrine for the "+ NPC" picker's NPC fetch (the file-level
        // factory answers an empty roster; a mid-test combat-ready pin must
        // not leak into the next test).
        vi.mocked(loadNPCs).mockReset();
        props = {
            characters: [
                { name: 'Alice', computedStats: { hitPoints: 20, currentHitPoints: 20, armorClass: 15 } },
                { name: 'Bob', computedStats: { hitPoints: 15, currentHitPoints: 15, armorClass: 14 } },
            ],
            campaignName: 'test-campaign',
            onNpcsChange: vi.fn(),
            isLocalhost: true,
            mapName: 'test-map',
        };
    });

    // Mount the container with a loaded combat summary and wait until the
    // listeners have a non-null combatSummary closure (cards rendered).
    const renderWithSummary = async (summary, ...cardNames) => {
        vi.mocked(loadCombatSummary).mockResolvedValue(summary);
        await act(async () => { render(<Initiative {...props} />); });
        await waitFor(() => {
            for (const name of cardNames) {
                expect(screen.queryByTestId(`creature-card-${name}`)).toBeInTheDocument();
            }
        });
    };

    const dispatchEvent = async (event, detail) => {
        await act(async () => {
            window.dispatchEvent(new CustomEvent(event, { detail }));
        });
    };

    const latestStoredSummary = () => {
        const calls = storage.set.mock.calls.filter(([key]) => key === 'combatSummary');
        return calls[calls.length - 1]?.[1];
    };

    const writeCounts = () => ({
        storage: storage.set.mock.calls.length,
        runtime: setRuntimeValue.mock.calls.length,
        cleanup: cleanupConcentrationEffects.mock.calls.length,
    });

    describe('death-save-result', () => {
        // Single-writer law (fix bug-death-save-prompt-modal-roll-lane-
        // sequential-bucket-posts): when the acting producer declares detail
        // .hpWritten (DeathSavePromptModal merged the NAT-20 restore into its
        // ONE char-bucket batch) this lane must NOT POST a second whole-bucket
        // currentHitPoints snapshot. The combatSummary mirror stamp is a
        // SEPARATE lane (board row, not char bucket): NPC-only, keeps running.
        it('player restore POSTs the char bucket once and never stamps currentHp; an hpWritten restore POSTs nothing more', async () => {
            await renderWithSummary({ round: 1, creatures: [{ name: 'Alice', type: 'player' }] }, 'Alice');
            const before = writeCounts().runtime;

            await dispatchEvent('death-save-result', { targetName: 'Alice', restoredToHp: 5 });

            expect(setRuntimeValue).toHaveBeenCalledWith('Alice', 'currentHitPoints', 5, 'test-campaign');
            expect(latestStoredSummary().creatures.find(c => c.name === 'Alice').currentHp).toBeUndefined();

            // hpWritten: the modal owns HP — zero additional char-bucket POSTs,
            // and the player row still gains no currentHp mirror.
            const afterFirst = writeCounts().runtime;
            await dispatchEvent('death-save-result', { targetName: 'Alice', restoredToHp: 6, hpWritten: true });

            expect(setRuntimeValue).toHaveBeenCalledTimes(afterFirst);
            expect(afterFirst).toBeGreaterThan(before);
            expect(latestStoredSummary().creatures.find(c => c.name === 'Alice').currentHp).toBeUndefined();
        });

        it('NPC restore prefix-matches the full name, POSTs the char bucket and mirrors currentHp; hpWritten still mirrors but POSTs nothing more', async () => {
            await renderWithSummary(
                { round: 1, creatures: [{ name: 'Goblin 1', type: 'npc', currentHp: 10 }] },
                'Goblin 1'
            );
            const before = writeCounts().runtime;

            await dispatchEvent('death-save-result', { targetName: 'Goblin', restoredToHp: 3 });

            expect(setRuntimeValue).toHaveBeenCalledWith('Goblin 1', 'currentHitPoints', 3, 'test-campaign');
            expect(latestStoredSummary().creatures.find(c => c.name === 'Goblin 1').currentHp).toBe(3);
            expect(writeCounts().runtime).toBeGreaterThan(before);

            // hpWritten (stale-vs-fresh fixture: 4 ≠ 3) — no char-bucket POST,
            // but the board-row mirror keeps writing.
            const afterFirst = writeCounts().runtime;
            await dispatchEvent('death-save-result', { targetName: 'Goblin', restoredToHp: 4, hpWritten: true });

            expect(setRuntimeValue).toHaveBeenCalledTimes(afterFirst);
            expect(latestStoredSummary().creatures.find(c => c.name === 'Goblin 1').currentHp).toBe(4);
        });

        it('is ignored with no restoredToHp or when no creature matches the target — zero writes', async () => {
            await renderWithSummary(
                { round: 1, creatures: [{ name: 'Goblin 1', type: 'npc', currentHp: 10 }] },
                'Goblin 1'
            );
            const before = writeCounts();

            await dispatchEvent('death-save-result', { targetName: 'Goblin 1' });
            await dispatchEvent('death-save-result', { targetName: 'Goblin Slayer', restoredToHp: 5 });

            expect(setRuntimeValue).toHaveBeenCalledTimes(before.runtime);
            expect(storage.set).toHaveBeenCalledTimes(before.storage);
        });
    });

    // bug-concentration-broken-double-log-rows: the mounted view must NOT consume
    // 'concentration-result'. The page-singleton in useLoggedDiceRollEventHandlers.
    // setupEventListeners is the ONE adjudicator for failed concentration saves (its
    // failure branch is pinned in useLoggedDiceRollEventHandlers.test.js). A second
    // view-mounted consumer here previously ran cleanupConcentrationEffects per
    // failure — doubling every SP-011 "Concentration broken; X ends." log row plus
    // the cs persist chatter. The listener is ABSENT, so no detail shape can move
    // the view: one mount exercises every branch a hypothetical copy would have
    // taken (fail / success / no-match) and measures total inertness. Adoption
    // rides combat-summary-updated, owned by initiative.test.jsx (#2199).
    describe('concentration-result (single-consumer regression pin)', () => {
        it('is fully inert on the mounted view for every detail shape', async () => {
            await renderWithSummary({
                round: 1,
                creatures: [{ name: 'Alice', type: 'player', concentration: { spell: 'Shield', dc: 10 } }],
            }, 'Alice');
            const before = writeCounts();

            await dispatchEvent('concentration-result', { targetName: 'Alice', success: false });
            await dispatchEvent('concentration-result', { targetName: 'Alice', success: true });
            await dispatchEvent('concentration-result', { targetName: 'Nobody', success: false });

            expect(storage.set).toHaveBeenCalledTimes(before.storage);
            expect(setRuntimeValue).toHaveBeenCalledTimes(before.runtime);
            expect(cleanupConcentrationEffects).toHaveBeenCalledTimes(before.cleanup);
        });
    });

    // fix#362: keydown→Prev/Next/+ wiring, re-homed here per the
    // navigationHandlers.test.jsx:16-20 ruling — the listener lives on window
    // inside the container (Initiative.jsx:1000), unreachable from the
    // factory-level lanes. The visitor-side gate (isLocalhost false ⇒ every
    // keydown inert) is owned by initiative.localhost-gate.test.jsx.
    // Wiring-only lane: the factory dispatch contract the keys cascade into
    // (expiry sweep, stamp bytes, round housekeeping) is owned by
    // navigationHandlers.test.jsx — asserted there, not re-proven through DOM.
    describe('window keydown navigation (Initiative.jsx:981-1003)', () => {
        const pressKey = async (key) => {
            await act(async () => {
                fireEvent.keyDown(window, { key });
            });
        };
        const activeNameWrites = () =>
            storage.set.mock.calls.filter(([key]) => key === 'activeCreatureName');
        const twoCreatures = () => ({
            round: 1,
            creatures: [
                { name: 'Alice', type: 'player' },
                { name: 'Bob', type: 'player' },
            ],
        });

        it('arrow keys walk the tracker: ArrowRight advances, ArrowLeft rewinds from the NEW active (fresh listener closure per seam)', async () => {
            vi.mocked(getNextCreatureName).mockReturnValue({ newActiveName: 'Bob', roundIncrement: false });
            vi.mocked(getPreviousCreatureName).mockReturnValue({ newActiveName: 'Alice', roundDecrement: false });
            await renderWithSummary(twoCreatures(), 'Alice', 'Bob');
            const before = activeNameWrites().length;

            await pressKey('ArrowRight');

            expect(getNextCreatureName).toHaveBeenCalledWith(expect.objectContaining({ round: 1 }), 'Alice');
            expect(latestStoredSummary().activeCreatureName).toBe('Bob');

            await pressKey('ArrowLeft');

            // Stale-vs-fresh: Prev rewinds from the just-stamped 'Bob', not the
            // mount-time 'Alice' — pins a fresh listener closure per seam.
            expect(getPreviousCreatureName).toHaveBeenCalledWith(expect.objectContaining({ round: 1 }), 'Bob');
            expect(activeNameWrites().slice(before)).toEqual([
                ['activeCreatureName', 'Bob', 'test-campaign'],
                ['activeCreatureName', 'Alice', 'test-campaign'],
            ]);
        });

        it('ArrowLeft at the :991 disabled gate stays silent — getPreviousCreatureName never runs, zero activeCreature writes', async () => {
            vi.mocked(isPreviousDisabled).mockReturnValue(true);
            await renderWithSummary(twoCreatures(), 'Alice', 'Bob');
            const before = activeNameWrites().length;

            await pressKey('ArrowLeft');

            expect(getPreviousCreatureName).not.toHaveBeenCalled();
            expect(activeNameWrites()).toHaveLength(before);
        });

        // Both DOM faces of +NPC open the QuickNpcSpawn picker (improve
        // 2026-12-30 — the retired statless-placeholder confirm lane is gone;
        // owner ask: the button works like "+ Monster", listing campaign NPCs
        // with combat stats). The picker's list/popup faces are
        // QuickNpcSpawn.test.jsx; the join lane is createCreatureHandlers.
        // test.jsx. This lane pins the wiring only: keydown and button both
        // open the picker, and opening is a read-only leg (zero writes).
        it('"+" keydown and the + NPC button both open the NPC picker — zero writes on open', async () => {
            await renderWithSummary({ round: 1, creatures: [{ name: 'Alice', type: 'player' }] }, 'Alice');
            vi.mocked(loadNPCs).mockResolvedValue({ npcs: [{ name: 'Gandalf', armorClass: 15, hitPoints: '9 (2d8)' }] });
            // The mount merge already POSTed the board — "zero writes on open"
            // is a delta over the settled mount state, not an absolute zero.
            const writesBefore = { storage: storage.set.mock.calls.length, runtime: setRuntimeValue.mock.calls.length };

            await pressKey('+');

            await waitFor(() => {
                expect(screen.getByRole('button', { name: 'Select Gandalf' })).toBeInTheDocument();
            });
            expect(screen.getByRole('dialog')).toBeInTheDocument();
            // Opening the picker fetches the NPC list — it writes nothing.
            expect(storage.set.mock.calls.length).toBe(writesBefore.storage);
            expect(setRuntimeValue.mock.calls.length).toBe(writesBefore.runtime);

            // Cancel closes; the button face re-opens the same picker.
            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: '+ NPC' }));
            await waitFor(() => {
                expect(screen.getByRole('button', { name: 'Select Gandalf' })).toBeInTheDocument();
            });
            expect(storage.set.mock.calls.length).toBe(writesBefore.storage);
        });
    });
});
