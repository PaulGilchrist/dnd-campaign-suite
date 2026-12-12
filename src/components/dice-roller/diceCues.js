// Dice cue adapter: the DiceScene audio interface (playThrow / playClack /
// playImpact / playSettle — the shape dnd-tools' DiceAudio shipped) mapped
// onto the app's ONE audio playback lane (services/ui/audioCues.js). The cue
// keys, the sfx-enabled/volume prefs, the gesture-unlock gate and the Sound
// Owner single-speaker law all ride that lane unchanged — there is deliberately
// no second dice-sound toggle. The clack carries three source variants so the
// tumble never sounds machine-gunned; the scene's per-frame cap keeps a
// backgrounded tab's catch-up from firing more than one clack per frame.
import { playCue } from '../../services/ui/audioCues.js';

const CLACK_KEYS = ['dice-clack-1', 'dice-clack-2', 'dice-clack-3'];

export const diceCues = {
    playThrow() {
        playCue('dice-throw');
    },
    playClack() {
        playCue(CLACK_KEYS[Math.floor(Math.random() * CLACK_KEYS.length)]);
    },
    playImpact() {
        playCue('dice-thud');
    },
    playSettle() {
        playCue('dice-settle');
    },
};