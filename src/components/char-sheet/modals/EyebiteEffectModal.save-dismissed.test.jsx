// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/**
 * EyebiteEffectModal — DISMISSED save-prompt drain lane (save-dismissed sweep
 * family, 2026-11-05, playbook §66 "Eyebite family"). The cast parks a pending
 * row awaiting a save-result; the GM's un-rolled Dismiss never dispatches one,
 * so the prompt used to silently resolve nothing. The lane opts into the
 * promptId-keyed `save-dismissed` broadcast: the target is UNAFFECTED (no
 * condition written — never adjudicated as a failed save), exactly ONE
 * save_dismissed automation row lands (byte-exact pin below), the Done popup
 * renders with a working button, and BOTH companion listeners detach once the
 * pending row drains. A mismatched promptId is inert AND must not consume the
 * real pending slot.
 *
 * Ownership map (siblings — do not duplicate here):
 * - .test.jsx             — mount contract, effect→target navigation, cancel/skip,
 *                           mount purity (zero armed listeners, inert dispatches).
 * - .player-save.test.jsx — prompt dispatch payload, save-result resolution
 *                           (fail/pass/suppression), listener lifetime on the
 *                           result lane, byte-exact cast/preamble rows.
 * - .npc-save.test.jsx    — NPC auto-roll lane.
 * This lane owns: the save-dismissed drain only.
 *
 * Anti-vacuity: LIVE runtime store cells inspected directly (a never-written
 * condition is a missing cell); the REAL logSaveDismissed (savePrompt.js) runs
 * against the mocked logService, so the automation row is pinned byte-exact
 * with Date.now frozen; listener arm/detach proven with an event-type-scoped
 * add/removeEventListener ledger (2 armed while pending → 0 after the drain);
 * unique promptIds per mint (§66 test doctrine); fresh vi.fn onClose per
 * render; NO timers of any kind on this seam — pure act flushes (house
 * idiom, mirrors .player-save.test.jsx dispatchSaveResult).
 */
import { render, screen, fireEvent, waitFor, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import EyebiteEffectModal from './EyebiteEffectModal.jsx';

vi.mock('./shared/SecondaryTargetModal.jsx', () => ({
    default: vi.fn(({ targets, onTargetSelected, onSkip, confirmLabel }) => (
        <div data-testid="secondary-target-modal">
            <button onClick={() => onTargetSelected(targets[0].name || targets[0])} data-testid="stm-confirm" type="button">{confirmLabel}</button>
            <button onClick={onSkip} data-testid="stm-skip" type="button">Skip</button>
        </div>
    )),
}));

// LIVE store (anti-vacuous): a dismissed save must leave the cells untouched —
// inspected directly, not via a call-recorder echo.
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
    const cells = new Map();
    const read = (key, prop) => cells.get(`${key}|${prop}`) ?? null;
    const write = (key, prop, value) => { cells.set(`${key}|${prop}`, value); return Promise.resolve(); };
    return {
        cells,
        getRuntimeValue: vi.fn(read),
        setRuntimeValue: vi.fn(write),
    };
});

vi.mock('../../../services/automation/common/damageRollback.js', () => ({
    rollback: { lastAttack: null, results: [] },
    storeSpellLastAttack: vi.fn(),
    addTargetResult: vi.fn(),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollD20: vi.fn(() => 15),
}));

vi.mock('../../../services/combat/automation/automationService.js', () => ({
    playerIsImmuneToCondition: vi.fn(() => false),
}));

let guidCounter = 0;
vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        getName: (name) => name,
        guid: vi.fn(() => `eyebite-dismiss-guid-${++guidCounter}`),
    },
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
    sendSaveResult: vi.fn(),
}));

// splitAuraCoveredConditions deliberately NOT mocked: nothing in this seam's
// module graph imports it (the component only reads getAuraConditionImmunities/
// auraCoversCondition/logAuraConditionImmunity).
vi.mock('../../../services/combat/auras/auraConditionImmunity.js', () => ({
    getAuraConditionImmunities: vi.fn(() => Promise.resolve({ immunities: [], immunitySources: {} })),
    auraCoversCondition: vi.fn(() => false),
    logAuraConditionImmunity: vi.fn(),
}));

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../services/rules/effects/expirations.js';
import * as logService from '../../../services/ui/logService.js';
import * as savePromptService from '../../../services/combat/conditions/savePromptService.js';
import * as damageRollback from '../../../services/automation/common/damageRollback.js';

const { cells } = runtime;

const PLAYER = 'Elf Mage';
const CASTER = 'Witch1';
const CAMPAIGN = 'test-campaign';
const SAVE_DC = 13;
const FROZEN_TS = 1737000000000;

function makeProps(overrides = {}) {
    return {
        combatSummary: { creatures: [{ name: PLAYER, type: 'player', saveBonuses: { wis: 1 } }] },
        attackerName: CASTER,
        saveDc: SAVE_DC,
        campaignName: CAMPAIGN,
        onClose: vi.fn(),
        characters: [],
        featureName: 'Eyebite',
        rangeFeet: 60,
        // Owner duration law (2026-11-29): the handler threads the authored '1_minute'
        // clock bytes (FINITE 10 rounds at 1 round = 6 s + until:'combat' marker).
        durationRounds: 10,
        expirationUntil: 'combat',
        ...overrides,
    };
}

// Byte-exact expectations (real logSaveDismissed in savePrompt.js runs against
// the mocked logService; the timestamp rides the frozen clock).
const dismissedRow = Object.freeze({
    type: 'automation',
    automationType: 'save_dismissed',
    automationDetail: 'save_dismissed',
    characterName: CASTER,
    abilityName: 'Eyebite',
    targetName: PLAYER,
    saveDc: SAVE_DC,
    saveType: 'WIS',
    reason: 'save was dismissed — no effect',
    description: `${PLAYER}'s WIS save (DC ${SAVE_DC}) against Eyebite was dismissed before rolling — no effect.`,
    timestamp: FROZEN_TS,
});

const dismissedPopup = `${PLAYER}'s save was dismissed — ${PLAYER} is unaffected.`;

// Arm: choose Panicked → confirm the single target → a WIS prompt is issued
// and the pending-keyed listeners register. Register-before-dispatch (house
// idiom): the confirm click rides an async act so resolveSave's awaits AND the
// pendingPrompts effect (listener registration) are flushed before any dispatch.
async function armPlayerPrompt(props) {
    render(<EyebiteEffectModal {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /^Panicked/ }));
    const confirm = await screen.findByTestId('stm-confirm');
    await act(async () => { fireEvent.click(confirm); });
    expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1);
    return savePromptService.sendSavePrompt.mock.calls[0][1].promptId;
}

function trackSaveLedger() {
    const ledger = { open: 0 };
    const realAdd = window.addEventListener.bind(window);
    const realRemove = window.removeEventListener.bind(window);
    vi.spyOn(window, 'addEventListener').mockImplementation((type, fn, opts) => {
        if (type === 'save-result' || type === 'save-dismissed') ledger.open += 1;
        return realAdd(type, fn, opts);
    });
    vi.spyOn(window, 'removeEventListener').mockImplementation((type, fn, opts) => {
        if (type === 'save-result' || type === 'save-dismissed') ledger.open -= 1;
        return realRemove(type, fn, opts);
    });
    return ledger;
}

// Fire-and-forget dispatch inside act — flushes the handler's await chain and
// the resulting re-render/cleanup without any timer (same shape as
// .player-save.test.jsx dispatchSaveResult).
const dispatchDismissed = (promptId) => act(async () => {
    window.dispatchEvent(new CustomEvent('save-dismissed', { detail: { promptId } }));
});

const automationRows = () => logService.addEntry.mock.calls.map(c => c[1]).filter(e => e && e.type === 'automation');

describe('EyebiteEffectModal — dismissed save prompt', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        cells.clear();
        vi.spyOn(Date, 'now').mockReturnValue(FROZEN_TS);
    });

    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
    });

    it('matching save-dismissed: neutral Done popup, zero-harm state, one byte-exact save_dismissed row, both listeners detached', async () => {
        const ledger = trackSaveLedger();
        const props = makeProps();
        const promptId = await armPlayerPrompt(props);
        expect(ledger.open).toBe(2); // save-result + save-dismissed companions armed while pending

        await dispatchDismissed(promptId);

        // Neutral refusal view with a working escape.
        expect(await screen.findByText(dismissedPopup)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Done' }));
        expect(props.onClose).toHaveBeenCalledTimes(1);

        // Zero-harm state: no condition write, no expiration, no fabricated rollback result.
        expect(cells.get(`${PLAYER}|activeConditions`) ?? null).toBe(null);
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(damageRollback.addTargetResult).not.toHaveBeenCalled();

        // The drain logged EXACTLY one row past the two cast-preamble rows
        // (ability_use + pending save_result — shapes pinned in
        // .player-save.test.jsx): the byte-exact save_dismissed automation row.
        expect(logService.addEntry.mock.calls).toHaveLength(3);
        expect(automationRows()).toEqual([dismissedRow]);

        await waitFor(() => expect(ledger.open).toBe(0)); // pending drained → cleanup removed BOTH
    });

    it('save-dismissed for a DIFFERENT promptId stays inert and does NOT consume the pending slot', async () => {
        const props = makeProps();
        const promptId = await armPlayerPrompt(props);

        await dispatchDismissed('someone-else-prompt');

        // Inert: nothing logged, no popup, modal still open.
        expect(automationRows()).toHaveLength(0);
        expect(screen.queryByText(/save was dismissed/)).not.toBeInTheDocument();
        expect(props.onClose).not.toHaveBeenCalled();

        // The guard did not drain: the REAL promptId still dismisses cleanly.
        await dispatchDismissed(promptId);
        expect(await screen.findByText(dismissedPopup)).toBeInTheDocument();
        expect(automationRows()).toEqual([dismissedRow]);
    });
});