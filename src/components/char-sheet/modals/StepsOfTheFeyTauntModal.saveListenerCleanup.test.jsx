// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Leak-ledger pins for the save-prompt window listeners in StepsOfTheFeyTauntModal
// (⚠ defect, maintenance ledger run2 #257, test-maintain-bugs.md:283). Pre-fix the
// taunting/dreadful confirm lanes registered anonymous handlers that self-removed
// ONLY on event arrival — closing the modal while saves were pending left stale
// handlers live on window forever, where a late save-result resolved the dead
// promise and ran setResult/setApplied plus side effects against unmounted state
// (fix#145 family: symmetric effect cleanup).
//
// This lane pins the UNMOUNT drain and its idempotence against the arrival path.
// Arrival-path detach is owned by save-dismissed.test.jsx (listeners detached on
// arrival), per-lane resolution behavior by tauntingStep/dreadfulStep tests. The
// ledger tracks BOTH listener types the modal registers per target (save-result +
// save-dismissed companion, StepsOfTheFeyTauntModal.jsx:282-287) with exact
// add/remove identity pairs — a drain that misses either type is a leak.
//
// Trim notes (this pass): the taunting and dreadful unmount twins shared one
// execution path (single waitForSaveResult registration site + single unmount
// drain effect) and are consolidated into one parameterized test with per-lane
// inertness pins. The "unmounted component" console.error pin is gone — React 18+
// never emits that warning, so it passed even when broken; the zero-effect pins
// (no save_result rows, no expiration/damage writes, decrement-only) carry the
// weight. Mock-internal self-removal pins (the harness's own routing listeners)
// are gone — they pin the test double, not production.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import StepsOfTheFeyTauntModal from './StepsOfTheFeyTauntModal.jsx';
import { createSaveListener } from '../../../services/automation/common/savePrompt.js';
import { addEntry } from '../../../services/ui/logService.js';
import { addExpiration } from '../../../services/rules/effects/expirations.js';
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';

const { promptState, store } = vi.hoisted(() => ({
    promptState: { n: 0 },
    store: { targetEffects: [] },
}));

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
  // save-dismissed sweep (2026-11-05): components under test may now import the shared dismissal log helper.
  logSaveDismissed: vi.fn(() => Promise.resolve()),
    // Real contract (savePrompt.js:105-145): (campaignName, config) =>
    // { promptId, promise }. Name-agnostic unique-per-mint ids (mirrors
    // utils.guid()). The promise registers its OWN one-shot 'save-result'
    // routing listener and self-removes on arrival (savePrompt.js:121-131);
    // the identity tag below lets the leak ledger separate the mock's honest
    // routing listener from the MODAL handlers this lane exists to pin.
    createSaveListener: vi.fn((_campaignName, _config) => {
        const promptId = `save-guid-${++promptState.n}`;
        const promise = new Promise((resolve) => {
            const handleSaveResult = (event) => {
                if (event.detail.promptId !== promptId) return;
                window.removeEventListener('save-result', handleSaveResult);
                resolve(event.detail);
            };
            handleSaveResult.__mockSavePromptListener = true;
            window.addEventListener('save-result', handleSaveResult);
        });
        return { promptId, promise };
    }),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => store.targetEffects),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/automation/handlers/buffs/tempHpService.js', () => ({
    setTempHp: vi.fn(),
}));

vi.mock('../../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(() => Promise.resolve({ creatures: [] })),
    getTargetFromAttacker: vi.fn(() => null),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

const baseProps = {
    mode: 'normal',
    title: 'Steps of the Fey',
    targets: [
        { name: 'Goblin1', currentHp: 5, maxHp: 7 },
        { name: 'Orc1', currentHp: 12, maxHp: 15 },
    ],
    action: { name: 'Steps of the Fey', automation: { type: 'class_feature' } },
    playerStats: { name: 'FeyTrickster' },
    campaignName: 'test-campaign',
    saveDc: 14,
    featureName: 'Steps of the Fey',
    newCount: 3,
    freeCastCountKey: 'stepsRemaining',
    onClose: vi.fn(),
};

function makeProps(overrides) {
    return { ...baseProps, ...(overrides || {}) };
}

// Exact ledger: records every add/remove of the modal's two window event types
// as {type, fn} pairs (delegating to the real implementation so dispatch still
// reaches live listeners).
function trackSaveListeners() {
    const ledger = { adds: [], removes: [] };
    const realAdd = window.addEventListener.bind(window);
    const realRemove = window.removeEventListener.bind(window);
    vi.spyOn(window, 'addEventListener').mockImplementation((type, fn, opts) => {
        if (type === 'save-result' || type === 'save-dismissed') ledger.adds.push({ type, fn });
        return realAdd(type, fn, opts);
    });
    vi.spyOn(window, 'removeEventListener').mockImplementation((type, fn, opts) => {
        if (type === 'save-result' || type === 'save-dismissed') ledger.removes.push({ type, fn });
        return realRemove(type, fn, opts);
    });
    return ledger;
}

// The honest savePrompt mock registers its own one-shot routing listeners
// (mirroring savePrompt.js:121-131). Tag-separate them so every ledger pin
// below stays exact for the MODAL's listeners.
const isModalHandler = (fn) => !fn.__mockSavePromptListener;
const modalAdds = (ledger) => ledger.adds.filter((a) => isModalHandler(a.fn));
const modalRemoves = (ledger) => ledger.removes.filter((r) => isModalHandler(r.fn));
const modalOpen = (ledger) => modalAdds(ledger).length - modalRemoves(ledger).length;
const addsOfType = (ledger, type) => modalAdds(ledger).filter((a) => a.type === type);
// Every added handler removed exactly once, under its own event type.
const expectDrainedExactlyOnce = (ledger) => {
    modalAdds(ledger).forEach(({ type, fn }) => {
        expect(ledger.removes.filter((r) => r.type === type && r.fn === fn)).toHaveLength(1);
    });
};

function flush() {
    return act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

function dispatchSave(promptId, success) {
    return act(async () => {
        window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId, success } }));
    });
}

async function confirmStep(stepLabel, buttonMatcher) {
    fireEvent.click(screen.getByText(stepLabel));
    fireEvent.click(screen.getByRole('checkbox', { name: /Goblin1/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Orc1/ }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: buttonMatcher })); });
    return createSaveListener.mock.results.map(r => r.value.promptId);
}

const saveResultLogs = () => addEntry.mock.calls.filter(([, e]) => e.type === 'save_result');

// Both save lanes share ONE registration site (waitForSaveResult) and ONE
// unmount drain effect, so the unmount drain is pinned once per lane — the
// per-lane difference is only which side effects a live lane would produce.
const unmountLanes = [
    {
        stepLabel: 'Taunting Step',
        confirmButton: /Taunt/,
        // A still-live lane would stamp a taunting_step expiration per failed save.
        expectInert: () => expect(addExpiration).not.toHaveBeenCalled(),
    },
    {
        stepLabel: 'Dreadful Step',
        confirmButton: /Dreadful/,
        // A still-live lane would deal Psychic damage per failed save.
        expectInert: () => expect(applyDamageToTarget).not.toHaveBeenCalled(),
    },
];

describe('StepsOfTheFeyTauntModal - save listener leak ledger', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        store.targetEffects = [];
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each(unmountLanes)('$stepLabel: unmount with saves pending drains every handler exactly once; late saves are inert', async ({ stepLabel, confirmButton, expectInert }) => {
        const ledger = trackSaveListeners();

        const view = render(<StepsOfTheFeyTauntModal {...makeProps()} />);
        const [goblinPrompt, orcPrompt] = await confirmStep(stepLabel, confirmButton);

        // Two targets confirmed: the modal registered one save-result AND one
        // save-dismissed handler per target, all live; the lane is parked on
        // Promise.all (no Done view yet).
        expect(addsOfType(ledger, 'save-result')).toHaveLength(2);
        expect(addsOfType(ledger, 'save-dismissed')).toHaveLength(2);
        expect(modalOpen(ledger)).toBe(4);
        expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();

        // Unmount BEFORE any save arrives (cancel/navigation/clobber path).
        view.unmount();

        // Drain: every added handler removed exactly once, ledger balanced to zero.
        expect(modalOpen(ledger)).toBe(0);
        expectDrainedExactlyOnce(ledger);

        // Late dispatch of the still-open saves: the dead lane stays inert —
        // no save_result rows, no lane side effects, uses stay decrement-only.
        await dispatchSave(goblinPrompt, false);
        await dispatchSave(orcPrompt, false);
        await flush();

        expect(saveResultLogs()).toHaveLength(0);
        expect(setRuntimeValue).toHaveBeenCalledTimes(1); // decrement only
        expectInert();
    });

    it('arrival then unmount: one removal per handler per path — arrival self-removal still works, unmount drain adds no extra removes', async () => {
        const ledger = trackSaveListeners();

        const view = render(<StepsOfTheFeyTauntModal {...makeProps()} />);
        const [goblinPrompt, orcPrompt] = await confirmStep('Taunting Step', /Taunt/);
        expect(modalAdds(ledger)).toHaveLength(4);

        await dispatchSave(goblinPrompt, false);
        // Routing arm (fix#215): Goblin's minted id fires ONLY Goblin's own
        // subscriber — its handler PAIR (save-result + save-dismissed companion)
        // self-removes on arrival (#1348 one-shot), Orc1's pair stays open, and
        // the Promise.all aggregate keeps the lane unresolved: no Done, no
        // save_result logs yet.
        expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
        expect(saveResultLogs()).toHaveLength(0);
        expect(modalOpen(ledger)).toBe(2);
        await dispatchSave(orcPrompt, true);
        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
        });

        // Arrival path: every handler removed exactly once by its own event —
        // pre-existing one-shot semantics preserved (#1348 exact pairs), and the
        // raw ledger (mock routing listeners included) stays balanced overall.
        expect(modalOpen(ledger)).toBe(0);
        expect(ledger.adds.length - ledger.removes.length).toBe(0);
        expectDrainedExactlyOnce(ledger);
        const removesAfterArrival = modalRemoves(ledger).length;

        // Unmount after full resolution: handlers were spliced on arrival, so
        // the drain removes nothing further — no double-removal across the two paths.
        view.unmount();
        expect(modalRemoves(ledger)).toHaveLength(removesAfterArrival);
        expect(modalOpen(ledger)).toBe(0);

        // Re-dispatched duplicate event hits nothing: no duplicate save_result,
        // no extra removes.
        await dispatchSave(goblinPrompt, false);
        await flush();
        expect(saveResultLogs()).toHaveLength(2);
        expect(modalRemoves(ledger)).toHaveLength(removesAfterArrival);
    });
});