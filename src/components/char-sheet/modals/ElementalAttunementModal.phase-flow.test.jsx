// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-22
/**
 * ElementalAttunementModal — ACTIVATION COMMIT lane (fixpass#1058 flip).
 *
 * fixpass#1058 (ledger #26 — BOOK-TRUE completion, wave C): this lane used to pin the
 * fabricated phase machine (element→targets→processing→summary→done), the DC math off
 * the row's save contract, map-overlay loading, and the stranding faces. The book-true
 * Elemental Attunement (PHB 2024 pp. 106-107) is a SELF-IMBUE with ONE face: Activate
 * spends 1 Focus Point and stamps the attunement state — no targets, no saves, no
 * damage, no phases.
 *
 * This lane owns:
 *   1. the commit writes — the 1-FP spend (canonical stored→tracked→class-max read,
 *      exactly currentFP − 1) + the active-flag stamp + the focus-points-updated event
 *      + onClose, and the DEAD element key (elementalAttunementElement is never
 *      written — the book commits to no element at activation);
 *   2. save-contract INDEPENDENCE — a row WITHOUT saveDc/saveAbility commits identically
 *      (the book-true activation has no saves; the row's STR-save contract belongs to
 *      the per-hit Elemental Strikes benefit, not to activation);
 *   3. the double-tap exactly-once contract (the retired results-face carried the same
 *      discipline — a stale second Activate must not spend Focus twice or arm a second
 *      clock).
 *
 * Ownership map (siblings, do not duplicate):
 * - .test.jsx             — mount contract/purity, backdrop inertness, Cancel.
 * - .elemental-data.test.jsx — feature-face content (description single-source).
 * - .deactivation.test.jsx — the exact CLA-113 arm payload + write ORDER.
 * - .summary.test.jsx     — expiration log row bytes.
 * - .error-handling.test.jsx — the refusal family (duration / corrupt FP / empty FP).
 * - .duration-clock.test.jsx — disk anchors + release-clock drain matrix.
 */
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ElementalAttunementModal from './ElementalAttunementModal.jsx';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../services/ui/logService.js';
import * as expirations from '../../../services/rules/effects/expirations.js';

const PLAYER = 'Monk1';
const CAMPAIGN = 'test-campaign';

const BOOK_DESCRIPTION = 'At the start of your turn, you can expend 1 Focus Point to imbue yourself with elemental energy. The energy lasts for 10 minutes or until you have the Incapacitated condition. You gain the following benefits while this feature is active. <ul><li><b>Reach.</b> When you make an Unarmed Strike, your reach is 10 feet greater than normal, as elemental energy extends from you.</li><li><b>Elemental Strikes.</b> Whenever you hit with your Unarmed Strike, you can cause it to deal your choice of Acid, Cold, Fire, Lightning, or Thunder damage rather than its normal damage type. When you deal one of these types with it, you can also force the target to make a Strength saving throw. On a failed save, you can move the target up to 10 feet toward or away from you, as elemental energy swirls around it.</li></ul>';

const baseAction = Object.freeze({
    name: 'Elemental Attunement',
    description: BOOK_DESCRIPTION,
    automation: Object.freeze({ type: 'elemental_attunement', duration: '10_minutes', saveDc: 'ability', saveAbility: 'WIS' }),
});
const basePlayerStats = Object.freeze({
    name: PLAYER,
    level: 5,
    class: Object.freeze({ class_levels: Object.freeze([{ level: 5, focus_points: 5 }]) }),
});

// Seed the canonical stored Focus Points bucket: 5 stored → the commit spends exactly 1
// (writes 4). The handler's open-gate and the modal's commit gate read this same key.
function seedFocusPoints(amount) {
    runtime.getRuntimeValue.mockImplementation((_name, key) => (key === 'focusPoints' ? amount : null));
}

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName: CAMPAIGN,
        onClose: vi.fn(),
        ...overrides,
    };
}

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    runtime.getRuntimeValue.mockReset().mockReturnValue(null);
    runtime.setRuntimeValue.mockReset().mockResolvedValue(undefined);
    logService.addEntry.mockReset().mockResolvedValue(undefined);
    expirations.addExpiration.mockReset();
});

describe('ElementalAttunementModal — activation commit (Activate)', () => {

    it('Activate spends exactly 1 Focus Point, stamps the active flag, refreshes the FP display, and closes — the book cost paid at commit', () => {
        seedFocusPoints(5);
        const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
        const props = makeProps();
        render(<ElementalAttunementModal {...props} />);

        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));

        // The canonical read: the stored bucket is the handler's/resolveCurrentFocusPoints'
        // first leg — read with the player name + campaign (three-arg exact).
        expect(runtime.getRuntimeValue).toHaveBeenCalledWith(PLAYER, 'focusPoints', CAMPAIGN);
        // The spend: exactly currentFP − 1 (5 → 4), four-arg exact.
        expect(runtime.setRuntimeValue).toHaveBeenCalledWith(PLAYER, 'focusPoints', 4, CAMPAIGN);
        // The attunement flag: the ONE canonical active-state write.
        expect(runtime.setRuntimeValue).toHaveBeenCalledWith(PLAYER, 'elementalAttunementActive', true, CAMPAIGN);
        // The DEAD element key is never written (no-legacy: the book commits to no
        // element at activation — elementalAttunementElement is gone from the lane).
        expect(runtime.setRuntimeValue).not.toHaveBeenCalledWith(PLAYER, 'elementalAttunementElement', expect.anything(), CAMPAIGN);
        // The FP display refresh (fleet idiom — elementalBurstHandler:42).
        const fpEvents = dispatchSpy.mock.calls
            .map(([e]) => e)
            .filter(e => e instanceof CustomEvent && e.type === 'focus-points-updated');
        expect(fpEvents).toHaveLength(1);
        // The commit closes the modal exactly once.
        expect(props.onClose).toHaveBeenCalledTimes(1);
        // The clock + log ride the commit too (exact payloads owned by .deactivation
        // and .summary — presence only here).
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
    });

    it('a row WITHOUT the save DC contract commits identically — the book-true activation has no saves (fixpass#1058)', () => {
        // The fabricated manifestation refused rows without saveDc:'ability' +
        // saveAbility (the DC-contract face). The book-true activation never rolls a
        // save, so the row's STR-save contract is NOT an activation prerequisite:
        // strip it entirely and the commit is byte-identical.
        seedFocusPoints(5);
        const tokenlessAction = Object.freeze({
            name: 'Elemental Attunement',
            description: BOOK_DESCRIPTION,
            automation: Object.freeze({ type: 'elemental_attunement', duration: '10_minutes' }),
        });
        const props = makeProps({ action: tokenlessAction });
        render(<ElementalAttunementModal {...props} />);

        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));

        expect(runtime.setRuntimeValue).toHaveBeenCalledWith(PLAYER, 'focusPoints', 4, CAMPAIGN);
        expect(runtime.setRuntimeValue).toHaveBeenCalledWith(PLAYER, 'elementalAttunementActive', true, CAMPAIGN);
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(props.onClose).toHaveBeenCalledTimes(1);
        // No refusal: no refusal log row, no console.error.
        expect(logService.addEntry.mock.calls.filter(([, e]) => e.automationType === 'elemental_attunement_refused')).toHaveLength(0);
    });

    it('Activate is EXACTLY-ONCE: a stale double-tap commits ONE spend, ONE flag, ONE clock, ONE log, ONE onClose', () => {
        seedFocusPoints(5);
        const props = makeProps();
        render(<ElementalAttunementModal {...props} />);
        const activateBtn = screen.getByRole('button', { name: 'Activate' });

        fireEvent.click(activateBtn);
        expect(runtime.setRuntimeValue).toHaveBeenCalledTimes(2); // spend + flag
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(props.onClose).toHaveBeenCalledTimes(1);

        // Double-tap contract: the committedRef self-guard makes the stale second tap
        // inert — no second spend, no second clock, no second log, no second close.
        fireEvent.click(activateBtn);
        expect(runtime.setRuntimeValue).toHaveBeenCalledTimes(2);
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });
});
