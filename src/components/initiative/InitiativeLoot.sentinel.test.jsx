// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Sentinel-only relabel (backlog 2026-12-07 run BL): a loot draft whose only
// line is the 'No loot for these monsters' sentinel has no goods to award —
// pressing through the two-step runs the SAME shared award handler as a real
// haul: one loot_awarded audit row + per-character xp bucket writes + draft
// DELETE. The footer CTA must honestly read `Record XP only` there, with a
// confirm note saying XP is added to every character, while real-loot drafts
// keep the `Award Loot` copy verbatim. Copy/affordance pins only — the award
// WRITE laws live in useLootHandlers.test.jsx and are untouched.
import { render, screen, fireEvent } from '@testing-library/react';
import InitiativeLoot from './InitiativeLoot.jsx';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: vi.fn(() => null),
}));

const SENTINEL = 'No loot for these monsters';

const baseProps = (lootTextValue, lootEntries) => ({
    lootData: { lootEntries, totalEncounterXp: 100 },
    generatingLoot: false,
    lootTextValue,
    setLootTextValue: vi.fn(),
    showAwardLoot: false,
    setShowAwardLoot: vi.fn(),
    awardingLoot: false,
    handleGenerateLoot: vi.fn(),
    handleAwardLoot: vi.fn(),
    handleClearLoot: vi.fn(),
    characters: [{ name: 'Thorin' }],
    campaignName: 'test-campaign',
    playtestActive: false,
});

const sentinelProps = () => baseProps(SENTINEL, [SENTINEL]);
const realLootProps = () => baseProps('a pouch of 25 gp', ['a pouch of 25 gp']);

describe('sentinel-only draft — honest XP-only CTA copy', () => {
    it('stage-1 CTA reads Record XP only (never Award Loot), carries the no-goods title, and arms the two-step', () => {
        const props = sentinelProps();
        render(<InitiativeLoot {...props} />);
        const cta = screen.getByRole('button', { name: /Record XP only/i });
        expect(cta).toBeEnabled();
        expect(cta).toHaveAttribute('title', 'Award the encounter XP to every character — this draft has no goods to award');
        expect(screen.queryByRole('button', { name: /Award Loot/i })).toBeNull();
        fireEvent.click(cta);
        expect(props.setShowAwardLoot).toHaveBeenCalledWith(true);
    });

    it('untouched textarea (empty value) still discriminates via lootEntries', () => {
        render(<InitiativeLoot {...baseProps('', [SENTINEL])} showAwardLoot />);
        expect(screen.getByRole('button', { name: /Record XP only/i })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Award Loot/i })).toBeNull();
    });

    it('armed confirm row: XP-only note, no currency chips, and the click runs the shared award handler', () => {
        const props = { ...sentinelProps(), showAwardLoot: true };
        render(<InitiativeLoot {...props} />);
        expect(screen.getByText(/Adds XP to every character — no goods move/)).toBeInTheDocument();
        expect(screen.queryByText(/to party inventory/)).toBeNull();
        const cta = screen.getByRole('button', { name: /Record XP only/i });
        fireEvent.click(cta);
        expect(props.handleAwardLoot).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['sentinel draft', sentinelProps(), /Recording/, /Awarding/],
        ['real-loot draft', realLootProps(), /Awarding/, /Recording/],
    ])('in-flight %s switches to its own honest label, disabled', (_name, props, expected, absent) => {
        render(<InitiativeLoot {...props} showAwardLoot awardingLoot />);
        expect(screen.getByRole('button', { name: expected })).toBeDisabled();
        expect(screen.queryByRole('button', { name: absent })).toBeNull();
    });
});

describe('real-loot draft — Award Loot copy byte-identical (no regression)', () => {
    it('stage-1 CTA keeps the exact legacy label and title', () => {
        render(<InitiativeLoot {...realLootProps()} />);
        const cta = screen.getByRole('button', { name: 'Award Loot' });
        expect(cta).toBeEnabled();
        expect(cta).toHaveAttribute('title', 'Award loot and XP to party');
        expect(screen.queryByRole('button', { name: /Record XP only/i })).toBeNull();
    });

    it('armed confirm row keeps the deposit note and never shows the XP-only note', () => {
        const props = { ...baseProps('70 platinum pieces', ['70 platinum pieces']), showAwardLoot: true };
        render(<InitiativeLoot {...props} />);
        expect(screen.getByText(/\+70 pp to party inventory/)).toBeInTheDocument();
        expect(screen.queryByText(/Adds XP to every character/)).toBeNull();
    });

    it('mixed draft (sentinel + one real line) is a real-loot draft: Award Loot wins', () => {
        render(<InitiativeLoot {...baseProps(`${SENTINEL}\na pouch of 25 gp`, [SENTINEL, 'a pouch of 25 gp'])} />);
        expect(screen.getByRole('button', { name: 'Award Loot' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Record XP only/i })).toBeNull();
    });
});
