// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-07
// Regression lane for bug-initiative-monster-hp-input-stale-echo-blur-reverts-live-hp:
// on a mounted Initiative tab, a combatSummary write arriving from OUTSIDE the tab
// (SSE echo) is adopted — bar/floater/defeated styling update — but the card key
// `${name}-${runtimeStateTick}` never bumps on the cs adoption lane, so the
// UNCONTROLLED defaultValue HP inputs kept the stale DOM number. A bare focus+blur
// (zero typing) then committed that stale number over the live server truth and
// minted a fabricated `hp_change | GM HP override` audit row (live witness: server
// 35, input stuck on 68, focus+Tab → server back to 68 + "Ogre heals 33 HP" row).
// Pins, in the leaf lane (displayCreatureUtils props-in, handler callback-out):
//   - an adopted echo (rerender with the new combatSummary row values) re-syncs the
//     monster current-HP input to the NEW number, never a lingering stale one
//   - the max-HP input re-syncs the same way, incl. an Aid/Feast bake moving the
//     effective max without a cs row change
//   - after adoption, a bare focus+blur over the REAL handleCreatureHpChange seam
//     commits NOTHING (zero storage.set, zero setCombatSummary, zero log row)
//   - a bare focus+blur on the max input (unchanged current AND unchanged base max)
//     is likewise a silent no-op
//   - control: a real edit after an adopted echo still commits exactly once with
//     the honest delta audit row, and the input re-syncs to the stored number
// NOT owned here (do not duplicate):
//   - display bytes / lane census / clamp echoes → CreatureHp.test.jsx
//   - handler clamp + delta-0 no-op + audit shape → createCreatureHandlers.hp-clamp.test.js
//   - card keying / SSE adoption → Initiative.jsx + sseHandlers.js
// Mock set mirrors createCreatureHandlers.hp-clamp.test.js (+ useRuntimeValue for
// the leaf, + HpBar mock mirroring CreatureHp.test.jsx).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CreatureHp from './CreatureHp.jsx';
import { createCreatureHandlers } from './createCreatureHandlers.js';
import { addEntry } from '../../services/ui/logService.js';
import storage from '../../services/ui/storage.js';
import { getRuntimeValue, useRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

vi.mock('./HpBar.jsx', () => ({
    default: () => <div data-testid="hp-bar" />,
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: vi.fn(() => null),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));
vi.mock('../../services/ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));
vi.mock('../../services/ui/logService.js', () => ({
    getLog: vi.fn(async () => []),
    addEntry: vi.fn(async () => ({})),
}));
vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
    clearDeathSavePrompt: vi.fn(),
    sendDeathSavePrompt: vi.fn(),
}));
vi.mock('../../services/encounters/initiativeService.js', () => ({
    clearCombat: vi.fn(),
    setInitiative: vi.fn(),
    renameNpc: vi.fn(),
    setTarget: vi.fn(),
    removeNpc: vi.fn(),
    addNpc: vi.fn(),
    mergeCombatSummaryWithCharacters: vi.fn((summary) => summary),
}));
vi.mock('../../services/combat/sessionService.js', () => ({ setSessionPhase: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/items/autoRewardService.js', () => ({ autoAwardCombatRewards: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/combat/thiefsReflexesService.js', () => ({
    maybeGrantThiefsReflexesSecondTurn: vi.fn(),
}));
vi.mock('../../services/combat/summons/summonedCreatureService.js', () => ({
    vanishSummonAtZeroHp: vi.fn(),
}));
vi.mock('../../services/rules/features/hypnoticPatternService.js', () => ({
    breakHypnoticPatternOnDamage: vi.fn(() => false),
}));
vi.mock('../../services/rules/effects/zoneDurationClock.js', () => ({
    sweepNewCombatClocks: vi.fn(() => Promise.resolve()),
}));

const campaignName = 'test-campaign';

// The bug's live carrier: a 68-max Ogre thinned 68→35 by an external PATCH echo.
const ogre = { name: 'Ogre', type: 'npc', currentHp: 68, maxHp: 68 };

function makeHandlers(creatures) {
    const combatSummary = { round: 1, creatures };
    const setCombatSummary = vi.fn();
    const handlers = createCreatureHandlers({
        combatSummary,
        campaignName,
        campaignNpcs: [],
        setNpcImages: vi.fn(),
        overlays: [],
        setCombatSummary,
        setActiveCreatureName: vi.fn(),
        characters: [],
        isLocalhost: true,
    });
    return { handlers, combatSummary, setCombatSummary };
}

const hpEntry = () => addEntry.mock.calls.find((c) => c[1]?.type === 'hp_change')?.[1];
const currentInput = () => screen.getByRole('spinbutton', { name: 'Ogre current HP' });
const maxInput = () => screen.getByRole('spinbutton', { name: 'Ogre max HP' });

beforeEach(() => {
    vi.clearAllMocks();
    // aid/heroesFeast increases default to null (no bonuses)
    useRuntimeValue.mockReturnValue(null);
    getRuntimeValue.mockReturnValue(null);
});

describe('CreatureHp — adopted combatSummary echo re-syncs the HP inputs (bug-initiative-monster-hp-input-stale-echo-blur-reverts-live-hp)', () => {
    it('an echoed HP write re-syncs the uncontrolled current-HP input to the new value instead of lingering on the stale DOM number', () => {
        const { rerender } = render(<CreatureHp creature={ogre} isLocalhost onChange={vi.fn()} />);
        expect(currentInput().value).toBe('68');

        // The cs adoption lane (sseHandlers.handleCombatSummaryChange) replaces the
        // row VALUES without remounting the card — the same-key rerender the bug
        // left displaying a number the board had moved past (bar 51% vs input 68).
        rerender(<CreatureHp creature={{ ...ogre, currentHp: 35 }} isLocalhost onChange={vi.fn()} />);
        expect(currentInput().value).toBe('35');
    });

    it('an echoed max-HP write and an Aid bake re-sync the max input the same way', () => {
        const { rerender } = render(<CreatureHp creature={ogre} isLocalhost onChange={vi.fn()} />);
        expect(maxInput().value).toBe('68');

        rerender(<CreatureHp creature={{ ...ogre, maxHp: 80 }} isLocalhost onChange={vi.fn()} />);
        expect(maxInput().value).toBe('80');

        // Runtime Aid +5 lands through useRuntimeValue, not the cs row — the
        // effective-max key flip re-syncs the input to the baked 85.
        useRuntimeValue.mockImplementation((_, prop) => (prop === 'aidHpMaxIncrease' ? 5 : null));
        rerender(<CreatureHp creature={{ ...ogre, maxHp: 80 }} isLocalhost onChange={vi.fn()} />);
        expect(maxInput().value).toBe('85');
    });

    it('after an adopted echo, a bare focus+blur over the real handler seam commits nothing — the stale number can never be typed back over the server truth', () => {
        const { handlers, combatSummary, setCombatSummary } = makeHandlers([
            { ...ogre, currentHp: 35 },
        ]);
        const { rerender } = render(
            <CreatureHp creature={ogre} isLocalhost onChange={handlers.handleCreatureHpChange} />
        );
        // Adopt the external write (bar truth moves to 35 while the mounted
        // pre-fix input stays stuck on 68).
        rerender(
            <CreatureHp creature={{ ...ogre, currentHp: 35 }} isLocalhost onChange={handlers.handleCreatureHpChange} />
        );
        expect(currentInput().value).toBe('35');

        // The hazard leg: click in, press Tab, ZERO typing.
        fireEvent.focus(currentInput());
        fireEvent.blur(currentInput());

        expect(storage.set).not.toHaveBeenCalled();
        expect(setCombatSummary).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(combatSummary.creatures[0].currentHp).toBe(35);
    });

    it('a bare focus+blur on the max input (unchanged current AND base max) is a silent no-op too', () => {
        const { handlers, combatSummary, setCombatSummary } = makeHandlers([{ ...ogre, currentHp: 35 }]);
        render(<CreatureHp creature={{ ...ogre, currentHp: 35 }} isLocalhost onChange={handlers.handleCreatureHpChange} />);

        fireEvent.focus(maxInput());
        fireEvent.blur(maxInput());

        expect(storage.set).not.toHaveBeenCalled();
        expect(setCombatSummary).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(combatSummary.creatures[0].currentHp).toBe(35);
        expect(combatSummary.creatures[0].maxHp).toBe(68);
    });

    it('control: a real edit after an adopted echo still commits exactly once with the honest audit row, and the input shows the stored number', () => {
        const { handlers, combatSummary, setCombatSummary } = makeHandlers([
            { ...ogre, currentHp: 35 },
        ]);
        const { rerender } = render(
            <CreatureHp creature={ogre} isLocalhost onChange={handlers.handleCreatureHpChange} />
        );
        rerender(
            <CreatureHp creature={{ ...ogre, currentHp: 35 }} isLocalhost onChange={handlers.handleCreatureHpChange} />
        );

        const input = currentInput();
        input.value = '20';
        fireEvent.blur(input);

        expect(storage.set).toHaveBeenCalledTimes(1);
        expect(setCombatSummary).toHaveBeenCalledTimes(1);
        expect(combatSummary.creatures[0].currentHp).toBe(20);
        expect(hpEntry()).toMatchObject({
            type: 'hp_change',
            targetName: 'Ogre',
            sourceName: 'GM HP override',
            delta: -15,
            currentHp: 20,
        });
        // The commit advances the prop → the value-keyed input re-syncs to 20.
        rerender(
            <CreatureHp creature={{ ...ogre, currentHp: 20 }} isLocalhost onChange={handlers.handleCreatureHpChange} />
        );
        expect(currentInput().value).toBe('20');
    });
});
