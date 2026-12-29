// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:04:14
// SidebarShell gate: renders the sidebar — with all props forwarded from the
// app shell — while TV mode is off, and renders NOTHING while the Initiative
// tracker broadcasts TV mode (the shell then reclaims the 180px gutter via the
// .app-body:not(:has(.sidebar)) CSS rule). Clearing the broadcast restores the
// sidebar; mounting with TV already active starts hidden.
import { render, screen, act } from '@testing-library/react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import SidebarShell from './SidebarShell.jsx';
import { setTvModeActive } from '../../services/ui/tvModeStore.js';

// Real Sidebar pulls the whole campaign graph — the gate contract only needs
// to know whether Sidebar renders AT ALL and that props reach it.
vi.mock('./Sidebar.jsx', () => ({
    default: ({ campaignName }) => <div data-testid="sidebar" data-campaign={campaignName} />,
}));

describe('SidebarShell', () => {
    afterEach(() => {
        setTvModeActive(false);
    });

    it('renders the sidebar and forwards props while TV mode is off', () => {
        render(<SidebarShell campaignName="test-campaign" />);
        expect(screen.getByTestId('sidebar')).toBeInTheDocument();
        expect(screen.getByTestId('sidebar')).toHaveAttribute('data-campaign', 'test-campaign');
    });

    it('hides the sidebar while the tracker broadcasts TV mode and restores it when the broadcast clears', () => {
        render(<SidebarShell />);
        // useSyncExternalStore re-renders the shell when the store notifies.
        act(() => { setTvModeActive(true); });
        expect(screen.queryByTestId('sidebar')).not.toBeInTheDocument();

        act(() => { setTvModeActive(false); });
        expect(screen.getByTestId('sidebar')).toBeInTheDocument();
    });

    it('starts hidden when TV mode is already active at mount', () => {
        setTvModeActive(true);
        render(<SidebarShell />);
        expect(screen.queryByTestId('sidebar')).not.toBeInTheDocument();
    });
});