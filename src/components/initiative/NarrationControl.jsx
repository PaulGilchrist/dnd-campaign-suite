// Combat narration control (Phase 1+2, owner decisions 2026-12-07) — the
// three-state cycle button in the initiative header: Off → OS TTS → AI TTS →
// Off, plus (Phase 2) a gear popover in AI TTS mode for the per-client TTS
// engine prefs (endpoint + voice). PER-CLIENT listening choice: renders for
// EVERY origin (GM and LAN visitors alike — the any-client narration decision
// supersedes the original localhost-only idea). The AUDIO LANE lives above
// the views (App mounts NarrationProvider — the MusicPlayer persistence law),
// so this button is a pure consumer: sound keeps flowing while the GM works
// in a monster card, a character sheet, or any other view. TV-ON hides it
// with the tracker OPERATION cluster (owner decision 2026-11-23 display-only
// tier) while the mode itself persists — narration keeps speaking in TV mode.
// The enabling click is also the browser autoplay-policy gesture for
// speechSynthesis AND the Web Audio context. Prefs are UI prefs (localStorage,
// ttsEngine.readTtsPrefs) — no validation on keystrokes; the engine answers
// honestly at synthesis time with the OS-voice fallback. Saving the popover
// re-runs the hook's one-shot engine probe (probeTtsEngine) so the tooltip's
// engine face tracks the SAVED endpoint without a mode re-cycle.

import { useState } from 'react';
import { useNarrationControl } from '../../hooks/ui/NarrationContext.js';
import { readTtsPrefs, writeTtsPrefs } from '../../services/ui/ttsEngine.js';
import './NarrationControl.css';

const MODE_META = {
    off: { icon: 'fa-volume-xmark', label: 'Narration off', next: 'os' },
    os: { icon: 'fa-comment', label: 'Narration on — OS voice, template lines', next: 'ai' },
    ai: { icon: 'fa-wand-magic-sparkles', label: 'Narration on — AI narration', next: 'off' },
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

export default function NarrationControl() {
    const { mode, setNarrationMode, aiReady, ttsReady, probeTtsEngine } = useNarrationControl()
    const meta = MODE_META[mode]
    const aiDown = mode === 'ai' && aiReady === false
    const engineDown = mode === 'ai' && ttsReady === false
    const engineReady = mode === 'ai' && ttsReady === true
    const title = buildTitle(mode, aiDown, engineDown, engineReady)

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

    return (
        <span className='narration-control-wrap'>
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
        </span>
    )
}
