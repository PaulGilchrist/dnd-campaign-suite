// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * ElementalAttunementModal — MAIN lane: mount contract (+ mount purity) and the Cancel
 * onClose contract — flipped to the BOOK-TRUE activation face.
 *
 * fixpass#1058 (ledger #26 — BOOK-TRUE completion, wave C): the shipped modal implemented
 * a FABRICATED feature — an element-picker "manifestation" that enumerated an area, rolled
 * DEX/CON saves, dealt 1d10/1d8/1d6 damage and applied speed-reduction/push. None of that
 * exists in the book. PHB 2024 (Warrior of the Elements, pp. 106-107) grants a SELF-IMBUE:
 * "At the start of your turn, you can expend 1 Focus Point to imbue yourself with elemental
 * energy" — Reach + Elemental Strikes. The disk row was already book-true (verified
 * 2026-12-21, ruling 6.5 — .duration-clock.test.jsx owns the disk anchors); this pass
 * completed the modal to match.
 *
 * Ownership map (siblings, do not duplicate here):
 * - .elemental-data.test.jsx — the book-true feature-face content as RENDERED (the row's
 *   description single-source, sanitized; the fabricated picker/manifestation copy is dead,
 *   including the "no fabricated surface / exactly two buttons" negative census).
 * - .phase-flow.test.jsx     — the Activate commit lane (spend + flag + clock + log + close),
 *   the no-save-contract independence, and the double-tap exactly-once contract.
 * - .summary.test.jsx        — the expiration log row bytes (custom action names, variants).
 * - .npc-save.test.jsx       — the no-NPC-effect census (activation writes only player keys).
 * - .player-save.test.jsx    — the no-prompt census (no save listeners, no prompts).
 * - .save-dismissed.test.jsx — the dismissed-lane deadness (no listener; events inert).
 * - .deactivation.test.jsx   — the exact CLA-113 arm payload + write ORDER through the live
 *   store + commit-exit discipline; ALSO owns backdrop inertness (the stronger live-store
 *   version — a backdrop click commits nothing).
 * - .duration-clock.test.jsx — disk-anchored duration parsing and the release-clock drain
 *   matrix on the real expirationQueue.
 * - .error-handling.test.jsx — the refusal family (duration / corrupt FP / empty FP /
 *   already-active-at-commit — the S127/#1139 cross-tab re-charge backstop) +
 *   rejection survival.
 *
 * Anti-vacuity: exact full-line text and role-scoped queries; fresh vi.fn onClose per render
 * (props pass-through asserted on THAT function's identity); mount purity proven with an
 * addEventListener spy plus zero-call assertions on every service; mockReset + re-arm per
 * test; no bare setTimeout.
 */
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ElementalAttunementModal from './ElementalAttunementModal.jsx';

// ── Mocks (exactly the services the book-true modal touches) ──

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

// ── Re-import mocked modules ──

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../services/ui/logService.js';
import * as expirations from '../../../services/rules/effects/expirations.js';

// ── Fixtures (frozen — the component may not mutate its inputs) ──

const PLAYER = 'Monk1';
const CAMPAIGN = 'test-campaign';

// Disk-true action row (public/data/2024/classes.json Elemental Attunement — the row
// itself is book-true, verified 2026-12-21 against the 2024 PHB; fixpass#1058 completed
// the modal to match). The description content itself is owned by .elemental-data.test.jsx;
// the fixture here only needs a valid row so the mount face renders.
const baseAction = Object.freeze({
    name: 'Elemental Attunement',
    description: 'At the start of your turn, you can expend 1 Focus Point to imbue yourself with elemental energy.',
    automation: Object.freeze({ type: 'elemental_attunement', duration: '10_minutes', saveDc: 'ability', saveAbility: 'WIS' }),
});
const basePlayerStats = Object.freeze({
    name: PLAYER,
    level: 5,
    class: Object.freeze({ class_levels: Object.freeze([{ level: 5, focus_points: 5 }]) }),
});

// Fresh vi.fn per render (house rule: no shared module-level onClose).
function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName: CAMPAIGN,
        onClose: vi.fn(),
        ...overrides,
    };
}

function renderModal(props = {}) {
    return render(<ElementalAttunementModal {...makeProps(props)} />);
}

// ── House lifecycle: cleanup + mockReset (not clearAllMocks) + re-arm defaults ──

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    runtime.getRuntimeValue.mockReset().mockReturnValue(null);
    runtime.setRuntimeValue.mockReset().mockResolvedValue(undefined);
    logService.addEntry.mockReset().mockResolvedValue(undefined);
    expirations.addExpiration.mockReset();
});

// ── Tests ──

describe('ElementalAttunementModal mount contract and Cancel', () => {

    it('mounts on the bare activation face — header, Activate and Cancel — and is PURE: no listeners armed, zero service calls', () => {
        const addSpy = vi.spyOn(window, 'addEventListener');
        renderModal();
        expect(screen.getByText('Elemental Attunement')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Activate' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        // Mount is pure: no save listeners armed and no side effects before Activate.
        // (The description single-source render and the dead fabricated-surface census
        // are owned by .elemental-data.test.jsx — not re-asserted here.)
        expect(addSpy).not.toHaveBeenCalledWith('save-result', expect.any(Function));
        expect(addSpy).not.toHaveBeenCalledWith('save-dismissed', expect.any(Function));
        expect(runtime.getRuntimeValue).not.toHaveBeenCalled();
        expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
    });

    it('Cancel invokes the onClose prop exactly once and never touches a service', () => {
        const props = makeProps();
        render(<ElementalAttunementModal {...props} />);
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(props.onClose).toHaveBeenCalledTimes(1);
        // Cancelling commits nothing anywhere: the book cost (1 Focus Point) is only
        // ever paid on Activate — no writes, no clock, no log.
        expect(runtime.getRuntimeValue).not.toHaveBeenCalled();
        expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
    });
});