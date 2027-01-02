import { useCallback } from 'react';
import * as ambiencePlayer from '../../services/ui/ambiencePlayer.js';
import { pauseCommit, stopCommit, pauseLogEntry, stopLogEntry } from '../../services/ui/soundTransport.js';
import { getTracksForMood } from '../../services/ui/soundConfig.js';

// The music transport COMMANDS (owner ask 2027-01-02 refactor, kept out of
// SoundPlayer for its complexity/statement budget): Stop / Pause / Play-Pause
// toggle over the shared 'sound' key and the per-tab YouTube frame. The frame
// law lives here with them: Pause keeps the mounted frame (a later local
// resume reuses it); Stop releases it (setPlayerMounted(false) → the mount
// effect's cleanup disposes the embed). The master-mute refusal predicate
// (useMasterMuteRefusal) gates the ARM paths only — pausing stays allowed
// because it silences.
//
// @param {object} deps
// @param {object} deps.music - the normalized shared sound doc {mood, playing, overrides}
// @param {Function} deps.commitMusic - the echo-skip store writer (SoundPlayer)
// @param {Function} deps.addEntry - the log lane writer
// @param {Function} deps.moodLabel - mood key → display label
// @param {string} deps.campaignName
// @param {boolean} deps.playerMounted - this tab holds the frame
// @param {Function} deps.setPlayerMounted
// @param {Function} deps.refuseIfMasterMuted - TRUE + named toast when muted
export default function useMusicTransport({
    music, commitMusic, addEntry, moodLabel, campaignName,
    playerMounted, setPlayerMounted, refuseIfMasterMuted,
}) {
    const stopMusic = useCallback(() => {
        ambiencePlayer.stop();
        setPlayerMounted(false);
        commitMusic(stopCommit(music));
        addEntry(stopLogEntry());
    }, [music, commitMusic, addEntry, setPlayerMounted]);

    const pauseMusic = useCallback(() => {
        ambiencePlayer.pause();
        commitMusic(pauseCommit(music));
        addEntry(pauseLogEntry(music.mood, moodLabel(music.mood)));
    }, [music, commitMusic, addEntry, moodLabel]);

    const togglePlay = useCallback(() => {
        if (!music.mood) return;
        if (music.playing) {
            pauseMusic();
            return;
        }
        // Master mute refusal (owner ask 2027-01-02): a muted device must
        // never arm/resume — pausing (above) stays allowed.
        if (refuseIfMasterMuted()) return;
        if (!playerMounted) {
            setPlayerMounted(true);
            const tracks = getTracksForMood(music.mood, music.overrides);
            if (tracks.length === 0) {
                console.error(`No tracks configured for mood "${music.mood}"`);
                return;
            }
            ambiencePlayer.playTracks(tracks, campaignName);
        } else {
            ambiencePlayer.resume();
        }
        commitMusic({ ...music, playing: true });
        addEntry({
            type: 'music',
            action: 'resume',
            mood: music.mood,
            message: `Resumed ${moodLabel(music.mood)} ambience`
        });
    }, [music, commitMusic, addEntry, moodLabel, campaignName, playerMounted, setPlayerMounted, refuseIfMasterMuted, pauseMusic]);

    return { stopMusic, pauseMusic, togglePlay };
}
