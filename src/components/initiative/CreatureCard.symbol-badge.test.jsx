// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 06:20:44
// THEME 3 (owner ruling 2026-12-21 — Symbol build) — the armed/active glyph
// badge face on the caster's initiative card (SymbolGlyphBadges, the
// StarryFormBadge/WrathOfTheSeaBadge idiom). Owned here:
//   - the badge renders per standing symbol record (armed vs active label)
//     and ONLY for effect==='symbol' records,
//   - the GM (isLocalhost) click opens the trigger surface with the record,
//   - the × dispels through dispelSymbolGlyph (the class-5 GM-manual ender),
//   - the visitor face carries NO trigger onClick and NO remove affordance.
// NOT owned here: the trigger modal internals (SymbolTriggerModal.test.jsx),
// the arm/trigger/dispel service internals (symbolHandler.test.js).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CreatureCard from './CreatureCard.jsx';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';
import * as buffToggle from '../../services/automation/common/buffToggle.js';
import * as automationPassives from '../../services/combat/automation/automationPassives.js';
import * as majesty from '../../services/combat/auras/unbreakableMajesty.js';
import * as symbolHandler from '../../services/automation/handlers/spells/symbolHandler.js';

vi.mock('../common/AvatarImage.jsx', () => ({
    default: vi.fn(({ name }) => <div data-testid={`avatar-${name}`}>{name?.charAt(0).toUpperCase() || '?'}</div>),
}));

vi.mock('../common/MonsterNameAutocomplete.jsx', () => ({
    default: vi.fn(({ value }) => <div data-testid="monster-autocomplete"><input data-testid="monster-name-input" value={value} readOnly /></div>),
}));

vi.mock('./NpcAvatar.jsx', () => ({
    default: vi.fn(({ name }) => <div data-testid={`npc-avatar-${name}`}>{name?.charAt(0).toUpperCase() || '?'}</div>),
}));

vi.mock('./CreatureHp.jsx', () => ({
    default: vi.fn(({ creature }) => <div data-testid={`creature-hp-${creature.name}`}>{creature.currentHp ?? 0}/{creature.maxHp ?? 1}</div>),
}));

vi.mock('./ConditionEffectBadges.jsx', () => ({
    default: vi.fn(({ creatureName }) => <div data-testid={`condition-effects-${creatureName}`} />),
}));

// The trigger surface's internals are owned by SymbolTriggerModal.test.jsx —
// the stub pins ONLY the host wiring (which record, which close).
vi.mock('./SymbolTriggerModal.jsx', () => ({
    default: vi.fn(({ record, onClose }) => (
        <div data-testid="symbol-trigger-stub">
            <span data-testid="symbol-trigger-record">{record.name}</span>
            <button data-testid="symbol-trigger-close" onClick={onClose}>close</button>
        </div>
    )),
}));

vi.mock('../../services/automation/handlers/spells/symbolHandler.js', async (importActual) => {
    const actual = await importActual();
    return {
        ...actual,
        dispelSymbolGlyph: vi.fn(async () => ({ dispelled: true })),
    };
});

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

vi.mock('../../services/combat/automation/automationPassives.js', () => ({
    isResilientSphereActive: vi.fn(() => false),
    getResilientSphereSource: vi.fn(() => null),
}));

vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(() => false),
    getUnbreakableMajestySaveDc: vi.fn(() => 0),
    clearUnbreakableMajesty: vi.fn(),
}));

const CAMPAIGN = 'test-campaign';

const alice = {
    name: 'Alice',
    type: 'player',
    currentHp: 20,
    maxHp: 20,
    initiative: 14,
    targetName: '',
    conditions: [],
    concentration: null,
};

const ARMED_RECORD = {
    name: 'Symbol (Death)',
    effect: 'symbol',
    glyph: 'death',
    label: 'Death',
    saveType: 'CON',
    dcSuccess: 'half',
    teKey: null,
    condition: null,
    damageExpression: '10d10',
    damageType: 'Necrotic',
    durationText: null,
    saveDc: 17,
    slotLevel: 7,
    caster: 'Alice',
    armedRound: 1,
    phase: 'armed',
    activeRound: null,
};

let props;

function withBuffs(buffs) {
    runtimeState.useRuntimeValue.mockImplementation((name, key) => {
        if (name === 'Alice' && key === 'activeBuffs') return buffs;
        return null;
    });
}

beforeEach(() => {
    vi.clearAllMocks();
    buffToggle.isBuffActive.mockReturnValue(false);
    automationPassives.isResilientSphereActive.mockReturnValue(false);
    automationPassives.getResilientSphereSource.mockReturnValue(null);
    majesty.isUnbreakableMajestyActive.mockReturnValue(false);
    majesty.getUnbreakableMajestySaveDc.mockReturnValue(0);
    withBuffs([]);
    props = {
        creature: alice,
        isActive: false,
        isLocalhost: true,
        campaignNpcs: [],
        overlays: [],
        allCreatures: [alice],
        campaignName: CAMPAIGN,
        characters: [],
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

describe('CreatureCard — SymbolGlyphBadges (THEME 3)', () => {
    it('renders no symbol badge for non-symbol buffs — the effect===\'symbol\' filter gates the lane', () => {
        withBuffs([{ name: "Hunter's Mark", effect: "hunter's_mark", label: "Hunter's Mark" }]);
        render(<CreatureCard {...props} />);

        expect(screen.queryByText(/Symbol:/)).not.toBeInTheDocument();
        expect(screen.queryByTestId('symbol-trigger-stub')).not.toBeInTheDocument();
    });

    it('renders the ARMED badge with the save-clause tooltip', () => {
        withBuffs([ARMED_RECORD]);
        render(<CreatureCard {...props} />);

        const badge = screen.getByText(/Symbol: Death — Armed/);
        expect(badge).toBeInTheDocument();
        const title = badge.closest('.creature-badge').getAttribute('title');
        expect(title).toMatch(/CON save \(DC 17\)/);
        expect(title).toMatch(/armed until dispelled or triggered/);
    });

    it('renders the ACTIVE badge once the glyph has been triggered (glow phase)', () => {
        withBuffs([{ ...ARMED_RECORD, phase: 'active', activeRound: 3 }]);
        render(<CreatureCard {...props} />);

        const badge = screen.getByText(/Symbol: Death — Active/);
        expect(badge.closest('.creature-badge').getAttribute('title')).toMatch(/10-minute duration is running/);
    });

    it('the GM click opens the trigger surface carrying the standing record; close unmounts it', () => {
        withBuffs([ARMED_RECORD]);
        render(<CreatureCard {...props} />);

        fireEvent.click(screen.getByText(/Symbol: Death — Armed/));

        expect(screen.getByTestId('symbol-trigger-stub')).toBeInTheDocument();
        expect(screen.getByTestId('symbol-trigger-record')).toHaveTextContent('Symbol (Death)');

        fireEvent.click(screen.getByTestId('symbol-trigger-close'));
        expect(screen.queryByTestId('symbol-trigger-stub')).not.toBeInTheDocument();
    });

    it('the × dispels through dispelSymbolGlyph with the record bytes', () => {
        withBuffs([ARMED_RECORD]);
        render(<CreatureCard {...props} />);

        fireEvent.click(screen.getByTitle('Remove effect'));

        expect(symbolHandler.dispelSymbolGlyph).toHaveBeenCalledWith({
            casterName: 'Alice',
            glyphKey: 'death',
            campaignName: CAMPAIGN,
        });
    });

    it('the visitor face carries NO trigger onClick and NO remove affordance', () => {
        withBuffs([ARMED_RECORD]);
        render(<CreatureCard {...props} isLocalhost={false} />);

        const badge = screen.getByText(/Symbol: Death — Armed/);
        // No onClick → the badge renders as a span (CreatureBadge's Tag law).
        expect(badge.tagName).toBe('SPAN');
        expect(screen.queryByTitle('Remove effect')).not.toBeInTheDocument();

        fireEvent.click(badge);
        expect(screen.queryByTestId('symbol-trigger-stub')).not.toBeInTheDocument();
    });
});