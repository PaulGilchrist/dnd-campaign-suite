// @maintained-by-ai
// Unit-level pin of the master-mute refusal contract (owner ask 2027-01-02):
// the predicate returns FALSE silently when the device is unmuted, and TRUE +
// a NAMED error toast when muted. The toast copy obeys the owner's COPY LAW
// (2027-01-02): the moods are MUSIC playlists — the copy must say "music",
// never "ambience" (the ambience bed is the separate looping layer). The
// component-level faces (mood-chip refusal, ZERO shared writes) ride
// SoundPlayer.master-mute.test.jsx; this file pins the hook's own string.
import { renderHook } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useMasterMuteRefusal from './useMasterMuteRefusal.js';

const REFUSAL_TOAST = 'Sound is muted on this device — unmute to play music';

describe('useMasterMuteRefusal', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    afterEach(() => {
        localStorage.clear();
    });

    it('un-muted: returns false and shows NO toast', () => {
        const showToast = vi.fn();
        const { result } = renderHook(() => useMasterMuteRefusal(showToast));

        expect(result.current()).toBe(false);
        expect(showToast).not.toHaveBeenCalled();
    });

    it('muted: returns true and shows the named COPY-LAW toast (…play music)', () => {
        localStorage.setItem('sound-master-off', '1');
        const showToast = vi.fn();
        const { result } = renderHook(() => useMasterMuteRefusal(showToast));

        expect(result.current()).toBe(true);
        expect(showToast).toHaveBeenCalledTimes(1);
        expect(showToast).toHaveBeenCalledWith(REFUSAL_TOAST, true);
        expect(showToast.mock.calls[0][0]).not.toContain('ambience');
    });
});