// @maintained-by-ai
// Roadmap Item 10 (sensory cues) + owner ruling 2026-12-10 (weather sound
// button): hex-map weather ambience. Each weather condition plays its own
// seamless bed — weatherSoundKey is the sound twin of the overlay table:
// clear → birds/animals, cloudy/fog/mist → soft wind, rain → rain,
// storm → rain + thunder, snow → muffled wind, wind → wind, extreme →
// intense storm. The toolbar toggle (WeatherSoundToggle) flips the
// weather-sound-enabled pref; this component gates the whole lane on it.
// The global sfx-enabled pref, the Sound Owner law, and the browser unlock
// still gate playback inside audioCues (additive chain — every gate must
// agree).
//
// Lifecycle is pure mount/prop-driven: start when a condition's bed key
// lands, swap beds the instant the condition changes to a DIFFERENT key,
// never restart on a same-bed swap (fog→mist both map to the soft wind
// bed), stop the instant weather clears / the pref mutes / the component
// unmounts. Instant start/stop — no clock-based fades (AGENTS No Game
// Timers; Audio.loop itself is a browser media API, not a scheduled
// callback). Mixing under the YouTube ambience lane is un-ducked by design.

import { useEffect } from 'react';
import { startLoop, stopLoop } from '../../services/ui/audioCues.js';
import { weatherSoundKey } from './weatherConditions.js';

export default function WeatherAmbience({ weather, enabled }) {
    // One source of truth: the bed key this render wants. null = silence
    // (muted pref, no weather, or a condition with no bed).
    const soundKey = enabled ? weatherSoundKey(weather?.condition) : null;

    useEffect(() => {
        if (!soundKey) return undefined;
        startLoop(soundKey);
        return () => stopLoop(soundKey);
    }, [soundKey]);

    return null;
}