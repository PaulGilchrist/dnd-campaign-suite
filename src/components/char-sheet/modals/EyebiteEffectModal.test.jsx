// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * EyebiteEffectModal — BASE lane (mount contract, effect selection → target navigation,
 * close wiring).
 *
 * Ownership map (siblings — do not duplicate here):
 * - .npc-save.test.jsx      — NPC auto-save math (pinned d20, DC threshold), immunity gate +
 *                             aura channel, LIVE rollback/store movement, byte-exact log rows,
 *                             sendSaveResult payloads, popup copy, save-result inertness on that
 *                             seam, routing of 'monster'/type-less creatures.
 * - .player-save.test.jsx   — prompt dispatch, save-result listener lifetime, aura suppression,
 *                             double-fire, resolution rows/store writes, Done-after-result,
 *                             featureName into logs (FLAG).
 * - .save-dismissed.test.jsx — dismissed-prompt drain: target unaffected, save_dismissed row,
 *                             Done popup, listener detach, promptId mismatch guard.
 * This lane owns: mount purity (zero service calls, zero armed save-prompt listeners,
 * inert dispatched save events), the stage-one rules copy for all three effect options
 * (byte-exact 2024 text, pinned in a single render), ONE full effect→target navigation
 * pin — SecondaryTargetModal gets the exact title/icon/confirm label, the full-line
 * range/DC description (pinned with its deliberate literal <strong> markup) and the
 * component-computed target list (caster excluded BY NAME — the default roster includes the
 * caster — survivors in summary order) — plus the empty-roster edge, custom
 * featureName/rangeFeet/saveDc propagation into header/title/CTA/description, and
 * Cancel/Skip each closing exactly once (Skip resolving nothing). This lane NEVER
 * confirms a target: resolution belongs to the save lanes.
 *
 * FIXED (fixpass#728, 2026-12-18 — W3(a) sibling batch):
 * - The stage-two description that hard-coded the literal 'Eyebite' now
 *   interpolates featureName (descriptionFor below takes it; the
 *   custom-featureName test pins the full line). The log half of the former
 *   FLAG is owned by .player-save.test.jsx (its custom-featureName test,
 *   flipped there).
 *
 * Anti-vacuity: frozen fixtures handed to the seam; targets are component-computed (filter
 * + map over a roster that INCLUDES the caster), not a props echo; listener arming proven
 * with an event-type-scoped addEventListener spy plus inert dispatches of both save events;
 * fresh vi.fn onClose per makeProps; afterEach mockReset + re-arm (never clearAllMocks);
 * findBy idiom before any stage-two query; exact full-line text; role-scoped queries; no
 * bare setTimeout — no timers of any kind on this seam.
 */
import { render, screen, fireEvent, act, cleanup, within } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import EyebiteEffectModal from './EyebiteEffectModal.jsx';

vi.mock('./shared/SecondaryTargetModal.jsx', () => {
    return {
        default: vi.fn(({ title, targets, onTargetSelected, onSkip, description, confirmLabel, confirmIcon }) => {
            const firstTargetName = targets.length > 0 ? (targets[0].name || targets[0].value) : null;
            return (
                <div data-testid="secondary-target-modal">
                    <span data-testid="stm-title">{title}</span>
                    <span data-testid="stm-icon">{confirmIcon}</span>
                    <span data-testid="stm-description">{description}</span>
                    <span data-testid="stm-confirmLabel">{confirmLabel}</span>
                    <span data-testid="stm-targetCount">{targets.length}</span>
                    <button
                        onClick={() => onTargetSelected(firstTargetName)}
                        data-testid="stm-confirm"
                        type="button"
                    >
                        {confirmLabel}
                    </button>
                    <button onClick={onSkip} data-testid="stm-skip" type="button">
                        Skip
                    </button>
                    {targets.map((t, i) => (
                        <span key={i} data-testid={`stm-target-${i}`}>{t.name || t.value}</span>
                    ))}
                </div>
            );
        }),
    };
});

// Plain inert mocks: this seam never reaches the stores or services — mount purity pins
// that they stay empty (live stores/recorders live on the save lanes).
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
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

vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        getName: (name) => name,
        guid: vi.fn(() => 'test-guid-123'),
    },
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
    sendSaveResult: vi.fn(),
}));

vi.mock('../../../services/combat/auras/auraConditionImmunity.js', () => ({
    getAuraConditionImmunities: vi.fn(() => Promise.resolve({ immunities: [], immunitySources: {} })),
    auraCoversCondition: vi.fn(() => false),
    logAuraConditionImmunity: vi.fn(),
}));

vi.mock('../../../services/automation/common/damageRollback.js', () => ({
    storeSpellLastAttack: vi.fn(),
    addTargetResult: vi.fn(),
}));

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as damageRollback from '../../../services/automation/common/damageRollback.js';
import * as expirations from '../../../services/rules/effects/expirations.js';
import * as diceRoller from '../../../services/dice/diceRoller.js';
import * as automationService from '../../../services/combat/automation/automationService.js';
import * as logService from '../../../services/ui/logService.js';
import * as savePromptService from '../../../services/combat/conditions/savePromptService.js';
import * as auraService from '../../../services/combat/auras/auraConditionImmunity.js';
import utils from '../../../services/ui/utils.js';

const CASTER = 'Witch1';
const CAMPAIGN = 'test-campaign';
const SAVE_DC = 13;
const DEFAULT_AURA = Object.freeze({ immunities: Object.freeze([]), immunitySources: Object.freeze({}) });

// Byte-exact 2024 rules copy as shipped by the component's EFFECT_OPTIONS.
const EFFECTS = [
    { label: 'Asleep', description: 'The target has the Unconscious condition. It wakes up if it takes any damage or if another creature takes an action to shake it awake.' },
    { label: 'Panicked', description: 'The target has the Frightened condition. On each of its turns, the Frightened target must take the Dash action and move away from you by the safest and shortest route available.' },
    { label: 'Sickened', description: 'The target has the Poisoned condition.' },
];

// ── Fixtures (frozen; saveBonuses intentionally absent — the target LIST never reads them) ──

const GOBLIN = Object.freeze({ name: 'Goblin1', type: 'npc' });
const ORC = Object.freeze({ name: 'Orc Warrior', type: 'npc' });
const ELF = Object.freeze({ name: 'Elf Mage', type: 'player' });
const WITCH = Object.freeze({ name: CASTER, type: 'player' });

function summaryOf(...creatures) {
    return Object.freeze({ creatures: Object.freeze(creatures) });
}

// Fresh vi.fn per render (house rule: no shared module-level onClose).
function makeProps(overrides = {}) {
    return {
        // Roster intentionally includes the caster FIRST — every target-stage flow below
        // proves name-based caster exclusion and order preservation of the survivors.
        combatSummary: summaryOf(WITCH, GOBLIN, ORC, ELF),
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

// Full-line stage-two description, pinned WITH its literal <strong> markup;
// featureName interpolates (fixpass#728 — the hard-coded-literal face is fixed).
const descriptionFor = (label, range = 60, dc = SAVE_DC, feature = 'Eyebite') =>
    `Choose a creature within <strong>${range} feet</strong>. It must make a WIS save (DC ${dc}) or be affected by ${feature} (${label}).`;

const targetNames = () => screen.queryAllByTestId(/^stm-target-\d$/).map(el => el.textContent);

// ── Setup / teardown ──

// House rule: mockReset (not clearAllMocks/resetAllMocks) + re-arm. The stub component is
// deliberately NOT reset — its render implementation must survive between tests; its call
// history is never asserted (stage presence is pinned via the DOM instead).
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    runtime.getRuntimeValue.mockReset().mockReturnValue(null);
    runtime.setRuntimeValue.mockReset().mockResolvedValue(undefined);
    damageRollback.storeSpellLastAttack.mockReset();
    damageRollback.addTargetResult.mockReset();
    expirations.addExpiration.mockReset();
    diceRoller.rollD20.mockReset().mockReturnValue(15);
    automationService.playerIsImmuneToCondition.mockReset().mockReturnValue(false);
    logService.addEntry.mockReset().mockResolvedValue(undefined);
    savePromptService.sendSavePrompt.mockReset();
    savePromptService.sendSaveResult.mockReset();
    utils.guid.mockReset().mockReturnValue('test-guid-123');
    auraService.getAuraConditionImmunities.mockReset().mockResolvedValue(DEFAULT_AURA);
    auraService.auraCoversCondition.mockReset().mockReturnValue(false);
    auraService.logAuraConditionImmunity.mockReset();
});

describe('EyebiteEffectModal — mount contract & presentation', () => {

    it('mount purity: stage-one copy renders with zero service calls and no armed save-prompt listeners', () => {
        const addSpy = vi.spyOn(window, 'addEventListener');
        const props = makeProps();
        render(<EyebiteEffectModal {...props} />);

        // Stage-one presentation, exact copy.
        expect(screen.getByText('Eyebite')).toBeInTheDocument();
        expect(screen.getByText('Choose an effect for the target:')).toBeInTheDocument();
        expect(screen.queryByTestId('secondary-target-modal')).not.toBeInTheDocument();

        // Nothing touched any service on mount.
        expect(addSpy.mock.calls.filter(([type]) => type === 'save-result' || type === 'save-dismissed')).toEqual([]);
        expect(runtime.getRuntimeValue.mock.calls).toEqual([]);
        expect(runtime.setRuntimeValue.mock.calls).toEqual([]);
        expect(logService.addEntry.mock.calls).toEqual([]);
        expect(savePromptService.sendSavePrompt.mock.calls).toEqual([]);
        expect(savePromptService.sendSaveResult.mock.calls).toEqual([]);
        expect(diceRoller.rollD20.mock.calls).toEqual([]);
        expect(damageRollback.storeSpellLastAttack.mock.calls).toEqual([]);
        expect(damageRollback.addTargetResult.mock.calls).toEqual([]);
        expect(expirations.addExpiration.mock.calls).toEqual([]);
        expect(auraService.getAuraConditionImmunities.mock.calls).toEqual([]);
        expect(automationService.playerIsImmuneToCondition.mock.calls).toEqual([]);
        expect(utils.guid.mock.calls).toEqual([]);

        // Nothing armed means dispatched save events (result OR dismissed) are inert.
        act(() => {
            window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId: 'test-guid-123', success: false, roll: 1, total: 1 } }));
            window.dispatchEvent(new CustomEvent('save-dismissed', { detail: { promptId: 'test-guid-123' } }));
        });
        expect(logService.addEntry.mock.calls).toEqual([]);
        expect(runtime.setRuntimeValue.mock.calls).toEqual([]);
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
        expect(props.onClose).not.toHaveBeenCalled();
    });

    describe('effect selection → target navigation', () => {
        it('stage one lists all three effects with byte-exact 2024 rules copy', () => {
            render(<EyebiteEffectModal {...makeProps()} />);

            // Each option button carries its byte-exact 2024 rules copy (single render —
            // all three options are on screen at once; the data pin is per-effect, the
            // navigation is effect-agnostic and pinned once below).
            for (const { label, description } of EFFECTS) {
                const btn = screen.getByRole('button', { name: new RegExp(`^${label}`) });
                expect(within(btn).getByText(description)).toBeInTheDocument();
            }
        });

        it('selecting an effect opens the target stage with exact title, icon, CTA, description, and component-computed targets', async () => {
            render(<EyebiteEffectModal {...makeProps()} />);

            fireEvent.click(screen.getByRole('button', { name: /^Panicked/ }));
            await screen.findByTestId('secondary-target-modal');

            expect(screen.getByTestId('stm-title').textContent).toBe('Eyebite');
            expect(screen.getByTestId('stm-icon').textContent).toBe('fa-solid fa-eye');
            expect(screen.getByTestId('stm-confirmLabel').textContent).toBe('Cast Eyebite');
            expect(screen.getByTestId('stm-description').textContent).toBe(descriptionFor('Panicked'));

            // Component-computed: caster excluded by name, survivors in summary order.
            expect(screen.getByTestId('stm-targetCount').textContent).toBe('3');
            expect(targetNames()).toEqual(['Goblin1', 'Orc Warrior', 'Elf Mage']);
            expect(screen.queryByText(CASTER)).not.toBeInTheDocument();
        });

        it('empty roster: target stage still renders with zero targets and stays open', async () => {
            const props = makeProps({ combatSummary: summaryOf() });
            render(<EyebiteEffectModal {...props} />);
            fireEvent.click(screen.getByRole('button', { name: /^Panicked/ }));
            await screen.findByTestId('secondary-target-modal');

            expect(screen.getByTestId('stm-targetCount').textContent).toBe('0');
            expect(targetNames()).toEqual([]);
            expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
            expect(props.onClose).not.toHaveBeenCalled();
        });

        it('custom featureName, rangeFeet, and saveDc propagate into header, title, CTA, and full-line description', async () => {
            render(<EyebiteEffectModal {...makeProps({ featureName: 'Witch Eyebite', rangeFeet: 30, saveDc: 15 })} />);
            expect(screen.getByText('Witch Eyebite')).toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: /^Asleep/ }));
            await screen.findByTestId('secondary-target-modal');
            expect(screen.getByTestId('stm-title').textContent).toBe('Witch Eyebite');
            expect(screen.getByTestId('stm-confirmLabel').textContent).toBe('Cast Witch Eyebite');
            // fixpass#728: the stage-two description interpolates featureName too;
            // all three custom values ride the one full-line template.
            expect(screen.getByTestId('stm-description').textContent).toBe(descriptionFor('Asleep', 30, 15, 'Witch Eyebite'));
        });
    });

    describe('cancel & skip', () => {
        it('Cancel and Skip each close exactly once; Skip resolves nothing', async () => {
            const props = makeProps();
            render(<EyebiteEffectModal {...props} />);

            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
            expect(props.onClose).toHaveBeenCalledTimes(1);

            fireEvent.click(screen.getByRole('button', { name: /^Asleep/ }));
            await screen.findByTestId('secondary-target-modal');
            fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
            expect(props.onClose).toHaveBeenCalledTimes(2);

            expect(logService.addEntry.mock.calls).toEqual([]);
            expect(runtime.setRuntimeValue.mock.calls).toEqual([]);
            expect(savePromptService.sendSavePrompt.mock.calls).toEqual([]);
            expect(savePromptService.sendSaveResult.mock.calls).toEqual([]);
            expect(diceRoller.rollD20).not.toHaveBeenCalled();
        });
    });
});
