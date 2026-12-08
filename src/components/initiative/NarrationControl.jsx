// Combat narration control (Phase 1, owner decision 2026-12-07) — the
// three-state cycle button in the initiative header: Off → OS TTS → AI TTS →
// Off. PER-CLIENT listening choice: renders for EVERY origin (GM and LAN
// visitors alike — the any-client narration decision supersedes the original
// localhost-only idea). The AUDIO LANE lives above the views (App mounts
// NarrationProvider — the MusicPlayer persistence law), so this button is a
// pure consumer: sound keeps flowing while the GM works in a monster card, a
// character sheet, or any other view. TV-ON hides it with the tracker
// OPERATION cluster (owner decision 2026-11-23 display-only tier) while the
// mode itself persists — narration keeps speaking in TV mode. The enabling
// click is also the browser autoplay-policy gesture for speechSynthesis.

import { useNarrationControl } from '../../hooks/ui/NarrationContext.js'
import './NarrationControl.css'

const MODE_META = {
    off: { icon: 'fa-volume-xmark', label: 'Narration off', next: 'os' },
    os: { icon: 'fa-comment', label: 'Narration on — OS voice, template lines', next: 'ai' },
    ai: { icon: 'fa-wand-magic-sparkles', label: 'Narration on — AI narration', next: 'off' },
}
const NEXT_LABEL = { os: 'OS TTS', ai: 'AI TTS', off: 'narration off' }

export default function NarrationControl() {
    const { mode, setNarrationMode, aiReady } = useNarrationControl()
    const meta = MODE_META[mode]
    const aiDown = mode === 'ai' && aiReady === false
    const title = aiDown
        ? `${meta.label} — AI unreachable, template lines will speak. Click for ${NEXT_LABEL[meta.next]}.`
        : `${meta.label}. Click for ${NEXT_LABEL[meta.next]}.`
    return (
        <button
            type='button'
            className={`no-print narration-control narration-mode-${mode}${aiDown ? ' narration-ai-down' : ''}`}
            onClick={() => setNarrationMode(meta.next)}
            title={title}
            aria-label={title}
            aria-pressed={mode !== 'off'}
        >
            <i className={`fa-solid ${meta.icon}`}></i>
        </button>
    )
}
