// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:22:06
// CreatureCard overlay-target option suppression (backlog aoe-overlay-dead-lane).
// Owned here (target-select overlay lane):
//   overlay-<id> options render ONLY on player cards — the overlay area
//   adjudication lane (CharSpells getTargetInfo SP-097 fallback →
//   useLoggedDiceRollDamage 'overlay-' branch → handleAoeDamage) is PC-cast
//   live, while MonsterCardModal.getTarget()'s name lookup can never match
//   `overlay-<id>` (monster chips with an armed overlay roll plain untargeted
//   damage) — so monster cards must not offer the inert options. Both monster
//   shapes (EB-joined bestiary with monsterIndex, bare "+ NPC" placeholder)
//   hit the same TargetSelect `creature.type === 'player'` gate, so ONE test
//   asserts both in a single side-by-side render.
// NOT owned here (do not duplicate):
//   overlay optgroup presence + overlayLabel bytes on PLAYER cards (positive
//   side of the "only on player cards" law) → CreatureCard.rendering.test.jsx
//   ("populates target options" — stronger: full value list + label bytes +
//   optgroup label). Do not re-assert the PC side here.
//   arming dispatch/handler lane → createCreatureHandlers tests
import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CreatureCard from './CreatureCard.jsx';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../common/AvatarImage.jsx', () => ({
    default: vi.fn(({ name }) => <div data-testid={`avatar-${name}`} />),
}));

vi.mock('../common/MonsterNameAutocomplete.jsx', () => ({
    default: vi.fn(({ value }) => <div data-testid="monster-autocomplete"><input data-testid="monster-name-input" value={value} onChange={() => {}} /></div>),
}));

vi.mock('./NpcAvatar.jsx', () => ({
    default: vi.fn(({ name }) => <div data-testid={`npc-avatar-${name}`} />),
}));

vi.mock('./CreatureHp.jsx', () => ({
    default: vi.fn(({ creature }) => <div data-testid={`creature-hp-${creature.name}`} />),
}));

vi.mock('./ConditionEffectBadges.jsx', () => ({
    default: vi.fn(({ creatureName }) => <div data-testid={`condition-effects-${creatureName}`} />),
}));

vi.mock('../../services/combat/conditions/conditionUtils.js', () => ({
    getAbilityLabel: (ability) => ability?.toUpperCase() || '',
}));

vi.mock('../../services/automation/common/buffToggle.js', () => ({
    isBuffActive: vi.fn(() => false),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getStore: vi.fn(() => new Map()),
    useSyncedState: vi.fn(() => [null, vi.fn()]),
    useRuntimeValue: vi.fn(() => null),
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    listeners: new Map(),
}));

vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(() => false),
    getUnbreakableMajestySaveDc: vi.fn(() => 0),
    clearUnbreakableMajesty: vi.fn(),
}));

vi.mock('../../services/combat/automation/automationPassives.js', () => ({
    isResilientSphereActive: vi.fn(() => false),
    getResilientSphereSource: vi.fn(() => null),
}));

vi.mock('../../services/automation/handlers/class-druid/wildShapeCreatureBuilder.js', () => ({
    cleanupWildShape: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/polymorphService.js', () => ({
    revertPolymorph: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/animalShapesService.js', () => ({
    revertAnimalShapes: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/shapechangeService.js', () => ({
    revertShapechange: vi.fn(),
}));

describe('CreatureCard - overlay target options', () => {
    const player = {
        name: 'Alice',
        type: 'player',
        currentHp: 20,
        maxHp: 20,
        initiative: 14,
        targetName: '',
        conditions: [],
        concentration: null,
    };

    // EB-joined bestiary monster (sanctioned initiative path — monsterIndex stamp).
    const ebMonster = {
        name: 'Winged Kobold',
        type: 'npc',
        monsterIndex: 3,
        currentHp: 10,
        maxHp: 10,
        initiative: 17,
        targetName: '',
        conditions: [],
        concentration: null,
    };

    // Bare "+ NPC" placeholder card — same MonsterCardModal.getTarget() name-lookup
    // trap applies, so overlays are inert there too.
    const bareNpc = {
        name: 'NPC 1',
        type: 'npc',
        currentHp: 10,
        maxHp: 10,
        ac: 10,
        initiative: '',
        targetName: null,
        conditions: [],
        concentration: null,
    };

    const overlays = [
        { id: 'ov1', shape: 'sphere', radiusFt: 15, label: 'Fireball' },
        { id: 'ov2', shape: 'cone', radiusFt: 30 },
    ];

    let props;
    beforeEach(() => {
        runtimeState.useRuntimeValue.mockReset().mockReturnValue(null);
        runtimeState.getRuntimeValue.mockReset().mockReturnValue(null);
        props = {
            creature: player,
            isActive: false,
            isLocalhost: true,
            campaignNpcs: [],
            overlays,
            allCreatures: [player, ebMonster, bareNpc],
            campaignName: 'test-campaign',
            onRemoveNpc: vi.fn(),
            onNpcClick: vi.fn(),
            onNameChange: vi.fn(),
            onHpChange: vi.fn(),
            onInitiativeChange: vi.fn(),
            onTargetChange: vi.fn(),
            onRollConditionSave: vi.fn(),
            onBreakCondition: vi.fn(),
            onOpenEffectAdder: vi.fn(),
            onRollConcentrationSave: vi.fn(),
            onBreakConcentration: vi.fn(),
        };
    });

    const overlayValues = (select) =>
        [...select.querySelectorAll('option')].map(o => o.value).filter(v => v.startsWith('overlay-'));

    it('suppresses overlay options on BOTH monster card shapes while their creature targets stay live', () => {
        const { container } = render(
            <>
                <CreatureCard {...props} creature={ebMonster} />
                <CreatureCard {...props} creature={bareNpc} />
            </>
        );
        const [ebSelect, npcSelect] = container.querySelectorAll('[data-testid="target-select"]');
        expect(ebSelect).toBeTruthy();
        expect(npcSelect).toBeTruthy();

        // No inert overlay options and no Overlays optgroup on either monster card
        // — an armed overlay on a monster rolls plain untargeted damage (dead lane).
        for (const select of [ebSelect, npcSelect]) {
            expect(overlayValues(select)).toEqual([]);
            expect(select.querySelector('optgroup')).not.toBeInTheDocument();
        }

        // The selects are still functional: creature targets populate normally
        // (self excluded), so suppression is scoped to the overlay lane only.
        expect([...ebSelect.querySelectorAll('option')].map(o => o.value)).toEqual(['', 'Alice', 'NPC 1']);
        expect([...npcSelect.querySelectorAll('option')].map(o => o.value)).toEqual(['', 'Alice', 'Winged Kobold']);
    });
});