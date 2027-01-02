// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 12:25:55
// Roadmap Item 10 (sensory cues) — the per-client SFX settings widget on the
// Music control row. Runs against the REAL audioCues service + the global
// Audio mock (setup.js): the widget's contract is the face it MOUNTS from
// saved prefs, the localStorage pref bytes it writes, its pressed/icon state,
// and the honest preview law (flipping ON after the user's own gesture
// audibly plays the hit cue; a locked browser stays silent by the service's
// unlock gate — tested there).
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SoundSfxControls from './SoundSfxControls.jsx';
import { DEFAULT_SFX_VOLUME, resetAudioCues, startLoop } from '../../services/ui/audioCues.js';

const MockAudio = globalThis.Audio;
const unlock = () => document.dispatchEvent(new Event('pointerdown'));

const toggleBtn = () => screen.getByRole('button', { name: 'Sound effects' });
const slider = () => screen.getByRole('slider', { name: 'Sound effects volume' });

beforeEach(() => {
    resetAudioCues();
    MockAudio.instances.length = 0;
    localStorage.clear();
    render(<SoundSfxControls />);
});

describe('SoundSfxControls', () => {
    it('defaults to ON (pressed face, loud icon) with the authored default volume', () => {
        expect(toggleBtn()).toHaveAttribute('aria-pressed', 'true');
        expect(toggleBtn().querySelector('i')).toHaveClass('fa-volume-high');
        expect(slider()).toHaveValue(String(Math.round(DEFAULT_SFX_VOLUME * 100)));
    });

    it('mounts the face from SAVED prefs — a stored mute + 35% volume, not the defaults', () => {
        cleanup(); // drop the empty-prefs mount from beforeEach
        localStorage.setItem('sfx-enabled', '0');
        localStorage.setItem('sfx-volume', '0.35');
        render(<SoundSfxControls />);
        expect(toggleBtn()).toHaveAttribute('aria-pressed', 'false');
        expect(toggleBtn().querySelector('i')).toHaveClass('fa-volume-xmark');
        expect(slider()).toHaveValue('35');
    });

    it('muting persists sfx-enabled=0 and drops to the crossed-out icon', () => {
        fireEvent.click(toggleBtn());
        expect(localStorage.getItem('sfx-enabled')).toBe('0');
        expect(toggleBtn()).toHaveAttribute('aria-pressed', 'false');
        expect(toggleBtn().querySelector('i')).toHaveClass('fa-volume-xmark');
    });

    it('flipping back ON restores the pref and previews the cue lane (post-gesture)', () => {
        fireEvent.click(toggleBtn()); // OFF — never cues
        fireEvent.click(toggleBtn()); // ON — preview attempt while still locked: arms the gesture listener silently
        unlock(); // the user's own first interaction
        expect(MockAudio.instances).toHaveLength(0); // nothing queued — honest silence
        fireEvent.click(toggleBtn()); // OFF again
        fireEvent.click(toggleBtn()); // ON → the preview is audible now
        const played = MockAudio.instances.filter(el => el.src === '/audio/hit.wav');
        expect(played).toHaveLength(1);
        expect(played[0].play).toHaveBeenCalledTimes(1);
        expect(localStorage.getItem('sfx-enabled')).toBe('1');
    });

    it('the toggle is IMMEDIATE: OFF silences a live bed, ON resumes it (no surface remount needed)', () => {
        unlock(); // the browser-gesture unlock the service's gate demands
        startLoop('surface-dungeon'); // the board's wanted bed, live
        const bed = MockAudio.instances[0];
        expect(bed.paused).toBe(false);
        fireEvent.click(toggleBtn()); // OFF
        expect(localStorage.getItem('sfx-enabled')).toBe('0');
        expect(bed.paused).toBe(true); // the live bed stops AT THE FLIP
        fireEvent.click(toggleBtn()); // ON
        expect(bed.paused).toBe(false); // the wanted bed resumes — no remount/navigation
        expect(bed.play).toHaveBeenCalledTimes(2);
        expect(MockAudio.instances).toHaveLength(2); // bed + the hit preview only
        expect(MockAudio.instances[1].src).toBe('/audio/hit.wav');
    });

    it('the slider writes the per-client volume pref (and never the shared store)', () => {
        const fetchSpy = vi.spyOn(globalThis, 'fetch');
        try {
            fireEvent.change(slider(), { target: { value: '35' } });
            expect(localStorage.getItem('sfx-volume')).toBe('0.35');
            expect(slider()).toHaveValue('35');
            expect(fetchSpy).not.toHaveBeenCalled(); // pref lane, NOT the runtime store
        } finally {
            fetchSpy.mockRestore();
        }
    });
});
