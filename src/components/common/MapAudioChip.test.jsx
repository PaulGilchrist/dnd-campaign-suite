// @maintained-by-ai
// MapAudioChip (owner feedback 2027-01-01 — the on-board audio-mixing ask) —
// the per-client audio-settings chip shared by the three map toolbars. Runs
// against the REAL audioCues service + the global Audio mock (the
// MusicSfxControls.test.jsx idiom): the contract is the face it mounts, the
// portaled popover it opens, the localStorage pref bytes the three controls
// write (sfx-enabled / sfx-volume / bed-volume — the theme-toggle pref idiom,
// zero fetch), and the immediate live re-application law for the bed channel.
// The SFX toggle/slider BEHAVIOR itself is MusicSfxControls' own pinned
// contract (reused as-is here, never forked) — pinned at this face only to
// prove the embedding.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MapAudioChip from './MapAudioChip.jsx';
import {
    DEFAULT_SFX_VOLUME,
    resetAudioCues,
    startLoop,
} from '../../services/ui/audioCues.js';

const MockAudio = globalThis.Audio;
const unlock = () => document.dispatchEvent(new Event('pointerdown'));

const chip = () => screen.getByTestId('map-audio-chip');
const sfxToggle = () => screen.getByRole('button', { name: 'Sound effects' });
const sfxSlider = () => screen.getByRole('slider', { name: 'Sound effects volume' });
const bedSlider = () => screen.getByRole('slider', { name: 'Ambience bed volume' });

beforeEach(() => {
    resetAudioCues();
    MockAudio.instances.length = 0;
    localStorage.clear();
});

describe('MapAudioChip', () => {
    it('renders the chip button (loud icon + the full accessible name) with the popover closed', () => {
        render(<MapAudioChip />);
        expect(chip()).toBeTruthy();
        expect(chip().querySelector('i')).toHaveClass('fa-volume-high');
        expect(chip()).toHaveAttribute('aria-expanded', 'false');
        expect(chip().textContent).toContain('Audio'); // the toolbar idiom's visible label
        expect(screen.queryByTestId('map-audio-popover')).toBeNull();
    });

    it('the click opens the popover with all three per-client audio prefs', () => {
        render(<MapAudioChip />);
        fireEvent.click(chip());
        expect(chip()).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByTestId('map-audio-popover')).toBeTruthy();
        expect(sfxToggle()).toBeTruthy();       // the SFX ON/OFF gate
        expect(sfxSlider()).toBeTruthy();       // the one-shot cue volume
        expect(bedSlider()).toBeTruthy();       // the ambience-bed volume
    });

    it('re-clicking the chip closes the popover (the gear-popover idiom)', () => {
        render(<MapAudioChip />);
        fireEvent.click(chip());
        fireEvent.click(chip());
        expect(chip()).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByTestId('map-audio-popover')).toBeNull();
    });

    it('the bed slider seeds from the stored bed-volume pref and writes it immediately', () => {
        localStorage.setItem('bed-volume', '0.25');
        render(<MapAudioChip />);
        fireEvent.click(chip());
        expect(bedSlider()).toHaveValue('25');
        fireEvent.change(bedSlider(), { target: { value: '70' } });
        expect(localStorage.getItem('bed-volume')).toBe('0.7');
        expect(bedSlider()).toHaveValue('70');
    });

    it('the bed slider defaults to the authored default with no stored pref', () => {
        render(<MapAudioChip />);
        fireEvent.click(chip());
        expect(bedSlider()).toHaveValue(String(Math.round(DEFAULT_SFX_VOLUME * 100)));
    });

    it('the embedded SFX controls write their own prefs (MusicSfxControls reuse, never forked)', () => {
        render(<MapAudioChip />);
        fireEvent.click(chip());
        fireEvent.change(sfxSlider(), { target: { value: '35' } });
        expect(localStorage.getItem('sfx-volume')).toBe('0.35');
        fireEvent.click(sfxToggle()); // OFF — the gate still lives behind the chip
        expect(localStorage.getItem('sfx-enabled')).toBe('0');
        expect(sfxToggle()).toHaveAttribute('aria-pressed', 'false');
    });

    it('the bed slider re-applies IMMEDIATELY to a live looping bed (the channel split at the control face)', () => {
        render(<MapAudioChip />);
        unlock(); // the browser-gesture unlock the service's gate demands
        startLoop('surface-dungeon');
        const bed = MockAudio.instances[0];
        expect(bed.volume).toBe(DEFAULT_SFX_VOLUME);
        fireEvent.click(chip());
        fireEvent.change(bedSlider(), { target: { value: '20' } });
        expect(bed.volume).toBe(0.2); // immediate — not on the bed's next start
    });

    it('anchors the portaled card at the chip\'s computed viewport position — below when it fits, flipped above at the bottom edge, clamped right', () => {
        render(<MapAudioChip />);
        const button = chip();
        Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
        Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true });
        // Room below (chip bottom 500 + card ≈150 ≤ 792): the card sits BELOW.
        button.getBoundingClientRect = () => ({ top: 470, bottom: 500, left: 40, right: 140, width: 100, height: 30 });
        fireEvent.click(button);
        let pop = screen.getByTestId('map-audio-popover');
        expect(pop.style.top).toBe('506px');
        expect(pop.style.left).toBe('40px');
        fireEvent.click(button); // close…
        // …bottom-edge chip (bottom 780, no room below): FLIP above the chip,
        // and a far-right chip clamps its left inside the 1024px viewport.
        button.getBoundingClientRect = () => ({ top: 750, bottom: 780, left: 990, right: 1024, width: 34, height: 30 });
        fireEvent.click(button);
        pop = screen.getByTestId('map-audio-popover');
        expect(pop.style.top).toBe('594px'); // 750 − 150 − 6, clamped ≤ 800−158
        expect(pop.style.left).toBe('756px'); // 1024 − 260 − 8
    });

    it('every control is a pref lane: zero fetch (the runtime store is never touched)', () => {
        const fetchSpy = vi.spyOn(globalThis, 'fetch');
        try {
            render(<MapAudioChip />);
            fireEvent.click(chip());
            fireEvent.change(bedSlider(), { target: { value: '50' } });
            fireEvent.change(sfxSlider(), { target: { value: '50' } });
            expect(fetchSpy).not.toHaveBeenCalled();
        } finally {
            fetchSpy.mockRestore();
        }
    });
});
