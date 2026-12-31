// Phase 6 flight (owner ruling 2026-12-31): the airborne altitude chip on the
// 2D token — the hoisted PlayerTokenLabel lane renders it ABOVE the disc (the
// occlusion-safe home) whenever the row carries a legal altitudeFt above the
// ground band. OWNED here: the chip's presence/absence per altitude band, its
// copy ("↑N ft") + tooltip, and the hideLabel interaction — the chip is
// STATUS, not a name, so it survives the hide-label cosmetic while the name
// obeys it verbatim. The field law itself (absent/junk reads as ground) is
// pinned in services/maps/tokenAltitude.test.js.
import { render, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import Players from './Players.jsx';
import { getStore, notify } from '../../hooks/runtime/useRuntimeState.js';
import { TOKEN_COSMETICS_KEY } from '../../config/tokenCosmetics.js';

const CAMPAIGN = 'test-campaign';
const gridCenterX = (gx) => gx * 50 + 25;
const gridCenterY = (gy) => gy * 50 + 25;

const token = (overrides = {}) => ({ id: 'player-1', name: 'Thorin', gridX: 2, gridY: 3, ...overrides });

const renderPlayers = (players = [token()]) =>
    render(
        <svg width={1200} height={800}>
            <Players
                players={players}
                characters={[]}
                gridCenterX={gridCenterX}
                gridCenterY={gridCenterY}
                isLocalhost
                campaignName={CAMPAIGN}
                handlePointerDown={vi.fn()}
                setSelectedPlayer={vi.fn()}
            />
        </svg>
    );

const seedCosmetics = (name, row) => {
    act(() => {
        getStore(name).set(TOKEN_COSMETICS_KEY, row);
        notify(name);
    });
};

describe('Players — airborne altitude chip (Phase 6 flight)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders the chip above the disc for an airborne row, with copy + tooltip', () => {
        renderPlayers([token({ altitudeFt: 30 })]);
        const chip = document.querySelector('.token-altitude-chip');
        expect(chip).toBeTruthy();
        expect(chip.querySelector('text').textContent).toBe('↑30 ft');
        expect(chip.querySelector('title').textContent).toContain('Thorin is airborne at 30 ft');
    });

    it('renders NOTHING for ground rows — absent, zero and junk all read as the ground band', () => {
        renderPlayers([
            token({ id: 'a', altitudeFt: 0 }),
            token({ id: 'b' }),
            token({ id: 'c', altitudeFt: '30' }),
        ]);
        expect(document.querySelector('.token-altitude-chip')).toBeNull();
    });

    it('the chip SURVIVES hideLabel cosmetics while the name obeys it verbatim', () => {
        seedCosmetics('Thorin', { hideLabel: true });
        renderPlayers([token({ altitudeFt: 20 })]);
        expect(document.querySelector('.token-altitude-chip')).toBeTruthy();
        expect(document.querySelector('.creature-name')).toBeNull();
    });

    it('hideLabel + ground altitude renders nothing at all (the pre-Phase-6 bytes)', () => {
        seedCosmetics('Thorin', { hideLabel: true });
        renderPlayers([token({ altitudeFt: 0 })]);
        expect(document.querySelector('.token-altitude-chip')).toBeNull();
        expect(document.querySelector('.creature-name')).toBeNull();
    });
});
