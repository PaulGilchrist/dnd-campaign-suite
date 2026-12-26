// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-03
// Ward-cue wiring (protection-blind pickers, backlog 2026-12-03 run AI): only
// the three ward-family candidate pickers (Globe of Invulnerability /
// Antimagic Field / Forcecage) arm CreatureSelectionModal's wardCue — their
// rows badge creatures already carrying the ward te. Every other picker
// renderer passes no wardCue, so its free-roster face stays byte-identical
// (the row-level cue render itself is owned by
// CreatureSelectionModal.ward-cue.test.jsx; the gate mirror copy by
// blockChecks.protection-cues.test.js).
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import CreatureTargetPopups from './CreatureTargetPopups.jsx';

vi.mock('../modals/shared/CreatureSelectionModal.jsx', () => ({
    default: function CreatureSelectionModalStub({ title, wardCue }) {
        return <div data-testid="creature-modal" data-title={title} data-wardcue={String(wardCue)} />;
    },
}));
vi.mock('../modals/PolymorphSelectionModal.jsx', () => ({ default: () => null }));
vi.mock('../modals/TruePolymorphPathModal.jsx', () => ({ default: () => null }));
vi.mock('../../../services/automation/handlers/spells/shapechangeService.js', () => ({
    confirmShapechangeTransform: vi.fn(),
}));
vi.mock('../../../services/rules/spells/spellPreparationService.js', () => ({
    prepareSpellCast: vi.fn(),
    isFreeCastAuthorized: vi.fn(() => false),
}));
vi.mock('../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => ({ creatures: [] })),
}));
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));

function pending(spellName, level) {
    return {
        spell: { name: spellName, level },
        spellName,
        spellLevel: level,
        range: 'Self',
        creatureTargets: ['DivinationWizard'],
    };
}

function modalFor(title) {
    return screen.getAllByTestId('creature-modal').find(m => m.dataset.title === title);
}

function renderPopups(props = {}) {
    return render(
        <CreatureTargetPopups
            playerStats={{ name: 'DivinationWizard', level: 20 }}
            campaignName="test-campaign"
            {...props}
        />
    );
}

describe('wardCue consumer wiring', () => {
    it('the three ward-family pickers arm the cue', () => {
        renderPopups({
            pendingGlobe: pending('Globe of Invulnerability', 6),
            pendingAntimagicField: pending('Antimagic Field', 8),
            pendingForcecage: pending('Forcecage', 7),
        });
        for (const title of ['Globe of Invulnerability', 'Antimagic Field', 'Forcecage']) {
            expect(modalFor(title).dataset.wardcue).toBe('true');
        }
    });

    it('a non-ward picker renderer passes no wardCue (face byte-identical)', () => {
        renderPopups({ pendingBane: pending('Bane', 1) });
        expect(modalFor('Bane').dataset.wardcue).toBe('undefined');
    });
});
