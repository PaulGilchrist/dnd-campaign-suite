// P2-03 lane: the terrain key card — one swatch+name row per TERRAIN_TYPES
// entry (the config palette source), collapsible via the toggle (per-client
// view state; the CoordinateLegend precedent keeps legend state client-side).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import TerrainKeyLegend from './TerrainKeyLegend.jsx';
import { TERRAIN_TYPES } from '../../config/outdoorConfig.js';

describe('TerrainKeyLegend', () => {
    it('renders one swatch+name row per terrain type, open by default', () => {
        render(<TerrainKeyLegend />);
        const rows = screen.getByRole('list').querySelectorAll('li');
        expect(rows).toHaveLength(TERRAIN_TYPES.length);
        TERRAIN_TYPES.forEach((t, i) => {
            expect(rows[i].textContent).toContain(t.name);
            expect(rows[i].querySelector('.terrain-key-swatch').style.backgroundColor)
                .not.toBe('');
        });
    });

    it('the toggle collapses and re-expands the list (aria-expanded mirrors state)', () => {
        render(<TerrainKeyLegend />);
        const toggle = screen.getByRole('button', { name: /Terrain key/i });
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByRole('list')).toBeNull();
        fireEvent.click(toggle);
        expect(screen.getByRole('list')).toBeInTheDocument();
    });
});
