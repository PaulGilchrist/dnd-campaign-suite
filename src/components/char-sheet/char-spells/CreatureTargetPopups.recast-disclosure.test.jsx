// @maintained-by-ai 2026-12-03
/**
 * CreatureTargetPopups — toggleBuff re-cast disclosure (owner ruling 2026-12-03).
 *
 * The Globe of Invulnerability / Antimagic Field confirm lanes pay the spell
 * slot at the confirm press (shared useConfirmableFlow.createConfirmHandler
 * seam fires BEFORE executeHandler), and each handler's wasActive branch only
 * ENDS the standing
 * effect. The picker is therefore the last pre-pay face: while the caster's
 * buff is active it must carry the shared RECAST_TOGGLE_OFF_DISCLOSURE copy
 * (buffToggle.recastToggleOffDisclosure) BEFORE any resource is spent — no
 * face may promise activation and deliver an undisclosed deactivation-with-
 * spend (bug: `Activate Globe (2)` confirm paid the lv6 slot and only ended
 * the globe).
 *
 * Inverse pin (criterion 4): while the buff is NOT active the description is
 * byte-unchanged — the normal activation face, normal pay.
 */
import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CreatureTargetPopups from './CreatureTargetPopups.jsx';
import { RECAST_TOGGLE_OFF_DISCLOSURE } from '../../../services/automation/common/buffToggle.js';

vi.mock('../modals/shared/CreatureSelectionModal.jsx', () => ({
    default: function CreatureSelectionModalStub({ title, description, confirmLabel }) {
        return (
            <div data-testid="creature-modal" data-title={title} data-confirm={confirmLabel}>
                {description}
            </div>
        );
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

// Runtime store seam: recastToggleOffDisclosure → isBuffActive reads
// activeBuffs through getRuntimeValue. The fixture variable flips the leg.
let activeBuffsFixture = [];
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((_name, key) => (key === 'activeBuffs' ? activeBuffsFixture : null)),
    setRuntimeValue: vi.fn(),
}));

// Byte-exact pre-disclosure faces (criterion 4: inactive face unchanged).
const GLOBE_BASE = 'Choose creatures within 10 feet to protect by the globe barrier. All creatures inside the barrier are protected from spells of 5th level or lower from outside the globe.';
const AMF_BASE = 'Select all creatures within the 10-foot radius of the antimagic field. The caster is included by default. Only weapon attacks are allowed within the field — all magic and spells are suppressed.';

const CASTER = 'DivinationWizard';
const CAMPAIGN = 'test-campaign';

function pending(spellName, level) {
    return {
        spell: { name: spellName, level },
        spellName,
        spellLevel: level,
        range: 'Self',
        creatureTargets: [CASTER],
    };
}

function renderPopups({ globe = null, antimagicField = null } = {}) {
    return render(
        <CreatureTargetPopups
            playerStats={{ name: CASTER, level: 17 }}
            campaignName={CAMPAIGN}
            pendingGlobe={globe}
            pendingAntimagicField={antimagicField}
        />
    );
}

beforeEach(() => {
    activeBuffsFixture = [];
});

describe('Globe of Invulnerability confirm modal — pre-pay re-cast disclosure', () => {
    it('while the globe buff is ACTIVE the picker carries the shared disclosure copy before any spend', () => {
        activeBuffsFixture = [{ name: 'Globe of Invulnerability', effect: 'globe_of_invulnerability' }];
        const { getByTestId } = renderPopups({ globe: pending('Globe of Invulnerability', 6) });
        const modal = getByTestId('creature-modal');
        expect(modal.dataset.title).toBe('Globe of Invulnerability');
        expect(modal.textContent).toBe(`${GLOBE_BASE} ${RECAST_TOGGLE_OFF_DISCLOSURE}`);
        expect(modal.textContent).toContain('re-cast ends it');
    });

    it('while INACTIVE the description is byte-unchanged (normal activation face, criterion 4)', () => {
        const { getByTestId } = renderPopups({ globe: pending('Globe of Invulnerability', 6) });
        expect(getByTestId('creature-modal').textContent).toBe(GLOBE_BASE);
    });
});

describe('Antimagic Field confirm modal — pre-pay re-cast disclosure', () => {
    it('while the AMF buff is ACTIVE the picker carries the same shared disclosure copy', () => {
        activeBuffsFixture = [{ name: 'Antimagic Field', effect: 'antimagic_field' }];
        const { getByTestId } = renderPopups({ antimagicField: pending('Antimagic Field', 8) });
        const modal = getByTestId('creature-modal');
        expect(modal.dataset.title).toBe('Antimagic Field');
        expect(modal.textContent).toBe(`${AMF_BASE} ${RECAST_TOGGLE_OFF_DISCLOSURE}`);
    });

    it('while INACTIVE the description is byte-unchanged, and a foreign active buff never trips it', () => {
        activeBuffsFixture = [{ name: 'Globe of Invulnerability', effect: 'globe_of_invulnerability' }];
        const { getByTestId } = renderPopups({ antimagicField: pending('Antimagic Field', 8) });
        expect(getByTestId('creature-modal').textContent).toBe(AMF_BASE);
    });
});
