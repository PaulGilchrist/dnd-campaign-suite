// @maintained-by-ai 2026-12-07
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
    it('stage-1 CTA reads Record XP only, never Award Loot', () => {
        render(<InitiativeLoot {...sentinelProps()} />);
        const cta = screen.getByRole('button', { name: /Record XP only/i });
        expect(cta).toBeEnabled();
        expect(screen.queryByRole('button', { name: /Award Loot/i })).toBeNull();
        expect(cta).toHaveAttribute('title', 'Award the encounter XP to every character — this draft has no goods to award');
    });

    it('draft with entries but untouched (empty) textarea still discriminates via lootEntries', () => {
        render(<InitiativeLoot {...baseProps('', [SENTINEL])} showAwardLoot />);
        expect(screen.getByRole('button', { name: /Record XP only/i })).toBeInTheDocument();
        expect(screen.getByText(/Adds XP to every character — no goods move/)).toBeInTheDocument();
    });

    it('armed confirm row: XP-only label + honest confirm note, no currency chips', () => {
        render(<InitiativeLoot {...sentinelProps()} showAwardLoot />);
        expect(screen.getByRole('button', { name: /Record XP only/i })).toBeInTheDocument();
        expect(screen.getByText(/Adds XP to every character — no goods move/)).toBeInTheDocument();
        expect(screen.queryByText(/to party inventory/)).toBeNull();
        expect(screen.queryByRole('button', { name: /Award Loot/i })).toBeNull();
    });

    it('pressing through calls the same award handler unchanged', () => {
        const props = { ...sentinelProps(), showAwardLoot: true };
        render(<InitiativeLoot {...props} />);
        fireEvent.click(screen.getByRole('button', { name: /Record XP only/i }));
        expect(props.handleAwardLoot).toHaveBeenCalledTimes(1);
    });

    it('in-flight sentinel award reads Recording... (no loot promise mid-write)', () => {
        render(<InitiativeLoot {...sentinelProps()} showAwardLoot awardingLoot />);
        expect(screen.getByRole('button', { name: /Recording/i })).toBeDisabled();
        expect(screen.queryByRole('button', { name: /Awarding/i })).toBeNull();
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

    it('armed confirm row keeps Award Loot / Awarding... and the deposit note, no XP-only note', () => {
        const props = { ...baseProps('70 platinum pieces', ['70 platinum pieces']), showAwardLoot: true };
        render(<InitiativeLoot {...props} />);
        expect(screen.getByRole('button', { name: /Award Loot/i })).toBeInTheDocument();
        expect(screen.getByText(/\+70 pp to party inventory/)).toBeInTheDocument();
        expect(screen.queryByText(/Adds XP to every character/)).toBeNull();
    });

    it('in-flight real-loot award keeps the legacy Awarding... label', () => {
        render(<InitiativeLoot {...realLootProps()} showAwardLoot awardingLoot />);
        expect(screen.getByRole('button', { name: /Awarding/i })).toBeDisabled();
        expect(screen.queryByRole('button', { name: /Recording/i })).toBeNull();
    });

    it('mixed draft (sentinel + one real line) is a real-loot draft: Award Loot wins', () => {
        const props = baseProps(`${SENTINEL}\na pouch of 25 gp`, [SENTINEL, 'a pouch of 25 gp']);
        render(<InitiativeLoot {...props} />);
        expect(screen.getByRole('button', { name: 'Award Loot' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Record XP only/i })).toBeNull();
    });

    it('the two-step arm affordance (stage 1 -> confirm) still works on the sentinel path', () => {
        const props = sentinelProps();
        render(<InitiativeLoot {...props} />);
        fireEvent.click(screen.getByRole('button', { name: /Record XP only/i }));
        expect(props.setShowAwardLoot).toHaveBeenCalledWith(true);
    });
});
