// @maintained-by-ai
// Master mute faces (owner ask 2027-01-02): the per-device "no sound from
// THIS machine" switch in the Sound view's Audio settings card —
//  1. the toggle renders as the first settings row (label "Master"),
//  2. while muted the transport REFUSES to arm with a named toast and ZERO
//     shared writes (a muted device holds the only frame — arming would put
//     sound on the silenced device),
//  3. the track editor rides the MUSIC row: with the pencil open its panel
//     sits in the DOM BETWEEN the transport row and the settings card, never
//     below the non-music sliders (owner feedback 2027-01-02).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import SoundPlayer from './SoundPlayer.jsx';
import { getStore } from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../../services/ui/ambiencePlayer.js', () => ({
    ensurePlayer: vi.fn(),
    playTracks: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    stop: vi.fn(),
    setVolume: vi.fn(),
    dispose: vi.fn(),
}));

const mockAddEntry = vi.fn().mockResolvedValue({});
vi.mock('../../services/ui/logService.js', () => ({
    getLog: vi.fn().mockResolvedValue([]),
    addEntry: (...args) => mockAddEntry(...args),
}));

function renderPlayer() {
    return render(<SoundPlayer campaignName="test-campaign" isLocalhost />);
}

describe('SoundPlayer — master mute (owner ask 2027-01-02)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        getStore('campaign').delete('sound');
        global.fetch = vi.fn().mockResolvedValue({
            ok: true, status: 200, json: async () => ({ sound: {}, message: 'Sound saved successfully' }),
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
        localStorage.clear();
    });

    it('renders the master toggle as the first Audio settings row', () => {
        renderPlayer();
        const toggle = screen.getByTestId('sound-master-toggle');
        expect(toggle).toHaveAttribute('aria-pressed', 'true'); // sound on by default
        expect(toggle.textContent).toContain('Sound on this device');
        const row = toggle.closest('.sound-setting-row');
        expect(row?.querySelector('.sound-setting-label')?.textContent).toBe('Master');
        // It heads the settings card — above the per-lane rows.
        const rows = [...row.parentElement.querySelectorAll('.sound-setting-label')];
        expect(rows[0].textContent).toBe('Master');
    });

    it('while MUTED the transport refuses to arm: named toast, ZERO shared writes', () => {
        localStorage.setItem('sound-master-off', '1');
        renderPlayer();
        const toggle = screen.getByTestId('sound-master-toggle');
        expect(toggle).toHaveAttribute('aria-pressed', 'false');
        expect(toggle.textContent).toContain('Sound off on this device');

        fireEvent.click(screen.getByTitle('Play Town music'));

        expect(screen.getByText('Sound is muted on this device — unmute to play ambience')).toBeInTheDocument();
        expect(global.fetch).not.toHaveBeenCalled();
        expect(mockAddEntry).not.toHaveBeenCalled();
    });

    it('un-muted, the same chip press arms normally (the refusal is the ONLY gate)', () => {
        renderPlayer();
        fireEvent.click(screen.getByTitle('Play Town music'));
        expect(global.fetch).toHaveBeenCalled();
        expect(screen.queryByText('Sound is muted on this device — unmute to play ambience')).not.toBeInTheDocument();
    });

    it('the track editor rides the MUSIC row — DOM order: transport row → editor → settings card', () => {
        renderPlayer();
        fireEvent.click(screen.getByTitle('Edit tracks for this mood'));
        const editor = document.querySelector('.sound-editor');
        const settings = document.querySelector('.sound-settings');
        expect(editor).not.toBeNull();
        expect(settings).not.toBeNull();
        // editor FOLLOWS the transport row and PRECEDES the settings card.
        const controls = document.querySelector('.sound-controls');
        expect(controls.compareDocumentPosition(editor) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(editor.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
});
