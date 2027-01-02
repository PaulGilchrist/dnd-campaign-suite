// @maintained-by-ai
// soundMaster — the per-device master mute pref (owner ask 2027-01-02): the
// ONE observable home of "no sound from THIS machine" for the three lanes that
// never re-render each other (audioCues' synchronous gate, useNarration's
// reactive cancel/unsubscribe, SoundPlayer's music stand-down).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
    isMasterMuted, setMasterMuted, subscribeMasterMute, resetMasterMute,
} from './soundMaster.js';

describe('soundMaster — per-device master mute pref', () => {
    beforeEach(() => {
        localStorage.clear();
        resetMasterMute();
    });
    afterEach(() => resetMasterMute());

    it('defaults UNMUTED (sound on — owner directive 2027-01-02)', () => {
        expect(isMasterMuted()).toBe(false);
    });

    it('flips the stored pref and notifies subscribers in order', () => {
        const seen = [];
        const unsub = subscribeMasterMute((muted) => seen.push(muted));
        setMasterMuted(true);
        expect(isMasterMuted()).toBe(true);
        expect(localStorage.getItem('sound-master-off')).toBe('1');
        setMasterMuted(false);
        expect(seen).toEqual([true, false]);
        unsub();
        setMasterMuted(true);
        expect(seen).toEqual([true, false]); // unsubscribed lanes stay silent
    });

    it('a throwing listener never breaks the flip (the gate must hold)', () => {
        subscribeMasterMute(() => {
            throw new Error('boom');
        });
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(() => setMasterMuted(true)).not.toThrow();
        expect(isMasterMuted()).toBe(true);
        err.mockRestore();
    });
});
