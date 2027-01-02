// Narration control (combat Phase 1+2, owner decisions 2026-12-07; travel
// extension per the travel-narration plan, 2026-12-09 program) — the
// three-state cycle button: Off → OS TTS → AI TTS → Off, plus (Phase 2) a
// gear popover in AI TTS mode for the per-client TTS engine prefs (endpoint
// + voice). SHARED across surfaces via the `scope` prop: the initiative
// tracker renders the default `combat` scope; the travel panel renders
// `travel` — ONE global mode (the plan's recommended ruling): both faces
// read/write the SAME per-client pref through the same NarrationContext, so
// the tracker and the travel panel can never tell different stories.
// PER-CLIENT listening choice: renders for EVERY origin (GM and LAN visitors
// alike — the any-client narration decision supersedes the original
// localhost-only idea). The AUDIO LANE lives above the views (App mounts
// NarrationProvider — the MusicPlayer persistence law), so this button is a
// pure consumer: sound keeps flowing while the GM works in a monster card, a
// character sheet, or any other view. TV-ON hides the combat face with the
// tracker OPERATION cluster (owner decision 2026-11-23 display-only tier)
// while the mode itself persists — narration keeps speaking in TV mode.
// The enabling click is also the browser autoplay-policy gesture for
// speechSynthesis AND the Web Audio context. Prefs are UI prefs (localStorage,
// ttsEngine.readTtsPrefs) — no validation on keystrokes; the engine answers
// honestly at synthesis time with the OS-voice fallback. Saving the popover
// re-runs the hook's one-shot engine probe (probeTtsEngine) so the tooltip's
// engine face tracks the SAVED endpoint without a mode re-cycle.
//
// Travel-scope testids (plan §Discoverability): the wrap carries
// `travel-narration-control`; the mode button carries `travel-narration-mode-
// <mode>` — EXCEPT in the honest AI-unavailable face, where it becomes
// `narration-ai-off-face` (the mode stays readable via the narration-mode-ai
// class + aria-pressed). The combat scope ships no testids (byte-unchanged).
//
// Visible mode label (player-experience-polish backlog 2026-12-10): the button
// ALSO renders the current mode as visible TEXT (shortLabel — the SAME
// MODE_META entry that carries the icon, one source of truth) next to the
// glyph, so the per-client listening choice is legible at a glance with no
// hover/long-press (the touch leg). The text span is the aria-live='polite'
// announcement (the aria-label/title keep speaking the FULL mode + engine
// face as before). Shared by both hosts — the initiative tracker and the
// travel panel render this one button.
//
// Narration volume knob (owner feedback 2027-01-01 — the mixing ask:
// "narration louder than the background"): a second compact button renders
// in BOTH narration-on modes (OS + AI — the knob is mode-blind; only OFF
// hides it, a silent narrator has nothing to mix) and opens the SAME
// settings-popover chrome with the per-client volume slider. The pref
// (ttsEngine getNarrationVolume/setNarrationVolume, localStorage
// `narration-volume`, default 1.0 = today's behavior) applies to BOTH voice
// lanes at the NEXT spoken line: the OS utterance volume (useNarration.js)
// and the Kokoro playback GainNode (ttsEngine.playWav). Slider writes are
// IMMEDIATE (MusicSfxControls slider idiom — no Save tier: a volume pref
// needs no engine validation round-trip, unlike the endpoint/voice pair).

import { useState } from 'react';
import { useNarrationControl } from '../../hooks/ui/NarrationContext.js';
import { readTtsPrefs, writeTtsPrefs, getNarrationVolume, setNarrationVolume } from '../../services/ui/ttsEngine.js';
import './NarrationControl.css';

const MODE_META = {
    off: { icon: 'fa-volume-xmark', label: 'Narration off', shortLabel: 'Narration off', next: 'os' },
    os: { icon: 'fa-comment', label: 'Narration on — OS voice, template lines', shortLabel: 'Narration: OS', next: 'ai' },
    ai: { icon: 'fa-wand-magic-sparkles', label: 'Narration on — AI narration', shortLabel: 'Narration: AI', next: 'off' },
}
const NEXT_LABEL = { os: 'OS TTS', ai: 'AI TTS', off: 'narration off' }

function buildTitle(mode, aiDown, engineDown, engineReady) {
    const meta = MODE_META[mode]
    const tail = `Click for ${NEXT_LABEL[meta.next]}.`
    if (aiDown) return `${meta.label} — AI unreachable, template lines will speak. ${tail}`
    if (engineDown) return `${meta.label} — Kokoro engine unreachable, the OS voice will speak. ${tail}`
    if (engineReady) return `${meta.label} — Kokoro voice ready. ${tail}`
    return `${meta.label}. ${tail}`
}

export default function NarrationControl({ scope = 'combat' }) {
    const { mode, setNarrationMode, aiReady, ttsReady, probeTtsEngine } = useNarrationControl()
    const meta = MODE_META[mode]
    const aiDown = mode === 'ai' && aiReady === false
    const engineDown = mode === 'ai' && ttsReady === false
    const engineReady = mode === 'ai' && ttsReady === true
    const title = buildTitle(mode, aiDown, engineDown, engineReady)
    const isTravel = scope === 'travel'
    const modeTestid = aiDown ? 'narration-ai-off-face' : `travel-narration-mode-${mode}`

    // Gear popover (AI TTS mode only) — draft state lives here; Save writes
    // the per-client prefs, Cancel discards. Opening prefills from storage.
    const [showSettings, setShowSettings] = useState(false)
    const [endpointDraft, setEndpointDraft] = useState('')
    const [voiceDraft, setVoiceDraft] = useState('')

    const openSettings = () => {
        const prefs = readTtsPrefs()
        setEndpointDraft(prefs.endpoint)
        setVoiceDraft(prefs.voice)
        setShowSettings(true)
    }
    const saveSettings = () => {
        writeTtsPrefs({ endpoint: endpointDraft, voice: voiceDraft })
        setShowSettings(false)
        // Save is a deliberate click (the zero-keystroke-fetch law does not
        // forbid it): re-run the one-shot engine probe against the SAVED prefs
        // so the tooltip's engine face flips immediately instead of going
        // stale until the next mode transition re-probes (run BU backlog).
        probeTtsEngine()
    }

    // Narration volume knob (BOTH on-modes) — same open-prefills-from-storage
    // idiom as the gear; slider changes write the pref IMMEDIATELY (no Save
    // tier — a volume needs no engine probe), and the hook/engine lanes pick
    // it up on the next spoken line.
    const [showVolume, setShowVolume] = useState(false)
    const [volumePct, setVolumePct] = useState(() => Math.round(getNarrationVolume() * 100))

    const openVolume = () => {
        setVolumePct(Math.round(getNarrationVolume() * 100))
        setShowVolume(true)
    }
    const handleVolumeChange = (event) => {
        const percent = Number(event.target.value)
        setVolumePct(percent)
        setNarrationVolume(percent / 100)
    }

    return (
        <span className='narration-control-wrap' data-testid={isTravel ? 'travel-narration-control' : undefined}>
            <button
                type='button'
                className={`no-print narration-control narration-mode-${mode}${aiDown ? ' narration-ai-down' : ''}`}
                onClick={() => setNarrationMode(meta.next)}
                title={title}
                aria-label={title}
                aria-pressed={mode !== 'off'}
                data-testid={isTravel ? modeTestid : undefined}
            >
                <i className={`fa-solid ${meta.icon}`}></i>
                <span className='narration-mode-text' aria-live='polite'>{meta.shortLabel}</span>
            </button>
            {/* Volume knob — BOTH narration-on modes (a silent narrator has
                nothing to mix; OFF hides it). Icon-only, the gear's chrome. */}
            {mode !== 'off' && (
                <button
                    type='button'
                    className='no-print narration-control narration-volume-gear'
                    onClick={() => (showVolume ? setShowVolume(false) : openVolume())}
                    title='Narration volume — applies to the next spoken line'
                    aria-label='Narration volume'
                    aria-expanded={showVolume}
                >
                    <i className='fa-solid fa-volume-low'></i>
                </button>
            )}
            {mode === 'ai' && (
                <button
                    type='button'
                    className='no-print narration-control narration-settings-gear'
                    onClick={() => (showSettings ? setShowSettings(false) : openSettings())}
                    title='Narration voice settings — TTS engine endpoint and voice'
                    aria-label='Narration voice settings'
                    aria-expanded={showSettings}
                >
                    <i className='fa-solid fa-gear'></i>
                </button>
            )}
            {mode === 'ai' && showSettings && (
                <div className='narration-settings-popover' role='group' aria-label='Text-to-speech settings'>
                    <label className='narration-settings-field'>
                        <span>Engine endpoint</span>
                        <input
                            type='text'
                            value={endpointDraft}
                            onChange={(e) => setEndpointDraft(e.target.value)}
                            spellCheck='false'
                        />
                    </label>
                    <label className='narration-settings-field'>
                        <span>Voice</span>
                        <input
                            type='text'
                            value={voiceDraft}
                            onChange={(e) => setVoiceDraft(e.target.value)}
                            spellCheck='false'
                        />
                    </label>
                    <div className='narration-settings-actions'>
                        <button type='button' className='narration-settings-save' onClick={saveSettings}>Save</button>
                        <button type='button' className='narration-settings-cancel' onClick={() => setShowSettings(false)}>Cancel</button>
                    </div>
                </div>
            )}
            {/* Volume knob popover — the SAME settings-popover chrome as the
                engine settings, one slider field (immediate-write lane). */}
            {mode !== 'off' && showVolume && (
                <div className='narration-settings-popover' role='group' aria-label='Narration volume'>
                    <label className='narration-settings-field'>
                        <span>Narration volume</span>
                        <input
                            type='range'
                            min='0'
                            max='100'
                            value={volumePct}
                            onChange={handleVolumeChange}
                            title='Narration volume'
                            aria-label='Narration volume'
                        />
                    </label>
                </div>
            )}
        </span>
    )
}
