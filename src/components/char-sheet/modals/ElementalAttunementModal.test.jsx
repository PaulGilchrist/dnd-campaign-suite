// @maintained-by-ai 2026-12-11
/**
 * ElementalAttunementModal — MAIN lane: mount contract (+ mount purity), element-phase
 * backdrop inertness, and the Cancel/Skip onClose contracts.
 *
 * Ownership map (siblings, do not duplicate here):
 * - .elemental-data.test.jsx — ELEMENT_DATA/ELEMENT_DESCRIPTIONS as RENDERED: exact picker
 *                              labels/icons/order, verbatim selection description/note per
 *                              element, picker inertness.
 * - .phase-flow.test.jsx     — element→targets→processing→summary transitions, DC math,
 *                              map-overlay loading, processing overlay click-to-close guard,
 *                              stranding pins, commit-seam UI.
 * - .npc-save.test.jsx       — NPC save resolution, runtime condition writes, log content,
 *                              persistAndNotify.
 * - .player-save.test.jsx    — save prompts, save-result event handling, listener lifecycle.
 * - .save-dismissed.test.jsx — save-dismissed listener, neutral row, drain-to-summary.
 * - .summary.test.jsx        — onClose invocation on Close, expiration log DESCRIPTION variants.
 * - .deactivation.test.jsx   — handleResultsClose commit payloads, §39 single-clock order,
 *                              double-commit defect pin, summary-face backdrop inertness.
 * - .duration-clock.test.jsx — disk-anchored duration parsing and the release-clock drain matrix.
 * - .error-handling.test.jsx — addEntry/loadMapData/addExpiration rejection survival.
 *
 * TRIMMED (this pass, 2026-12-11, 6→4 tests): the mount DOM contract and the mount purity
 * census became ONE mount test (one render answers "what shows" and "what fires" together);
 * the overlay/modal-content inertness it.each collapsed to one test (the element-phase
 * .sp-modal has no stopPropagation, so both clicks ride the same absent-handler path); the
 * Skip test's vacuous `mock.results[0].value === fixture` identity check (the mock returns
 * what the test armed — it proves nothing) was REPLACED by the rendered target count, which
 * proves the selection seam actually consumed the seeded fixture.
 *
 * FLAG (component, cross-note — also .deactivation.test.jsx:25, .elemental-data.test.jsx:31):
 * - ElementalAttunementModal.jsx:652-670,728 — inline styles in the element picker and the
 *   "All targets resolved" note violate the no-inline-styles house rule.
 *
 * Anti-vacuity: exact full-line text and role-scoped queries; fresh vi.fn onClose per render
 * (props pass-through asserted on THAT function's identity); mount purity proven with an
 * addEventListener spy plus zero-call assertions on every service; the Skip test proves the
 * selection view is real via the RENDERED target count (not a mock echo of its own fixture);
 * mockReset + re-arm per test; findBy idiom; no bare setTimeout.
 */
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ElementalAttunementModal from './ElementalAttunementModal.jsx';

// ── Mocks ──

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 5, rolls: [5], modifier: 0 })),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    computeDamageAfterSave: vi.fn((damage, success, dcSuccess) => {
        if (dcSuccess === 'half') return success ? Math.floor(damage / 2) : damage;
        return damage;
    }),
    computeDamageAfterResistancesWithDetails: vi.fn(({ rawDamage }) => ({ finalDamage: rawDamage })),
    applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../services/rules/combat/aoeService.js', () => ({
    getAffectedCreatures: vi.fn(() => []),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => null),
    setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('./shared/AreaEffectTargetModalBase.utils.jsx', () => ({
    persistAndNotify: vi.fn(),
}));

vi.mock('../../../services/maps/mapsService.js', () => ({
    loadMapData: vi.fn(() => Promise.resolve(null)),
}));

// Wave B stub-contract update (injection-wave-triage §2): the stub mirrors the production
// sanitizeHtml-wrapped description/note sinks (CreatureSelectionModal.jsx Wave B #14/#43)
// so tests mirror the new contract.
vi.mock('./shared/CreatureSelectionModal.jsx', async () => {
    const { sanitizeHtml } = await import('../../../services/ui/sanitize.js');
    return {
        default: vi.fn(({ title, icon, targets, description, note, confirmLabel, confirmIcon: _ci, onConfirm, onSkip }) => (
            <div className="sp-overlay" onClick={onSkip}>
                <div className="sp-modal" onClick={e => e.stopPropagation()}>
                    <div data-testid="creature-selection-modal">
                        <span data-testid="cs-modal-title">{title}</span>
                        <span data-testid="cs-modal-icon">{icon}</span>
                        <span data-testid="cs-modal-target-count">{targets.length}</span>
                        {description && <div data-testid="cs-modal-description" dangerouslySetInnerHTML={{ __html: sanitizeHtml(description) }} />}
                        {note && <div data-testid="cs-modal-note" dangerouslySetInnerHTML={{ __html: sanitizeHtml(note) }} />}
                        <button data-testid="cs-confirm-btn" onClick={() => onConfirm(targets.map(t => t.name))} disabled={targets.length === 0}>
                            {confirmLabel || 'Confirm'}
                        </button>
                        <button data-testid="cs-skip-btn" onClick={onSkip}>Skip</button>
                    </div>
                </div>
            </div>
        )),
    };
});

// ── Re-import mocked modules ──

import * as diceRoller from '../../../services/dice/diceRoller.js';
import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as savePromptService from '../../../services/combat/conditions/savePromptService.js';
import * as aoeService from '../../../services/rules/combat/aoeService.js';
import * as combatData from '../../../services/encounters/combatData.js';
import * as logService from '../../../services/ui/logService.js';
import * as mapsService from '../../../services/maps/mapsService.js';
import * as expirations from '../../../services/rules/effects/expirations.js';
import * as baseUtils from './shared/AreaEffectTargetModalBase.utils.jsx';

// ── Fixtures (frozen — the component may not mutate its inputs) ──

const PLAYER = 'Monk1';
const CAMPAIGN = 'test-campaign';

// Disk-true action row (public/data/2024/classes.json Elemental Attunement):
// handleResultsClose parses automation.duration into the owner-law clock.
const baseAction = Object.freeze({
    name: 'Elemental Attunement',
    automation: Object.freeze({ type: 'elemental_attunement', duration: '10_minutes', casting_time: '1 bonus action', saveDc: 'ability', saveAbility: 'WIS' }),
});
const basePlayerStats = Object.freeze({
    name: PLAYER,
    level: 5,
    proficiency: 3,
    abilities: Object.freeze([
        Object.freeze({ name: 'Strength', bonus: 2 }),
        Object.freeze({ name: 'Dexterity', bonus: 4 }),
        Object.freeze({ name: 'Constitution', bonus: 1 }),
        Object.freeze({ name: 'Intelligence', bonus: 0 }),
        Object.freeze({ name: 'Wisdom', bonus: 1 }),
        Object.freeze({ name: 'Charisma', bonus: 0 }),
    ]),
});

// Same-object identity: the targets-phase enumeration must hand back THIS fixture.
const selectionFixture = Object.freeze({
    creatures: Object.freeze([
        Object.freeze({ name: 'Goblin1', type: 'npc', currentHp: 7, maxHp: 7, saveBonuses: Object.freeze({ dex: 2 }), resistances: Object.freeze([]), immunities: Object.freeze([]) }),
    ]),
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
    diceRoller.rollExpression.mockReset().mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
    runtime.getRuntimeValue.mockReset().mockReturnValue(null);
    runtime.setRuntimeValue.mockReset().mockResolvedValue(undefined);
    savePromptService.sendSavePrompt.mockReset();
    aoeService.getAffectedCreatures.mockReset().mockReturnValue([]);
    combatData.getCombatSummary.mockReset().mockReturnValue(null);
    logService.addEntry.mockReset().mockResolvedValue(undefined);
    mapsService.loadMapData.mockReset().mockResolvedValue(null);
    expirations.addExpiration.mockReset();
    baseUtils.persistAndNotify.mockReset();
});

// ── Tests ──

describe('ElementalAttunementModal mount contract and open/close', () => {

    it('mounts on the element phase — exact header, instruction and Cancel, nothing else; zero service calls and no save-result listener armed', () => {
        const addSpy = vi.spyOn(window, 'addEventListener');
        renderModal();
        expect(screen.getByText('Elemental Attunement')).toBeInTheDocument();
        expect(screen.getByText('Choose the element for your manifestation:')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        // The element phase is the ONLY phase reachable before a choice is made.
        expect(screen.queryByTestId('creature-selection-modal')).not.toBeInTheDocument();
        expect(screen.queryByText('Resolving DEX saving throws (DC 12)...')).not.toBeInTheDocument();
        expect(screen.queryByText('Elemental Attunement (Fire) — Results')).not.toBeInTheDocument();
        // Mount is pure: no side effects and no listeners armed before any choice.
        expect(addSpy).not.toHaveBeenCalledWith('save-result', expect.any(Function));
        expect(combatData.getCombatSummary).not.toHaveBeenCalled();
        expect(mapsService.loadMapData).not.toHaveBeenCalled();
        expect(aoeService.getAffectedCreatures).not.toHaveBeenCalled();
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        expect(runtime.getRuntimeValue).not.toHaveBeenCalled();
        expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(baseUtils.persistAndNotify).not.toHaveBeenCalled();
    });

    it('clicking the overlay or the modal content cannot dismiss the element phase', () => {
        const props = makeProps();
        render(<ElementalAttunementModal {...props} />);
        fireEvent.click(document.querySelector('.sp-overlay'));
        fireEvent.click(document.querySelector('.sp-modal'));
        expect(props.onClose).not.toHaveBeenCalled();
        // Still exactly the element phase — nothing advanced, nothing closed.
        expect(screen.getByText('Choose the element for your manifestation:')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    });

    it('Cancel invokes the onClose prop exactly once and never touches a service', () => {
        const props = makeProps();
        render(<ElementalAttunementModal {...props} />);
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(props.onClose).toHaveBeenCalledTimes(1);
        // Cancelling at the picker commits nothing anywhere.
        expect(combatData.getCombatSummary).not.toHaveBeenCalled();
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
        expect(baseUtils.persistAndNotify).not.toHaveBeenCalled();
    });

    it('Skip in creature selection invokes onClose once, consuming the campaign prop but committing nothing', async () => {
        combatData.getCombatSummary.mockReturnValue(selectionFixture);
        const props = makeProps();
        render(<ElementalAttunementModal {...props} />);
        fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));
        const skipBtn = await screen.findByTestId('cs-skip-btn');

        // Props pass-through: enumeration ran against THIS campaign, and the RENDERED
        // target count proves the selection view consumed THIS fixture's creature —
        // the selection view is real, not a mock default or an empty list.
        expect(combatData.getCombatSummary).toHaveBeenCalledWith(CAMPAIGN);
        expect(screen.getByTestId('cs-modal-target-count').textContent).toBe('1');

        fireEvent.click(skipBtn);
        expect(props.onClose).toHaveBeenCalledTimes(1);
        // Skip resolves nothing: no dice, no prompts, no store writes, no logs, no persist.
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();
        expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
        expect(baseUtils.persistAndNotify).not.toHaveBeenCalled();
    });
});
