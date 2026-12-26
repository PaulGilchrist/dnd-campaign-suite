// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/**
 * CreatureTargetPopups — toggleBuff re-cast disclosure WIRING (owner ruling 2026-12-03).
 *
 * The Globe of Invulnerability / Antimagic Field confirm lanes pay the spell
 * slot at the confirm press (shared useConfirmableFlow.createConfirmHandler
 * seam fires BEFORE executeHandler), and each handler's wasActive branch only
 * ENDS the standing effect. The picker is therefore the last pre-pay face:
 * while the caster's buff is active it must carry the shared disclosure
 * (buffToggle.recastToggleOffDisclosure) BEFORE any resource is spent — no
 * face may promise activation and deliver an undisclosed deactivation-with-
 * spend (bug: `Activate Globe (2)` confirm paid the lv6 slot and only ended
 * the globe).
 *
 * Division of labor: the leaf (per-name authority + sentence content) is
 * pinned in services/automation/common/buffToggle.test.js. This file pins
 * each renderer's description WIRING — the disclosure must key off the
 * pending's OWN spellName and the caster's activeBuffs, on BOTH toggle lanes:
 * active buff ⇒ base + RECAST_TOGGLE_OFF_DISCLOSURE; inactive (or a FOREIGN
 * buff active) ⇒ byte-unchanged base (normal activation face, normal pay).
 */
import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CreatureTargetPopups from './CreatureTargetPopups.jsx';
import { RECAST_TOGGLE_OFF_DISCLOSURE } from '../../../services/automation/common/buffToggle.js';

vi.mock('../modals/shared/CreatureSelectionModal.jsx', () => ({
    default: function CreatureSelectionModalStub({ title, description }) {
        return (
            <div data-testid="creature-modal" data-title={title}>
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

// Both toggle lanes armed in ONE render: two independent faces, each built by
// its own renderer's description function. The foreign-buff cases then prove
// per-name authority AT THE WIRING — one lane's active buff must never trip
// the other lane's face, and a hardcoded spellName in either renderer would
// disclose the wrong face in exactly one case below.
function renderBothLanes() {
    return render(
        <CreatureTargetPopups
            playerStats={{ name: CASTER, level: 17 }}
            campaignName={CAMPAIGN}
            pendingGlobe={pending('Globe of Invulnerability', 6)}
            pendingAntimagicField={pending('Antimagic Field', 8)}
        />
    );
}

const GLOBE_BUFF = { name: 'Globe of Invulnerability', effect: 'globe_of_invulnerability' };
const AMF_BUFF = { name: 'Antimagic Field', effect: 'antimagic_field' };
const GLOBE_DISCLOSED = `${GLOBE_BASE} ${RECAST_TOGGLE_OFF_DISCLOSURE}`;
const AMF_DISCLOSED = `${AMF_BASE} ${RECAST_TOGGLE_OFF_DISCLOSURE}`;

beforeEach(() => {
    activeBuffsFixture = [];
});

describe('toggle-lane picker disclosure wiring (Globe of Invulnerability + Antimagic Field)', () => {
    it.each([
        ['no buff active — both faces byte-unchanged (normal activation face, normal pay)', [], GLOBE_BASE, AMF_BASE],
        ['globe buff active — the globe face discloses; the AMF face stays byte-unchanged (a foreign buff never trips it)', [GLOBE_BUFF], GLOBE_DISCLOSED, AMF_BASE],
        ['AMF buff active — the AMF face discloses; the globe face stays byte-unchanged (a foreign buff never trips it)', [AMF_BUFF], GLOBE_BASE, AMF_DISCLOSED],
    ])('%s', (_caseName, buffs, expectedGlobe, expectedAmf) => {
        activeBuffsFixture = buffs;
        const { getAllByTestId } = renderBothLanes();
        const faceFor = (title) => getAllByTestId('creature-modal').find((m) => m.dataset.title === title);
        expect(faceFor('Globe of Invulnerability')?.textContent).toBe(expectedGlobe);
        expect(faceFor('Antimagic Field')?.textContent).toBe(expectedAmf);
    });
});