// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 07:09:10
/**
 * S102 (2026-12-22, #1162 follow-on [3] Class C) — CreatureTargetPopups
 * Aura of Purity picker copy.
 *
 * The effects sentence used to hardcode the book list ("resistance to Poison
 * damage ... Blinded, Charmed, ... Stunned condition") for EVERY cast —
 * honest for the production 2024 row only; a variant row would have the
 * picker claim effects the spell does not grant (the S20 guardianOfFaith
 * shape #1162 face [3] adjudicated in the handler lane). The CAST ROW rides
 * the pending (makePending carries it; gateAuraOfPurity arms from the spell
 * row), so the copy now follows the data — the ASLAN-1 idiom in this same
 * file: validate the row faces, verbatim values (S19), log-join idiom
 * (#1162 face [3]), loud console.error + dropped sentence on a data hole.
 * The auraMaxTargets picker cap is owner item 25(a) — untouched; the "up to
 * 5"/"within 30 feet" framing is kept static (census in the component).
 *
 * Coverage map (no duplicates elsewhere):
 * - routing (pending key → modal title → confirm/skip dispatch) is pinned in
 *   CharSpells.Popups.targetSelection.test.jsx — not re-pinned here;
 * - the lazy-wiring shape (idle silence / armed-corrupt exactly-once) was
 *   established for Animal Shapes in CreatureTargetPopups.idle-render.test
 *   .jsx; this file re-pins the same contract for the Aura of Purity
 *   renderer — a distinct code site in LATE_CREATURE_POPUP_RENDERERS;
 * - the production disk row is anchored IMPLICITLY: the byte-identity
 *   control reads public/data/2024/spells.json directly, so no separate
 *   data-shape pin is kept here (Data Authority: the row is canonical).
 */
import { readFileSync } from 'node:fs';
import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import CreatureTargetPopups, { auraOfPurityPopupDescription } from './CreatureTargetPopups.jsx';

vi.mock('../modals/shared/CreatureSelectionModal.jsx', () => ({
    default: function CreatureSelectionModalStub({ title, description }) {
        return <div data-testid="creature-modal" data-title={title}>{description}</div>;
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

const ROW_2024 = JSON.parse(readFileSync('public/data/2024/spells.json', 'utf8'))
    .find(s => s.index === 'aura-of-purity');

const BASE_COPY = 'Choose up to 5 willing creatures within 30 feet.';

describe('S102 Aura of Purity popup copy — sourced from the cast row', () => {
    it('production 2024 disk row (read directly): interpolates verbatim to the book-true sentence — byte-identity control', () => {
        expect(auraOfPurityPopupDescription(ROW_2024)).toBe(
            'Choose up to 5 willing creatures within 30 feet. Each target gains resistance to poison damage and Advantage on saving throws against blinded, charmed, deafened, frightened, paralyzed, poisoned, stunned conditions.'
        );
    });

    it('variant row: the copy follows the data — never the retired hardcoded book list', () => {
        const copy = auraOfPurityPopupDescription({
            name: 'Aura of Purity',
            automation: {
                type: 'aura_of_purity',
                resistanceTypes: ['poison', 'psychic'],
                saveAdvantageConditions: ['blinded', 'charmed'],
            },
        });
        expect(copy).toContain('resistance to poison and psychic damage');
        expect(copy).toContain('against blinded, charmed conditions');
        // The retired hardcode claimed Poison + the full 7 title-case conditions
        // for ANY row — a variant must not inherit them.
        expect(copy).not.toMatch(/Deafened|Frightened|Paralyzed|Poisoned|Stunned/);
    });

    it('data hole (either face missing/empty/non-string): LOUD console.error + the effects sentence DROPPED (no fabricated fallback)', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const holes = [
            undefined,
            {},
            { name: 'Aura of Purity', automation: { type: 'aura_of_purity' } },
            { name: 'Aura of Purity', automation: { type: 'aura_of_purity', resistanceTypes: [], saveAdvantageConditions: ['blinded'] } },
            { name: 'Aura of Purity', automation: { type: 'aura_of_purity', resistanceTypes: ['poison'], saveAdvantageConditions: [''] } },
            { name: 'Aura of Purity', automation: { type: 'aura_of_purity', resistanceTypes: 'poison', saveAdvantageConditions: ['blinded'] } },
        ];
        for (const spell of holes) {
            const copy = auraOfPurityPopupDescription(spell);
            expect(copy).toBe(BASE_COPY);
            expect(copy).not.toMatch(/resistance|Advantage/i);
        }
        expect(errSpy).toHaveBeenCalledTimes(holes.length);
        expect(errSpy).toHaveBeenCalledWith(
            '[CreatureTargetPopups] Aura of Purity cast row carries no usable automation resistanceTypes/saveAdvantageConditions — dropping the effects copy (S102: never a fabricated fallback)',
            expect.objectContaining({ spellName: 'Aura of Purity' }),
        );
        errSpy.mockRestore();
    });
});

describe('S102 Aura of Purity picker — lazy wiring (the ASLAN-1 idle-render contract)', () => {
    let errSpy;
    beforeEach(() => {
        errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => {
        errSpy.mockRestore();
    });

    const baseProps = () => ({
        playerStats: { name: 'TestCaster', level: 9 },
        campaignName: 'test-campaign',
    });

    it('idle sheet render (no Aura of Purity pending armed): ZERO console.error, no popup', () => {
        const { queryByTestId } = render(<CreatureTargetPopups {...baseProps()} pendingAuraOfPurity={null} />);
        expect(errSpy).not.toHaveBeenCalled();
        expect(queryByTestId('creature-modal')).toBeNull();
    });

    it('armed pending with the healthy production row: the interpolated copy renders, zero console.error', () => {
        const { getByTestId } = render(
            <CreatureTargetPopups
                {...baseProps()}
                pendingAuraOfPurity={{ creatureTargets: [], spellName: 'Aura of Purity', spellLevel: 4, spell: ROW_2024 }}
            />
        );
        expect(errSpy).not.toHaveBeenCalled();
        expect(getByTestId('creature-modal').textContent).toBe(
            'Choose up to 5 willing creatures within 30 feet. Each target gains resistance to poison damage and Advantage on saving throws against blinded, charmed, deafened, frightened, paralyzed, poisoned, stunned conditions.'
        );
    });

    it('armed pending with a corrupt row (no automation faces): the loud refusal fires exactly once with the real spellName + the base copy renders', () => {
        const { getByTestId } = render(
            <CreatureTargetPopups
                {...baseProps()}
                pendingAuraOfPurity={{ creatureTargets: [], spellName: 'Aura of Purity', spellLevel: 4, spell: { name: 'Aura of Purity' } }}
            />
        );
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy).toHaveBeenCalledWith(
            '[CreatureTargetPopups] Aura of Purity cast row carries no usable automation resistanceTypes/saveAdvantageConditions — dropping the effects copy (S102: never a fabricated fallback)',
            expect.objectContaining({ spellName: 'Aura of Purity' }),
        );
        expect(getByTestId('creature-modal').textContent).toBe(BASE_COPY);
    });
});