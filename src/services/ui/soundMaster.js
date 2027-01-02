// @maintained-by-ai
// Master sound mute (owner ask 2027-01-02) — the per-device "I do not want
// sound from THIS machine" switch for the Sound view's Audio settings card.
//
// WHY A MODULE: the gate has to reach three lanes that never re-render each
// other — the audioCues playback gate (a synchronous check inside gate()),
// the narration hook (which must CANCEL pending lines and drop its SSE
// subscription while muted, and re-subscribe on unmute), and SoundPlayer's
// music-ownership stand-down. A localStorage read alone cannot notify the
// hook, so this tiny observable service is the ONE home of the pref:
// isMasterMuted() for synchronous gates, subscribeMasterMute() for the
// reactive lanes, setMasterMuted() for the toggle. Per-client UI pref like
// every other audio setting (theme/sfx/narration idiom — localStorage,
// NEVER the runtime store): the table's shared state is untouched by one
// device's mute.
//
// LAWS:
//  - Default UNMUTED (sound on — owner directive 2027-01-02 sound-on default).
//  - While muted: audioCues plays NOTHING (one-shots discarded, beds not
//    started — the wanted-bed record still stamps so an UNMUTE can resume it,
//    the sfx-enabled OFF law verbatim); narration speaks NOTHING and
//    unsubscribes (pending lines cancelled — the delay-echo remedy); music
//    refuses to arm on this device and stands down a frame it already holds
//    (the stop-commit lane, same law as leaving the campaign).
//  - Unmute never auto-plays music (no surprise autoplay): the wanted ambience
//    bed resumes through audioCues' resume lane; music waits for a press.
const MASTER_KEY = 'sound-master-off';

const listeners = new Set();

export function isMasterMuted() {
    try { return localStorage.getItem(MASTER_KEY) === '1'; } catch { return false; }
}

export function getMasterMutedPref() {
    return isMasterMuted();
}

/** Flip the pref and notify the reactive lanes (the toggle's click). */
export function setMasterMuted(muted) {
    try { localStorage.setItem(MASTER_KEY, muted ? '1' : '0'); } catch { /* storage blocked — the session value still flips via the notify */ }
    listeners.forEach((fn) => {
        try { fn(isMasterMuted()); } catch (e) { console.error('[soundMaster] listener threw:', e); }
    });
}

/** Reactive subscription (returns the unsubscribe). The narration hook joins
 *  so a mute flip cancels pending speech live; audioCues reads the pref
 *  synchronously inside its gate and needs no subscription. */
export function subscribeMasterMute(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

/** Test seam: drop listeners + the stored pref. */
export function resetMasterMute() {
    listeners.clear();
    try { localStorage.removeItem(MASTER_KEY); } catch { /* ignore */ }
}
