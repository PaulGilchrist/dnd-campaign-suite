// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:35:54
// Ward-cue wiring (protection-blind pickers, backlog 2026-12-03 run AI):
// exactly the three ward-family candidate pickers (Globe of Invulnerability /
// Antimagic Field / Forcecage) arm CreatureSelectionModal's wardCue prop,
// which the modal turns into per-row ward badges for creatures already
// carrying the ward te. This file pins ONLY the consumer wiring — all three
// ward lanes armed alongside a non-ward lane in ONE render: the ward faces
// carry the cue, the non-ward face stays cue-free (selectivity + lane
// independence). Division of labor: the row-level cue render and the
// blind-consumer byte-identity are owned by
// CreatureSelectionModal.ward-cue.test.jsx; the gate mirror copy by
// blockChecks.protection-cues.test.js.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import CreatureTargetPopups from './CreatureTargetPopups.jsx';

vi.mock('../modals/shared/CreatureSelectionModal.jsx', () => ({
    default: function CreatureSelectionModalStub({ title, wardCue }) {
        return <div data-testid="creature-modal" data-title={title} data-wardcue={wardCue ? 'true' : 'false'} />;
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
    it('exactly the three ward-family pickers arm the cue; a non-ward picker armed in the same render stays cue-free', () => {
        renderPopups({
            pendingGlobe: pending('Globe of Invulnerability', 6),
            pendingAntimagicField: pending('Antimagic Field', 8),
            pendingForcecage: pending('Forcecage', 7),
            pendingBane: pending('Bane', 1),
        });
        for (const title of ['Globe of Invulnerability', 'Antimagic Field', 'Forcecage']) {
            expect(modalFor(title).dataset.wardcue).toBe('true');
        }
        expect(modalFor('Bane').dataset.wardcue).toBe('false');
    });
});
