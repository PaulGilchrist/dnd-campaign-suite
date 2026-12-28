// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 13:06:21
// MonsterCardModal header avatar (improvement 2026-11-16): the GM's stat-block
// modal carries the monster avatar like the character sheet, and clicking it
// zooms to the shared full-size AvatarModal popup. Owned here — the MODAL-level
// wiring only:
//   resolution precedence (useMonsterAvatarZoom): live combatSummary row
//     imagePath wins (campaign-prefixed) > host-resolved imageUrl prop >
//     form rows (Wild Shape/Polymorph/Shapechange sources) skip the row image
//     so the host-resolved form image surfaces > initial face (inert click)
//   zoom lifecycle never closes the stat modal (header-click stopPropagation;
//     × and Escape close ONLY the zoom — the modal never listens for Escape)
// NOT owned here (do not duplicate):
//   resolveAvatarSrc contract → avatarSrc.test.js; AvatarImage interactivity
//     + keyboard tier → AvatarImage.test.jsx; shared popup close/focus tier →
//     AvatarModal.test.jsx
//   header arm mirror / close button → MonsterCardModal.test.jsx + XE lanes
//   visitor initiative-card popup → CreatureCard.avatarImagePopup.test.jsx
//   npcImages resolution lane → monsterUtils.test.js / Initiative host
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, defaultConditionEffects } from './MonsterCardModal.test-utils.js';

vi.mock('../../services/ui/sanitize.js', () => ({ sanitizeHtml: vi.fn((html) => String(html || '')) }));

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => ({
    default: vi.fn(() => ({
        popupHtml: null,
        setPopupHtml: vi.fn(),
        rollAttack: vi.fn(),
        rollDamage: vi.fn(),
        rollAbilityCheck: vi.fn(),
        rollSavingThrow: vi.fn(),
        rollSkillCheck: vi.fn(),
        rollInitiative: vi.fn(),
        quickRollPlayerSave: vi.fn(),
    })),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    extractDamageTypes: vi.fn(() => []),
    formatDamageTypes: vi.fn((types) => (types || []).join(', ')),
    getTargetFromAttacker: vi.fn(() => null),
    getCombatContext: vi.fn(() => Promise.resolve(null)),
    findCreatureByName: vi.fn(() => ({ name: 'Goblin', conditions: [] })),
    getResistanceNotice: vi.fn(() => null),
}));

vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(() => ({ ...defaultConditionEffects })),
    combineAttackModes: vi.fn(() => 'normal'),
    CONDITIONS_THAT_CANNOT_ACT: new Set(),
}));

vi.mock('../../services/rules/combat/rangeValidation.js', () => ({
    computeRangeEffect: vi.fn(() => ({ mode: 'normal', reason: '' })),
    getDistanceFeet: vi.fn(() => null),
    getNearestPlacedItem: vi.fn(() => null),
    rangeToFeet: vi.fn((range) => (typeof range === 'number' ? range : 30)),
}));

vi.mock('../../services/maps/mapsService.js', () => ({
    loadMapData: vi.fn(() => Promise.resolve(null)),
    formatMapName: vi.fn((name) => name),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: vi.fn((_campaign, key) => {
        if (key === 'targetEffects') return [];
        if (key === 'inspiringMovementNoOA') return false;
        if (key === 'remarkableAthleteNoOA') return false;
        return null;
    }),
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    setRuntimeObject: vi.fn(),
}));

function renderModal(props = {}) {
    return render(
        <MonsterCardModal
            monster={makeMonster()}
            onClose={vi.fn()}
            campaignName="test-campaign"
            creatures={[]}
            creatureName="Goblin 1"
            mapName={null}
            characters={[]}
            {...props}
        />
    );
}

describe('MonsterCardModal - header avatar', () => {
    it('row imagePath outranks the host imageUrl (campaign-prefixed; NpcAvatar precedence parity)', () => {
        const { container } = renderModal({
            imageUrl: 'https://cdn.example.com/goblin.jpg',
            creatures: [{ name: 'Goblin 1', type: 'npc', imagePath: 'images/gob.png' }],
        });
        const img = container.querySelector('.mc-header-avatar .avatar-image');
        expect(img).toHaveAttribute('src', 'campaigns/test-campaign/images/gob.png');
    });

    it('no row image → the host-resolved imageUrl prop renders', () => {
        const { container } = renderModal({ imageUrl: 'https://cdn.example.com/goblin.jpg' });
        const img = container.querySelector('.mc-header-avatar .avatar-image');
        expect(img).toHaveAttribute('src', 'https://cdn.example.com/goblin.jpg');
    });

    // Form rows keep the original creature's stamped row image on the
    // combatSummary row; the hook must skip it so the host-resolved FORM
    // image surfaces (useMonsterAvatarZoom isForm lane). One fixture per
    // source field — dropping any leg of the disjunction is a real regression.
    it.each(['wildShapeSource', 'polymorphSource', 'animalShapesSource', 'shapechangeSource'])(
        '%s row skips the row image — the host-resolved form image shows',
        (field) => {
            const { container } = renderModal({
                imageUrl: 'https://cdn.example.com/wolf.jpg',
                creatures: [{ name: 'Goblin 1', type: 'npc', imagePath: 'images/gob.png', [field]: 'Test Casters' }],
            });
            const img = container.querySelector('.mc-header-avatar .avatar-image');
            expect(img).toHaveAttribute('src', 'https://cdn.example.com/wolf.jpg');
        }
    );

    it('zoom lifecycle never closes the stat modal — click opens; × and Escape close ONLY the zoom', () => {
        const onClose = vi.fn();
        const { container } = renderModal({ imageUrl: 'https://cdn.example.com/goblin.jpg', onClose });
        const avatar = container.querySelector('.mc-header-avatar .avatar-wrapper');

        fireEvent.click(avatar);
        const overlay = screen.getByTestId('avatar-modal-overlay');
        expect(overlay.querySelector('.avatar-modal-image')).toHaveAttribute('src', 'https://cdn.example.com/goblin.jpg');
        expect(onClose).not.toHaveBeenCalled();

        // × dismisses the zoom; the stat modal stays. (.mc-close shares the
        // "Close" accessible name, so target the zoom panel's own button.)
        fireEvent.click(overlay.querySelector('.avatar-modal-close'));
        expect(screen.queryByTestId('avatar-modal-overlay')).not.toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();

        // Reopen, then Escape: closes ONLY the zoom — the stat modal itself
        // never listens for Escape, so its header DOM survives untouched.
        fireEvent.click(avatar);
        fireEvent.keyDown(screen.getByTestId('avatar-modal-overlay').querySelector('.avatar-modal'), { key: 'Escape' });
        expect(screen.queryByTestId('avatar-modal-overlay')).not.toBeInTheDocument();
        expect(container.querySelector('.mc-header-avatar')).toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();
    });

    it('no image at all → initial avatar; click is inert (no popup, no close)', () => {
        const onClose = vi.fn();
        const { container } = renderModal({ onClose });
        expect(container.querySelector('.mc-header-avatar .avatar-initial')).toBeInTheDocument();
        expect(container.querySelector('.mc-header-avatar .avatar-image')).not.toBeInTheDocument();
        fireEvent.click(container.querySelector('.mc-header-avatar .avatar-wrapper'));
        expect(screen.queryByTestId('avatar-modal-overlay')).not.toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();
    });
});