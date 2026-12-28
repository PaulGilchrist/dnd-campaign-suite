// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 10:01:51
// InitiativeLoot playtest soft gate (plan 2026-11-25): while the campaign
// carries an active `playtest` stamp the Generate/Award CTAs disable with
// the cause in their title. Generation/award HANDLERS are owned by
// useLootHandlers lanes — not re-driven here. The wrapper also accepts an
// explicit playtestActive override (forced prop) used by these pins; the
// store-stamp lane (no override) is pinned both ways — absent stamp keeps
// the CTAs live, an active stamp locks them.
import { render, screen } from '@testing-library/react';
import InitiativeLoot from './InitiativeLoot.jsx';
import { useRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: vi.fn(() => null),
}));

const baseProps = {
    lootData: { lootEntries: ['a pouch of 25 gp'], totalEncounterXp: 100 },
    generatingLoot: false,
    lootTextValue: 'a pouch of 25 gp',
    setLootTextValue: vi.fn(),
    showAwardLoot: false,
    setShowAwardLoot: vi.fn(),
    awardingLoot: false,
    handleGenerateLoot: vi.fn(),
    handleAwardLoot: vi.fn(),
    handleClearLoot: vi.fn(),
    characters: [{ name: 'Thorin' }],
    campaignName: 'test-campaign',
};

it('normal campaign: Generate and Award are live', () => {
    render(<InitiativeLoot {...baseProps} playtestActive={false} />);
    expect(screen.getByRole('button', { name: /Generate Loot/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Award Loot/i })).toBeEnabled();
});

it('playtest active: both CTAs lock and the titles carry the cause', () => {
    render(<InitiativeLoot {...baseProps} playtestActive />);
    const generate = screen.getByRole('button', { name: /Generate Loot/i });
    const award = screen.getByRole('button', { name: /Award Loot/i });
    expect(generate).toBeDisabled();
    expect(award).toBeDisabled();
    expect(generate).toHaveAttribute('title', 'Disabled during playtest');
    expect(award).toHaveAttribute('title', 'Disabled during playtest');
});

it('playtest active: the staged Award-confirm action row stays locked too', () => {
    render(<InitiativeLoot {...baseProps} playtestActive showAwardLoot />);
    expect(screen.getByRole('button', { name: /Award Loot/i })).toBeDisabled();
});

it('the store stamp drives the gate when no explicit override is passed', () => {
    // No stamp in the store (mock default null): the gate stays open.
    const { rerender } = render(<InitiativeLoot {...baseProps} />);
    expect(screen.getByRole('button', { name: /Generate Loot/i })).toBeEnabled();

    // An active playtest stamp (campaignKeys shape: { active, snapshot,
    // encounterName }) flips the same CTA to locked with the cause.
    useRuntimeValue.mockReturnValueOnce({ active: true, snapshot: 's.zip', encounterName: 'X' });
    rerender(<InitiativeLoot {...baseProps} />);
    expect(screen.getByRole('button', { name: /Generate Loot/i })).toHaveAttribute('title', 'Disabled during playtest');
});
