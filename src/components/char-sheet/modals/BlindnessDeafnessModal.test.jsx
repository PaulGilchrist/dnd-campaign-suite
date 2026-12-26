// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import BlindnessDeafnessModal from './BlindnessDeafnessModal.jsx';

// Ownership: this base lane owns the MOUNT/WIRING contract (the exact props
// the component hands the base — incl. same-object pass-through identity and
// the initial extraState seam), the effect-chooser screen (prompt, both
// options with their descriptions, the plain no-selection Cancel → onClose
// close that the handlers lane delegates here), and the selection seam
// (clicking an option mirrors the exact option object and swaps the body).
// Render edges + Cancel-exclusivity + Back transition → .edge-cases lane;
// roll/apply deep write contracts + Cancel/Back write-inertness →
// .handlers lane; handleSaveResultOverride → .saveResult lane; dismissed
// saves → .save-dismissed lane; end-to-end multi-target on the REAL base
// (which also pins the CON sentence and the "Targets selected: N/M (max K)"
// note with real data) → .multi-target lane.
//
// This lane never exercises a write path, so it mocks ONLY the two modules
// its contract touches: the base (to capture the passed props) and the
// handler (stable option identities for the toBe seam assertion). The former
// service mocks (runtime store, dice, log, prompts, expirations, condition
// service) were dead weight — nothing in this lane calls them; removed
// 2026-12-11, and the lanes that exercise those paths mock them there.
//
// The former backdrop-close test was REMOVED as a mock fabrication: the real
// AreaEffectTargetModalBase has NO backdrop-click close (its .sp-overlay
// carries no onClick — "Escape/backdrop no-op" is known real behavior, see
// the .multi-target lane's bug note), so the old mock's overlay onClick
// pinned a production phantom. The onClose pass-through itself is pinned by
// same-object identity in the props test below.

// Stable option identities so the extraState seam can be asserted with toBe.
const BLENDED = { key: 'blinded', label: 'Blinded', condition: 'blinded' };
const DEAFENED = { key: 'deafened', label: 'Deafened', condition: 'deafened' };

const baseCombatSummary = {
    creatures: [
        { name: 'Goblin1', type: 'npc', saveBonuses: { con: 2 } },
        { name: 'Orc Warrior', type: 'npc', saveBonuses: { con: 4 } },
        { name: 'Elf Mage', type: 'player', saveBonuses: { con: 1 } },
    ],
};

// Faithful mini-base: header + renderBody/renderActions through a ctx shaped
// like the real base's (extraState spread in). No overlay onClick — the real
// base has none.
vi.mock('./shared/AreaEffectTargetModalBase.jsx', () => ({
    default: vi.fn(({ renderBody, renderActions, featureName, icon, extraState, combatSummary }) => {
        const ctx = {
            selected: new Set(),
            processing: false,
            results: [],
            pendingPrompts: [],
            eligibleTargets: [],
            toggleTarget: vi.fn(),
            handleApply: vi.fn(),
            selectedEffect: extraState?.selectedEffect ?? null,
            allResolved: false,
            setProcessing: vi.fn(),
            setResults: vi.fn(),
            setPendingPrompts: vi.fn(),
            combatSummary,
        };

        return (
            <div data-testid="area-effect-modal-base" className="sp-overlay">
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className={icon}></i> {featureName}
                    </div>
                    <div className="sp-body">
                        {renderBody ? renderBody(ctx) : null}
                    </div>
                    <div className="sp-actions" data-testid="sp-actions">
                        {renderActions ? renderActions(ctx) : null}
                    </div>
                </div>
            </div>
        );
    }),
}));

// `handle` is not consumed by this lane, but the mock replaces the whole
// module and automation/index.js (pulled in transitively via sleepService)
// imports it — the export must exist or collection fails.
vi.mock('../../../services/automation/handlers/spells/blindnessDeafnessHandler.js', () => ({
    handle: vi.fn(),
    getEffectOptions: vi.fn(() => [BLENDED, DEAFENED]),
}));

import AreaEffectTargetModalBase from './shared/AreaEffectTargetModalBase.jsx';

// Fresh props (and fresh onClose) per call — never a shared fixture.
// maxTargets mirrors the shipped L2 payload from blindnessDeafnessHandler
// (1 + 0 upcast rungs); the modal has no default — the sole production
// producer always ships the slot-derived cap.
function makeProps(overrides = {}) {
    return {
        combatSummary: baseCombatSummary,
        attackerName: 'Witch1',
        attackerPos: { gridX: 10, gridY: 10 },
        saveDc: 14,
        campaignName: 'test-campaign',
        mapData: null,
        onClose: vi.fn(),
        characters: [],
        featureName: 'Blindness/Deafness',
        rangeFeet: 120,
        maxTargets: 1,
        ...overrides,
    };
}

// The exact props object the component most recently handed to the base.
function passedToBase() {
    return AreaEffectTargetModalBase.mock.calls.at(-1)[0];
}

describe('BlindnessDeafnessModal', () => {
    // ── Mount / wiring contract ──

    it('mounts the base with the exact pass-through props and the initial extraState seam', () => {
        const props = makeProps();
        render(<BlindnessDeafnessModal {...props} />);

        expect(screen.getByTestId('area-effect-modal-base')).toBeInTheDocument();

        const passed = passedToBase();
        expect(passed).toEqual(expect.objectContaining({
            featureName: 'Blindness/Deafness',
            saveType: 'CON',
            saveDc: 14,
            rangeFeet: 120,
            attackerName: 'Witch1',
            campaignName: 'test-campaign',
            icon: 'fa-solid fa-eye',
        }));
        // Same-object identity for the pass-through references.
        expect(passed.combatSummary).toBe(props.combatSummary);
        expect(passed.attackerPos).toBe(props.attackerPos);
        expect(passed.onClose).toBe(props.onClose);
        expect(passed.extraState).toEqual({
            selectedEffect: null,
            setSelectedEffect: expect.any(Function),
        });
    });

    // ── Effect-chooser screen + Cancel close ──
    // Button-set exclusivity across the selection lifecycle → edge-cases
    // lane; write-inertness of Cancel/Back → handlers lane.

    it('shows the chooser prompt with both effect options and their descriptions, and Cancel closes exactly once', () => {
        const props = makeProps();
        render(<BlindnessDeafnessModal {...props} />);

        expect(screen.getByText('Choose an effect for the target:')).toBeInTheDocument();
        for (const [label, description] of [['Blinded', 'Target is blinded'], ['Deafened', 'Target is deafened']]) {
            const btn = screen.getByRole('button', { name: new RegExp(label) });
            expect(within(btn).getByText(description)).toBeInTheDocument();
        }

        fireEvent.click(within(screen.getByTestId('sp-actions')).getByRole('button', { name: 'Cancel' }));
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });

    // ── Selection seam ──
    // Clicking an option mirrors the EXACT option object through extraState
    // and swaps the body to the target-selection copy. (The CON sentence and
    // the "Targets selected" note are pinned with real data in the
    // edge-cases/multi-target lanes. NOTE: the legacy
    // `blindness-deafness-effect-selected` button class is unreachable in a
    // faithful flow — the chooser unmounts the moment selectedEffect is set.
    // Flagged, not fixed.)

    [BLENDED, DEAFENED].forEach((effect) => {
        it(`clicking ${effect.label} mirrors the exact option object through extraState and swaps to the target-selection copy`, () => {
            render(<BlindnessDeafnessModal {...makeProps()} />);

            fireEvent.click(screen.getByRole('button', { name: new RegExp(effect.label) }));

            expect(passedToBase().extraState.selectedEffect).toBe(effect);
            expect(screen.queryByText('Choose an effect for the target:')).not.toBeInTheDocument();
            expect(screen.getByTestId('area-effect-modal-base')).toHaveTextContent(`Effect: ${effect.label}.`);
        });
    });
});